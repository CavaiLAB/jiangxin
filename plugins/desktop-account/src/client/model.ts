/**
 * 账号行的纯逻辑：认客户端给的账号信息、头像上写哪个字、菜单里有哪些项。不碰 DOM，有单测。
 *
 * 账号信息来自匠心客户端的预加载（window.jiangxinDesktop.account，见 apps/desktop/src/preload.js），
 * 只有展示用的四样：登录了没有、名字、工作空间、有没有管理端；没有令牌。
 */

/** 登录状态：没配平台地址、没登录、正在登录、已登录。 */
export type AccountStatus = 'unconfigured' | 'signedOut' | 'signingIn' | 'signedIn'

/** 客户端给的账号信息（apps/desktop/src/account/bridge.js 的 BridgeView）。 */
export interface AccountView {
  status: AccountStatus
  name: string | null
  workspace: string | null
  /** 菜单里有没有「打开管理端」。 */
  admin: boolean
}

/** 预加载给 DSH 界面的账号接口。四个动作只在用户刚有过操作时才真的发出去。 */
export interface DesktopAccount {
  get(): Promise<unknown>
  subscribe(listener: (view: unknown) => void): () => void
  signIn(): Promise<unknown>
  switchWorkspace(): Promise<unknown>
  openAdmin(): Promise<unknown>
  signOut(): Promise<unknown>
}

const STATUSES: readonly AccountStatus[] = ['unconfigured', 'signedOut', 'signingIn', 'signedIn']
const METHODS = ['get', 'subscribe', 'signIn', 'switchWorkspace', 'openAdmin', 'signOut'] as const

/**
 * 页面上有没有客户端给的账号接口。Web 端、托管实例里没有，账号行就什么都不显示。
 * @param scope 一般是 window。
 * @returns 接口；没有或缺方法时是 null。
 */
export function desktopAccount(scope: unknown): DesktopAccount | null {
  const account = (scope as { jiangxinDesktop?: { account?: unknown } } | null | undefined)?.jiangxinDesktop?.account
  if (typeof account !== 'object' || account === null) return null
  const candidate = account as Record<string, unknown>
  return METHODS.every((method) => typeof candidate[method] === 'function') ? (account as DesktopAccount) : null
}

/**
 * 认一份账号信息。格式不对（两边版本对不上）就当没有。
 * @param value 预加载转来的东西。
 * @returns 账号信息，或 null。
 */
export function readView(value: unknown): AccountView | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (typeof raw.status !== 'string' || !STATUSES.includes(raw.status as AccountStatus)) return null
  const text = (field: unknown): string | null => (typeof field === 'string' && field.trim() !== '' ? field.trim() : null)
  return { status: raw.status as AccountStatus, name: text(raw.name), workspace: text(raw.workspace), admin: raw.admin === true }
}

/** 一个字是不是汉字（含扩展区）。 */
function isHan(char: string): boolean {
  return /\p{Script=Han}/u.test(char)
}

/**
 * 头像上写的那个字：名字里「名」的第一个字。两三个字的中文名取第二个字（林晓舟 → 晓），
 * 四个字的取第三个（复姓，欧阳晓舟 → 晓）；别的名字取第一个字，字母大写。
 * @param name 显示名。
 * @returns 一个字；没有名字时是空串。
 */
export function avatarChar(name: string | null): string {
  if (name === null) return ''
  const chars = Array.from(name.trim())
  if (chars.length === 0) return ''
  if (chars.every(isHan)) {
    if (chars.length === 2 || chars.length === 3) return chars[1] ?? ''
    if (chars.length === 4) return chars[2] ?? ''
  }
  return (chars[0] ?? '').toLocaleUpperCase()
}

/** 账号行画成什么样。 */
export type RowModel =
  | { kind: 'hidden' }
  | { kind: 'signedOut'; busy: boolean }
  | { kind: 'signedIn'; name: string | null; avatar: string; subtitle: string | null }

/**
 * 按账号信息定账号行：没配平台地址（或还没拿到信息）不显示；没登录是「未登录」加「登录」；
 * 已登录是头像、名字和工作空间（角色拿不到，只显示工作空间）。
 * @param view 账号信息。
 * @returns 账号行的样子。
 */
export function rowModel(view: AccountView | null): RowModel {
  if (view === null || view.status === 'unconfigured') return { kind: 'hidden' }
  if (view.status !== 'signedIn') return { kind: 'signedOut', busy: view.status === 'signingIn' }
  return { kind: 'signedIn', name: view.name, avatar: avatarChar(view.name), subtitle: view.workspace }
}

/** 菜单里能点的项。 */
export type MenuAction = 'switchWorkspace' | 'openAdmin' | 'signOut'

/** 菜单的一项。 */
export type MenuEntry = { type: 'item'; id: MenuAction } | { type: 'separator' }

/**
 * 已登录时菜单里有哪些项：切换工作空间…、打开管理端（客户端推得出管理端的地址才有）、分隔、退出登录。
 * 抬头（名字）和当前工作空间不是可点的项，由组件画。
 * @param view 账号信息。
 * @returns 菜单项；没登录时是空的。
 */
export function menuEntries(view: AccountView): MenuEntry[] {
  if (view.status !== 'signedIn') return []
  return [
    { type: 'item', id: 'switchWorkspace' },
    ...(view.admin ? [{ type: 'item', id: 'openAdmin' } as const] : []),
    { type: 'separator' },
    { type: 'item', id: 'signOut' },
  ]
}

/**
 * 菜单里按方向键挪焦点：到头了绕回去。
 * @param current 现在在第几项（-1 表示还没有）。
 * @param count 一共几项。
 * @param key 按的键。
 * @returns 挪到第几项；不是挪焦点的键时是 null。
 */
export function moveFocus(current: number, count: number, key: string): number | null {
  if (count === 0) return null
  switch (key) {
    case 'ArrowDown':
      return current < 0 ? 0 : (current + 1) % count
    case 'ArrowUp':
      return current < 0 ? count - 1 : (current - 1 + count) % count
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}
