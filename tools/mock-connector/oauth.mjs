// 假连接器的 OAuth 方式：当受保护资源（MCP 授权规范 2026-07-28 里的 MCP 服务器一方）。只用 Node 自带模块。
//
//   - 受保护资源元数据（RFC 9728）：按资源标识插入 /.well-known/oauth-protected-resource 得到地址，
//     resource 和资源标识逐字相同，authorization_servers 只有配置的那一个发行方。
//   - 没带令牌、令牌不对：401，WWW-Authenticate 里带 resource_metadata（RFC 9728 第 5.1 节）；
//     没带令牌时不带错误码，令牌不对时带 error="invalid_token"（RFC 6750 第 3.1 节）。
//   - 令牌经授权服务器的内省（RFC 7662）核：有效、没过期、发行方是配置的那一个、受众里有自己的资源标识。
//     内省端点从授权服务器的元数据（RFC 8414）里取，元数据里的 issuer 要和配置的逐字相同。
//     每个请求都内省一次，不缓存：吊销了马上就不认。授权服务器连不上时回 503，不当成令牌不对。
// 地址、受众、发行方一律按整段字符串比是否相等。

/** 由资源标识得到受保护资源元数据的地址（RFC 9728 第 3.1 节：插在主机和路径之间，去掉主机后面结尾的斜杠）。 */
export function protectedResourceMetadataUrl(resource) {
  const url = new URL(resource)
  const path = url.pathname === '/' ? '' : url.pathname
  return `${url.origin}/.well-known/oauth-protected-resource${path}${url.search}`
}

/** 由发行方得到授权服务器元数据的地址（RFC 8414 第 3.1 节：带路径的发行方，把 well-known 插在主机和路径之间）。 */
export function authorizationServerMetadataUrl(issuer) {
  const url = new URL(issuer)
  const path = url.pathname === '/' ? '' : url.pathname
  return `${url.origin}/.well-known/oauth-authorization-server${path}`
}

/** application/x-www-form-urlencoded 的编码（Basic 认证里的标识和密钥要先这样编码，RFC 6749 第 2.3.1 节）。 */
function formEncode(value) {
  return new URLSearchParams([['v', value]]).toString().slice(2)
}

/** 取出 Bearer 令牌：missing（没带）、malformed（不是 Bearer，或者令牌的写法不对），否则返回令牌。 */
export function bearerToken(header) {
  if (header === undefined || header === '') return { result: 'missing' }
  const value = String(header).trim()
  const space = value.indexOf(' ')
  if (space <= 0 || value.slice(0, space).toLowerCase() !== 'bearer') return { result: 'malformed' }
  const token = value.slice(space + 1).trim()
  // RFC 6750 第 2.1 节的 b64token。
  if (!/^[A-Za-z0-9\-._~+/]+=*$/.test(token)) return { result: 'malformed' }
  return { result: 'token', token }
}

const DESCRIPTIONS = {
  invalid: 'The access token is invalid',
  expired: 'The access token expired',
  audience: 'The access token was not issued for this resource',
  issuer: 'The access token was issued by an unexpected authorization server',
}

export class OAuthResource {
  /**
   * @param {object} options
   * @param {string} options.issuer 授权服务器的发行方
   * @param {string} options.clientId 假连接器自己在授权服务器上登记的标识（内省用）
   * @param {string} options.clientSecret 对应的密钥
   * @param {string} options.resource 自己的资源标识（规范的写法，比如 http://127.0.0.1:3193/mcp）
   * @param {typeof fetch} [options.fetchImpl]
   * @param {() => number} [options.now]
   * @param {number} [options.timeoutMs] 问授权服务器的超时
   */
  constructor({ issuer, clientId, clientSecret, resource, fetchImpl = fetch, now = Date.now, timeoutMs = 5000 }) {
    this.issuer = issuer
    this.clientId = clientId
    this.clientSecret = clientSecret
    this.resource = resource
    this.fetch = fetchImpl
    this.now = now
    this.timeoutMs = timeoutMs
    this.metadataUrl = protectedResourceMetadataUrl(resource)
    /** 元数据在本服务上的路径（路由用）。 */
    this.metadataPath = new URL(this.metadataUrl).pathname
    this.introspection = undefined
  }

