import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { Boxes, CircleAlert, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription, Button, Spinner, buttonVariants } from '@jx/ui-kit/standalone'
import { createApi, message, RequestError, type Catalog, type ConsoleApi, type Session } from './api'
import { ConsoleShell } from './ConsoleShell'
import { signInPath, useConsoleRoute, type ConsoleRoute } from './console-route'
import { IntegrationCenter, integrationError } from './integration-center'
import type { Integrations } from './integration-types'
import type { PageProps } from './model-page'

const defaultApi = createApi()
type AccessState = 'loading' | 'signed-out' | 'failed' | 'forbidden' | 'expired'
type Notice = { mode: AccessState; error?: string }
type Auth = Notice | { mode: 'ready'; session: Session }
type ModuleState = Notice | { mode: 'models'; catalog: Catalog } | { mode: 'integrations'; data: Integrations }

function StatusPanel({ state, retry }: { state: Notice; retry(): void }) {
  const headings: Record<AccessState, string> = {
    loading: '正在加载', 'signed-out': '已退出登录', forbidden: '需要平台管理权限', expired: '请重新登录', failed: '暂时无法加载',
  }
  return <section className="console-status" aria-busy={state.mode === 'loading'}>
    {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
    <h1>{headings[state.mode]}</h1>
    {state.error && <p role="alert">{state.error}</p>}
    {state.mode === 'failed' && <Button variant="outline" onClick={retry}><RefreshCw />重试</Button>}
    {(state.mode === 'signed-out' || state.mode === 'expired') && <a className={buttonVariants()} href={signInPath()}>登录管理端</a>}
    {state.mode === 'forbidden' && <a className={buttonVariants({ variant: 'outline' })} href={signInPath(true)}>切换工作空间</a>}
  </section>
}

function ConsoleModule({ api, Page, route, navigate, expire }: {
  api: ConsoleApi; Page: ComponentType<PageProps>; route: ConsoleRoute; navigate(route: ConsoleRoute): void; expire(): void
}) {
  const section = route === 'models' ? 'models' : 'integrations'
  const [state, setState] = useState<ModuleState>({ mode: 'loading' })
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    async function load() {
      setState({ mode: 'loading' })
      try {
        const result = section === 'models'
          ? { mode: section, catalog: await api.catalog(abort.signal) } as const
          : { mode: section, data: await api.integrations(abort.signal) } as const
        if (!abort.signal.aborted) setState(result)
      } catch (error) {
        if (abort.signal.aborted) return
        if (error instanceof RequestError && error.status === 401) { expire(); return }
        const forbidden = error instanceof RequestError && error.status === 403
        setState({ mode: forbidden ? 'forbidden' : 'failed', error: section === 'models' ? message(error) : integrationError(error) })
      }
    }
    void load()
    return () => abort.abort()
  }, [api, section, attempt, expire])

  function onAccessError(error: unknown) {
    if (!(error instanceof RequestError)) return
    if (error.status === 401) expire()
    if (error.status === 403) setState({ mode: 'forbidden', error: message(error) })
  }
  if (state.mode === 'models') return <Page api={api} catalog={state.catalog}
    onCatalog={catalog => setState({ mode: 'models', catalog })} onAccessError={onAccessError} />
  if (state.mode === 'integrations' && route !== 'models') return <IntegrationCenter api={api} data={state.data} tab={route}
    onTabChange={navigate} onChange={data => setState({ mode: 'integrations', data })} onAccessError={onAccessError} />
  return <StatusPanel state={state.mode === 'integrations' ? { mode: 'loading' } : state} retry={() => retry(n => n + 1)} />
}

export function App({ Page, api = defaultApi }: { Page: ComponentType<PageProps>; api?: ConsoleApi }) {
  const { route, navigate } = useConsoleRoute()
  const section = route === 'models' ? 'models' : 'integrations'
  const [auth, setAuth] = useState<Auth>({ mode: 'loading' })
  const [attempt, retry] = useState(0)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const expire = useCallback(() => setAuth({ mode: 'expired' }), [])

  useEffect(() => {
    document.title = (section === 'models' ? '模型服务' : '集成中心') + ' · 匠心管理端'
  }, [section])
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
  return <ConsoleShell route={route} navigate={navigate} session={auth.session} loggingOut={loggingOut} logout={() => void logout()}>
    {logoutError && <Alert variant="danger"><CircleAlert /><AlertDescription>{logoutError}</AlertDescription></Alert>}
    <ConsoleModule key={section} Page={Page} api={api} route={route} navigate={navigate} expire={expire} />
  </ConsoleShell>
}
