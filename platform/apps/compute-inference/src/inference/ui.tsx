import { createContext, useContext, useEffect, useId, useMemo, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { Check, Copy, Search, PackageOpen, Cpu } from 'lucide-react'
import { FormInput as Input, DataTable, Field, FieldDescription, FieldError, FieldLabel, Notice, NoticeDescription, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner, type DataTableColumn, type DataTableSort } from '@jx/ui-kit'
import { isRequestAborted, RequestError } from '@jx/platform/contracts'
import { permissionName, type Accelerator, type InferenceApi, type Permission } from './api'

export interface ViewProps {
  api: InferenceApi
  upstream: string
  upstreamLabel?: string
  navigate?(route: string): void
  allowed(permission: Permission): boolean
  onAccessError(error: unknown): void
}
export const RefreshContext = createContext(0)
export const ConnectionContext = createContext<(connected: boolean) => void>(() => {})
type Load<T> = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'ready'; data: T; reloading?: boolean }

export function useRead<T>(read: (signal: AbortSignal) => Promise<T>, version = 0) {
  const refresh = useContext(RefreshContext)
  const connected = useContext(ConnectionContext)
  const [state, set] = useState<Load<T>>({ kind: 'loading' })
  useEffect(() => {
    const abort = new AbortController()
    set(previous => previous.kind === 'ready' ? { ...previous, reloading: true } : { kind: 'loading' })
    void read(abort.signal).then(
      data => { if (!abort.signal.aborted) { set({ kind: 'ready', data }); connected(true) } },
      error => { if (!isRequestAborted(error, abort.signal)) { set({ kind: 'error', error }); connected(false) } },
    )
    return () => abort.abort()
  }, [read, version, refresh, connected])
  return state
}
export function errorText(error: unknown, permission: Permission) {
  if (error instanceof RequestError) {
    if (error.status === 403) return '缺少权限 ' + (error.pointer.startsWith('#/permissions/') ? error.pointer.slice('#/permissions/'.length) : permissionName(permission))
    if (error.status === 401) return '会话已过期，请重新登录。'
    if (error.status === 409 && error.pointer === '#/deploying') return '推理服务尚无就绪副本。'
    if (error.status === 409 && error.pointer === '#/managementBinding') return '请在模型服务中登记 GPUWorks 管理连接。'
    if (error.status === 409) return '当前状态不接受此操作，请刷新后重试。'
    if (error.status === 400) return '请检查参数或选择另一组计算资源。'
    if (error.status === 404) return '推理服务或资源已移除。'
  }
  return '推理服务暂时无法连接，请重试。'
}
export function Feedback({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return <Notice tone={danger ? 'danger' : 'neutral'} role={danger ? 'alert' : 'status'}><NoticeDescription>{children}</NoticeDescription></Notice>
}
export function ReadPanel<T>({ state, permission, children, onAccessError }: {
  state: Load<T>; permission: Permission; children(data: T): ReactNode; onAccessError(error: unknown): void
}) {
  useEffect(() => {
    if (state.kind === 'error' && state.error instanceof RequestError && state.error.status === 401) onAccessError(state.error)
  }, [state, onAccessError])
  if (state.kind === 'loading') return <div className="inference-loading" role="status"><Spinner /> 正在加载</div>
  if (state.kind === 'error') return <Feedback danger>{errorText(state.error, permission)}</Feedback>
  return <div className="inference-stack" aria-busy={state.reloading || undefined}>{children(state.data)}</div>
}
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const creditNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 12 })
export const count = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? '—' : number.format(value)
export const formatCredits = (value: number) => creditNumber.format(value)
export const gib = (bytes?: number | null) => bytes == null ? '—' : count(bytes / 1024 ** 3) + ' GiB'
export const dateTime = (date?: string | number | null) => date == null ? '—' : new Date(date).toLocaleString('zh-CN', { hour12: false })
export const dashboardState = (state?: string | null) => ({
  online: '在线', offline: '离线', running: '运行中', stopped: '已停止', starting: '启动中', pending: '等待资源',
  pulling: '拉取中', failed: '异常', cordoned: '已停止调度', schedulable: '可调度', draining: '迁移中',
  registered: '已登记', present: '已就绪', downloading: '下载中', busy: '资源占用', room: '有可用资源',
  unmet: '未满足调度条件', healthy: '健康', degraded: '未就绪', OK: '健康', allocated: '已分配',
  allocatable: '可分配', unusable: '不可调度', error: '异常', warning: '需关注',
}[state ?? ''] ?? state ?? '未采集')
export const segmentedTab = (value: string, label: string) => ({ id: value + '-tab', value, panelId: value + '-panel', label })
export const matches = (query: string, ...values: unknown[]) => values.filter(value => value != null).join(' ').toLowerCase().includes(query.trim().toLowerCase())

