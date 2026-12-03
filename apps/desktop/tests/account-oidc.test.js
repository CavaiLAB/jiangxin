'use strict';

/**
 * 和身份服务说话的那几步里，状态机测试没有单独走到的边角：发现文档、回调、令牌端点的各种答复、身份令牌的核对、工作空间的名字。
 * 不启动 Electron；对面是测试里起的本机 HTTP 服务。
 */

const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');

const { discover, buildAuthorizeUrl, readCallback, refreshTokens, revokeToken, readIdToken } = require('../src/account/oidc');
const { fetchWorkspace, identityFromClaims } = require('../src/account/profile');

/**
 * 起一个按表答复的本机服务。
 * @param {(request: http.IncomingMessage, origin: string) => { status: number, headers?: Record<string, string>, body?: unknown } | undefined} respond
 */
async function serve(respond) {
  /** @type {string} */
  let origin = '';
  /** @type {string[]} */
  const seen = [];
  const server = http.createServer((request, response) => {
    seen.push(`${String(request.method)} ${String(request.url)}`);
    const answer = respond(request, origin) ?? { status: 404 };
    const text = answer.body === undefined ? '' : typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body);
    response.writeHead(answer.status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), ...answer.headers });
    response.end(text);
  });
  await new Promise((resolve) => server.listen({ host: '127.0.0.1', port: 0 }, () => resolve(undefined)));
  origin = `http://127.0.0.1:${String(/** @type {import('node:net').AddressInfo} */ (server.address()).port)}`;
  return {
    origin,
    seen,
    close: () => new Promise((resolve) => {
      server.close(() => resolve(undefined));
      server.closeAllConnections();
    }),
  };
}

const b64 = (/** @type {unknown} */ value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = (/** @type {Record<string, unknown>} */ claims) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;

test('发现文档：发行方结尾带不带斜杠都认；之后以文档里写的为准', async () => {
  const server = await serve((request, origin) => (request.url === '/.well-known/openid-configuration'
    ? { status: 200, body: { issuer: `${origin}/`, authorization_endpoint: `${origin}/connect/authorize`, token_endpoint: `${origin}/connect/token`, authorization_response_iss_parameter_supported: true } }
    : undefined));
  try {
    for (const configured of [server.origin, `${server.origin}/`]) {
      const metadata = await discover({ issuer: configured, fetch });
      assert.deepEqual(metadata, {
        issuer: `${server.origin}/`,
        authorizationEndpoint: `${server.origin}/connect/authorize`,
        tokenEndpoint: `${server.origin}/connect/token`,
        revocationEndpoint: undefined,
        issParameterSupported: true,
      });
      // 没有吊销端点时，吊销什么都不发。
      assert.equal(await revokeToken({ metadata, clientId: 'c', token: 't', fetch }), false);
    }
    assert.deepEqual(server.seen, ['GET /.well-known/openid-configuration', 'GET /.well-known/openid-configuration']);
  } finally {
    await server.close();
  }
});

test('发现文档：发行方不符、端点跨源、缺端点、不支持 S256、连不上，都不往下走', async () => {
  /** @type {Record<string, unknown>} */
  let document = {};
  const server = await serve((_request, origin) => ({
    status: 200,
    body: { issuer: `${origin}/`, authorization_endpoint: `${origin}/connect/authorize`, token_endpoint: `${origin}/connect/token`, ...document },
  }));
  try {
    document = { issuer: 'https://id.attacker.example/' };
    await assert.rejects(discover({ issuer: server.origin, fetch }), { code: 'issuer_mismatch' });
    // 令牌端点在别的源上：刷新令牌只发给配置的那个身份服务。
    document = { token_endpoint: 'https://id.attacker.example/connect/token' };
    await assert.rejects(discover({ issuer: server.origin, fetch }), { code: 'bad_response' });
    document = { revocation_endpoint: 'https://id.attacker.example/connect/revocation' };
    await assert.rejects(discover({ issuer: server.origin, fetch }), { code: 'bad_response' });
    document = { authorization_endpoint: undefined };
    await assert.rejects(discover({ issuer: server.origin, fetch }), { code: 'bad_response' });
    document = { code_challenge_methods_supported: ['plain'] };
    await assert.rejects(discover({ issuer: server.origin, fetch }), { code: 'bad_response' });
  } finally {
    await server.close();
  }
  // 服务已经关了：连不上。
  await assert.rejects(discover({ issuer: server.origin, fetch }), { code: 'unavailable' });

  const notJson = await serve(() => ({ status: 200, body: '<html>不是 JSON</html>' }));
  try {
    await assert.rejects(discover({ issuer: notJson.origin, fetch }), { code: 'unavailable' });
  } finally {
    await notJson.close();
  }
});

/** @type {import('../src/account/oidc').Metadata} */
const metadata = {
  issuer: 'https://id.example.com/',
  authorizationEndpoint: 'https://id.example.com/connect/authorize',
  tokenEndpoint: 'https://id.example.com/connect/token',
  revocationEndpoint: 'https://id.example.com/connect/revocation',
  issParameterSupported: true,
};

test('授权地址：该带的参数都带，不带密钥，也不带 resource', () => {
  const url = new URL(buildAuthorizeUrl({
    metadata, clientId: 'jiangxin-desktop', redirectUri: 'http://127.0.0.1:51731/callback',
    scopes: ['openid', 'offline_access', 'qian.api'], state: 'S', nonce: 'N', challenge: 'C',
  }));
  assert.equal(url.origin + url.pathname, 'https://id.example.com/connect/authorize');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: 'code', client_id: 'jiangxin-desktop', redirect_uri: 'http://127.0.0.1:51731/callback',
    scope: 'openid offline_access qian.api', state: 'S', nonce: 'N',
    code_challenge: 'C', code_challenge_method: 'S256',
  });
});

