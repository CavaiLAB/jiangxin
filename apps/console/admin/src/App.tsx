import { useCallback, useEffect, useState } from 'react'
import { ConnectorWorkspace } from '@jx/connections/admin'
import { ConnectionSessionChanged } from '@jx/connections/types'
import { Boxes, CircleAlert, RefreshCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { StandaloneHost } from '@jx/platform/standalone'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { createApi, RequestError, type ConsoleApi, type Session } from './api'
import { ConsoleShell } from './ConsoleShell'
import { signInPath, useConsoleRoute, type ConsoleRoute } from './console-route'

const defaultApi = createApi()
type AccessState = 'loading' | 'signed-out' | 'failed' | 'forbidden' | 'expired'
type AccessNotice = { mode: AccessState; error?: string }
type Auth = AccessNotice | { mode: 'ready'; session: Session }

function StatusPanel({ state, retry }: { state: AccessNotice; retry(): void }) {
  const headings: Record<AccessState, string> = {
    loading: '正在加载', 'signed-out': '已退出登录', forbidden: '需要平台管理权限', expired: '请重新登录', failed: '暂时无法加载',
  }
  return <section className="console-status" aria-busy={state.mode === 'loading'}>
    {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
    <h1>{headings[state.mode]}</h1>
    {state.error && <p role="alert">{state.error}</p>}
    {state.mode === 'failed' && <Button variant="outline" onClick={retry} icon={<RefreshCw size={14} />}>重试</Button>}
    {(state.mode === 'signed-out' || state.mode === 'expired') && <a className="console-action-link primary" href={signInPath()}>登录管理端</a>}
    {state.mode === 'forbidden' && <a className="console-action-link outline" href={signInPath(true)}>切换工作空间</a>}
  </section>
}

export function App({ host, api = defaultApi }: { host: StandaloneHost; api?: ConsoleApi }) {
  const { route, navigate } = useConsoleRoute()
  const [pages, setPages] = useState(() => host.pages.list())
  const [auth, setAuth] = useState<Auth>({ mode: 'loading' })
  const [attempt, retry] = useState(0)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const expire = useCallback(() => setAuth({ mode: 'expired' }), [])

  useEffect(() => host.pages.subscribe(() => setPages(host.pages.list())), [host.pages])

  const member = auth.mode === 'ready' && auth.session.kind === 'user' && auth.session.tenantId && auth.session.membershipId
  const visiblePages = member ? pages : pages.filter(p => p.id !== 'connectors')
  const activePage = visiblePages.find(p => p.routes.includes(route)) ?? visiblePages[0]
  const handleAccessError = useCallback((error: unknown) => {
    if (error instanceof ConnectionSessionChanged) { setAuth({ mode: 'loading' }); retry(n => n + 1) }
    else if (error instanceof RequestError && error.status === 401) expire()
  }, [expire])
  const handlePageNavigate = useCallback((next: string) => {
    navigate(next as ConsoleRoute)
  }, [navigate])

  useEffect(() => {
    document.title = (activePage?.label ?? '管理端') + ' · 匠心管理端'
  }, [activePage?.label])

  useEffect(() => {
    const abort = new AbortController()
    if (new URLSearchParams(location.search).has('signed-out')) setAuth({ mode: 'signed-out' })
    else {
      setAuth({ mode: 'loading' })
      api.session(abort.signal).then(session => {
        if (!abort.signal.aborted) setAuth({ mode: 'ready', session })
      }).catch(error => {
        if (abort.signal.aborted) return
        if (error instanceof RequestError && error.status === 401) { location.replace(signInPath()); return }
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
      const target = await api.logout()
      setAuth({ mode: 'signed-out' })
      location.replace(target)
    } catch (error) {
      if (error instanceof RequestError && error.status === 401) expire()
      else setLogoutError('退出未完成，请重试。')
    } finally { setLoggingOut(false) }
  }

  if (auth.mode !== 'ready') return <main className="console-gate"><StatusPanel state={auth} retry={() => retry(n => n + 1)} /></main>
  const PageComponent = activePage?.Component
  return <ConsoleShell pages={visiblePages} activePage={activePage} navigate={navigate} session={auth.session} loggingOut={loggingOut} logout={() => void logout()}>
    {logoutError && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{logoutError}</NoticeDescription></Notice>}
    {PageComponent && <ConnectorWorkspace.Provider value={auth.session}><PageComponent key={activePage.id} route={route} navigate={handlePageNavigate} onAccessError={handleAccessError} /></ConnectorWorkspace.Provider>}
  </ConsoleShell>
}
