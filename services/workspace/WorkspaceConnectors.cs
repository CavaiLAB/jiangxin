using System.Net.Http.Headers;
using System.Text.RegularExpressions;
using Kun.Identity;
using Microsoft.AspNetCore.Http.Features;

internal sealed partial class WorkspaceConnectors
{
    private readonly Dictionary<string, string> targets = new(StringComparer.Ordinal);
    private const int MaxBody = 4 * 1024 * 1024;

    internal WorkspaceConnectors(IEnumerable<string> connectorIds)
    {
        foreach (var id in connectorIds)
            if (id is null || !ConnectorId().IsMatch(id) || !targets.TryAdd(id, "/api/connections/" + id + "/mcp"))
                throw new InvalidOperationException("工作区登记的连接器编号无效或重复");
    }

    [GeneratedRegex(@"\A[a-z][a-z0-9-]{0,39}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ConnectorId();

    private static readonly HashSet<string> ProtocolHeaders = new(StringComparer.OrdinalIgnoreCase)
    {
        "Accept", "MCP-Protocol-Version", "Mcp-Method", "Mcp-Name", "Mcp-Session-Id", "Last-Event-ID"
    };
    // HTTP 客户端和传输层可能自动加这些头。只在这跳接收，身份头与其它自定义头直接拒绝。
    private static readonly HashSet<string> LocalHeaders = new(StringComparer.OrdinalIgnoreCase)
    {
        "Authorization", "Host", "Content-Type", "Content-Length", "User-Agent", "Accept-Encoding", "Accept-Language",
        "Connection", "Transfer-Encoding", "Expect", "Sec-Fetch-Mode", "Cache-Control", "Pragma"
    };
    private static bool IsProtocolHeader(string name) => ProtocolHeaders.Contains(name) ||
        name.StartsWith("Mcp-Param-", StringComparison.OrdinalIgnoreCase) && name.Length > "Mcp-Param-".Length;

    internal async Task ForwardAsync(HttpContext http, string connectorId, WorkspaceInstances instances)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (!targets.TryGetValue(connectorId, out var target)) { http.Response.StatusCode = 404; return; }
        if (http.Features.Get<IHttpRequestFeature>()?.RawTarget != "/connectors/" + connectorId + "/mcp" ||
            http.Request.Headers.Keys.Any(h => !IsProtocolHeader(h) && !LocalHeaders.Contains(h)))
        { http.Response.StatusCode = 400; return; }
        if (http.Request.Method is not ("POST" or "GET" or "DELETE"))
        { http.Response.Headers.Allow = "POST, GET, DELETE"; http.Response.StatusCode = 405; return; }
        if (http.Request.ContentLength > MaxBody) { http.Response.StatusCode = 413; return; }
        if (http.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = MaxBody;
        var access = await instances.ResolveAccessAsync(http);
        if (access is null) { http.Response.StatusCode = 401; return; }
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(http.RequestAborted);
        var monitor = access.Instance.MonitorAsync(http.RequestServices.GetRequiredService<ISessionStore>(), access.Session, cancellation, requireBinding: true);
        try
        {
            using var request = new HttpRequestMessage(new HttpMethod(http.Request.Method), target);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access.Token);
            foreach (var (name, values) in http.Request.Headers)
                if (IsProtocolHeader(name)) request.Headers.TryAddWithoutValidation(name, values.AsEnumerable());
            if (HttpMethods.IsPost(http.Request.Method))
            {
                request.Content = new StreamContent(http.Request.Body);
                if (http.Request.ContentType is { } media)
                {
                    if (!MediaTypeHeaderValue.TryParse(media, out var parsed)) { http.Response.StatusCode = 415; return; }
                    request.Content.Headers.ContentType = parsed;
                }
            }
            using var client = http.RequestServices.GetRequiredService<IHttpClientFactory>().CreateClient("kun-connectors");
            using var reply = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellation.Token);
            if ((int)reply.StatusCode is >= 300 and < 400) { http.Response.StatusCode = 502; return; }
            http.Response.StatusCode = (int)reply.StatusCode;
            http.Response.ContentType = reply.Content.Headers.ContentType?.ToString();
            if (reply.Headers.TryGetValues("Mcp-Session-Id", out var sessions))
                http.Response.Headers["Mcp-Session-Id"] = sessions.ToArray();
            if (reply.Headers.RetryAfter is { } retry) http.Response.Headers.RetryAfter = retry.ToString();
            if (reply.Content.Headers.ContentType?.MediaType == "text/event-stream")
            {
                http.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
                http.Response.Headers["X-Accel-Buffering"] = "no";
            }
            await http.Response.StartAsync(cancellation.Token);
            await reply.Content.CopyToAsync(http.Response.Body, cancellation.Token);
        }
        catch (OperationCanceledException) when (cancellation.IsCancellationRequested) { http.Abort(); }
        catch (HttpRequestException)
        {
            if (http.Response.HasStarted) http.Abort();
            else http.Response.StatusCode = 502;
        }
        finally { await cancellation.CancelAsync(); await monitor; }
    }
}
