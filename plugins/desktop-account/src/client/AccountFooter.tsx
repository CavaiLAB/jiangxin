/**
 * 侧栏底部的账号行（DSH 的 sidebar.footer.action 插槽，在「设置」上面）。
 *
 *   - 已登录：头像（名字里的一个字）、名字、工作空间、上下箭头；点开往上弹的菜单：抬头（名字）、当前工作空间、
 *     切换工作空间…、打开管理端、退出登录。
 *   - 没登录：「未登录 / 登录后才能用平台的模型」加「登录」小按钮。
 *   - 侧栏收起成 56 像素的窄栏时只剩头像：已登录点开菜单（往右弹），没登录点了就登录。
 *
 * 动作都交给客户端（预加载转给主进程，见 apps/desktop/src/preload.js）：预加载只在用户刚有过操作时才发，
 * 所以这里只在点击、按键的处理函数里直接调用，不在别处调用。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { ExternalIcon, SignOutIcon, SwapIcon, UpDownIcon, UserIcon } from './icons.tsx'
import { menuEntries, moveFocus, readView, rowModel, type AccountView, type DesktopAccount, type MenuAction } from './model.ts'
import css from './AccountFooter.module.css'

/** 注册时交进来的：客户端的账号接口。 */
export interface AccountFooterInjected {
  account: DesktopAccount
}

/** 组件拿到的全部属性：侧栏给的宽窄、翻译函数、账号接口。 */
export type AccountFooterProps =
  PropsRuntime<'sidebar.footer.action'> & PropsLocale<'jx.desktopAccount'> & InjectFace<AccountFooterInjected>

/**
 * 跟着客户端的账号信息走：先取一次，之后订阅变化。
 * @param account 客户端的账号接口。
 * @returns 当前的账号信息；还没取到是 null。
 */
function useAccountView(account: DesktopAccount): AccountView | null {
  const [view, setView] = useState<AccountView | null>(null)
  useEffect(() => {
    let alive = true
    const stop = account.subscribe((next) => { if (alive) setView(readView(next)) })
    account.get().then((first) => { if (alive) setView((current) => current ?? readView(first)) }, () => {})
    return () => {
      alive = false
      stop()
    }
  }, [account])
  return view
}

/** 菜单弹出的位置（相对视口，固定定位）。 */
type Anchor = { left: number; bottom: number }

/**
 * 画账号行。
 * @param props 侧栏的宽窄、翻译函数和账号接口。
 * @returns 账号行；没配平台地址时什么都不画。
 */