test('授权地址：窗口里的登录层带 display=popup，系统浏览器不带；display 只认 OIDC 规定的几个值', () => {
  const base = {
    metadata, clientId: 'jiangxin-desktop', redirectUri: 'http://127.0.0.1:51731/callback',
    scopes: ['openid', 'offline_access', 'qian.api'], state: 'S', nonce: 'N', challenge: 'C',
  };
  const popup = new URL(buildAuthorizeUrl({ ...base, display: 'popup' }));
  assert.equal(popup.searchParams.get('display'), 'popup');
  // 其余参数和不带 display 时一样。
  const plain = new URL(buildAuthorizeUrl(base));
  popup.searchParams.delete('display');
  assert.deepEqual(Object.fromEntries(popup.searchParams), Object.fromEntries(plain.searchParams));
  assert.equal(plain.searchParams.has('display'), false);
  assert.throws(() => buildAuthorizeUrl({ ...base, display: /** @type {any} */ ('modal') }), TypeError);
  assert.throws(() => buildAuthorizeUrl({ ...base, display: /** @type {any} */ ('popup&prompt=none') }), TypeError);
});

test('回调：先核发行方，再看是错误还是授权码', () => {
  const params = (/** @type {string} */ query) => new URLSearchParams(query);
  const iss = encodeURIComponent(metadata.issuer);
  assert.equal(readCallback(params(`code=abc&state=s&iss=${iss}`), metadata), 'abc');
  assert.throws(() => readCallback(params('code=abc&state=s&iss=https%3A%2F%2Fid.attacker.example%2F'), metadata), { code: 'issuer_mismatch' });
  assert.throws(() => readCallback(params('code=abc&state=s'), metadata), { code: 'issuer_mismatch' });
  assert.throws(() => readCallback(params(`code=abc&iss=${iss}&iss=${iss}`), metadata), { code: 'issuer_mismatch' });
  // 身份服务没说会带 iss 时，不带也行；带了就必须对。
  const lenient = { ...metadata, issParameterSupported: false };
  assert.equal(readCallback(params('code=abc&state=s'), lenient), 'abc');
  assert.throws(() => readCallback(params('code=abc&iss=https%3A%2F%2Fother.example%2F'), lenient), { code: 'issuer_mismatch' });
  assert.throws(() => readCallback(params(`error=access_denied&iss=${iss}`), metadata), { code: 'denied' });
  assert.throws(() => readCallback(params(`error=invalid_scope&error_description=x&iss=${iss}`), metadata), { code: 'rejected', detail: 'invalid_scope' });
  // 错误码里有怪字符：不原样带出去。
  assert.throws(() => readCallback(params(`error=${encodeURIComponent('<script>')}&iss=${iss}`), metadata), { code: 'rejected', detail: 'unknown' });
  assert.throws(() => readCallback(params(`state=s&iss=${iss}`), metadata), { code: 'bad_response' });
  assert.throws(() => readCallback(params(`code=a&code=b&iss=${iss}`), metadata), { code: 'bad_response' });
});

