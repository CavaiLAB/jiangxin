import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConnectionSessionChanged, type ConnectionView } from '../shared/index.ts'

interface Props {
  open(signal: AbortSignal): Promise<ConnectionView>
  loading: ReactNode
  error(reason: unknown, retry: () => void): ReactNode
  changed: ReactNode
  onChange?: () => void
  children(view: ConnectionView, invalidate: () => void): ReactNode
}
// 离开页面即销毁确认框、显示数据与在途操作。返回前台时按最新账号重新读取。
export function SessionPage({ open, loading, error, changed, onChange, children }: Props) {
  const active = useRef<AbortController | null>(null)
  const counter = useRef(0)
  const [view, setView] = useState<{ value: ConnectionView; key: number }>()
  const [failure, setFailure] = useState<unknown>(null)
  const [wasChanged, setWasChanged] = useState(false)
  const suspend = useCallback(() => {
    active.current?.abort()
    active.current = null
    setView(undefined)
    setFailure(null)
  }, [])
  const load = useCallback(function loadSession() {
    suspend()
    if (document.visibilityState === 'hidden') return
    const controller = new AbortController()
    active.current = controller
    open(controller.signal).then(value => {
      if (!controller.signal.aborted) setView({ value, key: ++counter.current })
    }, (reason: unknown) => {
      if (controller.signal.aborted) return
      if (reason instanceof ConnectionSessionChanged) {
        setWasChanged(true)
        if (onChange) onChange()
        else loadSession()
      } else setFailure(reason)
    })
  }, [open, suspend, onChange])
  const reload = useCallback(() => {
    suspend()
    if (onChange) onChange()
    else load()
  }, [suspend, onChange, load])
  const invalidate = useCallback(() => { setWasChanged(true); reload() }, [reload])
  useEffect(() => {
    load()
    function resume() { if (!active.current && document.visibilityState !== 'hidden') reload() }
    function visibility() { if (document.visibilityState === 'hidden') suspend(); else resume() }
    function restored(event: PageTransitionEvent) { if (event.persisted) reload() }
    window.addEventListener('blur', suspend)
    window.addEventListener('focus', resume)
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', restored)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active.current?.abort()
      window.removeEventListener('blur', suspend)
      window.removeEventListener('focus', resume)
      window.removeEventListener('pagehide', suspend)
      window.removeEventListener('pageshow', restored)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [load, reload, suspend])
  return <>{wasChanged && <p role="status">{changed}</p>}
    {view ? <div key={view.key}>{children(view.value, invalidate)}</div> : failure ? error(failure, load) : loading}
  </>
}
