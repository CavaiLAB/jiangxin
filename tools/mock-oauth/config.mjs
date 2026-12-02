// 假授权服务器的配置：从环境变量和可选的 JSON 配置文件读，逐项校验。只用 Node 自带模块。
//
// 预登记的客户端（OAuth 客户端，比如平台）和受保护资源（来内省令牌的 MCP 服务，比如假连接器）各一张表，
// 标识在两张表里不能重名。假用户、令牌时长、允许的 resource、scopes_supported 也在这里。
// 地址一律按原样的字符串保存，后面比对回调地址、受众、发行方都按整段比是否相等，不做规范化。

import { isIP } from 'node:net'

export const DEFAULTS = Object.freeze({
  host: '127.0.0.1',
  port: 3194,
  accessTokenTtl: 3600,
  refreshTokenTtl: 86400,
  codeTtl: 120,
})

const MAX_TTL = 365 * 86400
const DEFAULT_USERS = [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }]
const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

export class ConfigError extends Error {}

/** 回环地址：localhost、127.0.0.0/8、::1。只认这几种，别的一律不是。 */
export function isLoopbackHost(host) {
  if (typeof host !== 'string' || host === '') return false
  if (LOOPBACK_NAMES.has(host.toLowerCase())) return true
  return isIP(host) === 4 && host.split('.')[0] === '127'
}

/** 解析成 URL；不是合法的绝对地址时返回 undefined。 */
function parseUrl(value) {
  if (typeof value !== 'string' || value === '') return undefined
  try {
    return new URL(value)
  } catch {
    return undefined
  }
}

/** 地址带了片段（包括只有一个 # 的空片段）。 */
function hasFragment(url, raw) {
  return url.hash !== '' || raw[raw.length - 1] === '#'
}

/**
 * 回调地址：绝对地址，https，或者主机是回环地址的 http；不带片段、不带用户信息。
 * 原样返回，比对时按整段字符串比。
 */
export function checkRedirectUri(value, where = '回调地址') {
  const url = parseUrl(value)
  if (url === undefined) throw new ConfigError(`${where}不是合法的绝对地址：${String(value)}`)
  const loopbackHttp = url.protocol === 'http:' && isLoopbackHost(url.hostname)
  if (url.protocol !== 'https:' && !loopbackHttp) throw new ConfigError(`${where}要用 https，或者是回环地址上的 http：${value}`)
  if (hasFragment(url, value)) throw new ConfigError(`${where}不能带片段（#…）：${value}`)
  if (url.username !== '' || url.password !== '') throw new ConfigError(`${where}不能带用户信息：${value}`)
  return value
}

/**
 * resource 的值（RFC 8707 第 2 节）：绝对地址，http 或 https，不带片段。
 * @returns 合格时为 undefined，不合格时为原因（英文，给 error_description 用）
 */
export function resourceProblem(value) {
  const url = parseUrl(value)
  if (url === undefined) return 'resource must be an absolute URI'
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'resource must use http or https'
  if (hasFragment(url, value)) return 'resource must not include a fragment'
  if (url.username !== '' || url.password !== '') return 'resource must not include user information'
  return undefined
}

/** scope 里的一项：RFC 6749 第 3.3 节的 scope-token（%x21 / %x23-5B / %x5D-7E）。 */
export function isScopeToken(value) {
  if (typeof value !== 'string' || value === '' || value.length > 128) return false
  for (const char of value) {
    const code = char.codePointAt(0)
    if (code < 0x21 || code > 0x7e || code === 0x22 || code === 0x5c) return false
  }
  return true
}

/** 标识（客户端、受保护资源、假用户）：1 到 128 个可见 ASCII 字符，不带空白、引号、反斜杠、冒号。 */
function isIdentifier(value) {
  return isScopeToken(value) && !value.includes(':')
}

/** 按逗号和空白切开，去掉空项。 */
export function splitList(value) {
  if (value === undefined || value === '') return []
  return String(value).split(/[\s,]+/).filter((item) => item !== '')
}

function ttl(value, name) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0 || number > MAX_TTL) throw new ConfigError(`${name} 要是大于 0、不超过一年的秒数：${String(value)}`)
  return number
}

