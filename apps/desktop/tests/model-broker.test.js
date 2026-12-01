'use strict';

/**
 * 本机模型中转：票据、Host、Origin、路径与方法、请求体上限、没登录、上游 401 后续期重试、流式透传与中途断开、
 * 只转该转的头。对着测试用的假平台跑，登录用真的登录状态机（假浏览器走完授权码流程）。
 * 不启动 Electron 和 DSH。所有服务都只听 127.0.0.1 上的临时端口；票据和令牌文件放在系统临时目录里，测完删掉。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { redact } = require('../src/host');
const { callbackPageText } = require('../src/account/messages');
const { resolvePlatformConfig } = require('../src/account/platform-config');
const { AccountSession } = require('../src/account/session');
const { createTokenStore } = require('../src/account/token-store');
const { TEXT, startModelBroker } = require('../src/model-broker');
const { startFakePlatform, fakeBrowser } = require('./helpers/fake-platform');
const { fakeCipher } = require('./helpers/local');

/**
 * 发一个请求，头可以随便给（包括 Host、Origin）。读完整个答复。
 * @param {number} port
 * @param {{ method?: string, path: string, headers?: Record<string, string>, body?: string | Buffer, setHost?: boolean }} options
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, text: string }>}
 */
function call(port, { method = 'GET', path: target, headers = {}, body, setHost = true }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: target, headers, setHost }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

/**
 * 搭一套：假平台、登录状态机（可选先登录）、中转。
 * @param {object} [options]
 * @param {boolean} [options.signIn] 先登录
 * @param {Parameters<typeof startFakePlatform>[0]} [options.platform]
 * @param {(options?: { rejected?: string }) => Promise<string | null>} [options.accessToken] 不给就用登录状态机的
 * @param {typeof fetch} [options.fetch]
 * @param {number} [options.maxBodyBytes]
 */
