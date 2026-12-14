import { applicationRoutes, englishApps } from './applications'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AppWindow, ArrowLeft, Bell, Boxes, Building2, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, FileClock, Globe2, House, Layers3, LayoutDashboard, LockKeyhole, LogOut, Maximize, Minimize, Moon, PanelLeft, RefreshCw, Search, Settings, ShieldCheck, Star, Sun } from 'lucide-react'
import { Button, Menu, Modal, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageDescriptor } from '@jx/platform/contracts'
import { EnterpriseLogoCanvas, type EnterpriseProfile } from '@jx/integrations'
import brand from '../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import type { AuthorizedClientApp, ConsoleApi, ConsoleNotification, Session } from './api'
import { schemes, type Appearance } from './appearance'
import { routePath, type ConsoleRoute } from './console-route'
import { MessageDrawer, notificationRoute, NotificationToast, useNotifications } from './notifications'
import { renderMenuIcon } from './pages/form-controls'
import { PreferencesDrawer, ProfilePreferences, type ProfileSection } from './Preferences'
import { WorkspaceBar, type TabsController } from './workspace-tabs'

const coreModules = [
  { id: 'home', label: '控制台', en: 'Console', Icon: House },
  { id: 'apps', label: '应用中心', en: 'App Center', Icon: AppWindow },
  { id: 'integrations', label: '集成中心', en: 'Integrations', Icon: Layers3 },
  { id: 'system', label: '系统管理', en: 'Administration', Icon: ShieldCheck },
] as const
type Module = string
function moduleFor(page?: JxPageDescriptor): Module {
  if (page?.appCode && page.appCode !== 'mainSystem') return 'app:' + page.appCode
  if (!page || page.id === 'home') return 'home'
  if (page.id === 'app-center') return 'apps'
  if (['auth-apps', 'integrations', 'connectors', 'weaver-connector'].includes(page.id)) return 'integrations'
  return 'system'
}
const englishGroups: Record<string, string> = {
  '工作台': 'Workspace', '系统设置': 'System settings', '系统权限': 'Access control',
  '企业目录与认证': 'Directory and identity', '集成中心': 'Integrations', '系统日志与消息': 'Logs and messages',
  '收藏菜单': 'Favorites', '企业与认证门户': 'Portal', '工作空间管理': 'Workspaces',
}
const english: Record<string, string> = {
  home: 'Overview', 'app-center': 'App Center',
  integrations: 'Messaging and codes', 'auth-apps': 'Applications', 'system-params': 'System settings',
  'system-strategy': 'System policies', connectors: 'Connectors', 'weaver-connector': 'Weaver OA', 'org-directory': 'Organizations',
  users: 'Users', invitations: 'Users', roles: 'Roles', 'roles-permissions': 'Roles',
  identities: 'Identities', permissions: 'Permissions', 'permission-groups': 'Permission groups',
  actions: 'Actions', menus: 'Menus', 'audit-notify': 'Audit and notifications',
  ...Object.fromEntries(applicationRoutes),
}

