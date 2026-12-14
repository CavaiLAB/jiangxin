import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { CircleHelp, RotateCw, Settings } from 'lucide-react'
import { isRequestAborted, RequestError } from '@jx/platform/contracts'
import type { AuthorizedClientApp, EnterpriseSpace, OperationsApi } from './operations-types'

export interface WorkbenchSession {
  subject: string
  identityRevision?: number | null
  kind?: string
  membershipId?: string | null
  displayName?: string | null
  tenantId?: string | null
}
import {
  collectSubtreeIds, DatePickerBox, IconPickerBox, MENU_ICON_CATALOG, PortalContainerProvider,
  renderMenuIcon, SelectBox, TreeSelectBox,
  type SelectOption, type TreeOptionNode,
} from './form-controls'
import { FORM_LAYOUT_STANDARD, FormCol, FormGrid, type FormColSpan } from './form-layout-spec'

export {
  collectSubtreeIds, DatePickerBox, FORM_LAYOUT_STANDARD, FormCol, FormGrid, IconPickerBox,
  MENU_ICON_CATALOG, PortalContainerProvider, renderMenuIcon, SelectBox, TreeSelectBox,
  type FormColSpan, type SelectOption, type TreeOptionNode,
}

export interface InvitationTarget { tenantId: string; organizationId: string; positionId?: string }
export const WorkbenchContext = createContext<{
  session: WorkbenchSession; active: boolean; tenantId: string; spaceVersion: number
  selectTenant(id: string): void; refreshSpaces(): void
  invitationTarget: InvitationTarget | null; setInvitationTarget(target: InvitationTarget | null): void
  focusedAppCode?: string; setFocusedAppCode?(code: string): void
  authorizedApps?: readonly AuthorizedClientApp[]
  locale?: 'zh-CN' | 'en'
  notificationSequence?: number
} | null>(null)

export function required<T>(method: T | undefined): T {
  if (!method) throw new RequestError(404)
  return method
}

export class FormValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FormValidationError'
  }
}

export function errorMessage(error: unknown) {
  if (error instanceof FormValidationError) return error.message
  if (error instanceof RequestError) {
    if (error.status === 403) return '当前身份无权执行此操作。'
    if (error.status === 404) return '当前服务未提供此接口，或该记录已不存在。'
    if (error.status === 409) return '记录仍被引用、编码重复或违反约束条件，请检查后重试。'
    if (error.status === 400 || error.status === 422) return '提交内容不符合要求，请检查后重试。'
  }
  return '暂时无法完成操作，请重试。'
}

export function useRead<T>(key: string, load: (signal: AbortSignal) => Promise<T> | undefined, onError: (error: unknown) => void) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const latest = useRef({ load, onError })
  latest.current = { load, onError }
  const [version, refresh] = useState(0)
  const [result, setResult] = useState<{ key: string; data?: T; error?: string; pending?: boolean }>({ key, pending: true })
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const callbacks = latest.current
    setResult(previous => previous.key === key ? { ...previous, pending: true, error: undefined } : { key, pending: true })
    void Promise.resolve().then(() => key && !controller.signal.aborted ? callbacks.load(controller.signal) : undefined).then(data => {
      if (!controller.signal.aborted) setResult({ key, data })
    }, error => {
      if (controller.signal.aborted) return
      if (isRequestAborted(error)) {
        setResult(previous => previous.key === key ? { ...previous, pending: false } : previous)
        return
      }
      callbacks.onError(error)
      setResult({ key, error: errorMessage(error) })
    })
    return () => controller.abort()
  }, [active, key, version])
  const current = result.key === key ? result : { pending: true, data: undefined, error: undefined }
  const reloading = Boolean(current.pending && current.data !== undefined)
  return { ...current, reloading, refresh: () => refresh(value => value + 1) }
}

export function ReadStatus({ state }: { state: { data?: unknown; error?: string; pending?: boolean; refresh(): void } }) {
  if (state.error) return <div className="jx-work-status" role="alert">{state.error} <Button size="sm" variant="outline" onClick={state.refresh}>重试</Button></div>
  if (state.pending && state.data === undefined) return <div className="jx-work-status" role="status">正在加载…</div>
  return null
}

