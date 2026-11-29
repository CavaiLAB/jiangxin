import { useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Boxes, Cable, CheckCircle2, CircleAlert, Clock3, ListFilter, Plus, RefreshCw, Search, Server } from 'lucide-react'
import { Button, Input } from '@jx/ui-kit/standalone'
import { message, type Catalog, type ConsoleApi, type Model, type Upstream } from './api'
import { Dialog, ModelForm, UpstreamForm } from './Forms'

export interface PageProps { api: ConsoleApi; catalog: Catalog; onCatalog(value: Catalog): void; onAccessError(error: unknown): void }
type Editor = { type: 'upstream'; item?: Upstream } | { type: 'model'; item?: Model } | { type: 'discover'; item: Upstream } | { type: 'remove'; resource: 'models' | 'upstreams'; id: string; label: string; revision: number }
const providerName = { 'openai-compatible': 'OpenAI 兼容接口', gpustack: 'GPUStack' } as const
function Health({ item }: { item: Upstream }) {
  const state = item.health
  return <span className={'status ' + (state === 'healthy' ? 'good' : state === 'unavailable' ? 'bad' : '')}>
    {state === 'healthy' ? <CheckCircle2/> : state === 'unavailable' ? <CircleAlert/> : <Clock3/>}
    {state === 'healthy' ? '连接正常' : state === 'unavailable' ? '连接失败' : '尚未检测'}</span>
}
export function ModelServicesPage({ api, catalog, onCatalog, onAccessError }: PageProps) {
  const [tab, setTab] = useState<'models' | 'upstreams'>('models')
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState<Editor>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { upstreams, models } = catalog
  const published = models.filter(m => m.enabled).length
  const sources = new Map(upstreams.map(u => [u.id, u]))
  const needle = query.trim().toLocaleLowerCase()
  const matching = (values: string[]) => values.some(x => x.toLocaleLowerCase().includes(needle))
  const filteredSources = upstreams.filter(u => matching([u.id, u.label, u.baseUrl]))
  const filteredModels = models.filter(m => matching([m.name, m.label, m.remoteName, sources.get(m.upstreamId)?.label ?? m.upstreamId]))
  const upstreamTab = tab === 'upstreams'
  const total = upstreamTab ? upstreams.length : models.length
  const filtered = upstreamTab ? filteredSources.length : filteredModels.length
  function open(next: Editor) { setError(''); setNotice(''); setEditor(next) }
  function close() { if (!busy) { setEditor(undefined); setError('') } }
  async function run(action: () => Promise<void>, success: string) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await action(); const updated = await api.catalog(); onCatalog(updated); setEditor(undefined); setNotice(success) }
    catch (e) { onAccessError(e); setError(message(e)) }
    finally { setBusy(false) }
  }
  function newItem() {
    if (!upstreamTab && !upstreams.length) { setTab('upstreams'); setQuery(''); open({ type: 'upstream' }); return }
    open(upstreamTab ? { type: 'upstream' } : { type: 'model' })
  }
  return <section className="model-page">
    <header className="page-title"><div><p className="crumb">平台管理 <span>/</span> 模型服务</p><h1>模型服务</h1><p>管理平台接入的模型，以及各租户可以使用的模型。</p></div>
      <Button aria-label="刷新目录" variant="outline" disabled={busy} onClick={() => void run(async () => {}, '目录已刷新。')}><RefreshCw size={16}/>刷新</Button></header>
    <div className="metrics">
      <div><Server/><span>上游服务</span><strong>{upstreams.length}</strong></div>
      <div><Boxes/><span>已登记模型</span><strong>{models.length}</strong></div>
      <div><CheckCircle2/><span>已上线模型</span><strong>{published}</strong></div>
    </div>
    <section className="catalog" aria-label="模型服务目录">
      <div className="views">{([['models', '模型目录'], ['upstreams', '上游服务']] as const).map(([key, label]) =>
        <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setQuery(''); setError(''); setNotice('') }}>{label}</button>)}</div>
      <div className="toolbar"><label className="search"><Search size={16}/><Input type="search" aria-label={upstreamTab ? '搜索上游' : '搜索模型'} value={query} onChange={e => setQuery(e.target.value)} placeholder={upstreamTab ? '搜索上游名称或地址' : '搜索模型名称或编号'}/></label>
        <Button onClick={newItem} disabled={busy}><Plus size={16}/>{upstreamTab || !upstreams.length ? '添加上游' : '添加模型'}</Button></div>
      {error && !editor && <p role="alert" className="notice error">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      {filtered > 0 ? <div className="table-scroll">{upstreamTab ?
        <table><thead><tr><th>上游服务</th><th>出口评审</th><th>连接状态</th><th>操作</th></tr></thead><tbody>
          {filteredSources.map(u => <tr key={u.id}><td><strong>{u.label}</strong><code>{u.id}</code><small>{providerName[u.provider]} · {u.baseUrl}</small></td>
          <td><span className={'status ' + (u.reviewed ? 'good' : 'pending')}>{u.reviewed ? '已评审' : '待评审'}</span>{u.active && !u.reviewed && <small>当前出口 {u.active.baseUrl}</small>}</td>
          <td><Health item={u}/>{u.checkedAt && <small>{new Date(u.checkedAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })} · {u.discovered.length} 个模型</small>}</td>
          <td><div className="row-actions"><button onClick={() => open({ type: 'upstream', item: u })} disabled={busy}>编辑</button>
            <button onClick={() => open({ type: 'discover', item: u })} disabled={busy || !u.active}>检测并同步</button><button disabled={busy || models.some(m => m.upstreamId === u.id)} onClick={() => open({ type: 'remove', resource: 'upstreams', id: u.id, label: u.label, revision: u.revision })}>移除</button></div></td></tr>)}</tbody></table> :
        <table><thead><tr><th>模型</th><th>上游 / 用途</th><th>开放范围</th><th>状态</th><th>操作</th></tr></thead><tbody>
          {filteredModels.map(m => <tr key={m.name}><td><strong>{m.label}</strong><code>{m.name}</code></td><td>{sources.get(m.upstreamId)?.label ?? m.upstreamId}<small>{m.kind === 'chat' ? '对话' : '向量嵌入'} · {m.capacity.toLocaleString('zh-CN')} {m.kind === 'chat' ? 'tokens' : '维'}</small></td>
            <td>{m.allTenants ? '全部租户' : m.tenants.length + ' 个租户'}</td><td><span className={'status ' + (m.enabled ? 'good' : '')}>{m.enabled ? '已上线' : '已下线'}</span></td>
            <td><div className="row-actions"><button disabled={busy} onClick={() => open({ type: 'model', item: m })}>编辑</button>
            <button disabled={busy || (!m.enabled && !sources.get(m.upstreamId)?.active)} onClick={() => void run(() => api.publish(m), m.enabled ? '模型已下线。' : '模型已上线。')}>{m.enabled ? '下线' : '上线'}</button><button disabled={busy || m.enabled} onClick={() => open({ type: 'remove', resource: 'models', id: m.name, label: m.label, revision: m.revision })}>移除</button></div></td></tr>)}</tbody></table>}</div> :
        <div className="empty"><div className="empty-icon">{total ? <ListFilter/> : upstreamTab ? <Cable/> : <Boxes/>}</div>
          <h2>{total ? '没有匹配的结果' : upstreamTab ? '还没有上游服务' : '模型目录为空'}</h2>
          <p>{total ? '试试其他名称或编号。' : upstreamTab || !upstreams.length ? '先添加一个上游服务，再登记需要开放的模型。' : '登记逻辑模型并设置开放范围，上线后租户即可看到。'}</p></div>}
    </section>
    {editor && <Dialog close={close} busy={busy} title={editor.type === 'remove' ? '移除记录' : editor.type === 'discover' ? '检测并同步模型' : (editor.item ? '编辑' : '添加') + (editor.type === 'model' ? '模型' : '上游服务')}>
      {error && <p role="alert" className="notice error">{error}</p>}
      {editor.type === 'remove' ? <><p className="dialog-note">确定移除「{editor.label}」？</p><footer><Button variant="outline" disabled={busy} onClick={close}>取消</Button><Button variant="destructive" disabled={busy} onClick={() => void run(() => api.remove(editor.resource, editor.id, editor.revision), '记录已移除。')}>确认移除</Button></footer></> : editor.type === 'upstream' ? <UpstreamForm item={editor.item} busy={busy} close={close} save={input => void run(() => api.saveUpstream(input), '上游配置已保存。')}/> :
       editor.type === 'model' ? <ModelForm item={editor.item} upstreams={upstreams} busy={busy} close={close} save={input => void run(() => api.saveModel(input), '模型配置已保存。')}/> :
       <><p className="dialog-note">将访问已评审的出口 <strong>{editor.item.active?.baseUrl}</strong>，读取模型清单。同步后可在模型表单中选择需要开放的模型。</p>
         <footer><Button variant="outline" onClick={close} disabled={busy}>取消</Button><Button disabled={busy} onClick={() => void run(() => api.discover(editor.item), '检测已完成，连接结果见上游列表。')}>{busy ? '正在检测…' : '开始检测'}</Button></footer></>}
    </Dialog>}
  </section>
}

export const modelServicesPlugin = {
  name: 'jx.model-services',
  apply(ctx: Context) { ctx.provide('jx.modelServicesPage', ModelServicesPage) },
}
