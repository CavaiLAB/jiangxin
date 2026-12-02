/**
 * 账号行上的文字。DSH 的规矩：界面文字都放在词典里，按命名空间注册，每个命名空间同时给出中文和英文。
 */

/** 文案命名空间，归这个插件所有。 */
export const NS = 'jx.desktopAccount'

/** 中文。 */
export const zh = {
  'row.label': '账号：{name}',
  'row.signedIn': '已登录',
  'row.signedOut': '未登录',
  'row.signedOutHint': '登录后才能用平台的模型',
  'row.signIn': '登录',
  'row.signingIn': '正在登录…',
  'menu.label': '账号菜单',
  'menu.workspace': '工作空间',
  'menu.switchWorkspace': '切换工作空间…',
  'menu.openAdmin': '打开管理端',
  'menu.signOut': '退出登录',
} as const

/** 这个命名空间的键。 */
export type DesktopAccountKey = keyof typeof zh

/** 英文。 */
export const en: Record<DesktopAccountKey, string> = {
  'row.label': 'Account: {name}',
  'row.signedIn': 'Signed in',
  'row.signedOut': 'Not signed in',
  'row.signedOutHint': 'Sign in to use the platform’s models',
  'row.signIn': 'Sign in',
  'row.signingIn': 'Signing in…',
  'menu.label': 'Account menu',
  'menu.workspace': 'Workspace',
  'menu.switchWorkspace': 'Switch workspace…',
  'menu.openAdmin': 'Open admin console',
  'menu.signOut': 'Sign out',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** 匠心客户端侧栏账号行的文字。 */
    'jx.desktopAccount': DesktopAccountKey
  }
}
