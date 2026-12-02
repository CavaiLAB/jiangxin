// 假授权服务器的 HTTP 一层：元数据、授权端点（一个允许/拒绝页）、令牌端点、吊销、内省、健康检查、故障注入。
// 只用 Node 自带模块，只绑回环地址。状态在 grants.mjs，配置在 config.mjs，命令行入口是 server.mjs。
//
// 回调地址、受众、发行方一律按整段字符串比是否相等。错误码照 OAuth 2.1 草案第 13 版、RFC 8707、RFC 7009、RFC 7662；
// error_description 只能是 ASCII，所以写英文，给人看的页面写中文。内部出错只回一句固定的话，细节只进标准错误输出。

import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import { isScopeToken, resourceProblem } from './config.mjs'
import { GrantStore, OAuthError, fingerprint, isS256Challenge, safeEqual, splitScope } from './grants.mjs'

export const SERVICE = 'jiangxin-mock-oauth'
const MAX_BODY = 64 * 1024
const MAX_STATE = 1024
const TRANSACTION_TTL_MS = 10 * 60 * 1000
const FAULT_STATUSES = new Set([500, 502, 503, 504])
const FAULT_ENDPOINTS = new Set(['token', 'introspect', 'revoke'])
const REFRESH_FAULTS = new Set(['invalid_grant', 'unavailable'])

/** 请求体超过上限。 */
class TooLarge extends Error {}

/** 给人看的错误页，不回跳（客户端或回调地址不对时不能回跳，OAuth 2.1 第 4.1.2.1 节）。 */
class PageError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function mediaType(header) {
  return typeof header === 'string' ? header.split(';')[0].trim().toLowerCase() : ''
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new TooLarge()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function readForm(req) {
  if (mediaType(req.headers['content-type']) !== 'application/x-www-form-urlencoded') {
    throw new OAuthError('invalid_request', 'content type must be application/x-www-form-urlencoded')
  }
  return new URLSearchParams(await readBody(req))
}

/** 取一个只能出现一次的参数；没带或者是空串当没带（RFC 6749 第 3.1 节）。 */
function single(params, name, required = false) {
  const values = params.getAll(name)
  if (values.length > 1) throw new OAuthError('invalid_request', `parameter ${name} must not be repeated`)
  if (values.length === 0 || values[0] === '') {
    if (required) throw new OAuthError('invalid_request', `missing parameter ${name}`)
    return undefined
  }
  return values[0]
}

/** application/x-www-form-urlencoded 的解码（Basic 认证里的客户端标识和密钥是这样编码的，RFC 6749 第 2.3.1 节）。 */
function formDecode(value) {
  return decodeURIComponent(value.replaceAll('+', ' '))
}

function sendJson(res, status, value, headers = {}) {
  const payload = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    pragma: 'no-cache',
    ...headers,
  })
  res.end(payload)
}

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}

const STYLE = `
  body { font: 15px/1.6 system-ui, sans-serif; max-width: 34rem; margin: 3rem auto; padding: 0 1rem; color: #1f2329; }
  h1 { font-size: 1.3rem; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: .3rem 1rem; }
  dt { color: #646a73; }
  dd { margin: 0; word-break: break-all; }
  fieldset { border: 1px solid #dee0e3; border-radius: 8px; margin: 1rem 0; }
  label { display: block; padding: .2rem 0; }
  button { font: inherit; padding: .4rem 1.4rem; margin-right: .6rem; border-radius: 6px; border: 1px solid #c4c8cf; background: #fff; cursor: pointer; }
  button[value="allow"] { background: #1664ff; border-color: #1664ff; color: #fff; }
  .note { color: #646a73; font-size: .9em; }
`

