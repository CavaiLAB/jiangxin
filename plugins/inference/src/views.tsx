import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { RequestError } from '@jx/platform/contracts'
import { permissionName, type InferenceApi, type Metrics, type Permission, type Series, type UsageGroup } from './api'

export interface ViewProps {
  api: InferenceApi
  upstream: string
  allowed(permission: Permission): boolean
  onAccessError(error: unknown): void
}

type Load<T> = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'ready'; data: T }
export function useRead<T>(read: (signal: AbortSignal) => Promise<T>, version = 0) {
  const [state, set] = useState<Load<T>>({ kind: 'loading' })
  useEffect(() => {
    const abort = new AbortController()
    set({ kind: 'loading' })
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
export const count = (value: number | null | undefined) => value == null ? '—' : number.format(value)
export const gib = (bytes?: number) => bytes === undefined ? '—' : count(bytes / 1024 ** 3) + ' GiB'
export const dashboardState = (state: string) => ({
  online: '在线', offline: '离线', running: '运行中', stopped: '已停止', starting: '启动中',
  pending: '等待资源', pulling: '拉取中', failed: '失败', cordoned: '已停止调度', schedulable: '可调度', draining: '迁移中',
}[state] ?? state)

export function Table({ title, columns, children, empty }: { title: string; columns: string[]; children: ReactNode; empty?: string }) {
  return <div className="console-table-wrap">
    <table className="console-table" aria-label={title}>
      <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
      <tbody>{children}{empty && <tr><td colSpan={columns.length}>{empty}</td></tr>}</tbody>
    </table>
  </div>
}

export function OverviewView({ api, upstream, onAccessError }: ViewProps) {
  const load = useCallback((signal: AbortSignal) => api.overview(upstream, signal), [api, upstream])
  const state = useRead(load)
  return <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{data => {
    const warnings = data.deployments.filter(deployment => deployment.health !== 'healthy')
    return <>
      <dl className="inference-summary">
        <div><dt>在线节点</dt><dd>{data.nodes.items.filter(row => row.state === 'online').length} / {data.nodes.items.length}</dd></div>
        <div><dt>可调度加速卡</dt><dd>{data.accelerators.items.filter(row => row.schedulable).length} / {data.accelerators.items.length}</dd></div>
        <div><dt>推理服务</dt><dd>{data.deployments.length}</dd></div>
      </dl>
      <h2>需要关注</h2>
      <Table title="需要关注的推理服务" columns={['服务', '状态', '就绪副本']} empty={warnings.length ? undefined : '没有需要关注的推理服务。'}>
        {warnings.map(row => <tr key={row.id}><td>{row.name}</td><td>{dashboardState(row.state)}</td><td>{row.readyReplicas} / {row.desiredReplicas}</td></tr>)}
      </Table>
    </>
  }}</ReadPanel>
}

export const segmentedTab = (value: string, label: string) => ({ id: value + '-tab', value, panelId: value + '-panel', label })

const ranges = [
  segmentedTab('15m', '15 分钟'), segmentedTab('1h', '1 小时'), segmentedTab('6h', '6 小时'),
  segmentedTab('24h', '24 小时'), segmentedTab('168h', '7 天'),
] as const

function SeriesCard({ label, series, format = count }: { label: string; series: Series[]; format?(number: number): string }) {
  return <section className="inference-metric">
    <h2>{label}</h2>
    {series.length === 0 && <p>此时间范围暂无采样。</p>}
    {series.slice(0, 12).map((row, index) => {
      const values = (row.points ?? []).flatMap(point => {
        const value = Array.isArray(point) ? point[1] : point.value
        return typeof value === 'number' && Number.isFinite(value) ? [value] : []
      })
      const recent = values.slice(-32)
      const highest = Math.max(1, ...recent)
      const name = Object.values(row.labels ?? {}).filter(Boolean).join(' · ') || '汇总'
      return <div key={name + index} className="inference-series">
        <span className="inference-ellipsis" title={name}>{name}</span>
        <span className="inference-sparkline" aria-hidden>{recent.map((value, i) => <i key={i} style={{ height: Math.max(4, value / highest * 100) + '%' }} />)}</span>
        <strong>{recent.length ? format(recent[recent.length - 1]!) : '—'}</strong>
      </div>
    })}
  </section>
}

export function MonitoringView({ api, upstream, onAccessError }: ViewProps) {
  const [range, setRange] = useState('1h')
  const load = useCallback((signal: AbortSignal) => api.metrics(upstream, range, signal), [api, upstream, range])
  const state = useRead(load)
  return <>
    <SegmentedTabs label="监控时间范围" items={ranges} value={range} onChange={setRange} />
    <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{(data: Metrics) => <>
      {data.monitor.stale && <Feedback>当前监控数据已过采集周期。</Feedback>}
      <div className="inference-metrics">
        <SeriesCard label="首字延迟 P95（ms）" series={data.latency.items} format={seconds => count(seconds * 1000)} />
        <SeriesCard label="并发请求" series={data.running.items} />
        <SeriesCard label="KV Cache 命中率" series={data.kv.items} />
        <SeriesCard label="GPU 利用率" series={data.gpuUtilization.items} />
        <SeriesCard label="GPU 显存" series={data.gpuMemory.items} format={gib} />
      </div>
      <h2>请求分布</h2>
      <Table title="输入与输出 Token 分布" columns={['输入区间', '输出区间', '请求数']} empty={data.distribution.input_output?.length ? undefined : '此时间范围暂无完成的请求。'}>
        {data.distribution.input_output?.map(row => <tr key={row.x + ':' + row.y}><td>{row.x + 1}</td><td>{row.y + 1}</td><td>{count(row.n)}</td></tr>)}
      </Table>
    </>}</ReadPanel>
  </>
}

const usageTabs = [segmentedTab('model', '按模型'), segmentedTab('workspace', '按工作空间'), segmentedTab('member', '按成员'), segmentedTab('deployment', '按部署对账')] as const
export function UsageView({ api, upstream, onAccessError }: ViewProps) {
  const [tab, setTab] = useState('model')
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10))
  const local = useCallback((signal: AbortSignal) => tab === 'deployment'
    ? Promise.resolve({ items: [] }) : api.usage(tab as UsageGroup, day, signal), [api, tab, day])
  const comparison = useCallback((signal: AbortSignal) => tab === 'deployment'
    ? api.reconciledUsage(upstream, day, signal) : Promise.resolve({ rows: [] }), [api, upstream, tab, day])
  const localState = useRead(local)
  const comparisonState = useRead(comparison)
  return <>
    <div className="inference-toolbar">
      <SegmentedTabs label="用量分组" items={usageTabs} value={tab} onChange={setTab} />
      <label>日期 <input type="date" value={day} onChange={event => { if (event.target.value) setDay(event.target.value) }} /></label>
    </div>
    {tab === 'deployment'
      ? <ReadPanel state={comparisonState} permission="usage:read" onAccessError={onAccessError}>{value =>
        <Table title="部署用量对账" columns={['模型路由', 'Kun 请求数', '推理服务请求数', 'Kun Token', '推理服务 Token']} empty={value.rows.length ? undefined : '所选日期暂无用量记录。'}>
          {value.rows.map(row => <tr key={row.servedName}>
            <td>{row.servedName}</td><td>{count(row.kun.requests)}</td><td>{count(row.gpuWorks.requests)}</td>
            <td>{count(row.kun.inputTokens + row.kun.outputTokens)}</td><td>{count(row.gpuWorks.inputTokens + row.gpuWorks.outputTokens)}</td>
          </tr>)}
        </Table>
      }</ReadPanel>
      : <ReadPanel state={localState} permission="usage:read" onAccessError={onAccessError}>{value =>
        <Table title="Kun 用量" columns={['名称或编号', '请求数', '输入 Token', '输出 Token', '积分']} empty={value.items.length ? undefined : '所选日期暂无用量记录。'}>
          {value.items.map(row => <tr key={row.id}><td>{row.id}</td><td>{count(row.requests)}</td><td>{count(row.inputTokens)}</td><td>{count(row.outputTokens)}</td><td>{row.credits == null ? '未计量' : count(row.credits)}</td></tr>)}
        </Table>
      }</ReadPanel>}
  </>
}

export function ComputeView({ api, upstream, allowed, onAccessError }: ViewProps) {
  const [tab, setTab] = useState('nodes')
  const [revision, refresh] = useState(0)
  const [pending, busy] = useState('')
  const [error, setError] = useState<unknown>(null)
  const nodes = useRead(useCallback((signal: AbortSignal) => api.nodes(upstream, signal), [api, upstream]), revision)
  const cards = useRead(useCallback((signal: AbortSignal) => api.accelerators(upstream, signal), [api, upstream]), revision)
  async function change(node: string, cordon: boolean) {
    busy(node); setError(null)
    try {
      await api.setScheduling(upstream, node, cordon)
      refresh(n => n + 1)
    } catch (err) {
      setError(err); onAccessError(err)
    } finally { busy('') }
  }
  return <>
    <SegmentedTabs label="计算资源类型" items={[segmentedTab('nodes', '节点'), segmentedTab('cards', '加速卡')]} value={tab} onChange={setTab} />
    {error !== null && <Feedback danger>{errorText(error, 'compute:manage')}</Feedback>}
    {tab === 'nodes' ? <ReadPanel state={nodes} permission="compute:read" onAccessError={onAccessError}>{data =>
      <Table title="节点" columns={['节点', '状态', '调度', '运行时', '操作']} empty={data.items.length ? undefined : '暂无节点。'}>
        {data.items.map(row => <tr key={row.uuid}>
          <td>{row.name}</td><td><Tag tone={row.state === 'online' ? 'success' : 'neutral'}>{dashboardState(row.state)}</Tag></td>
          <td>{dashboardState(row.scheduling)}</td><td>{row.runtime_driver ?? '—'}</td>
          <td>{allowed('compute:manage') && <Button size="sm" variant="outline" disabled={Boolean(pending) || row.state !== 'online'}
            onClick={() => void change(row.uuid, row.scheduling === 'schedulable')}>
            {row.scheduling === 'schedulable' ? '停止调度' : '恢复调度'}
          </Button>}</td>
        </tr>)}
      </Table>
    }</ReadPanel> : <ReadPanel state={cards} permission="compute:read" onAccessError={onAccessError}>{data =>
      <Table title="加速卡" columns={['加速卡', '节点', '调度', '利用率', '显存', '外部占用']} empty={data.items.length ? undefined : '暂无加速卡。'}>
        {data.items.map(row => <tr key={row.node_uuid + ':' + row.uuid}>
          <td>{row.name} · {row.index}</td><td>{row.node_name}</td><td>{row.schedulable ? '可调度' : '停止调度'}</td>
          <td>{row.load?.utilization_pct === undefined ? '—' : count(row.load.utilization_pct) + '%'}</td>
          <td title={'可分配 ' + gib(row.available_bytes)}>{gib(row.load?.memory_used_bytes ?? row.allocated_bytes)} / {gib(row.memory_total_bytes)}</td>
          <td>{gib(row.foreign_bytes)}</td>
        </tr>)}
      </Table>
    }</ReadPanel>}
  </>
}