  /** 受保护资源元数据（RFC 9728 第 2 节）。不写 scopes_supported：这个假服务不按 scope 分权限。 */
  metadata() {
    return {
      resource: this.resource,
      authorization_servers: [this.issuer],
      bearer_methods_supported: ['header'],
      resource_name: '匠心假连接器（本机测试）',
    }
  }

  /**
   * 401 的 WWW-Authenticate。
   * @param {string} [kind] 不给：没带令牌（不带错误码）；invalid、expired、audience、issuer：令牌不对
   */
  challenge(kind) {
    const parts = [`resource_metadata="${this.metadataUrl}"`]
    if (kind !== undefined) parts.push('error="invalid_token"', `error_description="${DESCRIPTIONS[kind] ?? DESCRIPTIONS.invalid}"`)
    return `Bearer ${parts.join(', ')}`
  }

  /** 从授权服务器的元数据里取内省端点；取到一次就记住，失败了下次再取。 */
  async introspectionEndpoint() {
    if (this.introspection !== undefined) return this.introspection
    const response = await this.fetch(authorizationServerMetadataUrl(this.issuer), {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (response.status !== 200) throw new Error(`授权服务器的元数据回了 ${response.status}`)
    const metadata = await response.json()
    if (metadata?.issuer !== this.issuer) throw new Error('授权服务器元数据里的 issuer 和配置的不一样')
    const endpoint = metadata.introspection_endpoint
    let parsed
    try {
      parsed = new URL(endpoint)
    } catch {
      throw new Error('授权服务器的元数据里没有合法的 introspection_endpoint')
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('introspection_endpoint 要是 http 或 https')
    this.introspection = endpoint
    return endpoint
  }

  /**
   * 核 Authorization 头。
   * @returns {Promise<{ result: 'ok', user: string, clientId: string | undefined, token: string }
   *   | { result: 'missing' | 'malformed' | 'invalid' | 'expired' | 'audience' | 'issuer' | 'unavailable' }>}
   *   ok 时带上令牌原文，只给调用方算指纹，不进日志
   */
  async check(header) {
    const bearer = bearerToken(header)
    if (bearer.result !== 'token') return { result: bearer.result }
    let response
    try {
      const endpoint = await this.introspectionEndpoint()
      response = await this.fetch(endpoint, {
        method: 'POST',
        headers: {
          authorization: `Basic ${Buffer.from(`${formEncode(this.clientId)}:${formEncode(this.clientSecret)}`).toString('base64')}`,
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({ token: bearer.token, token_type_hint: 'access_token' }).toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error) {
      console.error(`[mock-connector] 问授权服务器失败：${error.message}`)
      return { result: 'unavailable' }
    }
    if (response.status !== 200) {
      console.error(`[mock-connector] 内省回了 ${response.status}`)
      return { result: 'unavailable' }
    }
    let info
    try {
      info = await response.json()
    } catch {
      return { result: 'unavailable' }
    }
    if (info?.active !== true) return { result: 'invalid' }
    if (typeof info.token_type === 'string' && info.token_type.toLowerCase() !== 'bearer') return { result: 'invalid' }
    if (info.iss !== this.issuer) return { result: 'issuer' }
    const audience = Array.isArray(info.aud) ? info.aud : [info.aud]
    if (!audience.some((value) => value === this.resource)) return { result: 'audience' }
    if (typeof info.exp === 'number' && info.exp * 1000 <= this.now()) return { result: 'expired' }
    if (typeof info.sub !== 'string' || info.sub === '') return { result: 'invalid' }
    return { result: 'ok', user: info.sub, clientId: typeof info.client_id === 'string' ? info.client_id : undefined, token: bearer.token }
  }
}
