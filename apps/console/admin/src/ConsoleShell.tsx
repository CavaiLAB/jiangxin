import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Blocks, Building2, Check, ChevronRight, ChevronsUpDown, CloudCog, Layers3, LogOut, Moon, PanelLeft, Settings, Sun } from 'lucide-react'
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@jx/ui-kit/standalone'
import brand from '../../../../brand/source/icon-192.png'
import type { Session } from './api'
import { AppearanceSettings, schemes, useAppearance } from './appearance'
import { routePath, signInPath, type ConsoleRoute } from './console-route'

const modules = [
  { route: 'models', label: '模型服务', Icon: Blocks },
  { route: 'providers', label: '集成中心', Icon: CloudCog },
] as const

export function ConsoleShell({ route, navigate, session, loggingOut, logout, children }: {
  route: ConsoleRoute; navigate(route: ConsoleRoute, event?: MouseEvent<HTMLAnchorElement>): void
  session: Session; loggingOut: boolean; logout(): void; children: ReactNode
}) {
  const { appearance, change } = useAppearance()
  const [settings, setSettings] = useState(false)
  const module = route === 'models' ? modules[0] : modules[1]
  const frame = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (frame.current) frame.current.scrollTop = 0
  }, [module])
  const name = session.displayName || session.subject
  const workspace = session.tenantId ? '租户 ' + session.tenantId : '平台管理'
  const initial = Array.from(name)[0]?.toUpperCase()
  const workspaceHref = signInPath(true)
  const switcher = <a href={workspaceHref} aria-label={'切换工作空间，当前为' + workspace} title={'切换工作空间 · ' + workspace} className="console-workspace">
    <span className="workspace-mark"><Building2 /></span>
    <span className="sidebar-copy"><small>当前工作空间</small><strong>{workspace}</strong></span>
    <ChevronsUpDown className="sidebar-trailing" />
  </a>

  function accountMenu(sidebar: boolean) {
    return <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size={sidebar ? 'default' : 'icon-sm'}
        className={sidebar ? 'console-account' : 'toolbar-account'} aria-label={'账号菜单，' + name} title={name} />}>
        <span className="console-avatar">{initial}</span>
        {sidebar && <><span className="sidebar-copy"><strong>{name}</strong><small>{session.tenantId ? '租户身份' : '平台身份'}</small></span>
          <ChevronsUpDown className="sidebar-trailing" /></>}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="account-popup" side={sidebar ? 'right' : 'bottom'} align="end">
        <div className="account-summary"><strong>{name}</strong><small>{workspace}</small></div>
        <DropdownMenuItem render={<a href={workspaceHref} />}><Building2 />切换工作空间</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setSettings(true)}><Settings />主题设置</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" disabled={loggingOut} onClick={logout}><LogOut />退出登录</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  }

  return <div className="console-shell" data-variant={appearance.variant} data-collapsed={appearance.collapsed}>
    <a className="console-skip" href="#console-main">跳至页面内容</a>
    <aside className="console-sidebar" aria-label="管理端侧栏">
      <a className="console-brand" aria-label="匠心管理端首页" href={routePath('models')} onClick={e => navigate('models', e)}>
        <img src={brand} alt="" /><span className="sidebar-copy"><strong>匠心</strong><small>工业智能体平台</small></span>
      </a>
      {switcher}
      <nav aria-label="管理端导航" className="console-navigation">
        <p className="sidebar-caption">平台管理</p>
        <div className="nav-group-label"><Layers3 aria-hidden="true" /><span>服务管理</span></div>
        <ul>{modules.map(({ route: target, label, Icon }) => <li key={target}><a
          aria-label={label} title={label} href={routePath(target)} onClick={e => navigate(target, e)}
          aria-current={module.route === target ? 'page' : undefined}><Icon aria-hidden="true" /><span>{label}</span>
        </a></li>)}</ul>
      </nav>
      <div className="sidebar-footer">{accountMenu(true)}</div>
    </aside>
    <div className="console-frame" ref={frame}>
      <header className="console-toolbar">
        <Button variant="ghost" size="icon-sm" aria-label={appearance.collapsed ? '展开侧栏' : '收起侧栏'}
          aria-expanded={!appearance.collapsed} onClick={() => change({ collapsed: !appearance.collapsed })}><PanelLeft /></Button>
        <span aria-hidden="true" className="toolbar-divider" />
        <nav aria-label="面包屑" className="console-breadcrumb"><ol>
          <li>{workspace}</li><li><ChevronRight />服务管理</li><li aria-current="page"><ChevronRight />{module.label}</li>
        </ol></nav>
        <div className="toolbar-actions">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="颜色模式" title="颜色模式" />}>
              <Sun className="light-mode-icon" /><Moon className="dark-mode-icon" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>{schemes.map(({ value, name: label, Icon }) => <DropdownMenuItem
              key={value} onClick={() => change({ scheme: value })}><Icon />{label}
              {appearance.scheme === value && <Check className="ms-auto" aria-label="已选" />}</DropdownMenuItem>)}</DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="icon-sm" aria-label="主题设置" title="主题设置" onClick={() => setSettings(true)}><Settings /></Button>
          {accountMenu(false)}
        </div>
      </header>
      <main id="console-main" tabIndex={-1} className="console-main">{children}</main>
    </div>
    <AppearanceSettings open={settings} setOpen={setSettings} appearance={appearance} change={change} />
  </div>
}
