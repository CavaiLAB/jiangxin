import { useCallback, useState } from 'react'
import { Button, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { GpuDetails, RequestReceipts } from './analysis'
import type { Metrics, Series, UsageGroup } from './api'
import { count, dashboardState, errorText, Feedback, formatCredits, gib, ReadPanel, segmentedTab, Table, useRead, type ViewProps } from './ui'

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

const usageTabs = [segmentedTab('model', '按模型'), segmentedTab('workspace', '按工作空间'), segmentedTab('member', '按成员')] as const
const upstreamTabs = [...usageTabs, segmentedTab('deployment', '按部署对账')] as const
export function UsageView(props: ViewProps) {
  const { api, upstream, onAccessError } = props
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
      <SegmentedTabs label="用量分组" items={upstream ? upstreamTabs : usageTabs} value={tab} onChange={setTab} />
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
          {value.items.map(row => <tr key={row.id}><td>{row.id}</td><td>{count(row.requests)}</td><td>{count(row.inputTokens)}</td><td>{count(row.outputTokens)}</td><td>{row.credits == null ? '未计量' : formatCredits(row.credits)}</td></tr>)}
        </Table>
      }</ReadPanel>}
    {upstream && <RequestReceipts {...props} day={day} />}
  </>
}

export function ComputeView(props: ViewProps) {
  const { api, upstream, allowed, onAccessError } = props
  const [gpu, selectGpu] = useState<string>()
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
      <Table title="加速卡" columns={['加速卡', '节点', '调度', '利用率', '显存', '外部占用', '详情']} empty={data.items.length ? undefined : '暂无加速卡。'}>
        {data.items.map(row => <tr key={row.node_uuid + ':' + row.uuid}>
          <td>{row.name} · {row.index}</td><td>{row.node_name}</td><td>{row.schedulable ? '可调度' : '停止调度'}</td>
          <td>{row.load?.utilization_pct === undefined ? '—' : count(row.load.utilization_pct) + '%'}</td>
          <td title={'可分配 ' + gib(row.available_bytes)}>{gib(row.load?.memory_used_bytes ?? row.allocated_bytes)} / {gib(row.memory_total_bytes)}</td>
          <td>{gib(row.foreign_bytes)}</td><td><Button variant="ghost" size="sm" onClick={() => selectGpu(row.uuid)}>详情</Button></td>
        </tr>)}
      </Table>
    }</ReadPanel>}
    {tab === 'cards' && gpu && <GpuDetails key={gpu} {...props} gpu={gpu} close={() => selectGpu(undefined)} />}
  </>
}
