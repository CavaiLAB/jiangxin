import { applicationManifests, assignGatewayMenus } from './applications'
import { useCallback, useEffect, useState } from 'react'
import { ConnectorWorkspace } from '@jx/connections/admin'
import { ConnectionSessionChanged } from '@jx/connections/types'
import { isInferenceRoute } from '@jx/compute-inference'
import { ENTERPRISE_UPDATED_EVENT, SYSTEM_SETTINGS_UPDATED_EVENT, type EnterpriseProfile, type SystemSettings } from '@jx/integrations'
import { Boxes, Building2, CircleAlert, ExternalLink, LogOut, RefreshCw, ShieldAlert } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageDescriptor } from '@jx/platform/contracts'
import type { StandaloneHost } from '@jx/platform/standalone'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import type { IdentityApi } from '../../auth/src/lib/api'
import {
  APP_CENTER_UPDATED_EVENT, createApi, RequestError, ssoLaunchUrl,
  type AuthorizedClientApp, type ConsoleAccessStatus, type ConsoleApi, type Session,
} from './api'
import { ConsoleAuthGate, defaultConsoleIdentityApi } from './ConsoleAuthGate'
import { ConsoleShell } from './ConsoleShell'
import { ConsoleWorkspaceSwitchGate } from './ConsoleWorkspacePicker'
import { currentStandaloneApp, useConsoleRoute, workbenchRoutes, type ConsoleRoute } from './console-route'
import { useAppearance } from './appearance'
import { useWorkspaceTabs } from './workspace-tabs'
import { NotificationProvider, useNotifications } from './notifications'
import { renderMenuIcon, WorkbenchContext, type InvitationTarget } from './pages/workbench'
import type { OperationsApi } from './api'

const noOperations: Partial<OperationsApi> = {}

const defaultApi = createApi()
type AccessState = 'loading' | 'failed' | 'forbidden'
type AccessNotice = { mode: AccessState; error?: string }
type Auth =
  | AccessNotice
  | { mode: 'unauthenticated' }
  | { mode: 'client-only'; session: Session; access: ConsoleAccessStatus }
  | { mode: 'ready'; session: Session }

function ClientOnlyAccessGate({
  session,
  access,
  loggingOut,
  logoutError,
  onSwitchWorkspace,
  onLogout,
}: {
  session: Session
  access: ConsoleAccessStatus
  loggingOut: boolean
  logoutError: string
  onSwitchWorkspace(): void
  onLogout(): void
}) {
  const userLabel = session.displayName || session.subject
  const rawApps = Array.isArray(access.authorizedApps) ? access.authorizedApps : []
  const apps = rawApps.length > 0
    ? rawApps
    : [{
      code: 'dsh_client',
      name: 'DSH 客户端',
      kind: 'client' as const,
      icon: 'bi:terminal-fill',
      entryUrl: null,
      description: '面向企业全员默认开放的智能体工作台与桌面协同客户端。',
    }]

  return <main className="jx-client-only-gate">
    <section className="jx-client-only-card" aria-label="仅限平台管理员访问">
      <div className="jx-client-only-head">
        <span className="jx-client-only-badge-icon" aria-hidden><ShieldAlert size={22} /></span>
        <div>
          <h1>仅限平台管理员访问</h1>
          <p>
            当前登录账号 <strong>{userLabel}</strong>
            {access.workspaceName ? <>（{access.workspaceName}）</> : null}
            默认仅开通客户端与业务应用权限，无需登录平台管理后台。
          </p>
        </div>
      </div>

      {logoutError && <p className="jx-work-status" role="alert">{logoutError}</p>}

      <div className="jx-client-only-apps">
        <span className="jx-client-only-apps-title">当前账号已开通的客户端与应用</span>
        {apps.map(app => (
          <div key={app.code} className="jx-client-only-app-row">
            <div className="jx-client-only-app-info">
              <span className="jx-app-card-icon" aria-hidden>{renderMenuIcon(app.icon || 'AppWindow', 18)}</span>
              <div>
                <strong>{app.name}</strong>
                <small>{app.description || '已授权访问该应用客户端'}</small>
              </div>
            </div>
            {app.entryUrl ? (
              <a className="jx-app-launch-link" href={ssoLaunchUrl(app.entryUrl)} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={13} aria-hidden />打开应用
              </a>
            ) : (
              <span className="jx-muted" style={{ fontSize: 12, flex: 'none' }}>请从桌面客户端登录使用</span>
            )}
          </div>
        ))}
      </div>

      <div className="jx-client-only-actions">
        <Button variant="outline" disabled={loggingOut} icon={<Building2 size={14} />} onClick={onSwitchWorkspace}>
          切换工作空间
        </Button>
        <Button variant="primary" disabled={loggingOut} icon={<LogOut size={14} />} onClick={onLogout}>
          {loggingOut ? '正在退出…' : '退出并切换管理员账号'}
        </Button>
      </div>
    </section>
  </main>
}

