// 假授权服务器的状态：授权码、授权（一次同意以及由它换来的全部令牌）、访问令牌、刷新令牌。只用 Node 自带模块。
//
// 只存摘要：授权码和令牌按 sha256 摘要存，原文只在发出去的那一刻出现一次。时钟由调用方给（测试里换成假时钟）。
// 规则照 OAuth 2.1 草案第 13 版（MCP 授权规范 2026-07-28 引用的那一版）和 RFC 8707、RFC 7009、RFC 7662：
//   - 授权码绑着客户端、回调地址、PKCE 挑战、resource；只能换一次，有时限。客户端第一次拿它来换（不论成没成）就作废；
//     作废以后再拿来换算重放，这个授权码换来的令牌全部吊销。
//   - 刷新令牌每用一次就换一个新的（轮换），旧的作废；作废的再拿来用算重放，整串授权连同新的刷新令牌一起吊销。
//   - 访问令牌的受众是授权时的 resource；换令牌、刷新时带的 resource 必须和授权时的一模一样。
//   - 吊销刷新令牌连带整串授权；吊销访问令牌只吊销它自己。
//   - 内省只回访问令牌；刷新令牌、授权码、过期的、吊销的、不认识的，一律只回 active: false。

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'

/** 令牌、授权码等的指纹：sha256 的前 12 个十六进制字符。日志和比对用，不泄露原文。和假连接器的写法一样。 */
export function fingerprint(value) {
  return `sha256:${createHash('sha256').update(String(value)).digest('hex').slice(0, 12)}`
}

function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex')
}

/** 定长比较两个字符串（先各取摘要），不因长度或前缀泄露时间差。 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}

/** PKCE 的校验串：43 到 128 个 [A-Z a-z 0-9 - . _ ~]（RFC 7636 第 4.1 节）。 */
export function isCodeVerifier(value) {
  return typeof value === 'string' && /^[A-Za-z0-9\-._~]{43,128}$/.test(value)
}

/** S256 的挑战：校验串的 sha256 做 base64url，正好 43 个字符。 */
export function isS256Challenge(value) {
  return typeof value === 'string' && /^[A-Za-z0-9\-_]{43}$/.test(value)
}

/** 由校验串算出 S256 的挑战。 */
export function s256(verifier) {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url')
}

/** OAuth 的错误：error 是规范里的错误码，description 只写英文（error_description 只能是 ASCII）。 */
export class OAuthError extends Error {
  constructor(error, description, status = 400) {
    super(description)
    this.error = error
    this.description = description
    this.status = status
  }
}

export class GrantStore {
  /**
   * @param {object} options
   * @param {() => number} options.now 现在的毫秒数
   * @param {{ access: number, refresh: number, code: number }} options.ttl 各自的秒数
   * @param {() => string} [options.randomToken] 生成令牌原文（缺省 32 字节随机数的 base64url）
   */
  constructor({ now, ttl, randomToken = () => randomBytes(32).toString('base64url') }) {
    this.now = now
    this.ttl = ttl
    this.randomToken = randomToken
    /** 发行方，起来以后才知道端口，由 HTTP 那一层填。 */
    this.issuer = ''
    this.codes = new Map()
    this.tokens = new Map()
    this.grants = new Map()
  }

  /** 用户同意以后发授权码。返回授权码原文。 */
  issueCode({ clientId, redirectUri, codeChallenge, resource, scope, subject }) {
    const code = this.randomToken()
    this.codes.set(digest(code), {
      clientId, redirectUri, codeChallenge, resource, scope, subject,
      expiresAt: this.now() + this.ttl.code * 1000,
      consumed: false,
      grantId: undefined,
    })
    return code
  }

