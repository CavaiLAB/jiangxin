'use strict';

/**
 * 和平台身份服务（OIDC 发行方）说话的那几步：读发现文档、拼授权地址、核对回调、换令牌、续期、吊销。
 * 不依赖 Electron；网络请求用传进来的 fetch，方便测试。
 *
 * 桌面壳是不带密钥的公开客户端，走授权码加 PKCE（RFC 8252、RFC 7636）。
 * 这里的函数都不打印、也不在报错里带令牌、授权码和授权地址的查询串。
 */

const { AccountError } = require('./errors');

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * OIDC 的 display 能取的值（OIDC Core 1.0 第 3.1.2.1 节）。
 * @typedef {'page' | 'popup' | 'touch' | 'wap'} Display
 */
/** @type {readonly Display[]} */
const DISPLAY_VALUES = Object.freeze(['page', 'popup', 'touch', 'wap']);

/**
 * 去掉结尾的斜杠再比：发行方配成 https://id.example.com 和 https://id.example.com/ 是同一个。
 * @param {string} value
 * @returns {string}
 */
function trimSlash(value) {
  return value.replace(/\/+$/, '');
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {RequestInit} init
 * @param {{ signal?: AbortSignal, timeoutMs?: number }} options
 * @param {string} what 报错里用的说法
 * @returns {Promise<Response>}
 */
async function request(fetchImpl, url, init, { signal, timeoutMs = REQUEST_TIMEOUT_MS }, what) {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    // 协议端点不该跳转；跳转一律当成答复不对，不跟着走（免得把令牌带到别处）。
    return await fetchImpl(url, { ...init, redirect: 'manual', signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]) });
  } catch (error) {
    if (signal?.aborted) throw new AccountError('cancelled', '登录被取消了');
    throw new AccountError('unavailable', `${what}：连不上平台`, { cause: error });
  }
}

/**
 * @param {Response} response
 * @returns {Promise<Record<string, unknown> | undefined>}
 */
