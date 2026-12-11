import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Modal, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { FormInput } from '@jx/ui-kit'
import { ArrowLeft, Plus, RefreshCw } from 'lucide-react'
import { PlacementDetails } from './analysis'
import type { DeployInput, Deployment, Estimate, Permission } from './api'
import { dashboardState, errorText, Feedback, gib, ReadPanel, segmentedTab, Table, useRead, type ViewProps } from './ui'

type Confirm = { deployment: Deployment; operation: 'stop' | 'delete' }

export function DeploymentsView(props: ViewProps) {
  const { api, upstream, allowed, onAccessError } = props
  const [selected, select] = useState<number | undefined>(() => {
    const query = new URLSearchParams(location.search)
    const id = Number(query.get('deployment'))
    return (!query.get('upstream') || query.get('upstream') === upstream) && Number.isSafeInteger(id) && id > 0 ? id : undefined
  })
  const [waiting, wait] = useState<number>()
  const [edit, open] = useState(false)
  const [pending, busy] = useState(false)
  const [confirm, ask] = useState<Confirm>()
  const [revision, invalidate] = useState(0)
  const [status, notice] = useState('')
  const [error, fail] = useState<{ error: unknown; permission: Permission }>()
  const [replicas, setReplicas] = useState('1')
  const [details, tab] = useState('instances')
  const load = useCallback((signal: AbortSignal) => api.deployments(upstream, signal), [api, upstream])
  const state = useRead(load, revision)
  const refresh = useCallback(() => invalidate(n => n + 1), [])

  useEffect(() => {
    if (waiting === undefined || state.kind !== 'ready') return
    const current = state.data.find(row => row.id === waiting)
    if (current?.readyReplicas || current?.state === 'failed') {
      wait(undefined)
      return
    }
    const timer = window.setTimeout(refresh, 3000)
    return () => clearTimeout(timer)
  }, [waiting, state, refresh])

  function choose(row?: Deployment) {
    select(row?.id)
    setReplicas(String(row?.desiredReplicas ?? 1))
    tab('instances')
    fail(undefined); notice('')
  }

  async function change(permission: Permission, action: () => Promise<void>, success: string) {
    if (pending) return
    busy(true); fail(undefined); notice('')
    try {
      await action()
      ask(undefined)
      notice(success)
      refresh()
    } catch (error) {
      fail({ error, permission }); onAccessError(error)
    } finally { busy(false) }
  }

  return <>
    <div className="inference-toolbar">
      <Button variant="outline" icon={<RefreshCw size={15} />} onClick={refresh}>刷新</Button>
      {allowed('deployment:write') && <Button variant="primary" icon={<Plus size={15} />} onClick={() => open(true)}>发起部署</Button>}
    </div>
    {status && <Feedback>{status}</Feedback>}
    {error && !confirm && <Feedback danger>{errorText(error.error, error.permission)}</Feedback>}
    <ReadPanel state={state} permission="deployment:read" onAccessError={onAccessError}>{data => {
      const row = data.find(item => item.id === selected)
      return <>
        <Table title="推理服务" columns={['服务', '推理路由', '状态', '就绪副本', '操作']} empty={data.length ? undefined : '暂无推理服务。'}>
          {data.map(item => <tr key={item.id}>
            <td>{item.name}</td>
            <td><code>{item.servedName}</code></td>
            <td><Tag tone={item.health === 'healthy' ? 'success' : 'neutral'}>{dashboardState(item.state)}</Tag></td>
            <td>{item.readyReplicas} / {item.desiredReplicas}</td>
            <td><Button size="sm" variant="ghost" onClick={() => choose(item)} aria-pressed={selected === item.id}>查看详情</Button></td>
          </tr>)}
        </Table>
        {selected !== undefined && !row && <Feedback>指定的部署已移除或尚未出现在列表中。</Feedback>}
        {row && <section className="inference-detail" aria-label={'部署详情 ' + row.name}>
          <div className="inference-toolbar">
            <h2>{row.name}</h2>
            <Button variant="ghost" size="sm" icon={<ArrowLeft size={15} />} onClick={() => choose()}>关闭详情</Button>
          </div>
          <div className="inference-toolbar">
            {allowed('deployment:write') && <form className="inference-toolbar" onSubmit={event => {
              event.preventDefault()
              const desired = Number(replicas)
              void change('deployment:write', async () => {
                await api.scale(upstream, row.id, desired)
                wait(desired > 0 ? row.id : undefined)
              }, '已更新副本数。')
            }}>
              <FormInput aria-label="副本数" type="number" min={0} max={1024} required value={replicas} onChange={event => setReplicas(event.target.value)} />
              <Button variant="outline" type="submit" disabled={pending}>调整副本</Button>
            </form>}
            {allowed('model:write') && <Button variant="outline" disabled={pending || !row.readyReplicas}
              onClick={() => void change('model:write', () => api.publish(upstream, row.id), '候选模型已登记，可到「模型服务」配置。')}>发布到模型目录</Button>}
            {allowed('deployment:retire') && <>
              <Button variant="outline" disabled={pending || row.state === 'stopped'} onClick={() => { fail(undefined); ask({ deployment: row, operation: 'stop' }) }}>停止</Button>
              <Button variant="outline" disabled={pending} onClick={() => { fail(undefined); ask({ deployment: row, operation: 'delete' }) }}>删除</Button>
            </>}
          </div>
          <SegmentedTabs label="部署详情" items={[segmentedTab('instances', '实例'), segmentedTab('scheduling', '调度分析'), ...(allowed('deployment:logs') ? [segmentedTab('logs', '事件与日志')] : [])]}
            value={details} onChange={tab} />
          {details === 'scheduling' ? <PlacementDetails {...props} deployment={row.id} />
            : <DeploymentDetails {...props} deploymentId={row.id} logs={details === 'logs'} revision={revision} />}
        </section>}
      </>
    }}</ReadPanel>
    {edit && <DeploymentForm {...props} onClose={() => open(false)} onCreated={id => {
      open(false); select(id); wait(id); setReplicas('1'); tab('instances')
      notice('已发起部署，正在等待实例就绪。')
      refresh()
    }} />}
    {confirm && <Modal open title={(confirm.operation === 'delete' ? '删除部署' : '停止部署') + ' · ' + confirm.deployment.name}
      closeLabel="关闭" onClose={() => { if (!pending) ask(undefined) }} className="jx-work-modal">
      <p>{confirm.operation === 'delete' ? '确认删除此推理服务？部署配置和实例将被移除。' : '确认停止此推理服务？就绪副本将清零。'}</p>
      {error && <Feedback danger>{errorText(error.error, error.permission)}</Feedback>}
      <div className="inference-toolbar">
        <Button variant="outline" disabled={pending} onClick={() => ask(undefined)}>取消</Button>
        <Button variant="primary" disabled={pending} onClick={() => void change('deployment:retire',
          () => api.retire(upstream, confirm.deployment.id, confirm.operation),
          confirm.operation === 'delete' ? '已提交删除。' : '已提交停止。',
        )}>{confirm.operation === 'delete' ? '确认删除' : '确认停止'}</Button>
      </div>
    </Modal>}
  </>
}