  /**
   * 授权码换令牌。客户端已经认过（clientId 是认出来的那个）。
   * redirectUri 是令牌请求里带的回调地址：OAuth 2.1 的客户端不带；带了（OAuth 2.0 的写法）就要和授权请求里的逐字相同。
   * @returns 令牌响应和授权的主体（是哪个假用户）
   */
  redeemCode({ code, clientId, codeVerifier, redirectUri, resource }) {
    const record = typeof code === 'string' ? this.codes.get(digest(code)) : undefined
    if (record === undefined) throw new OAuthError('invalid_grant', 'authorization code is invalid')
    if (record.clientId !== clientId) throw new OAuthError('invalid_grant', 'authorization code was issued to another client')
    if (record.consumed) {
      // 重放：这个授权码换来的令牌全部吊销（OAuth 2.1 第 4.1.3 节）。
      if (record.grantId !== undefined) this.revokeGrant(record.grantId)
      throw new OAuthError('invalid_grant', 'authorization code has already been used')
    }
    record.consumed = true
    if (this.now() >= record.expiresAt) throw new OAuthError('invalid_grant', 'authorization code has expired')
    if (redirectUri !== undefined && redirectUri !== record.redirectUri) throw new OAuthError('invalid_grant', 'redirect_uri does not match the authorization request')
    if (!isCodeVerifier(codeVerifier) || !safeEqual(s256(codeVerifier), record.codeChallenge)) {
      throw new OAuthError('invalid_grant', 'code_verifier does not match the code_challenge')
    }
    if (resource !== record.resource) throw new OAuthError('invalid_target', 'resource does not match the authorization request')
    const grant = { id: randomUUID(), clientId, subject: record.subject, resource: record.resource, scope: record.scope, revoked: false }
    this.grants.set(grant.id, grant)
    record.grantId = grant.id
    return { response: this.issueTokens(grant, grant.scope), subject: grant.subject }
  }

  /** 刷新令牌换新的访问令牌，同时轮换刷新令牌。返回值同 redeemCode。 */
  refresh({ refreshToken, clientId, resource, scope }) {
    const record = typeof refreshToken === 'string' ? this.tokens.get(digest(refreshToken)) : undefined
    if (record === undefined || record.type !== 'refresh') throw new OAuthError('invalid_grant', 'refresh token is invalid')
    if (record.clientId !== clientId) throw new OAuthError('invalid_grant', 'refresh token was issued to another client')
    const grant = this.grants.get(record.grantId)
    if (record.rotated) {
      // 重放：作废的刷新令牌又来了。分不清是谁拿着它，整串授权吊销（OAuth 2.1 第 4.3.1 节）。
      this.revokeGrant(record.grantId)
      throw new OAuthError('invalid_grant', 'refresh token has already been used')
    }
    if (record.revoked || grant === undefined || grant.revoked) throw new OAuthError('invalid_grant', 'refresh token has been revoked')
    if (this.now() >= record.expiresAt) throw new OAuthError('invalid_grant', 'refresh token has expired')
    if (resource !== grant.resource) throw new OAuthError('invalid_target', 'resource does not match the authorization grant')
    let granted = grant.scope
    if (scope !== undefined) {
      const allowed = new Set(splitScope(grant.scope))
      const requested = splitScope(scope)
      if (requested.some((item) => !allowed.has(item))) throw new OAuthError('invalid_scope', 'requested scope exceeds the original grant')
      granted = requested.join(' ')
    }
    record.rotated = true
    return { response: this.issueTokens(grant, granted), subject: grant.subject }
  }

  /**
   * 吊销（RFC 7009）。不认识的令牌算成功（照规范回 200）；别的客户端的令牌拒绝。
   * @returns 吊销的是什么：access、refresh，不认识时为 none
   */
  revoke({ token, clientId }) {
    const record = typeof token === 'string' ? this.tokens.get(digest(token)) : undefined
    if (record === undefined) return 'none'
    if (record.clientId !== clientId) throw new OAuthError('invalid_grant', 'token was issued to another client')
    if (record.type === 'refresh') this.revokeGrant(record.grantId)
    else record.revoked = true
    return record.type
  }

