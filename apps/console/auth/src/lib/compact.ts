import type { LoginDirectory, LoginMethodId } from './api.ts'
import { LOGIN_METHOD_IDS } from './api.ts'
import { matchRoute, parseAuthorizeEntry, type CompactLayout } from './entry.ts'

/**
 * 登录方式的排列（网页登录页与紧凑排版共用），以及紧凑排版（客户端登录窗口里的登录卡片）用的几件小事：
 * 缺省显示哪一种，上次登录成功用的是哪一种，单点登录回来以后还用不用紧凑排版。
 *
 * 本机存储只记上次登录方式的编号。桌面卡片下次打开优先显示仍然启用的上次方式。
 */

export const LAST_METHOD_STORAGE_KEY = 'jx.auth.method'
/** 会话存储里的一项：从紧凑排版发起了单点登录。落点的地址里没有授权请求，靠它接着用紧凑排版。 */
export const COMPACT_SSO_SESSION_KEY = 'jx.auth.display'

/**
 * 这个客户端形态下显示的方式，按顺序。身份服务给了 methods 就照它（它只回可用且打开的）；没给就按四个开关推：
 * 微信、手机号、邮箱照开关，企业 SSO 与账号密码总是可用。一个都没有时回落成账号密码，和身份服务的规则一样。
 */
export function orderedMethods(directory: LoginDirectory): readonly LoginMethodId[] {
  const { flags, methods } = directory
  const order = methods ?? LOGIN_METHOD_IDS.filter(id => (id === 'wechat' || id === 'sms' || id === 'email' ? flags[id] : true))
  return order.length > 0 ? order : ['password']
}

/**
 * 网页登录页照哪张单子排：目录给了 methods 才照它（空的按身份服务的规则回落成账号密码）；没给（身份服务还没有
 * 这个字段）或还没读到时是 null，照原来的推法。
 */
export function listedMethods(directory: LoginDirectory | null): readonly LoginMethodId[] | null {
  return directory?.methods ? orderedMethods(directory) : null
}

/**
 * 按单子筛渠道、排先后：说了是哪种登录方式的渠道，单子里没有就不显示，有就按单子里的先后；没说的（比如注册）照旧
 * 留着，排在后面。单子是 null 时原样返回（照登记的顺序）。
 */
export function arrangeChannels<T extends { readonly method?: LoginMethodId | undefined }>(
  channels: readonly T[],
  listed: readonly LoginMethodId[] | null,
): readonly T[] {
  if (listed === null) return channels
  const rank = (channel: T) => (channel.method === undefined ? listed.length : listed.indexOf(channel.method))
  return channels.filter(channel => channel.method === undefined || listed.includes(channel.method)).sort((a, b) => rank(a) - rank(b))
}

/** 缺省显示的方式：记住的那一种还在就用它，不然用排在第一的。 */
export function defaultMethod(order: readonly LoginMethodId[], remembered: LoginMethodId | null): LoginMethodId | null {
  if (remembered !== null && order.includes(remembered)) return remembered
  return order[0] ?? null
}

export function recallMethod(): LoginMethodId | null {
  try {
    const value = window.localStorage.getItem(LAST_METHOD_STORAGE_KEY)
    return (LOGIN_METHOD_IDS as readonly (string | null)[]).includes(value) ? (value as LoginMethodId) : null
  } catch {
    return null
  }
}

export function rememberMethod(method: LoginMethodId): void {
  try {
    window.localStorage.setItem(LAST_METHOD_STORAGE_KEY, method)
  } catch {
    // 存储被禁用时下次照目录的顺序显示。
  }
}

/** 发起单点登录前记下用不用紧凑排版：紧凑排版记一笔，网页登录页清掉，免得同一个标签页里留着旧的。 */
export function markCompactSso(compact: CompactLayout): void {
  try {
    if (compact) window.sessionStorage.setItem(COMPACT_SSO_SESSION_KEY, compact)
    else window.sessionStorage.removeItem(COMPACT_SSO_SESSION_KEY)
  } catch {
    // 存储被禁用时落点用网页的排版。
  }
}

export function readCompactSso(): CompactLayout {
  try {
    const layout = window.sessionStorage.getItem(COMPACT_SSO_SESSION_KEY)
    return layout === 'popup' || layout === 'desktop' ? layout : false
  } catch {
    return false
  }
}

/** 单点登录的落点走完（回到授权请求）或失败以后清掉那一笔：同一个标签页以后不经登录页到达的落点，不再沿用紧凑排版。 */
export function forgetCompactSso(): void {
  markCompactSso(false)
}

/**
 * 登录、切换工作空间、确认登录从授权请求确定页面布局，单点登录的落点
 * 看会话存储里记的那一笔。main.tsx 在渲染前用它把 html 先换成透明底，少闪一下白底；渲染出来以后以外壳为准。
 */
export function openedCompact(location: Pick<Location, 'pathname' | 'search' | 'origin'>): CompactLayout {
  const route = matchRoute(location.pathname)
  if (route.page === 'connector') return readCompactSso()
  if (route.page !== 'login' && route.page !== 'select-tenant' && route.page !== 'consent') return false
  return parseAuthorizeEntry(location.search, location.origin)?.compact ?? false
}
