using System.Diagnostics;
using System.Text.Json;

var builder = DistributedApplication.CreateBuilder(args);
var devEnv = Path.GetFullPath("..", builder.AppHostDirectory);
var repo = Path.GetFullPath("../..", devEnv);
var state = Path.GetFullPath(Environment.GetEnvironmentVariable("JX_DEVENV_STATE")
    ?? Path.Combine(builder.AppHostDirectory, ".dev"), repo);
var rawKun = Environment.GetEnvironmentVariable("JX_DEVENV_KUN_ROOT");
var kun = string.IsNullOrWhiteSpace(rawKun) ? null : Path.GetFullPath(rawKun, repo);
var script = Path.Combine(devEnv, "dev-env.sh");

if (OperatingSystem.IsWindows())
{
    Console.Error.WriteLine("本机联调脚本需要 bash 和 Unix 开发工具，使用方法见 tools/dev-env/README.md。");
    return 1;
}

Directory.CreateDirectory(state, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
FileStream instanceLock;
try
{
    instanceLock = File.Open(Path.Combine(state, ".apphost.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
}
catch (IOException ex)
{
    Console.Error.WriteLine($"无法独占状态目录 {state}。已有实例在运行时请复用其 Dashboard。{ex.Message}");
    return 1;
}
using var heldLock = instanceLock;

// 先确定回环端口和本机凭据，让容器、宿主与登录回调使用同一份配置。
var prepare = new ProcessStartInfo("bash")
{
    WorkingDirectory = repo,
    ArgumentList = { script, "aspire-prepare" },
    Environment =
    {
        ["JX_DEVENV_STATE"] = state,
        ["JX_DEVENV_APPHOST_PID"] = Environment.ProcessId.ToString()
    }
};
if (kun is not null)
{
    prepare.Environment["JX_DEVENV_KUN_ROOT"] = kun;
}
using var preparation = Process.Start(prepare)!;
await preparation.WaitForExitAsync();
if (preparation.ExitCode != 0)
{
    return preparation.ExitCode;
}

var endpoints = JsonSerializer.Deserialize<Endpoints>(File.ReadAllText(Path.Combine(state, "endpoints.json")),
    JsonSerializerOptions.Web)!;
var infra = endpoints.Infrastructure;
var postgres = builder.AddContainer("postgres", "postgres", "16-alpine")
    .WithContainerName(infra.PgContainer)
    .WithContainerRuntimeArgs("--restart=unless-stopped", "--env-file", Path.Combine(state, "secrets", "pg.env"))
    .WithVolume(infra.PgVolume, "/var/lib/postgresql/data")
    .WithEndpoint(port: infra.PgPort, targetPort: 5432, scheme: "tcp", isProxied: false)
    .WithEndpoint("tcp", endpoint => endpoint.TargetHost = "127.0.0.1");
var redis = builder.AddContainer("redis", "redis", "7-alpine")
    .WithContainerName(infra.RedisContainer)
    .WithContainerRuntimeArgs("--restart=unless-stopped")
    .WithVolume(infra.PgVolume + "-redis", "/data")
    .WithArgs("redis-server", "--appendonly", "yes")
    .WithEndpoint(port: infra.RedisPort, targetPort: 6379, scheme: "tcp", isProxied: false)
    .WithEndpoint("tcp", endpoint => endpoint.TargetHost = "127.0.0.1");

var autoSeed = Environment.GetEnvironmentVariable("JX_DEVENV_AUTO_SEED") == "1";
var pages = KunResource("pages");
var build = KunResource("build").WithEnvironment("JX_DEVENV_SKIP_PAGES", "1");
var migrate = KunResource("migrate").WaitForCompletion(build).WaitFor(postgres).WaitFor(redis);
var mock = builder.AddExecutable("mock-model", "node", repo, "tools/mock-model/server.mjs")
    .WithEnvironment("MOCK_MODEL_HOST", "127.0.0.1")
    .WithEnvironment("MOCK_MODEL_PORT", endpoints.Upstream.BaseUrl.Port.ToString())
    .WithEnvironment("MOCK_MODEL_LOG", Path.Combine(state, "logs", "mock-model-requests.jsonl"))
    .WithHttpEndpoint(port: endpoints.Upstream.BaseUrl.Port, isProxied: false)
    .WithHttpHealthCheck("/healthz");
var runnerTokenPath = Path.Combine(state, "secrets", "mcp-runner-token");
if (endpoints.McpRunner is { } mcpRunner && File.Exists(runnerTokenPath))
{
    builder.AddExecutable("mcp-runner", "node", repo, "tools/mcp-runner/server.mjs")
        .WithEnvironment("MCP_RUNNER_HOST", "127.0.0.1")
        .WithEnvironment("MCP_RUNNER_PORT", mcpRunner.BaseUrl.Port.ToString())
        .WithEnvironment("MCP_RUNNER_TOKEN", File.ReadAllText(runnerTokenPath).Trim())
        .WithEnvironment("MCP_RUNNER_WORK_DIR", Path.Combine(state, "data", "mcp-runner"))
        .WithHttpEndpoint(port: mcpRunner.BaseUrl.Port, isProxied: false)
        .WithHttpHealthCheck("/healthz");
}
var platform = KunResource("platform")
    .WithOtlpExporter()
    .WithEnvironment("KUN_Observability__Edition", "standalone-aspire")
    .WithEnvironment("KUN_Observability__ServiceName", "kun-platform")
    .WithHttpEndpoint(port: endpoints.Issuer.Port, isProxied: false)
    .WithHttpHealthCheck("/readyz")
    .WaitForCompletion(migrate)
    .WaitForCompletion(pages);
if (endpoints.Ota is { } otaService)
{
    KunResource("ota")
        .WithOtlpExporter()
        .WithHttpEndpoint(port: otaService.BaseUrl.Port, isProxied: false)
        .WithHttpHealthCheck("/healthz")
        .WaitFor(platform);
}
var gateway = KunResource("gateway")
    .WithOtlpExporter()
    .WithEnvironment("KUN_Observability__Edition", "standalone-aspire")
    .WithEnvironment("KUN_Observability__ServiceName", "kun-gateway")
    .WithHttpEndpoint(port: endpoints.Gateway.Port, isProxied: false)
    .WithHttpsEndpoint(port: endpoints.GatewayTls.Port, isProxied: false)
    .WithHttpHealthCheck("/readyz", endpointName: "http")
    .WithUrl(endpoints.Admin, "管理端")
    .WaitFor(platform)
    .WaitForCompletion(pages);
if (autoSeed)
{
    builder.AddExecutable("seed", "node", repo, Path.Combine(devEnv, "lib", "seed.mjs"), state)
        .WaitFor(gateway).WaitFor(mock);
}

// 两个入口各自写回宿主托管的目录，仅依赖前端初始产物，不再受 Kun C# 编译状态拖累而无法启动。
foreach (var entry in new[] { "admin", "auth" })
{
    builder.AddExecutable($"{entry}-watch", "pnpm", Path.Combine(repo, "apps", "console"),
        "exec", "vite", "build", "--watch", "--config", $"vite.{entry}.config.ts").WaitForCompletion(pages);
}

Console.WriteLine($"platform（桌面登录） {endpoints.Issuer}  gateway（平台 API） {endpoints.Gateway}");
Console.WriteLine(autoSeed
    ? $"管理端 {endpoints.Admin}（seed 成功后可登录），账号文件 {Path.Combine(state, "accounts.json")}"
    : $"管理端 {endpoints.Admin}（首次启动请在页面右侧手动创建超级管理员；需要自动预置演示数据时设 JX_DEVENV_AUTO_SEED=1）");
await builder.Build().RunAsync();
return 0;

IResourceBuilder<ExecutableResource> KunResource(string name)
{
    var resource = builder.AddExecutable(name, "bash", repo, script, $"aspire-{name}")
        .WithEnvironment("JX_DEVENV_STATE", state)
        .WithEnvironment("JX_DEVENV_AUTO_SEED", autoSeed ? "1" : "0");
    return kun is null ? resource : resource.WithEnvironment("JX_DEVENV_KUN_ROOT", kun);
}

record Endpoints(Uri Issuer, Uri Gateway, Uri GatewayTls, string Admin, Upstream Upstream, Infrastructure Infrastructure, Upstream? McpRunner = null, Upstream? Ota = null);
record Upstream(Uri BaseUrl);
record Infrastructure(int PgPort, int RedisPort, string PgContainer, string PgVolume, string RedisContainer);