export function Status({ value, healthy }: { value?: string | null; healthy?: boolean }) {
  const success = healthy ?? ['running', 'online', 'schedulable', 'healthy', 'OK', 'present', 'registered', 'allocatable'].includes(value ?? '')
  return <Tag tone={success ? 'success' : value === 'failed' || value === 'error' ? 'danger' : 'neutral'}>{dashboardState(value)}</Tag>
}
export function SelectField({ label, value, onChange, options, name, placeholder = '请选择', disabled = false }: {
  label: string; value: string; onChange(value: string): void; options: readonly { value: string; label: string }[]
  name?: string; placeholder?: string; disabled?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const closePopup = (event: KeyboardEvent) => {
    if (!open || event.key !== 'Escape' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
    // DSH 弹窗在 document 上监听 Escape；选择层先关闭，避免监听器注册顺序影响弹窗。
    event.preventDefault(); event.stopPropagation(); setOpen(false)
  }
  return <Field className="inference-select-field"><FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select name={name} value={value || null} onValueChange={next => onChange(next ?? '')} disabled={disabled} items={options} open={open} onOpenChange={setOpen}>
      <SelectTrigger id={id} aria-label={label} onKeyDownCapture={closePopup}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent onKeyDownCapture={closePopup}>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select></Field>
}
export function InputField({ label, description, error, ...input }: ComponentProps<typeof Input> & { label: string; description?: string; error?: string }) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><Input {...input} id={id} aria-invalid={error ? true : undefined} />
    {description && <FieldDescription>{description}</FieldDescription>}<FieldError>{error}</FieldError></Field>
}
export function SearchBox({ value, onChange, label = '搜索', placeholder = '搜索名称、模型、路由或节点' }: {
  value: string; onChange(value: string): void; label?: string; placeholder?: string
}) {
  return <div className="inference-search"><Input leadingIcon={<Search size={15} aria-hidden />} aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} /></div>
}
export function EmptyBox({ label = '暂无数据', description = '调整筛选条件，或在上方添加资源。' }: { label?: string; description?: string }) {
  return <div className="inference-empty" role="status"><svg width="72" height="58" viewBox="0 0 72 58" fill="none" aria-hidden>
    <path d="M12 20 36 8l24 12v26L36 56 12 46Z" fill="var(--dsw-alias-bg-layer-2)" stroke="var(--dsw-alias-border-l2)" />
    <path d="m12 20 24 12 24-12M36 32v24M24 14l24 12" stroke="var(--dsw-alias-label-tertiary)" />
    <path d="M26 5h20" stroke="var(--dsw-alias-brand-primary)" strokeLinecap="round" />
  </svg><strong>{label}</strong><p>{description}</p></div>
}
export function ResourceTable<T>({ title, rows, columns, getRowId, empty = '暂无数据', loading = false }: {
  title: string; rows: readonly T[]; columns: readonly DataTableColumn<T>[]; getRowId(row: T): string; empty?: string; loading?: boolean
}) {
  const [sort, setSort] = useState<DataTableSort | null>(null)
  const [page, setPage] = useState(0)
  const sorted = useMemo(() => {
    if (!sort) return rows
    const column = columns.find(item => item.id === sort.columnId)
    const value = column?.value ?? ((row: T) => (row as Record<string, unknown>)[sort.columnId])
    return [...rows].sort((a, b) => {
      const left = value(a), right = value(b)
      const comparison = typeof left === 'number' && typeof right === 'number' ? left - right : String(left ?? '').localeCompare(String(right ?? ''), 'zh-CN', { numeric: true })
      return sort.direction === 'asc' ? comparison : -comparison
    })
  }, [rows, columns, sort])
  const pageCount = Math.max(1, Math.ceil(sorted.length / 10))
  const currentPage = Math.min(page, pageCount - 1)
  return <section className="inference-card inference-table-card" aria-label={title}>
    {(loading || rows.length > 0) && <DataTable label={title} columns={columns} rows={sorted.slice(currentPage * 10, currentPage * 10 + 10)} getRowId={getRowId}
      loading={loading} sort={sort} onSortChange={value => { setSort(value); setPage(0) }}
      labels={{ loading: '正在加载', empty, selectAll: '选择全部', selectRow: i => '选择第 ' + (i + 1) + ' 行', sortBy: (label, next) => next ? label + (next === 'asc' ? '升序' : '降序') : '取消排序' }}
      pagination={{ page: currentPage, pageCount, onPageChange: setPage, prevLabel: '上一页', nextLabel: '下一页', summary: '共 ' + rows.length + ' 项' }} />}
    {!loading && !rows.length && <EmptyBox label={empty} />}
  </section>
}
export function Card({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'inference-card ' + className}><div className="inference-card-header"><h2>{title}</h2>{action}</div>{children}</section>
}
export function Metric({ label, value, detail, icon, children }: { label: string; value: ReactNode; detail?: ReactNode; icon?: ReactNode; children?: ReactNode }) {
  return <section className="inference-card inference-kpi"><div className="inference-kpi-heading"><span>{label}</span>{icon ?? <Cpu size={17} aria-hidden />}</div>
    <strong className="inference-kpi-value">{value}</strong>{children}<span className="inference-muted">{detail}</span></section>
}
export function ProgressBar({ value, label }: { value?: number | null; label: string }) {
  return <div className="inference-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={value == null ? undefined : Math.min(100, Math.max(0, value))} aria-valuetext={value == null ? '未采集' : count(value) + '%'}>
    <span style={{ width: Math.min(100, Math.max(0, value ?? 0)) + '%' }} /></div>
}
export function MemoryBar({ total, allocated, foreign, used, label = '显存分布' }: {
  total?: number | null; allocated?: number | null; foreign?: number | null; used?: number | null; label?: string
}) {
  const capacity = Math.max(0, total ?? 0)
  const platform = Math.min(capacity, Math.max(0, allocated ?? 0))
  const external = Math.min(capacity - platform, Math.max(0, foreign ?? 0))
  return <div className="inference-memory"><strong>{gib(used ?? allocated)} <small>/ {gib(total)}</small></strong>
    <div className="inference-memory-track" role="img" aria-label={label + '，平台分配 ' + gib(allocated) + '，外部占用 ' + gib(foreign) + '，总量 ' + gib(total)}>
      <span className="inference-memory-platform" style={{ width: (capacity ? platform / capacity * 100 : 0) + '%' }} />
      <span className="inference-memory-foreign" style={{ width: (capacity ? external / capacity * 100 : 0) + '%' }} />
    </div><span className="inference-muted">分配 {gib(allocated)} · 外部 {gib(foreign)}</span></div>
}
export const cardMemory = (card: Accelerator) => ({ total: card.memory_total_bytes, allocated: card.allocated_bytes, foreign: card.foreign_bytes, used: card.load?.memory_used_bytes })
export function CopyButton({ value, label = '复制' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(timer) }, [copied])
  return <span className="inference-copy"><Button size="sm" variant="ghost" aria-label={copied ? '已复制' : label} title={label}
    icon={copied ? <Check size={13} /> : <Copy size={13} />} onClick={() => {
      if (!navigator.clipboard) { setFailed(true); return }
      void navigator.clipboard.writeText(value).then(() => { setCopied(true); setFailed(false) }, () => setFailed(true))
    }} />{copied && <span role="status">已复制</span>}{failed && <span role="status">复制失败，请手动选择</span>}</span>
}
export function ModelName({ name }: { name?: string | null }) {
  const brand = ['qwen', 'deepseek', 'openai', 'minicpm', 'mistral', 'llama', 'baai', 'glm'].find(value => name?.toLowerCase().includes(value))
  const asset = ({ llama: 'meta', glm: 'zhipu' } as Record<string, string>)[brand ?? ''] ?? brand
  return <span className="inference-model-name">{asset && asset !== 'minicpm'
    ? <img src={'/admin/model-brands/' + asset + '.svg'} alt="" width={24} height={24} />
    : <PackageOpen size={22} aria-hidden />}<span>{name || '未提供模型名称'}</span></span>
}
export function DetailGrid({ items }: { items: readonly [string, ReactNode][] }) {
  return <dl className="inference-detail-grid">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
}
