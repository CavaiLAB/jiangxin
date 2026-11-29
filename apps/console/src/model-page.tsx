import { useId, useRef, useState, type ComponentType } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import {
  Activity, Boxes, Cable, CheckCircle2, CircleAlert, Layers3, ListFilter, Plus, RefreshCw, Search, Server, X,
} from 'lucide-react'
import {
  Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  cn, Input, Tabs, TabsContent, TabsList, TabsTrigger,
} from '@jx/ui-kit/standalone'
import { message, type Catalog, type ConsoleApi } from './api'
import { ModelForm, UpstreamForm } from './Forms'
import { CatalogDetails } from './catalog-details'
import { ModelTable, UpstreamTable, type CatalogEditor } from './catalog-tables'

export interface PageProps {
  api: ConsoleApi
  catalog: Catalog
  onCatalog(value: Catalog): void
  onAccessError(error: unknown): void
}
type Tab = 'models' | 'upstreams'

function Statistic({ label, value, detail, icon: Icon }: {
  label: string; value: number; detail: string; icon: ComponentType<{ className?: string }>
}) {
  return <div className="min-w-0 px-3 py-4 sm:px-6 sm:py-5">
    <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
      <Icon className="hidden size-4 shrink-0 text-subtle-foreground sm:block" />{label}
    </dt>
    <dd className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <strong className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</strong>
      <span className="hidden text-xs text-muted-foreground sm:inline">{detail}</span>
    </dd>
  </div>
}

function Overview({ models, upstreams }: Catalog) {
  const published = models.filter(model => model.enabled).length
  const chat = models.filter(model => model.kind === 'chat').length
  const healthy = upstreams.filter(upstream => upstream.health === 'healthy').length
  return <dl aria-label="模型服务概况" className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-lg border border-border bg-surface">
    <Statistic icon={Layers3} label="已登记模型" value={models.length} detail={chat + ' 个对话 · ' + (models.length - chat) + ' 个嵌入'} />
    <Statistic icon={Activity} label="已上线模型" value={published} detail={(models.length - published) + ' 个已下线'} />
    <Statistic icon={Server} label="上游服务" value={upstreams.length} detail={healthy + ' 个连接正常'} />
  </dl>
}

function EmptyCatalog({ total, upstream }: { total: number; upstream?: boolean }) {
  const Icon = total ? ListFilter : upstream ? Cable : Boxes
  return <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
    <span className="mb-1 grid size-11 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-5" /></span>
    <h2 className="font-semibold">{total ? '没有匹配的结果' : upstream ? '还没有上游服务' : '还没有登记模型'}</h2>
    <p className="text-sm text-muted-foreground">{total ? '试试其他名称或编号。' : upstream ? '添加上游并完成出口评审后，即可检测模型。' : '通过已配置的上游添加模型，再选择可以使用它的租户。'}</p>
  </div>
}

function Feedback({ error, text }: { error?: boolean; text: string }) {
  return <Alert variant={error ? 'danger' : 'neutral'} role={error ? 'alert' : 'status'}>
    {error ? <CircleAlert /> : <CheckCircle2 className="text-success" />}
    <AlertDescription>{text}</AlertDescription>
  </Alert>
}

function editorTitle(editor: CatalogEditor) {
  if (editor.type === 'remove') return editor.resource === 'models' ? '移除模型' : '移除上游'
  if (editor.type === 'discover') return '检测并同步模型'
  return (editor.item ? '编辑' : '添加') + (editor.type === 'model' ? '模型' : '上游服务')
}