export function AccountFooter({ wide, t, account }: AccountFooterProps): ReactNode {
  const view = useAccountView(account)
  const row = rowModel(view)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<Anchor>()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  /** 是不是用键盘打开的：是就把焦点放进第一项。 */
  const byKeyboard = useRef(false)

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }, [])

  // 登录状态变了（退出、切换）就收起菜单。
  useEffect(() => { if (row.kind !== 'signedIn') setOpen(false) }, [row.kind])

  // 打开时按触发按钮的位置定菜单的位置：宽栏往上弹，窄栏往右弹。
  useLayoutEffect(() => {
    if (!open) return
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect === undefined) return
    setAnchor(wide
      ? { left: Math.max(8, rect.left), bottom: window.innerHeight - rect.top + 6 }
      : { left: rect.right + 8, bottom: Math.max(8, window.innerHeight - rect.bottom) })
  }, [open, wide])

  // 点到外面、窗口失焦、窗口变大小都收起；Esc 收起并把焦点还给账号行（用鼠标打开时焦点还在账号行上，也要认）。
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent): void => {
      const target = event.target as Node | null
      if (target !== null && (menuRef.current?.contains(target) || triggerRef.current?.contains(target))) return
      close(false)
    }
    const onBlur = (): void => { close(false) }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('resize', onBlur)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('resize', onBlur)
    }
  }, [open, close])

  // 键盘打开的：焦点进第一项。
  useEffect(() => {
    if (!open || anchor === undefined || !byKeyboard.current) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
  }, [open, anchor])

  if (row.kind === 'hidden' || view === null) return null

  const run = (action: MenuAction): void => {
    // 在点击或按键的处理函数里直接调：预加载据此认出是人点的。
    void account[action]()
    close(false)
  }

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    // Esc 在上面挂在 document 上的监听里处理。
    if (event.key === 'Tab') {
      close(false)
      return
    }
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const next = moveFocus(items.indexOf(document.activeElement as HTMLButtonElement), items.length, event.key)
    if (next === null) return
    event.preventDefault()
    items[next]?.focus()
  }

  const onTriggerKey = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      byKeyboard.current = true
      setOpen(true)
    }
  }

  if (row.kind === 'signedOut') {
    if (!wide) {
      return (
        <div className={css.rail} data-jx-account="signedOut">
          <button type="button" className={`${css.railButton} ${css.gray}`} disabled={row.busy}
            aria-label={row.busy ? t('row.signingIn') : t('row.signIn')} title={row.busy ? t('row.signingIn') : t('row.signIn')}
            onClick={() => { void account.signIn() }}>
            <UserIcon size={18} />
          </button>
        </div>
      )
    }
    return (
      <div className={css.foot} data-jx-account="signedOut">
        <div className={`${css.account} ${css.static}`}>
          <span className={`${css.avatar} ${css.gray}`} aria-hidden="true"><UserIcon size={16} /></span>
          <span className={css.who}>
            <b>{t('row.signedOut')}</b>
            <small>{t('row.signedOutHint')}</small>
          </span>
          <button type="button" className={css.signIn} disabled={row.busy} onClick={() => { void account.signIn() }}>
            {row.busy ? t('row.signingIn') : t('row.signIn')}
          </button>
        </div>
      </div>
    )
  }

  const name = row.name ?? t('row.signedIn')
  const toggle = (): void => {
    byKeyboard.current = false
    setOpen((value) => !value)
  }
  const style: CSSProperties | undefined = anchor === undefined ? undefined : { left: anchor.left, bottom: anchor.bottom }
  const menu = open && anchor !== undefined
    ? createPortal(
        <div ref={menuRef} className={css.menu} style={style} data-jx-account-menu="">
          <div className={css.head}>
            <span className={`${css.avatar} ${css.large}`} aria-hidden="true">{row.avatar}</span>
            <b className={css.headName}>{name}</b>
          </div>
          {row.subtitle !== null && (
            <div className={css.workspace}><span>{t('menu.workspace')}</span><b>{row.subtitle}</b></div>
          )}
          <div className={css.separator} role="presentation" />
          <div role="menu" aria-label={t('menu.label')} onKeyDown={onMenuKey}>
            {menuEntries(view).map((entry, index) => entry.type === 'separator'
              ? <div key={`separator-${String(index)}`} className={css.separator} role="separator" />
              : (
                  <button key={entry.id} type="button" role="menuitem" className={css.item} data-action={entry.id}
                    onClick={() => { run(entry.id) }}>
                    {entry.id === 'switchWorkspace' ? <SwapIcon /> : entry.id === 'openAdmin' ? <ExternalIcon /> : <SignOutIcon />}
                    <span>{t(`menu.${entry.id}`)}</span>
                  </button>
                ))}
          </div>
        </div>,
        document.body,
      )
    : null

  if (!wide) {
    return (
      <div className={css.rail} data-jx-account="signedIn">
        <button ref={triggerRef} type="button" className={css.railButton} aria-haspopup="menu" aria-expanded={open}
          aria-label={t('row.label', { name })} title={name} onClick={toggle} onKeyDown={onTriggerKey}>
          <span className={css.avatar} aria-hidden="true">{row.avatar}</span>
        </button>
        {menu}
      </div>
    )
  }

  return (
    <div className={css.foot} data-jx-account="signedIn">
      <button ref={triggerRef} type="button" className={css.account} data-open={open || undefined} aria-haspopup="menu"
        aria-expanded={open} aria-label={t('row.label', { name })} onClick={toggle} onKeyDown={onTriggerKey}>
        <span className={css.avatar} aria-hidden="true">{row.avatar}</span>
        <span className={css.who}>
          <b>{name}</b>
          {row.subtitle !== null && <small>{row.subtitle}</small>}
        </span>
        <span className={css.chevron} aria-hidden="true"><UpDownIcon /></span>
      </button>
      {menu}
    </div>
  )
}