export function ConsoleShell({ pages, activePage, activeRoute, navigate, session, api, enterprise, workspaceName, systemName, systemCopyright,
  installedApps, standaloneApp, hasConsoleMenus = true, loggingOut, logout, switchWorkspace, children,
  appearance, change, tabs, onAccessError }: {
  pages: readonly JxPageDescriptor[]
  activePage: JxPageDescriptor | undefined
  activeRoute: ConsoleRoute
  navigate(route: ConsoleRoute, event?: MouseEvent<HTMLAnchorElement>): void
  session: Session
  api?: ConsoleApi
  enterprise?: EnterpriseProfile | null
  workspaceName?: string | null
  systemName?: string
  systemCopyright?: string
  installedApps?: readonly AuthorizedClientApp[]
  standaloneApp?: AuthorizedClientApp | null
  hasConsoleMenus?: boolean
  loggingOut: boolean
  logout(): void
  switchWorkspace(): void
  children: ReactNode
  appearance: Appearance
  change(patch: Partial<Appearance>): void
  tabs: TabsController
  onAccessError(error: unknown): void
}) {
  const [settings, setSettings] = useState(false)
  const [profile, setProfile] = useState<ProfileSection | null>(null)
  const [account, setAccount] = useState(false)
  const [theme, setTheme] = useState(false)
  const [message, setMessage] = useState(false)
  const [search, setSearch] = useState(false)
  const [lockPrompt, setLockPrompt] = useState(false)
  const [lockCode, setLockCode] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState('')
  const [headerModule, setHeaderModule] = useState<Module | null>(null)
  const [moreAppsOpen, setMoreAppsOpen] = useState(false)
  const [progress, setProgress] = useState(false)
  const feed = useNotifications()
  const content = useRef<HTMLElement>(null)
  const scrollPositions = useRef(new Map<string, number>())
  const initialized = useRef(false)
  const lastLayout = useRef<Exclude<Appearance['layout'], 'full-content'>>('mixed-nav')
  const isEnglish = appearance.locale === 'en'
  const pageLabel = (page: JxPageDescriptor) => isEnglish ? english[page.id] ?? page.label : page.label
  const name = session.displayName || session.subject
  const workspace = session.tenantId
    ? workspaceName?.trim() || enterprise?.shortName || (isEnglish ? 'Workspace ' : '工作空间 ') + session.tenantId
    : isEnglish ? 'Platform' : workspaceName?.trim() || '平台管理'
  const initial = Array.from(name)[0]?.toUpperCase()
  const full = tabs.maximized || appearance.layout === 'full-content'
  const hasHeader = !full && appearance.headerVisible
  const horizontal = appearance.layout === 'mixed-nav' || appearance.layout === 'header-nav'
  const contextual = appearance.layout === 'mixed-nav' || appearance.layout === 'sidebar-mixed-nav'
  const activeModule = moduleFor(activePage)
  const modulePages = useMemo(() => {
    type NavModule = {
      id: string
      label: string
      en: string
      isAppModule?: boolean
      renderIcon: (size: number) => ReactNode
      pages: readonly JxPageDescriptor[]
    }
    if (standaloneApp) {
      const appPages = pages.filter(p => p.appCode === standaloneApp.code)
      return [{
        id: 'app:' + standaloneApp.code,
        label: standaloneApp.name,
        en: englishApps[standaloneApp.code] ?? standaloneApp.name,
        isAppModule: true,
        renderIcon: (size: number) => renderMenuIcon(standaloneApp.icon || 'AppWindow', size),
        pages: appPages,
      }] satisfies NavModule[]
    }
    const coreList: NavModule[] = hasConsoleMenus
      ? coreModules
          .map(m => ({
            id: m.id,
            label: m.label,
            en: m.en,
            renderIcon: (size: number) => <m.Icon size={size} />,
            pages: pages.filter(page => moduleFor(page) === m.id),
          }))
          .filter(m => m.id === 'home' || m.id === activeModule || m.pages.length > 0)
      : []

    const appModules: NavModule[] = (installedApps ?? [])
      .filter(app => app.enabled !== false && app.openMode !== 'new_tab')
      .map(app => ({
        id: 'app:' + app.code,
        label: app.name,
        en: englishApps[app.code] ?? app.name,
        isAppModule: true,
        renderIcon: (size: number) => renderMenuIcon(app.icon || 'AppWindow', size),
        pages: pages.filter(p => p.appCode === app.code),
      }))
      .filter(m => m.pages.length > 0)

    // 两个原内置工作台随实际安装状态插回原位置，其余应用按目录的置顶和排序顺序排列。
    const atFront = ['app:intelligence_center', 'app:compute_inference']
    const workbenches = atFront.flatMap(id => appModules.filter(m => m.id === id))
    return [...coreList.slice(0, 2), ...workbenches, ...coreList.slice(2), ...appModules.filter(m => !atFront.includes(m.id))]
  }, [pages, activeModule, installedApps, standaloneApp, hasConsoleMenus])

  const inlineModules = useMemo(() => {
    // 默认七个模块全部直达。超出时才收纳，同时保留当前应用。
    if (modulePages.length <= 7) return { visible: modulePages, overflow: [] as typeof modulePages }
    const visible = modulePages.slice(0, 7)
    const current = modulePages.find(m => m.id === activeModule)
    if (current && !visible.includes(current)) visible[6] = current
    return { visible, overflow: modulePages.filter(m => !visible.includes(m)) }
  }, [modulePages, activeModule])
  const panelPages = contextual ? modulePages.find(module => module.id === activeModule)?.pages ?? [] : pages
  const singleContextualPage = contextual && panelPages.length <= 1
  const hasSidebar = !full && appearance.sidebarVisible && appearance.layout !== 'header-nav'
    && !(appearance.layout === 'mixed-nav' && singleContextualPage)
  const canCollapseSidebar = hasSidebar && !singleContextualPage
  useEffect(() => {
    if (appearance.layout !== 'full-content') lastLayout.current = appearance.layout
  }, [appearance.layout])

  useLayoutEffect(() => {
    if (!content.current || !activePage) return
    const element = content.current
    element.scrollTop = scrollPositions.current.get(activePage.id) ?? 0
    return () => { scrollPositions.current.set(activePage.id, element.scrollTop) }
  }, [activePage?.id])

  useEffect(() => {
    const suffix = isEnglish ? 'Jiangxin Console' : '匠心管理端'
    document.title = appearance.dynamicTitle && activePage ? pageLabel(activePage) + ' · ' + suffix : suffix
  }, [appearance.dynamicTitle, appearance.locale, activePage])

  useEffect(() => {
    if (!initialized.current) { initialized.current = true; return }
    setProgress(true)
    const timer = setTimeout(() => setProgress(false), 220)
    return () => clearTimeout(timer)
  }, [activeRoute, tabs.generation])

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (event.defaultPrevented || lockCode || lockPrompt || event.repeat || event.isComposing) return
      if (event.key !== 'Escape' && !event.metaKey && !event.ctrlKey && !event.altKey) return
      const overlays = document.querySelectorAll<HTMLElement>('[aria-modal=true], [role=dialog], [role=menu], [role=listbox], .jx-sidebar-popover')
      if (Array.from(overlays).some(el => !el.hidden && (el.checkVisibility?.() ?? true))) return
      if (event.key === 'Escape' && full && !search && !profile && !settings && !message && !theme && !account) {
        event.preventDefault()
        restore()
        return
      }
      if (appearance.widgetSearch && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setSearch(value => !value)
      }
      if (appearance.widgetLock && event.altKey && (event.code === 'KeyL' || event.key.toLowerCase() === 'l')) {
        event.preventDefault(); setLockPrompt(true)
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  })

  function openNotification(item: ConsoleNotification) {
    const target = notificationRoute(item, pages.flatMap(page => page.routes))
    if (target) { navigate(target); setMessage(false) }
  }

  async function toggleFullscreen() {
    setFullscreenError('')
    try {
      if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
      else setFullscreenError('当前浏览器不支持全屏切换。')
    } catch { setFullscreenError('浏览器未允许全屏切换。') }
  }

  function restore() {
    if (tabs.maximized) tabs.setMaximized(false)
    if (appearance.layout === 'full-content' || !appearance.headerVisible) {
      change({ layout: lastLayout.current, headerVisible: true })
    }
  }

  const vaultPage = pages.find(p => p.id === 'vault')
  const hasVaultPage = Boolean(vaultPage)
  const accountItems: readonly MenuEntry[] = [
    { type: 'label', id: 'account-summary', text: name + ' · ' + workspace },
    { type: 'separator', id: 'account-sep' },
    { id: 'profile', label: '个人中心', icon: <Building2 size={15} /> },
    { id: 'settings', label: '个人中心 · 偏好设置', icon: <Settings size={15} /> },
    ...(hasVaultPage ? [{ id: 'vault', label: '个人中心 · 保险库', icon: <LockKeyhole size={15} /> } as const] : []),
    { id: 'workspace', label: '切换工作空间', icon: <Building2 size={15} />, disabled: loggingOut },
    { id: 'logout', label: '退出登录', icon: <LogOut size={15} />, danger: true, disabled: loggingOut },
  ]
  const schemeItems: readonly MenuEntry[] = schemes.map(({ value, name: label, Icon }) => ({ id: value, label, icon: <Icon size={15} /> }))
  const platformTitle = systemName?.trim() || '匠心工业平台'
  const footerText = systemCopyright?.trim() || platformTitle
  const brandLink = standaloneApp ? (
    <a
      className="console-brand"
      aria-label={standaloneApp.name + ' · 应用工作区首页'}
      href={modulePages[0]?.pages[0] ? routePath(modulePages[0].pages[0].routes[0] as ConsoleRoute) : '/admin/'}
      onClick={e => {
        const first = modulePages[0]?.pages[0]
        if (first) navigate(first.routes[0] as ConsoleRoute, e)
      }}
    >
      <span className="jx-standalone-brand-icon" aria-hidden>{renderMenuIcon(standaloneApp.icon || 'AppWindow', 22)}</span>
      <span className="sidebar-copy"><strong>{standaloneApp.name}</strong><small>{platformTitle} · 应用工作区</small></span>
    </a>
  ) : (
    <a className="console-brand" aria-label={platformTitle + ' · 管理端首页'} href={routePath('home')} onClick={e => navigate('home', e)}>
      <EnterpriseLogoCanvas dataUrl={enterprise?.configured ? enterprise.logoDataUrl : null} fallbackSrc={brand} />
      <span className="sidebar-copy"><strong>{enterprise?.configured ? enterprise.shortName : platformTitle}</strong><small>{isEnglish ? 'Admin Console' : '管理控制台'}</small></span>
    </a>
  )
  const navLink = (page: JxPageDescriptor) => {
    const target = (tabs.tabs.find(tab => tab.id === page.id)?.route ?? page.routes[0]) as ConsoleRoute
    return <a aria-label={pageLabel(page)} title={pageLabel(page)} href={routePath(target)} aria-current={page.id === activePage?.id ? 'page' : undefined}
      onClick={e => { navigate(target, e); setHeaderModule(null) }}>{page.icon()}<span>{pageLabel(page)}</span></a>
  }
  function selectModule(module: { id: Module; pages: readonly JxPageDescriptor[] }) {
    const first = module.pages[0]
    if (!first || activeModule === module.id) return
    const previous = tabs.tabs.filter(tab => module.pages.some(page => page.id === tab.id))
      .sort((a, b) => b.visited - a.visited)[0]
    navigate((previous?.route ?? first.routes[0]) as ConsoleRoute)
  }

  const sidebarToggle = appearance.widgetSidebar && (canCollapseSidebar || appearance.layout === 'mixed-nav')
    ? <Button variant="ghost" size="sm" className="jx-sidebar-toggle" disabled={!canCollapseSidebar}
      aria-label={!canCollapseSidebar ? (isEnglish ? 'No sidebar' : '当前模块无侧栏')
        : appearance.collapsed ? (isEnglish ? 'Expand sidebar' : '展开侧栏') : (isEnglish ? 'Collapse sidebar' : '收起侧栏')}
      aria-expanded={canCollapseSidebar && !appearance.collapsed}
      title={!canCollapseSidebar ? undefined : appearance.collapsed ? (isEnglish ? 'Expand sidebar' : '展开侧栏') : (isEnglish ? 'Collapse sidebar' : '收起侧栏')} onClick={() => change({ collapsed: !appearance.collapsed })} icon={<PanelLeft size={16} />} /> : null

  return <div className="console-shell"
    data-layout={appearance.layout} data-locale={appearance.locale} data-full={full} data-sidebar={hasSidebar} data-single-page={singleContextualPage || undefined} data-header={hasHeader}
    data-collapsed={appearance.collapsed} data-hover-expand={appearance.hoverExpand} data-collapsed-title={appearance.collapsedTitle}
    data-semi-sidebar={appearance.semiDarkSidebar} data-semi-header={appearance.semiDarkHeader}
    data-nav-style={appearance.navStyle} data-compact={appearance.contentWidth === 'compact'}
    data-animation={appearance.animationEnabled ? appearance.animation : undefined}
    style={{ '--configured-sidebar-width': appearance.sidebarWidth + 'px' } as CSSProperties}>
    <a className="console-skip" href="#console-main">跳至页面内容</a>
    {appearance.progress && progress && <div className="jx-top-progress" aria-hidden />}
    {hasHeader && <header className="console-toolbar" aria-label="管理端顶栏">
      {horizontal && brandLink}
      {sidebarToggle}
      {horizontal && !standaloneApp && <nav aria-label={appearance.layout === 'header-nav' ? '管理端导航' : '一级模块'} className="jx-top-modules" data-align={appearance.headerAlign}>
        {inlineModules.visible.map(module => appearance.layout === 'header-nav' && module.pages.length > 1
          ? <Menu key={module.id} open={headerModule === module.id} portal autoFocus
            anchor={<button type="button" className="jx-module-button" data-active={activeModule === module.id} aria-haspopup="menu" aria-expanded={headerModule === module.id}
              onClick={() => setHeaderModule(current => current === module.id ? null : module.id)}>{module.renderIcon(16)}{isEnglish ? module.en : module.label}<ChevronDown size={13} /></button>}
            items={module.pages.map(page => ({ id: page.id, label: pageLabel(page), icon: page.icon() }))}
            onSelect={id => {
              const page = module.pages.find(item => item.id === id)
              if (page) navigate((tabs.tabs.find(tab => tab.id === page.id)?.route ?? page.routes[0]) as ConsoleRoute)
              setHeaderModule(null)
            }} onClose={() => setHeaderModule(null)} />
          : <button type="button" key={module.id} className="jx-module-button"
            data-active={appearance.layout === 'header-nav' ? activeModule === module.id : undefined}
            aria-pressed={appearance.layout !== 'header-nav' ? activeModule === module.id : undefined}
            onClick={() => {
              setHeaderModule(null)
              selectModule(module)
            }}>{module.renderIcon(16)}{isEnglish ? module.en : module.label}</button>)}
        {inlineModules.overflow.length > 0 && (
          <Menu
            open={moreAppsOpen}
            portal
            autoFocus
            anchor={
              <button
                type="button"
                className="jx-module-button"
                data-active={inlineModules.overflow.some(m => m.id === activeModule) || undefined}
                aria-haspopup="menu"
                aria-expanded={moreAppsOpen}
                onClick={() => setMoreAppsOpen(v => !v)}
              >
                <Boxes size={16} />
                <span>{isEnglish ? 'More Apps' : '更多应用'}</span>
                <ChevronDown size={13} />
              </button>
            }
            items={inlineModules.overflow.map(m => ({ id: m.id, label: isEnglish ? m.en : m.label, icon: m.renderIcon(15) }))}
            onSelect={id => {
              const found = inlineModules.overflow.find(m => m.id === id)
              if (found) selectModule(found)
              setMoreAppsOpen(false)
            }}
            onClose={() => setMoreAppsOpen(false)}
          />
        )}
      </nav>}
      <div className="toolbar-actions">
        {standaloneApp && hasConsoleMenus && (
          <a className="jx-standalone-back-link" href="/admin/" title="返回平台主控制台">
            <ArrowLeft size={14} aria-hidden />
            <span>返回平台</span>
          </a>
        )}
        {appearance.widgetSearch && <Button variant="ghost" size="sm" className="jx-search-trigger" aria-label="全局搜索" title="全局搜索（⌘K）" onClick={() => setSearch(true)} icon={<Search size={16} />}><kbd>⌘K</kbd></Button>}
        {appearance.widgetRefresh && <Button variant="ghost" size="sm" aria-label="刷新当前页" title="刷新当前页" onClick={() => tabs.reload()} icon={<RefreshCw size={16} />} />}
        {appearance.widgetTheme && <Menu open={theme} anchor={<Button variant="ghost" size="sm" aria-label="颜色模式" title="颜色模式" aria-haspopup="menu" aria-expanded={theme}
          onClick={() => setTheme(!theme)}><Sun size={16} className="light-mode-icon" /><Moon size={16} className="dark-mode-icon" /></Button>}
          items={schemeItems} selectedId={appearance.scheme} align="end" portal autoFocus onSelect={id => {
            setTheme(false); change({ scheme: id as Appearance['scheme'] })
          }} onClose={() => setTheme(false)} />}
        {appearance.widgetLanguage && <Button variant="ghost" size="sm" aria-label="切换导航语言" title={isEnglish ? '中文' : 'English'}
          onClick={() => change({ locale: isEnglish ? 'zh-CN' : 'en' })} icon={<Globe2 size={16} />} />}
        {appearance.widgetFullscreen && <Button variant="ghost" size="sm" aria-label={fullscreen ? '退出浏览器全屏' : '浏览器全屏'} title={fullscreen ? '退出浏览器全屏' : '浏览器全屏'}
          onClick={() => void toggleFullscreen()} icon={fullscreen ? <Minimize size={16} /> : <Maximize size={16} />} />}
        {appearance.widgetLock && <Button variant="ghost" size="sm" aria-label="锁屏" title="锁屏（⌥L）" onClick={() => setLockPrompt(true)} icon={<LockKeyhole size={16} />} />}
        {appearance.widgetBell && <Button variant="ghost" size="sm" className="jx-bell-trigger" title="消息通知"
          aria-label={'消息通知' + (feed?.data.unreadCount ? '，' + feed.data.unreadCount + ' 条未读' : '')} onClick={() => setMessage(true)}>
          <Bell size={16} />{!!feed?.data.unreadCount && <span className="jx-unread-badge" aria-hidden>{feed.data.unreadCount > 99 ? '99+' : feed.data.unreadCount}</span>}
        </Button>}
        {appearance.prefPosition !== 'fixed' && <Button variant="ghost" size="sm" aria-label="偏好设置" title="偏好设置" onClick={() => setSettings(true)} icon={<Settings size={16} />} />}
        <Menu open={account} anchor={<Button variant="ghost" size="sm" className="toolbar-account"
          aria-label={'账号菜单，' + name} aria-haspopup="menu" aria-expanded={account} title={name} onClick={() => setAccount(!account)}>
          <span className="console-avatar" aria-hidden="true" data-initial={initial} />
        </Button>} items={accountItems} side="bottom" align="end" portal autoFocus listClassName="account-popup" onClose={() => setAccount(false)}
          onSelect={id => {
            setAccount(false)
            if (id === 'workspace') switchWorkspace()
            if (id === 'profile') setProfile('个人资料')
            if (id === 'settings') setProfile('偏好设置')
            if (id === 'vault') setProfile('保险库')
            if (id === 'logout') logout()
          }} />
      </div>
    </header>}
    {hasSidebar && <aside className="console-sidebar" aria-label="管理端侧栏">
      {!horizontal && brandLink}
      {appearance.layout === 'sidebar-mixed-nav' && <div className="jx-nav-rail" role="group" aria-label="一级模块">
        {modulePages.map(module => <button type="button" key={module.id} className="jx-module-button" aria-pressed={activeModule === module.id}
          onClick={() => selectModule(module)}>{module.renderIcon(18)}{isEnglish ? module.en : module.label}</button>)}
      </div>}
      {!singleContextualPage && <SidebarNav pages={panelPages} activePage={activePage} contextual={contextual} accordion={appearance.accordion}
        collapsed={appearance.collapsed} hoverExpand={appearance.hoverExpand} collapsedTitle={appearance.collapsedTitle}
        navLink={navLink} favorites={tabs.favorites} isEnglish={isEnglish} />}
      {appearance.widgetSidebar && appearance.layout !== 'sidebar-mixed-nav' && <div className="jx-sidebar-footer">
        <button type="button" className="jx-sidebar-collapse-btn" aria-label={appearance.collapsed ? '展开侧栏菜单' : '折叠侧栏菜单'}
          title={appearance.collapsed ? '展开侧栏菜单' : '折叠侧栏菜单'} onClick={() => change({ collapsed: !appearance.collapsed })}>
          {appearance.collapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
        </button>
      </div>}
    </aside>}
    <div className="console-frame">
      {appearance.tabsVisible && <WorkspaceBar state={tabs} pages={pages} appearance={appearance} navigate={navigate} pageLabel={pageLabel} />}
      {appearance.breadcrumb && <nav aria-label="面包屑" className="console-breadcrumb" data-background={appearance.breadcrumbBg}><ol>
        <li>{workspace}</li>{activePage && <><li><ChevronRight />{activePage.group}</li><li aria-current="page"><ChevronRight />{pageLabel(activePage)}</li></>}
      </ol></nav>}
      {fullscreenError && <p className="jx-work-status" role="alert">{fullscreenError}</p>}
      <main id="console-main" ref={content} tabIndex={-1} className="console-main">
        {appearance.transitionLoading && progress && <span role="status" className="jx-visually-hidden">正在切换页面</span>}
        {children}
      </main>
      {appearance.footer && <footer className="jx-console-footer">{footerText}</footer>}
    </div>
    {(!hasHeader || full) && <Button className="jx-restore-button" variant="outline" onClick={restore}
      aria-keyshortcuts={full ? 'Escape' : undefined}
      title={isEnglish ? (full ? 'Restore layout (Esc)' : 'Restore layout') : (full ? '还原布局（Esc）' : '还原布局')} icon={<Minimize size={16} />}>
      {isEnglish ? 'Restore layout' : '还原布局'}{full && <kbd aria-hidden>Esc</kbd>}</Button>}
    {(appearance.prefPosition === 'fixed' || (appearance.prefPosition === 'auto' && !hasHeader)) &&
      <Button variant="primary" className="jx-pref-floating" aria-label="偏好设置" title="偏好设置" onClick={() => setSettings(true)} icon={<Settings size={17} />} />}
    <PreferencesDrawer open={settings} close={() => setSettings(false)} value={appearance} update={change} />
    {profile && <ProfilePreferences initial={profile} value={appearance} session={session} workspace={workspace} close={() => setProfile(null)} update={change}
      lock={() => { setProfile(null); setLockPrompt(true) }} switchWorkspace={() => { setProfile(null); switchWorkspace() }}
      openLogs={() => { setProfile(null); navigate('audit-notify') }} openMessages={() => { setProfile(null); setMessage(true) }}
      vaultSlot={vaultPage ? <vaultPage.Component
        route="vault"
        navigate={(r: string) => { setProfile(null); navigate(r as ConsoleRoute) }}
        onAccessError={onAccessError ?? (() => {})}
      /> : undefined} />}
    <MessageDrawer open={message} close={() => setMessage(false)} openItem={openNotification} onError={onAccessError} />
    {!lockCode && <NotificationToast openItem={openNotification} />}
    {search && <SearchPalette pages={pages} label={pageLabel} favorites={tabs.favorites} close={() => setSearch(false)}
      choose={page => { navigate((tabs.tabs.find(tab => tab.id === page.id)?.route ?? page.routes[0]) as ConsoleRoute); setSearch(false) }} />}
    {lockPrompt && <Modal open title="设置本次锁屏口令" closeLabel="关闭" onClose={() => setLockPrompt(false)}>
      <form className="jx-work-form" onSubmit={event => {
        event.preventDefault()
        const code = String(new FormData(event.currentTarget).get('code') ?? '')
        if (!code.trim()) return
        setLockCode(code); setLockPrompt(false)
      }}>
        <label>锁屏口令<input name="code" type="password" autoComplete="off" minLength={4} required data-modal-autofocus /></label>
        <p>输入至少 4 个字符，用于解锁当前浏览器中的工作区。</p>
        <div className="jx-form-actions"><Button type="submit" variant="primary">锁定工作区</Button></div>
      </form>
    </Modal>}
    {lockCode && <LockScreen name={name} verify={input => {
      if (input !== lockCode) return false
      setLockCode(''); return true
    }} />}
    {appearance.watermark && !lockCode && <Watermark name={name} workspace={enterprise?.configured ? enterprise.shortName : workspace} />}
  </div>
}

