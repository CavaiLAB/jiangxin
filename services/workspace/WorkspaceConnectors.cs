using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http.Features;

internal sealed partial class WorkspaceConnectors
{
    private readonly Dictionary<string, HashSet<string>> targets = new(StringComparer.Ordinal);

    internal WorkspaceConnectors(IEnumerable<WorkspaceConnectorOptions> registrations)
    {
        foreach (var registration in registrations)
        {
            var tools = registration.ModelTools?.ToHashSet(StringComparer.Ordinal);
            if (registration.Id is null || !ConnectorId().IsMatch(registration.Id) || tools is not { Count: > 0 } ||
                tools.Count != registration.ModelTools!.Length || tools.Any(name => name is null || !ToolName().IsMatch(name)) || !targets.TryAdd(registration.Id, tools))
                throw new InvalidOperationException("工作区登记的连接器编号或允许的模型工具无效或重复");
        }
    }

    [GeneratedRegex(@"\A[a-z][a-z0-9-]{0,39}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ConnectorId();
    [GeneratedRegex(@"\A[A-Za-z0-9_.-]{1,128}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ToolName();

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
        if (!targets.TryGetValue(connectorId, out var tools)) { http.Response.StatusCode = 404; return; }
        if (http.Features.Get<IHttpRequestFeature>()?.RawTarget != "/connectors/" + connectorId + "/mcp" ||
            http.Request.Headers.Keys.Any(h => !IsProtocolHeader(h) && !LocalHeaders.Contains(h)))
        { http.Response.StatusCode = 400; return; }
        if (http.Request.Method is not ("POST" or "GET" or "DELETE"))
        { http.Response.Headers.Allow = "POST, GET, DELETE"; http.Response.StatusCode = 405; return; }
        if (http.Request.ContentLength > WorkspaceMcp.MaximumBytes) { http.Response.StatusCode = 413; return; }
        if (http.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = WorkspaceMcp.MaximumBytes;
        var incomingHop = WorkspaceMcp.HopHeaders(http.Request.Headers.Connection);
        if (incomingHop.Contains("Authorization")) { http.Response.StatusCode = 401; return; }
        if (!HttpMethods.IsPost(http.Request.Method) && (http.Request.ContentLength > 0 || http.Request.Headers.ContainsKey("Transfer-Encoding") ||
            http.Request.Headers.Keys.Any(n => (IsProtocolHeader(n) && !incomingHop.Contains(n)) && (n.StartsWith("Mcp-Param-", StringComparison.OrdinalIgnoreCase) || n.Equals("Mcp-Method", StringComparison.OrdinalIgnoreCase) || n.Equals("Mcp-Name", StringComparison.OrdinalIgnoreCase)))))
        { http.Response.StatusCode = 400; return; }
        var access = await instances.ResolveAccessAsync(http);
        if (access is null) { http.Response.StatusCode = 401; return; }
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(http.RequestAborted, access.Session.Revoked);
        var monitor = access.Instance.MonitorAsync(http.RequestServices, access.Session, cancellation);
        try
        {
            using var request = new HttpRequestMessage(new HttpMethod(http.Request.Method), "/api/connections/" + connectorId + "/mcp");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access.Token);
            string? localSession = null, remoteSession = null;
            if (!incomingHop.Contains("Mcp-Session-Id") && http.Request.Headers.TryGetValue("Mcp-Session-Id", out var offered))
            {
                if (offered.Count != 1 || offered[0] is not { Length: 64 } handle ||
                    (remoteSession = access.Session.ResolveProtocolSession(connectorId, handle)) == null) throw new WorkspaceMcp.Refused(404);
                localSession = handle;
                request.Headers.Add("Mcp-Session-Id", remoteSession);
            }
            foreach (var (name, values) in http.Request.Headers)
                if (IsProtocolHeader(name) && !incomingHop.Contains(name) && !name.Equals("Mcp-Session-Id", StringComparison.OrdinalIgnoreCase))
                    request.Headers.TryAddWithoutValidation(name, values.AsEnumerable());
            WorkspaceMcp.Message? message = null;
            if (HttpMethods.IsPost(http.Request.Method))
            {
                if (incomingHop.Contains("Content-Type") || !MediaTypeHeaderValue.TryParse(http.Request.ContentType, out var media) ||
                    !string.Equals(media.MediaType, "application/json", StringComparison.OrdinalIgnoreCase)) { http.Response.StatusCode = 415; return; }
                message = await WorkspaceMcp.ReadRequestAsync(http.Request, tools, incomingHop, cancellation.Token);
                request.Content = new ByteArrayContent(message.Body);
                request.Content.Headers.ContentType = media;
            }
            using var client = http.RequestServices.GetRequiredService<IHttpClientFactory>().CreateClient("kun-connectors");
            using var refused = message?.Method == "tools/call" ? await WorkspaceMcp.CheckToolAsync(client, request, message, cancellation.Token) : null;
            // 即使当中目录分页或会话刷新耗时，也在发送真正的工具请求前复验。旧绑定和旧票据同时撤销在途流。
            if (refused is null && message?.Method == "tools/call")
            {
                var current = await access.Instance.GetBoundTokenAsync(http.RequestServices, access.Session, cancellation.Token);
                if (current == null) { http.Response.StatusCode = 401; return; }
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", current);
            }
            using var forwarded = refused is null ? await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellation.Token) : null;
            var reply = refused ?? forwarded!;
            if ((int)reply.StatusCode is >= 300 and < 400) { http.Response.StatusCode = 502; return; }
            var outgoingHop = WorkspaceMcp.HopHeaders(reply.Headers.Connection);
            string? responseHandle = null;
            if (reply.IsSuccessStatusCode && !outgoingHop.Contains("Mcp-Session-Id") && reply.Headers.TryGetValues("Mcp-Session-Id", out var sessions))
            {
                var incoming = sessions.ToArray();
                if (incoming is not [{ Length: > 0 and <= 512 } upstream] || upstream.Any(c => c is < '!' or > '~')) throw new WorkspaceMcp.Refused(502);
                if (remoteSession != null)
                {
                    if (remoteSession != upstream) throw new WorkspaceMcp.Refused(502);
                    responseHandle = localSession;
                }
                else if (message?.Method is "initialize" or "server/discover")
                    responseHandle = access.Session.BeginProtocolSession(connectorId, upstream) ?? throw new WorkspaceMcp.Refused(429);
                else throw new WorkspaceMcp.Refused(502);
            }
            if (localSession != null && (reply.StatusCode == System.Net.HttpStatusCode.NotFound ||
                HttpMethods.IsDelete(http.Request.Method) && (reply.IsSuccessStatusCode || reply.StatusCode == System.Net.HttpStatusCode.MethodNotAllowed)))
                access.Session.EndProtocolSession(connectorId, localSession);
            http.Response.StatusCode = (int)reply.StatusCode;
            if (!outgoingHop.Contains("Content-Type")) http.Response.ContentType = reply.Content.Headers.ContentType?.ToString();
            if (responseHandle != null) http.Response.Headers["Mcp-Session-Id"] = responseHandle;
            if (!outgoingHop.Contains("Retry-After") && reply.Headers.RetryAfter is { } retry) http.Response.Headers.RetryAfter = retry.ToString();
            if (!outgoingHop.Contains("Content-Type") && string.Equals(reply.Content.Headers.ContentType?.MediaType, "text/event-stream", StringComparison.OrdinalIgnoreCase))
            {
                http.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
                http.Response.Headers["X-Accel-Buffering"] = "no";
            }
            await http.Response.StartAsync(cancellation.Token);
            await reply.Content.CopyToAsync(http.Response.Body, cancellation.Token);
        }
        catch (OperationCanceledException) when (cancellation.IsCancellationRequested) { http.Abort(); }
        catch (WorkspaceMcp.Refused error) { http.Response.StatusCode = error.Status; }
        catch (JsonException) { http.Response.StatusCode = 502; }
        catch (BadHttpRequestException error) when (error.StatusCode == 413) { http.Response.StatusCode = 413; }
        catch (HttpRequestException)
        {
            if (http.Response.HasStarted) http.Abort();
            else http.Response.StatusCode = 502;
        }
        finally { await cancellation.CancelAsync(); await monitor; }
    }
}
