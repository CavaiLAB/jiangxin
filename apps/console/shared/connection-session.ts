import { ConnectionSessionChanged, type ConnectionView } from '@jx/connections/types'

export interface IdentitySnapshot { subject: string; tenant?: string | null; member?: string | null; revision?: number | null }
export interface CsrfReply { headerName: string; token: string; connection_context?: unknown }

const contextHeader = 'X-Connection-Context'
export function isCsrfHeaderName(value: unknown): value is string {
  return typeof value === 'string' && /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(value) && value.toLowerCase() !== contextHeader.toLowerCase()
}

// 只接受可以原样作为请求头发送的非空凭据；错误信息不带响应内容。
function isCredential(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !/[^!-~]/.test(value)
}

export function standardCsrfHeader({ headerName, token }: CsrfReply): Record<string, string> {
  if (!isCsrfHeaderName(headerName) || !isCredential(token)) throw new Error('防伪凭据格式无效')
  return { [headerName]: token }
}

// 先认人，再取同一响应中的防伪令牌与连接上下文，最后核对身份。视图只暴露不透明句柄。
export function connectionSessions(read: (signal: AbortSignal) => Promise<IdentitySnapshot>, csrf: (signal: AbortSignal) => Promise<CsrfReply>) {
  const proofs = new WeakMap<ConnectionView, CsrfReply>()
  function key(id: IdentitySnapshot) {
    if (typeof id.subject !== 'string' || !id.subject || !!id.tenant !== !!id.member) throw new Error('连接器会话身份不完整')
    return JSON.stringify([id.subject, id.tenant ?? null, id.member ?? null, id.revision ?? null])
  }
  return {
    async open(signal: AbortSignal, shell?: IdentitySnapshot): Promise<ConnectionView> {
      const expected = key(await read(signal))
      if (shell && key(shell) !== expected) throw new ConnectionSessionChanged()
      const { headerName, token, connection_context } = await csrf(signal)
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
      proofs.set(view, { headerName, token, connection_context })
      return view
    },
    async authorize(view: ConnectionView, signal: AbortSignal) {
      const proof = proofs.get(view)
      if (!proof) throw new ConnectionSessionChanged()
      await view.verify(signal)
      const context = proof.connection_context
      if (!isCredential(context)) throw new Error('未取得连接器会话上下文')
      return { ...standardCsrfHeader(proof), [contextHeader]: context }
    },
  }
}
