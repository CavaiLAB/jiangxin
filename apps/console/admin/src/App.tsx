import { useCallback, useEffect, useState } from 'react'
import { ConnectorWorkspace } from '@jx/connections/admin'
import { ConnectionSessionChanged } from '@jx/connections/types'
import { isInferenceRoute } from '@jx/inference'
import { ENTERPRISE_UPDATED_EVENT, type EnterpriseProfile } from '@jx/integrations'
import { Boxes, CircleAlert, RefreshCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageDescriptor } from '@jx/platform/contracts'
import type { StandaloneHost } from '@jx/platform/standalone'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import type { IdentityApi } from '../../auth/src/lib/api'
import { createApi, RequestError, type ConsoleApi, type Session } from './api'
import { ConsoleAuthGate, defaultConsoleIdentityApi } from './ConsoleAuthGate'
import { ConsoleShell } from './ConsoleShell'
import { ConsoleWorkspaceSwitchGate } from './ConsoleWorkspacePicker'
import { useConsoleRoute, workbenchRoutes, type ConsoleRoute } from './console-route'
import { useAppearance } from './appearance'
import { useWorkspaceTabs } from './workspace-tabs'
import { NotificationProvider } from './notifications'
import { WorkbenchContext, type InvitationTarget } from './pages/workbench'
import type { OperationsApi } from './api'

const noOperations: Partial<OperationsApi> = {}

const defaultApi = createApi()
type AccessState = 'loading' | 'failed' | 'forbidden'
type AccessNotice = { mode: AccessState; error?: string }
type Auth = AccessNotice | { mode: 'unauthenticated' } | { mode: 'ready'; session: Session }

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

  const visiblePages = pages.filter(page => (member || (page.id !== 'connectors' && page.audience !== 'workspace')) &&
    (!page.permission || inferencePermissions.includes(page.permission)))
  const directInferencePage = isInferenceRoute(route) ? pages.find(page => page.routes.includes(route)) : undefined
  const activePage = visiblePages.find(page => page.routes.includes(route)) ?? directInferencePage ?? visiblePages[0]
  const handleAccessError = useCallback((error: unknown) => {
    if (error instanceof ConnectionSessionChanged) { setAuth({ mode: 'loading' }); retry(n => n + 1) }
    else if (error instanceof RequestError && error.status === 401) expire()
  }, [expire])
  const handlePageNavigate = useCallback((next: string) => {
    navigate(next as ConsoleRoute)
  }, [navigate])

  useEffect(() => {
    const abort = new AbortController()
    if (new URLSearchParams(location.search).has('signed-out')) {
      setAuth({ mode: 'unauthenticated' })
    } else {
      setAuth({ mode: 'loading' })
      api.session(abort.signal).then(session => {
        if (!abort.signal.aborted) setAuth({ mode: 'ready', session })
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
  if (auth.mode !== 'ready') {
    return <main className="console-gate"><StatusPanel state={auth} retry={() => retry(n => n + 1)} onReauthenticate={() => void logout()} /></main>
  }
  if (switchingWorkspace) {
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
  const storageKey = JSON.stringify([auth.session.subject, auth.session.tenantId ?? '', auth.session.membershipId ?? ''])
  return <NotificationProvider key={storageKey} api={api.operations ?? noOperations} onError={handleAccessError}>
    <AdminWorkspace storageKey={storageKey} pages={visiblePages} activePage={activePage} route={route} navigate={navigate}
      navigatePage={handlePageNavigate} session={auth.session} enterprise={enterprise} onAccessError={handleAccessError}
      logoutError={logoutError} loggingOut={loggingOut} logout={() => void logout()} switchWorkspace={() => setSwitchingWorkspace(true)} />
  </NotificationProvider>
}

function AdminWorkspace({ storageKey, pages, activePage, route, navigate, navigatePage, session, enterprise, onAccessError,
  logoutError, loggingOut, logout, switchWorkspace }: {
  storageKey: string; pages: readonly JxPageDescriptor[]; activePage?: JxPageDescriptor
  route: ConsoleRoute; navigate: ReturnType<typeof useConsoleRoute>['navigate']; navigatePage(route: string): void
  session: Session; enterprise: EnterpriseProfile | null; onAccessError(error: unknown): void
  logoutError: string; loggingOut: boolean; logout(): void; switchWorkspace(): void
}) {
  const { appearance, change } = useAppearance()
  const [tenantId, selectTenant] = useState('')
  const [spaceVersion, setSpaceVersion] = useState(0)
  const [invitationTarget, setInvitationTarget] = useState<InvitationTarget | null>(null)
  const refreshSpaces = useCallback(() => setSpaceVersion(value => value + 1), [])
  const outsideNavigation = activePage && !pages.some(page => page.id === activePage.id)
  const tabs = useWorkspaceTabs({ storageKey, pages, active: outsideNavigation ? undefined : activePage, route, preferences: appearance, navigate })
  return <ConsoleShell pages={pages} activePage={activePage} activeRoute={route} navigate={navigate}
    session={session} enterprise={enterprise} loggingOut={loggingOut} logout={logout} switchWorkspace={switchWorkspace}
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
        const workbench = workbenchRoutes.some(id => id === page.id)
        return <div id={'workspace-panel-' + page.id} key={page.id} role={appearance.tabsVisible ? 'tabpanel' : undefined}
          aria-labelledby={appearance.tabsVisible ? 'workspace-tab-' + page.id : undefined} hidden={!active}
          className={workbench ? 'jx-workspace-view jx-workbench-view' : 'jx-workspace-view'}>
          <WorkbenchContext.Provider value={{ session, active, tenantId, selectTenant, spaceVersion, refreshSpaces, invitationTarget, setInvitationTarget }}>
            <page.Component key={tabs.generation[page.id] ?? 0} route={pageRoute} navigate={navigatePage} onAccessError={onAccessError} />
          </WorkbenchContext.Provider>
        </div>
      })}
    </ConnectorWorkspace.Provider>
  </ConsoleShell>
}
