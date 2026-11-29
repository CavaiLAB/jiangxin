import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { Boxes, LogOut, RefreshCw, ServerCog } from 'lucide-react'
import { Button, Spinner } from '@jx/ui-kit/standalone'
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
  return <div className="console-layout">
    <aside className="rail"><div className="brand"><img src={brand} alt="" /><strong>匠心</strong><span>管理端</span></div>
      {state.mode === 'ready' && <nav aria-label="平台管理"><a href="#model-services" aria-current="page"><ServerCog size={18}/>模型服务</a></nav>}
      {state.session && <div className="account"><div className="account-name"><span>当前账号</span><strong>{state.session.displayName || state.session.subject}</strong></div>
        <button className="signout" aria-label="退出登录" title="退出登录" onClick={() => void logout()} disabled={busy}><LogOut size={18}/></button></div>}
    </aside>
    <main id="model-services">
      {logoutError && <p className="notice error" role="alert">{logoutError}</p>}
      {state.mode === 'ready' ? <Page api={api} catalog={state.catalog} onCatalog={catalog => setState(previous => previous.mode === 'ready' ? { ...previous, catalog } : previous)} onAccessError={requireLogin}/> :
        <section className="gate"><div className="gate-icon">{state.mode === 'loading' ? <Spinner/> : <Boxes size={26}/>}</div>
          <h1>{({ loading: '正在读取管理端', 'signed-out': '已退出登录', forbidden: '需要平台管理权限', expired: '请重新登录', failed: '管理端暂时无法打开' })[state.mode]}</h1>
          {state.error && <p role="alert">{state.error}</p>}
          {state.mode === 'failed' && <Button variant="outline" onClick={() => void load()}><RefreshCw size={16}/>重试</Button>}
          {(state.mode === 'signed-out' || state.mode === 'expired') && <a className="primary-link" href={loginUrl}>登录管理端</a>}
          {state.mode === 'forbidden' && <a className="primary-link" href="/">返回平台入口</a>}
        </section>}
    </main>
  </div>
}
