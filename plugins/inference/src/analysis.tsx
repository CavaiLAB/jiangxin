import { useCallback, useState, type FormEvent } from 'react'
import { Button, Modal, SegmentedTabs } from '@deepseek-ai/dsh-client-ui-primitives'
import { FormInput } from '@jx/ui-kit'
import type { FileRecord, ModelDownload, UsageReceipt } from './api'
import { count, dashboardState, errorText, Feedback, gib, ReadPanel, segmentedTab, Table, useRead, type ViewProps } from './ui'

export function FilesView({ api, upstream, allowed, onAccessError }: ViewProps) {
  const [revision, refresh] = useState(0)
  const [action, selectAction] = useState<'download' | 'register'>()
  const [selected, selectFile] = useState<FileRecord['model']>()
  const load = useCallback((signal: AbortSignal) => api.files(upstream, signal), [api, upstream])
  const state = useRead(load, revision)
  return <>
    <div className="inference-toolbar">
      <Button variant="outline" onClick={() => refresh(value => value + 1)}>刷新</Button>
      {allowed('model-file:write') && <>
        <Button variant="primary" onClick={() => selectAction('download')}>下载模型</Button>
        <Button variant="outline" onClick={() => selectAction('register')}>登记现有目录</Button>
      </>}
    </div>
    <ReadPanel state={state} permission="model-file:read" onAccessError={onAccessError}>{data =>
      <Table title="模型文件" columns={['模型', '来源', '大小', '节点副本']} empty={data.items.length ? undefined : '暂无模型文件。'}>
        {data.items.map(({ model }) => <tr key={model.id}>
          <td>{model.name}</td><td>{model.source_id ?? model.source ?? '—'}</td>
          <td>{model.weight_gib == null ? '—' : count(model.weight_gib) + ' GiB'}</td>
          <td><Button size="sm" variant="ghost" aria-label={`查看 ${model.name} 的副本`} onClick={() => selectFile(model)}>查看副本</Button></td>
        </tr>)}
      </Table>
    }</ReadPanel>
    {action && <FileForm api={api} upstream={upstream} allowed={allowed} onAccessError={onAccessError} action={action}
      close={() => selectAction(undefined)} saved={() => { selectAction(undefined); refresh(value => value + 1) }} />}
    {selected && <FileCopies api={api} upstream={upstream} onAccessError={onAccessError} model={selected} close={() => selectFile(undefined)} />}
  </>
}

function FileCopies({ api, upstream, onAccessError, model, close }: Omit<ViewProps, 'allowed'> & {
  model: FileRecord['model']; close(): void
}) {
  const state = useRead(useCallback((signal: AbortSignal) => api.file(upstream, model.id, signal), [api, upstream, model.id]))
  return <Modal open title={'节点副本 · ' + model.name} closeLabel="关闭" onClose={close} className="jx-work-modal">
    <ReadPanel state={state} permission="model-file:read" onAccessError={onAccessError}>{({ nodes }) =>
      <Table title="节点副本" columns={['计算节点', '状态', '大小']} empty={nodes.length ? undefined : '暂无节点副本。'}>
        {nodes.map(node => <tr key={node.node_uuid}>
          <td>{node.node_name}</td><td>{dashboardState(node.state)}</td><td>{gib(node.size_bytes)}</td>
        </tr>)}
      </Table>
    }</ReadPanel>
  </Modal>
}

function FileForm({ api, upstream, action, close, saved, onAccessError }: ViewProps & {
  action: 'download' | 'register'; close(): void; saved(): void
}) {
  const [provider, setProvider] = useState<ModelDownload['provider']>('huggingface')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const data = useRead(useCallback((signal: AbortSignal) => api.fileNodes(upstream, signal), [api, upstream]))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()
    const name = value('name')
    const nodeId = value('node')
    if (!name || !nodeId) return
    setBusy(true); setFailure(null)
    try {
      if (action === 'download') await api.download(upstream, { provider, name, nodeId, repository: value('source') })
      else await api.register(upstream, { name, nodeId, sourceId: value('source'), path: value('path') })
      saved()
    } catch (error) { setFailure(error); onAccessError(error) }
    finally { setBusy(false) }
  }
  return <Modal open title={action === 'download' ? '下载模型' : '登记现有目录'} closeLabel="关闭"
    onClose={() => { if (!busy) close() }} className="jx-work-modal">
    <ReadPanel state={data} permission="model-file:read" onAccessError={onAccessError}>{nodes => <form className="inference-form" onSubmit={event => void submit(event)}>
      {action === 'download' && <label>模型仓库<select value={provider} onChange={event => setProvider(event.target.value as ModelDownload['provider'])}>
        <option value="huggingface">Hugging Face</option><option value="modelscope">ModelScope</option>
      </select></label>}
      <label>显示名称<FormInput name="name" required /></label>
      <label>{action === 'download' ? '仓库编号' : '来源标识'}<FormInput name="source" placeholder="组织/模型" required /></label>
      {action === 'register' && <label>节点目录<FormInput name="path" placeholder="/data/models/..." required /></label>}
      <label>计算节点<select name="node" required>
        <option value="">选择在线节点</option>
        {nodes.items.filter(node => node.state === 'online').map(node => <option key={node.uuid} value={node.uuid}>{node.name}</option>)}
      </select></label>
      {failure !== null && <Feedback danger>{errorText(failure, 'model-file:write')}</Feedback>}
      <div className="inference-toolbar">
        <Button variant="outline" type="button" disabled={busy} onClick={close}>取消</Button>
        <Button variant="primary" type="submit" disabled={busy}>{action === 'download' ? '提交下载' : '登记目录'}</Button>
      </div>
    </form>}</ReadPanel>
  </Modal>
}

