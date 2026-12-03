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
            instances.Values.Select(i => Convert.ToHexString(i.TicketHash!)).Distinct().Count() != instances.Count)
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
        var matches = new List<(WorkspaceInstance Instance, WorkspaceBinding? Session)>();
        foreach (var candidate in instances.Values)
            if (candidate.TryMatchTicket(fingerprint, out var binding)) matches.Add((candidate, binding));
        if (matches.Count != 1)
        {
            foreach (var duplicate in matches) duplicate.Instance.Revoke(duplicate.Session);
            return null;
        }
        var (instance, session) = matches[0];
        if (session is null) return null;
        var token = await instance.GetBoundTokenAsync(http.RequestServices, session, http.RequestAborted);
        if (token is null) return null;
        return new(instance, session, token);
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
        using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(http.RequestAborted, access.Session.Revoked);
        var ct = lifetime.Token;
        using var request = new HttpRequestMessage(new HttpMethod(http.Request.Method), target);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access.Token);
        if (http.Request.Method == "POST")
        {
            request.Content = new StreamContent(http.Request.Body);
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        }
        using var client = http.RequestServices.GetRequiredService<IHttpClientFactory>().CreateClient("kun");
        var monitor = access.Instance.MonitorAsync(http.RequestServices, access.Session, lifetime);
        try
        {
            using var reply = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            http.Response.StatusCode = (int)reply.StatusCode;
            http.Response.ContentType = reply.Content.Headers.ContentType?.ToString();
            http.Response.Headers.CacheControl = "no-store";
            await reply.Content.CopyToAsync(http.Response.Body, ct);
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { http.Abort(); }
        finally { await lifetime.CancelAsync(); await monitor; }
    }
}

internal sealed class InstanceAccess(WorkspaceInstance instance, WorkspaceBinding session, string token)
{
    internal WorkspaceInstance Instance { get; } = instance;
    internal WorkspaceBinding Session { get; } = session;
    internal string Token { get; } = token;
}

internal sealed record WorkspaceMember(string Issuer, string Tenant, string Subject, string Membership, string ProviderSession, long Revision)
{
    internal static WorkspaceMember? From(Principal p) =>
        p is { Kind: PrincipalKind.User, Actor: null, TenantId.Length: > 0, MembershipId.Length: > 0, SessionId.Length: > 0, IdentityRevision: { } rev }
            ? new(p.Issuer, p.TenantId, p.Subject, p.MembershipId, p.SessionId, rev) : null;
    public override string ToString() => "WorkspaceMember";
}

internal sealed class WorkspaceBinding(string browserSession, WorkspaceMember member)
{
    private readonly CancellationTokenSource revoked = new();
    private readonly Dictionary<(string Connector, string Handle), (string Upstream, DateTimeOffset LastUsed)> protocolSessions = new();
    internal string BrowserSession { get; } = browserSession;
    internal WorkspaceMember Member { get; } = member;
    internal CancellationToken Revoked => revoked.Token;
    internal void Revoke() => revoked.Cancel();

    internal string? BeginProtocolSession(string connector, string upstream)
    {
        lock (protocolSessions)
        {
            var now = DateTimeOffset.UtcNow;
            foreach (var pair in protocolSessions.Where(item => now - item.Value.LastUsed >= TimeSpan.FromHours(1)).ToArray())
                protocolSessions.Remove(pair.Key);
            if (Revoked.IsCancellationRequested || protocolSessions.Count >= 128) return null;
            var handle = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            protocolSessions.Add((connector, handle), (upstream, now));
            return handle;
        }
    }
    internal string? ResolveProtocolSession(string connector, string handle)
    {
        lock (protocolSessions)
        {
            var key = (connector, handle);
            var now = DateTimeOffset.UtcNow;
            if (Revoked.IsCancellationRequested || !protocolSessions.TryGetValue(key, out var item)) return null;
            if (now - item.LastUsed >= TimeSpan.FromHours(1)) { protocolSessions.Remove(key); return null; }
            protocolSessions[key] = (item.Upstream, now);
            return item.Upstream;
        }
    }
    internal void EndProtocolSession(string connector, string handle)
    {
        lock (protocolSessions) protocolSessions.Remove((connector, handle));
    }
}