function StatusPanel({ state, retry, onReauthenticate }: { state: AccessNotice; retry(): void; onReauthenticate(): void }) {
  const headings: Record<AccessState, string> = {
    loading: '正在加载', forbidden: '需要平台管理权限', failed: '暂时无法加载',
  }
  return <section className="console-status" aria-busy={state.mode === 'loading'}>
    {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
    <h1>{headings[state.mode]}</h1>
    {state.error && <p role="alert">{state.error}</p>}
    {state.mode === 'failed' && <Button variant="outline" onClick={retry} icon={<RefreshCw size={14} />}>重试</Button>}
    {state.mode === 'forbidden' && <Button variant="outline" onClick={onReauthenticate}>切换工作空间</Button>}
  </section>
}

function clearSignedOutQuery() {
  const params = new URLSearchParams(location.search)
  if (!params.has('signed-out')) return
  params.delete('signed-out')
  const search = params.toString()
  history.replaceState(null, '', location.pathname + (search ? '?' + search : '') + location.hash)
}

// 早期平台管理端把这两组页面作为内置工作台提供，尚未在企业应用目录建档。
// 仅在旧版平台管理员会话中核对完整目录（含停用项）。新快照、成员或读取失败均不推断授权。
const legacyWorkbenches = ['intelligence_center', 'compute_inference']
async function legacyPlatformApps(api: ConsoleApi, access: ConsoleAccessStatus, signal: AbortSignal): Promise<AuthorizedClientApp[]> {
  if (!access.allowed || !access.hasConsoleMenus || !access.isPlatform || !access.isAdministrator ||
    access.identityRevision !== undefined || access.subject !== undefined ||
    !access.authorizedApps?.some(app => app.code === 'dsh_client') ||
    access.authorizedApps.some(app => legacyWorkbenches.includes(app.code)) ||
    !api.operations?.spaces || !api.operations.apps) return []
  const tenant = (await api.operations.spaces(signal)).items[0]?.tenantId
  if (!tenant || signal.aborted) return []
  const { items } = await api.operations.apps(tenant, signal)
  if (!items.some(app => app.code === 'mainSystem') || items.some(app => legacyWorkbenches.includes(app.code))) return []
  const result: AuthorizedClientApp[] = []
  for (const code of legacyWorkbenches) {
    const app = applicationManifests.get(code)
    if (app) result.push({ code, name: app.name, kind: 'official', icon: app.icon, entryUrl: null,
      description: '', deliveryMode: 'builtin_plugin', openMode: 'embed_menu' })
  }
  return result
}

export function App({
  host,
  api = defaultApi,
  identityApi = defaultConsoleIdentityApi,
}: {
  host: StandaloneHost
  api?: ConsoleApi
  identityApi?: IdentityApi
}) {
  const { route, navigate } = useConsoleRoute()
  const [pages, setPages] = useState(() => host.pages.list())
  const [auth, setAuth] = useState<Auth>({ mode: 'loading' })
  const [attempt, retry] = useState(0)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false)
  const [enterprise, setEnterprise] = useState<EnterpriseProfile | null>(null)
  const [standingEnabled, setStandingEnabled] = useState(true)
  const [systemName, setSystemName] = useState('匠心工业平台')
  const [systemCopyright, setSystemCopyright] = useState('© 2026 匠心工业平台')
  const [consoleAccess, setConsoleAccess] = useState<ConsoleAccessStatus | null>(null)
  const [legacyApps, setLegacyApps] = useState<AuthorizedClientApp[]>([])
  const [liveAppsOverride, setLiveAppsOverride] = useState<AuthorizedClientApp[] | null>(null)
  const loadedRemoteApps = useState(() => new Set<string>())[0]
  const expire = useCallback(() => {
    setSwitchingWorkspace(false)
    setAuth({ mode: 'unauthenticated' })
  }, [])

  useEffect(() => host.pages.subscribe(() => setPages(host.pages.list())), [host.pages])

  useEffect(() => {
    if (auth.mode !== 'ready' || auth.session.tenantId || !api.enterprise) {
      setEnterprise(null)
      return
    }
    const abort = new AbortController()
    void api.enterprise(abort.signal).then(
      next => { if (!abort.signal.aborted) setEnterprise(next) },
      () => { /* 非超管或暂不可读时回退默认品牌 */ },
    )
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<EnterpriseProfile | undefined>).detail
      if (detail) setEnterprise(detail)
    }
    window.addEventListener(ENTERPRISE_UPDATED_EVENT, onUpdated)
    return () => {
      abort.abort()
      window.removeEventListener(ENTERPRISE_UPDATED_EVENT, onUpdated)
    }
  }, [api, auth])

  useEffect(() => {
    if (auth.mode !== 'ready' || auth.session.tenantId || !api.systemSettings) {
      setStandingEnabled(true)
      setSystemName('匠心工业平台')
      setSystemCopyright('© 2026 匠心工业平台')
      return
    }
    const abort = new AbortController()
    void api.systemSettings(abort.signal).then(
      next => {
        if (abort.signal.aborted) return
        setStandingEnabled(next?.basic?.standingSwitch !== false)
        if (next?.basic?.systemName?.trim()) setSystemName(next.basic.systemName.trim())
        if (next?.basic?.copyright?.trim()) setSystemCopyright(next.basic.copyright.trim())
      },
      () => { /* 读取失败时默认展示身份管理与默认平台品牌 */ },
    )
    const onSettingsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<SystemSettings | undefined>).detail
      if (detail?.basic) {
        setStandingEnabled(detail.basic.standingSwitch !== false)
        if (detail.basic.systemName?.trim()) setSystemName(detail.basic.systemName.trim())
        if (detail.basic.copyright?.trim()) setSystemCopyright(detail.basic.copyright.trim())
      }
    }
    window.addEventListener(SYSTEM_SETTINGS_UPDATED_EVENT, onSettingsUpdated)
    return () => {
      abort.abort()
      window.removeEventListener(SYSTEM_SETTINGS_UPDATED_EVENT, onSettingsUpdated)
    }
  }, [api, auth])

  const member = auth.mode === 'ready' && auth.session.kind === 'user' && auth.session.tenantId && auth.session.membershipId
  const [inferencePermissions, setInferencePermissions] = useState<readonly string[]>([])
  useEffect(() => {
    const abort = new AbortController()
    setInferencePermissions([])
    if (auth.mode !== 'ready' || auth.session.tenantId || !api.inference) return
    void api.inference.access(abort.signal).then(
      result => { if (!abort.signal.aborted) setInferencePermissions(result.permissions) },
      () => { if (!abort.signal.aborted) setInferencePermissions([]) },
    )
    return () => abort.abort()
  }, [auth, api.inference])

  const standaloneAppCode = currentStandaloneApp()
  const effectiveApps = (() => {
    const base = Array.isArray(consoleAccess?.authorizedApps) ? consoleAccess.authorizedApps : []
    const supplemental = consoleAccess?.allowed && consoleAccess.isPlatform && consoleAccess.isAdministrator &&
      consoleAccess.hasConsoleMenus && consoleAccess.subject === undefined && consoleAccess.identityRevision === undefined &&
      !base.some(app => legacyWorkbenches.includes(app.code)) &&
      !liveAppsOverride?.some(app => legacyWorkbenches.includes(app.code)) ? legacyApps : []
    if (!liveAppsOverride) return [...base, ...supplemental]
    const byCode = new Map<string, AuthorizedClientApp>()
    for (const item of [...supplemental, ...base]) byCode.set(item.code, item)
    for (const ov of liveAppsOverride) {
      if (consoleAccess && !(consoleAccess.isPlatform && consoleAccess.isAdministrator) && !byCode.has(ov.code)) continue
      if (ov.enabled === false) {
        byCode.delete(ov.code)
      } else {
        const prev = byCode.get(ov.code)
        byCode.set(ov.code, { ...prev, ...ov })
      }
    }
    return [...byCode.values()]
  })()

  useEffect(() => {
    if (auth.mode !== 'ready') return
    let refresh: AbortController | undefined
    const onAppsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tenantId?: string; apps?: AuthorizedClientApp[] } | undefined>).detail
      if (Array.isArray(detail?.apps)) {
        setLiveAppsOverride(detail.apps)
      }
      if (api.consoleAccess) {
        refresh?.abort()
        refresh = new AbortController()
        const signal = refresh.signal
        void api.consoleAccess(signal, detail?.tenantId).then(
          next => {
            if (!signal.aborted && next && Array.isArray(next.authorizedApps)) {
              setConsoleAccess(next)
            }
          },
          () => { /* 忽略后台静默刷新失败，保留乐观更新 */ },
        )
      }
    }
    window.addEventListener(APP_CENTER_UPDATED_EVENT, onAppsUpdated)
    return () => {
      refresh?.abort()
      window.removeEventListener(APP_CENTER_UPDATED_EVENT, onAppsUpdated)
    }
  }, [api, auth.mode])

  useEffect(() => {
    for (const app of effectiveApps) {
      if (app.enabled === false || app.deliveryMode !== 'remote_plugin' || !app.remoteEntry) continue
      if (!app.remoteEntry.startsWith('/remotes/') || loadedRemoteApps.has(app.code)) continue
      loadedRemoteApps.add(app.code)
      void import(/* @vite-ignore */ app.remoteEntry)
        .then(mod => {
          const plugin = mod?.plugin ?? mod?.default
          if (plugin && typeof plugin === 'object') {
            return host.ctx.plugin(plugin)
          }
        })
        .catch(() => {
          loadedRemoteApps.delete(app.code)
        })
    }
  }, [effectiveApps, host.ctx, loadedRemoteApps])

  const hasConsoleMenus = consoleAccess?.hasConsoleMenus !== false
  const standaloneApp = standaloneAppCode
    ? effectiveApps.find(a => a.code === standaloneAppCode) ?? {
        code: standaloneAppCode,
        name: applicationManifests.get(standaloneAppCode)?.name ?? standaloneAppCode,
        kind: 'official' as const,
        icon: applicationManifests.get(standaloneAppCode)?.icon ?? 'bi:app',
        entryUrl: null,
        description: '',
        deliveryMode: 'builtin_plugin' as const,
        openMode: 'new_tab' as const,
      }
    : null

  const assignedPages = assignGatewayMenus(pages, effectiveApps)
  const visiblePages = (() => {
    const list: JxPageDescriptor[] = []
    for (const page of assignedPages) {
      const isSystemPage = !page.appCode || page.appCode === 'mainSystem'
      if (isSystemPage) {
        if (standaloneAppCode) continue
        if (!hasConsoleMenus) continue
        if (
          (member || (page.id !== 'connectors' && page.audience !== 'workspace')) &&
          (standingEnabled || page.id !== 'identities') &&
          (!page.permission || inferencePermissions.includes(page.permission))
        ) {
          list.push(page)
        }
        continue
      }

      const app = effectiveApps.find(a => a.code === page.appCode && a.enabled !== false)
      if (!app && (auth.mode !== 'ready' || auth.session.tenantId || standaloneAppCode !== page.appCode)) continue
      if (standaloneAppCode && standaloneAppCode !== page.appCode) continue
      if (!standaloneAppCode && app?.openMode === 'new_tab' && !page.routes.includes(route)) continue
      if (!member && page.audience === 'workspace') continue
      if (page.permission && !inferencePermissions.includes(page.permission)) continue

      if (legacyApps.some(a => a.code === page.appCode) && page.id.endsWith('-permissions')) continue
      if (app?.menus && app.menus.length > 0 && page.menuCode) {
        const matchedMenu = app.menus.find(m => m.code === page.menuCode)
        if (!matchedMenu || matchedMenu.hidden) continue
        list.push({
          ...page,
          group: app.name,
          label: matchedMenu.name || page.label,
          order: 100 + (matchedMenu.sortOrder ?? page.order),
          icon: matchedMenu.icon ? () => renderMenuIcon(matchedMenu.icon, 16) : page.icon,
        })
      } else {
        list.push({
          ...page,
          group: app?.name ?? page.group,
        })
      }
    }
    return list.sort((a, b) => (a.appCode && a.appCode === b.appCode ? a.order - b.order : 0))
  })()
  const directFallbackPage = (() => {
    const matched = assignedPages.find(page => page.routes.includes(route))
    if (!matched) return undefined
    if (isInferenceRoute(route)) {
      const app = effectiveApps.find(a => a.code === matched.appCode && a.enabled !== false)
      if (app?.menus?.length && matched.menuCode && !app.menus.some(m => m.code === matched.menuCode && !m.hidden)) return undefined
      const appEnabled = consoleAccess === null || app || standaloneAppCode === matched.appCode
      return appEnabled ? matched : undefined
    }
    if (consoleAccess === null && liveAppsOverride === null && matched.appCode && matched.appCode !== 'mainSystem') {
      return matched
    }
    return undefined
  })()
  const activePage = visiblePages.find(page => page.routes.includes(route)) ?? directFallbackPage ?? visiblePages[0]
  const handleAccessError = useCallback((error: unknown) => {
    if (error instanceof ConnectionSessionChanged) { setAuth({ mode: 'loading' }); retry(n => n + 1) }
    else if (error instanceof RequestError && error.status === 401) expire()
  }, [expire])
  const handlePageNavigate = useCallback((next: string) => {
    navigate(next as ConsoleRoute)
  }, [navigate])

  useEffect(() => {
    const abort = new AbortController()
    setLegacyApps([])
    setLiveAppsOverride(null)
    setConsoleAccess(null)
    if (new URLSearchParams(location.search).has('signed-out')) {
      setAuth({ mode: 'unauthenticated' })
    } else {
      setAuth({ mode: 'loading' })
      api.session(abort.signal).then(async session => {
        if (abort.signal.aborted) return
        if (api.consoleAccess) {
          try {
            const access = await api.consoleAccess(abort.signal)
            if (abort.signal.aborted) return
            if (access && access.allowed === false) {
              setConsoleAccess(access)
              setAuth({ mode: 'client-only', session, access })
              return
            }
            if (access && typeof access === 'object') {
              setConsoleAccess(access)
              if (!session.tenantId) {
                const legacy = await legacyPlatformApps(api, access, abort.signal)
                if (abort.signal.aborted) return
                setLegacyApps(legacy)
              }
            }
          } catch (accessErr) {
            if (abort.signal.aborted) return
            if (accessErr instanceof RequestError && accessErr.status === 401) {
              setAuth({ mode: 'unauthenticated' })
              return
            }
            /* 测试桩未实现 console-access 或旧服务端未升级时回退标准会话准入，由具体业务接口继续鉴权 */
          }
        }
        setAuth({ mode: 'ready', session })
      }).catch(error => {
        if (abort.signal.aborted) return
        if (error instanceof RequestError && error.status === 401) { setAuth({ mode: 'unauthenticated' }); return }
        setAuth({ mode: error instanceof RequestError && error.status === 403 ? 'forbidden' : 'failed', error: '无法读取管理端会话，请重试。' })
      })
    }
    function restore(event: PageTransitionEvent) { if (event.persisted) retry(n => n + 1) }
    window.addEventListener('pageshow', restore)
    return () => { abort.abort(); window.removeEventListener('pageshow', restore) }
  }, [api, attempt])

  async function logout() {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError('')
    try {
      await api.logout()
      setSwitchingWorkspace(false)
      setAuth({ mode: 'unauthenticated' })
    } catch (error) {
      if (error instanceof RequestError && error.status === 401) expire()
      else setLogoutError('退出未完成，请重试。')
    } finally { setLoggingOut(false) }
  }

  const handleAuthenticated = useCallback(() => {
    clearSignedOutQuery()
    setSwitchingWorkspace(false)
    setAuth({ mode: 'loading' })
    retry(n => n + 1)
  }, [])

  if (auth.mode === 'unauthenticated') {
    return <ConsoleAuthGate host={host} identityApi={identityApi} onAuthenticated={handleAuthenticated} />
  }
  if (switchingWorkspace && (auth.mode === 'ready' || auth.mode === 'client-only')) {
    return (
      <ConsoleWorkspaceSwitchGate
        identityApi={identityApi}
        session={auth.session}
        enterprise={enterprise}
        onSwitched={handleAuthenticated}
        onCancel={() => setSwitchingWorkspace(false)}
        onSwitchAccount={() => void logout()}
        onSessionExpired={expire}
      />
    )
  }
  if (auth.mode === 'client-only') {
    return (
      <ClientOnlyAccessGate
        session={auth.session}
        access={auth.access}
        loggingOut={loggingOut}
        logoutError={logoutError}
        onSwitchWorkspace={() => setSwitchingWorkspace(true)}
        onLogout={() => void logout()}
      />
    )
  }
  if (auth.mode !== 'ready') {
    return <main className="console-gate"><StatusPanel state={auth} retry={() => retry(n => n + 1)} onReauthenticate={() => void logout()} /></main>
  }
  const storageKey = JSON.stringify([auth.session.subject, auth.session.tenantId ?? '', auth.session.membershipId ?? ''])
  return <NotificationProvider key={storageKey} api={api.operations ?? noOperations} onError={handleAccessError}>
    <AdminWorkspace storageKey={storageKey} pages={visiblePages} activePage={activePage} route={route} navigate={navigate}
      navigatePage={handlePageNavigate} session={auth.session} api={api} enterprise={enterprise} systemName={systemName} systemCopyright={systemCopyright}
      workspaceName={consoleAccess?.workspaceName} installedApps={effectiveApps} standaloneApp={standaloneApp} hasConsoleMenus={hasConsoleMenus}
      onAccessError={handleAccessError} logoutError={logoutError} loggingOut={loggingOut} logout={() => void logout()}
      switchWorkspace={() => setSwitchingWorkspace(true)} />
  </NotificationProvider>
}