  /**
   * 内省（RFC 7662）。受保护资源登记时写了自己的 resource，就只对受众是它的令牌回 active: true（RFC 7662 第 4 节）。
   * @param {string} token
   * @param {{ resource?: string }} resourceServer 来问的受保护资源
   */
  introspect(token, resourceServer) {
    const record = typeof token === 'string' ? this.tokens.get(digest(token)) : undefined
    if (record === undefined || record.type !== 'access' || !this.active(record)) return { active: false }
    if (resourceServer.resource !== undefined && record.resource !== resourceServer.resource) return { active: false }
    return {
      active: true,
      token_type: 'Bearer',
      ...(record.scope !== '' ? { scope: record.scope } : {}),
      client_id: record.clientId,
      sub: record.subject,
      aud: record.resource,
      iss: this.issuer,
      iat: Math.floor(record.issuedAt / 1000),
      exp: Math.floor(record.expiresAt / 1000),
      jti: record.jti,
    }
  }

  /**
   * 故障注入：让某个令牌（访问或刷新）现在就过期。
   * @returns 令牌的种类，没找到时为 undefined
   */
  expire(tokenFingerprint) {
    for (const record of this.tokens.values()) {
      if (record.fingerprint === tokenFingerprint) {
        record.expiresAt = Math.min(record.expiresAt, this.now())
        return record.type
      }
    }
    return undefined
  }

  /** 吊销一整串授权：授权本身和由它换来的全部令牌。 */
  revokeGrant(grantId) {
    const grant = this.grants.get(grantId)
    if (grant !== undefined) grant.revoked = true
    for (const record of this.tokens.values()) {
      if (record.grantId === grantId) record.revoked = true
    }
  }

  /** 刷新令牌所在的那一串授权（故障注入「刷新失败、要重新连接」用）。 */
  grantOfRefreshToken(refreshToken) {
    const record = typeof refreshToken === 'string' ? this.tokens.get(digest(refreshToken)) : undefined
    return record?.type === 'refresh' ? record.grantId : undefined
  }

  /** 令牌还有效：没吊销、所在的授权没吊销、没过期。 */
  active(record) {
    const grant = this.grants.get(record.grantId)
    return !record.revoked && grant !== undefined && !grant.revoked && this.now() < record.expiresAt
  }

  issueTokens(grant, scope) {
    const issuedAt = this.now()
    const access = this.randomToken()
    const refresh = this.randomToken()
    const base = { grantId: grant.id, clientId: grant.clientId, subject: grant.subject, resource: grant.resource, scope, issuedAt, revoked: false }
    this.tokens.set(digest(access), {
      ...base, type: 'access', jti: randomUUID(), fingerprint: fingerprint(access),
      expiresAt: issuedAt + this.ttl.access * 1000,
    })
    this.tokens.set(digest(refresh), {
      ...base, type: 'refresh', rotated: false, fingerprint: fingerprint(refresh),
      expiresAt: issuedAt + this.ttl.refresh * 1000,
    })
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: Math.max(1, Math.ceil(this.ttl.access)),
      refresh_token: refresh,
      ...(scope !== '' ? { scope } : {}),
    }
  }

  /** 去掉早就过期的授权码和令牌，免得一直跑着时越积越多（过期以后再留一个时长，重放还认得出来）。 */
  sweep() {
    const now = this.now()
    for (const [key, record] of this.codes) {
      if (now >= record.expiresAt + this.ttl.code * 1000) this.codes.delete(key)
    }
    for (const [key, record] of this.tokens) {
      const keep = record.type === 'refresh' ? this.ttl.refresh : this.ttl.access
      if (now >= record.expiresAt + keep * 1000) this.tokens.delete(key)
    }
  }
}

/** scope 按空格切开，去掉空项。 */
export function splitScope(scope) {
  return typeof scope === 'string' ? scope.split(' ').filter((item) => item !== '') : []
}