test('令牌端点：明确拒绝算失效，一时的毛病不算；跳转不跟', async () => {
  /** @type {{ status: number, headers?: Record<string, string>, body?: unknown }} */
  let answer = { status: 200 };
  const server = await serve(() => answer);
  const local = { ...metadata, tokenEndpoint: '' };
  try {
    local.tokenEndpoint = `${server.origin}/connect/token`;
    const refresh = () => refreshTokens({ metadata: local, clientId: 'jiangxin-desktop', refreshToken: 'rt', fetch });

    answer = { status: 200, body: { access_token: 'at', token_type: 'Bearer', expires_in: 900, refresh_token: 'rt2', id_token: 'x.y.z' } };
    assert.deepEqual(await refresh(), { accessToken: 'at', expiresIn: 900, refreshToken: 'rt2', idToken: 'x.y.z' });
    // 平台不轮换刷新令牌、也不重发身份令牌时，两样都是空的，由调用方沿用原来的。
    answer = { status: 200, body: { access_token: 'at', token_type: 'bearer', expires_in: '900' } };
    assert.deepEqual(await refresh(), { accessToken: 'at', expiresIn: 900, refreshToken: undefined, idToken: undefined });

    for (const error of ['invalid_grant', 'invalid_client', 'unauthorized_client']) {
      answer = { status: 400, body: { error } };
      await assert.rejects(refresh(), { code: 'rejected', detail: error });
    }
    for (const status of [408, 429, 500, 502, 503]) {
      answer = { status, body: { error: 'temporarily_unavailable' } };
      await assert.rejects(refresh(), { code: 'unavailable' });
    }
    answer = { status: 400, body: '不是 JSON' };
    await assert.rejects(refresh(), { code: 'unavailable' });
    answer = { status: 200, body: { token_type: 'Bearer', expires_in: 900 } };
    await assert.rejects(refresh(), { code: 'bad_response' });
    answer = { status: 200, body: { access_token: 'at', token_type: 'mac', expires_in: 900 } };
    await assert.rejects(refresh(), { code: 'bad_response' });

    // 跳转：不跟着走，当成答复不对。
    const before = server.seen.length;
    answer = { status: 307, headers: { Location: `${server.origin}/elsewhere` } };
    await assert.rejects(refresh(), { code: 'unavailable' });
    assert.equal(server.seen.length - before, 1);

    // 取消。
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(refreshTokens({ metadata: local, clientId: 'c', refreshToken: 'rt', fetch, signal: controller.signal }), { code: 'cancelled' });
  } finally {
    await server.close();
  }
});