function AdminWorkspace({ storageKey, pages, activePage, route, navigate, navigatePage, session, api, enterprise, systemName, systemCopyright,
  workspaceName, installedApps, standaloneApp, hasConsoleMenus, onAccessError,
  logoutError, loggingOut, logout, switchWorkspace }: {
  storageKey: string; pages: readonly JxPageDescriptor[]; activePage?: JxPageDescriptor
  route: ConsoleRoute; navigate: ReturnType<typeof useConsoleRoute>['navigate']; navigatePage(route: string): void
  session: Session; api: ConsoleApi; enterprise: EnterpriseProfile | null; systemName: string; systemCopyright: string
  workspaceName?: string | null; installedApps: readonly AuthorizedClientApp[]; standaloneApp: AuthorizedClientApp | null; hasConsoleMenus: boolean
  onAccessError(error: unknown): void
  logoutError: string; loggingOut: boolean; logout(): void; switchWorkspace(): void
}) {
  const { appearance, change } = useAppearance()
  const feed = useNotifications()
  const [tenantId, selectTenant] = useState('')
  const [spaceVersion, setSpaceVersion] = useState(0)
  const [invitationTarget, setInvitationTarget] = useState<InvitationTarget | null>(null)
  const [focusedAppCode, setFocusedAppCode] = useState('')
  const refreshSpaces = useCallback(() => setSpaceVersion(value => value + 1), [])
  const outsideNavigation = activePage && !pages.some(page => page.id === activePage.id)
  const tabs = useWorkspaceTabs({ storageKey: standaloneApp ? storageKey + ':app:' + standaloneApp.code : storageKey, pages, active: outsideNavigation ? undefined : activePage, route, preferences: appearance, navigate })
  return <ConsoleShell pages={pages} activePage={activePage} activeRoute={route} navigate={navigate}
    session={session} api={api} enterprise={enterprise} systemName={systemName} systemCopyright={systemCopyright}
    workspaceName={workspaceName} installedApps={installedApps} standaloneApp={standaloneApp} hasConsoleMenus={hasConsoleMenus}
    loggingOut={loggingOut} logout={logout} switchWorkspace={switchWorkspace}
    appearance={appearance} change={change} tabs={tabs} onAccessError={onAccessError}>
    {logoutError && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{logoutError}</NoticeDescription></Notice>}
    <ConnectorWorkspace.Provider value={session}>
      {outsideNavigation && activePage &&
        <activePage.Component route={route} navigate={navigatePage} onAccessError={onAccessError} />}
      {pages.map(page => {
        const active = page.id === activePage?.id
        const tab = tabs.tabs.find(item => item.id === page.id)
        if (!active && (!appearance.keepAlive || !tab || !tabs.mounted.includes(page.id))) return null
        const saved = tab?.route ?? page.routes[0]
        const pageRoute = active && page.routes.includes(route) ? route : saved
        const workbench = workbenchRoutes.some(id => id === page.id) || Boolean(page.appCode && page.appCode !== 'mainSystem')
        return <div id={'workspace-panel-' + page.id} key={page.id} role={appearance.tabsVisible ? 'tabpanel' : undefined}
          aria-labelledby={appearance.tabsVisible ? 'workspace-tab-' + page.id : undefined} hidden={!active}
          className={workbench ? 'jx-workspace-view jx-workbench-view' : 'jx-workspace-view'}>
          <WorkbenchContext.Provider value={{
            session, active, locale: appearance.locale, tenantId, selectTenant, spaceVersion, refreshSpaces,
            invitationTarget, setInvitationTarget, focusedAppCode, setFocusedAppCode,
            authorizedApps: installedApps,
            notificationSequence: feed?.sequence ?? 0,
          }}>
            <page.Component key={tabs.generation[page.id] ?? 0} route={pageRoute} navigate={navigatePage} onAccessError={onAccessError} />
          </WorkbenchContext.Provider>
        </div>
      })}
    </ConnectorWorkspace.Provider>
  </ConsoleShell>
}
