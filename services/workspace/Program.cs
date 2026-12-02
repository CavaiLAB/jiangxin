using System.Net;
using System.Text.Json;
using Kun.Configuration;
using Kun.Configuration.Platform;
using Kun.Configuration.Secrets;
using Kun.Identity.Abstractions;
using Kun.Identity.Client;
using Kun.Runtime;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using StackExchange.Redis;
using Yarp.ReverseProxy.Forwarder;

var builder = WebApplication.CreateBuilder(args);
var site = builder.Configuration.GetRequiredSection("Workspace").Get<WorkspaceOptions>()!;
var origin = new Uri(site.Origin);
var issuer = new Uri(site.Issuer);
var gateway = new Uri(site.Gateway);
if (new[] { origin, issuer, gateway }.Any(uri => uri.Scheme != "https" || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || uri.PathAndQuery != "/"))
    throw new InvalidOperationException("工作区、发行方与网关需要 HTTPS 源地址");
const string secret = "secretRef://platform/identity/client-secret";
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 1;
    o.KnownProxies.Add(IPAddress.Parse(site.EdgeAddress));
});
builder.Services.AddDataProtection().SetApplicationName("jiangxin.workspace").PersistKeysToFileSystem(new DirectoryInfo(site.ProtectionKeys));
builder.Services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(File.ReadAllText(site.RedisFile).Trim()));
builder.Services.AddSingleton<ISecretAccessObserver, WorkspaceSecretAudit>();
builder.Services.AddKunSecrets(new SecretResolverOptions
{
    MountRoot = site.SecretsRoot, Bindings = [new(secret, new KubernetesSecretLocation("qian", "identity", "client-secret"))],
    Policies = [new("qian.identity.client", [new("identity/*", "platform")], [new("identity/client-secret", "platform")])]
});
builder.Services.AddKunConfiguration(new ConfigurationRoot([]));
builder.Services.AddKunIdentityClient(new IdentityClientOptions
{
    Authority = issuer, ClientId = site.ClientId, Resource = gateway.GetLeftPart(UriPartial.Authority), RedirectUri = new Uri(origin, "/auth/callback"),
    Scopes = ["openid", "offline_access", "qian.api"], RequireIssuerParameter = true, SessionKeyPrefix = "qian:workspace:",
});
builder.Services.AddAuthorization();
builder.Services.AddHttpForwarder();
builder.Services.AddHttpClient("kun", c => { c.BaseAddress = gateway; c.Timeout = TimeSpan.FromMinutes(10); })
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false });
builder.Services.AddHttpClient("kun-connectors", c => { c.BaseAddress = gateway; c.Timeout = Timeout.InfiniteTimeSpan; })
    .RemoveAllLoggers()
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false, UseProxy = false, ActivityHeadersPropagator = null });
builder.Services.AddSingleton(new WorkspaceInstances(site));
builder.Services.AddSingleton(new WorkspaceConnectors(site.ConnectorIds));
var app = builder.Build();
await using var loader = new PluginLoader(app.Services);
await loader.MountAsync([
    new(new PluginEntry("config", "qian.config", "1.0.0", ScopeKey.Global, 0, JsonSerializer.SerializeToElement(new { })), new ConfigurationPlugin(), [ConfigDefinition.Key]),
    new(new PluginEntry("identity", "qian.identity.client", "1.1.0", ScopeKey.Global, 0,
        JsonSerializer.SerializeToElement(new { issuer = issuer.AbsoluteUri, clientId = site.ClientId, clientSecret = secret })), new IdentityClientPlugin(), [IdentityDefinition.Key])
], CancellationToken.None);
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
    var instance = instances.ForUser(h.RequestServices.GetRequiredService<ICurrentUser>().Principal);
    if (instance == null) { h.Response.StatusCode = 403; return; }
    if (h.Request.Query.ContainsKey("token") || (h.WebSockets.IsWebSocketRequest || !HttpMethods.IsGet(h.Request.Method) && !HttpMethods.IsHead(h.Request.Method)) &&
        h.Request.Headers.Origin.ToString() != origin.GetLeftPart(UriPartial.Authority)) { h.Response.StatusCode = 403; return; }
    if (h.Request.Cookies["qian.sid"] is not { Length: > 0 } sid) { h.Response.StatusCode = 401; return; }
    instance.BindSession(sid);
    await instance.ProxyAsync(h, forwarder, origin, sid);
}).DisableAntiforgery();
await app.RunAsync();

internal sealed class WorkspaceOptions
{
    public required string Origin { get; init; }
    public required string Issuer { get; init; }
    public required string Gateway { get; init; }
    public required string ClientId { get; init; }
    public required string EdgeAddress { get; init; }
    public required string RedisFile { get; init; }
    public required string SecretsRoot { get; init; }
    public required string ProtectionKeys { get; init; }
    public int BrokerPort { get; init; } = 8081;
    public string[] ConnectorIds { get; init; } = [];
    public required InstanceOptions[] Instances { get; init; }
}

internal sealed record InstanceOptions(Guid Tenant, Guid Subject, Uri Address, string TokenFile, string TicketFile);


internal sealed class WorkspaceSecretAudit(ILogger<WorkspaceSecretAudit> logger) : ISecretAccessObserver
{
    public ValueTask RecordAsync(SecretAccessEvent access, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        logger.LogInformation("Workspace credential access {Caller} {Outcome}", access.Caller, access.Outcome);
        return ValueTask.CompletedTask;
    }
}
