import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Building2, ChevronRight, ChevronsUpDown, Layers3, LogOut, Moon, PanelLeft, Settings, Sun } from 'lucide-react'
import { Button, Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageDescriptor } from '@jx/platform/contracts'
import { EnterpriseLogoCanvas, type EnterpriseProfile } from '@jx/integrations'
import brand from '../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import type { Session } from './api'
import { AppearanceSettings, schemes, useAppearance } from './appearance'
import { routePath, type ConsoleRoute } from './console-route'

export function ConsoleShell({ pages, activePage, navigate, session, enterprise, loggingOut, logout, switchWorkspace, children }: {
  pages: readonly JxPageDescriptor[]
  activePage: JxPageDescriptor | undefined
  navigate(route: ConsoleRoute, event?: MouseEvent<HTMLAnchorElement>): void
  session: Session
  enterprise?: EnterpriseProfile | null
  loggingOut: boolean
  logout(): void
  switchWorkspace?(): void
  children: ReactNode
}) {
  const { appearance, change } = useAppearance()
  const [settings, setSettings] = useState(false)
  const [sidebarAccountOpen, setSidebarAccountOpen] = useState(false)
  const [toolbarAccountOpen, setToolbarAccountOpen] = useState(false)
  const [schemeOpen, setSchemeOpen] = useState(false)
  const frame = useRef<HTMLDivElement>(null)

  const groups = useMemo(() => {
    const map = new Map<string, JxPageDescriptor[]>()
    for (const page of pages) {
      const list = map.get(page.group) ?? []
      list.push(page)
      map.set(page.group, list)
    }
    return [...map.entries()]
  }, [pages])

  useLayoutEffect(() => {
    if (frame.current) frame.current.scrollTop = 0
  }, [activePage?.id])

  const homeRoute = (pages[0]?.routes[0] ?? 'models') as ConsoleRoute
  const name = session.displayName || session.subject
  const workspace = session.tenantId ? '租户 ' + session.tenantId : '平台管理'
  const initial = Array.from(name)[0]?.toUpperCase()
  const identityLabel = session.tenantId ? '租户身份' : '平台身份'

  const accountItems: readonly MenuEntry[] = [
    { type: 'label', id: 'account-summary', text: `${name} · ${workspace}` },
    { type: 'separator', id: 'account-sep' },
    { id: 'workspace', label: '切换工作空间', icon: <Building2 size={15} />, disabled: loggingOut },
    { id: 'settings', label: '主题设置', icon: <Settings size={15} /> },
    { id: 'logout', label: '退出登录', icon: <LogOut size={15} />, danger: true, disabled: loggingOut },
  ]

  function onAccountSelect(id: string) {
    setSidebarAccountOpen(false)
    setToolbarAccountOpen(false)
    if (id === 'workspace') (switchWorkspace ?? logout)()
    if (id === 'settings') setSettings(true)
    if (id === 'logout') logout()
  }

  const schemeItems: readonly MenuEntry[] = schemes.map(({ value, name: label, Icon }) => ({
    id: value,
    label,
    icon: <Icon size={15} />,
  }))

  function accountMenu(sidebar: boolean) {
    const open = sidebar ? sidebarAccountOpen : toolbarAccountOpen
    const setOpen = sidebar ? setSidebarAccountOpen : setToolbarAccountOpen
    return (
      <Menu
        open={open}
        anchor={(
          <Button
            variant="ghost"
            size={sidebar ? 'md' : 'sm'}
            className={sidebar ? 'console-account' : 'toolbar-account'}
            aria-label={'账号菜单，' + name + (sidebar ? ' ' + identityLabel : '')}
            aria-haspopup="menu"
            aria-expanded={open}
            title={name}
            onClick={() => setOpen(v => !v)}
          >
            <span className="console-avatar" aria-hidden="true" data-initial={initial} />
            {sidebar && (
              <>
                <span className="sidebar-copy">
                  <strong>{name}</strong>
                  <small>{identityLabel}</small>
                </span>
                <ChevronsUpDown className="sidebar-trailing" />
              </>
            )}
          </Button>
        )}
        items={accountItems}
        // 侧栏底部的按钮往上开：贴着按钮、左边对齐，侧栏展开时至少和按钮一样宽。
        // 往右开时菜单从按钮顶边往下排，按钮在窗口底部，下面放不下，会退到窗口顶上去。
        side={sidebar ? 'top' : 'bottom'}
        align={sidebar ? 'start' : 'end'}
        minWidthFromAnchor={sidebar && !appearance.collapsed}
        portal
        autoFocus
        className={sidebar ? 'console-account-menu' : undefined}
        listClassName="account-popup"
        onSelect={onAccountSelect}
        onClose={() => setOpen(false)}
      />
    )
  }

  return <div className="console-shell" data-variant={appearance.variant} data-collapsed={appearance.collapsed}>
    <a className="console-skip" href="#console-main">跳至页面内容</a>
    <aside className="console-sidebar" aria-label="管理端侧栏">
      <a className="console-brand" aria-label="匠心 工业智能体平台 · 管理端首页" href={routePath(homeRoute)} onClick={e => navigate(homeRoute, e)}>
        <EnterpriseLogoCanvas dataUrl={enterprise?.configured ? enterprise.logoDataUrl : null} fallbackSrc={brand} />
        <span className="sidebar-copy">
          <strong>{enterprise?.configured ? enterprise.shortName : '匠心'}</strong>
          <small>{enterprise?.configured ? '匠心管理控制台' : '工业智能体平台'}</small>
        </span>
      </a>
      <nav aria-label="管理端导航" className="console-navigation">
        <p className="sidebar-caption">平台管理</p>
        {groups.map(([group, groupPages]) => (
          <div key={group} className="nav-group">
            <div className="nav-group-label"><Layers3 aria-hidden="true" /><span>{group}</span></div>
            <ul>
              {groupPages.map(page => {
                const target = page.routes[0] as ConsoleRoute
                return (
                  <li key={page.id}>
                    <a
                      aria-label={page.label}
                      title={page.label}
                      href={routePath(target)}
                      onClick={e => navigate(target, e)}
                      aria-current={activePage?.id === page.id ? 'page' : undefined}
                    >
                      {page.icon()}
                      <span>{page.label}</span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">{accountMenu(true)}</div>
    </aside>
    <div className="console-frame" ref={frame}>
      <header className="console-toolbar">
        <Button
          variant="ghost"
          size="sm"
          aria-label={appearance.collapsed ? '展开侧栏' : '收起侧栏'}
          aria-expanded={!appearance.collapsed}
          onClick={() => change({ collapsed: !appearance.collapsed })}
          icon={<PanelLeft size={16} />}
        />
        <span aria-hidden="true" className="toolbar-divider" />
        <nav aria-label="面包屑" className="console-breadcrumb"><ol>
          <li>{workspace}</li>
          {activePage && <>
            <li><ChevronRight />{activePage.group}</li>
            <li aria-current="page"><ChevronRight />{activePage.label}</li>
          </>}
        </ol></nav>
        <div className="toolbar-actions">
          <Menu
            open={schemeOpen}
            anchor={(
              <Button
                variant="ghost"
                size="sm"
                aria-label="颜色模式"
                aria-haspopup="menu"
                aria-expanded={schemeOpen}
                title="颜色模式"
                onClick={() => setSchemeOpen(v => !v)}
              >
                <Sun size={16} className="light-mode-icon" />
                <Moon size={16} className="dark-mode-icon" />
              </Button>
            )}
            items={schemeItems}
            selectedId={appearance.scheme}
            align="end"
            portal
            autoFocus
            onSelect={value => {
              setSchemeOpen(false)
              change({ scheme: value as typeof schemes[number]['value'] })
            }}
            onClose={() => setSchemeOpen(false)}
          />
          <Button
            variant="ghost"
            size="sm"
            aria-label="主题设置"
            title="主题设置"
            onClick={() => setSettings(true)}
            icon={<Settings size={16} />}
          />
          {accountMenu(false)}
        </div>
      </header>
      <main id="console-main" tabIndex={-1} className="console-main">{children}</main>
    </div>
    <AppearanceSettings open={settings} setOpen={setSettings} appearance={appearance} change={change} />
  </div>
}
