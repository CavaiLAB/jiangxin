#!/usr/bin/env node
import { timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { McpRunnerPool, RunnerValidationError } from './runner-pool.mjs';

const MAX_BODY_BYTES = 512 * 1024;

function checkBearerToken(authHeader, expectedToken) {
  if (!expectedToken) {
    return false;
  }
  const prefix = 'Bearer ';
  if (typeof authHeader !== 'string' || !authHeader.startsWith(prefix)) {
    return false;
  }
  const provided = Buffer.from(authHeader.slice(prefix.length), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (provided.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(provided, expected);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('请求体超过 512KB 上限。'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('请求体不是合法的 JSON。'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

/**
 * 创建 jx-mcp-runner 受控沙箱 HTTP 服务：将 npx / uvx stdio 子进程桥接为内部受保护的 HTTP JSON-RPC 端点。
 */
export function createMcpRunnerServer(options = {}) {
  const token = options.token ?? process.env.MCP_RUNNER_TOKEN ?? '';
  if (!token) {
    throw new Error('启动 jx-mcp-runner 必须配置 MCP_RUNNER_TOKEN 内部鉴权令牌。');
  }

  const pool =
    options.pool ??
    new McpRunnerPool({
      workRoot: options.workRoot ?? process.env.MCP_RUNNER_WORK_DIR,
      idleTimeoutMs: options.idleTimeoutMs ?? Number(process.env.MCP_RUNNER_IDLE_TIMEOUT_MS || 900_000),
      requestTimeoutMs:
        options.requestTimeoutMs ?? Number(process.env.MCP_RUNNER_REQUEST_TIMEOUT_MS || 30_000),
      reapIntervalMs: options.reapIntervalMs,
      allowFixtureNode:
        options.allowFixtureNode ?? process.env.MCP_RUNNER_ALLOW_FIXTURE_NODE === '1',
      fixtureScriptPath: options.fixtureScriptPath ?? process.env.MCP_RUNNER_FIXTURE_SCRIPT,
    });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/healthz') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    if (!checkBearerToken(req.headers.authorization, token)) {
      sendJson(res, 401, { error: 'unauthorized', detail: '缺少或无效的内部沙箱访问令牌。' });
      return;
    }

    try {
      if (req.method === 'GET' && pathname === '/v1/runners') {
        sendJson(res, 200, { items: pool.listStatuses() });
        return;
      }

      const runnerMatch = pathname.match(/^\/v1\/runners\/([a-z][a-z0-9-]{1,39})(?:\/(ensure|mcp))?$/);
      if (!runnerMatch) {
        sendJson(res, 404, { error: 'not_found', detail: '未知的沙箱接口路径。' });
        return;
      }

      const connectorId = runnerMatch[1];
      const action = runnerMatch[2] ?? null;

      if (req.method === 'GET' && !action) {
        const status = pool.getStatus(connectorId);
        if (!status) {
          sendJson(res, 404, { error: 'not_found', detail: '该连接器尚未在沙箱池登记。' });
          return;
        }
        sendJson(res, 200, status);
        return;
      }

      if (req.method === 'DELETE' && !action) {
        const deleted = await pool.remove(connectorId);
        sendJson(res, 200, { deleted });
        return;
      }

      if (req.method === 'POST' && action === 'ensure') {
        const body = await readJsonBody(req);
        const status = await pool.ensure({ ...body, connectorId });
        sendJson(res, 200, status);
        return;
      }

      if (req.method === 'POST' && action === 'mcp') {
        const body = await readJsonBody(req);
        const hasEnvelope =
          body &&
          typeof body === 'object' &&
          Object.prototype.hasOwnProperty.call(body, 'rpc') &&
          typeof body.rpc === 'object';
        const rpcPayload = hasEnvelope ? body.rpc : body;
        const specPayload = hasEnvelope ? body.spec : null;

        const result = await pool.sendRpc(connectorId, rpcPayload, specPayload);
        if (result.accepted) {
          sendJson(res, 202, { accepted: true });
          return;
        }
        sendJson(res, 200, result.response);
        return;
      }

      sendJson(res, 405, { error: 'method_not_allowed', detail: '不支持的 HTTP 方法。' });
    } catch (err) {
      if (err instanceof RunnerValidationError) {
        sendJson(res, 400, { error: 'invalid_runner_spec', detail: err.message });
        return;
      }
      if (err?.statusCode) {
        sendJson(res, err.statusCode, { error: 'bad_request', detail: err.message });
        return;
      }
      if (err?.code === 'RUNNER_NOT_FOUND') {
        sendJson(res, 404, { error: 'runner_not_found', detail: err.message });
        return;
      }
      sendJson(res, 502, {
        error: 'runner_execution_failed',
        detail: err instanceof Error ? err.message : 'MCP 代码包执行失败。',
      });
    }
  });

  return {
    server,
    pool,
    async close() {
      await new Promise((resolve) => server.close(() => resolve()));
      await pool.closeAll();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.MCP_RUNNER_HOST ?? '127.0.0.1';
  const port = Number(process.env.MCP_RUNNER_PORT || 7085);
  const app = createMcpRunnerServer();
  app.server.listen(port, host, () => {
    process.stdout.write(`jx-mcp-runner listening on http://${host}:${port}\n`);
  });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
