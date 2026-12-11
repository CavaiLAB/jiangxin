import { useCallback, useState } from 'react'
import { Button, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { Activity, ArrowUpRight, Download, Layers3, Plus, Server, Zap } from 'lucide-react'
import type { Accelerator, Metrics, Series } from './api'
import { TimeSeriesChart, latest, seriesValues } from './charts'
import { Card, count, EmptyBox, gib, MemoryBar, Metric, ProgressBar, ReadPanel, segmentedTab, SelectField, Status, useRead, type ViewProps } from './ui'
export { ComputeView } from './compute'
export { UsageView } from './usage'

const sum = (cards: Accelerator[], value: (row: Accelerator) => number | null | undefined) => cards.reduce((total, row) => total + (value(row) ?? 0), 0)

export function OverviewView({ api, upstream, upstreamLabel, allowed, navigate, onAccessError }: ViewProps) {
  const state = useRead(useCallback((signal: AbortSignal) => api.overview(upstream, signal), [api, upstream]))
  const signals = useRead(useCallback((signal: AbortSignal) => api.metrics(upstream, '1h', signal), [api, upstream]))
  return <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{data => {
    const cards = data.accelerators.items
    const nodes = data.nodes.items
    const online = nodes.filter(row => row.state === 'online').length
    const available = nodes.filter(row => row.state === 'online' && row.scheduling === 'schedulable').length
    const healthy = data.deployments.filter(row => row.health === 'healthy').length
    const affected = nodes.filter(row => row.state !== 'online' || row.scheduling === 'cordoned').length + data.deployments.length - healthy
    const total = sum(cards, row => row.memory_total_bytes)
    const used = sum(cards, row => row.load?.memory_used_bytes)
    const utilization = cards.flatMap(row => row.load?.utilization_pct == null ? [] : [row.load.utilization_pct])
    const average = utilization.length ? utilization.reduce((a, b) => a + b, 0) / utilization.length : null
    return <>
      <section className="inference-banner">
        <div><div className="inference-inline"><span className="inference-eyebrow">算力与推理</span><Tag tone="success">GPUWorks 控制面在线</Tag></div>
          <h2>{upstreamLabel || upstream}</h2><p className="inference-muted">计算资源、实时信号与推理服务健康态势</p></div>
        <div className="inference-inline">
          {allowed('deployment:write') && <Button variant="primary" icon={<Plus size={14} />} onClick={() => navigate?.('inference-deployments')}>发起推理部署</Button>}
          {allowed('model-file:write') && <Button variant="outline" icon={<Download size={14} />} onClick={() => navigate?.('inference-files')}>下载模型</Button>}
          <Button variant="outline" icon={<Activity size={14} />} onClick={() => navigate?.('inference-monitor')}>查看实时监控</Button>
        </div>
      </section>
      {!!affected && <div className="inference-alert" role="status"><span>{affected} 项资源需要关注，包含离线、暂停调度节点或未就绪服务</span>
        <Button size="sm" variant="ghost" onClick={() => navigate?.('inference-compute')}>查看计算资源 <ArrowUpRight size={13} /></Button></div>}
      <div className="inference-kpis">
        <Metric label="在线节点" value={online + ' / ' + nodes.length} detail={available + ' 可调度 · ' + (nodes.length - available) + ' 暂停或离线'} icon={<Server size={18} />}><ProgressBar label="在线节点比例" value={nodes.length ? online / nodes.length * 100 : 0} /></Metric>
        <Metric label="加速卡池" value={cards.filter(row => row.schedulable).length + ' / ' + cards.length} detail={Array.from(new Set(cards.map(row => row.name))).join(' · ') || '暂无加速卡'}><ProgressBar label="平均 GPU 利用率" value={average} /></Metric>
        <Metric label="集群显存水位" value={gib(used)} detail={'总显存 ' + gib(total)}><MemoryBar total={total} allocated={sum(cards, row => row.allocated_bytes)} foreign={sum(cards, row => row.foreign_bytes)} used={used} /></Metric>
        <Metric label="运行中的推理服务" value={healthy + ' / ' + data.deployments.length} detail={data.deployments.reduce((total, row) => total + row.readyReplicas, 0) + ' 个就绪副本'} icon={<Layers3 size={18} />}><ProgressBar label="推理服务健康比例" value={data.deployments.length ? healthy / data.deployments.length * 100 : 0} /></Metric>
      </div>
      <ReadPanel state={signals} permission="compute:read" onAccessError={onAccessError}>{metrics => <Card title="实时推理黄金信号 · 最近 1 小时"
        action={<Button variant="ghost" size="sm" onClick={() => navigate?.('inference-monitor')}>查看监控 <ArrowUpRight size={14} /></Button>}>
        <GoldenSignals data={metrics} compact />
      </Card>}</ReadPanel>
      <div className="inference-two-col">
        <Card title="各节点算力与显存水位">{!nodes.length && <EmptyBox label="暂无计算节点" />}
          {nodes.map(node => {
            const selected = cards.filter(card => card.node_uuid === node.uuid)
            return <div className="inference-node-summary" key={node.uuid}><div className="inference-split"><strong>{node.name}</strong><div className="inference-inline"><Status value={node.state} /><Status value={node.scheduling} /></div></div>
              <p className="inference-muted">{node.hostname || node.name} · {selected.length} 张加速卡</p>
              <MemoryBar total={sum(selected, row => row.memory_total_bytes)} allocated={sum(selected, row => row.allocated_bytes)} foreign={sum(selected, row => row.foreign_bytes)} used={sum(selected, row => row.load?.memory_used_bytes)} /></div>
          })}
        </Card>
        <Card title="活跃推理服务与健康态势">{!data.deployments.length && <EmptyBox label="暂无推理服务" />}
          {[...data.deployments].sort((a, b) => Number(a.health === 'healthy') - Number(b.health === 'healthy')).map(row => <div className={'inference-service-summary ' + (row.health !== 'healthy' ? 'inference-attention' : '')} key={row.id}>
            <div className="inference-split"><strong>{row.name}</strong><Status value={row.state} healthy={row.health === 'healthy'} /></div>
            <div className="inference-split"><span className="inference-muted">{row.engine || '引擎未提供'} · <code>{row.servedName}</code></span><strong>{row.readyReplicas} / {row.desiredReplicas}</strong></div>
          </div>)}
        </Card>
      </div>
    </>
  }}</ReadPanel>
}

export function GoldenSignals({ data, compact = false }: { data: Metrics; compact?: boolean }) {
  const latencyValues = data.latency.items.flatMap(row => { const value = latest([row]); return value == null ? [] : [value] })
  const kvValues = data.kv.items.flatMap(row => { const value = latest([row]); return value == null ? [] : [value] })
  const latency = latencyValues.length ? Math.max(...latencyValues) : null
  const kv = kvValues.length ? kvValues.reduce((a, b) => a + b, 0) / kvValues.length : null
  const utilization = seriesValues(data.gpuUtilization.items)
  const tokenRate = data.monitor.signals?.find(signal => signal.key === 'token_rate' && signal.collected)?.value
  return <div className={'inference-kpis ' + (compact ? 'inference-signals' : 'inference-kpis-five')}>
    <Metric label="首字延迟 P95" value={count(latency == null ? null : latency * 1000) + ' ms'} detail="当前采样" icon={<Zap size={16} />} />
    <Metric label="并发请求" value={count(latest(data.running.items))} detail="当前在途请求" />
    <Metric label="KV Cache 命中率" value={count(kv == null ? null : kv * 100) + '%'} detail="当前采样" />
    {compact ? <Metric label="Token 吞吐" value={count(tokenRate) + ' /s'} detail="近期输入与输出" /> : <>
      <Metric label="GPU 利用率" value={count(utilization.length ? Math.max(...utilization) : null) + '%'} detail={'均值 ' + count(utilization.length ? utilization.reduce((a, b) => a + b, 0) / utilization.length : null) + '%'} />
      <Metric label="GPU 已用显存" value={gib(latest(data.gpuMemory.items))} detail="当前集群采样" />
    </>}
  </div>
}

const ranges = [segmentedTab('15m', '15 分钟'), segmentedTab('1h', '1 小时'), segmentedTab('6h', '6 小时'), segmentedTab('24h', '24 小时'), segmentedTab('168h', '7 天')] as const
export function MonitoringView({ api, upstream, onAccessError }: ViewProps) {
  const [range, setRange] = useState('1h')
  const [deployment, setDeployment] = useState('all')
  const state = useRead(useCallback((signal: AbortSignal) => api.metrics(upstream, range, signal), [api, upstream, range]))
  const deployments = useRead(useCallback((signal: AbortSignal) => api.deployments(upstream, signal), [api, upstream]))
  const filter = (rows: Series[]) => deployment === 'all' ? rows : rows.filter(row => {
    const labels = row.labels ?? {}
    const service = deployments.kind === 'ready' ? deployments.data.find(row => String(row.id) === deployment) : undefined
    return Object.values(labels).some(value => value === deployment || value === service?.servedName || value === service?.name)
  })
  return <>
    <div className="inference-filter-bar"><SegmentedTabs label="监控时间范围" items={ranges} value={range} onChange={setRange} />
      <SelectField label="部署服务" value={deployment} onChange={setDeployment} options={[{ value: 'all', label: '全部服务' }, ...(deployments.kind === 'ready' ? deployments.data.map(row => ({ value: String(row.id), label: row.name })) : [])]} />
    </div>
    <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{data => {
      const filtered = { ...data, latency: { items: filter(data.latency.items) }, running: { items: filter(data.running.items) }, kv: { items: filter(data.kv.items) } }
      const distribution = data.distribution.input_output ?? []
      const total = distribution.reduce((sum, row) => sum + row.n, 0)
      return <>
        <div className="inference-split"><Tag tone={data.monitor.stale ? 'neutral' : 'success'}>{data.monitor.stale ? '数据已过采集周期' : '实时采样'}</Tag>
          <span className="inference-muted">采集时间 {data.monitor.as_of ? new Date(data.monitor.as_of).toLocaleString('zh-CN') : '未提供'}</span></div>
        <GoldenSignals data={filtered} />
        <div className="inference-two-col">
          <TimeSeriesChart title="首字延迟 P95（ms）" series={filtered.latency.items} format={value => count(value * 1000)} />
          <TimeSeriesChart title="并发请求" series={filtered.running.items} />
          <TimeSeriesChart title="KV Cache 命中率" series={filtered.kv.items} format={value => count(value * 100) + '%'} />
          <TimeSeriesChart title="GPU 利用率" series={data.gpuUtilization.items} format={value => count(value) + '%'} />
          <TimeSeriesChart title="GPU 显存（GiB）" series={data.gpuMemory.items} format={gib} />
          <Card title="输入与输出 Token 请求分布">{!distribution.length ? <EmptyBox label="此时间范围暂无完成的请求" /> :
            distribution.map((row, index) => <div className="inference-distribution-row" key={index}>
              <span>输入区间 {row.x + 1} · 输出区间 {row.y + 1}</span><ProgressBar label={'请求区间 ' + (index + 1)} value={total ? row.n / total * 100 : 0} /><strong>{count(row.n)} 次 · {count(total ? row.n / total * 100 : 0)}%</strong>
            </div>)}</Card>
        </div>
      </>
    }}</ReadPanel>
  </>
}
