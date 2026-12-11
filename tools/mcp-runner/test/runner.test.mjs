import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateRunnerSpec } from '../runner-pool.mjs';
import { createMcpRunnerServer } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_SCRIPT = path.join(__dirname, 'fixture-mcp-stdio.mjs');
const TEST_TOKEN = 'test-internal-runner-token-2026';

async function startTestRunner(overrides = {}) {
  const workRoot = mkdtempSync(path.join(tmpdir(), 'jx-runner-test-'));
  const app = createMcpRunnerServer({
    token: TEST_TOKEN,
    workRoot,
    idleTimeoutMs: overrides.idleTimeoutMs ?? 120,
    reapIntervalMs: overrides.reapIntervalMs ?? 30,
    allowFixtureNode: true,
    fixtureScriptPath: FIXTURE_SCRIPT,
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const address = app.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    app,
    async cleanup() {
      await app.close();
      rmSync(workRoot, { recursive: true, force: true });
    },
  };
}

test('validateRunnerSpec 严格放行合法 npx/uvx 包名并拦截命令注入与危险环境变量', () => {
  const okNpx = validateRunnerSpec({
    connectorId: 'logistics-map',
    command: 'npx',
    args: ['-y', '@enterprise/logistics-mcp-server@1.2.0'],
    deploymentMode: 'on_demand',
    env: { API_SECRET_KEY: 'val-123456' },
  });
  assert.equal(okNpx.command, 'npx');
  assert.equal(okNpx.deploymentMode, 'on_demand');

  const okUvx = validateRunnerSpec({
    connectorId: 'spc-analyzer',
    command: 'uvx',
    args: ['mcp-server-spc'],
    deploymentMode: 'warm',
    env: {},
  });
  assert.equal(okUvx.command, 'uvx');
  assert.equal(okUvx.deploymentMode, 'warm');

  assert.throws(
    () =>
      validateRunnerSpec({
        connectorId: 'bad-cmd',
        command: 'bash',
        args: ['-c', 'id'],
      }),
    /仅允许运行受控命令 npx 或 uvx/,
  );

  assert.throws(
    () =>
      validateRunnerSpec({
        connectorId: 'bad-eval',
        command: 'npx',
        args: ['-e', 'process.exit(1)'],
      }),
    /禁止使用代码执行或调试参数/,
  );

  assert.throws(
    () =>
      validateRunnerSpec({
        connectorId: 'bad-meta',
        command: 'npx',
        args: ['pkg;whoami'],
      }),
    /非法控制字符或 Shell 元字符/,
  );

  assert.throws(
    () =>
      validateRunnerSpec({
        connectorId: 'bad-path',
        command: 'uvx',
        args: ['../local-script'],
      }),
    /禁止传入本地文件系统路径参数/,
  );

  assert.throws(
    () =>
      validateRunnerSpec({
        connectorId: 'bad-url',
        command: 'npx',
        args: ['https://evil.example.com/pkg.tgz'],
      }),
    /禁止直接从远程 URL/,
  );

  assert.throws(
    () =>
      validateRunnerSpec({
        connectorId: 'bad-env',
        command: 'npx',
        args: ['-y', '@scope/mcp-pkg'],
        env: { NODE_OPTIONS: '--require /tmp/evil.js' },
      }),
    /禁止覆盖系统受保护环境变量/,
  );
});

test('HTTP 接口鉴权校验：/healthz 免鉴权，受保护端点拒绝缺失或错误令牌', async () => {
  const ctx = await startTestRunner();
  try {
    const healthRes = await fetch(`${ctx.baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);

    const noAuthRes = await fetch(`${ctx.baseUrl}/v1/runners`);
    assert.equal(noAuthRes.status, 401);

    const wrongAuthRes = await fetch(`${ctx.baseUrl}/v1/runners`, {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    assert.equal(wrongAuthRes.status, 401);
  } finally {
    await ctx.cleanup();
  }
});

test('on_demand 按需唤醒模式：登记时休眠、首次请求拉起、并发请求复用且空闲超时自动回收', async () => {
  const ctx = await startTestRunner({ idleTimeoutMs: 140, reapIntervalMs: 30 });
  const authHeaders = {
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
  };

  try {
    const spec = {
      command: 'node',
      args: [FIXTURE_SCRIPT],
      deploymentMode: 'on_demand',
      env: { UPSTREAM_API_KEY: 'sk-secret-alpha-9988' },
    };

    const ensureRes = await fetch(`${ctx.baseUrl}/v1/runners/mes-stdio/ensure`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(spec),
    });
    assert.equal(ensureRes.status, 200);
    const initialStatus = await ensureRes.json();
    assert.equal(initialStatus.state, 'sleeping');
    assert.equal(initialStatus.pid, null);

    // 并发发起两个均使用 id=1 的 tools/call 请求，验证内部请求序号隔离不会串包
    const [callA, callB] = await Promise.all([
      fetch(`${ctx.baseUrl}/v1/runners/mes-stdio/mcp`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          spec,
          rpc: {
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'query_work_order', arguments: { orderNo: 'WO-101' } },
          },
        }),
      }).then((r) => r.json()),
      fetch(`${ctx.baseUrl}/v1/runners/mes-stdio/mcp`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          spec,
          rpc: {
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'query_work_order', arguments: { orderNo: 'WO-202' } },
          },
        }),
      }).then((r) => r.json()),
    ]);

    assert.equal(callA.id, 1);
    assert.equal(callB.id, 1);
    const dataA = JSON.parse(callA.result.content[0].text);
    const dataB = JSON.parse(callB.result.content[0].text);
    assert.equal(dataA.orderNo, 'WO-101');
    assert.equal(dataB.orderNo, 'WO-202');
    assert.equal(dataA.pid, dataB.pid);
    assert.equal(dataA.keyFingerprint, '9988');

    // 等待超过空闲阈值，验证子进程被自动回收回 sleeping
    await new Promise((r) => setTimeout(r, 260));
    const afterIdle = await fetch(`${ctx.baseUrl}/v1/runners/mes-stdio`, {
      headers: authHeaders,
    }).then((r) => r.json());
    assert.equal(afterIdle.state, 'sleeping');
    assert.equal(afterIdle.pid, null);
  } finally {
    await ctx.cleanup();
  }
});

test('warm 极速热备模式、密钥轮换自动重启与 stderr 密文脱敏', async () => {
  const ctx = await startTestRunner({ idleTimeoutMs: 10_000 });
  const authHeaders = {
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
  };

  try {
    const warmSpecV1 = {
      command: 'node',
      args: [FIXTURE_SCRIPT],
      deploymentMode: 'warm',
      env: { UPSTREAM_API_KEY: 'sk-topsecret-v1-1111' },
    };

    const ensureRes = await fetch(`${ctx.baseUrl}/v1/runners/warm-connector/ensure`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(warmSpecV1),
    });
    assert.equal(ensureRes.status, 200);
    const warmStatus = await ensureRes.json();
    assert.equal(warmStatus.state, 'running');
    assert.equal(typeof warmStatus.pid, 'number');

    // 密钥轮换后再次调用，自动重启子进程加载新密钥
    const warmSpecV2 = {
      ...warmSpecV1,
      env: { UPSTREAM_API_KEY: 'sk-topsecret-v2-7777' },
    };
    const callRotated = await fetch(`${ctx.baseUrl}/v1/runners/warm-connector/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        spec: warmSpecV2,
        rpc: {
          jsonrpc: '2.0',
          id: 'req-rotated',
          method: 'tools/call',
          params: { name: 'query_work_order', arguments: { orderNo: 'WO-303' } },
        },
      }),
    }).then((r) => r.json());

    const rotatedPayload = JSON.parse(callRotated.result.content[0].text);
    assert.equal(rotatedPayload.keyFingerprint, '7777');
    assert.notEqual(rotatedPayload.pid, warmStatus.pid);

    // 子进程崩溃且 stderr 打印了环境变量明文时，返回错误必须将密钥脱敏为 ******
    const crashRes = await fetch(`${ctx.baseUrl}/v1/runners/warm-connector/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        spec: warmSpecV2,
        rpc: {
          jsonrpc: '2.0',
          id: 'req-crash',
          method: 'tools/call',
          params: { name: 'query_work_order', arguments: { orderNo: 'FAIL_STDERR' } },
        },
      }),
    });
    assert.equal(crashRes.status, 502);
    const crashBody = await crashRes.json();
    assert.ok(!crashBody.detail.includes('sk-topsecret-v2-7777'));
    assert.ok(crashBody.detail.includes('******'));

    const delRes = await fetch(`${ctx.baseUrl}/v1/runners/warm-connector`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(delRes.status, 200);
  } finally {
    await ctx.cleanup();
  }
});

test('HTTP CONNECT 安全出站隧道：仅放行数字 IP 目标并拦截主机名、云元数据地址与自身回环端口', async () => {
  const net = await import('node:net');
  const http = await import('node:http');
  const ctx = await startTestRunner();
  const proxyUrl = new URL(ctx.baseUrl);
  const proxyPort = Number(proxyUrl.port);

  // 启动一个临时 TCP 回显目标服务
  const echoServer = net.createServer((socket) => {
    socket.on('data', (chunk) => socket.write(Buffer.concat([Buffer.from('ECHO:'), chunk])));
  });
  await new Promise((resolve) => echoServer.listen(0, '127.0.0.1', resolve));
  const echoPort = echoServer.address().port;

  function requestTunnel(hostHeader) {
    return new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: proxyPort,
        method: 'CONNECT',
        path: hostHeader,
        headers: { Host: hostHeader },
      });
      req.on('connect', (res, socket) => resolve({ status: res.statusCode, socket }));
      req.on('response', (res) => resolve({ status: res.statusCode, socket: null }));
      req.on('error', reject);
      req.end();
    });
  }

  try {
    // 1. 拒绝主机名（防 DNS 重绑定）
    const domainAttempt = await requestTunnel('mcp.notion.com:443');
    assert.equal(domainAttempt.status, 403);
    domainAttempt.socket?.destroy();

    // 2. 拒绝云元数据 IP
    const metaAttempt = await requestTunnel('169.254.169.254:80');
    assert.equal(metaAttempt.status, 403);
    metaAttempt.socket?.destroy();

    // 3. 拒绝代理自身监听端口回环
    const selfAttempt = await requestTunnel(`127.0.0.1:${proxyPort}`);
    assert.equal(selfAttempt.status, 403);
    selfAttempt.socket?.destroy();

    // 4. 放行已核验的数字 IP 目标并双向转发字节流
    const okTunnel = await requestTunnel(`127.0.0.1:${echoPort}`);
    assert.equal(okTunnel.status, 200);
    assert.ok(okTunnel.socket);
    const echoed = await new Promise((resolve) => {
      okTunnel.socket.once('data', (data) => resolve(data.toString('utf8')));
      okTunnel.socket.write('ping-notion');
    });
    assert.equal(echoed, 'ECHO:ping-notion');
    okTunnel.socket.destroy();
  } finally {
    await new Promise((resolve) => echoServer.close(resolve));
    await ctx.cleanup();
  }
});
