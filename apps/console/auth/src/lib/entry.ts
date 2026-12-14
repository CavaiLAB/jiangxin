/**
 * 入口参数与跳转地址的校验。页面只往三种地址顶层跳，三种都只能由这里的函数得到（类型上加了标记）：
 *
 *   - AuthorizeUrl：登录完成后回到的授权请求。身份服务把它放在 /login?ReturnUrl=、/login/select-tenant?return_url= 或 /login/consent?return_url= 里，
 *     必须是同源的相对路径、路径正好是 /connect/authorize、带一个合法的 client_id，不带令牌样的参数；
 *   - LoginPageUrl：回到本页的登录入口，带着上面那个授权请求；
 *   - UpstreamUrl：单点登录时身份服务给的上游身份源地址，只许 http 或 https、不带账号口令和令牌样的参数。
 *
 * 别的任何值（跨源、别的路径、带令牌参数、重复的参数）都当作无效入口，页面不渲染表单，也就不存在开放重定向。
 *
 * 桌面端的系统浏览器授权用带品牌背景的紧凑卡片，display=popup 的嵌入式登录窗口用透明背景的卡片。
 * 另有两种只当普通链接用的地址，不经顶层跳转：BrowserLoginUrl（同一个授权请求在系统浏览器里打开）与
 * 协议链接（validateLinkUrl）。
 */

import { accountPasswordPath } from '../../../shared/account-password'

export const AUTHORIZE_PATH = '/connect/authorize'
export const LOGIN_PATH = '/login'
export const INVITE_PATH = '/login/invite'
export const SELECT_TENANT_PATH = '/login/select-tenant'
export const ACCOUNT_CONNECTIONS_PATH = '/login/account/connections'
export const CONSENT_PATH = '/login/consent'
export const CONNECTOR_PATH_PREFIX = '/login/connector/'

declare const brand: unique symbol
type Branded<T, B extends string> = T & { readonly [brand]: B }

/** 校验过的授权请求：同源相对路径。 */
export type AuthorizeUrl = Branded<string, 'AuthorizeUrl'>
/** 本页的登录入口，带着校验过的授权请求。 */
export type LoginPageUrl = Branded<string, 'LoginPageUrl'>
/** 校验过的上游身份源地址（绝对地址）。 */
export type UpstreamUrl = Branded<string, 'UpstreamUrl'>
/** 同一个授权请求，给「在浏览器中登录」的链接用（新窗口打开，不经顶层跳转）。 */
export type BrowserLoginUrl = Branded<string, 'BrowserLoginUrl'>
/** 校验过的协议链接：https 的绝对地址，或者同源的路径。 */
export type LinkUrl = Branded<string, 'LinkUrl'>

export type CompactLayout = false | 'popup' | 'desktop'

export interface AuthorizeEntry {
  returnUrl: AuthorizeUrl
  clientId: string
  compact: CompactLayout
}

const MAX_URL_LENGTH = 8192
/** 控制字符、空白和反斜杠：浏览器对它们的容错各不相同，一律不收。 */
const UNSAFE_CHARACTERS = /[\u0000- \u007f-\u009f\\]/
/** 令牌样的参数名：授权请求和上游地址里都不应该出现。 */
const TOKEN_PARAMETER = /^(?:access_?token|refresh_?token|id_?token|selection_?token|token|ticket)$/i
const CLIENT_ID = /^[A-Za-z0-9._:-]{1,200}$/

function hasTokenParameter(url: URL): boolean {
  return [...url.searchParams.keys()].some(key => TOKEN_PARAMETER.test(key))
}

/** 桌面壳用公共客户端的授权码流程和本机临时端口，部署方可以自定 client_id、端口和回调路径。 */
function isDesktopAuthorization(params: URLSearchParams): boolean {
  const single = (name: string) => {
    const values = params.getAll(name)
    return values.length === 1 ? values[0] : undefined
  }
  if (single('response_type') !== 'code' || single('code_challenge_method') !== 'S256') return false
  if (!/^[A-Za-z0-9_-]{43}$/.test(single('code_challenge') ?? '')) return false
  const redirect = single('redirect_uri') ?? ''
  return /^http:\/\/127\.0\.0\.1:\d{1,5}\/[A-Za-z0-9._~/-]*$/.test(redirect) && URL.canParse(redirect)
}