function page(title, body) {
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head>
<body>
${body}
</body>
</html>
`
}

/** 授权页：显示是哪个客户端、回调到哪台主机、要访问哪个服务，选一个假用户，点允许或拒绝。 */
function consentPage({ txn, client, redirectUri, resource, scope, users }) {
  const host = new URL(redirectUri).host
  const options = users.map((user, index) =>
    `<label><input type="radio" name="user" value="${escapeHtml(user.id)}"${index === 0 ? ' checked' : ''} data-mock-oauth-user="${escapeHtml(user.id)}"> ${escapeHtml(user.name)}（${escapeHtml(user.id)}）</label>`).join('\n      ')
  return page('授权 · 匠心假授权服务器', `<main data-mock-oauth-consent="">
  <h1>授权给「${escapeHtml(client.name)}」吗？</h1>
  <p class="note">这是本机测试用的假授权服务器，用户和数据都是假的。</p>
  <dl>
    <dt>客户端</dt><dd>${escapeHtml(client.name)}（${escapeHtml(client.id)}）</dd>
    <dt>授权以后回到</dt><dd data-mock-oauth-redirect-host="">${escapeHtml(host)}</dd>
    <dt>要访问的服务</dt><dd>${escapeHtml(resource)}</dd>
    <dt>权限范围</dt><dd>${scope === '' ? '（没有指定）' : escapeHtml(scope)}</dd>
  </dl>
  <form method="post" action="/authorize">
    <input type="hidden" name="txn" value="${escapeHtml(txn)}">
    <fieldset>
      <legend>以哪个假用户的身份授权</legend>
      ${options}
    </fieldset>
    <button type="submit" name="decision" value="allow" data-mock-oauth-decision="allow">允许</button>
    <button type="submit" name="decision" value="deny" data-mock-oauth-decision="deny">拒绝</button>
  </form>
</main>`)
}

function errorPage(code, message) {
  return page('出错了 · 匠心假授权服务器', `<main data-mock-oauth-error="${escapeHtml(code)}">
  <h1>授权请求不对</h1>
  <p>${escapeHtml(message)}</p>
  <p class="note">这一页不会跳回客户端。回到客户端重新发起授权。</p>
</main>`)
}

/** 在登记的回调地址后面加上参数。base 一定是配置里登记的那个字符串，不是请求里带来的。 */
function callbackUrl(base, params) {
  const target = new URL(base)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) target.searchParams.append(key, value)
  }
  return target.href
}

/** 故障注入：让某个端点接下来几次直接回 5xx，或者让接下来几次刷新失败。 */
export class Faults {
  constructor() {
    this.reset()
  }

  reset() {
    this.endpoints = new Map()
    this.refreshFault = undefined
  }

  /**
   * @param {object} spec { endpoint, count, status } 或 { refresh, count }
   * @returns 校验不过时的原因（中文），通过时为 undefined
   */
  set(spec) {
    if (spec === null || typeof spec !== 'object') return '要一个 JSON 对象'
    const count = spec.count === undefined ? 1 : spec.count
    if (!Number.isInteger(count) || count < 1 || count > 100) return 'count 要是 1 到 100 的整数'
    if (spec.endpoint !== undefined) {
      if (!FAULT_ENDPOINTS.has(spec.endpoint)) return 'endpoint 只能是 token、introspect、revoke'
      const status = spec.status === undefined ? 503 : spec.status
      if (!FAULT_STATUSES.has(status)) return 'status 只能是 500、502、503、504'
      this.endpoints.set(spec.endpoint, { count, status })
      return undefined
    }
    if (spec.refresh !== undefined) {
      if (!REFRESH_FAULTS.has(spec.refresh)) return 'refresh 只能是 invalid_grant、unavailable'
      this.refreshFault = { count, mode: spec.refresh }
      return undefined
    }
    return '要写 endpoint 或 refresh'
  }

  /** 这个端点这一次要不要失败；要的话返回状态码，同时扣一次。 */
  take(endpoint) {
    const fault = this.endpoints.get(endpoint)
    if (fault === undefined) return undefined
    fault.count -= 1
    if (fault.count <= 0) this.endpoints.delete(endpoint)
    return fault.status
  }

  /** 这一次刷新要不要失败；要的话返回方式（invalid_grant、unavailable），同时扣一次。 */
  takeRefresh() {
    const fault = this.refreshFault
    if (fault === undefined) return undefined
    fault.count -= 1
    if (fault.count <= 0) this.refreshFault = undefined
    return fault.mode
  }

  snapshot() {
    return {
      endpoints: Object.fromEntries([...this.endpoints].map(([key, value]) => [key, { ...value }])),
      refresh: this.refreshFault === undefined ? null : { ...this.refreshFault },
    }
  }
}

export class MockAuthorizationServer {
  /**
   * @param {ReturnType<import('./config.mjs').loadConfig>} config
   * @param {object} [options]
   * @param {() => number} [options.now] 时钟（测试里换成假时钟）
   * @param {(entry: object) => void} [options.log] 每个请求一条日志（只有指纹，没有原文）
   */
  constructor(config, { now = Date.now, log = () => {} } = {}) {
    this.config = config
    this.now = now
    this.log = log
    this.store = new GrantStore({ now, ttl: { access: config.accessTokenTtl, refresh: config.refreshTokenTtl, code: config.codeTtl } })
    this.faults = new Faults()
    this.transactions = new Map()
    this.issuer = ''
    this.server = createServer((req, res) => {
      this.handle(req, res).catch((error) => {
        console.error('[mock-oauth] 处理请求出错：', error)
        if (!res.headersSent) sendJson(res, 500, { error: 'server_error', error_description: 'internal error' })
        else res.end()
      })
    })
  }

  /** 起来；端口给 0 时由系统挑。发行方是实际的地址（配置里写了 issuer 就用配置的）。 */
  async listen() {
    await new Promise((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(this.config.port, this.config.host, () => {
        this.server.off('error', reject)
        resolve()
      })
    })
    const { port } = this.server.address()
    const host = isIP(this.config.host) === 6 ? `[${this.config.host}]` : this.config.host
    this.issuer = this.config.issuer ?? `http://${host}:${port}`
    this.store.issuer = this.issuer
    this.sweeper = setInterval(() => { this.sweep() }, 60_000)
    this.sweeper.unref()
    return this.issuer
  }

  async close() {
    clearInterval(this.sweeper)
    await new Promise((resolve) => {
      this.server.close(() => resolve())
      this.server.closeAllConnections()
    })
  }

  sweep() {
    this.store.sweep()
    const now = this.now()
    for (const [key, txn] of this.transactions) {
      if (now >= txn.expiresAt) this.transactions.delete(key)
    }
  }

  metadata() {
    const issuer = this.issuer
    return {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      revocation_endpoint: `${issuer}/revoke`,
      introspection_endpoint: `${issuer}/introspect`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      introspection_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: false,
      ...(this.config.scopes.length > 0 ? { scopes_supported: [...this.config.scopes] } : {}),
    }
  }

  async handle(req, res) {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    const entry = { method: req.method, path }
    try {
      await this.route(req, res, url, entry)
    } catch (error) {
      if (error instanceof TooLarge) {
        entry.status = 413
        sendJson(res, 413, { error: 'invalid_request', error_description: 'request body too large' })
      } else if (error instanceof PageError) {
        entry.status = 400
        entry.error = error.code
        res.writeHead(400, PAGE_HEADERS)
        res.end(errorPage(error.code, error.message))
      } else if (error instanceof OAuthError) {
        entry.status = error.status
        entry.error = error.error
        // 401 一定带 WWW-Authenticate；客户端认证只认 Basic 和表单两种，挑战写 Basic。
        const headers = error.status === 401 ? { 'www-authenticate': `Basic realm="${SERVICE}"` } : {}
        sendJson(res, error.status, { error: error.error, error_description: error.description }, headers)
      } else {
        entry.status = 500
        throw error
      }
    } finally {
      this.log({ time: new Date(this.now()).toISOString(), ...entry })
    }
  }

  /** 路径和方法到处理函数。路径按整段比。 */
  routes() {
    return {
      '/healthz': { GET: (req, res, url, entry) => { entry.status = 200; sendJson(res, 200, { ok: true, service: SERVICE }) } },
      '/.well-known/oauth-authorization-server': {
        GET: (req, res, url, entry) => { entry.status = 200; sendJson(res, 200, this.metadata(), { 'cache-control': 'no-cache' }) },
      },
      '/authorize': { GET: (req, res, url, entry) => this.authorize(res, url.searchParams, entry), POST: (req, res, url, entry) => this.decide(req, res, entry) },
      '/token': { POST: (req, res, url, entry) => this.token(req, res, entry) },
      '/revoke': { POST: (req, res, url, entry) => this.revoke(req, res, entry) },
      '/introspect': { POST: (req, res, url, entry) => this.introspect(req, res, entry) },
      '/_mock/faults': {
        GET: (req, res, url, entry) => { entry.status = 200; sendJson(res, 200, this.faults.snapshot()) },
        POST: (req, res, url, entry) => this.setFault(req, res, entry),
      },
      '/_mock/expire': { POST: (req, res, url, entry) => this.expire(req, res, entry) },
      '/_mock/reset': { POST: (req, res, url, entry) => { this.faults.reset(); entry.status = 200; sendJson(res, 200, { ok: true }) } },
    }
  }

  async route(req, res, url, entry) {
    const path = url.pathname
    const methods = Object.hasOwn(this.routes(), path) ? this.routes()[path] : undefined
    if (methods === undefined) {
      entry.status = 404
      sendJson(res, 404, { error: 'not_found', message: `假授权服务器没有这个地址：${req.method} ${path}` })
      return
    }
    const handler = Object.hasOwn(methods, req.method) ? methods[req.method] : undefined
    if (handler === undefined) {
      entry.status = 405
      res.writeHead(405, { allow: Object.keys(methods).join(', ') })
      res.end()
      return
    }
    await handler(req, res, url, entry)
  }

  /** 授权端点（GET）：先核客户端和回调地址（不对就停在错误页），再核其余参数（不对就带着错误回跳），都对就出授权页。 */
  authorize(res, params, entry) {
    const pageSingle = (name) => {
      const values = params.getAll(name)
      if (values.length > 1) throw new PageError('invalid_request', `参数 ${name} 出现了不止一次。`)
      return values[0] === '' ? undefined : values[0]
    }
    const clientId = pageSingle('client_id')
    const client = clientId === undefined ? undefined : this.config.clients.get(clientId)
    if (client === undefined) throw new PageError('invalid_client', clientId === undefined ? '请求里没有 client_id。' : '不认识这个客户端（client_id）。')
    entry.client = client.id
    const requested = pageSingle('redirect_uri')
    if (requested === undefined) throw new PageError('invalid_request', '请求里没有 redirect_uri。这个授权服务器要求每次都带上，并且和登记的逐字相同。')
    const redirectUri = client.redirectUris.find((uri) => uri === requested)
    if (redirectUri === undefined) throw new PageError('invalid_redirect_uri', '回调地址没有登记过（要和登记的逐字相同）。')

    const rawState = params.getAll('state')
    const state = rawState.length === 1 && rawState[0] !== '' && rawState[0].length <= MAX_STATE ? rawState[0] : undefined
    const fail = (error, description) => {
      entry.status = 302
      entry.error = error
      res.writeHead(302, {
        location: callbackUrl(redirectUri, { error, error_description: description, state, iss: this.issuer }),
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      })
      res.end()
    }
    let fields
    try {
      if (rawState.length > 1) throw new OAuthError('invalid_request', 'parameter state must not be repeated')
      if (rawState.length === 1 && rawState[0].length > MAX_STATE) throw new OAuthError('invalid_request', 'state is too long')
      const responseType = single(params, 'response_type', true)
      if (responseType !== 'code') throw new OAuthError('unsupported_response_type', 'only response_type=code is supported')
      const codeChallenge = single(params, 'code_challenge')
      if (codeChallenge === undefined) throw new OAuthError('invalid_request', 'code_challenge is required')
      if (single(params, 'code_challenge_method') !== 'S256') throw new OAuthError('invalid_request', 'code_challenge_method must be S256')
      if (!isS256Challenge(codeChallenge)) throw new OAuthError('invalid_request', 'code_challenge is malformed')
      const resources = params.getAll('resource')
      if (resources.length === 0 || resources[0] === '') throw new OAuthError('invalid_target', 'resource is required')
      if (resources.length > 1) throw new OAuthError('invalid_target', 'only one resource is supported')
      const resource = resources[0]
      const problem = resourceProblem(resource)
      if (problem !== undefined) throw new OAuthError('invalid_target', problem)
      if (this.config.resources.length > 0 && !this.config.resources.some((item) => item === resource)) {
        throw new OAuthError('invalid_target', 'resource is not known to this authorization server')
      }
      const scope = single(params, 'scope') ?? ''
      const scopes = splitScope(scope)
      if (scopes.some((item) => !isScopeToken(item))) throw new OAuthError('invalid_scope', 'scope is malformed')
      if (this.config.scopes.length > 0 && scopes.some((item) => !this.config.scopes.some((known) => known === item))) {
        throw new OAuthError('invalid_scope', 'scope is not supported')
      }
      fields = { codeChallenge, resource, scope: scopes.join(' ') }
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error
      fail(error.error, error.description)
      return
    }

    const txn = randomBytes(24).toString('base64url')
    this.transactions.set(txn, { clientId: client.id, redirectUri, state, ...fields, expiresAt: this.now() + TRANSACTION_TTL_MS })
    Object.assign(entry, { status: 200, resource: fields.resource, scope: fields.scope, stateFingerprint: state === undefined ? undefined : fingerprint(state) })
    res.writeHead(200, PAGE_HEADERS)
    res.end(consentPage({ txn, client, redirectUri, resource: fields.resource, scope: fields.scope, users: this.config.users }))
  }

  /** 授权页提交（POST）：允许就发授权码回跳，拒绝就带 access_denied 回跳。授权页的这一次只能提交一次。 */
  async decide(req, res, entry) {
    let form
    try {
      form = await readForm(req)
    } catch (error) {
      if (error instanceof OAuthError) throw new PageError('invalid_request', '提交的内容不对。')
      throw error
    }
    const txnId = form.getAll('txn').length === 1 ? form.get('txn') : undefined
    const txn = txnId === undefined ? undefined : this.transactions.get(txnId)
    if (txn === undefined || this.now() >= txn.expiresAt) throw new PageError('invalid_request', '这一次授权请求不存在、已经提交过或者过期了。')
    this.transactions.delete(txnId)
    entry.client = txn.clientId
    const decision = form.getAll('decision').length === 1 ? form.get('decision') : undefined
    const redirect = (params) => {
      entry.status = 303
      res.writeHead(303, {
        location: callbackUrl(txn.redirectUri, { ...params, state: txn.state, iss: this.issuer }),
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      })
      res.end()
    }
    if (decision === 'deny') {
      entry.result = 'denied'
      redirect({ error: 'access_denied', error_description: 'the resource owner denied the request' })
      return
    }
    if (decision !== 'allow') throw new PageError('invalid_request', '没有选允许还是拒绝。')
    const userId = form.getAll('user').length === 1 ? form.get('user') : undefined
    const user = this.config.users.find((item) => item.id === userId)
    if (user === undefined) throw new PageError('invalid_request', '没有选假用户，或者选的不认识。')
    const code = this.store.issueCode({
      clientId: txn.clientId, redirectUri: txn.redirectUri, codeChallenge: txn.codeChallenge,
      resource: txn.resource, scope: txn.scope, subject: user.id,
    })
    Object.assign(entry, { result: 'allowed', subject: user.id, resource: txn.resource, codeFingerprint: fingerprint(code) })
    redirect({ code })
  }

  /**
   * 认出调用方：HTTP Basic（client_secret_basic）或者表单里的 client_id 和 client_secret（client_secret_post），只能用一种。
   * @param registry 在哪张表里认：令牌和吊销认客户端，内省认受保护资源
   */
  authenticate(req, form, registry, entry) {
    const header = req.headers.authorization
    let basic
    if (typeof header === 'string' && header !== '') {
      const space = header.indexOf(' ')
      if (space <= 0 || header.slice(0, space).toLowerCase() !== 'basic') throw new OAuthError('invalid_client', 'unsupported client authentication', 401)
      const decoded = Buffer.from(header.slice(space + 1).trim(), 'base64').toString('utf8')
      const colon = decoded.indexOf(':')
      if (colon < 0) throw new OAuthError('invalid_client', 'malformed basic credentials', 401)
      try {
        basic = { id: formDecode(decoded.slice(0, colon)), secret: formDecode(decoded.slice(colon + 1)) }
      } catch {
        throw new OAuthError('invalid_client', 'malformed basic credentials', 401)
      }
    }
    const postId = single(form, 'client_id')
    const postSecret = single(form, 'client_secret')
    if (basic !== undefined && postSecret !== undefined) throw new OAuthError('invalid_request', 'use only one client authentication method')
    if (basic !== undefined && postId !== undefined && postId !== basic.id) throw new OAuthError('invalid_request', 'client_id does not match the basic credentials')
    const presented = basic ?? (postId !== undefined && postSecret !== undefined ? { id: postId, secret: postSecret } : undefined)
    if (presented === undefined) throw new OAuthError('invalid_client', 'client authentication is required', 401)
    const known = registry.get(presented.id)
    if (known === undefined || !safeEqual(presented.secret, known.secret)) throw new OAuthError('invalid_client', 'client authentication failed', 401)
    entry.client = known.id
    return known
  }

  async token(req, res, entry) {
    const form = await readForm(req)
    const injected = this.faults.take('token')
    if (injected !== undefined) {
      entry.status = injected
      entry.fault = 'token'
      sendJson(res, injected, { error: 'temporarily_unavailable', error_description: 'the mock authorization server is unavailable (injected fault)' }, { 'retry-after': '1' })
      return
    }
    const client = this.authenticate(req, form, this.config.clients, entry)
    const grantType = single(form, 'grant_type', true)
    entry.grantType = grantType
    if (grantType !== 'authorization_code' && grantType !== 'refresh_token') {
      throw new OAuthError('unsupported_grant_type', 'only authorization_code and refresh_token are supported')
    }
    const resources = form.getAll('resource')
    if (resources.length > 1) throw new OAuthError('invalid_target', 'only one resource is supported')
    const resource = resources[0] === '' ? undefined : resources[0]
    if (resource === undefined) throw new OAuthError('invalid_target', 'resource is required')
    entry.resource = resource
    let issued
    if (grantType === 'authorization_code') {
      const code = single(form, 'code', true)
      entry.codeFingerprint = fingerprint(code)
      const codeVerifier = single(form, 'code_verifier', true)
      entry.verifierFingerprint = fingerprint(codeVerifier)
      issued = this.store.redeemCode({ code, clientId: client.id, codeVerifier, redirectUri: single(form, 'redirect_uri'), resource })
    } else {
      const refreshToken = single(form, 'refresh_token', true)
      entry.refreshFingerprint = fingerprint(refreshToken)
      const fault = this.faults.takeRefresh()
      if (fault === 'unavailable') {
        entry.status = 503
        entry.fault = 'refresh'
        sendJson(res, 503, { error: 'temporarily_unavailable', error_description: 'refresh is unavailable (injected fault)' }, { 'retry-after': '1' })
        return
      }
      if (fault === 'invalid_grant') {
        // 像上游撤销了授权：这一串授权作废，要重新连接。
        entry.fault = 'refresh'
        const grantId = this.store.grantOfRefreshToken(refreshToken)
        if (grantId !== undefined) this.store.revokeGrant(grantId)
        throw new OAuthError('invalid_grant', 'the authorization grant has been revoked (injected fault)')
      }
      issued = this.store.refresh({ refreshToken, clientId: client.id, resource, scope: single(form, 'scope') })
    }
    Object.assign(entry, {
      status: 200,
      subject: issued.subject,
      accessFingerprint: fingerprint(issued.response.access_token),
      newRefreshFingerprint: fingerprint(issued.response.refresh_token),
    })
    sendJson(res, 200, issued.response)
  }

  async revoke(req, res, entry) {
    const form = await readForm(req)
    const injected = this.faults.take('revoke')
    if (injected !== undefined) {
      entry.status = injected
      entry.fault = 'revoke'
      sendJson(res, injected, { error: 'temporarily_unavailable', error_description: 'revocation is unavailable (injected fault)' }, { 'retry-after': '1' })
      return
    }
    const client = this.authenticate(req, form, this.config.clients, entry)
    const token = single(form, 'token', true)
    entry.tokenFingerprint = fingerprint(token)
    entry.result = this.store.revoke({ token, clientId: client.id })
    entry.status = 200
    res.writeHead(200, { 'cache-control': 'no-store', 'content-length': 0 })
    res.end()
  }

  async introspect(req, res, entry) {
    const form = await readForm(req)
    const injected = this.faults.take('introspect')
    if (injected !== undefined) {
      entry.status = injected
      entry.fault = 'introspect'
      sendJson(res, injected, { error: 'temporarily_unavailable', error_description: 'introspection is unavailable (injected fault)' }, { 'retry-after': '1' })
      return
    }
    const resourceServer = this.authenticate(req, form, this.config.resourceServers, entry)
    const token = single(form, 'token', true)
    const result = this.store.introspect(token, resourceServer)
    Object.assign(entry, { status: 200, tokenFingerprint: fingerprint(token), active: result.active, ...(result.active ? { subject: result.sub } : {}) })
    sendJson(res, 200, result)
  }

  async readAdminJson(req) {
    if (mediaType(req.headers['content-type']) !== 'application/json') return { problem: 'content-type 要是 application/json' }
    try {
      return { value: JSON.parse(await readBody(req)) }
    } catch (error) {
      if (error instanceof TooLarge) throw error
      return { problem: '请求体不是合法的 JSON' }
    }
  }

  async setFault(req, res, entry) {
    const { value, problem } = await this.readAdminJson(req)
    const reason = problem ?? this.faults.set(value)
    if (reason !== undefined) {
      entry.status = 400
      sendJson(res, 400, { error: 'invalid_request', message: reason })
      return
    }
    entry.status = 200
    entry.fault = value.endpoint ?? `refresh:${value.refresh}`
    sendJson(res, 200, { ok: true, faults: this.faults.snapshot() })
  }

  async expire(req, res, entry) {
    const { value, problem } = await this.readAdminJson(req)
    const target = value?.fingerprint
    if (problem !== undefined || typeof target !== 'string') {
      entry.status = 400
      sendJson(res, 400, { error: 'invalid_request', message: problem ?? '要写 fingerprint（令牌的指纹）' })
      return
    }
    const type = this.store.expire(target)
    entry.tokenFingerprint = target
    entry.status = type === undefined ? 404 : 200
    sendJson(res, entry.status, type === undefined ? { error: 'not_found', message: '没有这个指纹的令牌' } : { ok: true, type })
  }
}

/** 起一个假授权服务器（测试和命令行入口都用它）。返回起来以后的实例，issuer 是实际地址。 */
export async function startAuthorizationServer(config, options) {
  const server = new MockAuthorizationServer(config, options)
  await server.listen()
  return server
}
