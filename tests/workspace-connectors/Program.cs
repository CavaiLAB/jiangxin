using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Kun.Identity;
using Kun.Identity.Abstractions;
using Kun.Identity.Client;
using Kun.Identity.Implementations.Session;
using Kun.Runtime;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

const string issuer = "https://identity.example.test/";
const string audience = "https://gateway.example.test";
static void Check(bool valid, string message) { if (!valid) throw new InvalidOperationException(message); }
static string RandomValue() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
static int Port() { using var listen = new TcpListener(IPAddress.Loopback, 0); listen.Start(); return ((IPEndPoint)listen.LocalEndpoint).Port; }
static ByteArrayContent Json(object body)
{
    var content = new ByteArrayContent(JsonSerializer.SerializeToUtf8Bytes(body));
    content.Headers.ContentType = new("application/json"); return content;
}
var dir = Directory.CreateTempSubdirectory("jx-workspace-connectors-");
using var rsa = RSA.Create(2048);
var signing = new RsaSecurityKey(rsa) { KeyId = "fixture" };
var pub = rsa.ExportParameters(false);
var front = Port(); var broker = Port(); var runtimePort = Port();
var members = new[] { new Member(Guid.NewGuid(), Guid.NewGuid()), new Member(Guid.NewGuid(), Guid.NewGuid()), new Member(Guid.NewGuid(), Guid.NewGuid()) };
members[1] = members[1] with { Tenant = members[0].Tenant };
members[2] = members[2] with { Subject = members[0].Subject };
var runtimeBuilder = WebApplication.CreateBuilder(); runtimeBuilder.Logging.ClearProviders(); runtimeBuilder.WebHost.UseUrls("http://127.0.0.1:" + runtimePort);
await using var runtime = runtimeBuilder.Build();
var socketClosed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
runtime.MapGet("/", (HttpContext http) => { if (http.Request.Query.ContainsKey("token")) http.Response.Headers.SetCookie = "dsh-auth-fixture=" + RandomValue(); return Results.Text("工作区"); });
runtime.UseWebSockets();
runtime.Map("/socket", async (HttpContext http) => {
    using var socket = await http.WebSockets.AcceptWebSocketAsync();
    try { await socket.ReceiveAsync(new byte[32], http.RequestAborted); }
    catch (Exception error) when (error is WebSocketException or OperationCanceledException or IOException) { }
    finally { socketClosed.TrySetResult(); }
});
await runtime.StartAsync();
var gateway = new Gateway();
var store = new TestSessions();
try
{
    var allocations = new List<InstanceOptions>();
    for (var i = 0; i < members.Length; i++)
    {
        var member = members[i];
        var ticketFile = Path.Combine(dir.FullName, "instance-" + i);
        var startup = Path.Combine(dir.FullName, "startup-" + i);
        File.WriteAllText(ticketFile, member.Ticket); File.WriteAllText(startup, RandomValue());
        // 端口实际只需服务第一名成员；地址逐个独占，其余浏览器走同一实例的不同回环名称。
        var address = new Uri("http://" + new[] { "127.0.0.1", "localhost", "127.0.0.1" }[i] + ":" + (i == 2 ? Port() : runtimePort));
        allocations.Add(new(member.Tenant, member.Subject, address, startup, ticketFile));
    }
    var site = new WorkspaceOptions { Origin = "https://workspace.example.test", Issuer = issuer, Gateway = audience, ClientId = "workspace",
        EdgeAddress = "127.0.0.1", RedisFile = "", SecretsRoot = dir.FullName, ProtectionKeys = dir.FullName, BrokerPort = broker,
        Instances = allocations.ToArray(), Connectors = [new("work-orders", ["whoami", "ui_only"])] };
    var builder = WebApplication.CreateBuilder();
    builder.Logging.ClearProviders();
    builder.WebHost.UseUrls("http://127.0.0.1:" + front, "http://127.0.0.1:" + broker);
    builder.Services.AddKunIdentityClient(new IdentityClientOptions { Authority = new(issuer), Resource = audience, ClientId = site.ClientId,
        RedirectUri = new(site.Origin + "/auth/callback"), UseInMemorySessionStore = true });
    builder.Services.AddHttpClient(IdentityClientDefaults.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => new Stub(request => {
        var jwks = request.RequestUri!.AbsolutePath.EndsWith("/keys", StringComparison.Ordinal);
        object response = jwks ? new { keys = new[] { new { kty = "RSA", kid = signing.KeyId, use = "sig", alg = "RS256", n = Base64UrlEncoder.Encode(pub.Modulus!), e = Base64UrlEncoder.Encode(pub.Exponent!) } } } :
            new { issuer, jwks_uri = issuer + "keys", authorization_endpoint = issuer + "authorize", token_endpoint = issuer + "token", id_token_signing_alg_values_supported = new[] { "RS256" } };
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = Json(response) };
    }));
    builder.Services.AddSingleton<ISessionStore>(store);
    builder.Services.AddSingleton(new WorkspaceInstances(site));
    builder.Services.AddSingleton(new WorkspaceConnectors(site.Connectors));
    builder.Services.AddHttpClient("kun-connectors", client => client.BaseAddress = new Uri(audience)).ConfigurePrimaryHttpMessageHandler(() => gateway);
    builder.Services.AddAuthorization(); builder.Services.AddHttpForwarder();
    await using var portal = builder.Build();
    await using var loader = new PluginLoader(portal.Services);
    await loader.MountAsync([new(new PluginEntry("identity","qian.identity.client","1.1.0",ScopeKey.Global,0,
        JsonSerializer.SerializeToElement(new { issuer, clientId = site.ClientId })), new IdentityClientPlugin(), [IdentityDefinition.Key])], CancellationToken.None);
    WorkspaceEndpoints.Map(portal, site); await portal.StartAsync();
    using var browser = new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false, UseProxy = false, ActivityHeadersPropagator = null });
    async Task<SessionData> Seed(Member member, string localSid, int revision = 1, string? remoteSid = null, Guid? membership = null)
    {
        var signed = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor {
            Issuer = issuer, Audience = audience, TokenType = "at+jwt", Expires = DateTime.UtcNow.AddMinutes(30),
            Claims = new Dictionary<string,object> { ["sub"] = member.Subject.ToString(), ["tenant_id"] = member.Tenant.ToString(), ["principal_kind"] = "user",
                ["membership_id"] = (membership ?? member.Membership).ToString(), ["identity_revision"] = revision, ["sid"] = remoteSid ?? member.Sid, ["scope"] = "qian.api" },
            SigningCredentials = new SigningCredentials(signing, SecurityAlgorithms.RsaSha256) });
        var data = new SessionData(member.Subject.ToString(), member.Tenant.ToString(), null, null, [], signed, null, DateTimeOffset.UtcNow.AddMinutes(30)) { Issuer = issuer, ProviderSessionId = remoteSid ?? member.Sid };
        await store.SetAsync(localSid, data, TimeSpan.FromHours(1));
        gateway.Labels[signed] = member.Label;
        return data;
    }
    async Task Bind(string localSid)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "http://127.0.0.1:" + front + "/");
        req.Headers.Host = "workspace.example.test"; req.Headers.Add("Cookie", "qian.sid=" + localSid);
        using var res = await browser.SendAsync(req);
        // 第三个实例省掉网页服务，只核真实页面路由已经认主并绑定会话。
        Check(res.StatusCode is HttpStatusCode.OK or HttpStatusCode.ServiceUnavailable, "浏览器未能经门户的正式路由绑定成员，HTTP " + (int)res.StatusCode);
    }
    async Task<HttpResponseMessage> Invoke(Member member, string method = "tools/call", string name = "whoami", string? header = null, string? val = null, string? path = null, bool modern = false)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, "http://127.0.0.1:" + broker + (path ?? "/connectors/work-orders/mcp"));
        req.Headers.Authorization = new("Bearer", member.Ticket); req.Headers.Accept.ParseAdd("application/json, text/event-stream");
        if (header != null) req.Headers.TryAddWithoutValidation(header, val);
        object parameters = method == "tools/call" ? new { name, arguments = new { } } : new { };
        if (modern)
        {
            req.Headers.Add("MCP-Protocol-Version", "2026-07-28"); req.Headers.Add("Mcp-Method", method); req.Headers.Add("Mcp-Name", name);
            parameters = new { name, arguments = new { }, _meta = new Dictionary<string,object> {
                ["io.modelcontextprotocol/protocolVersion"] = "2026-07-28", ["io.modelcontextprotocol/clientInfo"] = new { name = "jx-workspace-connectors", version = "1.0.0" },
                ["io.modelcontextprotocol/clientCapabilities"] = new { }, ["progressToken"] = 66, ["fixture/extra"] = "普通元数据仅属于本次调用" } };
        }
        req.Content = Json(new { jsonrpc = "2.0", id = 11, method, @params = parameters });
        return await browser.SendAsync(req, HttpCompletionOption.ResponseHeadersRead);
    }
    async Task Expect(Member member, HttpStatusCode expected, string why, string name = "whoami", string? header = null, string? val = null)
    { using var response = await Invoke(member, name: name, header: header, val: val); Check(response.StatusCode == expected, why + "，HTTP " + (int)response.StatusCode); }
    foreach (var m in members) { await Seed(m, m.Local); await Bind(m.Local); }
    foreach (var m in members) { using var res = await Invoke(m); Check(res.IsSuccessStatusCode && await res.Content.ReadAsStringAsync() == m.Label, "跨成员或跨租户的代发主体错误，HTTP " + (int)res.StatusCode); }
    async Task<string> OpenProtocolSession()
    {
        using var response = await Invoke(members[0], method: "initialize");
        Check(response.IsSuccessStatusCode && response.Headers.Contains("Mcp-Session-Id"), "有状态的连接器无法协商会话");
        var handle = response.Headers.GetValues("Mcp-Session-Id").Single();
        Check(handle != gateway.RemoteHandle, "真实外部协议会话标识进入了实例");
        return handle;
    }
    var handle = await OpenProtocolSession();
    await Expect(members[0], HttpStatusCode.OK, "本人的协议会话不可用", header: "Mcp-Session-Id", val: handle);
    await Expect(members[1], HttpStatusCode.NotFound, "另一个成员的协议会话可用", header: "Mcp-Session-Id", val: handle);
    await Expect(members[2], HttpStatusCode.NotFound, "另一个租户的协议会话可用", header: "Mcp-Session-Id", val: handle);
    await Expect(members[0], HttpStatusCode.NotFound, "实例能直接使用外部会话标识", header: "Mcp-Session-Id", val: gateway.RemoteHandle);
    async Task CloseProtocolSession(string currentHandle, HttpStatusCode expected)
    {
        using var end = new HttpRequestMessage(HttpMethod.Delete, "http://127.0.0.1:" + broker + "/connectors/work-orders/mcp");
        end.Headers.Authorization = new("Bearer", members[0].Ticket); end.Headers.Add("Mcp-Session-Id", currentHandle);
        using var ended = await browser.SendAsync(end); Check(ended.StatusCode == expected, "结束协议会话的 HTTP 状态有误");
        await Expect(members[0], HttpStatusCode.NotFound, "实例主动结束的协议会话仍能复用", header: "Mcp-Session-Id", val: currentHandle);
    }
    await CloseProtocolSession(handle, HttpStatusCode.NoContent);
    gateway.RefuseTermination = true;
    await CloseProtocolSession(await OpenProtocolSession(), HttpStatusCode.MethodNotAllowed);
    gateway.RefuseTermination = false;
    var previousHandle = await OpenProtocolSession();
    var before = gateway.Calls;
    await Expect(members[0], HttpStatusCode.BadRequest, "伪造身份头应拒绝", header: "X-Tenant-Id", val: members[2].Tenant.ToString());
    await Expect(members[0], HttpStatusCode.Forbidden, "未登记的工具应拒绝", name: "unlisted");
    await Expect(members[0], HttpStatusCode.Forbidden, "界面专用工具应拒绝", name: "ui_only");
    await Expect(members[0], HttpStatusCode.BadRequest, "镜像工具名不匹配应拒绝", header: "Mcp-Name", val: "other");
    using (var denied = await Invoke(members[0], method: "resources/read")) Check(denied.StatusCode == HttpStatusCode.Forbidden, "未开放的方法应拒绝");
    using (var catalog = await Invoke(members[0], method: "tools/list")) Check(catalog.StatusCode == HttpStatusCode.Forbidden, "实例不应看到上游的界面专用和未登记工具清单");
    using (var unknown = await Invoke(members[0], path: "/connectors/unknown/mcp")) Check(unknown.StatusCode == HttpStatusCode.NotFound, "未登记目标应拒绝");
    using (var query = await Invoke(members[0], path: "/connectors/work-orders/mcp?target=other")) Check(query.StatusCode == HttpStatusCode.BadRequest, "不允许查询指定目标");
    Check(gateway.Calls == before, "被拒的工具抵达代发");
    gateway.SseDirectory = true;
    await Expect(members[0], HttpStatusCode.OK, "SSE 格式的分页目录拒绝了有效工具");
    using (var modern = await Invoke(members[0], modern: true)) Check(modern.IsSuccessStatusCode && gateway.ModernPages == 2, "现代目录探测缺少协议保留字段或带出额外元数据");
    gateway.IgnoreMessageEvents = true;
    await Expect(members[0], HttpStatusCode.BadGateway, "命名 SSE 事件被作为目录答复");
    gateway.IgnoreMessageEvents = false;
    gateway.Hidden = true;
    await Expect(members[0], HttpStatusCode.Forbidden, "工具撤回模型可见性后仍可调用");
    gateway.Hidden = false; gateway.InvalidDirectory = true;
    await Expect(members[0], HttpStatusCode.BadGateway, "不相关的目录答复被信任");
    gateway.InvalidDirectory = false; gateway.SseDirectory = false; gateway.HopResponse = true;
    using (var hop = await Invoke(members[0]))
        Check(hop.IsSuccessStatusCode && hop.Content.Headers.ContentType == null && !hop.Headers.Contains("Mcp-Session-Id") && hop.Headers.RetryAfter == null, "网关动态逐跳头被转给了实例");
    gateway.HopResponse = false;
    await Expect(members[0], HttpStatusCode.UnsupportedMediaType, "请求动态逐跳 Content-Type 被转发", header: "Connection", val: "Content-Type");
    var good = await Seed(members[0], members[0].Local);
    await store.SetAsync(members[0].Local, good with { AccessToken = RandomValue() }, TimeSpan.FromHours(1));
    await Expect(members[0], HttpStatusCode.Unauthorized, "无法验签的访问令牌被转发");
    await Seed(members[0], members[0].Local); await Bind(members[0].Local);
    await Seed(members[0], members[0].Local, revision: 2);
    await Expect(members[0], HttpStatusCode.Unauthorized, "旧修订可以继续使用");
    await Bind(members[0].Local);
    await Seed(members[0], members[0].Local, revision: 2, membership: Guid.NewGuid());
    await Expect(members[0], HttpStatusCode.Unauthorized, "成员变更后旧绑定仍可用");
    await Seed(members[0], members[0].Local); await Bind(members[0].Local);
    await Seed(members[0], members[0].Local, remoteSid: Guid.NewGuid().ToString());
    await Expect(members[0], HttpStatusCode.Unauthorized, "身份服务会话变更后旧绑定仍可用");
    await Seed(members[0], members[0].Local); await Bind(members[0].Local);
    using var socket = new ClientWebSocket();
    socket.Options.SetRequestHeader("Host", "workspace.example.test");
    socket.Options.SetRequestHeader("Origin", site.Origin);
    socket.Options.SetRequestHeader("Cookie", "qian.sid=" + members[0].Local);
    using var socketTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
    await socket.ConnectAsync(new Uri("ws://127.0.0.1:" + front + "/socket"), socketTimeout.Token);
    using var oldStream = new HttpRequestMessage(HttpMethod.Get, "http://127.0.0.1:" + broker + "/connectors/work-orders/mcp");
    oldStream.Headers.Authorization = new("Bearer", members[0].Ticket); oldStream.Headers.Accept.ParseAdd("text/event-stream");
    using var streaming = await browser.SendAsync(oldStream, HttpCompletionOption.ResponseHeadersRead);
    Check(string.Equals(streaming.Content.Headers.ContentType?.MediaType, "text/event-stream", StringComparison.OrdinalIgnoreCase) &&
        streaming.Headers.TryGetValues("X-Accel-Buffering", out var buffering) && buffering.Single() == "no", "门户未流式返回");
    var replacement = RandomValue(); await Seed(members[0], replacement); await Bind(replacement);
    await Expect(members[0], HttpStatusCode.NotFound, "新登录会话复用了旧的协议会话", header: "Mcp-Session-Id", val: previousHandle);
    await gateway.StreamClosed.Task.WaitAsync(TimeSpan.FromSeconds(2));
    await socketClosed.Task.WaitAsync(TimeSpan.FromSeconds(2));
    async Task<HttpResponseMessage> Stream()
    {
        gateway.StreamClosed = new(TaskCreationOptions.RunContinuationsAsynchronously);
        using var request = new HttpRequestMessage(HttpMethod.Get, "http://127.0.0.1:" + broker + "/connectors/work-orders/mcp");
        request.Headers.Authorization = new("Bearer", members[0].Ticket);
        return await browser.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
    }
    using (var corrupt = await Stream())
    {
        store.FailRead = true;
        await gateway.StreamClosed.Task.WaitAsync(TimeSpan.FromSeconds(5));
        store.FailRead = false;
    }
    await Bind(replacement);
    using var rotating = await Stream();
    var gate = store.HoldNextRead();
    var delayed = Invoke(members[0]);
    await gate.Started.Task.WaitAsync(TimeSpan.FromSeconds(2));
    var callsBeforeRotation = gateway.Calls;
    var rotatedMember = members[0] with { Ticket = RandomValue() };
    File.WriteAllText(allocations[0].TicketFile, rotatedMember.Ticket);
    var afterRotation = RandomValue(); await Seed(rotatedMember, afterRotation); await Bind(afterRotation);
    gate.Continue.TrySetResult();
    using (var stale = await delayed) Check(stale.StatusCode == HttpStatusCode.Unauthorized && gateway.Calls == callsBeforeRotation, "核验中的旧票据越过轮换，使用了新绑定");
    await Expect(members[0], HttpStatusCode.Unauthorized, "旧实例票据轮换后仍可用");
    await gateway.StreamClosed.Task.WaitAsync(TimeSpan.FromSeconds(2));
    await Expect(rotatedMember, HttpStatusCode.OK, "新票据和重新绑定的会话应能使用");
    var revokeGate = store.HoldNextRead();
    var pendingRevoke = Invoke(rotatedMember);
    await revokeGate.Started.Task.WaitAsync(TimeSpan.FromSeconds(2));
    var callsBeforeRevoke = gateway.Calls;
    File.Delete(allocations[0].TicketFile);
    revokeGate.Continue.TrySetResult();
    using (var stale = await pendingRevoke) Check(stale.StatusCode == HttpStatusCode.Unauthorized && gateway.Calls == callsBeforeRevoke, "验签期间移除票据后，旧请求仍然抵达代发");
    await Expect(rotatedMember, HttpStatusCode.Unauthorized, "撤销后新票据仍可用");
    await Expect(members[1], HttpStatusCode.OK, "别人的票据轮换不应停掉此成员");
    Console.WriteLine("通过：真实门户绑定、三成员两租户、独立验签、工具与方法、会话修订、换绑中止 WebSocket 和 SSE、核验中轮换票据与撤销。");
}
finally { await runtime.StopAsync(); dir.Delete(true); }

