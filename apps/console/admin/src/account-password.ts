import { accountHint, accountPasswordPath } from '../../shared/account-password'
import { standardCsrfHeader, type CsrfReply } from '../../shared/connection-session'
import type { Session } from './api'

const local = (host: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(host)

export async function passwordDestination(session: Session, signal: AbortSignal) {
  // 只认部署构建值或同源地址。本机 Aspire 的身份页使用仓库内的固定回环端口。
  const devPort = import.meta.env.JX_ASPIRE_LOGIN_PORT
  const origin = import.meta.env.JX_CONSOLE_IDENTITY_ORIGIN ||
    (devPort && local(location.hostname) ? `http://127.0.0.1:${devPort}` : location.origin)
  const issuer = new URL(origin)
  const loopback = local(issuer.hostname)
  if (issuer.username || issuer.password || issuer.pathname !== '/' || issuer.search || issuer.hash ||
    (loopback && !local(location.hostname)) || (issuer.protocol !== 'https:' && !(loopback && issuer.protocol === 'http:'))) {
    throw new Error('身份服务地址无效')
  }

  const init = { credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal } as const
  const reply = await fetch('/auth/session', init)
  if (!reply.ok) throw new Error('会话不可用')
  const current = await reply.json() as Session
  if (current.subject !== session.subject || (current.membershipId ?? null) !== (session.membershipId ?? null)) {
    throw new Error('账号已切换')
  }
  const csrf = await fetch('/auth/identity/csrf', init)
  if (!csrf.ok) throw new Error('客户端不可用')
  const { client_id } = await csrf.json() as { client_id?: string }
  if (!client_id) throw new Error('客户端不可用')
  const url = new URL(accountPasswordPath, issuer)
  const hint = new URLSearchParams({ subject: session.subject, client_id })
  if (session.membershipId) hint.set('membership_id', session.membershipId)
  url.hash = hint.toString()
  if (!accountHint(url.hash)) throw new Error('身份标识无效')
  return url
}

// 网关快照可能仍在有效期内。改密后向身份服务强制刷新，只有明确的 401 或切换身份才重新加载。
export async function refreshPasswordSession(previous: Session, signal: AbortSignal): Promise<'reload' | 'active'> {
  const init = { credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal } as const
  const csrf = await fetch('/auth/csrf', init)
  if (csrf.status === 401) return 'reload'
  if (!csrf.ok) throw new Error('无法读取防伪凭据')
  const headers = standardCsrfHeader(await csrf.json() as CsrfReply)
  const result = await fetch('/auth/session/refresh', { ...init, method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}' })
  if (result.status === 401) return 'reload'
  if (!result.ok) throw new Error('无法刷新会话')
  const session = await result.json() as Session
  return session.subject === previous.subject && (session.membershipId ?? null) === (previous.membershipId ?? null)
    ? 'active' : 'reload'
}
