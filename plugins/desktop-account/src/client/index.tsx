/**
 * @jx/desktop-account 的浏览器一半：在 DSH 侧栏底部（「设置」上面）放账号行。
 *
 * 只在匠心客户端里显示：客户端的预加载给页面放了 window.jiangxinDesktop.account（配了平台地址时才有）。
 * Web 端和托管实例的页面上没有它，这里什么都不注册。
 *
 * 位置用的是 DSH 侧栏底部的 sidebar.footer.action 插槽（展开和收起两种宽度都由组件自己画），
 * 整块独立在这个包里，以后侧栏重画时好挪。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { AccountFooter, type AccountFooterInjected } from './AccountFooter.tsx'
import { installGuestGate } from './guest-gate.ts'
import { NS, en, zh } from './locales.ts'
import { desktopAccount } from './model.ts'

/** Cordis 插件名。 */
export const name = 'jx-desktop-account'

/** 用到的服务：插槽登记表、文案。 */
export const inject = ['slots', 'locale', 'shortcuts']

/** 插槽里的位置：DSH 自己没有往这个插槽里放东西；排在前面，紧挨着「设置」的上面就是它。 */
const ORDER = 0

/**
 * 挂上账号行。
 * @param ctx 浏览器端的插件上下文。
 */
export function apply(ctx: ClientContext): void {
  const account = desktopAccount(globalThis)
  if (account === null) return
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'jx-desktop-account: dictionaries')
  const settingsText = ctx.locale.bind('settings.models')
  ctx.effect(() => installGuestGate(window, account, () => settingsText('welcomeTitle'), ctx.shortcuts.catalog), 'jx-desktop-account: guest actions')
  const injected: AccountFooterInjected = { account }
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'jx-desktop-account',
    order: ORDER,
    locale: NS,
    inject: (): AccountFooterInjected => injected,
  }, AccountFooter))
}