internal sealed class WorkspaceInstance
{
    private readonly InstanceOptions config;
    private readonly HttpMessageInvoker transport = new(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, UseCookies = false, ActivityHeadersPropagator = null });
    private readonly SemaphoreSlim exchange = new(1);
    private string? startup, cookie;
    private readonly object bindingLock = new();
    private WorkspaceBinding? session;
    internal Uri Address => config.Address;
    private byte[]? ticketHash;
    internal byte[]? TicketHash => Volatile.Read(ref ticketHash);
    internal WorkspaceBinding? Session => Volatile.Read(ref session);

    internal WorkspaceInstance(InstanceOptions config)
    {
        this.config = config;
        ticketHash = ReadTicket();
        if (ticketHash is null || config.Tenant == Guid.Empty || config.Subject == Guid.Empty ||
            config.Address.Scheme != "http" || config.Address.UserInfo.Length != 0 || config.Address.PathAndQuery != "/")
            throw new InvalidOperationException("工作区实例配置无效");
    }
    internal static byte[] Fingerprint(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
    private byte[]? ReadTicket()
    {
        try
        {
            if (new FileInfo(config.TicketFile).Length > 516) return null;
            var key = File.ReadAllText(config.TicketFile).Trim();
            return key.Length is >= 32 and <= 512 && !key.Any(char.IsWhiteSpace) ? Fingerprint(key) : null;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { return null; }
    }

    private byte[]? RefreshTicket()
    {
        lock (bindingLock)
        {
            var fresh = ReadTicket();
            if (fresh is null || ticketHash is null || !CryptographicOperations.FixedTimeEquals(fresh, ticketHash))
            {
                Volatile.Write(ref ticketHash, fresh);
                Revoke(Session);
            }
            return fresh;
        }
    }
    internal bool TryMatchTicket(byte[] fingerprint, out WorkspaceBinding? binding)
    {
        lock (bindingLock)
        {
            binding = null;
            if (RefreshTicket() is not { } hash || !CryptographicOperations.FixedTimeEquals(fingerprint, hash)) return false;
            binding = session;
            return true;
        }
    }
    internal void Revoke(WorkspaceBinding? expected)
    {
        lock (bindingLock)
            if (expected != null && Session == expected) Interlocked.Exchange(ref session, null)?.Revoke();
    }
    internal WorkspaceBinding? BindSession(string sid, Principal principal)
    {
        if (WorkspaceMember.From(principal) is not { } member || !Guid.TryParse(member.Tenant, out var tenant) || tenant != config.Tenant ||
            !Guid.TryParse(member.Subject, out var subject) || subject != config.Subject) return null;
        lock (bindingLock)
        {
            if (RefreshTicket() is null) return null;
            if (session?.BrowserSession == sid && session.Member == member) return session;
            var next = new WorkspaceBinding(sid, member);
            Interlocked.Exchange(ref session, next)?.Revoke();
            return next;
        }
    }
    internal async Task<string?> GetBoundTokenAsync(IServiceProvider services, WorkspaceBinding binding, CancellationToken ct)
    {
        if (!IsCurrent(binding)) return null;
        var owner = new DefaultHttpContext { RequestServices = services, RequestAborted = ct };
        owner.Request.Headers.Cookie = "qian.sid=" + binding.BrowserSession;
        try
        {
            var access = await services.GetRequiredService<IdentitySessionTokens>().GetValidatedAccessAsync(owner, ct);
            if (access is not null && WorkspaceMember.From(access.Principal) == binding.Member && IsCurrent(binding))
                return access.AccessToken;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { /* 会话存储、验签或解码出错都关闭这一绑定，其它用户的会话不受影响。 */ }
        Revoke(binding);
        return null;
    }

    private bool IsCurrent(WorkspaceBinding binding)
    {
        lock (bindingLock) return RefreshTicket() != null && Session == binding;
    }

    internal async Task ProxyAsync(HttpContext http, IHttpForwarder forwarder, Uri origin, WorkspaceBinding binding)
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
        using var connection = CancellationTokenSource.CreateLinkedTokenSource(ct, binding.Revoked);
        var monitor = http.WebSockets.IsWebSocketRequest ? MonitorAsync(http.RequestServices, binding, connection) : Task.CompletedTask;
        try
        {
            var error = await forwarder.SendAsync(http, Address.AbsoluteUri, transport, new ForwarderRequestConfig { ActivityTimeout = TimeSpan.FromMinutes(10) },
                new InstanceHeaders(instanceCookie, origin.Authority), connection.Token);
            if (error != ForwarderError.None && !http.Response.HasStarted) http.Response.StatusCode = 502;
        }
        finally { await connection.CancelAsync(); await monitor; }
    }

    internal async Task MonitorAsync(IServiceProvider services, WorkspaceBinding binding, CancellationTokenSource connection)
    {
        using var clock = new PeriodicTimer(TimeSpan.FromSeconds(2));
        try
        {
            while (await clock.WaitForNextTickAsync(connection.Token))
                if (await GetBoundTokenAsync(services, binding, connection.Token) is null) { await connection.CancelAsync(); return; }
        }
        catch (OperationCanceledException) when (connection.IsCancellationRequested) { }
        catch (Exception) { await connection.CancelAsync(); }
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