async function setup(options = {}) {
  const platform = await startFakePlatform(options.platform);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-model-broker-'));
  /** @type {string[]} */
  const logs = [];
  const config = resolvePlatformConfig({
    env: {},
    envNames: { issuer: 'I', gateway: 'G', clientId: 'C', loopbackPorts: 'P' },
    baked: { issuer: platform.issuer, gateway: platform.gateway },
  });
  assert.ok(config !== null);
  const browser = fakeBrowser();
  const session = new AccountSession({
    config,
    store: createTokenStore({ file: path.join(dir, 'account', 'session.json'), cipher: fakeCipher().cipher }),
    fetch,
    openBrowser: (url) => browser.open(url),
    pageText: callbackPageText('匠心工业智能体平台'),
    log: (line) => logs.push(line),
    loginTimeoutMs: 5_000,
  });
  if (options.signIn) assert.equal((await session.signIn()).status, 'signedIn');
  /** @type {Array<{ rejected?: string }>} */
  const tokenCalls = [];
  const broker = await startModelBroker({
    gateway: config.gateway,
    accessToken: (tokenOptions) => {
      tokenCalls.push({ ...tokenOptions });
      return options.accessToken ? options.accessToken(tokenOptions) : session.accessTokenForBroker(tokenOptions);
    },
    fetch: options.fetch ?? fetch,
    ticketFile: path.join(dir, 'run', 'model-ticket'),
    log: (line) => logs.push(line),
    ...(options.maxBodyBytes === undefined ? {} : { maxBodyBytes: options.maxBodyBytes }),
  });
  const ticket = fs.readFileSync(broker.ticketFile, 'utf8');
  const authority = `127.0.0.1:${String(broker.port)}`;
  /** 带着对的 Host 和票据发请求。 */
  const send = (/** @type {Parameters<typeof call>[1]} */ request) => call(broker.port, {
    ...request,
    headers: { Authorization: `Bearer ${ticket}`, ...request.headers },
  });
  /** 日志里不能有票据、令牌，也不能有请求体里的内容。 */
  const assertCleanLogs = (/** @type {string[]} */ extra = []) => {
    const text = logs.join('\n');
    assert.ok(!text.includes(ticket), '日志里出现了票据');
    for (const secret of platform.record.secrets) assert.ok(!text.includes(secret), '日志里出现了令牌');
    for (const item of extra) assert.ok(!text.includes(item), `日志里出现了 ${item}`);
    assert.equal(redact(text), text);
  };
  const cleanup = async () => {
    session.dispose();
    await broker.close();
    await platform.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { platform, session, broker, ticket, authority, logs, tokenCalls, send, assertCleanLogs, cleanup };
}

const chatBody = (/** @type {Record<string, unknown>} */ extra = {}) => JSON.stringify({
  model: 'sample-chat',
  messages: [{ role: 'system', content: '你是测试用的助手。' }, { role: 'user', content: '你好' }],
  ...extra,
});

test('票据文件：每次启动随机生成，权限 0600，地址带结尾斜杠，停掉以后删掉', async () => {
  const first = await setup();
  const second = await setup();
  try {
    for (const env of [first, second]) {
      assert.match(env.ticket, /^[A-Za-z0-9_-]{43}$/, '32 字节随机数');
      assert.equal(fs.statSync(env.broker.ticketFile).mode & 0o777, 0o600);
      assert.equal(env.broker.url, `http://${env.authority}/`);
    }
    assert.notEqual(first.ticket, second.ticket);
  } finally {
    await first.cleanup();
    await second.cleanup();
  }
  assert.equal(fs.existsSync(first.broker.ticketFile), false);

  // 上次没删掉的票据文件（权限还被放宽过）：重新起时换掉，权限照样是 0600。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-model-broker-'));
  try {
    const file = path.join(dir, 'model-ticket');
    fs.writeFileSync(file, 'stale-ticket', { mode: 0o644 });
    fs.chmodSync(file, 0o644);
    const broker = await startModelBroker({ gateway: 'http://127.0.0.1:9', accessToken: async () => null, fetch, ticketFile: file });
    assert.notEqual(fs.readFileSync(file, 'utf8'), 'stale-ticket');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    await broker.close();
    assert.equal(fs.existsSync(file), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('票据不对：一律 401，不取令牌、不发往平台', async () => {
  const env = await setup({ signIn: true });
  try {
    for (const authorization of [undefined, `Bearer ${env.ticket}x`, `Bearer ${env.ticket.slice(0, -1)}`, `Basic ${env.ticket}`, 'Bearer ']) {
      const res = await call(env.broker.port, { path: '/catalog', headers: authorization === undefined ? {} : { Authorization: authorization } });
      assert.equal(res.status, 401, String(authorization));
      assert.equal(JSON.parse(res.text).error.code, 'jx_broker_ticket');
    }
    assert.equal(env.tokenCalls.length, 0);
    assert.equal(env.platform.record.modelRequests.length, 0);
    // 票据对就放行（Bearer 的大小写不论）。
    assert.equal((await call(env.broker.port, { path: '/catalog', headers: { Authorization: `bearer ${env.ticket}` } })).status, 200);
    env.assertCleanLogs();
  } finally {
    await env.cleanup();
  }
});

test('Host 必须是自己的 127.0.0.1:<端口>；带 Origin 的一律拒', async () => {
  const env = await setup({ signIn: true });
  try {
    for (const host of [`localhost:${String(env.broker.port)}`, 'evil.example', '127.0.0.1', `127.0.0.1:${String(env.broker.port + 1)}`]) {
      const res = await env.send({ path: '/catalog', headers: { Host: host } });
      assert.equal(res.status, 403, host);
      assert.equal(JSON.parse(res.text).error.code, 'jx_broker_host');
    }
    // 不带 Host 的 HTTP/1.1 请求，Node 的 HTTP 服务自己就答 400，到不了中转。
    const noHost = await env.send({ path: '/catalog', setHost: false });
    assert.ok([400, 403].includes(noHost.status), String(noHost.status));
    for (const origin of [`http://${env.authority}`, 'null', 'https://evil.example']) {
      const res = await env.send({ path: '/catalog', headers: { Origin: origin } });
      assert.equal(res.status, 403, origin);
      assert.equal(JSON.parse(res.text).error.code, 'jx_broker_origin');
    }
    assert.equal(env.platform.record.modelRequests.length, 0);
  } finally {
    await env.cleanup();
  }
});

test('只认三条路径和各自的方法', async () => {
  const env = await setup({ signIn: true });
  try {
    for (const target of ['/', '/catalog/', '//catalog', '/v1', '/v1/embeddings', '/api/models/available', '/v1/chat/completions/x', '/model/catalog']) {
      const res = await env.send({ path: target });
      assert.equal(res.status, 404, target);
    }
    const wrong = [['POST', '/catalog', 'GET'], ['GET', '/v1/chat/completions', 'POST'], ['DELETE', '/v1/models', 'GET'], ['HEAD', '/catalog', 'GET'], ['PUT', '/v1/chat/completions', 'POST']];
    for (const [method, target, allow] of wrong) {
      const res = await env.send({ method, path: target });
      assert.equal(res.status, 405, `${method} ${target}`);
      assert.equal(res.headers.allow, allow);
    }
    assert.equal(env.platform.record.modelRequests.length, 0);
    // 三条路径各自对的方法都转得过去。
    assert.equal((await env.send({ path: '/catalog' })).status, 200);
    assert.equal((await env.send({ path: '/v1/models' })).status, 200);
    assert.equal((await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody() })).status, 200);
    // 查询串不往平台转。
    assert.equal((await env.send({ path: '/catalog?x=1' })).status, 200);
    assert.deepEqual(env.platform.record.modelRequests.map((request) => `${request.method} ${request.path}`), [
      'GET /api/models/available', 'GET /api/models/v1/models', 'POST /api/models/v1/chat/completions', 'GET /api/models/available',
    ]);
  } finally {
    await env.cleanup();
  }
});

test('请求体超过上限：答 413，不发往平台', async () => {
  const env = await setup({ signIn: true, maxBodyBytes: 1024 });
  try {
    const big = JSON.stringify({ model: 'sample-chat', messages: [{ role: 'user', content: 'x'.repeat(2048) }] });
    const declared = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: big });
    assert.equal(declared.status, 413);
    assert.equal(JSON.parse(declared.text).error.code, 'jx_broker_too_large');
    // 不声明长度、分块发过来的，读到超过上限就停。
    const chunked = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port: env.broker.port, method: 'POST', path: '/v1/chat/completions',
        headers: { Authorization: `Bearer ${env.ticket}`, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
      }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.write(big.slice(0, 700));
      req.end(big.slice(700));
    });
    assert.equal(chunked, 413);
    assert.equal(env.platform.record.modelRequests.length, 0);
    assert.equal(env.tokenCalls.length, 0);
    // 上限以内的照常转。
    const small = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody() });
    assert.equal(small.status, 200);
  } finally {
    await env.cleanup();
  }
});

