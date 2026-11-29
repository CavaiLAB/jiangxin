import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { Boxes, CircleAlert, CircleUserRound, LogOut, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription, Button, Spinner, buttonVariants } from '@jx/ui-kit/standalone'
import brand from '../../../brand/source/icon-192.png'
import { createApi, loginUrl, message, RequestError, type Catalog, type Session } from './api'
import type { PageProps } from './model-page'

const api = createApi()
type State = { mode: 'loading' | 'signed-out' | 'failed' | 'forbidden' | 'expired'; error?: string; session?: Session } |
  { mode: 'ready'; session: Session; catalog: Catalog }

export function App({ Page }: { Page: ComponentType<PageProps> }) {
  const [state, setState] = useState<State>({ mode: 'loading' })
  const [busy, setBusy] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const load = useCallback(async () => {
    setState({ mode: 'loading' })
    let session: Session | undefined
    try {
      session = await api.session()
      const catalog = await api.catalog()
      setState({ mode: 'ready', session, catalog })
    } catch (e) {
      if (e instanceof RequestError && e.status === 401 && !session) { location.replace(loginUrl); return }
      const mode = e instanceof RequestError && e.status === 403 ? 'forbidden' : e instanceof RequestError && e.status === 401 ? 'expired' : 'failed'
      setState({ mode, error: message(e), session })
    }
  }, [])
  useEffect(() => {
    if (new URLSearchParams(location.search).has('signed-out')) setState({ mode: 'signed-out' })
    else void load()
    function restore(event: PageTransitionEvent) { if (event.persisted) void load() }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [load])
  async function logout() {
    setBusy(true); setLogoutError('')
    try { const target = await api.logout(); setState({ mode: 'signed-out' }); location.replace(target) }
    catch (e) { setLogoutError(message(e)) }
    finally { setBusy(false) }
  }
  function requireLogin(e: unknown) {
    if (e instanceof RequestError && [401, 403].includes(e.status)) {
      setState({ mode: e.status === 403 ? 'forbidden' : 'expired', error: message(e), session: state.session })
    }
  }
  return <div className="min-h-dvh bg-sunken">
    <header className="border-b border-panel-border bg-panel text-panel-foreground">
      <div className="mx-auto flex h-16 max-w-[90rem] items-center justify-between gap-3 px-4 sm:px-8 lg:px-12">
        <a href="/admin/" aria-label="匠心管理端首页" className="flex shrink-0 items-center gap-3 rounded-sm focus-visible:outline-panel-foreground">
          <img src={brand} alt="" className="size-9 rounded-md bg-surface object-contain" />
          <strong className="text-lg font-semibold tracking-wide">匠心</strong>
          <span aria-hidden="true" className="h-4 w-px bg-panel-muted/40" />
          <span className="text-sm text-panel-muted">管理端</span>
        </a>
        {state.session && <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <CircleUserRound className="size-4 shrink-0 text-panel-muted" aria-hidden="true" />
          <span className="truncate text-sm">{state.session.displayName || state.session.subject}</span>
          <Button size="icon-sm" variant="ghost" className="text-panel-muted hover:not-disabled:not-aria-disabled:bg-panel-border hover:text-panel-foreground focus-visible:outline-panel-foreground"
            aria-label="退出登录" title="退出登录" onClick={() => void logout()} disabled={busy}><LogOut /></Button>
        </div>}
      </div>
    </header>
    <main id="model-services" className="mx-auto max-w-[90rem] px-4 py-7 sm:px-8 sm:py-10 lg:px-12">
      {logoutError && <Alert variant="danger" className="mb-4"><CircleAlert /><AlertDescription>{logoutError}</AlertDescription></Alert>}
      {state.mode === 'ready'
        ? <Page api={api} catalog={state.catalog} onCatalog={catalog => setState(previous => previous.mode === 'ready' ? { ...previous, catalog } : previous)} onAccessError={requireLogin} />
        : <section className="mx-auto mt-12 flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center shadow-xs">
            <div className="grid size-12 place-items-center rounded-lg bg-muted text-muted-foreground">{state.mode === 'loading' ? <Spinner /> : <Boxes size={24} />}</div>
            <h1 className="text-xl font-semibold">{({ loading: '正在读取管理端', 'signed-out': '已退出登录', forbidden: '需要平台管理权限', expired: '请重新登录', failed: '管理端暂时无法打开' })[state.mode]}</h1>
            {state.error && <p role="alert" className="text-muted-foreground">{state.error}</p>}
            {state.mode === 'failed' && <Button variant="outline" onClick={() => void load()}><RefreshCw size={16} />重试</Button>}
            {(state.mode === 'signed-out' || state.mode === 'expired') && <a className={buttonVariants()} href={loginUrl}>登录管理端</a>}
            {state.mode === 'forbidden' && <a className={buttonVariants({ variant: 'outline' })} href="/">返回平台入口</a>}
          </section>}
    </main>
  </div>
}
