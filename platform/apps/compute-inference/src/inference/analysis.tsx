import { useCallback, useState, type FormEvent } from 'react'
import { Button, Modal, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer, PortalContainerProvider } from '@jx/ui-kit'
import { Download, FolderPlus, Grid2X2, List, PackageOpen } from 'lucide-react'
import type { FileRecord, InferenceModel, ModelDownload, UsageReceipt } from './api'
import { Card, cardMemory, CopyButton, count, dateTime, DetailGrid, errorText, Feedback, gib, InputField, matches, MemoryBar, ModelName, ProgressBar, ReadPanel, ResourceTable, SearchBox, segmentedTab, SelectField, Status, useRead, type ViewProps } from './ui'

const sourceName = (source?: string | null) => ({ huggingface: 'Hugging Face', modelscope: 'ModelScope', local: '本地目录' }[source ?? ''] ?? source ?? '未提供')
export function FilesView(props: ViewProps) {
  const { api, upstream, allowed, onAccessError } = props
  const [revision, refresh] = useState(0)
  const [action, setAction] = useState<'download' | 'register'>()
  const [selected, setSelected] = useState<InferenceModel>()
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('all')
  const [view, setView] = useState('list')
  const state = useRead(useCallback((signal: AbortSignal) => api.files(upstream, signal), [api, upstream]), revision)
  return <>
    <div className="inference-filter-bar"><SearchBox label="搜索模型文件" placeholder="搜索模型名称或仓库" value={query} onChange={setQuery} />
      <SelectField label="模型来源" value={source} onChange={setSource} options={[{ value: 'all', label: '全部来源' }, ...['huggingface', 'modelscope', 'local'].map(value => ({ value, label: sourceName(value) }))]} />
      <div className="inference-view-toggle"><Button aria-label="列表视图" aria-pressed={view === 'list'} variant={view === 'list' ? 'outline' : 'ghost'} icon={<List size={15} />} onClick={() => setView('list')} /><Button aria-label="卡片视图" aria-pressed={view === 'grid'} variant={view === 'grid' ? 'outline' : 'ghost'} icon={<Grid2X2 size={15} />} onClick={() => setView('grid')} /></div>
      <div className="inference-toolbar-end">{allowed('model-file:write') && <><Button variant="outline" icon={<FolderPlus size={14} />} onClick={() => setAction('register')}>登记现有目录</Button><Button variant="primary" icon={<Download size={14} />} onClick={() => setAction('download')}>下载模型</Button></>}</div>
    </div>
    <ReadPanel state={state} permission="model-file:read" onAccessError={onAccessError}>{data => {
      const models = data.items.map(row => row.model).filter(row => (source === 'all' || row.source === source) && matches(query, row.name, row.source_id))
      const columns = [
        { id: 'name', title: '模型', sortable: true, render: (model: InferenceModel) => <div className="inference-cell-stack"><ModelName name={model.name} /><span>{model.source_id || '—'}</span></div> },
        { id: 'source', title: '来源', sortable: true, render: (model: InferenceModel) => <Tag tone="neutral">{sourceName(model.source)}</Tag> },
        { id: 'modalities', title: '模态与上下文', render: (model: InferenceModel) => <div className="inference-cell-stack"><span>{model.input_modalities?.join(' / ') || '未提供模态'}</span><span>{count(model.context_length)} Token</span></div> },
        { id: 'weight_gib', title: '权重大小', sortable: true, render: (model: InferenceModel) => count(model.weight_gib) + ' GiB' },
        { id: 'presence', title: '节点副本', render: (model: InferenceModel) => <div className="inference-cell-stack"><span>{model.presence ? Object.entries(model.presence).filter(([, value]) => typeof value === 'number').map(([state, value]) => state + ' ' + value).join(' · ') || '查看节点明细' : '查看节点明细'}</span><Button size="sm" variant="ghost" aria-label={'查看 ' + model.name + ' 的副本'} onClick={() => setSelected(model)}>查看副本</Button></div> },
      ]
      return view === 'grid' && models.length ? <div className="inference-model-grid">{models.map(model => <Card key={model.id} title={model.name} action={<PackageOpen size={18} />}>
        <ModelName name={model.name} /><p className="inference-muted">{model.source_id}</p><div className="inference-inline"><Tag tone="neutral">{sourceName(model.source)}</Tag><Tag tone="neutral">{model.input_modalities?.join(' / ') || '模态未提供'}</Tag></div>
        <DetailGrid items={[[ '权重', count(model.weight_gib) + ' GiB' ], [ '上下文', count(model.context_length) + ' Token' ]]} />
        <Button variant="outline" onClick={() => setSelected(model)}>查看副本</Button>
      </Card>)}</div> : <ResourceTable title="模型文件" rows={models} getRowId={row => String(row.id)} columns={columns} empty="暂无匹配的模型文件" />
    }}</ReadPanel>
    {action && <FileForm {...props} action={action} close={() => setAction(undefined)} saved={() => { setAction(undefined); refresh(value => value + 1) }} />}
    {selected && <FileCopies {...props} model={selected} close={() => setSelected(undefined)} />}
  </>
}

