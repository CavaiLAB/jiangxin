using System.Buffers;
using System.Net.Http.Headers;
using System.Net.ServerSentEvents;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

// 只在可信门户判定可调用的方法和工具。参数与返回值原文不写入日志。
internal static class WorkspaceMcp
{
    internal const int MaximumBytes = 4 * 1024 * 1024;
    private static readonly JsonDocumentOptions Strict = new() { AllowDuplicateProperties = false };
    private const string Modern = "2026-07-28";
    private const string VersionKey = "io.modelcontextprotocol/protocolVersion";
    private const string ClientKey = "io.modelcontextprotocol/clientInfo";
    private const string CapabilitiesKey = "io.modelcontextprotocol/clientCapabilities";
    internal sealed record Message(string Method, string? Name, byte[] Body, JsonElement Arguments, JsonObject? Envelope);
    internal sealed class Refused(int status) : Exception { internal int Status { get; } = status; }

    internal static async Task<Message> ReadRequestAsync(HttpRequest request, HashSet<string> tools, HashSet<string> hop, CancellationToken ct)
    {
        var body = await ReadBytesAsync(request.Body, MaximumBytes, ct);
        try
        {
            using var json = JsonDocument.Parse(body, Strict);
            var root = json.RootElement;
            if (root.ValueKind != JsonValueKind.Object || Text(root, "jsonrpc") != "2.0" ||
                root.TryGetProperty("result", out _) || root.TryGetProperty("error", out _)) throw new Refused(400);
            var method = Text(root, "method");
            // 实例由只读清单登记工具；带 app-only 条目的上游目录只供门户自己的核对请求读取。
            if (method is not ("initialize" or "server/discover" or "notifications/initialized" or "notifications/cancelled" or "ping" or "tools/call"))
                throw new Refused(403);
            var hasId = root.TryGetProperty("id", out var id);
            if (method.StartsWith("notifications/", StringComparison.Ordinal) ? hasId : !hasId || id.ValueKind is not (JsonValueKind.String or JsonValueKind.Number)) throw new Refused(400);
            if (root.TryGetProperty("params", out var parameters) && parameters.ValueKind != JsonValueKind.Object) throw new Refused(400);
            var name = method == "tools/call" ? Text(parameters, "name") : null;
            if (method == "tools/call" && (name is null || !tools.Contains(name))) throw new Refused(403);
            foreach (var (header, expected) in new[] { ("Mcp-Method", method), ("Mcp-Name", name) })
                if (!hop.Contains(header) && request.Headers.TryGetValue(header, out var values) &&
                    (expected is null || values.Count != 1 || values[0] != expected)) throw new Refused(400);
            if (method != "tools/call" && request.Headers.Keys.Any(key => IsParameter(key) && !hop.Contains(key))) throw new Refused(400);
            var envelope = ParseEnvelope(request, parameters, method, hop);
            if (parameters.ValueKind == JsonValueKind.Object && parameters.TryGetProperty("arguments", out var arguments))
            {
                if (arguments.ValueKind != JsonValueKind.Object) throw new Refused(400);
                return new(method, name, body, arguments.Clone(), envelope);
            }
            return new(method, name, body, default, envelope);
        }
        catch (JsonException) { throw new Refused(400); }
    }