function DeploymentDetails({ api, upstream, deploymentId, logs, revision, onAccessError }: ViewProps & { deploymentId: number; logs: boolean; revision: number }) {
  const instance = useCallback((signal: AbortSignal) => logs ? Promise.resolve({ items: [] }) : api.instances(upstream, deploymentId, signal).then(({ items }) => ({items})),
    [api, upstream, deploymentId, logs])
  const events = useCallback((signal: AbortSignal) => logs ? api.logs(upstream, deploymentId, signal) : Promise.resolve({ events: { items: [] }, items: { items: [] } }),
    [api, upstream, deploymentId, logs])
  const instances = useRead(instance, revision)
  const eventState = useRead(events, revision)
  return logs
    ? <ReadPanel state={eventState} permission="deployment:logs" onAccessError={onAccessError}>{data => <>
      <Table title="部署事件" columns={['时间', '事件']} empty={data.events.items.length ? undefined : '暂无部署事件。'}>
        {data.events.items.map((row, i) => <tr key={row.id ?? i}><td>{row.created_at ?? (row.at_ms ? new Date(row.at_ms).toLocaleString() : '—')}</td><td>{row.message ?? row.code}</td></tr>)}
      </Table>
      <h3>最近实例日志</h3>
      {data.items.items.length
        ? <pre className="inference-logs">{data.items.items.map(row => [row.level, row.line ?? row.message ?? row.text].filter(Boolean).join(' ')).join('\n')}</pre>
        : <p>暂无实例日志。</p>}
    </>}</ReadPanel>
    : <ReadPanel state={instances} permission="deployment:read" onAccessError={onAccessError}>{data =>
      <Table title="部署实例" columns={['实例', '节点编号', 'GPU', '状态']} empty={data.items.length ? undefined : '暂无运行实例。'}>
        {data.items.map(row => <tr key={row.uuid}><td><code>{row.uuid}</code></td><td>{row.node_uuid}</td>
          <td>{row.gpu_indexes?.join('、') ?? '—'}</td><td>{dashboardState(row.state)}</td></tr>)}
      </Table>
    }</ReadPanel>
}