test('没登录：目录是 200 的空数组，对话和模型列表答 401 和一句提示；登录以后不用重起中转', async () => {
  const env = await setup();
  try {
    const catalog = await env.send({ path: '/catalog' });
    assert.equal(catalog.status, 200);
    assert.deepEqual(JSON.parse(catalog.text), []);
    assert.match(String(catalog.headers['content-type']), /^application\/json/);
    for (const request of [{ path: '/v1/models' }, { method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody() }]) {
      const res = await env.send(request);
      assert.equal(res.status, 401);
      // DSH 用的 SDK 取 error.message 显示出来。
      const error = JSON.parse(res.text).error;
      assert.equal(error.message, TEXT.notSignedIn);
      assert.match(error.message, /请先登录/);
      assert.equal(error.code, 'jx_not_signed_in');
    }
    assert.equal(env.platform.record.modelRequests.length, 0);

    // 登录：同一个中转、同一张票据，目录里就有平台开放的模型了。
    await env.session.signIn();
    const after = await env.send({ path: '/catalog' });
    assert.equal(after.status, 200);
    assert.deepEqual(JSON.parse(after.text), env.platform.models);

    // 退出登录：又回到空目录。
    await env.session.signOut();
    assert.deepEqual(JSON.parse((await env.send({ path: '/catalog' })).text), []);
    env.assertCleanLogs();
  } finally {
    await env.cleanup();
  }
});

test('转发：带上访问令牌，请求体原样转；只转 Content-Type 和 Accept，别的头不转；回程只带状态码、Content-Type 和响应体', async () => {
  const env = await setup({ signIn: true });
  try {
    const body = chatBody({ temperature: 0.2, max_tokens: 64 });
    const res = await env.send({
      method: 'POST',
      path: '/v1/chat/completions',
      body,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'OpenAI/JS 9.9.9',
        'X-Stainless-OS': 'MacOS',
        'X-Stainless-Arch': 'arm64',
        Cookie: 'dsh-auth-x=should-not-leave',
        'X-Forwarded-For': '203.0.113.9',
        'Accept-Language': 'zh-CN',
        'X-Test-Extra': 'should-not-leave',
      },
    });
    assert.equal(res.status, 200);
    const reply = JSON.parse(res.text);
    assert.equal(reply.choices[0].message.content, env.platform.behavior.chatReply);

    const upstream = env.platform.record.modelRequests.at(-1);
    assert.ok(upstream !== undefined);
    assert.equal(upstream.path, '/api/models/v1/chat/completions');
    // 带的是平台发的访问令牌，不是票据。
    assert.ok(upstream.token !== undefined && upstream.token.startsWith('at-') && upstream.token !== env.ticket);
    assert.equal(upstream.headers['content-type'], 'application/json');
    assert.equal(upstream.headers.accept, 'application/json');
    assert.deepEqual(upstream.body, JSON.parse(body));
    for (const name of ['x-stainless-os', 'x-stainless-arch', 'cookie', 'x-forwarded-for', 'x-test-extra', 'origin']) {
      assert.equal(upstream.headers[name], undefined, name);
    }
    assert.notEqual(upstream.headers['user-agent'], 'OpenAI/JS 9.9.9');
    assert.notEqual(upstream.headers['accept-language'], 'zh-CN');
    assert.ok(!JSON.stringify(upstream.headers).includes(env.ticket), '票据不往平台送');

    // 回程：平台答复里别的头（比如 SSE 的 X-Accel-Buffering）不转回去。
    const streamed = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody({ stream: true }) });
    assert.equal(streamed.status, 200);
    assert.equal(streamed.headers['content-type'], 'text/event-stream');
    assert.equal(streamed.headers['cache-control'], 'no-store');
    assert.equal(streamed.headers['x-accel-buffering'], undefined);
    env.assertCleanLogs(['你是测试用的助手', 'should-not-leave']);
  } finally {
    await env.cleanup();
  }
});

