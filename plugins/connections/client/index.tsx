import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { useEffect, useState } from 'react'

export const name = 'jx-connections'
export const inject = ['slots']

function ConnectionStatus() {
  const [status, setStatus] = useState<{ connected: number; total: number; url: string }>()
  useEffect(() => {
    const ctrl = new AbortController()
    async function refresh() {
      try {
        const response = await fetch('/api/workspace/connections', { signal: ctrl.signal, cache: 'no-store', redirect: 'error' })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!Number.isInteger(data.connected) || !Number.isInteger(data.total) || new URL(data.url).protocol !== 'https:') throw new Error()
        if (!ctrl.signal.aborted) setStatus(data)
      } catch { if (!ctrl.signal.aborted) setStatus(undefined) }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => { ctrl.abort(); window.removeEventListener('focus', refresh) }
  }, [])
  if (!status) return null
  return <a href={status.url} target="_blank" rel="noreferrer">我的连接 · {status.connected}/{status.total}</a>
}

export function apply(ctx: Context) {
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: name, order: -10,
  }, ConnectionStatus))
}
