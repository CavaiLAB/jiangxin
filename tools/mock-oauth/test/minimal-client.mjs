// 测试里用的最小 OAuth 客户端：照 MCP 授权规范 2026-07-28 走一遍「发现 → 授权 → 换令牌 → 带令牌调 MCP 服务」，
// 外加刷新和吊销。它顶替以后的平台（预登记的机密客户端），只为测试假授权服务器和假连接器，不是产品代码。
//   - 发现：不带令牌请求 MCP 服务拿到 401，从 WWW-Authenticate 里取 resource_metadata；读受保护资源元数据，
//     resource 要和 MCP 服务的地址逐字相同；读授权服务器元数据，issuer 要和元数据里给的逐字相同，
//     要声明 S256（没有就不往下走）、要声明回应里带 iss。
//   - 授权：每次新的 PKCE 和 state，记下这一次的发行方；用户代理那一段（打开授权页、点允许或拒绝）用 fetch 模拟。
//   - 回跳：iss 和记下的发行方逐字相同、state 原样，才认授权码或错误。
//   - 换令牌、刷新、吊销：client_secret_basic；换令牌和刷新都带 resource。
// 经手过的敏感值（密钥、校验串、state、授权码、令牌）都记在 handled 里，测试最后拿来查两边的日志里有没有原文。
import { createHash, randomBytes } from 'node:crypto'

/** 从 WWW-Authenticate 里取某个参数的值（只认带引号的写法）。 */
export function challengeParam(header, name) {
  if (typeof header !== 'string') return undefined
  const match = new RegExp(`(?:^|[ ,])${name}="([^"]*)"`).exec(header)
  return match === null ? undefined : match[1]
}

const formEncode = (value) => new URLSearchParams([['v', value]]).toString().slice(2)

export class MinimalClient {
  constructor({ clientId, clientSecret, redirectUri }) {
    this.clientId = clientId
    this.clientSecret = clientSecret
    this.redirectUri = redirectUri
    this.handled = new Set([clientSecret])
  }

  basic() {
    return `Basic ${Buffer.from(`${formEncode(this.clientId)}:${formEncode(this.clientSecret)}`).toString('base64')}`
  }