test('平台的错误原样转回：状态码、Content-Type 和响应体', async () => {
  const env = await setup({ signIn: true });
  try {
    const unknown = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody({ model: 'not-published' }) });
    assert.equal(unknown.status, 404);
    assert.deepEqual(JSON.parse(unknown.text), { code: 'NOT_FOUND' });
    // 平台网关的字段白名单：多一个不认识的字段就 400，中转照样转回。
    const extra = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody({ user: 'someone' }) });
    assert.equal(extra.status, 400);
    assert.equal(extra.headers['content-type'], 'application/problem+json');
    assert.equal(JSON.parse(extra.text).pointer, '#/messages');
    env.platform.behavior.modelsStatus = 503;
    const catalog = await env.send({ path: '/catalog' });
    assert.equal(catalog.status, 503);
  } finally {
    await env.cleanup();
  }
});

test('上游答 401：续期一次、带新令牌重试一次；续期也被拒就按没登录答', async () => {
  const env = await setup({ signIn: true });
  try {
    // 网关不再认手里的访问令牌（登录还在）。
    assert.ok(env.platform.expireAccessTokens() > 0);
    const before = env.platform.record.tokenRequests.length;
    const res = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody() });
    assert.equal(res.status, 200);
    const chats = env.platform.record.modelRequests.filter((request) => request.path === '/api/models/v1/chat/completions');
    assert.deepEqual(chats.map((request) => request.status), [401, 200]);
    assert.notEqual(chats[0].token, chats[1].token);
    assert.deepEqual(chats[1].body, chats[0].body, '重试时请求体原样再发一次');
    assert.equal(env.platform.record.tokenRequests.length - before, 1);
    assert.equal(env.platform.record.tokenRequests.at(-1)?.grant_type, 'refresh_token');
    assert.deepEqual(env.tokenCalls.at(-1), { rejected: chats[0].token });
    assert.equal(env.session.view.status, 'signedIn');

    // 账号停用：网关拒收、续期也被拒。对话答 401 和提示，目录答空数组；登录状态回到没登录。
    env.platform.expireAccessTokens();
    env.platform.behavior.accountDisabled = true;
    const chat = await env.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody() });
    assert.equal(chat.status, 401);
    assert.equal(JSON.parse(chat.text).error.message, TEXT.notSignedIn);
    assert.equal(env.session.view.status, 'signedOut');
    assert.deepEqual(JSON.parse((await env.send({ path: '/catalog' })).text), []);
    env.assertCleanLogs(['你是测试用的助手']);
  } finally {
    await env.cleanup();
  }

  // 续期一时不成（平台连不上）：不重试，平台的 401 原样转回。
  let calls = 0;
  const stub = await setup({
    signIn: true,
    accessToken: async (options) => {
      calls += 1;
      if (options?.rejected !== undefined) throw new Error('暂时连不上');
      return 'at-not-known-to-platform';
    },
  });
  try {
    const res = await stub.send({ path: '/v1/models' });
    assert.equal(res.status, 401);
    assert.deepEqual(JSON.parse(res.text), { code: 'UNAUTHENTICATED' });
    assert.equal(calls, 2);
    assert.equal(stub.platform.record.modelRequests.length, 1);
  } finally {
    await stub.cleanup();
  }
});

