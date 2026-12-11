import { useCallback, useState } from 'react'
import { Button, Modal, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { Cpu, Server, ShieldCheck, Thermometer } from 'lucide-react'
import { GpuDetails } from './analysis'
import type { Accelerator, Node } from './api'
import { cardMemory, count, errorText, Feedback, MemoryBar, Metric, ProgressBar, ReadPanel, ResourceTable, SearchBox, segmentedTab, SelectField, Status, matches, useRead, type ViewProps } from './ui'

export function ComputeView(props: ViewProps) {
  const { api, upstream, allowed, onAccessError } = props
  const [tab, setTab] = useState('nodes')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [gpu, setGpu] = useState<string>()
  const [confirmation, setConfirmation] = useState<Node>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()
  const [revision, refresh] = useState(0)
  const state = useRead(useCallback(async (signal: AbortSignal) => {
    const [nodes, cards] = await Promise.all([api.nodes(upstream, signal), api.accelerators(upstream, signal)])
    return { nodes: nodes.items, cards: cards.items }
  }, [api, upstream]), revision)

  async function change() {
    if (!confirmation || pending) return
    setPending(true); setError(undefined)
    try {
      await api.setScheduling(upstream, confirmation.uuid, confirmation.scheduling === 'schedulable')
      setConfirmation(undefined); refresh(value => value + 1)
    } catch (reason) { setError(reason); onAccessError(reason) }
    finally { setPending(false) }
  }
  return <>
    <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{data => {
      const online = data.nodes.filter(row => row.state === 'online').length
      const utilization = data.cards.flatMap(row => row.load?.utilization_pct == null ? [] : [row.load.utilization_pct])
      const cards = data.cards.filter(row => matches(query, row.name, row.node_name, row.uuid) && (filter === 'all' || (filter === 'schedulable' ? row.schedulable : !row.schedulable)))
      const nodes = data.nodes.filter(row => matches(query, row.name, row.hostname, row.gpu_driver) && (filter === 'all' || (filter === 'schedulable' ? row.scheduling === 'schedulable' : row.scheduling !== 'schedulable')))
      return <>
        <div className="inference-kpis">
          <Metric label="在线计算节点" value={online + ' / ' + data.nodes.length} detail="控制面连接状态" icon={<Server size={18} />} />
          <Metric label="物理加速卡" value={data.cards.length} detail={Array.from(new Set(data.cards.map(row => row.name))).join(' · ')} icon={<Cpu size={18} />} />
          <Metric label="可调度加速卡" value={data.cards.filter(row => row.schedulable).length} detail="平台已接管的可用资源" icon={<ShieldCheck size={18} />} />
          <Metric label="平均 GPU 利用率" value={count(utilization.length ? utilization.reduce((a, b) => a + b, 0) / utilization.length : null) + '%'} detail="当前资源采样" icon={<Thermometer size={18} />} />
        </div>
        <div className="inference-filter-bar"><SegmentedTabs label="计算资源类型" items={[segmentedTab('nodes', '计算节点'), segmentedTab('cards', '物理加速卡')]} value={tab} onChange={setTab} />
          <SearchBox label="搜索计算资源" value={query} onChange={setQuery} placeholder="搜索节点、主机名或加速卡" />
          <SelectField label="调度状态" value={filter} onChange={setFilter} options={[{ value: 'all', label: '全部状态' }, { value: 'schedulable', label: '可调度' }, { value: 'cordoned', label: '停止调度' }]} /></div>
        {tab === 'nodes' ? <ResourceTable<Node> title="计算节点" rows={nodes} getRowId={row => row.uuid} empty="暂无匹配的计算节点"
          columns={[
            { id: 'name', title: '节点', sortable: true, render: row => <div className="inference-cell-stack"><strong>{row.name}</strong><span>{row.hostname || '主机名未提供'}</span></div> },
            { id: 'state', title: '连接与调度', sortable: true, render: row => <div className="inference-inline"><Status value={row.state} /><Status value={row.scheduling} /></div> },
            { id: 'gpu_count', title: 'GPU 配置与驱动', sortable: true, render: row => <div className="inference-cell-stack"><strong>{count(row.gpu_count ?? data.cards.filter(card => card.node_uuid === row.uuid).length)} 张 GPU</strong><span>{row.gpu_driver || row.nvidia_driver || '驱动未提供'}</span></div> },
            { id: 'framework', title: '运行时', render: row => <span>{[row.framework, row.framework_version].filter(Boolean).join(' ') || row.runtime_driver || '—'}</span> },
            { id: 'memory', title: '节点显存水位', render: row => {
              const selected = data.cards.filter(card => card.node_uuid === row.uuid)
              const sum = (field: keyof Accelerator) => selected.reduce((n, card) => n + Number(card[field] ?? 0), 0)
              return <MemoryBar total={sum('memory_total_bytes')} allocated={sum('allocated_bytes')} foreign={sum('foreign_bytes')} used={selected.reduce((n, card) => n + (card.load?.memory_used_bytes ?? 0), 0)} />
            } },
            { id: 'actions', title: '操作', render: row => allowed('compute:manage') && <Button size="sm" variant="outline" disabled={row.state !== 'online'} onClick={() => { setError(undefined); setConfirmation(row) }}>{row.scheduling === 'schedulable' ? '停止调度' : '恢复调度'}</Button> },
          ]} /> : <ResourceTable<Accelerator> title="物理加速卡" rows={cards} getRowId={row => row.node_uuid + ':' + row.uuid} empty="暂无匹配的物理加速卡" columns={[
            { id: 'name', title: '加速卡', sortable: true, render: row => <div className="inference-cell-stack"><strong>{row.name}</strong><span>GPU #{row.index} · {row.vendor || '—'}</span></div> },
            { id: 'node_name', title: '所属节点', sortable: true },
            { id: 'health_status', title: '调度与健康', render: row => <div className="inference-cell-stack"><Tag tone={row.schedulable ? 'success' : 'neutral'}>{row.schedulable ? '可调度' : '停止调度'}</Tag><Status value={row.health_status} /></div> },
            { id: 'load', title: 'GPU 利用率', value: row => row.load?.utilization_pct, sortable: true, render: row => <div className="inference-cell-stack"><strong>{count(row.load?.utilization_pct)}%</strong><ProgressBar label={row.name + '利用率'} value={row.load?.utilization_pct} /></div> },
            { id: 'memory', title: '显存 · 已用 / 总量', render: row => <MemoryBar {...cardMemory(row)} /> },
            { id: 'temperature', title: '温度与功耗', render: row => <div className="inference-cell-stack"><span>{count(row.load?.temperature_c)} °C</span><span>{count(row.load?.power_watts)} / {count(row.power_limit_watts ?? row.load?.power_limit_watts)} W</span></div> },
            { id: 'actions', title: '操作', render: row => <Button size="sm" variant="ghost" onClick={() => setGpu(row.uuid)}>详情</Button> },
          ]} />}
      </>
    }}</ReadPanel>
    {gpu && <GpuDetails {...props} gpu={gpu} close={() => setGpu(undefined)} />}
    {confirmation && <Modal open title={(confirmation.scheduling === 'schedulable' ? '停止调度' : '恢复调度') + ' · ' + confirmation.name} closeLabel="关闭" onClose={() => { if (!pending) setConfirmation(undefined) }} className="jx-work-modal">
      <p>{confirmation.scheduling === 'schedulable' ? '停止接收新的推理实例，现有实例继续运行。' : '允许此节点接收新的推理实例。'}</p>
      {error !== undefined && <Feedback danger>{errorText(error, 'compute:manage')}</Feedback>}
      <div className="jx-form-actions"><Button variant="outline" disabled={pending} onClick={() => setConfirmation(undefined)}>取消</Button><Button variant="primary" disabled={pending} onClick={() => void change()}>确认{confirmation.scheduling === 'schedulable' ? '停止调度' : '恢复调度'}</Button></div>
    </Modal>}
  </>
}