async function readJson(response) {
  try {
    const body = await response.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? body : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @typedef {object} Metadata
 * @property {string} issuer 发现文档里写的发行方，回调和令牌里的 iss 都和它逐字比
 * @property {string} authorizationEndpoint
 * @property {string} tokenEndpoint
 * @property {string | undefined} revocationEndpoint
 * @property {boolean} issParameterSupported 授权回调会不会带 iss（RFC 9207）
 */

/**
 * 读发行方的发现文档。
 * @param {object} input
 * @param {string} input.issuer 配置里的发行方地址
 * @param {typeof fetch} input.fetch
 * @param {AbortSignal} [input.signal]
 * @param {number} [input.timeoutMs]
 * @returns {Promise<Metadata>}
 */
async function discover({ issuer, fetch: fetchImpl, signal, timeoutMs }) {
  const url = `${trimSlash(issuer)}/.well-known/openid-configuration`;
  const response = await request(fetchImpl, url, { headers: { Accept: 'application/json' } }, { signal, timeoutMs }, '读身份服务的发现文档');
  const body = response.ok ? await readJson(response) : undefined;
  if (body === undefined) {
    await response.body?.cancel().catch(() => {});
    throw new AccountError('unavailable', `读身份服务的发现文档：状态 ${String(response.status)}`);
  }
  if (typeof body.issuer !== 'string' || trimSlash(body.issuer) !== trimSlash(issuer)) {
    throw new AccountError('issuer_mismatch', '发现文档里的发行方不是配置的那个');
  }
  const origin = new URL(issuer).origin;
  /**
   * 端点必须和发行方同源：授权码、刷新令牌只发给配置的那个身份服务。
   * @param {string} name
   * @param {boolean} required
   */
  const endpoint = (name, required) => {
    const value = body[name];
    if (value === undefined && !required) return undefined;
    let parsed;
    try {
      parsed = new URL(String(value));
    } catch {
      parsed = undefined;
    }
    if (typeof value !== 'string' || parsed === undefined || parsed.origin !== origin || parsed.hash !== '') {
      throw new AccountError('bad_response', `发现文档里的 ${name} 不合法`);
    }
    return value;
  };
  const methods = body.code_challenge_methods_supported;
  if (Array.isArray(methods) && !methods.includes('S256')) throw new AccountError('bad_response', '身份服务不支持 S256 的 PKCE');
  return {
    issuer: body.issuer,
    authorizationEndpoint: /** @type {string} */ (endpoint('authorization_endpoint', true)),
    tokenEndpoint: /** @type {string} */ (endpoint('token_endpoint', true)),
    revocationEndpoint: endpoint('revocation_endpoint', false),
    issParameterSupported: body.authorization_response_iss_parameter_supported === true,
  };
}

/**
 * 拼授权地址。返回值里有 state、nonce 和 PKCE 挑战，不要写进日志。
 * @param {object} input
 * @param {Metadata} input.metadata
 * @param {string} input.clientId
 * @param {string} input.redirectUri
 * @param {string[]} input.scopes
 * @param {string} input.state
 * @param {string} input.nonce
 * @param {string} input.challenge
 * @param {Display} [input.display] 登录页怎么排（OIDC Core 1.0 第 3.1.2.1 节的 display）。
 *   客户端窗口里的登录层给 popup：认证页按它排成透明底、卡片居中的紧凑版；系统浏览器里不带。
 * @returns {string}
 */
// 不带 resource：平台按客户端登记的那一个受众签发。带了而与登记值差一个字符（比如结尾的斜杠），身份服务停在自己的错误页上不回跳，
// 壳只能干等到超时（2026-12-01 与真实平台联调实测）。
function buildAuthorizeUrl({ metadata, clientId, redirectUri, scopes, state, nonce, challenge, display }) {
  if (display !== undefined && !DISPLAY_VALUES.includes(display)) throw new TypeError(`display 只能是 ${DISPLAY_VALUES.join('、')} 之一`);
  const url = new URL(metadata.authorizationEndpoint);
  for (const [name, value] of [
    ['response_type', 'code'],
    ['client_id', clientId],
    ['redirect_uri', redirectUri],
    ['scope', scopes.join(' ')],
    ['state', state],
    ['nonce', nonce],
    ['code_challenge', challenge],
    ['code_challenge_method', 'S256'],
    ...(display === undefined ? [] : [['display', display]]),
  ]) {
    url.searchParams.set(name, value);
  }
  return url.href;
}

/**
 * 核对授权回调（state 已经由回调服务比过），取出授权码。
 * @param {URLSearchParams} params
 * @param {Metadata} metadata
 * @returns {string} 授权码
 */
function readCallback(params, metadata) {
  // 发行方先核：回调不是配置的那个身份服务给的，后面的内容一概不信（RFC 9207）。
  const issuers = params.getAll('iss');
  if (issuers.length > 1 || (issuers.length === 1 && issuers[0] !== metadata.issuer) || (issuers.length === 0 && metadata.issParameterSupported)) {
    throw new AccountError('issuer_mismatch', '回调里的发行方不是配置的那个');
  }
  const error = params.get('error');
  if (error !== null) {
    const code = /^[A-Za-z0-9_.-]{1,64}$/.test(error) ? error : 'unknown';
    if (code === 'access_denied') throw new AccountError('denied', '登录被拒绝了');
    throw new AccountError('rejected', `身份服务没有给授权码：${code}`, { detail: code });
  }
  const codes = params.getAll('code');
  if (codes.length !== 1 || codes[0] === '') throw new AccountError('bad_response', '回调里没有授权码');
  return codes[0];
}

/**
 * @typedef {object} TokenSet
 * @property {string} accessToken
 * @property {number} expiresIn 访问令牌的有效期，秒
 * @property {string | undefined} refreshToken
 * @property {string | undefined} idToken
 */

/**
 * @param {typeof fetch} fetchImpl
 * @param {Metadata} metadata
 * @param {Record<string, string>} form
 * @param {{ signal?: AbortSignal, timeoutMs?: number }} options
 * @param {string} what
 * @returns {Promise<TokenSet>}
 */
async function tokenRequest(fetchImpl, metadata, form, options, what) {
  const response = await request(fetchImpl, metadata.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
  }, options, what);
  const body = await readJson(response);
  if (!response.ok) {
    const code = typeof body?.error === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(body.error) ? body.error : undefined;
    // 平台明确说不行（授权码或刷新令牌失效、客户端不被接受）：重试没有用。408、429 和 5xx 是一时的。
    if (code !== undefined && response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
      throw new AccountError('rejected', `${what}：身份服务拒绝了（${code}）`, { detail: code });
    }
    throw new AccountError('unavailable', `${what}：状态 ${String(response.status)}`);
  }
  const expiresIn = Number(body?.expires_in);
  if (
    body === undefined || typeof body.access_token !== 'string' || body.access_token === ''
    || typeof body.token_type !== 'string' || body.token_type.toLowerCase() !== 'bearer'
    || !Number.isFinite(expiresIn) || expiresIn <= 0
  ) {
    throw new AccountError('bad_response', `${what}：答复里缺少访问令牌或有效期`);
  }
  return {
    accessToken: body.access_token,
    expiresIn,
    refreshToken: typeof body.refresh_token === 'string' && body.refresh_token !== '' ? body.refresh_token : undefined,
    idToken: typeof body.id_token === 'string' && body.id_token !== '' ? body.id_token : undefined,
  };
}

/**
 * 用授权码换令牌。公开客户端不带密钥，靠 PKCE 的校验串证明是发起请求的那一个。
 * @param {object} input
 * @param {Metadata} input.metadata
 * @param {string} input.clientId
 * @param {string} input.code
 * @param {string} input.redirectUri
 * @param {string} input.verifier
 * @param {typeof fetch} input.fetch
 * @param {AbortSignal} [input.signal]
 * @returns {Promise<TokenSet>}
 */
function exchangeCode({ metadata, clientId, code, redirectUri, verifier, fetch: fetchImpl, signal }) {
  return tokenRequest(fetchImpl, metadata, {
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  }, { signal }, '用授权码换令牌');
}

/**
 * 用刷新令牌换一组新的。平台的刷新令牌是轮换的：答复里会带一个新的刷新令牌，旧的随即作废。
 * @param {object} input
 * @param {Metadata} input.metadata
 * @param {string} input.clientId
 * @param {string} input.refreshToken
 * @param {typeof fetch} input.fetch
 * @param {AbortSignal} [input.signal]
 * @param {number} [input.timeoutMs]
 * @returns {Promise<TokenSet>}
 */
function refreshTokens({ metadata, clientId, refreshToken, fetch: fetchImpl, signal, timeoutMs }) {
  return tokenRequest(fetchImpl, metadata, {
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: refreshToken,
  }, { signal, timeoutMs }, '续期');
}

/**
 * 吊销一个刷新令牌（RFC 7009）。平台没有吊销端点时返回 false。
 * @param {object} input
 * @param {Metadata} input.metadata
 * @param {string} input.clientId
 * @param {string} input.token
 * @param {typeof fetch} input.fetch
 * @returns {Promise<boolean>} 平台确认了返回 true
 */
async function revokeToken({ metadata, clientId, token, fetch: fetchImpl }) {
  if (metadata.revocationEndpoint === undefined) return false;
  const response = await request(fetchImpl, metadata.revocationEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ token, token_type_hint: 'refresh_token', client_id: clientId }).toString(),
  }, {}, '吊销刷新令牌');
  await response.body?.cancel().catch(() => {});
  if (!response.ok) throw new AccountError('unavailable', `吊销刷新令牌：状态 ${String(response.status)}`);
  return true;
}

