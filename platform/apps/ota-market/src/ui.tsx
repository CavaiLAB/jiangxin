import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { isRequestAborted, RequestError } from '@jx/platform/contracts'
import { OtaApiError, type OtaMarketApi } from './api'
import type { InstallType, OtaButtonCode, OtaMe } from './types'

export interface OtaViewProps {
  api: OtaMarketApi
  me: OtaMe
  can(button: OtaButtonCode): boolean
  navigate(route: string): void
  onAccessError(error: unknown): void
  refreshShell(): void
}

export type LoadState<T> =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'ready'; data: T }

export function useOtaLoad<T>(loader: (signal: AbortSignal) => Promise<T>, revision = 0): LoadState<T> & { reload(): void } {
  const [localRev, setLocalRev] = useState(0)
  const [state, setState] = useState<LoadState<T>>({ kind: 'loading' })

  useEffect(() => {
    const abort = new AbortController()
    setState({ kind: 'loading' })
    void loader(abort.signal).then(
      data => {
        if (!abort.signal.aborted) setState({ kind: 'ready', data })
      },
      error => {
        if (!isRequestAborted(error, abort.signal)) setState({ kind: 'error', error })
      },
    )
    return () => abort.abort()
  }, [loader, revision, localRev])

  const reload = useCallback(() => setLocalRev(v => v + 1), [])
  return { ...state, reload }
}

export function formatOtaError(error: unknown): string {
  if (error instanceof OtaApiError) {
    if (error.code === 'APP_NOT_ENABLED') return '当前企业空间尚未在「应用中心」安装启用 OTA 软件市场。'
    if (error.code === 'APP_ACCESS_DENIED') return '当前账号尚未被授予 OTA 软件市场访问权限，请联系空间管理员授权。'
    if (error.status === 403) return error.message || '当前角色缺少执行该操作的按钮权限。'
    if (error.status === 502 || error.status === 503 || error.status === 504) {
      return 'OTA 软件市场后端服务暂未就绪或正在启动，请稍后重试。'
    }
    return error.message || `请求失败 (${error.code})`
  }
  if (error instanceof RequestError) {
    if (error.status === 401) return '登录会话已过期，请重新登录平台。'
    if (error.status === 403) return '当前账号缺少访问权限。'
    return `请求异常 (HTTP ${error.status})`
  }
  if (error instanceof Error && error.message) return error.message
  return '操作未完成，请稍后重试。'
}

export function OtaFeedback({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return (
    <Notice tone={danger ? 'danger' : 'neutral'} role={danger ? 'alert' : 'status'}>
      <NoticeDescription>{children}</NoticeDescription>
    </Notice>
  )
}

export function OtaLoadBoundary<T>({
  state,
  onAccessError,
  children,
}: {
  state: LoadState<T>
  onAccessError(error: unknown): void
  children(data: T): ReactNode
}) {
  useEffect(() => {
    if (state.kind === 'error' && state.error instanceof RequestError && state.error.status === 401) {
      onAccessError(state.error)
    }
  }, [state, onAccessError])

  if (state.kind === 'loading') {
    return (
      <div className="ota-loading-box" role="status">
        <Spinner />
        <span>正在加载数据…</span>
      </div>
    )
  }
  if (state.kind === 'error') {
    return <OtaFeedback danger>{formatOtaError(state.error)}</OtaFeedback>
  }
  return <>{children(state.data)}</>
}

export function OtaBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'brand' | 'green' | 'amber' | 'red'
  children: ReactNode
}) {
  return (
    <span className="ota-badge" data-tone={tone}>
      {children}
    </span>
  )
}

export function OtaDialog({
  title,
  submitLabel = '确定',
  wide = false,
  onClose,
  onSubmit,
  children,
}: {
  title: string
  submitLabel?: string
  wide?: boolean
  onClose(): void
  onSubmit?: (form: FormData) => Promise<void>
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!onSubmit || busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    try {
      await onSubmit(form)
      onClose()
    } catch (err) {
      setError(formatOtaError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title={title}
      closeLabel="关闭"
      onClose={() => { if (!busy) onClose() }}
      className={wide ? 'jx-work-modal jx-work-modal-wide' : 'jx-work-modal'}
    >
      {onSubmit ? (
        <form onSubmit={e => void handleSubmit(e)} className="ota-modal-form">
          {error && <OtaFeedback danger>{error}</OtaFeedback>}
          <div className="ota-modal-body">{children}</div>
          <footer className="ota-modal-foot">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              {busy ? '处理中…' : submitLabel}
            </Button>
          </footer>
        </form>
      ) : (
        <div className="ota-modal-form">
          <div className="ota-modal-body">{children}</div>
          <footer className="ota-modal-foot">
            <Button type="button" variant="primary" size="sm" onClick={onClose}>
              关闭
            </Button>
          </footer>
        </div>
      )}
    </Modal>
  )
}

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return dateFormatter.format(d)
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || Number.isNaN(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function installTypeLabel(type: InstallType | string): string {
  switch (type) {
    case 'service': return '后台服务'
    case 'program': return '桌面/命令行程序'
    case 'static': return '静态资源包'
    case 'agent': return '终端守护 Agent'
    default: return type
  }
}

export function releaseStatusMeta(status: string): { label: string; tone: 'neutral' | 'brand' | 'green' | 'amber' | 'red' } {
  switch (status) {
    case 'published': return { label: '已发布', tone: 'green' }
    case 'ready': return { label: '待发布', tone: 'brand' }
    case 'draft': return { label: '草稿', tone: 'neutral' }
    case 'paused': return { label: '已暂停', tone: 'amber' }
    case 'revoked': return { label: '已撤销', tone: 'red' }
    default: return { label: status, tone: 'neutral' }
  }
}

export function operationStatusMeta(status: string): { label: string; tone: 'neutral' | 'brand' | 'green' | 'amber' | 'red' } {
  switch (status) {
    case 'running': return { label: '执行中', tone: 'brand' }
    case 'succeeded':
    case 'done': return { label: '成功', tone: 'green' }
    case 'failed': return { label: '失败', tone: 'red' }
    case 'skipped':
    case 'expired': return { label: '已跳过', tone: 'amber' }
    case 'pending':
    case 'sent': return { label: '下发中', tone: 'brand' }
    default: return { label: status, tone: 'neutral' }
  }
}