  /** 从一个 MCP 服务的地址出发，找到它的授权服务器。出错时抛出说明。 */
  async discover(mcpUrl) {
    const probe = await this.callMcp(mcpUrl, null, { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'minimal-client', version: '0' } } })
    if (probe.status !== 401) throw new Error(`不带令牌应当是 401，实际 ${probe.status}`)
    const metadataUrl = challengeParam(probe.challenge, 'resource_metadata')
    if (metadataUrl === undefined) throw new Error('401 里没有 resource_metadata')
    const resourceMetadata = await (await fetch(metadataUrl)).json()
    if (resourceMetadata.resource !== mcpUrl) throw new Error('受保护资源元数据里的 resource 和 MCP 服务的地址不一样')
    const issuer = resourceMetadata.authorization_servers?.[0]
    if (typeof issuer !== 'string') throw new Error('受保护资源元数据里没有授权服务器')
    // 假授权服务器的发行方只有源、没有路径，元数据就在根上；发行方带路径时要照 RFC 8414 插在主机和路径之间。
    const asMetadata = await (await fetch(`${issuer}/.well-known/oauth-authorization-server`)).json()
    if (asMetadata.issuer !== issuer) throw new Error('授权服务器元数据里的 issuer 不对')
    if (!Array.isArray(asMetadata.code_challenge_methods_supported) || !asMetadata.code_challenge_methods_supported.some((method) => method === 'S256')) {
      throw new Error('授权服务器没有声明 S256，不往下走')
    }
    this.resource = mcpUrl
    this.issuer = issuer
    this.metadata = asMetadata
    return { metadataUrl, resourceMetadata, asMetadata }
  }

  /** 准备一次授权：新的 PKCE 和 state，记下发行方。可以换掉 resource 和回调地址（测拒绝的情形）。 */
  startAuthorization({ resource = this.resource, redirectUri = this.redirectUri, scope } = {}) {
    const verifier = randomBytes(32).toString('base64url')
    const state = randomBytes(16).toString('base64url')
    this.handled.add(verifier)
    this.handled.add(state)
    const url = new URL(this.metadata.authorization_endpoint)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('client_id', this.clientId)
    url.searchParams.set('redirect_uri', redirectUri)
    url.searchParams.set('code_challenge', createHash('sha256').update(verifier, 'ascii').digest('base64url'))
    url.searchParams.set('code_challenge_method', 'S256')
    url.searchParams.set('resource', resource)
    url.searchParams.set('state', state)
    if (scope !== undefined) url.searchParams.set('scope', scope)
    return { url: url.href, verifier, state, issuer: this.issuer, resource, redirectUri }
  }

  /**
   * 模拟用户代理：打开授权页，选假用户，点允许或拒绝，返回回跳地址。授权页本身出错（不回跳）时返回 { page }。
   */
  async userAgent(pending, { user = 'alice', decision = 'allow' } = {}) {
    const page = await fetch(pending.url, { redirect: 'manual' })
    if (page.status !== 200) return { page: { status: page.status, location: page.headers.get('location'), html: await page.text() } }
    const html = await page.text()
    const txn = /name="txn" value="([^"]+)"/.exec(html)?.[1]
    const form = new URLSearchParams({ txn, decision, user })
    const submitted = await fetch(new URL('/authorize', pending.url).href, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString(), redirect: 'manual',
    })
    await submitted.arrayBuffer()
    return { location: submitted.headers.get('location') }
  }

  /** 核回跳：落在自己的回调地址上，iss 和记下的发行方逐字相同，state 原样。返回授权码或错误码。 */
  readCallback(pending, location) {
    const callback = new URL(location)
    if (`${callback.origin}${callback.pathname}` !== pending.redirectUri) throw new Error('回跳的不是自己的回调地址')
    if (callback.searchParams.get('iss') !== pending.issuer) throw new Error('回跳里的 iss 不对，不认')
    if (callback.searchParams.get('state') !== pending.state) throw new Error('回跳里的 state 不对，不认')
    const error = callback.searchParams.get('error')
    if (error !== null) return { error }
    const code = callback.searchParams.get('code')
    this.handled.add(code)
    return { code }
  }

  async tokenRequest(fields) {
    const response = await fetch(this.metadata.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: this.basic() },
      body: new URLSearchParams(fields).toString(),
    })
    const body = await response.json()
    for (const key of ['access_token', 'refresh_token']) if (typeof body[key] === 'string') this.handled.add(body[key])
    return { status: response.status, body }
  }

  exchange(code, pending, { verifier = pending.verifier, resource = pending.resource } = {}) {
    return this.tokenRequest({ grant_type: 'authorization_code', code, code_verifier: verifier, resource })
  }

  refresh(refreshToken, { resource = this.resource } = {}) {
    return this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken, resource })
  }

  async revoke(token, hint) {
    const response = await fetch(this.metadata.revocation_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: this.basic() },
      body: new URLSearchParams({ token, ...(hint === undefined ? {} : { token_type_hint: hint }) }).toString(),
    })
    await response.arrayBuffer()
    return response.status
  }

  /** 一整趟：准备、模拟用户代理、核回跳、换令牌。返回令牌。 */
  async connect(user = 'alice') {
    const pending = this.startAuthorization()
    const { location } = await this.userAgent(pending, { user })
    const { code, error } = this.readCallback(pending, location)
    if (error !== undefined) throw new Error(`授权没成：${error}`)
    const exchanged = await this.exchange(code, pending)
    if (exchanged.status !== 200) throw new Error(`换令牌没成：${exchanged.body.error}`)
    return exchanged.body
  }

  async callMcp(mcpUrl, token, body) {
    const response = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token === null ? {} : { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, challenge: response.headers.get('www-authenticate'), body: text === '' ? undefined : JSON.parse(text) }
  }

  /** 调 whoami，返回状态码、主体和指纹。 */
  async whoami(token) {
    const reply = await this.callMcp(this.resource, token, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'whoami', arguments: {} } })
    return { status: reply.status, challenge: reply.challenge, ...(reply.status === 200 ? reply.body.result.structuredContent : {}) }
  }
}
