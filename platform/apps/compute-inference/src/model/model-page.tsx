import { isRequestAborted } from '@jx/platform/contracts'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import {
  AlignJustify, ArrowLeft, ArrowRight, Blocks, Boxes, CheckCircle2, CircleAlert, Ellipsis, KeyRound, LockKeyhole, PanelLeftOpen, Plus, Radio, RefreshCw, Search, Server, Settings2, Trash2,
} from 'lucide-react'
import {
  Button, Menu, Modal, SegmentedTabs, Tag, type MenuEntry, type SegmentedTab,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  Drawer, FormInput, Notice, NoticeDescription, PortalContainerProvider, Spinner,
} from '@jx/ui-kit'
import {
  message, RequestError,
  type Catalog, type Directory, type DirectoryProvider, type Model, type ModelGatewayApi,
  type Probe, type Upstream, type VaultUpstreamOption,
} from './api.ts'
import { ModelForm, ProviderForm } from './Forms.tsx'
import { BatchForm, batchBody, creditSummary } from './model-config.tsx'
import { createPlayground } from './playground'
import { useProviderDirectory } from './use-provider-directory.ts'
import { createVaultRoute } from './vault-page.tsx'
import workshop from './assets/model-workshop.webp'
import {
  Brand, isSelfHostedProvider, kindFor, mergeDynamicProviders, modalities, presetFor, providers, rowsFor,
  type ModelRow, type Preset,
} from './providers.tsx'

export interface PageProps {
  api: ModelGatewayApi
  catalog: Catalog
  onCatalog(value: Catalog): void
  onAccessError(error: unknown): void
  canLinkDeployment?: boolean
}

type Editor =
  | { type: 'provider'; item?: Upstream; preset?: Preset }
  | { type: 'model'; row: ModelRow; supplier: Upstream }
  | { type: 'batch' }
  | { type: 'remove'; item: Model | Upstream }

const emptyModels: Directory['models'] = []
const chunk = 15
const defaultAddPreset = providers.find(p => p.id === 'deepseek') ?? providers[0]

