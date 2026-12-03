using System.Collections.Concurrent;
using System.IO.Pipelines;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

// 假网关只保留生成的访问令牌与测试标签的进程内对应关系。
internal sealed class Gateway : HttpMessageHandler
{
    internal readonly ConcurrentDictionary<string,string> Labels = new();
    internal string RemoteHandle { get; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
    internal TaskCompletionSource StreamClosed = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int calls;
    internal int Calls => Volatile.Read(ref calls);
    internal bool SseDirectory, Hidden, HopResponse, InvalidDirectory, IgnoreMessageEvents, RefuseTermination;
    internal int ModernPages;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        if (request.RequestUri?.AbsoluteUri != "https://gateway.example.test/api/connections/work-orders/mcp" ||
            request.Headers.Authorization?.Parameter is not { } token || !Labels.TryGetValue(token, out var label))
            return new(HttpStatusCode.Unauthorized);
        if (request.Headers.TryGetValues("Mcp-Session-Id", out var handles) && handles.Single() != RemoteHandle)
            return new(HttpStatusCode.NotFound);
        if (request.Method == HttpMethod.Delete) return new(RefuseTermination ? HttpStatusCode.MethodNotAllowed : HttpStatusCode.NoContent);
        if (request.Method == HttpMethod.Get)
        {
            var pipe = new Pipe();
            await pipe.Writer.WriteAsync("data: {}\n\n"u8.ToArray(), ct);
            var closed = StreamClosed;
            var content = new StreamContent(new ObservedStream(pipe.Reader.AsStream(), () => closed.TrySetResult()));
            content.Headers.ContentType = new("Text/Event-Stream");
            return new(HttpStatusCode.OK) { Content = content };
        }
        using var body = JsonDocument.Parse(await request.Content!.ReadAsStreamAsync(ct));
        var root = body.RootElement;
        var method = root.GetProperty("method").GetString();
        if (method == "initialize")
        {
            var initialized = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}", Encoding.UTF8, "application/json") };
            initialized.Headers.Add("Mcp-Session-Id", RemoteHandle);
            return initialized;
        }
        if (request.Headers.TryGetValues("MCP-Protocol-Version", out var versions) && versions.Single() == "2026-07-28")
        {
            if (!root.TryGetProperty("params", out var parameters) || !parameters.TryGetProperty("_meta", out var meta) ||
                !meta.TryGetProperty("io.modelcontextprotocol/protocolVersion", out var v) || v.GetString() != "2026-07-28" ||
                !meta.TryGetProperty("io.modelcontextprotocol/clientCapabilities", out var caps) || caps.ValueKind != JsonValueKind.Object || caps.EnumerateObject().Any() ||
                !meta.TryGetProperty("io.modelcontextprotocol/clientInfo", out var info) || info.GetProperty("name").GetString() != "jx-workspace-connectors" ||
                info.GetProperty("version").GetString() != "1.0.0" || !request.Headers.TryGetValues("Mcp-Method", out var reflected) || reflected.Single() != method ||
                method == "tools/list" && meta.EnumerateObject().Count() != 3)
                return new(HttpStatusCode.BadRequest);
            if (method == "tools/list") Interlocked.Increment(ref ModernPages);
        }
        if (method == "tools/list")
        {
            var secondPage = root.TryGetProperty("params", out var p) && p.TryGetProperty("cursor", out var c) && c.GetString() == "next";
            var schema = new { type = "object", properties = new { } };
            var tools = secondPage ? new object[] { new { name = "whoami", inputSchema = schema, _meta = new { ui = new { visibility = Hidden ? new[] { "app" } : new[] { "model" } } } } } :
                new object[] { new { name = "ui_only", inputSchema = schema, _meta = new { ui = new { visibility = new[] { "app" } } } } };
            var result = secondPage ? (object)new { tools } : new { tools, nextCursor = "next" };
            var json = JsonSerializer.Serialize(new { jsonrpc = "2.0", id = InvalidDirectory ? (object)"wrong" : root.GetProperty("id"), result });
            var events = "id: first\ndata:\n\nevent: heartbeat\ndata: keepalive\n\n" +
                (IgnoreMessageEvents ? "event: ignored\n" : "") + "data: " + json + "\n\n";
            return new(HttpStatusCode.OK) { Content = SseDirectory ? new StringContent(events, Encoding.UTF8, "Text/Event-Stream") :
                new StringContent(json, Encoding.UTF8, "Application/JSON") };
        }
        if (method != "tools/call") return new(HttpStatusCode.Forbidden);
        Interlocked.Increment(ref calls);
        var response = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(label, Encoding.UTF8, "application/json") };
        if (HopResponse)
        {
            response.Headers.Connection.ParseAdd("Content-Type, Mcp-Session-Id, Retry-After");
            response.Headers.Add("Mcp-Session-Id", "test-session"); response.Headers.RetryAfter = new(TimeSpan.FromSeconds(3));
        }
        return response;
    }

    private sealed class ObservedStream(Stream stream, Action closed) : Stream
    {
        protected override void Dispose(bool disposing) { if (disposing) { stream.Dispose(); closed(); } base.Dispose(disposing); }
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default) => stream.ReadAsync(buffer, ct);
        public override Task<int> ReadAsync(byte[] b, int o, int n, CancellationToken ct) => stream.ReadAsync(b, o, n, ct);
        public override int Read(byte[] b, int o, int n) => stream.Read(b, o, n);
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() => throw new NotSupportedException();
        public override long Seek(long o, SeekOrigin s) => throw new NotSupportedException();
        public override void SetLength(long v) => throw new NotSupportedException();
        public override void Write(byte[] b, int o, int n) => throw new NotSupportedException();
    }
}
