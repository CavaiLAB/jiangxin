import { useMemo, useRef, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Ellipsis, Plus, Radio, RefreshCw, Search, Server, Settings2, Trash2 } from 'lucide-react'
import {
  Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
  Tabs, TabsList, TabsTrigger,
} from '@jx/ui-kit/standalone'
import { message, type Catalog, type ConsoleApi, type Directory, type Model, type Probe, type Upstream } from './api'
import { ModelForm, ProviderForm } from './Forms'
import { BatchForm, batchBody } from './model-config'
import { useProviderDirectory } from './use-provider-directory'
import workshop from './assets/model-workshop.webp'
import { Brand, kindFor, modalities, presetFor, rowsFor, type ModelRow, type Preset } from './providers'

export interface PageProps { api: ConsoleApi; catalog: Catalog; onCatalog(value: Catalog): void; onAccessError(error: unknown): void }
type Editor = { type: 'provider'; item?: Upstream; preset?: Preset } | {type:'model'; row:ModelRow; supplier:Upstream} | {type:'batch'} | {type:'remove'; item: Model | Upstream}
const emptyModels: Directory['models'] = []
const chunk = 15
function Feedback({ error,text }: { error?:boolean; text:string }) {
  return <Alert role={error ? 'alert' : 'status'} variant={error ? 'danger' : 'neutral'}>{error ? <CircleAlert /> : <CheckCircle2 />}<AlertDescription>{text}</AlertDescription></Alert>
}
function probeSummary(p: Probe) {
  const failures: Record<string,string> = { credentials:'凭据被拒绝',balance:'余额不足',model:'账号没有此模型',rate:'供应商限流',rejected:'供应商拒绝请求',timeout:'供应商响应超时',unavailable:'连接失败或响应无效' }
  const result = p.outcome === 'ok' ? (p.kind === 'embedding' ? '返回 ' + p.answer + ' 维向量' : '回复「' + p.answer + '」') : failures[p.outcome] || '测试失败'
  return p.remoteName + ' · ' + result + ' · ' + (p.elapsedMs / 1000).toFixed(2) + ' 秒'
}
export function ModelServicesPage({ api, catalog, onCatalog, onAccessError }: PageProps) {
  const [selected, setSelected] = useState('')
  const supplier = catalog.upstreams.find(s => s.id === selected) ?? catalog.upstreams[0]
  const preset = supplier && presetFor(supplier)
  const [editor,setEditor] = useState<Editor | undefined>(() => location.hash === '#add-provider' ? {type:'provider'} : undefined)
  const [query,setQuery] = useState(''), [tab,setTab] = useState(supplier?.candidateModels?.length ? 'picked' : 'all'), [page,setPage] = useState(0), [picked,setPicked] = useState<string[]>([])
  const [modelTitle,setModelTitle] = useState<string | null>(null)
  const [manual,setManual] = useState(''), [busy,setBusy] = useState(false), [notice,setNotice] = useState(''), [error,setError] = useState('')
  const add = useRef<HTMLButtonElement>(null), trigger = useRef<HTMLElement | null>(null)
  const dirId = preset?.group === '自托管' ? undefined : preset?.id
  const currentDirectory = useProviderDirectory(api.directory, dirId)
  const references = currentDirectory?.data?.models ?? emptyModels
  const rows = useMemo(() => supplier ? rowsFor(supplier,catalog.models,references) : [],[supplier,catalog.models,references])
  const needle = query.trim().toLowerCase()
  const filtered = rows.filter(r => (tab === 'all' || (tab === 'picked' && r.candidate) || (tab === 'configured' && r.registered) || (tab === 'account' && r.discovered)) &&
    (!needle || [r.remote,r.reference?.name,r.registered?.name,r.registered?.label].some(x => x?.toLowerCase().includes(needle))))
  const pages = Math.max(1,Math.ceil(filtered.length / chunk)), currentPage = Math.min(page,pages - 1)
  function select(id:string) { setSelected(id); setQuery(''); setManual(''); setTab(catalog.upstreams.find(s => s.id === id)?.candidateModels?.length ? 'picked' : 'all'); setPage(0); setPicked([]); setNotice(''); setError('') }
  function open(value:Editor) { trigger.current = document.activeElement as HTMLElement; setError(''); setNotice(''); setModelTitle(null); setEditor(value) }
  function close() { setEditor(undefined); setModelTitle(null); setError(''); if (location.hash === '#add-provider') history.replaceState(null,'',location.pathname + location.search) }
  async function update(action: () => Promise<void>, success:string, after?: (c:Catalog)=>void) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await action(); const next = await api.catalog(); onCatalog(next); close(); after?.(next); setNotice(success) }
    catch (e) { onAccessError(e); setError(message(e)) } finally { setBusy(false) }
  }
  const hasConfig = rows.filter(x => x.registered).length
  const editingPreset = editor?.type === 'provider' ? (editor.item ? presetFor(editor.item) : editor.preset) : undefined
  const isSheet = editor?.type === 'model' || editor?.type === 'batch' || !!editingPreset
  const batchTargets = rows.flatMap(row => row.registered && picked.includes(row.registered.name) ? [{ name: row.registered.name, revision: row.registered.revision }] : [])
  return <section className="model-page">
    <header className="model-heading model-hero"><div><h1>模型服务</h1><p>连接模型供应商，为模型配置能力、积分倍率和 TPM，并向租户工作区开放。</p>
      <dl className="catalog-summary"><div><dt>已配置模型</dt><dd>{catalog.models.length}</dd></div>
        <div><dt>已开放</dt><dd>{catalog.models.filter(model => model.enabled).length}</dd></div></dl></div>
      <img className="workshop-art" src={workshop} alt="" />
      <Button ref={add} onClick={() => open({type:'provider'})} disabled={busy}><Plus size={16} />添加供应商</Button></header>
    {!editor && (error || notice) && <Feedback error={!!error} text={error || notice} />}
    <div className="provider-workbench">
      {catalog.upstreams.length > 0 && <aside className="supplier-rail" aria-label="已接入供应商"><h2>已接入供应商 <span>{catalog.upstreams.length}</span></h2>
        {catalog.upstreams.map(s => <Button key={s.id} variant="ghost" aria-pressed={s.id === supplier?.id} className="supplier-item" onClick={() => select(s.id)}>
          <Brand preset={presetFor(s)} /><span>{s.label}</span></Button>)}
      </aside>}
      {supplier && preset ? <div className="supplier-surface">
        <div className="supplier-overview"><div className="supplier-identity"><Brand preset={preset} size={44} />
          <div><h2>{supplier.label}</h2><code>{supplier.baseUrl}</code></div></div>
          <div className="row-actions"><Button variant="outline" size="sm" disabled={busy || !supplier.reviewed} onClick={() => void update(() => api.discover(supplier),'', next => {
            const refreshed = next.upstreams.find(s => s.id === supplier.id); if (refreshed?.health !== 'healthy') setError('读取账号模型失败，请检查供应商地址、凭据和网络，或手动配置模型 ID。')
          })}><RefreshCw />同步账号模型</Button>
          <DropdownMenu><DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label="供应商操作" />}><Ellipsis /></DropdownMenuTrigger>
            <DropdownMenuContent><DropdownMenuItem onClick={() => open({type:'provider',item:supplier})}><Settings2 />编辑连接</DropdownMenuItem>
              <DropdownMenuItem onClick={() => open({type:'remove',item:supplier})}><Trash2 />移除供应商</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
        </div>
        <div className="supplier-stats"><span className={'dot-status ' + (supplier.reviewed ? 'ok' : '')}>{supplier.reviewed ? '部署连接已生效' : '等待部署连接生效'}</span>
          <span>已配置 <b>{hasConfig}</b></span><span>已开放 <b>{rows.filter(x => x.registered?.enabled).length}</b></span>
          {supplier.checkedAt && <span>账号同步 <time>{new Date(supplier.checkedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time></span>}</div>
        <div className="model-toolbar"><Tabs value={tab} onValueChange={v => { setTab(String(v)); setPage(0) }}>
          <TabsList aria-label="模型筛选"><TabsTrigger value="all">全部模型</TabsTrigger><TabsTrigger value="picked">已选模型</TabsTrigger><TabsTrigger value="account">账号可用</TabsTrigger><TabsTrigger value="configured">已配置</TabsTrigger></TabsList></Tabs>
          <div className="model-search"><Search size={15} /><Input type="search" aria-label="搜索模型" placeholder="搜索模型名称或 ID" value={query} onChange={e => {setQuery(e.target.value); setPage(0)}} /></div>
          <Button size="sm" variant="outline" disabled={busy || !batchTargets.length} onClick={() => open({type:'batch'})}>批量配置</Button></div>
        {dirId && <div className="directory-caption">{currentDirectory?.error ? '公开目录暂不可用，可同步账号或手动配置。' : !currentDirectory?.data ? '正在读取 Models.dev 参考目录…' : '规格来自 Models.dev' + (currentDirectory.data.stale ? '（缓存）' : '') + '，账号可用性以供应商同步结果为准。'}</div>}
        <Table><TableHeader><TableRow><TableHead className="check-col"><input type="checkbox" aria-label="选中本页已配置模型" disabled={!filtered.slice(currentPage * chunk,(currentPage + 1) * chunk).some(r => r.registered)}
          checked={filtered.slice(currentPage * chunk,(currentPage + 1) * chunk).some(r => r.registered) && filtered.slice(currentPage * chunk,(currentPage + 1) * chunk).filter(r => r.registered).every(r => picked.includes(r.registered!.name))}
          onChange={e => { const names = filtered.slice(currentPage * chunk,(currentPage + 1) * chunk).flatMap(r => r.registered ? [r.registered.name] : []); setPicked(e.target.checked ? [...new Set([...picked, ...names])] : picked.filter(name => !names.includes(name))) }} /></TableHead>
          <TableHead>模型</TableHead><TableHead>输入模态</TableHead><TableHead>开放状态</TableHead><TableHead className="text-right">操作</TableHead></TableRow></TableHeader>
          <TableBody>{filtered.slice(currentPage * chunk,(currentPage + 1) * chunk).map(r => <TableRow key={r.registered ? 'configured:' + r.registered.name : 'catalog:' + r.remote}>
            <TableCell>{r.registered && <input type="checkbox" aria-label={'选择 ' + r.remote} checked={picked.includes(r.registered.name)} onChange={e => setPicked(e.target.checked ? [...picked, r.registered!.name] : picked.filter(name => name !== r.registered!.name))} />}</TableCell>
            <TableCell><div className="table-model"><Brand preset={preset} modelId={r.remote} size={21}/><div><strong>{r.registered?.label ?? r.reference?.name ?? r.remote}</strong><code>{r.remote}</code></div></div></TableCell>
            <TableCell><div className="mode-list">{(r.registered?.capabilities?.input ?? r.reference?.modalities?.input ?? []).map(v => <small key={v}>{modalities[v] ?? v}</small>)}</div></TableCell>
            <TableCell><span className={'dot-status ' + (r.registered?.enabled ? 'ok' : '')}>{r.registered ? r.registered.enabled ? '已开放' : '未开放' : r.discovered ? '账号可用' : r.candidate ? '已选候选' : '参考目录'}</span>
              {!!r.registered?.capabilities?.tpm && <small className="policy-note">TPM {r.registered.capabilities.tpm}</small>}</TableCell>
            <TableCell><div className="row-actions"><Button size="sm" variant="link" disabled={busy} onClick={() => open({type:'model',row:r,supplier})}>配置</Button>
              <DropdownMenu><DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={r.remote + ' 操作'} />}><Ellipsis /></DropdownMenuTrigger>
                <DropdownMenuContent><DropdownMenuItem disabled={busy || !supplier.reviewed} onClick={() => void update(() => api.probe(supplier,r.remote,kindFor(r)),'')}><Radio />测试调用</DropdownMenuItem>
                {r.registered && <><DropdownMenuItem disabled={busy || (!supplier.reviewed && !r.registered.enabled)} onClick={() => void update(() => api.publish(r.registered!),r.registered!.enabled ? '模型已下线。' : '模型已向所选租户开放。')}>{r.registered.enabled ? '下线模型' : '开放模型'}</DropdownMenuItem>
                <DropdownMenuItem disabled={busy || r.registered.enabled} onClick={() => open({type:'remove',item:r.registered!})}>移除模型</DropdownMenuItem></>}</DropdownMenuContent></DropdownMenu></div></TableCell>
          </TableRow>)}</TableBody></Table>
        {!filtered.length && <div className="models-empty">{needle ? '没有匹配的模型。' : '此视图下暂无模型。可同步供应商账号，或输入模型 ID 进行配置。'}</div>}
        <div className="model-paging"><span>共 {filtered.length} 个模型</span><div><Button size="icon-sm" variant="outline" aria-label="上一页" disabled={!currentPage} onClick={() => setPage(currentPage-1)}><ArrowLeft /></Button>
          <span>{currentPage + 1} / {pages}</span><Button size="icon-sm" variant="outline" aria-label="下一页" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage+1)}><ArrowRight /></Button></div></div>
        <form className="manual-model" onSubmit={e => { e.preventDefault(); const id=manual.trim(); if (id) open({type:'model',supplier,row:rows.find(r => r.remote === id) ?? {remote:id}}) }}>
          <Input aria-label="手动输入供应商模型 ID" placeholder="手动输入供应商模型 ID" value={manual} onChange={e => setManual(e.target.value)} maxLength={200} required />
          <Button size="sm" variant="outline" type="submit" disabled={!manual.trim() || busy}>配置此模型</Button></form>
        {supplier.probe && <div className="probe-result"><Feedback error={supplier.probe.outcome !== 'ok'} text={'最近一次真实测试 · ' + probeSummary(supplier.probe)} /></div>}
      </div> : <div className="first-supplier"><Server size={32}/><h2>接入第一家模型供应商</h2><p>从右上角添加供应商，然后选择要开放的模型。</p></div>}
    </div>
    <Dialog open={!!editor} onOpenChange={(next,details) => { if (!next) { if (busy) details.cancel(); else close() } }}>
      {editor && <DialogContent closeLabel="关闭" closeDisabled={busy} finalFocus={() => trigger.current?.isConnected ? trigger.current : add.current}
        placement={isSheet ? 'right' : 'center'} className={isSheet ? 'model-sheet' : editor.type === 'provider' ? 'provider-dialog' : ''}>
        <DialogHeader><DialogTitle className="text-lg font-semibold">{editor.type === 'provider' ? (modelTitle ?? (editor.item ? '编辑供应商连接' : editingPreset ? '配置供应商 · ' + editingPreset.label : '添加供应商')) : editor.type === 'model' ? '配置模型 · ' + editor.row.remote : editor.type === 'batch' ? '批量配置' : '确认移除'}</DialogTitle>
          {editor.type === 'model' && <DialogDescription className="text-muted-foreground">{editor.supplier.label}</DialogDescription>}</DialogHeader>
        {error && <div className="editor-error"><Feedback error text={error} /></div>}
        {editor.type === 'provider' && <ProviderForm item={editor.item} connections={catalog.upstreams} models={catalog.models} preset={editingPreset} onTitle={setModelTitle} choose={next => { setModelTitle(null); setEditor({ ...editor, preset: next }) }}
          readDirectory={api.directory} busy={busy} close={close} save={input => void update(() => api.saveUpstream(input), input.configuredModels?.length ? '供应商和模型配置已保存。' : '供应商配置已保存。', next => {
            select(input.id)
            if (!input.candidateModels?.length) return
            const saved = next.upstreams.find(s => s.id === input.id)
            if (!saved?.candidateModels) setError('连接已保存。当前 Kun 版本未保存候选模型，请升级后编辑连接并重新选择。')
            else setTab('picked')
          })} />}
        {editor.type === 'model' && <ModelForm row={editor.row} supplier={editor.supplier} busy={busy} close={close} save={input => void update(() => api.saveModel(input),'模型配置已保存。')} />}
        {editor.type === 'batch' && <BatchForm count={batchTargets.length} allowAccess busy={busy} close={close} submit={patch => void update(() => api.batchModels(batchBody(batchTargets, patch)), '已批量更新 ' + batchTargets.length + ' 个模型。')} />}
        {editor.type === 'remove' && <><DialogDescription className="px-6 py-4">确定移除「{editor.item.label}」？</DialogDescription><DialogFooter>
          <Button variant="outline" disabled={busy} onClick={close}>取消</Button><Button variant="destructive" disabled={busy} onClick={() => {
            const i=editor.item; void update(() => 'remoteName' in i ? api.remove('models',i.name,i.revision) : api.remove('upstreams',i.id,i.revision),'记录已移除。')
          }}>确认移除</Button></DialogFooter></>}
      </DialogContent>}
    </Dialog>
  </section>
}
export const modelServicesPlugin = { name:'jx.model-services', apply(ctx: Context) {ctx.provide('jx.modelServicesPage',ModelServicesPage)} }