function port(value) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0 || number > 65535) throw new ConfigError(`端口要是 0 到 65535 的整数：${String(value)}`)
  return number
}

function issuer(value) {
  const url = parseUrl(value)
  if (url === undefined || (url.protocol !== 'http:' && url.protocol !== 'https:')) throw new ConfigError(`MOCK_OAUTH_ISSUER 要是 http 或 https 的绝对地址：${String(value)}`)
  if (url.search !== '' || hasFragment(url, value) || url.username !== '' || url.password !== '') throw new ConfigError(`MOCK_OAUTH_ISSUER 不能带查询、片段或用户信息：${value}`)
  if (url.pathname !== '/' || value !== url.origin) throw new ConfigError(`MOCK_OAUTH_ISSUER 只能是源（协议、主机、端口），不带路径和结尾的斜杠：${value}`)
  return value
}

function client(entry, where) {
  if (entry === null || typeof entry !== 'object') throw new ConfigError(`${where}要是对象`)
  if (!isIdentifier(entry.id)) throw new ConfigError(`${where}的 id 不合格：${String(entry.id)}`)
  if (typeof entry.secret !== 'string' || entry.secret === '') throw new ConfigError(`${where}（${entry.id}）没有 secret`)
  const redirectUris = Array.isArray(entry.redirectUris) ? entry.redirectUris : []
  if (redirectUris.length === 0) throw new ConfigError(`${where}（${entry.id}）没有登记回调地址（redirectUris）`)
  const checked = redirectUris.map((uri) => checkRedirectUri(uri, `${where}（${entry.id}）的回调地址`))
  const name = typeof entry.name === 'string' && entry.name !== '' ? entry.name : entry.id
  return { id: entry.id, secret: entry.secret, redirectUris: checked, name }
}

function resourceServer(entry, where) {
  if (entry === null || typeof entry !== 'object') throw new ConfigError(`${where}要是对象`)
  if (!isIdentifier(entry.id)) throw new ConfigError(`${where}的 id 不合格：${String(entry.id)}`)
  if (typeof entry.secret !== 'string' || entry.secret === '') throw new ConfigError(`${where}（${entry.id}）没有 secret`)
  if (entry.resource === undefined) return { id: entry.id, secret: entry.secret, resource: undefined }
  const problem = resourceProblem(entry.resource)
  if (problem !== undefined) throw new ConfigError(`${where}（${entry.id}）的 resource 不合格：${String(entry.resource)}`)
  return { id: entry.id, secret: entry.secret, resource: entry.resource }
}

function user(entry, where) {
  const value = typeof entry === 'string' ? { id: entry } : entry
  if (value === null || typeof value !== 'object' || !isIdentifier(value.id)) throw new ConfigError(`${where}的 id 不合格：${JSON.stringify(entry)}`)
  return { id: value.id, name: typeof value.name === 'string' && value.name !== '' ? value.name : value.id }
}

/**
 * 读配置。环境变量里的单个客户端、单个受保护资源，加在配置文件的表后面。
 * @param {Record<string, string | undefined>} env 环境变量
 * @param {(path: string) => string} readFile 读配置文件（测试里可以换掉）
 */