function groupIcon(name: string, size = 16) {
  if (name === '收藏菜单') return <Star size={size} />
  if (name === '工作台') return <LayoutDashboard size={size} />
  if (name === '集成中心') return <Layers3 size={size} />
  if (name === '服务管理') return <Boxes size={size} />
  if (name === '系统权限') return <ShieldCheck size={size} />
  if (name === '系统设置') return <Settings size={size} />
  if (name === '企业与认证门户' || name === '工作空间管理') return <AppWindow size={size} />
  if (name === '系统日志与消息') return <FileClock size={size} />
  return <Layers3 size={size} />
}

function SidebarNav({ pages, activePage, contextual, accordion, collapsed, hoverExpand, collapsedTitle, navLink, favorites, isEnglish }: {
  pages: readonly JxPageDescriptor[]; activePage?: JxPageDescriptor; contextual: boolean; accordion: boolean
  collapsed: boolean; hoverExpand: boolean; collapsedTitle: boolean; navLink(page: JxPageDescriptor): ReactNode; favorites: string[]; isEnglish: boolean
}) {
  const groupFor = (page: JxPageDescriptor) => {
    if (contextual && moduleFor(page) === 'integrations') return '集成中心'
    return page.group
  }
  const groupLabel = (name: string) => {
    const code = pages.find(p => groupFor(p) === name)?.appCode
    return isEnglish ? englishGroups[name] ?? (code && englishApps[code]) ?? name : name
  }
  const active = pages.find(page => page.id === activePage?.id) ?? pages[0]
  const group = active ? groupFor(active) : ''
  const [choice, setChoice] = useState<{ active: string; open: string } | null>(null)
  const [closed, setClosed] = useState<string[]>([])
  const [popup, setPopup] = useState<{ name: string; top: number; left: number; pinned: boolean; trigger: HTMLElement } | null>(null)
  const flyout = useRef<HTMLDivElement>(null)
  const popupId = useId()
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const expanded = choice?.active === group ? choice.open : group
  const groups = [...new Set(pages.map(groupFor))]
  const favoritePages = pages.filter(page => favorites.includes(page.id))
  const popupMode = collapsed && !hoverExpand

  useEffect(() => {
    setPopup(null)
    return () => { if (closeTimer.current) clearTimeout(closeTimer.current) }
  }, [popupMode, activePage?.id])

  useEffect(() => {
    if (!popup) return
    function outside(event: Event) {
      const target = event.target as Node
      if (!flyout.current?.contains(target) && !popup?.trigger.contains(target)) setPopup(null)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPopup(null)
        popup?.trigger.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [popup])

  function cancelClose() {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null }
  }
  function scheduleClose() {
    cancelClose()
    if (!popup?.pinned) closeTimer.current = setTimeout(() => setPopup(null), 260)
  }
  function openPopup(name: string, trigger: HTMLElement, count: number, pinned = false) {
    if (!pinned && popup?.pinned) return
    cancelClose()
    const rect = trigger.getBoundingClientRect()
    const left = Math.round((trigger.closest('aside')?.getBoundingClientRect().right || rect.right || 64) + 8)
    // 兼顾左侧树搜索和右侧筛选栏。短窗口优先保证筛选区，再由浮层内部滚动。
    const controls = document.querySelectorAll('#console-main .jx-workspace-view:not([hidden]) :is(.jx-filter-bar, .jx-work-toolbar, .jx-content-toolbar, .jx-search-bar, .jx-plugin-tree-pane input)')
    let safeTop = 0
    for (const control of controls) {
      const bottom = control.getBoundingClientRect().bottom
      if (bottom > 0 && bottom < window.innerHeight * 0.42) safeTop = Math.max(safeTop, bottom + 12)
    }
    const maxTop = window.innerHeight - count * 42 - 28
    const top = Math.max(12, safeTop || Math.min(184, window.innerHeight / 3), Math.min(Math.round(rect.top - 4), maxTop))
    setPopup({ name, top, left, trigger, pinned })
  }

  const sections: { name: string; items: JxPageDescriptor[] }[] = [
    ...(favoritePages.length > 0 ? [{ name: '收藏菜单', items: favoritePages }] : []),
    ...groups.map(name => ({
      name,
      items: pages.filter(page => groupFor(page) === name && !favorites.includes(page.id)),
    })).filter(section => section.items.length > 0),
  ]
  const popupSection = popup ? sections.find(section => section.name === popup.name) : undefined

  if (popupMode) {
    return <>
      <nav aria-label="管理端导航" className="console-navigation jx-collapsed-rail-nav">
        {sections.map(({ name, items }) => {
          const isSingleDirect = items.length === 1 && name === '工作台'
          if (isSingleDirect) {
            return <div className="nav-group jx-collapsed-entry" key={name}>{navLink(items[0]!)}</div>
          }
          const hasActive = items.some(item => item.id === activePage?.id)
          const isOpen = popup?.name === name
          return <div className="nav-group jx-collapsed-entry" key={name}>
            <button type="button" className="jx-collapsed-group-btn"
              data-active={hasActive || undefined} data-open={isOpen || undefined}
              aria-label={groupLabel(name)} title={isOpen ? undefined : groupLabel(name)} aria-controls={isOpen ? popupId : undefined}
              aria-haspopup="true" aria-expanded={isOpen}
              onMouseEnter={e => openPopup(name, e.currentTarget, items.length)}
              onMouseLeave={scheduleClose}
              onClick={e => {
                if (isOpen && popup.pinned) setPopup(null)
                else {
                  openPopup(name, e.currentTarget, items.length, true)
                  if (e.detail === 0) requestAnimationFrame(() => flyout.current?.querySelector('a')?.focus())
                }
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowRight') { e.preventDefault(); e.currentTarget.click() }
              }}>
              {groupIcon(name, 19)}
              {collapsedTitle && <span className="jx-collapsed-group-caption">{groupLabel(name)}</span>}
            </button>
          </div>
        })}
      </nav>
      {popup && popupSection && typeof document !== 'undefined' && createPortal(
        <div ref={flyout} id={popupId} role="region" aria-label={groupLabel(popup.name) + (isEnglish ? ' submenu' : '子菜单')} className="jx-sidebar-popover"
          style={{ top: popup.top, left: popup.left, maxHeight: `calc(100dvh - ${popup.top + 12}px)` }}
          onMouseEnter={cancelClose} onMouseLeave={scheduleClose}>
          <ul className="jx-sidebar-popover-list" onClick={() => setPopup(null)}>
            {popupSection.items.map(page => <li key={page.id}>{navLink(page)}</li>)}
          </ul>
        </div>,
        document.body,
      )}
    </>
  }

  return <nav aria-label="管理端导航" className="console-navigation">
    {favoritePages.length > 0 && <div className="nav-group"><div className="nav-group-label">{groupIcon('收藏菜单', 16)}<span>{groupLabel('收藏菜单')}</span></div>
      <ul className="nav-group-children">{favoritePages.map(page => <li key={page.id}>{navLink(page)}</li>)}</ul></div>}
    {groups.map(name => {
      const items = pages.filter(page => groupFor(page) === name && !favorites.includes(page.id))
      if (!items.length) return null
      const hasActive = items.some(page => page.id === activePage?.id)
      const open = collapsed || groups.length === 1 || (accordion ? expanded === name : !closed.includes(name))
      return <div className="nav-group" key={name}>
        <button type="button" className="nav-group-label" data-active={hasActive || undefined} aria-expanded={open} onClick={() => {
          if (accordion) setChoice({ active: group, open: open ? '' : name })
          else setClosed(previous => open ? [...previous, name] : previous.filter(item => item !== name))
        }} disabled={collapsed || groups.length === 1}>
          {groupIcon(name, 16)}<span>{groupLabel(name)}</span>{groups.length > 1 && <ChevronDown size={14} />}
        </button>
        <ul className="nav-group-children" hidden={!open}>{items.map(page => <li key={page.id}>{navLink(page)}</li>)}</ul>
      </div>
    })}
  </nav>
}

function SearchPalette({ pages, label, favorites, close, choose }: {
  pages: readonly JxPageDescriptor[]; label(page: JxPageDescriptor): string; favorites: string[]
  close(): void; choose(page: JxPageDescriptor): void
}) {
  const [q, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const keyword = q.trim().toLocaleLowerCase()
  const matches = pages.filter(page => [label(page), page.label, page.group, page.id].some(text => text.toLocaleLowerCase().includes(keyword)))
    .sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)))
  return <Modal open title="全局搜索" closeLabel="关闭搜索" onClose={close} className="jx-search-modal">
    <div className="jx-work-form">
      <input aria-label="搜索管理端页面" value={q} data-modal-autofocus placeholder="搜索页面或输入功能名称" onChange={e => { setQuery(e.target.value); setIndex(0) }}
        onKeyDown={e => {
          if (!matches.length) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setIndex((index + matches.length + (e.key === 'ArrowDown' ? 1 : -1)) % matches.length) }
          if (e.key === 'Enter' && matches[index]) { e.preventDefault(); choose(matches[index]!) }
        }} />
      <div className="jx-command-results">{matches.map((page, row) => <button key={page.id} type="button" data-active={row === index} onClick={() => choose(page)}>
        {page.icon()}<span>{label(page)}</span><small>{page.group}</small>
      </button>)}</div>
      {!matches.length && <p>未找到匹配页面</p>}
    </div>
  </Modal>
}