function FileCopies({ api, upstream, onAccessError, model, close }: ViewProps & { model: InferenceModel; close(): void }) {
  const state = useRead(useCallback((signal: AbortSignal) => api.file(upstream, model.id, signal), [api, upstream, model.id]))
  return <Drawer open title={'节点副本 · ' + model.name} closeLabel="关闭副本详情" width={680} onClose={close}>
    <ModelName name={model.name} /><DetailGrid items={[[ '来源', sourceName(model.source) ], [ '仓库', model.source_id ], [ '权重', count(model.weight_gib) + ' GiB' ], [ '上下文', count(model.context_length) + ' Token' ]]} />
    <ReadPanel state={state} permission="model-file:read" onAccessError={onAccessError}>{({ nodes }) =>
      <ResourceTable<FileRecord['nodes'][number]> title="节点副本" rows={nodes} getRowId={row => row.node_uuid} empty="暂无节点副本" columns={[
        { id: 'node_name', title: '计算节点', sortable: true }, { id: 'state', title: '状态', render: row => <Status value={row.state} /> },
        { id: 'size_bytes', title: '大小', sortable: true, render: row => gib(row.size_bytes) },
        { id: 'progress', title: '进度', render: row => <div className="inference-cell-stack"><ProgressBar label={row.node_name + '模型副本进度'} value={row.progress == null ? null : row.progress * 100} /><span>{row.progress == null ? '未提供' : count(row.progress * 100) + '%'}</span></div> },
      ]} />}
    </ReadPanel>
  </Drawer>
}