export function ModelServicesPage({ api, catalog, onCatalog, onAccessError }: PageProps) {
  const [tab, setTab] = useState<Tab>('models')
  const [query, setQuery] = useState('')
  const [modelSelection, setModelSelection] = useState<string>()
  const [upstreamSelection, setUpstreamSelection] = useState<string>()
  const detailsId = useId()
  const [editor, setEditor] = useState<CatalogEditor>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const returnFocus = useRef<HTMLElement | null>(null)
  const addButton = useRef<HTMLElement | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const { upstreams, models } = catalog
  const sources = new Map(upstreams.map(upstream => [upstream.id, upstream]))
  const needle = query.trim().toLocaleLowerCase()
  const matching = (...values: string[]) => values.some(value => value.toLocaleLowerCase().includes(needle))
  const filteredSources = upstreams.filter(u => matching(u.id, u.label, u.baseUrl))
  const filteredModels = models.filter(m => matching(m.name, m.label, m.remoteName, sources.get(m.upstreamId)?.label ?? m.upstreamId))
  const showUpstreams = tab === 'upstreams'
  const selectedModel = filteredModels.find(model => model.name === modelSelection) ?? filteredModels[0]
  const selectedUpstream = filteredSources.find(upstream => upstream.id === upstreamSelection) ?? filteredSources[0]
  const hasRecords = (showUpstreams ? upstreams : models).length > 0
  const addUpstream = showUpstreams || !upstreams.length
  const results = showUpstreams ? filteredSources.length : filteredModels.length

  function selectTab(next: unknown) {
    if (next !== 'models' && next !== 'upstreams') return
    setTab(next)
    setQuery('')
    setNotice('')
    setError('')
  }
  function selectRecord(id: string) {
    if (showUpstreams) setUpstreamSelection(id)
    else setModelSelection(id)
    // 窄屏的详情在表格下方，选择记录后将其带入视野。
    if (window.matchMedia('(max-width: 79.999rem)').matches) {
      requestAnimationFrame(() => document.getElementById(detailsId)?.focus())
    }
  }
  function open(next: CatalogEditor, trigger: HTMLElement | null) {
    returnFocus.current = trigger
    setError('')
    setNotice('')
    setEditor(next)
  }
  function close() {
    if (busy) return
    setEditor(undefined)
    setError('')
  }
  async function update(success: string, action?: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (action) await action()
      onCatalog(await api.catalog())
      setEditor(undefined)
      setNotice(success)
    } catch (cause) {
      onAccessError(cause)
      setError(message(cause))
    } finally {
      setBusy(false)
    }
  }
  function add() {
    if (addUpstream && !showUpstreams) selectTab('upstreams')
    open({ type: addUpstream ? 'upstream' : 'model' }, addButton.current)
  }

  return <section className="space-y-6 sm:space-y-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">模型服务</h1>
        <p className="mt-2 text-sm text-muted-foreground">模型上线后，获准的租户即可在工作区使用。</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" className="max-sm:h-11" disabled={busy} aria-label="刷新目录" onClick={() => void update('目录已刷新。')}>
          <RefreshCw aria-hidden="true" />刷新
        </Button>
        <Button ref={addButton} size="sm" className="max-sm:h-11" onClick={add} disabled={busy}><Plus aria-hidden="true" />{addUpstream ? '添加上游' : '添加模型'}</Button>
      </div>
    </header>

    <Overview {...catalog} />

    <div className={cn('grid min-w-0 items-start gap-4 lg:gap-5', hasRecords && 'xl:grid-cols-[minmax(0,1fr)_19rem]')}>
      <Tabs value={tab} onValueChange={selectTab} className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 sm:py-0">
          <TabsList aria-label="模型服务视图">
            <TabsTrigger value="models"><Boxes className="size-4" aria-hidden="true" />模型目录</TabsTrigger>
            <TabsTrigger value="upstreams"><Cable className="size-4" aria-hidden="true" />上游服务</TabsTrigger>
          </TabsList>
          <div className="relative w-full sm:my-3 sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input ref={searchInput} type="search" aria-label={showUpstreams ? '搜索上游' : '搜索模型'} className="h-11 pr-9 pl-9 text-base sm:h-9 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
              value={query} onChange={event => setQuery(event.target.value)} placeholder={showUpstreams ? '搜索上游名称或地址' : '搜索模型名称或编号'} />
            {query && <Button variant="ghost" size="icon-sm" aria-label="清除搜索" className="absolute top-1/2 right-0.5 -translate-y-1/2"
              onClick={() => { setQuery(''); searchInput.current?.focus() }}><X className="size-3.5" /></Button>}
          </div>
        </div>
        {(notice || (error && !editor)) && <div className="px-4 pb-3 sm:px-6"><Feedback error={!!error} text={error || notice} /></div>}
        <TabsContent value="models">
          {filteredModels.length
            ? <ModelTable selected={selectedModel?.name} onSelect={selectRecord} detailsId={detailsId} models={filteredModels} sources={sources} busy={busy} open={open}
                publish={model => void update(model.enabled ? '模型已下线。' : '模型已上线。', () => api.publish(model))} />
            : <EmptyCatalog total={models.length} />}
        </TabsContent>
        <TabsContent value="upstreams">
          {filteredSources.length
            ? <UpstreamTable selected={selectedUpstream?.id} onSelect={selectRecord} detailsId={detailsId} upstreams={filteredSources} models={models} busy={busy} open={open} />
            : <EmptyCatalog total={upstreams.length} upstream />}
        </TabsContent>
        {needle && <p role="status" className="border-t border-border px-4 py-2 text-xs text-muted-foreground sm:px-6">找到 {results} 个{showUpstreams ? '上游服务' : '模型'}</p>}
      </Tabs>
      {results > 0 && <CatalogDetails detailsId={detailsId} model={showUpstreams ? undefined : selectedModel}
        upstream={showUpstreams ? selectedUpstream : selectedModel && sources.get(selectedModel.upstreamId)} />}
    </div>

    <Dialog open={!!editor} onOpenChange={(next, details) => { if (!next) { if (busy) details.cancel(); else close() } }}>
      {editor && <DialogContent closeLabel="关闭" closeDisabled={busy} finalFocus={() => returnFocus.current?.isConnected ? returnFocus.current : addButton.current}>
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">{editorTitle(editor)}</DialogTitle>
          {editor.type === 'discover' && <DialogDescription className="text-muted-foreground">从已评审的上游出口读取可用模型。</DialogDescription>}
        </DialogHeader>
        {error && <div className="px-6 pt-4"><Feedback error text={error} /></div>}
        {editor.type === 'model' && <ModelForm item={editor.item} upstreams={upstreams} busy={busy} close={close} save={input => void update('模型配置已保存。', () => api.saveModel(input))} />}
        {editor.type === 'upstream' && <UpstreamForm item={editor.item} busy={busy} close={close} save={input => void update('上游配置已保存。', () => api.saveUpstream(input))} />}
        {editor.type === 'remove' && <>
          <DialogDescription className="px-6 py-5 text-muted-foreground">确定移除「{editor.label}」？此操作无法撤销。</DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>取消</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void update('记录已移除。', () => api.remove(editor.resource, editor.id, editor.revision))}>确认移除</Button>
          </DialogFooter>
        </>}
        {editor.type === 'discover' && <>
          <p className="px-6 py-5"><strong>{editor.item.label}</strong><code className="mt-1 block font-mono text-sm break-all text-muted-foreground">{editor.item.active?.baseUrl}</code></p>
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>取消</Button>
            <Button disabled={busy} onClick={() => void update('检测已完成。', () => api.discover(editor.item))}>{busy ? '正在检测…' : '开始检测'}</Button>
          </DialogFooter>
        </>}
      </DialogContent>}
    </Dialog>
  </section>
}

export const modelServicesPlugin = {
  name: 'jx.model-services',
  apply(ctx: Context) { ctx.provide('jx.modelServicesPage', ModelServicesPage) },
}
