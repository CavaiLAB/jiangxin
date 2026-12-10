import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { AgentService, OperationsApi } from '../api'
import { Badge, field, ReadStatus, required, Segments, useRead, Warning, WorkbenchForm, Workspace } from './workbench'

const filters = [{ id: 'all', label: '全部' }, { id: 'builtin', label: '内置' }, { id: 'custom', label: '自定义' }] as const

export function AgentServices({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const catalog = useRead('agent-services', signal => api.agentServices?.(signal), onAccessError)
  const [type, setType] = useState<typeof filters[number]['id']>('all')
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<AgentService | 'new' | null>(null)
  const [deleting, setDeleting] = useState<AgentService | null>(null)
  const value = editor === 'new' ? null : editor
  const q = search.trim().toLocaleLowerCase()
  const items = catalog.data?.items.filter(service => (type === 'all' || type === service.type)
    && [service.name, service.code, service.agentName, service.description].some(text => text.toLocaleLowerCase().includes(q))) ?? []
  return <Workspace title="智能服务">
    <Warning>系统内置的智能服务可修改绑定的智能体。自定义服务可按服务编码调用。</Warning>
    <div className="jx-card-container-header">
      <div className="jx-tools"><Button variant="primary" onClick={() => setEditor('new')} icon={<Plus size={15} />}>新建</Button>
        <Segments label="服务类型" options={filters} value={type} change={setType} /></div>
      <label className="jx-pill-search"><Search size={15} aria-hidden /><input aria-label="搜索智能服务" placeholder="搜索场景、编码或智能体" value={search} onChange={e => setSearch(e.target.value)} /></label>
    </div>
    <ReadStatus state={catalog} />
    <div className="jx-card-grid-scroll"><div className="jx-card-grid">
      {items.map(service => <article className="jx-service-card" key={service.id}>
        <h2 title={service.name}>使用场景：{service.name}</h2>
        <div title={service.code}>编码：<code>{service.code}</code></div>
        <div title={service.agentName}>智能体：{service.agentName}</div>
        <p title={service.description}>{service.description || '—'}</p>
        <footer><Badge tone={service.type === 'builtin' ? 'blue' : 'neutral'}>{service.type === 'builtin' ? '内置' : '自定义'}</Badge>
          <div className="jx-tools">
            <Button size="sm" variant="ghost" aria-label={'编辑 ' + service.name} icon={<Pencil size={15} />} onClick={() => setEditor(service)} />
            {service.type === 'custom' && <Button size="sm" variant="ghost" aria-label={'删除 ' + service.name} icon={<Trash2 size={15} />} onClick={() => setDeleting(service)} />}
          </div>
        </footer>
      </article>)}
    </div>{!items.length && !catalog.pending && !catalog.error && <p className="jx-empty">暂无匹配的智能服务</p>}</div>
    {editor && <WorkbenchForm title={value ? '编辑智能服务' : '新建智能服务'} close={() => setEditor(null)} onError={onAccessError} submit={async data => {
      await required(api.saveAgentService)({ name: field(data, 'name'), code: field(data, 'code'), agentName: field(data, 'agentName'), description: field(data, 'description') }, value?.id)
      catalog.refresh()
    }}>
      <label>使用场景<input name="name" defaultValue={value?.name} required /></label>
      <label>服务编码<input name="code" defaultValue={value?.code} readOnly={value?.type === 'builtin'} required /></label>
      <label>绑定智能体<input name="agentName" defaultValue={value?.agentName} required /></label>
      <label>服务描述<textarea name="description" defaultValue={value?.description} /></label>
    </WorkbenchForm>}
    {deleting && <WorkbenchForm title="删除智能服务" close={() => setDeleting(null)} onError={onAccessError} submitLabel="删除"
      submit={async () => { await required(api.deleteAgentService)(deleting.id); catalog.refresh() }}>
      <p>确认删除「{deleting.name}」？</p>
    </WorkbenchForm>}
  </Workspace>
}