/**
 * 校验一个回跳地址，合法就返回规范化的相对地址（路径加查询串）和其中的 client_id。
 * @param raw 查询串里取出的原值（已经解码过一次）。
 * @param origin 页面自己的源，即身份服务的源。
 */
export function validateReturnUrl(raw: string, origin: string): AuthorizeEntry | null {
  if (raw.length === 0 || raw.length > MAX_URL_LENGTH || UNSAFE_CHARACTERS.test(raw)) return null
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  let url: URL
  try {
    url = new URL(raw, origin)
  } catch {
    return null
  }
  if (url.origin !== origin || url.pathname !== AUTHORIZE_PATH) return null
  if (url.username !== '' || url.password !== '' || url.hash !== '') return null
  if (hasTokenParameter(url)) return null
  const clientIds = url.searchParams.getAll('client_id')
  const clientId = clientIds[0]
  if (clientIds.length !== 1 || clientId === undefined || !CLIENT_ID.test(clientId)) return null
  const displays = url.searchParams.getAll('display')
  const display = displays.length === 1 ? displays[0] : undefined
  // OIDC 省略 display 时缺省就是 page；旧客户端的同一个本机 PKCE 请求也应使用桌面浏览器卡片。
  const pageDisplay = displays.length === 0 || display === 'page'
  const compact = display === 'popup' ? 'popup' : pageDisplay && isDesktopAuthorization(url.searchParams) ? 'desktop' : false
  return { returnUrl: `${url.pathname}${url.search}` as AuthorizeUrl, clientId, compact }
}

/**
 * 嵌入式窗口改用系统浏览器时保留回调地址、state 和 PKCE。桌面授权请求随之换到带品牌背景的卡片。
 */
export function browserLoginUrl(returnUrl: AuthorizeUrl, origin: string): BrowserLoginUrl {
  const url = new URL(returnUrl, origin)
  if (isDesktopAuthorization(url.searchParams)) url.searchParams.set('display', 'page')
  else url.searchParams.delete('display')
  return `${url.pathname}${url.search}` as BrowserLoginUrl
}

/**
 * 校验管理员配的协议链接，和身份服务后台收的一样：带主机的 https 绝对地址，不带账号口令，不含空白与控制字符，最长 2048。
 * 别的（相对路径、javascript:、http: 这些）都不要。
 */
export function validateLinkUrl(raw: unknown): LinkUrl | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048 || UNSAFE_CHARACTERS.test(raw)) return null
  if (!/^https:\/\//i.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null
  return url.href as LinkUrl
}

/**
 * 从页面的查询串里取授权请求。登录页的参数名是 ReturnUrl，选择页是 return_url，两种写法都认，
 * 但只能给一个：没给、给了两个（同名两次，或两种写法各一个）都是无效入口。
 */
export function parseAuthorizeEntry(search: string, origin: string): AuthorizeEntry | null {
  const params = new URLSearchParams(search)
  const values = [...params.getAll('ReturnUrl'), ...params.getAll('return_url')]
  const value = values[0]
  if (values.length !== 1 || value === undefined) return null
  return validateReturnUrl(value, origin)
}

/** 回到登录入口，登录完成后仍回到同一个授权请求。 */
export function loginPageUrl(returnUrl: AuthorizeUrl): LoginPageUrl {
  return `${LOGIN_PATH}?ReturnUrl=${encodeURIComponent(returnUrl)}` as LoginPageUrl
}

/** 校验身份服务给的上游身份源地址。 */
export function validateUpstreamUrl(raw: unknown): UpstreamUrl | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_URL_LENGTH || UNSAFE_CHARACTERS.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username !== '' || url.password !== '' || hasTokenParameter(url)) return null
  return url.href as UpstreamUrl
}