export function HelpTip({ text, label = '字段说明' }: { text: string; label?: string }) {
  return (
    <span className="jx-helptip" tabIndex={0} role="note" aria-label={`${label}：${text}`}>
      <CircleHelp size={14} aria-hidden="true" />
      <span className="jx-helptip-bubble" role="tooltip">{text}</span>
    </span>
  )
}

export function Badge({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'green' | 'amber' | 'red' | 'neutral' }) {
  return <span className="jx-work-badge" data-tone={tone}>{children}</span>
}

export function Workspace({ title, children }: { title: string; children: ReactNode }) {
  return <section className="jx-content-wrapper vertical" aria-label={title}>
    <h1 className="jx-visually-hidden">{title}</h1>{children}
  </section>
}

export function EmptyBox({ label = '暂无数据' }: { label?: string }) {
  return <div className="jx-empty-state">
    <svg width="56" height="44" viewBox="0 0 64 48" fill="none" aria-hidden="true">
      <ellipse cx="32" cy="43" rx="26" ry="4" fill="currentColor" opacity="0.07" />
      <path d="M12 22L19 10H45L52 22V36C52 37.6569 50.6569 39 49 39H15C13.3431 39 12 37.6569 12 36V22Z" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.6" fill="currentColor" fillOpacity="0.03" />
      <path d="M12 23H23.5C24.3 23 24.9 23.5 25.2 24.3C26.1 26.8 28.8 28.5 32 28.5C35.2 28.5 37.9 26.8 38.8 24.3C39.1 23.5 39.7 23 40.5 23H52" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.6" />
    </svg>
    <span>{label}</span>
  </div>
}

type ToggleableColumn = { index: number; title: string }
const TableScopeContext = createContext<{
  columns: readonly ToggleableColumn[]
  hidden: ReadonlySet<number>
  registerColumns(cols: readonly ToggleableColumn[]): void
  toggle(index: number): void
  reset(): void
} | null>(null)