/**
 * 读身份令牌里的声明，并核对发行方、受众、有效期和 nonce。
 *
 * 不验签名：身份令牌是壳自己从令牌端点直接取回来的，按 OIDC Core 3.1.3.7 可以凭传输层认服务端；
 * 这些声明在壳里也只用来显示「登录的是谁」，不拿来做任何放行的判断。
 * @param {string} idToken
 * @param {object} expected
 * @param {string} expected.issuer
 * @param {string} expected.clientId
 * @param {string} [expected.nonce] 换码时必须核；续期拿到的身份令牌不带或带原值，不核
 * @param {number} expected.now 当前时间，毫秒
 * @returns {Record<string, unknown>}
 */
function readIdToken(idToken, { issuer, clientId, nonce, now }) {
  const parts = idToken.split('.');
  /** @type {unknown} */
  let claims;
  try {
    claims = parts.length === 3 ? JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) : undefined;
  } catch {
    claims = undefined;
  }
  if (typeof claims !== 'object' || claims === null || Array.isArray(claims)) throw new AccountError('bad_response', '身份令牌不是预期的格式');
  const payload = /** @type {Record<string, unknown>} */ (claims);
  if (payload.iss !== issuer) throw new AccountError('issuer_mismatch', '身份令牌的发行方不是配置的那个');
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(clientId)) throw new AccountError('bad_response', '身份令牌不是发给这个客户端的');
  // 时钟允许差一分钟。
  if (typeof payload.exp !== 'number' || payload.exp * 1000 + 60_000 < now) throw new AccountError('bad_response', '身份令牌已经过期');
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new AccountError('bad_response', '身份令牌里没有主体');
  if (nonce !== undefined && payload.nonce !== nonce) throw new AccountError('bad_response', '身份令牌的 nonce 对不上');
  return payload;
}

module.exports = { DISPLAY_VALUES, discover, buildAuthorizeUrl, readCallback, exchangeCode, refreshTokens, revokeToken, readIdToken, trimSlash };
