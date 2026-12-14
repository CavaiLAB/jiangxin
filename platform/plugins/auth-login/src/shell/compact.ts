import type { AuthLoginDirectory, AuthMethodId } from '@jx/platform/contracts'

export const AUTH_METHOD_IDS: readonly AuthMethodId[] = ['wechat', 'sms', 'email', 'sso', 'password']
export const LAST_METHOD_STORAGE_KEY = 'jx.auth.method'

// 新目录显式列出的渠道仍需满足能力开关。旧目录未给出 methods 时，
// 只有存在企业配置或明确开通标识才能展示单点登录。
export function hasSso(directory: AuthLoginDirectory): boolean {
  const { methods, flags, sso } = directory
  if (flags.sso === false) return false
  if (methods !== null) return methods.includes('sso')
  return flags.sso === true || !!(sso.defaultDomain || sso.searchEnabled || sso.emailDomains?.length)
}

export function orderedAuthMethods(directory: AuthLoginDirectory): readonly AuthMethodId[] {
  const { flags, methods } = directory
  const order = methods ?? AUTH_METHOD_IDS.filter(id => {
    if (id === 'wechat' || id === 'sms' || id === 'email') return flags[id]
    if (id === 'password') return flags.password !== false
    if (id === 'sso') return hasSso(directory)
    return true
  })
  return order.length > 0 ? order : ['password']
}

export function defaultAuthMethod(order: readonly AuthMethodId[], remembered: AuthMethodId | null): AuthMethodId | null {
  if (remembered !== null && order.includes(remembered)) return remembered
  return order[0] ?? null
}

export function recallAuthMethod(): AuthMethodId | null {
  try {
    const value = window.localStorage.getItem(LAST_METHOD_STORAGE_KEY)
    return (AUTH_METHOD_IDS as readonly (string | null)[]).includes(value) ? (value as AuthMethodId) : null
  } catch {
    return null
  }
}

export function rememberAuthMethod(method: AuthMethodId): void {
  try {
    window.localStorage.setItem(LAST_METHOD_STORAGE_KEY, method)
  } catch {
    // 存储被禁用时下次照目录的顺序显示。
  }
}

export function buildBrowserLoginUrl(returnUrl: string, origin: string): string {
  const authorize = new URL(returnUrl, origin)
  authorize.searchParams.set('display', 'page')
  const login = new URL('/login', origin)
  login.searchParams.set('ReturnUrl', `${authorize.pathname}${authorize.search}`)
  return `${login.pathname}${login.search}`
}