test('身份令牌：发行方、受众、有效期、主体、nonce 都要对', () => {
  const now = Date.UTC(2026, 11, 1);
  const good = { iss: metadata.issuer, aud: 'jiangxin-desktop', sub: 'person-1', exp: now / 1000 + 300, nonce: 'N', name: '张三', tenant_id: 'tenant-1' };
  const expected = { issuer: metadata.issuer, clientId: 'jiangxin-desktop', nonce: 'N', now };
  const claims = readIdToken(idToken(good), expected);
  assert.deepEqual(identityFromClaims(claims), { subject: 'person-1', name: '张三', tenantId: 'tenant-1' });
  // 受众可以是数组；续期时不核 nonce；没有名字和工作空间的身份也认。
  assert.equal(readIdToken(idToken({ ...good, aud: ['other', 'jiangxin-desktop'] }), expected).sub, 'person-1');
  assert.equal(readIdToken(idToken({ ...good, nonce: undefined }), { ...expected, nonce: undefined }).sub, 'person-1');
  assert.deepEqual(identityFromClaims({ sub: 'person-1', name: '  ' }), { subject: 'person-1', name: null, tenantId: null });

  assert.throws(() => readIdToken(idToken({ ...good, iss: 'https://id.attacker.example/' }), expected), { code: 'issuer_mismatch' });
  assert.throws(() => readIdToken(idToken({ ...good, aud: 'another-client' }), expected), { code: 'bad_response' });
  assert.throws(() => readIdToken(idToken({ ...good, exp: now / 1000 - 3600 }), expected), { code: 'bad_response' });
  assert.throws(() => readIdToken(idToken({ ...good, sub: '' }), expected), { code: 'bad_response' });
  assert.throws(() => readIdToken(idToken({ ...good, nonce: 'other' }), expected), { code: 'bad_response' });
  assert.throws(() => readIdToken('不是令牌', expected), { code: 'bad_response' });
  assert.throws(() => readIdToken('a.b', expected), { code: 'bad_response' });
  assert.throws(() => readIdToken(`a.${Buffer.from('[1]').toString('base64url')}.c`, expected), { code: 'bad_response' });
});

test('工作空间的名字：带着访问令牌经网关问外壳目录；问不到、说的不是这个工作空间、拿编号顶替的，都当没有', async () => {
  /** @type {{ status: number, body?: unknown }} */
  let answer = { status: 200 };
  /** @type {string | undefined} */
  let authorization;
  let asked = 0;
  const server = await serve((request) => {
    authorization = request.headers.authorization;
    if (request.url !== '/api/capabilities/shell') return undefined;
    asked += 1;
    return answer;
  });
  try {
    const ask = () => fetchWorkspace({ gateway: server.origin, accessToken: 'the-access-token', tenantId: 'tenant-1', fetch });
    answer = { status: 200, body: { tenant: { id: 'tenant-1', name: '示例工作空间' }, remotes: [] } };
    assert.deepEqual(await ask(), { name: '示例工作空间', status: 200 });
    assert.equal(authorization, 'Bearer the-access-token');

    answer = { status: 200, body: { tenant: { id: 'tenant-2', name: '别的工作空间' }, remotes: [] } };
    assert.equal((await ask()).name, null);
    answer = { status: 200, body: { tenant: { id: 'tenant-1', name: 'tenant-1' }, remotes: [] } };
    assert.equal((await ask()).name, null);
    answer = { status: 200, body: { tenant: null, remotes: [] } };
    assert.equal((await ask()).name, null);
    for (const status of [401, 403, 404, 502]) {
      answer = { status, body: { code: 'error' } };
      assert.deepEqual(await ask(), { name: null, status });
    }
    answer = { status: 200, body: '不是 JSON' };
    assert.equal((await ask()).name, null);

    // 没有工作空间的身份（平台一侧的账号）不问。
    const before = asked;
    assert.deepEqual(await fetchWorkspace({ gateway: server.origin, accessToken: 't', tenantId: null, fetch }), { name: null, status: 'no_tenant' });
    assert.equal(asked, before);
  } finally {
    await server.close();
  }
  assert.deepEqual(await fetchWorkspace({ gateway: server.origin, accessToken: 't', tenantId: 'tenant-1', fetch }), { name: null, status: 'error' });
});