function DeploymentForm({ api, upstream, onClose, onCreated, onAccessError }: ViewProps & { onClose(): void; onCreated(id: number): void }) {
  const [name, setName] = useState('')
  const [served, setServed] = useState('')
  const [model, setModel] = useState('')
  const [filter, setFilter] = useState('')
  const [query, search] = useState('')
  const [page, setPage] = useState(1)
  const [selectedSpec, setSpec] = useState('')
  const [card, setCard] = useState('')
  const [vramLimit, setVramLimit] = useState('')
  const [replicas, setReplicas] = useState('1')
  const [estimate, setEstimate] = useState<{ key: string; report: Estimate }>()
  const [error, showError] = useState<unknown>(null)
  const [pending, setPending] = useState(false)
  const load = useCallback(async (signal: AbortSignal) => {
    const [models, cards, templates] = await Promise.all([
      api.models(upstream, signal), api.accelerators(upstream, signal), api.templates(upstream, page, query, signal),
    ])
    return { models: models.items, cards: cards.items.filter(item => item.schedulable), templates }
  }, [api, upstream, page, query])
  const state = useRead(load)
  return <Modal open title="发起部署" closeLabel="关闭" onClose={() => { if (!pending) onClose() }} className="jx-work-modal jx-work-modal-wide">
    <ReadPanel state={state} permission="deployment:read" onAccessError={onAccessError}>{data => {
      const specs = data.templates.items.flatMap(template => template.specs.map(spec => ({
        key: template.id + ':' + spec.source + ':' + spec.name, label: template.label + ' · ' + spec.name, template, spec,
      })))
      const spec = specs.find(item => item.key === selectedSpec)
      const gpu = data.cards.find(item => item.uuid === card)
      const input: DeployInput | undefined = spec && gpu && model && name.trim() && served.trim() && Number(replicas) > 0 ? {
        name: name.trim(), servedName: served.trim(), modelId: Number(model), templateId: spec.template.id,
        templateSource: spec.spec.source, templateSpec: spec.spec.name, engine: spec.spec.engine,
        nodeId: gpu.node_uuid, gpuIndexes: [gpu.index], replicas: Number(replicas),
        vramLimitMiB: gpu.vendor === 'nvidia' && vramLimit !== '' ? Number(vramLimit) : undefined,
      } : undefined
      const key = input ? JSON.stringify(input) : ''
      const report = estimate && estimate.key === key ? estimate.report : undefined

      async function action(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!input || pending) return
        setPending(true); showError(null)
        try {
          if (!report?.ok) {
            setEstimate({ key, report: await api.evaluate(upstream, input) })
          } else {
            const result = await api.deploy(upstream, input)
            onCreated(result.deploymentId)
          }
        } catch (error) { showError(error); onAccessError(error) }
        finally { setPending(false) }
      }

      return <form className="inference-form" onSubmit={event => void action(event)}>
        <label>部署名称<FormInput required value={name} onChange={event => setName(event.target.value)} /></label>
        <label>推理路由名<FormInput required value={served} onChange={event => setServed(event.target.value)} /></label>
        <label>模型<select required value={model} onChange={event => setModel(event.target.value)}>
          <option value="">选择已登记的模型</option>
          {data.models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <div className="inference-toolbar">
          <FormInput aria-label="搜索推理模板" placeholder="搜索推理模板" value={filter} onChange={event => setFilter(event.target.value)} />
          <Button type="button" variant="outline" onClick={() => { search(filter.trim()); setPage(1); setSpec('') }}>搜索</Button>
          <Button type="button" variant="ghost" disabled={page <= 1} onClick={() => { setPage(p => p - 1); setSpec('') }}>上一页</Button>
          <Button type="button" variant="ghost" disabled={page * data.templates.pageSize >= data.templates.total} onClick={() => { setPage(p => p + 1); setSpec('') }}>下一页</Button>
        </div>
        <label>推理模板<select required value={selectedSpec} onChange={event => setSpec(event.target.value)}>
          <option value="">选择模板规格</option>
          {specs.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select></label>
        <label>部署 GPU<select required value={card} onChange={event => { setCard(event.target.value); setVramLimit('') }}>
          <option value="">选择可调度加速卡</option>
          {data.cards.map(item => <option key={item.uuid} value={item.uuid}>{item.node_name} · GPU {item.index} · {item.name} · 可用 {gib(item.available_bytes)}</option>)}
        </select></label>
        {gpu?.vendor === 'nvidia' && <label>dGPU 显存上限（MiB）<FormInput type="number" min={1} step={1}
          value={vramLimit} onChange={event => setVramLimit(event.target.value)} /></label>}
        <label>副本数<FormInput type="number" min={1} max={1024} required value={replicas} onChange={event => setReplicas(event.target.value)} /></label>
        {report && <Feedback danger={!report.ok}>
          {report.ok ? '部署评估通过。' : '部署评估未通过。'}
          {!!report.model_weight_bytes && <> 权重 {gib(report.model_weight_bytes)}。</>}
          {report.errors?.map((entry, i) => <span key={i}> {entry.code ?? entry.field}</span>)}
        </Feedback>}
        {error !== null && <Feedback danger>{errorText(error, 'deployment:write')}</Feedback>}
        <div className="inference-toolbar">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>取消</Button>
          <Button type="submit" variant="primary" disabled={pending || !input}>{report?.ok ? '确认部署' : '评估显存与部署'}</Button>
        </div>
      </form>
    }}</ReadPanel>
  </Modal>
}