export function GpuDetails({ api, upstream, onAccessError, gpu, close }: ViewProps & { gpu: string; close(): void }) {
  const [section, select] = useState('overview')
  const state = useRead(useCallback((signal: AbortSignal) => api.cardScheduling(upstream, gpu, signal), [api, upstream, gpu]))
  return <section className="inference-detail">
    <div className="inference-toolbar"><h2>加速卡详情</h2><Button variant="ghost" onClick={close}>关闭详情</Button></div>
    <SegmentedTabs label="加速卡详情" items={[segmentedTab('overview', '概况'), segmentedTab('allocation', '调度分析')]} value={section} onChange={select} />
    <ReadPanel state={state} permission="compute:read" onAccessError={onAccessError}>{data => section === 'overview'
      ? <p>{data.accelerator.node_name} · {data.accelerator.name} · 可分配 {gib(data.accelerator.available_bytes)}</p>
      : <>
        <Table title="平台实例占用" columns={['推理部署', '实例', '状态']} empty={data.occupants.length ? undefined : '暂无平台实例占用。'}>
          {data.occupants.map(row => <tr key={row.instance_uuid}><td>{row.deployment_name}</td><td>{row.instance_uuid}</td><td>{dashboardState(row.state)}</td></tr>)}
        </Table>
        <Table title="外部进程占用" columns={['进程', 'PID', '显存']} empty={data.externalProcesses.length ? undefined : '暂无外部进程占用。'}>
          {data.externalProcesses.map(row => <tr key={row.pid}><td>{row.name}</td><td>{row.pid}</td><td>{gib(row.memory_bytes)}</td></tr>)}
        </Table>
      </>}</ReadPanel>
  </section>
}

export function PlacementDetails({ api, upstream, onAccessError, deployment }: ViewProps & { deployment: number }) {
  const state = useRead(useCallback((signal: AbortSignal) => api.deploymentScheduling(upstream, deployment, signal), [api, upstream, deployment]))
  return <ReadPanel state={state} permission="deployment:read" onAccessError={onAccessError}>{data => <>
    {!!data.status.node_names?.length && <p>已选节点 {data.status.node_names.join('、')}</p>}
    {!!data.status.placement_status?.reason && <p>{data.status.placement_status.reason}</p>}
    <Table title="候选计算节点" columns={['节点', '调度状态', '原因']} empty={data.candidates.length ? undefined : '暂无候选节点。'}>
      {data.candidates.map((row, index) => <tr key={row.uuid ?? index}><td>{row.name ?? row.node_name ?? row.uuid ?? '—'}</td>
        <td>{row.status ? dashboardState(row.status) : '—'}</td><td>{row.detail ?? row.reason ?? row.reason_code ?? '—'}</td></tr>)}
    </Table>
  </>}</ReadPanel>
}

export function RequestReceipts({ api, upstream, onAccessError, allowed, day }: ViewProps & { day: string }) {
  const [selected, select] = useState<UsageReceipt>()
  const data = useRead(useCallback((signal: AbortSignal) => api.receipts(upstream, day, signal), [api, upstream, day]))
  return <>
    <h2>请求记录</h2>
    <ReadPanel state={data} permission="usage:read" onAccessError={onAccessError}>{rows =>
      <Table title="Kun 推理请求" columns={['时间', '模型', '请求编号', '输入与输出 Token', '操作']} empty={rows.items.length ? undefined : '所选日期暂无请求。'}>
        {rows.items.map(row => <tr key={row.id}><td>{new Date(row.at).toLocaleString('zh-CN')}</td><td>{row.servedName}</td>
          <td>{row.requestId ?? '—'}</td><td>{count(row.inputTokens)} / {count(row.outputTokens)}</td>
          <td>{row.requestId && allowed('trace:read') && <Button size="sm" variant="ghost" onClick={() => select(row)}>查看追踪</Button>}</td></tr>)}
      </Table>
    }</ReadPanel>
    {selected && <TraceDetail api={api} upstream={upstream} allowed={allowed} onAccessError={onAccessError} receipt={selected} close={() => select(undefined)} />}
  </>
}

function TraceDetail({ api, onAccessError, receipt, close }: ViewProps & { receipt: UsageReceipt; close(): void }) {
  const state = useRead(useCallback((signal: AbortSignal) => api.trace(receipt.id, signal), [api, receipt.id]))
  return <Modal open title={'请求追踪 · ' + receipt.requestId} closeLabel="关闭" onClose={close} className="jx-work-modal jx-work-modal-wide">
    <ReadPanel state={state} permission="trace:read" onAccessError={onAccessError}>{data =>
      <Table title="推理请求阶段" columns={['追踪编号', '结果', '排队（ms）', '首字（ms）', '每 Token（ms）']}
        empty={data.requests.length ? undefined : '推理服务没有返回此请求的采样记录。'}>
        {data.requests.map(row => <tr key={row.id}><td>{row.trace_id ?? '—'}</td><td>{row.outcome ?? '—'}</td><td>{count(row.engine_queue_ms)}</td>
          <td>{count(row.ttft_ms)}</td><td>{count(row.tpot_ms)}</td></tr>)}
      </Table>
    }</ReadPanel>
  </Modal>
}
