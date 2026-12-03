import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import { readView, type AccountStatus, type DesktopAccount } from './model.ts'

const controls = [
  'a[href]', 'button', 'input', 'textarea', 'select', 'label[for]', 'summary',
  '[contenteditable]:not([contenteditable="false"])', '[tabindex]:not([tabindex="-1"])',
  ...['button', 'link', 'checkbox', 'combobox', 'menuitem', 'option', 'radio', 'switch', 'tab', 'textbox', 'treeitem']
    .map(role => `[role="${role}"]`),
].join(',')
const events = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown', 'beforeinput', 'submit'] as const

type ShortcutCatalog = { getSnapshot(): readonly Pick<ShortcutCatalogEntry, 'id' | 'binding' | 'aria'>[] }

/** DSH 的 catalog 已按本机平台和用户自定义按键解析；aria 只在绑定生效时才有值。 */
function isWorkspaceShortcut(event: KeyboardEvent, catalog: ShortcutCatalog): boolean {
  if (event.isComposing || event.keyCode === 229) return false
  const pressed = { control: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey }
  return catalog.getSnapshot().some(({ binding, aria, id }) =>
    aria !== undefined && id !== 'page.close' && binding !== null && binding.secondCode === undefined
    && binding.code === event.code
    && (['control', 'alt', 'shift', 'meta'] as const)
      .every(key => pressed[key] === binding.modifiers.includes(key)))
}

/**
 * 游客能读工作区。业务控件在 DSH 收到操作之前交给客户端登录，包括在按下指针时就打开的菜单。
 * 只从可信的激活动作打开登录，保证触屏滚动、选字和页面脚本都不会把浏览器拉起来。
 */
export function installGuestGate(host: Window & typeof globalThis, account: DesktopAccount, noticeTitle: () => string, shortcuts: ShortcutCatalog): () => void {
  // 平台桥提供账号信息前先拦住业务操作；后到的 get() 不能覆盖最新的登录广播。
  let status: AccountStatus | undefined
  const update = (value: unknown): void => { status = readView(value)?.status ?? 'unconfigured' }
  const unsubscribe = account.subscribe(update)
  const initial = (value: unknown): void => { if (status === undefined) update(value) }
  void account.get().then(initial, () => initial(null))

  const capture = (event: Event): void => {
    if (status === 'signedIn' || status === 'unconfigured') return
    const shortcut = event instanceof host.KeyboardEvent && isWorkspaceShortcut(event, shortcuts)
    if (!shortcut) {
      const target = event.target
      if (!(target instanceof host.Element) || target.closest('[data-jx-account]')) return
      // DSH 初次进入的预览说明通过 Portal 展示，游客也可以确认后浏览。
      const dialog = target.closest('[role="dialog"]')
      if (dialog && dialog.getAttribute('aria-label') === noticeTitle()) return
      if (event instanceof host.MouseEvent && event.button !== 0) return
      if (event instanceof host.KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return
      if (event.type !== 'submit' && !target.closest(controls) && host.getComputedStyle(target).cursor !== 'pointer') return
    }

    event.preventDefault()
    event.stopImmediatePropagation()
    if (status === 'signedOut' && event.isTrusted &&
      ['click', 'keydown', 'beforeinput'].includes(event.type)) {
      void account.signIn().catch(() => {})
    }
  }

  for (const type of events) host.addEventListener(type, capture, true)
  return () => {
    unsubscribe()
    for (const type of events) host.removeEventListener(type, capture, true)
  }
}