sealed record Member(Guid Tenant, Guid Subject)
{
    internal Guid Membership { get; } = Guid.NewGuid();
    internal string Sid { get; } = Guid.NewGuid().ToString();
    internal string Local { get; } = Guid.NewGuid().ToString("N");
    internal string Ticket { get; init; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    internal string Label { get; } = "fixture-" + Guid.NewGuid().ToString("N")[..8];
    public override string ToString() => "TestMember";
}
sealed class Stub(Func<HttpRequestMessage,HttpResponseMessage> send) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => Task.FromResult(send(request));
}
sealed class TestSessions : ISessionRegistry
{
    private readonly InMemorySessionStore store = new();
    internal bool FailRead;
    internal sealed record Gate(TaskCompletionSource Started, TaskCompletionSource Continue);
    private Gate? held;
    internal Gate HoldNextRead() => held = new(new(TaskCreationOptions.RunContinuationsAsynchronously), new(TaskCreationOptions.RunContinuationsAsynchronously));
    public async Task<SessionData?> GetAsync(string id, CancellationToken ct = default)
    {
        if (Interlocked.Exchange(ref held, null) is { } gate)
        {
            gate.Started.TrySetResult();
            await gate.Continue.Task.WaitAsync(ct);
        }
        if (FailRead) throw new JsonException();
        return await store.GetAsync(id, ct);
    }
    public Task SetAsync(string id, SessionData data, TimeSpan ttl, CancellationToken ct = default) => store.SetAsync(id, data, ttl, ct);
    public Task DeleteAsync(string id, CancellationToken ct = default) => store.DeleteAsync(id, ct);
    public Task<bool> RenewAsync(string id, TimeSpan ttl, CancellationToken ct = default) => store.RenewAsync(id, ttl, ct);
    public Task<int> RevokeUserAsync(string userId, CancellationToken ct = default) => store.RevokeUserAsync(userId, ct);
    public Task<int> ApplyLogoutAsync(OidcLogoutToken logout, CancellationToken ct = default) => store.ApplyLogoutAsync(logout, ct);
    public Task<bool> TryUseNonceAsync(string purpose, string nonce, TimeSpan ttl, CancellationToken ct = default) => store.TryUseNonceAsync(purpose, nonce, ttl, ct);
}