    // 托管 SDK 只声明它自己且没有可由服务端反调的客户端能力。目录探测只重建三个协议保留字段。
    private static JsonObject? ParseEnvelope(HttpRequest request, JsonElement parameters, string method, HashSet<string> hop)
    {
        var versions = hop.Contains("MCP-Protocol-Version") ? default : request.Headers["MCP-Protocol-Version"];
        if (versions.Count > 1) throw new Refused(400);
        var meta = parameters.ValueKind == JsonValueKind.Object && parameters.TryGetProperty("_meta", out var metaValue) ? metaValue : default;
        var version = Text(meta, VersionKey);
        if (versions.ToString() != Modern && version != Modern) return null;
        if (version != Modern || versions.ToString() != Modern && (versions.Count != 0 || method != "server/discover") ||
            !meta.TryGetProperty(ClientKey, out var info) || Text(info, "name") != "jx-workspace-connectors" ||
            Text(info, "version") is not { Length: > 0 and <= 64 } clientVersion ||
            clientVersion.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('.' or '-' or '+')) ||
            info.EnumerateObject().Any(x => x.Name is not ("name" or "version")) ||
            !meta.TryGetProperty(CapabilitiesKey, out var capabilities) || capabilities.ValueKind != JsonValueKind.Object || capabilities.EnumerateObject().Any())
            throw new Refused(400);
        return new JsonObject { [VersionKey] = Modern, [ClientKey] = new JsonObject { ["name"] = "jx-workspace-connectors", ["version"] = clientVersion }, [CapabilitiesKey] = new JsonObject() };
    }

    // 同一成员令牌、连接器、协议版本和 MCP 会话逐页查目录。只采信本次 tools/list 的答复。
    // 目录没有读完、工具重复、属于界面专用或方法与参数镜像不符，都在发出真正的 tools/call 前结束。
    internal static async Task<HttpResponseMessage?> CheckToolAsync(HttpClient client, HttpRequestMessage call, Message message, CancellationToken ct)
    {
        string? cursor = null;
        JsonElement? found = null;
        var cursors = new HashSet<string>(StringComparer.Ordinal);
        var remaining = MaximumBytes;
        for (var page = 0; page < 64; page++)
        {
            var id = Guid.NewGuid().ToString("N");
            using var probe = new HttpRequestMessage(HttpMethod.Post, call.RequestUri);
            probe.Headers.Authorization = call.Headers.Authorization;
            probe.Headers.Accept.ParseAdd("application/json, text/event-stream");
            foreach (var header in new[] { "MCP-Protocol-Version", "Mcp-Session-Id" })
                if (call.Headers.TryGetValues(header, out var values)) probe.Headers.TryAddWithoutValidation(header, values);
            if (call.Headers.Contains("Mcp-Method") || message.Envelope != null)
                probe.Headers.Add("Mcp-Method", "tools/list");
            var payload = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id, ["method"] = "tools/list" };
            var parameters = new JsonObject();
            if (cursor != null) parameters["cursor"] = cursor;
            if (message.Envelope != null) parameters["_meta"] = message.Envelope.DeepClone();
            if (parameters.Count > 0) payload["params"] = parameters;
            probe.Content = new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json");
            var reply = await client.SendAsync(probe, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!reply.IsSuccessStatusCode) return reply;
            using (reply)
            {
                var hop = HopHeaders(reply.Headers.Connection);
                if (hop.Contains("Content-Type") || call.Headers.TryGetValues("Mcp-Session-Id", out var inputSession) &&
                    reply.Headers.TryGetValues("Mcp-Session-Id", out var returned) && (hop.Contains("Mcp-Session-Id") || !inputSession.SequenceEqual(returned))) throw new Refused(502);
                if (!call.Headers.Contains("Mcp-Session-Id") && reply.Headers.Contains("Mcp-Session-Id")) throw new Refused(502);
                using var stream = new LimitedReadStream(await reply.Content.ReadAsStreamAsync(ct), remaining);
                using var result = await ReadPageAsync(stream, reply.Content.Headers.ContentType?.MediaType, id, ct);
                remaining -= stream.Total;
                var response = result.RootElement.GetProperty("result");
                if (!response.TryGetProperty("tools", out var list) || list.ValueKind != JsonValueKind.Array) throw new Refused(502);
                foreach (var tool in list.EnumerateArray())
                {
                    if (tool.ValueKind != JsonValueKind.Object || Text(tool, "name") is not { } toolName) throw new Refused(502);
                    if (toolName != message.Name) continue;
                    if (found != null || !ModelVisible(tool)) throw new Refused(403);
                    found = tool.Clone();
                }
                if (!response.TryGetProperty("nextCursor", out var next))
                {
                    if (found == null) throw new Refused(403);
                    ValidateMirrors(call, found.Value, message.Arguments);
                    return null;
                }
                cursor = next.ValueKind == JsonValueKind.String ? next.GetString() : null;
                if (string.IsNullOrEmpty(cursor) || cursor.Length > 2048 || !cursors.Add(cursor)) throw new Refused(502);
            }
        }
        throw new Refused(502);
    }

    private static bool ModelVisible(JsonElement tool)
    {
        if (!tool.TryGetProperty("_meta", out var meta)) return true;
        if (meta.ValueKind != JsonValueKind.Object) return false;
        if (!meta.TryGetProperty("ui", out var ui)) return true;
        if (ui.ValueKind != JsonValueKind.Object) return false;
        if (!ui.TryGetProperty("visibility", out var visibility)) return true;
        return visibility.ValueKind == JsonValueKind.Array && visibility.EnumerateArray().Any(v => v.ValueKind == JsonValueKind.String && v.GetString() == "model");
    }
    private static bool IsParameter(string key) => key.StartsWith("Mcp-Param-", StringComparison.OrdinalIgnoreCase);
    private static string? Text(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    internal static HashSet<string> HopHeaders(IEnumerable<string?> connection) =>
        connection.Where(v => v != null).SelectMany(v => v!.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)).ToHashSet(StringComparer.OrdinalIgnoreCase);

    private static void ValidateMirrors(HttpRequestMessage call, JsonElement tool, JsonElement args)
    {
        var values = call.Headers.Where(h => IsParameter(h.Key)).ToDictionary(h => h.Key, h => h.Value.ToArray(), StringComparer.OrdinalIgnoreCase);
        if (!call.Headers.TryGetValues("MCP-Protocol-Version", out var v) || !v.Contains(Modern))
        { if (values.Count != 0) throw new Refused(400); return; }
        if (!tool.TryGetProperty("inputSchema", out var schema) || schema.ValueKind != JsonValueKind.Object) throw new Refused(502);
        Match(schema, args);
        if (values.Count != 0) throw new Refused(400);
        void Match(JsonElement node, JsonElement argument)
        {
            if (node.ValueKind != JsonValueKind.Object || !node.TryGetProperty("properties", out var props) || props.ValueKind != JsonValueKind.Object) return;
            foreach (var prop in props.EnumerateObject())
            {
                if (prop.Value.ValueKind != JsonValueKind.Object) continue;
                var value = argument.ValueKind == JsonValueKind.Object && argument.TryGetProperty(prop.Name, out var item) ? item : default;
                if (Text(prop.Value, "x-mcp-header") is { } header && value.ValueKind is not (JsonValueKind.Undefined or JsonValueKind.Null))
                {
                    var expected = value.ValueKind switch { JsonValueKind.String => value.GetString(), JsonValueKind.Number => value.GetRawText(),
                        JsonValueKind.True => "true", JsonValueKind.False => "false", _ => null };
                    if (expected == null || !values.Remove("Mcp-Param-" + header, out var sent) || sent.Length != 1) throw new Refused(400);
                    var actual = sent[0];
                    if (actual.StartsWith("=?base64?", StringComparison.OrdinalIgnoreCase) && actual.EndsWith("?=", StringComparison.Ordinal))
                    {
                        try { actual = new UTF8Encoding(false, true).GetString(Convert.FromBase64String(actual[9..^2])); }
                        catch (Exception error) when (error is FormatException or DecoderFallbackException) { throw new Refused(400); }
                    }
                    if (actual != expected) throw new Refused(400);
                }
                Match(prop.Value, value);
            }
        }
    }

    private static async Task<JsonDocument> ReadPageAsync(Stream stream, string? media, string id, CancellationToken ct)
    {
        if (string.Equals(media, "application/json", StringComparison.OrdinalIgnoreCase))
        {
            var json = await JsonDocument.ParseAsync(stream, Strict, ct);
            if (Matches(json.RootElement, id)) return json;
            json.Dispose();
        }
        else if (string.Equals(media, "text/event-stream", StringComparison.OrdinalIgnoreCase))
        {
            await foreach (var item in SseParser.Create(stream).EnumerateAsync(ct))
            {
                if (item.EventType != "message" || string.IsNullOrEmpty(item.Data)) continue;
                var json = JsonDocument.Parse(item.Data, Strict);
                if (Matches(json.RootElement, id)) return json;
                var notification = Text(json.RootElement, "method");
                json.Dispose();
                if (notification != "notifications/progress") throw new Refused(502);
            }
        }
        throw new Refused(502);
    }
    private static bool Matches(JsonElement root, string id) => Text(root, "jsonrpc") == "2.0" && Text(root, "id") == id &&
        root.TryGetProperty("result", out var result) && result.ValueKind == JsonValueKind.Object && !root.TryGetProperty("error", out _);

    private static async Task<byte[]> ReadBytesAsync(Stream stream, int maximum, CancellationToken ct)
    {
        using var result = new MemoryStream();
        var buffer = ArrayPool<byte>.Shared.Rent(16384);
        try
        {
            int read;
            while ((read = await stream.ReadAsync(buffer.AsMemory(0, 16384), ct)) > 0)
            {
                if (result.Length + read > maximum) throw new Refused(413);
                await result.WriteAsync(buffer.AsMemory(0, read), ct);
            }
            return result.ToArray();
        }
        finally { ArrayPool<byte>.Shared.Return(buffer, clearArray: true); }
    }

    private sealed class LimitedReadStream(Stream source, int limit) : Stream
    {
        internal int Total { get; private set; }
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            var n = await source.ReadAsync(buffer[..Math.Min(buffer.Length, limit - Total + 1)], cancellationToken);
            if ((Total += n) > limit) throw new Refused(502);
            return n;
        }
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override int Read(byte[] b, int offset, int count) => throw new NotSupportedException();
        public override void Flush() => throw new NotSupportedException();
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] b, int offset, int count) => throw new NotSupportedException();
    }
}
