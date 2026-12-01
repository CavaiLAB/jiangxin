'use strict';

/**
 * 测试用的假平台：一个本机 HTTP 服务，同时扮演身份服务（OIDC 发行方）和网关。
 * 只实现桌面壳登录用到的那几步，行为照平台的来：
 *   - 只认登记过的客户端与回调地址；回环端口可以「任意端口都认」，也可以「只认登记的几个」；
 *   - 授权码加 PKCE（只认 S256），带 openid 就必须带 nonce，resource 不带就按登记的受众、带了就必须是登记的受众；
 *   - 刷新令牌轮换，旧的再用一次就把整条登录吊销；账号停用后换码和续期一律 invalid_grant；
 *   - 回调带 iss。
 * 另外留了几个开关，用来演出错的情形（发行方不符、state 不符、拒绝授权等）。
 *
 * 这里发的令牌都是随机串，不是真的凭据。
 */

const crypto = require('node:crypto');
const http = require('node:http');

const random = (/** @type {string} */ prefix) => `${prefix}-${crypto.randomBytes(18).toString('base64url')}`;
const b64 = (/** @type {unknown} */ value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * @param {object} [options]
 * @param {string} [options.clientId]
 * @param {'any' | number[]} [options.loopbackPorts] 回调的回环端口：any 任意端口都认；数组只认其中的端口
 * @param {string} [options.redirectPath]
 * @param {string[]} [options.scopes] 客户端可以申请的范围
 * @param {{ sub: string, name: string, tenantId: string | null, tenantName: string | null }} [options.user]
 * @param {number} [options.accessTokenSeconds]
 */
async function startFakePlatform(options = {}) {
  const clientId = options.clientId ?? 'jiangxin-desktop';
  const loopbackPorts = options.loopbackPorts ?? 'any';
  const redirectPath = options.redirectPath ?? '/callback';
  const allowedScopes = options.scopes ?? ['openid', 'offline_access', 'qian.api'];
  const user = options.user ?? { sub: '6f1c1f0a-1111-4222-8333-444455556666', name: '测试成员', tenantId: '0a0b0c0d-aaaa-4bbb-8ccc-ddddeeeeffff', tenantName: '示例工作空间' };

  /** 可以在测试里改的开关。 */
  const behavior = {
    /** 回调里的 iss 换成这个值；null 表示不带 iss。 */
    callbackIssuer: /** @type {string | null | undefined} */ (undefined),
    /** 回调里的 state 换成这个值。 */
    callbackState: /** @type {string | undefined} */ (undefined),
    /** 授权端点直接带着这个错误回跳（比如 access_denied）。 */
    authorizeError: /** @type {string | undefined} */ (undefined),
    /** 发现文档里的 issuer 换成这个值。 */
    discoveryIssuer: /** @type {string | undefined} */ (undefined),
    /** 身份令牌里的 iss 换成这个值。 */
    idTokenIssuer: /** @type {string | undefined} */ (undefined),
    /** 账号停用：换码和续期一律 invalid_grant。 */
    accountDisabled: false,
    /** 令牌端点直接答这个状态码（演平台一时不可用）。 */
    tokenStatus: /** @type {number | undefined} */ (undefined),
    /** 令牌端点答复前先等这么久（演慢请求，测并发）。 */
    tokenDelayMs: 0,
    /** 外壳目录（GET /api/capabilities/shell）答这个状态码。 */
    catalogStatus: 200,
    /** 没有吊销端点。 */
    noRevocation: false,
  };

  /** 发生过的事，给断言用。 */
  const record = {
    /** @type {Array<Record<string, string>>} */ authorizeRequests: [],
    /** @type {Array<Record<string, string>>} */ tokenRequests: [],
    /** @type {string[]} */ revoked: [],
    /** 发出去过的所有令牌与授权码：日志里一个都不该出现。 */
    /** @type {Set<string>} */ secrets: new Set(),
    bootstrapRequests: 0,
    catalogRequests: 0,
    /** 同一时刻在处理的令牌请求数的最大值。 */
    maxConcurrentTokenRequests: 0,
    familiesRevokedForReuse: 0,
  };

  /** @type {Map<string, { challenge: string, redirectUri: string, nonce: string, scope: string, used: boolean }>} */
  const codes = new Map();
  /** 刷新令牌 -> 所属的登录（族）与是否已用过。 */
  /** @type {Map<string, { family: string, used: boolean }>} */
  const refreshTokens = new Map();
  /** @type {Set<string>} */
  const liveFamilies = new Set();
  /** @type {Map<string, { family: string }>} */
  const accessTokens = new Map();
  let concurrentTokenRequests = 0;

  /** @type {string} */
  let origin = '';
  const issuer = () => `${origin}/`;

  const issue = (/** @type {string} */ family, /** @type {string} */ nonce) => {
    const accessToken = random('at');
    const refreshToken = random('rt');
    accessTokens.set(accessToken, { family });
    refreshTokens.set(refreshToken, { family, used: false });
    const claims = {
      iss: behavior.idTokenIssuer ?? issuer(), aud: clientId, sub: user.sub, name: user.name,
      ...(user.tenantId === null ? {} : { tenant_id: user.tenantId }),
      ...(nonce === '' ? {} : { nonce }),
      iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300,
    };
    const idToken = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.${crypto.randomBytes(12).toString('base64url')}`;
    for (const secret of [accessToken, refreshToken, idToken]) record.secrets.add(secret);
    return { access_token: accessToken, token_type: 'Bearer', expires_in: options.accessTokenSeconds ?? 900, refresh_token: refreshToken, id_token: idToken, scope: allowedScopes.join(' ') };
  };

  const redirectAllowed = (/** @type {string} */ value) => {
    let url;
    try {
      url = new URL(value);
    } catch {
      return false;
    }
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.pathname !== redirectPath || url.search !== '' || url.hash !== '') return false;
    return loopbackPorts === 'any' ? url.port !== '' : loopbackPorts.includes(Number(url.port));
  };

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', origin);
    const json = (/** @type {number} */ status, /** @type {unknown} */ body) => {
      const text = JSON.stringify(body);
      response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' });
      response.end(text);
    };
    const form = async () => {
      /** @type {Buffer[]} */
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      return Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
    };

    if (request.method === 'GET' && url.pathname === '/.well-known/openid-configuration') {
      return json(200, {
        issuer: behavior.discoveryIssuer ?? issuer(),
        authorization_endpoint: `${origin}/connect/authorize`,
        token_endpoint: `${origin}/connect/token`,
        ...(behavior.noRevocation ? {} : { revocation_endpoint: `${origin}/connect/revocation` }),
        end_session_endpoint: `${origin}/connect/logout`,
        jwks_uri: `${origin}/.well-known/jwks`,
        code_challenge_methods_supported: ['S256'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        response_types_supported: ['code'],
        authorization_response_iss_parameter_supported: true,
      });
    }

    if (request.method === 'GET' && url.pathname === '/connect/authorize') {
      const query = Object.fromEntries(url.searchParams);
      record.authorizeRequests.push(query);
      const scopes = (query.scope ?? '').split(' ').filter(Boolean);
      // 客户端或回调地址不对：不回跳，直接报错（真的身份服务也是这样，免得成了开放重定向）。
      if (query.client_id !== clientId || !redirectAllowed(query.redirect_uri ?? '')) return json(400, { error: 'invalid_request', error_description: 'client or redirect_uri' });
      const back = new URL(query.redirect_uri);
      const finish = () => {
        if (behavior.callbackIssuer !== null) back.searchParams.set('iss', behavior.callbackIssuer ?? issuer());
        response.writeHead(302, { Location: back.href, 'Cache-Control': 'no-store' });
        response.end();
      };
      back.searchParams.set('state', behavior.callbackState ?? query.state ?? '');
      const invalid = query.response_type !== 'code' || query.code_challenge_method !== 'S256' || !query.code_challenge
        || (scopes.includes('openid') && !query.nonce) || scopes.some((scope) => !allowedScopes.includes(scope));
      const error = behavior.authorizeError ?? (invalid ? 'invalid_request' : query.resource !== undefined && query.resource !== origin ? 'invalid_target' : undefined);
      if (error !== undefined) {
        back.searchParams.set('error', error);
        return finish();
      }
      const code = random('code');
      record.secrets.add(code);
      codes.set(code, { challenge: query.code_challenge, redirectUri: query.redirect_uri, nonce: query.nonce ?? '', scope: query.scope ?? '', used: false });
      back.searchParams.set('code', code);
      return finish();
    }

    if (request.method === 'POST' && url.pathname === '/connect/token') {
      const body = await form();
      record.tokenRequests.push(body);
      concurrentTokenRequests += 1;
      record.maxConcurrentTokenRequests = Math.max(record.maxConcurrentTokenRequests, concurrentTokenRequests);
      try {
        if (behavior.tokenDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, behavior.tokenDelayMs));
        if (behavior.tokenStatus !== undefined) return json(behavior.tokenStatus, { error: 'temporarily_unavailable' });
        if (body.client_id !== clientId) return json(400, { error: 'invalid_client' });
        if (body.grant_type === 'authorization_code') {
          const entry = codes.get(body.code ?? '');
          const challenge = crypto.createHash('sha256').update(body.code_verifier ?? '', 'ascii').digest('base64url');
          if (entry === undefined || entry.used || entry.redirectUri !== body.redirect_uri || entry.challenge !== challenge || behavior.accountDisabled) {
            return json(400, { error: 'invalid_grant' });
          }
          entry.used = true;
          const family = random('family');
          liveFamilies.add(family);
          return json(200, issue(family, entry.nonce));
        }
        if (body.grant_type === 'refresh_token') {
          const entry = refreshTokens.get(body.refresh_token ?? '');
          if (entry === undefined || !liveFamilies.has(entry.family) || behavior.accountDisabled) return json(400, { error: 'invalid_grant' });
          if (entry.used) {
            // 用过的刷新令牌又来了：当成盗用，整条登录吊销。
            liveFamilies.delete(entry.family);
            record.familiesRevokedForReuse += 1;
            return json(400, { error: 'invalid_grant' });
          }
          entry.used = true;
          return json(200, issue(entry.family, ''));
        }
        return json(400, { error: 'unsupported_grant_type' });
      } finally {
        concurrentTokenRequests -= 1;
      }
    }

    if (request.method === 'POST' && url.pathname === '/connect/revocation' && !behavior.noRevocation) {
      const body = await form();
      if (body.client_id !== clientId) return json(400, { error: 'invalid_client' });
      const entry = refreshTokens.get(body.token ?? '');
      if (entry !== undefined) {
        liveFamilies.delete(entry.family);
        record.revoked.push(body.token);
      }
      response.writeHead(200, { 'Content-Length': 0 });
      return response.end();
    }

    if (request.method === 'GET' && url.pathname === '/api/shell/bootstrap') {
      // 真实网关的外壳聚合接口只认浏览器的 Cookie 会话，带访问令牌一律 401（2026-12-01 与真实平台联调实测）。
      record.bootstrapRequests += 1;
      return json(401, { code: 'UNAUTHENTICATED' });
    }

    if (request.method === 'GET' && url.pathname === '/api/capabilities/shell') {
      // 平台表面的外壳目录，经网关、认访问令牌：{ tenant: { id, name }, remotes }。平台一侧的账号没有租户表面，真实平台答 401。
      record.catalogRequests += 1;
      const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
      const entry = token === undefined ? undefined : accessTokens.get(token);
      if (entry === undefined || !liveFamilies.has(entry.family) || user.tenantId === null) return json(401, { code: 'UNAUTHENTICATED' });
      if (behavior.catalogStatus !== 200) return json(behavior.catalogStatus, { code: 'error' });
      return json(200, { tenant: { id: user.tenantId, name: user.tenantName ?? user.tenantId }, remotes: [], cacheScope: 'private' });
    }

    response.writeHead(404, { 'Content-Length': 0 });
    response.end();
  });

  await new Promise((resolve) => server.listen({ host: '127.0.0.1', port: 0 }, () => resolve(undefined)));
  origin = `http://127.0.0.1:${String(/** @type {import('node:net').AddressInfo} */ (server.address()).port)}`;

  return {
    /** 发行方地址（带结尾斜杠，和平台实际给的写法一样）。 */
    get issuer() { return issuer(); },
    /** 网关的源地址。这个假平台里和发行方是同一个服务。 */
    gateway: origin,
    clientId,
    user,
    behavior,
    record,
    /** 现在还有效的登录条数。 */
    liveSessions: () => liveFamilies.size,
    close: () => new Promise((resolve) => {
      server.close(() => resolve(undefined));
      server.closeAllConnections();
    }),
  };
}

/**
 * 假装是系统浏览器：打开授权地址，跟着回跳走到本机的回调页，把那一页的状态码和内容记下来。
 * 登录页上「人在操作」的那一段省掉了：假平台直接当作已经登录、已经同意。
 * @returns {{ open: (url: string) => void, visits: Array<Promise<{ status: number, text: string, location: string } | { error: string }>> }}
 */
function fakeBrowser() {
  /** @type {Array<Promise<{ status: number, text: string, location: string } | { error: string }>>} */
  const visits = [];
  return {
    visits,
    open(url) {
      visits.push((async () => {
        try {
          const first = await fetch(url, { redirect: 'manual' });
          await first.body?.cancel();
          const location = first.headers.get('location');
          if (first.status !== 302 || location === null) return { error: `授权端点答了 ${String(first.status)}` };
          const page = await fetch(location, { headers: { 'Accept-Language': 'zh-CN,zh;q=0.9' } });
          return { status: page.status, text: await page.text(), location };
        } catch (error) {
          return { error: error instanceof Error ? error.message : String(error) };
        }
      })());
    },
  };
}

module.exports = { startFakePlatform, fakeBrowser };