function FileForm({ api, upstream, action, close, saved, onAccessError }: ViewProps & { action: 'download' | 'register'; close(): void; saved(): void }) {
  const [provider, setProvider] = useState<ModelDownload['provider']>('huggingface')
  const [node, setNode] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>()
  const state = useRead(useCallback((signal: AbortSignal) => api.fileNodes(upstream, signal), [api, upstream]))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !node) return
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()
    setBusy(true); setFailure(undefined)
    try {
      if (action === 'download') await api.download(upstream, { provider, name: value('name'), nodeId: node, repository: value('source') })
      else await api.register(upstream, { name: value('name'), nodeId: node, sourceId: value('source'), path: value('path') })
      saved()
    } catch (error) { setFailure(error); onAccessError(error) }
    finally { setBusy(false) }
  }
  return <Modal open title={action === 'download' ? '下载模型' : '登记现有目录'} closeLabel="关闭" onClose={() => { if (!busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <PortalContainerProvider><ReadPanel state={state} permission="model-file:read" onAccessError={onAccessError}>{nodes => <form onSubmit={event => void submit(event)}>
      <div className="jx-two-col-form">
        {action === 'download' && <SelectField label="模型仓库" value={provider} onChange={value => setProvider(value as ModelDownload['provider'])} options={['huggingface', 'modelscope'].map(value => ({ value, label: sourceName(value) }))} />}
        <InputField label="显示名称" name="name" required />
        <InputField label={action === 'download' ? '仓库编号' : '来源标识'} name="source" placeholder="组织/模型" required />
        {action === 'register' && <InputField label="节点目录" name="path" placeholder="/data/models/..." required />}
        <SelectField label="计算节点" name="node" value={node} onChange={setNode} options={nodes.items.filter(row => row.state === 'online').map(row => ({ value: row.uuid, label: row.name }))} placeholder="选择在线节点" />
      </div>
      {failure !== undefined && <Feedback danger>{errorText(failure, 'model-file:write')}</Feedback>}
      <div className="jx-form-actions"><Button variant="outline" type="button" disabled={busy} onClick={close}>取消</Button><Button variant="primary" type="submit" disabled={busy || !node}>{action === 'download' ? '提交下载' : '登记目录'}</Button></div>
    </form>}</ReadPanel></PortalContainerProvider>
  </Modal>
}

export function GpuDetails({ api, upstream, onAccessError, gpu, close }: ViewProps & { gpu: string; close(): void }) {
  const state = useRead(useCallback((signal: AbortSignal) => api.cardScheduling(upstream, gpu, signal), [api, upstream, gpu]))
  return <Drawer open title="加速卡详情" closeLabel="关闭加速卡详情" width={800} onClose={close}>
    <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{data => <>
      <Card title={data.accelerator.name || '加速卡'} action={<Status value={data.accelerator.health_status} />}>
        <DetailGrid items={[[ '计算节点', data.accelerator.node_name ], [ '卡序号', '#' + data.accelerator.index ], [ '分配状态', <Status value={data.accelerator.allocation_state} /> ], [ 'GPU 利用率', count(data.accelerator.load?.utilization_pct) + '%' ], [ '温度', count(data.accelerator.load?.temperature_c) + ' °C' ], [ '功耗', count(data.accelerator.load?.power_watts) + ' W' ]]} />
        <MemoryBar {...cardMemory(data.accelerator)} /><p className="inference-muted">可分配 {gib(data.accelerator.available_bytes)}</p>
      </Card>
      <ResourceTable title="平台实例占用" rows={data.occupants} getRowId={row => row.instance_uuid} empty="暂无平台实例占用" columns={[
        { id: 'deployment_name', title: '推理部署', sortable: true }, { id: 'instance_uuid', title: '实例', render: row => <code title={row.instance_uuid}>{row.instance_uuid.slice(0, 12)}</code> },
        { id: 'limit_bytes', title: 'dGPU 限额', sortable: true, render: row => gib(row.limit_bytes) }, { id: 'state', title: '状态', render: row => <Status value={row.state} /> },
      ]} />
      <ResourceTable title="外部进程占用" rows={data.externalProcesses} getRowId={row => String(row.pid)} empty="暂无外部进程占用" columns={[
        { id: 'name', title: '进程', sortable: true }, { id: 'pid', title: 'PID', sortable: true }, { id: 'memory_bytes', title: '显存', sortable: true, render: row => gib(row.memory_bytes) },
      ]} />
    </>}</ReadPanel>
  </Drawer>
}

export function PlacementDetails({ api, upstream, onAccessError, deployment }: ViewProps & { deployment: number }) {
  const state = useRead(useCallback((signal: AbortSignal) => api.deploymentScheduling(upstream, deployment, signal), [api, upstream, deployment]))
  return <ReadPanel state={state} permission="deployment:read" onAccessError={onAccessError}>{data => <>
    <p className="inference-muted">已选节点 {data.status.node_names?.join('、') || '尚未分配'}{data.status.placement_status?.reason && ' · ' + data.status.placement_status.reason}</p>
    <ResourceTable title="候选计算节点" rows={data.candidates} getRowId={row => row.uuid || row.node_name || row.name || ''} empty="暂无候选节点" columns={[
      { id: 'name', title: '节点', render: row => row.name || row.node_name || row.uuid || '—' },
      { id: 'status', title: '调度状态', render: row => <Status value={row.status} /> },
      { id: 'reason', title: '原因', render: row => row.detail || row.reason || row.reason_code || '—' },
    ]} />
  </>}</ReadPanel>
}

export function RequestReceipts(props: ViewProps & { day: string; query?: string }) {
  const { api, upstream, day, onAccessError, allowed, query = '' } = props
  const [selected, setSelected] = useState<UsageReceipt>()
  const state = useRead(useCallback((signal: AbortSignal) => api.receipts(upstream, day, signal), [api, upstream, day]))
  return <><h2>请求记录</h2><ReadPanel state={state} permission="usage:read" onAccessError={onAccessError}>{data =>
    <ResourceTable title="Kun 推理请求" rows={data.items.filter(row => matches(query, row.servedName, row.requestId))} getRowId={row => row.id} empty="所选日期暂无请求" columns={[
      { id: 'at', title: '时间', sortable: true, render: row => dateTime(row.at) }, { id: 'servedName', title: '模型', sortable: true },
      { id: 'requestId', title: '请求编号', render: row => <code>{row.requestId || '—'}</code> },
      { id: 'tokens', title: '输入 / 输出 Token', render: row => count(row.inputTokens) + ' / ' + count(row.outputTokens) },
      { id: 'actions', title: '操作', render: row => row.requestId && allowed('trace:read') && <Button size="sm" variant="ghost" onClick={() => setSelected(row)}>查看追踪</Button> },
    ]} />}</ReadPanel>
    {selected && <TraceDetail {...props} receipt={selected} close={() => setSelected(undefined)} />}
  </>
}

function TraceDetail({ api, onAccessError, receipt, close }: ViewProps & { receipt: UsageReceipt; close(): void }) {
  const state = useRead(useCallback((signal: AbortSignal) => api.trace(receipt.id, signal), [api, receipt.id]))
  return <Drawer open title={'请求追踪 · ' + receipt.requestId} closeLabel="关闭请求追踪" width={820} onClose={close}>
    <div className="inference-inline"><code>{receipt.requestId}</code><CopyButton value={receipt.requestId || receipt.id} label="复制请求编号" /></div>
    <ReadPanel state={state} permission="trace:read" onAccessError={onAccessError}>{data => <>
      {!data.requests.length && <Feedback>推理服务没有返回此请求的采样记录。</Feedback>}
      {data.requests.map(row => {
        const queue = row.engine_queue_ms
        const prefill = row.engine_prefill_ms ?? (row.ttft_ms != null && queue != null ? Math.max(0, row.ttft_ms - queue) : row.ttft_ms)
        const decode = row.engine_decode_ms ?? (row.end_ms != null && row.received_ms != null && row.ttft_ms != null ? Math.max(0, row.end_ms - row.received_ms - row.ttft_ms) : null)
        const phases = [{ label: '排队 Queue', value: queue }, { label: '预填充 Prefill', value: prefill }, { label: '解码 Decode', value: decode }]
        const duration = Math.max(1, phases.reduce((sum, phase) => sum + Math.max(0, phase.value ?? 0), 0))
        return <Card key={row.id} title={row.trace_id || row.id} action={<Tag tone={row.status === 200 ? 'success' : 'neutral'}>{row.outcome || row.status || '已采样'}</Tag>}>
          <DetailGrid items={[[ 'TTFT 首字', count(row.ttft_ms) + ' ms' ], [ 'TPOT 每 Token', count(row.tpot_ms) + ' ms' ], [ '输入 Token', count(row.prompt_tokens ?? receipt.inputTokens) ], [ '输出 Token', count(row.completion_tokens ?? receipt.outputTokens) ]]} />
          <div className="inference-waterfall">{phases.map((phase, index) => <div key={phase.label}><span>{phase.label}</span><div><i className={'inference-phase-' + index} style={{ marginLeft: (phases.slice(0, index).reduce((sum, previous) => sum + Math.max(0, previous.value ?? 0), 0) / duration * 100) + '%', width: (Math.max(0, phase.value ?? 0) / duration * 100) + '%' }} /></div><strong>{count(phase.value)} ms</strong></div>)}</div>
        </Card>
      })}
    </>}</ReadPanel>
  </Drawer>
}