/** 第三方授权地址必须是 HTTPS。本机开发允许在本机可信 HTTP 源与明确的回环假授权服务之间跳转。 */
export function validateConnectionUrl(raw: unknown): UpstreamUrl | null {
  const accepted = validateUpstreamUrl(raw)
  if (!accepted || accepted.includes('#')) return null
  const url = new URL(accepted)
  if ([...url.searchParams.keys()].some(key => /^(?:code|client_secret|client_assertion|code_verifier|assertion|password)$/i.test(key))) return null
  if (url.protocol === 'https:') return accepted
  const loopback = /^(?:localhost\.?|127(?:\.\d{1,3}){3}|\[::1\])$/i
  return window.isSecureContext && location.protocol === 'http:' && loopback.test(location.hostname) && loopback.test(url.hostname) ? accepted : null
}

/** 页面的几个落点。别的路径都是无效入口。 */
export type Route =
  | { page: 'account-password' }
  | { page: 'account-wechat' }
  | { page: 'account-connections' }
  | { page: 'setup' }
  | { page: 'login' }
  | { page: 'invite' }
  | { page: 'select-tenant' }
  | { page: 'consent' }
  | { page: 'connector'; connectorId: string }
  | { page: 'invalid' }

const CONNECTOR_ID = /^[A-Za-z0-9._:-]{1,100}$/

export function matchRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === accountPasswordPath) return { page: 'account-password' }
  if (path === '/login/account/wechat') return { page: 'account-wechat' }
  if (path === ACCOUNT_CONNECTIONS_PATH) return { page: 'account-connections' }
  if (path === LOGIN_PATH + '/setup') return { page: 'setup' }
  if (path === LOGIN_PATH) return { page: 'login' }
  if (path === INVITE_PATH) return { page: 'invite' }
  if (path === SELECT_TENANT_PATH) return { page: 'select-tenant' }
  if (path === CONSENT_PATH) return { page: 'consent' }
  if (path.startsWith(CONNECTOR_PATH_PREFIX)) {
    const segment = path.slice(CONNECTOR_PATH_PREFIX.length)
    let connectorId: string
    try {
      connectorId = decodeURIComponent(segment)
    } catch {
      return { page: 'invalid' }
    }
    return !segment.includes('/') && CONNECTOR_ID.test(connectorId) ? { page: 'connector', connectorId } : { page: 'invalid' }
  }
  return { page: 'invalid' }
}

const FLOW_ID = /^[A-Za-z0-9_-]{1,100}$/

/** 邀请令牌只从邀请页的唯一 token 参数取得，并用作一个路径段。 */
export function parseInvitationToken(search: string): string | null {
  const [token, duplicate] = new URLSearchParams(search).getAll('token')
  return token && duplicate === undefined && /^[A-Za-z0-9_-]{1,512}$/.test(token) ? token : null
}

/** 是否在查询串里显式带了 token 参数（用于区分“未带 token 进入邀请码输入页”与“带了非法/重复 token”）。 */
export function hasInvitationTokenParameter(search: string): boolean {
  return new URLSearchParams(search).has('token')
}

/** 从查询串读取可选的预填邀请码（允许 8 位字母数字或中间带空格/连字符）。 */
export function parseInvitationCode(search: string): string | null {
  const [raw, duplicate] = new URLSearchParams(search).getAll('code')
  if (!raw || duplicate !== undefined) return null
  const cleaned = raw.replace(/[\s-]+/g, '').toUpperCase()
  return /^[A-Z0-9]{8}$/.test(cleaned) ? `${cleaned.slice(0, 4)} ${cleaned.slice(4)}` : null
}

/** 连接器落点与确认页的 flow 参数：只能有一个、只含安全字符。 */
export function parseFlowId(search: string): string | null {
  const values = new URLSearchParams(search).getAll('flow')
  const value = values[0]
  return values.length === 1 && value !== undefined && FLOW_ID.test(value) ? value : null
}
