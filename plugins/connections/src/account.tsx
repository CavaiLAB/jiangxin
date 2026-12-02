import type { Context } from '@deepseek-ai/cordis'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { useEffect, useRef, useState } from 'react'
import { accountMessages, connectionMessage, type AccountMessage } from './account-messages.ts'
import { usageByConnector, type AccountConnectionsApi, type MemberConnection, type UsageReport } from './types.ts'

export interface AccountPanelProps {
  api: AccountConnectionsApi
  locale: keyof typeof accountMessages
  flow: string | null
  insufficientScope: boolean
  begin(id: string, signal: AbortSignal): Promise<void>
  errorInfo(error: unknown): { code: string | null; status?: number }
}
interface Feedback { message: AccountMessage; error?: boolean; name?: string }
interface AccountData { items: MemberConnection[]; usage: UsageReport }

function AccountPanel({ api, locale, flow, insufficientScope, begin, errorInfo }: AccountPanelProps) {
  const t = accountMessages[locale]
  const [data, setData] = useState<AccountData>()
  const [loadError, setLoadError] = useState<AccountMessage>()
  const [notice, setNotice] = useState<Feedback>()
  const [attempt, refresh] = useState(0)
  const [pendingFlow, setPendingFlow] = useState(!!flow)
  const [confirmId, setConfirmId] = useState<string>()
  const [busy, setBusy] = useState(false)
  const write = useRef<AbortController | null>(null)
  const denied = useRef(false)
  const confirmTrigger = useRef<HTMLButtonElement | null>(null)
  function expire() {
    denied.current = true
    setData(undefined)
    setConfirmId(undefined)
    setNotice(undefined)
    setLoadError('session')
    setPendingFlow(false)
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    denied.current = false
    setLoadError(undefined)
    setData(undefined)
    Promise.all([api.myConnections(signal), api.myConnectionUsage(signal)]).then(([connections, usage]) => {
      if (!signal.aborted && !denied.current) setData({ items: connections.items, usage })
    }, (error: unknown) => {
      if (signal.aborted || denied.current) return
      const { code, status } = errorInfo(error)
      if (status === 401) expire()
      else setLoadError(code ? connectionMessage(code, status) : 'loadFailed')
    })
    return () => controller.abort()
  }, [api, errorInfo, attempt])
  useEffect(() => {
    if (!flow) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const result = await api.connectionFlow(flow, signal)
        if (signal.aborted || denied.current) return
        if (result.status === 'pending') { timer = setTimeout(poll, 1500); return }
        setPendingFlow(false)
        const completed = result.status === 'completed'
        setNotice({ name: result.connector.display_name, message: completed ? 'done' : connectionMessage(result.error?.code ?? null), error: !completed })
        if (completed) refresh(n => n + 1)
      } catch (error) {
        if (signal.aborted || denied.current) return
        const { code, status } = errorInfo(error)
        setPendingFlow(false)
        if (status === 401) expire()
        else setNotice({ message: connectionMessage(code, status), error: true })
      }
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [api, errorInfo, flow])
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', restore)
    return () => { write.current?.abort(); window.removeEventListener('pageshow', restore) }
  }, [])
  async function act(id: string, disconnect: boolean) {
    if (write.current) return
    const controller = new AbortController()
    write.current = controller
    setBusy(true)
    setNotice(undefined)
    try {
      if (disconnect) {
        const result = await api.disconnectConnection(id, controller.signal)
        if (controller.signal.aborted || denied.current) return
        setConfirmId(undefined)
        setNotice({ message: result.upstream_revocation === 'revoked' ? 'disconnected' : 'revokeAtService' })
        refresh(n => n + 1)
      } else await begin(id, controller.signal)
    } catch (error) {
      if (controller.signal.aborted || denied.current) return
      const { code, status } = errorInfo(error)
      if (status === 401) expire()
      else setNotice({ message: connectionMessage(code, status), error: true })
    } finally {
      write.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const byId = new Map(data?.items.map(item => [item.connector.id, item.connector.display_name]))
  const totals = data ? [...usageByConnector(data.usage)] : []
  return <div className="jx-connections jx-stack-lg">
    {insufficientScope && <p role="note">{t.scope}</p>}
    {pendingFlow && <p role="status">{t.pending}</p>}
    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.name && <strong>{notice.name} · </strong>}{t[notice.message]}</p>}
    {loadError ? <div className="jx-stack-sm"><p role="alert">{t[loadError]}</p>
      <Button variant="outline" onClick={() => refresh(n => n + 1)}>{t.retry}</Button></div>
      : !data && <p role="status">{t.loading}</p>}
    {data && <>
      <section className="jx-stack-md" aria-label={t.status}>
        {data.items.length === 0 && <p>{t.accountEmpty}</p>}
        {data.items.map(item => {
          const { id, display_name: name } = item.connector
          const connected = item.status === 'connected' || item.status === 'reauth_required'
          const action = connected ? t.reconnect : t.connect
          return <article key={id} className="jx-connection-card" aria-label={name}>
            <h2>{name}</h2><p>{t[item.status]}</p>
            {item.connected_at && <p>{t.date} · <time dateTime={item.connected_at}>{new Date(item.connected_at).toLocaleString(locale)}</time></p>}
            {item.scopes?.length ? <p>{t.scopes} · {item.scopes.join(', ')}</p> : null}
            {item.status !== 'unavailable' && <div className="jx-actions-row">
              <Button variant="outline" disabled={busy || pendingFlow || !!confirmId} aria-label={action + ' · ' + name} onClick={() => void act(id, false)}>{action}</Button>
              {connected && <Button variant="ghost" disabled={busy || pendingFlow} aria-label={t.disconnect + ' · ' + name} aria-expanded={confirmId === id}
                onClick={event => { confirmTrigger.current = event.currentTarget; setConfirmId(id) }}>{t.disconnect}</Button>}
            </div>}
            {confirmId === id && <div role="group" aria-label={t.confirm + ' · ' + name} className="jx-stack-sm"
              onKeyDown={event => { if (event.key === 'Escape' && !busy) { setConfirmId(undefined); confirmTrigger.current?.focus() } }}>
              <p>{t.confirmText}</p><div className="jx-actions-row">
                <Button variant="outline" autoFocus disabled={busy} onClick={() => { setConfirmId(undefined); confirmTrigger.current?.focus() }}>{t.cancel}</Button>
                <Button variant="primary" disabled={busy} onClick={() => void act(id, true)}>{t.confirm}</Button>
              </div></div>}
          </article>
        })}
      </section>
      <section className="jx-stack-sm" aria-label={t.usage}>
        <h2>{t.usage}</h2><p>{data.usage.from} – {data.usage.to} (UTC)</p>
        {totals.length ? <div className="jx-usage-table"><table aria-label={t.usage}><thead><tr>
          {[t.service, t.requests, t.refused, t.upstream].map(name => <th key={name} scope="col">{name}</th>)}
        </tr></thead><tbody>{totals.map(([id, row]) => <tr key={id}>
          <th scope="row">{byId.get(id) ?? id}</th><td>{row.requests}</td><td>{row.refused}</td><td>{row.upstream_errors}</td>
        </tr>)}</tbody></table></div> : <p>{t.noUsage}</p>}
      </section>
    </>}
  </div>
}

declare module '@deepseek-ai/cordis' {
  interface Context { 'jx.accountConnectionsView': typeof AccountPanel }
}
export const accountConnectionsPlugin = {
  name: 'jx.connections.account',
  apply(ctx: Context) { ctx.provide('jx.accountConnectionsView', AccountPanel) },
}
