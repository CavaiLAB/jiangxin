using System.Net.Http.Headers;
using Kun.Security;
using System.Security.Cryptography;
using System.Text;
using Kun.Identity;
using Kun.Identity.Client;
using Yarp.ReverseProxy.Forwarder;

internal sealed class WorkspaceInstances
{
    private readonly Dictionary<(Guid, Guid), WorkspaceInstance> instances;
    internal WorkspaceInstances(WorkspaceOptions site)
    {
        instances = site.Instances.ToDictionary(i => (i.Tenant, i.Subject), i => new WorkspaceInstance(i));
        if (instances.Values.Select(i => i.Address).Distinct().Count() != instances.Count ||
            instances.Values.Select(i => i.TicketFingerprint).Distinct().Count() != instances.Count)
            throw new InvalidOperationException("每个工作区必须独占实例和实例票据");
    }

    internal WorkspaceInstance? ForUser(Principal? user) =>
        user is { Kind: PrincipalKind.User, Actor: null, MembershipId: not null } && Guid.TryParse(user.TenantId, out var tenant) &&
        Guid.TryParse(user.Subject, out var subject) ? instances.GetValueOrDefault((tenant, subject)) : null;

    internal async Task<InstanceAccess?> ResolveAccessAsync(HttpContext http)
    {
        if (http.Request.Headers.Authorization.Count != 1 || !AuthenticationHeaderValue.TryParse(http.Request.Headers.Authorization, out var auth) ||
            !string.Equals(auth.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase) || auth.Parameter is not { Length: > 0 and <= 512 } key)
            return null;
        var fingerprint = WorkspaceInstance.Fingerprint(key);
        var instance = instances.Values.SingleOrDefault(i => CryptographicOperations.FixedTimeEquals(fingerprint, i.TicketHash));
        if (instance?.Session is not { } session) return null;
        // 只从票据所属实例取当前绑定。即使取令牌触发刷新，也要重新核对这份会话及归属。
        var ct = http.RequestAborted;
        var sessions = http.RequestServices.GetRequiredService<ISessionStore>();
        if (!instance.Owns(await sessions.GetAsync(session, ct))) return null;
        var owner = new DefaultHttpContext { RequestServices = http.RequestServices };
        owner.Request.Headers.Cookie = "qian.sid=" + session;
        var token = await http.RequestServices.GetRequiredService<IdentitySessionTokens>().GetAccessTokenAsync(owner, ct);
        if (token is null) return null;
        var verified = await sessions.GetAsync(session, ct);
        return instance.Session == session && instance.Owns(verified) && verified!.AccessToken == token ? new(instance, session, token) : null;
    }

    internal async Task ModelAsync(HttpContext http, string path)
    {
        var target = (http.Request.Method, path) switch
        {
            ("GET", "catalog") => "/api/models/available",
            ("GET", "v1/models") => "/api/models/v1/models",
            ("POST", "v1/chat/completions") => "/api/models/v1/chat/completions",
            _ => null
        };
        if (target is null) { http.Response.StatusCode = 404; return; }
        var access = await ResolveAccessAsync(http);
        if (access is null) { http.Response.StatusCode = 401; return; }
        var ct = http.RequestAborted;
        using var request = new HttpRequestMessage(new HttpMethod(http.Request.Method), target);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access.Token);
        if (http.Request.Method == "POST")
        {
            request.Content = new StreamContent(http.Request.Body);
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        }
        using var client = http.RequestServices.GetRequiredService<IHttpClientFactory>().CreateClient("kun");
        using var reply = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        http.Response.StatusCode = (int)reply.StatusCode;
        http.Response.ContentType = reply.Content.Headers.ContentType?.ToString();
        http.Response.Headers.CacheControl = "no-store";
        await reply.Content.CopyToAsync(http.Response.Body, ct);
    }
}

internal sealed class InstanceAccess(WorkspaceInstance instance, string session, string token)
{
    internal WorkspaceInstance Instance { get; } = instance;
    internal string Session { get; } = session;
    internal string Token { get; } = token;
}

