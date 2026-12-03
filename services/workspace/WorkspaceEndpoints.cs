using Kun.Identity.Abstractions;
using Kun.Identity.Client;
using Yarp.ReverseProxy.Forwarder;

internal static class WorkspaceEndpoints
{
    internal static void Map(WebApplication app, WorkspaceOptions site)
    {
        var origin = new Uri(site.Origin);
        app.UseForwardedHeaders();
        app.Use(async (http, next) =>
        {
            var broker = http.Connection.LocalPort == site.BrokerPort;
            var internalRoute = http.Request.Path.StartsWithSegments("/model") || http.Request.Path.StartsWithSegments("/connectors");
            if (broker != internalRoute || !broker && http.Request.Host.Value != origin.Authority)
            { http.Response.StatusCode = 404; return; }
            if (!broker && http.Request.Path.StartsWithSegments("/auth") && !http.Request.IsHttps)
            { http.Response.StatusCode = 400; return; }
            await next();
        });
        app.UseRouting();
        app.UseWhen(http => http.Connection.LocalPort != site.BrokerPort, auth => auth.UseKunIdentityClient());
        app.UseAuthentication();
        app.UseAuthorization();
        app.UseWebSockets();
        app.MapKunIdentityClient();
        app.MapGet("/healthz", () => Results.Ok());
        app.MapMethods("/model/{**path}", ["GET", "POST"], (HttpContext h, string path, WorkspaceInstances instances) => instances.ModelAsync(h, path));
        app.Map("/connectors/{connectorId}/mcp", (HttpContext h, string connectorId, WorkspaceInstances instances, WorkspaceConnectors connectors)
            => connectors.ForwardAsync(h, connectorId, instances)).DisableAntiforgery();
        app.MapFallback("/{**path}", async (HttpContext h, WorkspaceInstances instances, IHttpForwarder forwarder) =>
        {
            if (h.User.Identity?.IsAuthenticated != true)
            {
                if (h.Request.Method == "GET" && h.Request.Path == "/") h.Response.Redirect("/auth/login");
                else h.Response.StatusCode = 401;
                return;
            }
            if (h.Request.Query.ContainsKey("token") || (h.WebSockets.IsWebSocketRequest || !HttpMethods.IsGet(h.Request.Method) && !HttpMethods.IsHead(h.Request.Method)) &&
                h.Request.Headers.Origin.ToString() != origin.GetLeftPart(UriPartial.Authority)) { h.Response.StatusCode = 403; return; }
            if (h.Request.Cookies["qian.sid"] is not { Length: > 0 } sid) { h.Response.StatusCode = 401; return; }
            var principal = h.RequestServices.GetRequiredService<ICurrentUser>().Principal;
            var signed = await h.RequestServices.GetRequiredService<IdentitySessionTokens>().GetValidatedAccessAsync(h, h.RequestAborted);
            if (signed == null || principal == null || WorkspaceMember.From(signed.Principal) is not { } member || member != WorkspaceMember.From(principal))
            { h.Response.StatusCode = 401; return; }
            var instance = instances.ForUser(signed.Principal);
            if (instance == null) { h.Response.StatusCode = 403; return; }
            var binding = instance.BindSession(sid, signed.Principal);
            if (binding is null) { h.Response.StatusCode = 403; return; }
            await instance.ProxyAsync(h, forwarder, origin, binding);
        }).DisableAntiforgery();
    }
}
