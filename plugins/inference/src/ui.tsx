import { useEffect, useState, type ReactNode } from 'react'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { RequestError } from '@jx/platform/contracts'
import { permissionName, type InferenceApi, type Permission } from './api'

export interface ViewProps {
  api: InferenceApi
  upstream: string
  allowed(permission: Permission): boolean
  onAccessError(error: unknown): void
}

type Load<T> = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'ready'; data: T; reloading?: boolean }
export function useRead<T>(read: (signal: AbortSignal) => Promise<T>, version = 0) {
  const [state, set] = useState<Load<T>>({ kind: 'loading' })
  useEffect(() => {
    const abort = new AbortController()
    set(prev => prev.kind === 'ready' ? { kind: 'ready', data: prev.data, reloading: true } : { kind: 'loading' })
    void read(abort.signal).then(
      data => { if (!abort.signal.aborted) set({ kind: 'ready', data }) },
      error => { if (!abort.signal.aborted) set({ kind: 'error', error }) },
    )
    return () => abort.abort()
  }, [read, version])
  return state
}

export function errorText(error: unknown, permission: Permission) {
  if (error instanceof RequestError) {
    if (error.status === 403) {
      const required = error.pointer.startsWith('#/permissions/') ? error.pointer.slice('#/permissions/'.length) : permissionName(permission)
      return '缺少权限 ' + required
    }
    if (error.status === 401) return '会话已过期，请重新登录。'
    if (error.status === 409 && error.pointer === '#/deploying') return '推理服务尚无就绪副本。'
    if (error.status === 409 && error.pointer === '#/managementBinding') return '请在 Kun 的部署配置中登记 GPUWorks 管理连接。'
    if (error.status === 409) return '当前状态不接受此操作，请刷新后重试。'
    if (error.status === 400) return '请检查参数或选择另一组计算资源。'
    if (error.status === 404) return '推理服务或资源已移除。'
  }
  return '推理服务暂时无法连接，请重试。'
}

export function Feedback({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return <Notice tone={danger ? 'danger' : 'neutral'} role={danger ? 'alert' : 'status'}>
    <NoticeDescription>{children}</NoticeDescription>
  </Notice>
}

export function ReadPanel<T>({ state, permission, children, onAccessError }: {
  state: Load<T>; permission: Permission; children(data: T): ReactNode; onAccessError(error: unknown): void
}) {
  useEffect(() => {
    if (state.kind === 'error' && state.error instanceof RequestError && state.error.status === 401) onAccessError(state.error)
  }, [state, onAccessError])
  if (state.kind === 'loading') return <div className="inference-loading" role="status"><Spinner /> 正在加载</div>
  if (state.kind === 'error') return <Feedback danger>{errorText(state.error, permission)}</Feedback>
  return <>{children(state.data)}</>
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const creditNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 12 })
export const count = (value: number | null | undefined) => value == null ? '—' : number.format(value)
export const formatCredits = (value: number) => creditNumber.format(value)
export const gib = (bytes?: number) => bytes === undefined ? '—' : count(bytes / 1024 ** 3) + ' GiB'
export const dashboardState = (state: string) => ({
  online: '在线', offline: '离线', running: '运行中', stopped: '已停止', starting: '启动中',
  pending: '等待资源', pulling: '拉取中', failed: '失败', cordoned: '已停止调度', schedulable: '可调度', draining: '迁移中',
  registered: '已登记', busy: '资源占用', room: '有可用资源', unmet: '未满足调度条件',
}[state] ?? state)

export function Table({ title, columns, children, empty }: { title: string; columns: string[]; children: ReactNode; empty?: string }) {
  return <div className="console-table-wrap">
    <table className="console-table" aria-label={title}>
      <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
      <tbody>{children}{empty && <tr><td colSpan={columns.length}>{empty}</td></tr>}</tbody>
    </table>
  </div>
}

export const segmentedTab = (value: string, label: string) => ({ id: value + '-tab', value, panelId: value + '-panel', label })