internal sealed class WorkspaceInstance
{
    private readonly InstanceOptions config;
    private readonly HttpMessageInvoker transport = new(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, UseCookies = false, ActivityHeadersPropagator = null });
    private readonly SemaphoreSlim exchange = new(1);
    private string? startup, cookie;
    private string? session;
    internal Uri Address => config.Address;
    internal byte[] TicketHash { get; }
    internal string TicketFingerprint => Convert.ToHexString(TicketHash);
    internal string? Session => Volatile.Read(ref session);

    internal WorkspaceInstance(InstanceOptions config)
    {
        this.config = config;
        var ticket = File.ReadAllText(config.TicketFile).Trim();
        if (ticket.Length is < 32 or > 512 || config.Tenant == Guid.Empty || config.Subject == Guid.Empty ||
            config.Address.Scheme != "http" || config.Address.UserInfo.Length != 0 || config.Address.PathAndQuery != "/")
            throw new InvalidOperationException("工作区实例配置无效");
        TicketHash = Fingerprint(ticket);
    }
    internal static byte[] Fingerprint(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
    internal void BindSession(string sid) => Volatile.Write(ref session, sid);

    internal bool Owns(SessionData? stored) => stored != null && Guid.TryParse(stored.UserId, out var subject) && subject == config.Subject &&
        Guid.TryParse(stored.TenantId, out var tenant) && tenant == config.Tenant;

    internal async Task ProxyAsync(HttpContext http, IHttpForwarder forwarder, Uri origin, string sid)
    {
        var ct = http.RequestAborted;
        string? instanceCookie;
        try { instanceCookie = await CookieAsync(origin, ct); }
        catch (HttpRequestException) { instanceCookie = null; }
        if (instanceCookie is null)
        {
            http.Response.StatusCode = 503;
            http.Response.Headers.RetryAfter = "3";
            http.Response.Headers.CacheControl = "no-store";
            await http.Response.WriteAsync("工作区正在启动，请稍后刷新。", ct);
            return;
        }
        using var connection = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var monitor = http.WebSockets.IsWebSocketRequest ? MonitorAsync(http.RequestServices.GetRequiredService<ISessionStore>(), sid, connection) : Task.CompletedTask;
        try
        {
            var error = await forwarder.SendAsync(http, Address.AbsoluteUri, transport, new ForwarderRequestConfig { ActivityTimeout = TimeSpan.FromMinutes(10) },
                new InstanceHeaders(instanceCookie, origin.Authority), connection.Token);
            if (error != ForwarderError.None && !http.Response.HasStarted) http.Response.StatusCode = 502;
        }
        finally { await connection.CancelAsync(); await monitor; }
    }

    internal async Task MonitorAsync(ISessionStore sessions, string sid, CancellationTokenSource connection, bool requireBinding = false)
    {
        using var clock = new PeriodicTimer(TimeSpan.FromSeconds(10));
        try
        {
            while (await clock.WaitForNextTickAsync(connection.Token))
                if (requireBinding && Session != sid || !Owns(await sessions.GetAsync(sid, connection.Token))) { await connection.CancelAsync(); return; }
        }
        catch (OperationCanceledException) when (connection.IsCancellationRequested) { }
        catch (StackExchange.Redis.RedisException) { await connection.CancelAsync(); }
    }

    private async Task<string?> CookieAsync(Uri origin, CancellationToken ct)
    {
        await exchange.WaitAsync(ct);
        try
        {
            string token;
            try { token = (await File.ReadAllTextAsync(config.TokenFile, ct)).Trim(); }
            catch (FileNotFoundException) { return null; }
            if (token == startup && cookie != null) return cookie;
            if (token.Length is 0 or > 512) return null;
            using var req = new HttpRequestMessage(HttpMethod.Get, new Uri(Address, "/?token=" + Uri.EscapeDataString(token)));
            req.Headers.Host = origin.Authority;
            using var res = await transport.SendAsync(req, ct);
            if ((int)res.StatusCode is < 200 or >= 400 || !res.Headers.TryGetValues("Set-Cookie", out var values)) return null;
            var auth = values.Select(v => v.Split(';')[0]).SingleOrDefault(v => v.StartsWith("dsh-auth-", StringComparison.Ordinal));
            if (auth == null) return null;
            startup = token; cookie = auth;
            return cookie;
        }
        finally { exchange.Release(); }
    }
}

internal sealed class InstanceHeaders(string cookie, string host) : HttpTransformer
{
    public override async ValueTask TransformRequestAsync(HttpContext ctx, HttpRequestMessage request, string prefix, CancellationToken ct)
    {
        await base.TransformRequestAsync(ctx, request, prefix, ct);
        request.Headers.Remove("Cookie");
        request.Headers.Authorization = null;
        request.Headers.Remove("X-CSRF-Token");
        request.Headers.TryAddWithoutValidation("Cookie", cookie);
        request.Headers.Host = host;
    }
    public override async ValueTask<bool> TransformResponseAsync(HttpContext ctx, HttpResponseMessage? res, CancellationToken ct)
    {
        var copy = await base.TransformResponseAsync(ctx, res, ct);
        ctx.Response.Headers.Remove("Set-Cookie");
        ctx.Response.Headers.CacheControl = "private, no-store";
        return copy;
    }
}