test('取不到令牌、连不上平台：答 503、502 和一句提示', async () => {
  const unavailable = await setup({ accessToken: async () => { throw new Error('续期没有成功'); } });
  try {
    const res = await unavailable.send({ path: '/catalog' });
    assert.equal(res.status, 503);
    assert.equal(JSON.parse(res.text).error.message, TEXT.unavailable);
  } finally {
    await unavailable.cleanup();
  }
  const offline = await setup({ accessToken: async () => 'at-something', fetch: async () => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }); } });
  try {
    const res = await offline.send({ method: 'POST', path: '/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, body: chatBody() });
    assert.equal(res.status, 502);
    assert.equal(JSON.parse(res.text).error.message, TEXT.unavailable);
    assert.ok(offline.logs.some((line) => line.includes('ECONNREFUSED')));
  } finally {
    await offline.cleanup();
  }
});

test('流式：一块一块原样转回，不等平台说完', async () => {
  const env = await setup({ signIn: true });
  try {
    // 平台发完第一块以后停 400 毫秒再发后面的。
    env.platform.behavior.streamHoldMs = 400;
    const result = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port: env.broker.port, method: 'POST', path: '/v1/chat/completions',
        headers: { Authorization: `Bearer ${env.ticket}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      }, (res) => {
        let text = '';
        /** @type {number | undefined} */
        let firstAt;
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          firstAt ??= Date.now();
          text += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], text, gap: Date.now() - /** @type {number} */ (firstAt) }));
      });
      req.on('error', reject);
      req.end(chatBody({ stream: true, stream_options: { include_usage: true } }));
    });
    assert.equal(result.status, 200);
    assert.equal(result.type, 'text/event-stream');
    assert.ok(result.gap >= 300, `第一块应当在平台说完之前就到（相隔 ${String(result.gap)} ms）`);
    const events = result.text.split('\n\n').filter(Boolean).map((block) => block.replace(/^data: /, ''));
    assert.equal(events.at(-1), '[DONE]');
    const content = events.slice(0, -1).map((event) => JSON.parse(event)).flatMap((chunk) => chunk.choices.map((choice) => choice.delta?.content ?? '')).join('');
    assert.equal(content, env.platform.behavior.chatReply);
    assert.equal(env.platform.record.modelRequests.at(-1)?.headers.accept, 'text/event-stream');
  } finally {
    await env.cleanup();
  }
});

test('流式：DSH 中途断开，上游请求跟着取消', async () => {
  const env = await setup({ signIn: true });
  try {
    env.platform.behavior.streamHoldMs = 10_000;
    await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port: env.broker.port, method: 'POST', path: '/v1/chat/completions',
        headers: { Authorization: `Bearer ${env.ticket}`, 'Content-Type': 'application/json' },
      }, (res) => {
        res.once('data', () => {
          // 收到第一块就断开（相当于在 DSH 里点了停止）。
          req.destroy();
          resolve(undefined);
        });
      });
      req.on('error', () => {});
      req.once('error', reject);
      req.end(chatBody({ stream: true }));
    });
    const deadline = Date.now() + 3_000;
    while (env.platform.record.chatAborted === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(env.platform.record.chatAborted, 1, '平台那边的流应当被断开');
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(env.logs.some((line) => line.includes('DSH 中途断开')));
    env.assertCleanLogs();
  } finally {
    await env.cleanup();
  }
});

test('停掉中转：在转的请求断开，端口不再听，票据文件删掉', async () => {
  const env = await setup({ signIn: true });
  try {
    env.platform.behavior.streamHoldMs = 10_000;
    const pending = new Promise((resolve) => {
      const req = http.request({
        host: '127.0.0.1', port: env.broker.port, method: 'POST', path: '/v1/chat/completions',
        headers: { Authorization: `Bearer ${env.ticket}`, 'Content-Type': 'application/json' },
      }, (res) => {
        res.once('data', () => resolve(res));
      });
      req.on('error', () => {});
      req.end(chatBody({ stream: true }));
    });
    const res = /** @type {http.IncomingMessage} */ (await pending);
    const ended = new Promise((resolve) => { res.on('close', () => resolve(undefined)); res.resume(); });
    await env.broker.close();
    await ended;
    assert.equal(fs.existsSync(env.broker.ticketFile), false);
    await assert.rejects(call(env.broker.port, { path: '/catalog' }), /ECONNREFUSED/);
    const deadline = Date.now() + 3_000;
    while (env.platform.record.chatAborted === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(env.platform.record.chatAborted, 1);
  } finally {
    await env.cleanup();
  }
});