function LockScreen({ name, verify }: { name: string; verify(input: string): boolean }) {
  const [now, setNow] = useState(() => new Date())
  const [error, setError] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(!verify(String(new FormData(event.currentTarget).get('code') ?? '')))
  }
  return <Modal open headless title="工作区已锁定" onClose={() => {}} className="jx-lock-screen">
    <form className="jx-work-form" onSubmit={submit}>
      <time dateTime={now.toISOString()}>{now.toLocaleTimeString('zh-CN', { hour12: false })}</time>
      <p>{now.toLocaleDateString('zh-CN', { dateStyle: 'full' })}</p><h2>{name} · 工作区已锁定</h2>
      <label>锁屏口令<input type="password" name="code" autoComplete="off" required data-modal-autofocus /></label>
      {error && <p role="alert">口令不正确，请重试。</p>}
      <Button type="submit" variant="primary">解锁返回工作区</Button>
    </form>
  </Modal>
}

function Watermark({ name, workspace }: { name: string; workspace: string }) {
  const id = useId()
  return <svg className="jx-watermark" width="100%" height="100%" aria-hidden>
    <defs><pattern id={id} width="280" height="170" patternUnits="userSpaceOnUse">
      <text x="18" y="106" transform="rotate(-22 120 90)">{name} · {workspace}</text>
    </pattern></defs>
    <rect width="100%" height="100%" fill={'url(#' + id + ')'} />
  </svg>
}