function Feedback({ error, text }: { error?: boolean; text: string }) {
  return (
    <Notice role={error ? 'alert' : 'status'} tone={error ? 'danger' : 'neutral'}>
      {error ? <CircleAlert aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
      <NoticeDescription>{text}</NoticeDescription>
    </Notice>
  )
}

function probeSummary(p: Probe) {
  const failures: Record<string, string> = {
    credentials: '凭据被拒绝',
    balance: '余额不足',
    model: '账号没有此模型',
    rate: '供应商限流',
    rejected: '供应商拒绝请求',
    timeout: '供应商响应超时',
    unavailable: '连接失败或响应无效',
  }
  const result = p.outcome === 'ok'
    ? (p.kind === 'embedding' ? '返回 ' + p.answer + ' 维向量' : '回复「' + p.answer + '」')
    : failures[p.outcome] || '测试失败'
  return p.remoteName + ' · ' + result + ' · ' + (p.elapsedMs / 1000).toFixed(2) + ' 秒'
}

function ActionMenu({ label, variant = 'ghost', items, onSelect }: {
  label: string
  variant?: 'outline' | 'ghost'
  items: readonly MenuEntry[]
  onSelect: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Menu
      open={open}
      anchor={(
        <Button
          variant={variant}
          size="sm"
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          icon={<Ellipsis size={15} aria-hidden="true" />}
        />
      )}
      items={items}
      align="end"
      portal
      autoFocus
      onSelect={(id) => { setOpen(false); onSelect(id) }}
      onClose={() => setOpen(false)}
    />
  )
}

export function ModelServicesPage({ api, catalog, onCatalog, onAccessError, canLinkDeployment = true }: PageProps) {
  const [leftHidden, setLeftHidden] = useState(false)
  const [supplierQuery, setSupplierQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [dynamicProviders, setDynamicProviders] = useState<DirectoryProvider[]>()
  const [vaultOptions, setVaultOptions] = useState<VaultUpstreamOption[] | undefined>(() => api.vaultUpstreamOptions ? [] : undefined)
  const [initialVaultId, setInitialVaultId] = useState<string | null>(() => {
    if (typeof location === 'undefined') return null
    return new URLSearchParams(location.search).get('vault')
  })
  const allProviders = useMemo(() => mergeDynamicProviders(dynamicProviders), [dynamicProviders])
  const supplier = catalog.upstreams.find(s => s.id === selected) ?? catalog.upstreams[0]
  const preset = supplier && presetFor(supplier, allProviders)
  const [editor, setEditor] = useState<Editor | undefined>(() =>
    location.hash === '#add-provider' ? { type: 'provider', preset: defaultAddPreset } : undefined)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState(supplier?.candidateModels?.length ? 'picked' : 'all')
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [modelTitle, setModelTitle] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const add = useRef<HTMLButtonElement>(null)
  const dirId = !preset || preset.id === 'gpuworks' || preset.id === 'custom' ? undefined : preset.id
  const currentDirectory = useProviderDirectory(api.directory, dirId, api.refreshProviderCatalog)

  useEffect(() => {
    if (!api.providerCatalog) return
    const abort = new AbortController()
    api.providerCatalog(abort.signal).then(
      res => { if (!abort.signal.aborted) setDynamicProviders(res.providers) },
      () => {},
    )
    return () => abort.abort()
  }, [api])

  useEffect(() => {
    if (!api.vaultUpstreamOptions) return
    const abort = new AbortController()
    api.vaultUpstreamOptions(abort.signal).then(
      opts => {
        if (abort.signal.aborted) return
        setVaultOptions(opts)
        if (initialVaultId) {
          const matchedVault = opts.find(v => v.id === initialVaultId)
          if (matchedVault?.providerPreset) {
            const matchedPreset = allProviders.find(p => p.id === matchedVault.providerPreset)
            if (matchedPreset) {
              setEditor(prev => prev?.type === 'provider' && !prev.item ? { ...prev, preset: matchedPreset } : prev)
            }
          }
        }
      },
      () => {},
    )
    return () => abort.abort()
  }, [api, editor?.type, initialVaultId, allProviders])
  const references = currentDirectory?.data?.models ?? emptyModels
  const rows = useMemo(() => supplier ? rowsFor(supplier, catalog.models, references) : [], [supplier, catalog.models, references])
  const needle = query.trim().toLowerCase()
  const filtered = rows.filter(r =>
    (tab === 'all' || (tab === 'picked' && r.candidate) || (tab === 'configured' && r.registered) || (tab === 'account' && r.discovered)) &&
    (!needle || [r.remote, r.reference?.name, r.registered?.name, r.registered?.label].some(x => x?.toLowerCase().includes(needle))),
  )
  const pages = Math.max(1, Math.ceil(filtered.length / chunk))
  const currentPage = Math.min(page, pages - 1)

  function select(id: string) {
    setSelected(id)
    setQuery('')
    setManual('')
    const target = catalog.upstreams.find(s => s.id === id)
    const hasRegistered = catalog.models.some(m => m.upstreamId === id)
    setTab(hasRegistered ? 'configured' : target?.candidateModels?.length ? 'picked' : 'all')
    setPage(0)
    setPicked([])
    setNotice('')
    setError('')
  }
  function open(value: Editor) {
    setError('')
    setNotice('')
    setModelTitle(null)
    setEditor(value)
  }
  function close() {
    if (busy) return
    setEditor(undefined)
    setModelTitle(null)
    setError('')
    if (location.hash === '#add-provider' || initialVaultId) {
      const params = new URLSearchParams(location.search)
      params.delete('vault')
      const qs = params.toString()
      setInitialVaultId(null)
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''))
    }
  }
  async function update(action: () => Promise<void>, success: string, after?: (c: Catalog) => void) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await action()
      const next = await api.catalog()
      onCatalog(next)
      setEditor(undefined)
      setModelTitle(null)
      after?.(next)
      setNotice(success)
    } catch (e) {
      onAccessError(e)
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const hasConfig = rows.filter(x => x.registered).length
  const editingPreset = editor?.type === 'provider' ? (editor.item ? presetFor(editor.item, allProviders) : editor.preset) : undefined
  const isSheet = editor?.type === 'model' || editor?.type === 'batch' || (editor?.type === 'provider' && !!editingPreset)
  const batchTargets = rows.flatMap(row => row.registered && picked.includes(row.registered.name)
    ? [{ name: row.registered.name, revision: row.registered.revision }] : [])

  const filterTabs: readonly [SegmentedTab<string>, ...SegmentedTab<string>[]] = [
    { value: 'all', label: '全部模型', id: 'model-tab-all', panelId: 'model-panel' },
    { value: 'picked', label: '已选模型', id: 'model-tab-picked', panelId: 'model-panel' },
    { value: 'account', label: '账号可用', id: 'model-tab-account', panelId: 'model-panel' },
    { value: 'configured', label: '已配置', id: 'model-tab-configured', panelId: 'model-panel' },
  ]

  const editorTitle = !editor ? '' : editor.type === 'provider'
    ? (modelTitle ?? (editor.item ? '编辑供应商连接' : '添加供应商'))
    : editor.type === 'model' ? '配置模型 · ' + editor.row.remote
      : editor.type === 'batch' ? '批量配置' : '确认移除'

  const editorBody = !editor ? null : (
    <>
      {error && <div className="editor-error"><Feedback error text={error} /></div>}
      {editor.type === 'provider' && (
        <ProviderForm
          item={editor.item}
          connections={catalog.upstreams}
          models={catalog.models}
          preset={editingPreset}
          allProviders={allProviders}
          onTitle={setModelTitle}
          choose={next => { setModelTitle(null); setEditor({ ...editor, preset: next }) }}
          readDirectory={api.directory}
          refreshDirectory={api.refreshProviderCatalog}
          discoverPreview={api.discoverPreview}
          vaultOptions={vaultOptions}
          initialVaultId={!editor.item ? initialVaultId : null}
          onOpenVault={api.vaultItems ? () => {
            close()
            history.pushState(null, '', '/admin/?section=vault')
            window.dispatchEvent(new PopStateEvent('popstate'))
          } : undefined}
          busy={busy}
          close={close}
          save={input => void update(
            () => api.saveUpstream(input),
            input.configuredModels?.length
              ? `供应商已生效，${input.configuredModels.length} 个模型已登记并上线。`
              : '供应商连接已保存并生效。',
            next => {
              select(input.id)
              if (input.configuredModels?.length) {
                setTab('configured')
                return
              }
              if (!input.candidateModels?.length) return
              const saved = next.upstreams.find(s => s.id === input.id)
              if (!saved?.candidateModels) setError('连接已保存。当前 Kun 版本未保存候选模型，请升级后编辑连接并重新选择。')
              else setTab('picked')
            },
          )}
        />
      )}
      {editor.type === 'model' && (
        <ModelForm
          row={editor.row}
          supplier={editor.supplier}
          availableModels={catalog.models}
          busy={busy}
          close={close}
          save={input => void update(() => api.saveModel(input), '模型配置已保存。')}
        />
      )}
      {editor.type === 'batch' && (
        <BatchForm
          count={batchTargets.length}
          allowAccess
          busy={busy}
          close={close}
          submit={patch => void update(() => api.batchModels(batchBody(batchTargets, patch)), '已批量更新 ' + batchTargets.length + ' 个模型。')}
        />
      )}
      {editor.type === 'remove' && (
        <p className="confirm-copy">确定移除「{editor.item.label}」？</p>
      )}
    </>
  )

  const visibleRows = filtered.slice(currentPage * chunk, (currentPage + 1) * chunk)
  const keyCount = supplier?.apiKeys?.length ?? 0
  const supplierKw = supplierQuery.trim().toLocaleLowerCase()
  const filteredUpstreams = catalog.upstreams.filter(s => !supplierKw || (s.label + ' ' + s.id + ' ' + s.baseUrl).toLocaleLowerCase().includes(supplierKw))

  return (
    <section className="model-page jx-model-jnpf-page">
      <header className="model-heading model-hero jx-model-hero-banner">
        <div className="jx-model-hero-copy">
          <div className="heading-with-tag">
            <h1>模型服务</h1>
            <Tag tone="info">统一模型路由</Tag>
          </div>
          <p>统一接入云端与本地自托管模型供应商，在线托管多组 API Key、配置模态能力与 Credit 倍率，并向企业空间即时开放。</p>
          <dl className="catalog-summary">
            <div><dt>已接入供应商</dt><dd>{catalog.upstreams.length}</dd></div>
            <div><dt>已配置模型</dt><dd>{catalog.models.length}</dd></div>
            <div><dt>已开放</dt><dd>{catalog.models.filter(model => model.enabled).length}</dd></div>
          </dl>
        </div>
        <img className="workshop-art" src={workshop} alt="" />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {api.vaultItems && (
            <Button
              variant="outline"
              disabled={busy}
              icon={<LockKeyhole size={15} />}
              onClick={() => {
                history.pushState(null, '', '/admin/?section=vault')
                window.dispatchEvent(new PopStateEvent('popstate'))
              }}
            >
              保险库
            </Button>
          )}
          <Button
            ref={add}
            variant="primary"
            onClick={() => open({ type: 'provider', preset: defaultAddPreset })}
            disabled={busy}
            icon={<Plus size={16} />}
          >
            添加供应商
          </Button>
        </div>
      </header>
      {!editor && (error || notice) && <Feedback error={!!error} text={error || notice} />}
      <div className="jx-content-wrapper vertical">
        {catalog.upstreams.length > 0 && supplier && preset ? (
          <div className="jx-directory-split jx-plugin-jnpf-split">
            {!leftHidden && (
              <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="已接入供应商">
                <header className="jx-tree-header">
                  <strong>已接入供应商 <span className="jx-plugin-cat-count">{catalog.upstreams.length}</span></strong>
                  <div className="jx-tools jx-tree-header-tools">
                    <button
                      type="button"
                      className="jx-tree-header-btn"
                      aria-label="隐藏左侧分类"
                      title="隐藏左侧供应商栏"
                      onClick={() => setLeftHidden(true)}
                    >
                      <AlignJustify size={15} />
                    </button>
                  </div>
                </header>
                <div className="jx-plugin-tree-search">
                  <input
                    type="search"
                    aria-label="搜索供应商"
                    placeholder="搜索供应商名称…"
                    value={supplierQuery}
                    onChange={e => setSupplierQuery(e.target.value)}
                  />
                  <Search size={14} aria-hidden />
                </div>
                <div className="jx-group-items jx-plugin-tree-list">
                  {filteredUpstreams.map(s => {
                    const active = s.id === supplier.id
                    return (
                      <div key={s.id} className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-pressed={active}
                          onClick={() => select(s.id)}
                        >
                          <Brand preset={presetFor(s, allProviders)} size={18} />
                          <span className="jx-tree-node-name">{s.label}</span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </aside>
            )}

            <div className="jx-work-center supplier-surface" id="model-panel">
              <div className="jx-work-toolbar jx-search-header">
                {leftHidden && (
                  <button
                    type="button"
                    className="jx-plugin-expand-tree-btn"
                    aria-label="展开左侧分类"
                    title="展开左侧供应商栏"
                    onClick={() => setLeftHidden(false)}
                  >
                    <PanelLeftOpen size={15} />
                    <span>供应商</span>
                  </button>
                )}
                <SegmentedTabs size="sm" label="模型筛选" items={filterTabs} value={tab} onChange={v => { setTab(v); setPage(0) }} />
                <label style={{ marginInlineStart: 'auto' }}>
                  关键词
                  <input
                    type="search"
                    aria-label="搜索模型"
                    placeholder="搜索模型名称或 ID"
                    value={query}
                    onChange={e => { setQuery(e.target.value); setPage(0) }}
                  />
                </label>
                {query && (
                  <Button size="sm" variant="outline" onClick={() => { setQuery(''); setPage(0) }}>重置</Button>
                )}
              </div>

              <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
                <div className="jx-tools">
                  <Brand preset={preset} size={22} />
                  <h2 className="jx-inline-entity-heading">{supplier.label}</h2>
                  <Tag tone="info">{isSelfHostedProvider(supplier.provider) ? '自托管' : '公网直连'}</Tag>
                  {supplier.vaultItemId ? (
                    <Tag tone="success">
                      <LockKeyhole size={12} aria-hidden="true" /> 保险库 · {supplier.vaultItemName || supplier.vaultItemId}
                      {supplier.vaultVersion ? ` (v${supplier.vaultVersion})` : ''}
                    </Tag>
                  ) : keyCount > 0 ? (
                    <Tag tone="success"><KeyRound size={12} aria-hidden="true" /> 已托管 {keyCount} 组密钥</Tag>
                  ) : supplier.credentialRef ? (
                    <Tag tone="info">部署挂载凭据</Tag>
                  ) : (
                    <Tag tone="neutral">免密直连</Tag>
                  )}
                  <code className="jx-inline-entity-code">{supplier.baseUrl}</code>
                  <span className="jx-entity-pill-divider" aria-hidden />
                  <span className={'dot-status ' + (supplier.reviewed ? 'ok' : '')}>
                    {supplier.reviewed ? '连接已生效' : '等待部署连接生效'}
                  </span>
                  <span className="jx-muted">已配置 {hasConfig} · 已开放 {rows.filter(x => x.registered?.enabled).length}</span>
                  {keyCount > 0 && supplier.apiKeys && (
                    <span className="jx-muted">密钥 <code>{supplier.apiKeys.map(k => `${k.name}(${k.maskedKey})`).join('、')}</code></span>
                  )}
                  {supplier.checkedAt && (
                    <span className="jx-muted">
                      同步 <time>{new Date(supplier.checkedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                    </span>
                  )}
                </div>
                <div className="jx-tools">
                  <Button size="sm" variant="outline" disabled={busy || !batchTargets.length} onClick={() => open({ type: 'batch' })}>批量配置</Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !supplier.reviewed}
                    icon={<RefreshCw size={14} />}
                    onClick={() => void update(() => api.discover(supplier), '', next => {
                      const refreshed = next.upstreams.find(s => s.id === supplier.id)
                      if (refreshed?.health !== 'healthy' && refreshed?.health !== 'degraded') setError('读取账号模型失败，请检查供应商地址、API Key 和网络，或手动输入模型 ID 配置。')
                      else setNotice(`已同步 ${refreshed.discovered.length} 个可用模型。`)
                    })}
                  >
                    同步账号模型
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    icon={<Settings2 size={14} />}
                    onClick={() => open({ type: 'provider', item: supplier })}
                  >
                    编辑连接
                  </Button>
                  <ActionMenu
                    label="供应商操作"
                    variant="outline"
                    items={[
                      { id: 'edit', label: '编辑连接与密钥', icon: <Settings2 size={15} /> },
                      { id: 'remove', label: '移除供应商', icon: <Trash2 size={15} />, danger: true },
                    ]}
                    onSelect={(id) => {
                      if (id === 'edit') open({ type: 'provider', item: supplier })
                      if (id === 'remove') open({ type: 'remove', item: supplier })
                    }}
                  />
                </div>
              </div>

              {supplier.probe && (
                <div className="probe-result">
                  <Feedback error={supplier.probe.outcome !== 'ok'} text={'最近一次真实测试 · ' + probeSummary(supplier.probe)} />
                </div>
              )}
              {dirId && (
                <div className="directory-caption" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span>
                    {currentDirectory?.error
                      ? '公开目录暂不可用，可同步账号或手动配置。'
                      : !currentDirectory?.data
                        ? '正在读取 Models.dev 参考目录…'
                        : '规格来自 Models.dev' + (currentDirectory.data.stale ? '（缓存）' : '')
                          + (currentDirectory.data.fetchedAt ? ' · ' + new Date(currentDirectory.data.fetchedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
                          + '，账号可用性以供应商同步或测试调用结果为准。'}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={currentDirectory.loading || currentDirectory.refreshing}
                    icon={<RefreshCw size={12} />}
                    onClick={() => void currentDirectory.forceRefresh()}
                  >
                    {currentDirectory.refreshing ? '正在同步…' : '刷新公开目录'}
                  </Button>
                </div>
              )}
              <div className="console-table-wrap jx-work-table">
              <table className="console-table">
                <thead>
                  <tr>
                    <th className="check-col">
                      <input
                        type="checkbox"
                        aria-label="选中本页已配置模型"
                        disabled={!visibleRows.some(r => r.registered)}
                        checked={visibleRows.some(r => r.registered) && visibleRows.filter(r => r.registered).every(r => picked.includes(r.registered!.name))}
                        onChange={e => {
                          const names = visibleRows.flatMap(r => r.registered ? [r.registered.name] : [])
                          setPicked(e.target.checked ? [...new Set([...picked, ...names])] : picked.filter(name => !names.includes(name)))
                        }}
                      />
                    </th>
                    <th>模型</th>
                    <th>模态与规格</th>
                    <th>Credit 倍率</th>
                    <th>开放状态</th>
                    <th className="align-end">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(r => {
                    const contextVal = r.registered?.capabilities?.contextTokens ?? r.reference?.limit?.context
                    const creditsVal = r.registered?.capabilities?.credits
                    return (
                      <tr key={r.registered ? 'configured:' + r.registered.name : 'catalog:' + r.remote}>
                        <td>
                          {r.registered && (
                            <input
                              type="checkbox"
                              aria-label={'选择 ' + r.remote}
                              checked={picked.includes(r.registered.name)}
                              onChange={e => setPicked(e.target.checked ? [...picked, r.registered!.name] : picked.filter(name => name !== r.registered!.name))}
                            />
                          )}
                        </td>
                        <td>
                          <div className="table-model">
                            <Brand preset={preset} modelId={r.remote} size={21} />
                            <div>
                              <strong>{r.registered?.label ?? r.reference?.name ?? r.remote}</strong>
                              <code>{r.remote}{r.registered && r.registered.name !== r.remote ? ` → ${r.registered.name}` : ''}</code>
                              {r.source && (
                                <small className="policy-note">
                                  {canLinkDeployment
                                    ? <a href={import.meta.env.BASE_URL + '?' + new URLSearchParams({
                                      section: 'inference-deployments', upstream: supplier.id, deployment: String(r.source.deploymentId),
                                    }).toString()}>来自推理部署 #{r.source.deploymentId}</a>
                                    : <>来自推理部署 #{r.source.deploymentId}</>}
                                </small>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="mode-list">
                            {(r.registered?.capabilities?.input ?? r.reference?.modalities?.input ?? []).map(v => <small key={v}>{modalities[v] ?? v}</small>)}
                            {!!contextVal && <small>{contextVal >= 1048576 ? `${Math.round(contextVal / 1048576)}M` : `${Math.round(contextVal / 1024)}K`}</small>}
                            {(r.registered?.capabilities?.toolCalling ?? r.reference?.toolCalling) && <small>工具</small>}
                            {(r.registered?.capabilities?.reasoning ?? r.reference?.reasoning) && <small>思考</small>}
                          </div>
                        </td>
                        <td>
                          <span className="muted-copy">{creditsVal ? creditSummary(creditsVal) : '未配置'}</span>
                        </td>
                        <td>
                          <span className={'dot-status ' + (r.registered?.enabled ? 'ok' : '')}>
                            {r.registered ? (r.registered.enabled ? '已开放' : '未开放') : r.source ? '未开放' : r.discovered ? '账号可用' : r.candidate ? '已选候选' : '参考目录'}
                          </span>
                          {r.source?.health === 'degraded' && <Tag tone="neutral">不可用</Tag>}
                          {r.source?.health === 'unknown' && <Tag tone="neutral">状态待确认</Tag>}
                          {!!r.registered?.capabilities?.tpm && <small className="policy-note">TPM {r.registered.capabilities.tpm}M</small>}
                        </td>
                        <td>
                          <div className="row-actions">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || !supplier.reviewed}
                              onClick={() => void update(() => api.probe(supplier, r.remote, kindFor(r)), '')}
                            >
                              测试调用
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => open({ type: 'model', row: r, supplier })}>配置</Button>
                            <ActionMenu
                              label={r.remote + ' 操作'}
                              items={[
                                { id: 'probe', label: '测试调用', icon: <Radio size={15} />, disabled: busy || !supplier.reviewed },
                                ...(r.registered ? [
                                  { id: 'publish', label: r.registered.enabled ? '下线模型' : '开放模型', disabled: busy || (!supplier.reviewed && !r.registered.enabled) },
                                  { id: 'remove', label: '移除模型', danger: true, disabled: busy || r.registered.enabled },
                                ] : []),
                              ]}
                              onSelect={(id) => {
                                if (id === 'probe') void update(() => api.probe(supplier, r.remote, kindFor(r)), '')
                                if (id === 'publish' && r.registered) {
                                  const reg = r.registered
                                  void update(() => api.publish(reg), reg.enabled ? '模型已下线。' : '模型已向所选租户开放。')
                                }
                                if (id === 'remove' && r.registered) open({ type: 'remove', item: r.registered })
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {!filtered.length && (
              <div className="models-empty">
                {needle ? '没有匹配的模型。' : '此视图下暂无模型。可同步供应商账号，或在下方输入模型 ID 直接配置并上线。'}
              </div>
            )}
            <div className="model-paging">
              <span>共 {filtered.length} 个模型</span>
              <div>
                <Button size="sm" variant="outline" aria-label="上一页" disabled={!currentPage} onClick={() => setPage(currentPage - 1)} icon={<ArrowLeft size={14} />} />
                <span>{currentPage + 1} / {pages}</span>
                <Button size="sm" variant="outline" aria-label="下一页" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)} icon={<ArrowRight size={14} />} />
              </div>
            </div>
            <form
              className="manual-model"
              onSubmit={e => {
                e.preventDefault()
                const id = manual.trim()
                if (id) open({ type: 'model', supplier, row: rows.find(r => r.remote === id) ?? { remote: id } })
              }}
            >
              <FormInput
                aria-label="手动输入供应商模型 ID"
                placeholder="手动输入供应商模型 ID（例如 deepseek-chat、qwen2.5-72b-instruct）"
                value={manual}
                onChange={e => setManual(e.target.value)}
                maxLength={200}
                required
              />
              <Button size="sm" variant="outline" type="submit" disabled={!manual.trim() || busy}>配置此模型</Button>
            </form>
            </div>
          </div>
        ) : (
          <div className="first-supplier">
            <Server size={32} />
            <h2>接入第一家模型供应商</h2>
            <p>点右上角「添加供应商」，在线填写 API Key 并勾选模型即可一键开放给工作区。</p>
          </div>
        )}
      </div>
      {isSheet ? (
        <Drawer
          open={!!editor}
          onClose={close}
          title={editorTitle}
          closeLabel="关闭"
          width="min(920px, 96vw)"
          className="model-sheet"
        >
          {editor?.type === 'model' && <p className="sheet-subtitle">{editor.supplier.label}</p>}
          {editorBody}
        </Drawer>
      ) : (
        <Modal
          open={!!editor}
          onClose={close}
          title={editorTitle}
          closeLabel="关闭"
          className={editor?.type === 'provider' ? 'provider-dialog' : undefined}
          contentClassName={editor?.type === 'provider' ? 'provider-dialog-content' : undefined}
          footer={editor?.type === 'remove' ? (
            <div className="editor-footer">
              <Button variant="outline" disabled={busy} onClick={close}>取消</Button>
              <Button
                variant="primary"
                className="jx-btn-danger"
                disabled={busy}
                onClick={() => {
                  const i = editor.item
                  void update(() => 'remoteName' in i ? api.remove('models', i.name, i.revision) : api.remove('upstreams', i.id, i.revision), '记录已移除。')
                }}
              >
                确认移除
              </Button>
            </div>
          ) : undefined}
        >
          <PortalContainerProvider>{editorBody}</PortalContainerProvider>
        </Modal>
      )}
    </section>
  )
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; catalog: Catalog }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createModelServicesRoute(api: ModelGatewayApi, hasDeploymentsPage: () => boolean) {
  return function ModelServicesRoute({ onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void api.catalog(abort.signal).then(
        (catalog) => { if (!abort.signal.aborted) setState({ mode: 'ready', catalog }) },
        (error) => {
          if (isRequestAborted(error, abort.signal)) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: message(error) })
        },
      )
      return () => { abort.abort() }
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return (
        <ModelServicesPage
          api={api}
          catalog={state.catalog}
          canLinkDeployment={hasDeploymentsPage()}
          onCatalog={catalog => setState({ mode: 'ready', catalog })}
          onAccessError={(error) => {
            onAccessError(error)
            if (error instanceof RequestError && error.status === 403) {
              setState({ mode: 'forbidden', error: message(error) })
            }
          }}
        />
      )
    }

    return (
      <section className="console-status" aria-busy={state.mode === 'loading'}>
        {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
        <h1>{state.mode === 'loading' ? '正在加载' : state.mode === 'forbidden' ? '需要平台管理权限' : '暂时无法加载'}</h1>
        {state.mode !== 'loading' && <p role="alert">{state.error}</p>}
        {state.mode === 'failed' && <Button variant="outline" onClick={() => retry(n => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>}
      </section>
    )
  }
}

export const modelServicesPlugin = {
  name: 'jx.model-services',
  inject: ['jx.pages', 'jx.modelGatewayApi'] as const,
  apply(ctx: Context) {
    const Component = createModelServicesRoute(ctx['jx.modelGatewayApi'], () => Boolean(ctx['jx.pages'].findByRoute('inference-deployments')))
    ctx.effect(() => ctx['jx.pages'].register({
      id: 'models',
      routes: ['models'],
      group: '服务管理',
      label: '模型服务',
      order: 10,
      icon: () => <Blocks aria-hidden="true" />,
      Component,
    }), 'jx.model-services: page')
    const api = ctx['jx.modelGatewayApi']
    if (api.playgroundModels && api.playgroundChat) {
      ctx.effect(() => ctx['jx.pages'].register({
        id: 'models-playground', routes: ['models-playground'], group: '服务管理', label: '试验场',
        audience: 'workspace', order: 11, icon: () => <Radio aria-hidden="true" />, Component: createPlayground(api),
      }), 'jx.model-services: playground')
    }
    if (api.vaultItems) {
      ctx.effect(() => ctx['jx.pages'].register({
        id: 'vault', routes: ['vault'], group: '服务管理', label: '保险库',
        order: 12, icon: () => <LockKeyhole aria-hidden="true" />, Component: createVaultRoute(api),
      }), 'jx.model-services: vault')
    }
  },
}
