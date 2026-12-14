import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { isRequestAborted, RequestError } from '@jx/platform/contracts'
import { ClusterObsApiError, type ClusterObservabilityApi } from './api'
import type { ClusterObsButtonCode, ClusterObsPermissions } from './types'

export interface ObsViewProps {
  api: ClusterObservabilityApi
  me: ClusterObsPermissions
  can(button: ClusterObsButtonCode): boolean
  navigate(route: string): void
  onAccessError(error: unknown): void
  refreshShell(): void
  focusTraceId: string
  setFocusTraceId(traceId: string): void
}

export type ObsLoadState<T> =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'ready'; data: T }

export function useObsLoad<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  revision = 0,
): ObsLoadState<T> & { reload(): void } {
  const [localRev, setLocalRev] = useState(0)
  const [state, setState] = useState<ObsLoadState<T>>({ kind: 'loading' })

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

export function formatObsError(error: unknown): string {
  if (error instanceof ClusterObsApiError) {
    if (error.code === 'APP_NOT_ENABLED') {
      return '当前企业空间尚未在「应用中心」启用节点与可观测中心插件。'
    }
    if (error.code === 'APP_ACCESS_DENIED') {
      return '当前账号尚未被授予节点与可观测中心访问权限，请联系管理员授权。'
    }
    if (error.code === 'CONFLICT') {
      return '配置已被其他管理员修改，请刷新页面读取最新配置后再保存。'
    }
    if (error.code === 'BUSINESS_RULE_VIOLATED') {
      return '当前处于单机宿主模式或尚未连接 K3s 控制面 API，无法执行 K3s 节点调度变更。'
    }
    if (error.status === 403) {
      return '当前账号无权执行该操作（K3s 集群节点调度与全局监控配置需平台运营管理员权限）。'
    }
    if (error.status === 502 || error.status === 503 || error.status === 504) {
      return '上游 K3s API 或监控组件连接失败，请检查监控配置与网络连通性。'
    }
    return error.pointer ? `${error.message} (${error.pointer})` : error.message
  }
  if (error instanceof RequestError) {
    if (error.status === 401) return '登录会话已过期，请重新登录。'
    if (error.status === 403) return '当前账号缺少访问权限。'
    return `请求异常 (HTTP ${error.status})`
  }
  if (error instanceof Error && error.message) return error.message
  return '操作未完成，请稍后重试。'
}

export function ObsFeedback({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return (
    <Notice tone={danger ? 'danger' : 'neutral'} role={danger ? 'alert' : 'status'}>
      <NoticeDescription>{children}</NoticeDescription>
    </Notice>
  )
}

export function ObsLoadBoundary<T>({
  state,
  onAccessError,
  onRetry,
  children,
}: {
  state: ObsLoadState<T>
  onAccessError(error: unknown): void
  onRetry?(): void
  children(data: T): ReactNode
}) {
  useEffect(() => {
    if (state.kind === 'error' && state.error instanceof RequestError && state.error.status === 401) {
      onAccessError(state.error)
    }
  }, [state, onAccessError])

  if (state.kind === 'loading') {
    return (
      <div className="obs-loading-box" role="status">
        <Spinner />
        <span>正在采集监控数据…</span>
      </div>
    )
  }

  if (state.kind === 'error') {
    return (
      <div className="obs-error-box">
        <ObsFeedback danger>{formatObsError(state.error)}</ObsFeedback>
        {onRetry && (
          <div>
            <Button variant="outline" size="sm" onClick={onRetry}>
              重试
            </Button>
          </div>
        )}
      </div>
    )
  }

  return <>{children(state.data)}</>
}

export type ObsTone = 'neutral' | 'brand' | 'success' | 'warn' | 'danger'

export function ObsBadge({
  tone = 'neutral',
  children,
}: {
  tone?: ObsTone
  children: ReactNode
}) {
  return <span className={`obs-badge obs-badge--${tone}`}>{children}</span>
}

export function ObsProgressBar({
  percent,
  label,
  detail,
}: {
  percent: number
  label?: string
  detail?: string
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0))
  const tone = clamped >= 85 ? 'danger' : clamped >= 70 ? 'warn' : 'brand'
  return (
    <div className="obs-progress">
      {(label || detail) && (
        <div className="obs-progress-head">
          {label && <span className="obs-progress-label">{label}</span>}
          {detail && <span className="obs-progress-detail">{detail}</span>}
        </div>
      )}
      <div className="obs-progress-track" role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`obs-progress-fill obs-progress-fill--${tone}`} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  )
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '刚刚启动'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`
  return `${Math.max(1, mins)} 分钟`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return dt.toLocaleString('zh-CN', { hour12: false })
}
