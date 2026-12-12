import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Modal, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer, PortalContainerProvider } from '@jx/ui-kit'
import { Plus } from 'lucide-react'
import { PlacementDetails } from './analysis'
import { VramEstimate } from './charts'
import type { DeployInput, Deployment, Estimate, Instance, Permission } from './api'
import { Card, CopyButton, count, dateTime, DetailGrid, errorText, Feedback, gib, InputField, matches, Metric, ModelName, ProgressBar, ReadPanel, ResourceTable, SearchBox, segmentedTab, SelectField, Status, useRead, type ViewProps } from './ui'

type Confirm = { deployment: Deployment; operation: 'stop' | 'delete' }
const engineName = (row: Deployment) => row.image?.includes('llama.cpp') ? 'llama.cpp' : ({ vllm: 'vLLM', sglang: 'SGLang', callable: 'Callable' }[row.engine ?? ''] ?? row.engine ?? '未提供')
const statusGroup = (row: Deployment) => row.state === 'stopped' ? 'stopped' : row.state === 'failed' ? 'failed' : row.health === 'healthy' ? 'running' : 'starting'

export function DeploymentsView(props: ViewProps) {
  const { api, upstream, allowed, onAccessError } = props
  const [selected, setSelected] = useState<number | undefined>(() => {
    const query = new URLSearchParams(location.search)
    const id = Number(query.get('deployment'))
    return (!query.get('upstream') || query.get('upstream') === upstream) && Number.isSafeInteger(id) && id > 0 ? id : undefined
  })
  const [waiting, wait] = useState<number>()
  const [editing, setEditing] = useState(false)
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>()
  const [revision, invalidate] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState<{ error: unknown; permission: Permission }>()
  const [replicas, setReplicas] = useState('1')
  const [tab, setTab] = useState('instances')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const state = useRead(useCallback((signal: AbortSignal) => api.deployments(upstream, signal), [api, upstream]), revision)
  const refresh = useCallback(() => invalidate(value => value + 1), [])

  useEffect(() => {
    if (waiting === undefined || state.kind !== 'ready') return
    const row = state.data.find(item => item.id === waiting)
    if (row?.readyReplicas || row?.state === 'failed') { wait(undefined); return }
    const timer = setTimeout(refresh, 3000)
    return () => clearTimeout(timer)
  }, [waiting, state, refresh])

  function choose(row: Deployment) {
    setSelected(row.id); setReplicas(String(row.desiredReplicas)); setTab('instances'); setError(undefined); setMessage('')
  }
  async function change(permission: Permission, action: () => Promise<void>, success: string) {
    if (pending) return
    setPending(true); setError(undefined); setMessage('')
    try { await action(); setConfirm(undefined); setMessage(success); refresh() }
    catch (reason) { setError({ error: reason, permission }); onAccessError(reason) }
    finally { setPending(false) }
  }
  return <>
    {message && <Feedback>{message}</Feedback>}
    {error && !confirm && <Feedback danger>{errorText(error.error, error.permission)}</Feedback>}
    <ReadPanel state={state} permission="deployment:read" onAccessError={onAccessError}>{data => {
      const selectedRow = data.find(row => row.id === selected)
      const rows = data.filter(row => (filter === 'all' || statusGroup(row) === filter) && matches(query, row.name, row.modelName, row.servedName, row.nodeNames?.join(' ')))
      return <>
        <div className="inference-stats-strip"><span><i className="inference-status-dot" />运行中 <strong>{data.filter(row => statusGroup(row) === 'running').length}</strong></span><span>启动中 <strong>{data.filter(row => statusGroup(row) === 'starting').length}</strong></span><span>异常 <strong>{data.filter(row => statusGroup(row) === 'failed').length}</strong></span><span>已停止 <strong>{data.filter(row => statusGroup(row) === 'stopped').length}</strong></span><span>就绪副本 <strong>{data.reduce((sum, row) => sum + row.readyReplicas, 0)}</strong></span></div>
        <div className="inference-filter-bar"><SearchBox label="搜索推理服务" value={query} onChange={setQuery} />
          <SelectField label="服务状态" value={filter} onChange={setFilter} options={[{ value: 'all', label: '全部状态' }, ...[ ['running', '运行中'], ['starting', '启动中'], ['failed', '异常'], ['stopped', '已停止'] ].map(([value, label]) => ({ value: value!, label: label! }))]} />
          <div className="inference-toolbar-end">{allowed('deployment:write') && <Button variant="primary" icon={<Plus size={14} />} onClick={() => setEditing(true)}>发起部署</Button>}</div>
        </div>
        <ResourceTable<Deployment> title="推理服务" rows={rows} getRowId={row => String(row.id)} empty="暂无匹配的推理服务" columns={[
          { id: 'name', title: '服务名称', sortable: true, render: row => <div className="inference-cell-stack"><Button variant="ghost" size="sm" onClick={() => choose(row)}>{row.name}</Button><span>#{row.id} · {dateTime(row.createdAt)}</span></div> },
          { id: 'modelName', title: '基础模型', sortable: true, render: row => <ModelName name={row.modelName} /> },
          { id: 'engine', title: '引擎与运行时', sortable: true, render: row => <div className="inference-cell-stack"><Tag tone="neutral">{engineName(row)}</Tag><span className="inference-ellipsis" title={row.image || ''}>{row.image || '镜像未提供'}</span></div> },
          { id: 'nodeNames', title: '运行节点', render: row => <div className="inference-inline">{row.nodeNames?.length ? row.nodeNames.map(name => <Tag key={name} tone="neutral">{name}</Tag>) : '—'}</div> },
          { id: 'servedName', title: '推理路由', sortable: true, render: row => <div className="inference-route"><code>{row.servedName}</code><CopyButton value={row.servedName} label={'复制路由 ' + row.servedName} /></div> },
          { id: 'state', title: '状态与健康', sortable: true, render: row => <div className="inference-cell-stack"><Status value={row.state} healthy={row.health === 'healthy'} /><span>{row.health === 'healthy' ? '健康' : '未就绪'}</span></div> },
          { id: 'readyReplicas', title: '就绪副本', sortable: true, render: row => <strong className="inference-numeric">{row.readyReplicas} / {row.desiredReplicas}</strong> },
          { id: 'actions', title: '操作', render: row => <Button size="sm" variant="ghost" onClick={() => choose(row)}>查看详情</Button> },
        ]} />
        {selected !== undefined && !selectedRow && <Feedback>指定的部署已移除或尚未出现在列表中。</Feedback>}
        {selectedRow && <Drawer open title={'部署详情 · ' + selectedRow.name} closeLabel="关闭部署详情" width={960} onClose={() => setSelected(undefined)}>
          <div className="inference-split"><div className="inference-inline"><Status value={selectedRow.state} healthy={selectedRow.health === 'healthy'} /><Tag tone="neutral">{engineName(selectedRow)}</Tag></div>
            <div className="inference-route"><code>{selectedRow.servedName}</code><CopyButton value={selectedRow.servedName} label="复制推理路由" /></div></div>
          <div className="inference-detail-actions">
            {allowed('deployment:write') && <form className="inference-inline" onSubmit={event => {
              event.preventDefault()
              const desired = Number(replicas)
              void change('deployment:write', async () => { await api.scale(upstream, selectedRow.id, desired); wait(desired > 0 ? selectedRow.id : undefined) }, '已更新副本数。')
            }}><InputField label="副本数" type="number" min={0} max={1024} required value={replicas} onChange={event => setReplicas(event.target.value)} /><Button variant="outline" type="submit" disabled={pending}>调整副本</Button></form>}
            {allowed('model:write') && <Button variant="outline" disabled={pending || !selectedRow.readyReplicas} onClick={() => void change('model:write', () => api.publish(upstream, selectedRow.id), '候选模型已登记，可到「模型服务」配置。')}>发布到模型目录</Button>}
            {allowed('deployment:retire') && <><Button variant="outline" disabled={pending || selectedRow.state === 'stopped'} onClick={() => { setError(undefined); setConfirm({ deployment: selectedRow, operation: 'stop' }) }}>停止</Button><Button variant="outline" disabled={pending} onClick={() => { setError(undefined); setConfirm({ deployment: selectedRow, operation: 'delete' }) }}>删除</Button></>}
          </div>
          <Card title="服务与调度概览"><DetailGrid items={[[ '基础模型', <ModelName name={selectedRow.modelName} /> ], [ '运行节点', selectedRow.nodeNames?.join('、') ], [ '推理镜像', selectedRow.image ], [ '放置策略', selectedRow.placementStrategy ], [ '每副本 GPU', count(selectedRow.gpusPerReplica) ], [ 'dGPU 显存上限', gib(selectedRow.vramLimitBytes) ], [ '创建时间', dateTime(selectedRow.createdAt) ], [ '就绪副本', selectedRow.readyReplicas + ' / ' + selectedRow.desiredReplicas ]]} /></Card>
          <SegmentedTabs label="部署详情" items={[segmentedTab('instances', '实例'), segmentedTab('scheduling', '调度分析'), ...(allowed('deployment:logs') ? [segmentedTab('logs', '事件与日志')] : [])]} value={tab} onChange={setTab} />
          {tab === 'scheduling' ? <PlacementDetails {...props} deployment={selectedRow.id} /> : <DeploymentDetails {...props} deploymentId={selectedRow.id} logs={tab === 'logs'} revision={revision} />}
        </Drawer>}
      </>
    }}</ReadPanel>
    {editing && <DeploymentForm {...props} onClose={() => setEditing(false)} onCreated={id => {
      setEditing(false); setSelected(id); wait(id); setReplicas('1'); setTab('instances'); setMessage('已发起部署，正在等待实例就绪。'); refresh()
    }} />}
    {confirm && <Modal open title={(confirm.operation === 'delete' ? '删除部署' : '停止部署') + ' · ' + confirm.deployment.name} closeLabel="关闭" onClose={() => { if (!pending) setConfirm(undefined) }} className="jx-work-modal">
      <p>{confirm.operation === 'delete' ? '确认删除此推理服务？部署配置和实例将被移除。' : '确认停止此推理服务？就绪副本将清零。'}</p>
      {error && <Feedback danger>{errorText(error.error, error.permission)}</Feedback>}
      <div className="jx-form-actions"><Button variant="outline" disabled={pending} onClick={() => setConfirm(undefined)}>取消</Button><Button variant="primary" disabled={pending} onClick={() => void change('deployment:retire', async () => { await api.retire(upstream, confirm.deployment.id, confirm.operation); if (confirm.operation === 'delete') setSelected(undefined) }, confirm.operation === 'delete' ? '已提交删除。' : '已提交停止。')}>{confirm.operation === 'delete' ? '确认删除' : '确认停止'}</Button></div>
    </Modal>}
  </>
}

function DeploymentDetails({ api, upstream, deploymentId, logs, revision, onAccessError }: ViewProps & { deploymentId: number; logs: boolean; revision: number }) {
  const [query, setQuery] = useState('')
  const instances = useRead(useCallback((signal: AbortSignal) => logs ? Promise.resolve({ items: [] }) : api.instances(upstream, deploymentId, signal).then(({ items }) => ({ items })), [api, upstream, deploymentId, logs]), revision)
  const events = useRead(useCallback((signal: AbortSignal) => logs ? api.logs(upstream, deploymentId, signal) : Promise.resolve({ events: { items: [] }, items: { items: [] } }), [api, upstream, deploymentId, logs]), revision)
  return logs ? <ReadPanel state={events} permission="deployment:logs" onAccessError={onAccessError}>{data => {
    const text = data.items.items.filter(row => matches(query, row.level, row.line ?? row.message ?? row.text)).map(row => [row.time_ms ? dateTime(row.time_ms) : '', row.level, row.line ?? row.message ?? row.text].filter(Boolean).join(' ')).join('\n')
    return <><SearchBox label="过滤事件与日志" placeholder="按事件、关键字或日志级别过滤" value={query} onChange={setQuery} />
      <Card title="部署事件"><ol className="inference-timeline">{data.events.items.filter(row => matches(query, row.message, row.code)).map((row, i) => <li key={row.id ?? i}><time>{dateTime(row.created_at ?? row.at_ms)}</time><span>{row.message || row.code}</span></li>)}</ol>{!data.events.items.length && <p className="inference-muted">暂无部署事件。</p>}</Card>
      <Card title="最近实例日志" action={text ? <CopyButton value={text} label="复制日志" /> : undefined}>{text ? <pre className="inference-logs">{text}</pre> : <p className="inference-muted">暂无匹配的实例日志。</p>}</Card></>
  }}</ReadPanel> : <ReadPanel state={instances} permission="deployment:read" onAccessError={onAccessError}>{data => <ResourceTable<Instance> title="部署实例" rows={data.items} getRowId={row => row.uuid} empty="暂无运行实例" columns={[
    { id: 'container_id', title: '容器 / 实例', render: row => <div className="inference-cell-stack"><code title={row.container_id || row.uuid}>{(row.container_id || row.uuid).slice(0, 24)}</code><span>{row.uuid.slice(0, 12)}</span></div> },
    { id: 'node_name', title: '运行节点', render: row => row.node_name || row.node_uuid },
    { id: 'gpu_indexes', title: 'GPU', render: row => <div className="inference-inline">{row.gpu_indexes?.map(index => <Tag key={index} tone="neutral">#{index}</Tag>)}</div> },
    { id: 'vram_limit_bytes', title: 'dGPU 限额', render: row => gib(row.vram_limit_bytes) },
    { id: 'state', title: '状态', render: row => <Status value={row.state} /> },
    { id: 'started_at', title: '启动 / 重启', render: row => <div className="inference-cell-stack"><span>{dateTime(row.started_at)}</span><span>重启 {count(row.restart_count)} 次</span></div> },
  ]} />}</ReadPanel>
}

function DeploymentForm({ api, upstream, onClose, onCreated, onAccessError }: ViewProps & { onClose(): void; onCreated(id: number): void }) {
  const [name, setName] = useState('')
  const [served, setServed] = useState('')
  const [model, setModel] = useState('')
  const [modelSearch, setModelSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selectedSpec, setSpec] = useState('')
  const [card, setCard] = useState('')
  const [nodeFilter, setNodeFilter] = useState('all')
  const [vramLimit, setVramLimit] = useState('')
  const [replicas, setReplicas] = useState('1')
  const [estimate, setEstimate] = useState<{ key: string; report: Estimate }>()
  const [error, setError] = useState<unknown>()
  const [pending, setPending] = useState(false)
  const state = useRead(useCallback(async (signal: AbortSignal) => {
    const [models, cards, templates] = await Promise.all([api.models(upstream, signal), api.accelerators(upstream, signal), api.templates(upstream, page, query, signal)])
    return { models: models.items, cards: cards.items.filter(row => row.schedulable), templates }
  }, [api, upstream, page, query]))
  return <Modal open title="发起部署" closeLabel="关闭部署配置" onClose={() => { if (!pending) onClose() }} className="jx-work-modal jx-work-modal-xl">
    <PortalContainerProvider><ReadPanel state={state} permission="deployment:read" onAccessError={onAccessError}>{data => {
      const specs = data.templates.items.flatMap(template => template.specs.map(spec => ({ key: template.id + ':' + spec.source + ':' + spec.name, label: template.label + ' · ' + spec.name, template, spec })))
      const spec = specs.find(row => row.key === selectedSpec)
      const gpu = data.cards.find(row => row.uuid === card)
      const input: DeployInput | undefined = spec && gpu && model && name.trim() && served.trim() && Number(replicas) > 0 && (vramLimit === '' || Number(vramLimit) > 0) ? {
        name: name.trim(), servedName: served.trim(), modelId: Number(model), templateId: spec.template.id, templateSource: spec.spec.source, templateSpec: spec.spec.name, engine: spec.spec.engine,
        nodeId: gpu.node_uuid, gpuIndexes: [gpu.index], replicas: Number(replicas), vramLimitMiB: gpu.vendor === 'nvidia' && vramLimit !== '' ? Number(vramLimit) : undefined,
      } : undefined
      const key = input ? JSON.stringify(input) : ''
      const report = estimate?.key === key ? estimate.report : undefined
      async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!input || pending) return
        setPending(true); setError(undefined)
        try {
          if (!report?.ok) setEstimate({ key, report: await api.evaluate(upstream, input) })
          else onCreated((await api.deploy(upstream, input)).deploymentId)
        } catch (reason) { setError(reason); onAccessError(reason) }
        finally { setPending(false) }
      }
      const cards = data.cards.filter(row => nodeFilter === 'all' || row.node_uuid === nodeFilter)
      return <form onSubmit={event => void submit(event)}>
        <div className="jx-two-col-form">
          <InputField label="部署名称" required value={name} onChange={event => setName(event.target.value)} />
          <InputField label="推理路由名" required value={served} onChange={event => setServed(event.target.value)} />
          <div className="inference-stack"><SearchBox label="搜索基础模型" placeholder="搜索已登记的模型" value={modelSearch} onChange={setModelSearch} />
            <SelectField label="模型" value={model} onChange={setModel} options={data.models.filter(row => matches(modelSearch, row.name, row.source_id)).map(row => ({ value: String(row.id), label: row.name }))} placeholder="选择已登记的模型" /></div>
          <div className="inference-stack"><div className="inference-inline"><SearchBox label="搜索推理模板" placeholder="搜索推理模板" value={filter} onChange={setFilter} /><Button type="button" variant="outline" onClick={() => { setQuery(filter.trim()); setPage(1); setSpec('') }}>搜索</Button></div>
            <SelectField label="推理模板" value={selectedSpec} onChange={setSpec} options={specs.map(row => ({ value: row.key, label: row.label }))} placeholder="选择模板规格" />
            <div className="inference-inline"><Button size="sm" variant="ghost" type="button" disabled={page <= 1} onClick={() => { setPage(value => value - 1); setSpec('') }}>上一页</Button><span className="inference-muted">第 {page} 页</span><Button size="sm" variant="ghost" type="button" disabled={page * data.templates.pageSize >= data.templates.total} onClick={() => { setPage(value => value + 1); setSpec('') }}>下一页</Button></div></div>
          <SelectField label="计算节点" value={nodeFilter} onChange={value => { setNodeFilter(value); setCard(''); setVramLimit('') }} options={[{ value: 'all', label: '全部可调度节点' }, ...Array.from(new Map(data.cards.map(row => [row.node_uuid, { value: row.node_uuid, label: row.node_name }])).values())]} />
          <SelectField label="部署 GPU" value={card} onChange={value => { setCard(value); setVramLimit('') }} options={cards.map(row => ({ value: row.uuid, label: row.node_name + ' · GPU ' + row.index + ' · ' + row.name + ' · 可用 ' + gib(row.available_bytes) }))} placeholder="选择可调度加速卡" />
        </div>
        <div className="inference-gpu-picker" role="radiogroup" aria-label="可用加速卡">{cards.map(row => <button type="button" role="radio" aria-checked={card === row.uuid} className={'inference-gpu-option ' + (card === row.uuid ? 'selected' : '')} key={row.uuid} onClick={() => { setCard(row.uuid); setVramLimit('') }}><strong>{row.name} · #{row.index}</strong><span>{row.node_name} · 可用 {gib(row.available_bytes)}</span><ProgressBar label={row.name + '可用显存'} value={row.memory_total_bytes ? (row.available_bytes ?? 0) / row.memory_total_bytes * 100 : null} /></button>)}</div>
        <div className="jx-two-col-form">{gpu?.vendor === 'nvidia' && <InputField label="dGPU 显存上限（MiB）" description="为此部署设置单卡硬上限。" type="number" min={1} step={1} value={vramLimit} onChange={event => setVramLimit(event.target.value)} />}
          <InputField label="副本数" type="number" min={1} max={1024} required value={replicas} onChange={event => setReplicas(event.target.value)} /></div>
        {report && <><Feedback danger={!report.ok}>{report.ok ? '部署评估通过。' : '部署评估未通过。'}{report.errors?.map((entry, i) => <span key={i}> {entry.code || entry.field}</span>)}</Feedback><VramEstimate report={report} /></>}
        {error !== undefined && <Feedback danger>{errorText(error, 'deployment:write')}</Feedback>}
        <div className="jx-form-actions"><Button type="button" variant="outline" disabled={pending} onClick={onClose}>取消</Button><Button type="submit" variant="primary" disabled={pending || !input}>{report?.ok ? '确认部署' : '资源预检'}</Button></div>
      </form>
    }}</ReadPanel></PortalContainerProvider>
  </Modal>
}