export function TableScope({ children }: { children: ReactNode }) {
  const [columns, setColumns] = useState<readonly ToggleableColumn[]>([])
  const [hidden, setHidden] = useState<ReadonlySet<number>>(() => new Set())
  const sigRef = useRef('')

  const registerColumns = useCallback((cols: readonly ToggleableColumn[]) => {
    const sig = cols.map(c => `${c.index}:${c.title}`).join('|')
    if (sig === sigRef.current) return
    sigRef.current = sig
    setColumns(cols)
    setHidden(prev => (prev.size === 0 ? prev : new Set()))
  }, [])

  const toggle = useCallback((index: number) => {
    setHidden(prev => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const reset = useCallback(() => setHidden(new Set()), [])
  const value = useMemo(() => ({ columns, hidden, registerColumns, toggle, reset }), [columns, hidden, registerColumns, toggle, reset])
  return <TableScopeContext.Provider value={value}>{children}</TableScopeContext.Provider>
}

export function TableSettings({
  onRefresh,
  loading = false,
  label = '刷新列表',
  showColumnSetting = true,
}: {
  onRefresh(): void
  loading?: boolean
  label?: string
  showColumnSetting?: boolean
}) {
  const scope = useContext(TableScopeContext)
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDocDown = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocDown)
    return () => document.removeEventListener('mousedown', onDocDown)
  }, [open])

  const canConfigureCols = Boolean(showColumnSetting && scope && scope.columns.length > 0)

  return (
    <div className="jx-jnpf-table-settings" ref={boxRef}>
      <button
        type="button"
        className="jx-jnpf-setting-btn"
        aria-label={label}
        title="刷新表格"
        onClick={onRefresh}
      >
        <RotateCw size={15} className={loading ? 'jx-spin' : undefined} aria-hidden="true" />
      </button>
      {canConfigureCols && scope && (
        <div className="jx-jnpf-col-setting-wrap">
          <button
            type="button"
            className="jx-jnpf-setting-btn"
            aria-label="列展示设置"
            title="列设置"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
          >
            <Settings size={15} aria-hidden="true" />
          </button>
          {open && (
            <div className="jx-jnpf-col-popover" role="dialog" aria-label="表格列展示设置">
              <div className="jx-jnpf-col-popover-head">
                <strong>列展示</strong>
                <button type="button" className="jx-clear-link" onClick={scope.reset}>重置</button>
              </div>
              <div className="jx-jnpf-col-popover-list">
                {scope.columns.map(col => (
                  <label key={col.index} className="jx-jnpf-col-check">
                    <input
                      type="checkbox"
                      checked={!scope.hidden.has(col.index)}
                      onChange={() => scope.toggle(col.index)}
                    />
                    <span>{col.title}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function Table({
  label,
  columns,
  rows,
  empty = '暂无数据',
  loading = false,
}: {
  label: string
  columns: ReactNode[]
  rows: { id: string; cells: ReactNode[] }[]
  empty?: string
  loading?: boolean
}) {
  const scope = useContext(TableScopeContext)
  const toggleable = useMemo<readonly ToggleableColumn[]>(
    () => columns.flatMap((col, index) => (
      typeof col === 'string' && col !== '操作' && col !== '序号'
        ? [{ index, title: col }]
        : []
    )),
    [columns],
  )

  const registerColumns = scope?.registerColumns
  useEffect(() => {
    registerColumns?.(toggleable)
  }, [registerColumns, toggleable])

  const hidden = scope?.hidden
  const visibleIndices = useMemo(
    () => columns.map((_, idx) => idx).filter(idx => !hidden?.has(idx)),
    [columns, hidden],
  )

  return (
    <div className="jx-table-spin-box" data-loading={loading || undefined} aria-busy={loading || undefined}>
      {loading && (
        <div className="jx-table-spin-mask" aria-hidden="true">
          <RotateCw size={18} className="jx-spin" />
        </div>
      )}
      <div className="console-table-wrap jx-work-table">
        <table className="console-table" aria-label={label}>
          <thead>
            <tr>{visibleIndices.map(i => <th scope="col" key={i}>{columns[i]}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(({ id, cells }) => (
              <tr key={id}>{visibleIndices.map(i => <td key={i}>{cells[i]}</td>)}</tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={Math.max(1, visibleIndices.length)} className="jx-empty-cell">
                  <EmptyBox label={empty} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function PagingBar({ total, offset, limit, change }: { total: number; offset: number; limit: number; change(value: number): void }) {
  return <div className="jx-paging">
    <span>共 {total} 条</span>
    <Button size="sm" variant="outline" disabled={!offset} onClick={() => change(Math.max(0, offset - limit))}>上一页</Button>
    <span>第 {Math.floor(offset / limit) + 1} 页</span>
    <Button size="sm" variant="outline" disabled={offset + limit >= total} onClick={() => change(offset + limit)}>下一页</Button>
  </div>
}

export function Segments<K extends string>({ label, options, value, change, underline }: {
  label: string; options: readonly { id: K; label: string }[]; value: K; change(id: NoInfer<K>): void; underline?: boolean
}) {
  return <div role="group" aria-label={label} className={underline ? 'jx-segments underline' : 'jx-segments'}>
    {options.map(option => <button type="button" aria-pressed={value === option.id} key={option.id} onClick={() => change(option.id)}>{option.label}</button>)}
  </div>
}

export function renderRequiredLabel(text: string) {
  if (text.endsWith(' *')) {
    return <>{text.slice(0, -2)} <span className="jx-req-star">*</span></>
  }
  return text
}

export type SelectItem = { id: string; name: string; disabled?: boolean }
export function SelectField({ label, items, value, defaultValue, name, change, empty, placeholder, required: mandatory, disabled, clearable }: {
  label: string; items: readonly SelectItem[]; value?: string; defaultValue?: string; name?: string
  change?(value: string): void; empty?: string; placeholder?: string; required?: boolean; disabled?: boolean; clearable?: boolean
}) {
  const id = useId()
  const showPrefixReq = mandatory && !label.endsWith(' *')
  return <div className="jx-field">
    <label htmlFor={id} data-required={showPrefixReq || undefined}>{renderRequiredLabel(label)}</label>
    <SelectBox id={id} name={name} items={items} value={value} defaultValue={defaultValue} change={change}
      empty={empty} placeholder={placeholder} required={mandatory} disabled={disabled} clearable={clearable} />
  </div>
}

export function TreeSelectField({
  label, nodes, value, defaultValue, name, change, rootOptionLabel, rootOptionValue, rootAsParent,
  placeholder, required: mandatory, disabled, clearable,
}: {
  label: string; nodes: readonly TreeOptionNode[]; value?: string; defaultValue?: string; name?: string
  change?(value: string): void; rootOptionLabel?: string; rootOptionValue?: string; rootAsParent?: boolean
  placeholder?: string; required?: boolean; disabled?: boolean; clearable?: boolean
}) {
  const id = useId()
  const showPrefixReq = mandatory && !label.endsWith(' *')
  return <div className="jx-field">
    <label htmlFor={id} data-required={showPrefixReq || undefined}>{renderRequiredLabel(label)}</label>
    <TreeSelectBox id={id} name={name} nodes={nodes} value={value} defaultValue={defaultValue} change={change}
      rootOptionLabel={rootOptionLabel} rootOptionValue={rootOptionValue} rootAsParent={rootAsParent}
      placeholder={placeholder} required={mandatory} disabled={disabled} clearable={clearable} />
  </div>
}

export function DateField({ label, value, defaultValue, name, change, placeholder, required: mandatory, disabled, clearable }: {
  label: string; value?: string; defaultValue?: string; name?: string
  change?(value: string): void; placeholder?: string; required?: boolean; disabled?: boolean; clearable?: boolean
}) {
  const id = useId()
  const showPrefixReq = mandatory && !label.endsWith(' *')
  return <div className="jx-field">
    <label htmlFor={id} data-required={showPrefixReq || undefined}>{renderRequiredLabel(label)}</label>
    <DatePickerBox id={id} name={name} value={value} defaultValue={defaultValue} change={change}
      placeholder={placeholder} required={mandatory} disabled={disabled} clearable={clearable} />
  </div>
}

export function CheckList({ label, items, values, change, disabledIds }: {
  label: string; items: readonly SelectItem[]; values: string[]; change(values: string[]): void; disabledIds?: readonly string[]
}) {
  return <fieldset className="jx-check-list"><legend>{label}</legend>
    {items.map(item => {
      const locked = disabledIds?.includes(item.id)
      return <label key={item.id}><input type="checkbox" checked={values.includes(item.id)} disabled={locked}
        onChange={event => change(event.target.checked ? [...values, item.id] : values.filter(id => id !== item.id))} />{item.name}</label>
    })}
  </fieldset>
}

export function useAction(onError: (error: unknown) => void) {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (cause) {
      if (isRequestAborted(cause)) return
      setError(errorMessage(cause))
      if (!(cause instanceof FormValidationError)) onError(cause)
    }
    finally { running.current = false; setBusy(false) }
  }
  return { busy, error, run }
}

export function WorkbenchForm({ title, close, submit, onError, children, submitLabel = '保存', wide, modalClassName }: {
  title: string; close(): void; submit(data: FormData): Promise<void>; onError(error: unknown): void; children: ReactNode; submitLabel?: string; wide?: boolean; modalClassName?: string
}) {
  const { busy, error, run } = useAction(onError)
  const active = useContext(WorkbenchContext)?.active ?? true
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(async () => { await submit(data); close() })
  }
  const cls = [wide ? 'jx-work-modal jx-work-modal-wide' : 'jx-work-modal', modalClassName].filter(Boolean).join(' ')
  return <Modal open={active} title={title} closeLabel="关闭" onClose={() => { if (!busy) close() }} className={cls}>
    <PortalContainerProvider>
      <form className="jx-work-form" onSubmit={onSubmit}>
        {children}
        {error && <p role="alert">{error}</p>}
        <div className="jx-form-actions"><Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? '正在提交…' : submitLabel}</Button></div>
      </form>
    </PortalContainerProvider>
  </Modal>
}

export function field(data: FormData, key: string) { return String(data.get(key) ?? '').trim() }
export function formatDate(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
}

export function useSpace(api: Partial<OperationsApi>, onError: (error: unknown) => void) {
  const workspace = useContext(WorkbenchContext)
  const spaces = useRead('spaces:' + (workspace?.spaceVersion ?? 0), signal => api.spaces?.(signal), onError)
  const locked = workspace?.session.tenantId
  const items = spaces.data?.items ?? []
  const tenant = locked || workspace?.tenantId || items[0]?.tenantId || ''
  return {
    spaces, tenant, locked: !!locked, items,
    select: (id: string) => workspace?.selectTenant(id),
    refresh: workspace?.refreshSpaces ?? spaces.refresh,
  }
}

export function SpacePicker({ items, tenant, change, disabled }: { items: EnterpriseSpace[]; tenant: string; change(id: string): void; disabled?: boolean }) {
  const id = useId()
  const english = useContext(WorkbenchContext)?.locale === 'en'
  const options: SelectOption[] = [
    ...(!items.some(item => item.tenantId === tenant)
      ? [{ id: tenant, name: english ? (tenant ? 'Current workspace' : 'No workspaces') : (tenant ? '当前企业空间' : '暂无企业空间') }]
      : []),
    ...items.map(space => ({ id: space.tenantId, name: space.name })),
  ]
  return <div className="jx-inline-select-field">
    <label htmlFor={id}>{english ? 'Workspace' : '企业空间'}</label>
    <SelectBox id={id} compact items={options} value={tenant} change={change} disabled={disabled} />
  </div>
}

/**
 * 查询栏里的一个筛选项（参照 JNPF 行内查询表单：标签在左、控件在右，控件统一宽度与高度）。
 * 一律使用平台的 SelectBox，不再直接放原生 select，避免同一栏里出现高矮、样式不一的控件。
 */
export function QuerySelect({ label, ariaLabel, value, change, items, empty, disabled }: {
  label: string
  ariaLabel?: string
  value: string
  change(value: string): void
  items: readonly SelectOption[]
  empty?: string
  disabled?: boolean
}) {
  const id = useId()
  return <div className="jx-inline-select-field jx-query-field">
    <label htmlFor={id}>{label}</label>
    <SelectBox id={id} ariaLabel={ariaLabel ?? label} items={items} empty={empty} value={value} change={change} disabled={disabled} />
  </div>
}

/** 查询栏里的日期筛选项，使用平台的 DatePickerBox，和下拉框同高同宽。 */
export function QueryDate({ label, ariaLabel, value, change, placeholder = '不限（今天）' }: {
  label: string
  ariaLabel?: string
  value: string
  change(value: string): void
  placeholder?: string
}) {
  const id = useId()
  return <div className="jx-inline-select-field jx-query-field">
    <label htmlFor={id}>{label}</label>
    <DatePickerBox id={id} ariaLabel={ariaLabel ?? label} value={value} change={change} placeholder={placeholder} />
  </div>
}

export function PermissionSpaceBar({ items, tenant, locked, select, left, actions }: {
  items: EnterpriseSpace[]
  tenant: string
  locked: boolean
  select(id: string): void
  left?: ReactNode
  actions?: ReactNode
}) {
  const showPicker = !locked || items.length > 1
  if (!showPicker && !left && !actions) return null
  return <div className="jx-work-toolbar jx-space-topbar">
    <div className="jx-tools">{left}</div>
    <div className="jx-tools jx-org-space-tools">
      {showPicker && <SpacePicker items={items} tenant={tenant} change={select} disabled={locked} />}
      {actions}
    </div>
  </div>
}

export const statusLabels: Record<string, string> = {
  active: '正常', disabled: '已禁用', locked: '已锁定', pending_approval: '待审批', approved: '已通过', rejected: '已驳回',
  accepted: '已接受', revoked: '已撤销', expired: '已过期', succeeded: '成功', failed: '失败', blocked: '已拦截',
  sent: '已发送', skipped: '已跳过',
}

export const genderLabels: Record<string, string> = {
  male: '男', female: '女', secret: '保密',
}