export function loadConfig(env, readFile) {
  let file = {}
  if (env.MOCK_OAUTH_CONFIG !== undefined && env.MOCK_OAUTH_CONFIG !== '') {
    try {
      file = JSON.parse(readFile(env.MOCK_OAUTH_CONFIG))
    } catch (error) {
      throw new ConfigError(`读不了配置文件 MOCK_OAUTH_CONFIG：${error.message}`)
    }
    if (file === null || typeof file !== 'object' || Array.isArray(file)) throw new ConfigError('配置文件要是一个 JSON 对象')
  }

  const clientEntries = [...(Array.isArray(file.clients) ? file.clients : [])]
  if (env.MOCK_OAUTH_CLIENT_ID !== undefined && env.MOCK_OAUTH_CLIENT_ID !== '') {
    clientEntries.push({
      id: env.MOCK_OAUTH_CLIENT_ID,
      secret: env.MOCK_OAUTH_CLIENT_SECRET,
      redirectUris: splitList(env.MOCK_OAUTH_REDIRECT_URIS),
      name: env.MOCK_OAUTH_CLIENT_NAME,
    })
  }
  const rsEntries = [...(Array.isArray(file.resourceServers) ? file.resourceServers : [])]
  if (env.MOCK_OAUTH_RS_ID !== undefined && env.MOCK_OAUTH_RS_ID !== '') {
    rsEntries.push({
      id: env.MOCK_OAUTH_RS_ID,
      secret: env.MOCK_OAUTH_RS_SECRET,
      resource: env.MOCK_OAUTH_RS_RESOURCE === '' ? undefined : env.MOCK_OAUTH_RS_RESOURCE,
    })
  }

  const clients = new Map()
  const resourceServers = new Map()
  const seen = new Set()
  clientEntries.forEach((entry, index) => {
    const checked = client(entry, `第 ${index + 1} 个客户端`)
    if (seen.has(checked.id)) throw new ConfigError(`标识重复：${checked.id}（客户端和受保护资源的标识不能重名）`)
    seen.add(checked.id)
    clients.set(checked.id, checked)
  })
  rsEntries.forEach((entry, index) => {
    const checked = resourceServer(entry, `第 ${index + 1} 个受保护资源`)
    if (seen.has(checked.id)) throw new ConfigError(`标识重复：${checked.id}（客户端和受保护资源的标识不能重名）`)
    seen.add(checked.id)
    resourceServers.set(checked.id, checked)
  })

  const userEntries = env.MOCK_OAUTH_USERS !== undefined && env.MOCK_OAUTH_USERS !== ''
    ? splitList(env.MOCK_OAUTH_USERS)
    : Array.isArray(file.users) && file.users.length > 0 ? file.users : DEFAULT_USERS
  const users = userEntries.map((entry, index) => user(entry, `第 ${index + 1} 个假用户`))
  if (new Set(users.map((entry) => entry.id)).size !== users.length) throw new ConfigError('假用户的 id 重复')

  const resources = env.MOCK_OAUTH_RESOURCES !== undefined && env.MOCK_OAUTH_RESOURCES !== ''
    ? splitList(env.MOCK_OAUTH_RESOURCES)
    : Array.isArray(file.resources) ? file.resources : []
  for (const value of resources) {
    if (resourceProblem(value) !== undefined) throw new ConfigError(`允许的 resource 不合格：${String(value)}`)
  }

  const scopes = env.MOCK_OAUTH_SCOPES !== undefined && env.MOCK_OAUTH_SCOPES !== ''
    ? splitList(env.MOCK_OAUTH_SCOPES)
    : Array.isArray(file.scopes) ? file.scopes : []
  for (const value of scopes) {
    if (!isScopeToken(value)) throw new ConfigError(`scope 不合格：${String(value)}`)
  }

  const host = env.MOCK_OAUTH_HOST || file.host || DEFAULTS.host
  if (!isLoopbackHost(host)) throw new ConfigError(`只能绑在回环地址上（localhost、127.x.x.x、::1）：${host}`)

  // 环境变量设成空串当没设。
  const pick = (name, key, fallback) => (env[name] !== undefined && env[name] !== '' ? env[name] : file[key] ?? fallback)
  return {
    host,
    port: port(pick('MOCK_OAUTH_PORT', 'port', DEFAULTS.port)),
    issuer: pick('MOCK_OAUTH_ISSUER', 'issuer', undefined) === undefined ? undefined : issuer(pick('MOCK_OAUTH_ISSUER', 'issuer', undefined)),
    accessTokenTtl: ttl(pick('MOCK_OAUTH_ACCESS_TTL', 'accessTokenTtl', DEFAULTS.accessTokenTtl), '访问令牌的时长（MOCK_OAUTH_ACCESS_TTL）'),
    refreshTokenTtl: ttl(pick('MOCK_OAUTH_REFRESH_TTL', 'refreshTokenTtl', DEFAULTS.refreshTokenTtl), '刷新令牌的时长（MOCK_OAUTH_REFRESH_TTL）'),
    codeTtl: ttl(pick('MOCK_OAUTH_CODE_TTL', 'codeTtl', DEFAULTS.codeTtl), '授权码的时长（MOCK_OAUTH_CODE_TTL）'),
    clients,
    resourceServers,
    users,
    resources,
    scopes,
  }
}
