import { ConnectionSessionChanged, type ConnectionView } from '@jx/connections/types'

export interface IdentitySnapshot { subject: string; tenant?: string | null; member?: string | null; revision?: number | null }

// 账号与网关的会话、防伪头分别读取，浏览器只持有不透明的视图句柄。
// 先认人、取防伪头、再认一次。写入前再次核身份，始终携带原视图的防伪头。
export function connectionSessions(read: (signal: AbortSignal) => Promise<IdentitySnapshot>, csrf: (signal: AbortSignal) => Promise<readonly [string, string]>) {
  const headers = new WeakMap<ConnectionView, readonly [string, string]>()
  function key(id: IdentitySnapshot) {
    if (typeof id.subject !== 'string' || !id.subject || !!id.tenant !== !!id.member) throw new Error('连接器会话身份不完整')
    return JSON.stringify([id.subject, id.tenant ?? null, id.member ?? null, id.revision ?? null])
  }
  return {
    async open(signal: AbortSignal, shell?: IdentitySnapshot): Promise<ConnectionView> {
      const expected = key(await read(signal))
      if (shell && key(shell) !== expected) throw new ConnectionSessionChanged()
      const pair = await csrf(signal)
      const view: ConnectionView = {
        signal,
        async verify(operation) {
          signal.throwIfAborted()
          const active = AbortSignal.any([signal, operation])
          if (key(await read(active)) !== expected) throw new ConnectionSessionChanged()
          active.throwIfAborted()
        },
      }
      await view.verify(signal)
      headers.set(view, pair)
      return view
    },
    async authorize(view: ConnectionView, signal: AbortSignal) {
      const pair = headers.get(view)
      if (!pair) throw new ConnectionSessionChanged()
      await view.verify(signal)
      return pair
    },
  }
}
