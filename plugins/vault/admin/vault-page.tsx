/// <reference types="vite/client" />
/// <reference path="./styles.d.ts" />
import { isRequestAborted, RequestError } from '@jx/platform/contracts'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Clipboard, Eye, EyeOff, FileCode2,
  Globe, History, KeyRound, LockKeyhole, Pencil, Plug, Plus, RefreshCw, RotateCcw, Search, Sparkles, Trash2,
} from 'lucide-react'
import { Button, Menu, Modal, Tag, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  Drawer, Field, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, PasswordInput,
  PortalContainerProvider, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner, Textarea,
} from '@jx/ui-kit'
import {
  type VaultApi, type VaultCategory, type VaultEntryInput, type VaultEnvironment,
  type VaultItem, type VaultItemInput, type VaultOverview, type VaultVersionHistory,
} from '@jx/vault/shared'
import { Choice, Footer, TextField } from '@jx/console-workbench/fields'
import providers from '@jx/console-workbench/provider-presets.json'
import './vault-page.css'

function message(error: unknown) {
  if (error instanceof RequestError) {
    if (error.status === 403) return '当前账号没有凭据管理或明文查看权限。'
    if (error.pointer === '#/inUse') return '请先解绑正在引用此凭据的服务。'
    if (error.status === 409) return '记录已被修改或编号已存在，请刷新后核对。'
    return error.message
  }
  return '连接失败，请检查网络后重试。'
}

export const vaultCategoryLabels: Record<VaultCategory, string> = {
  'model-provider': '模型供应商',
  'mcp-connector': 'MCP 与连接器',
  'env-config': '环境变量',
  'login-credential': '登录信息',
}

export const vaultEnvLabels: Record<VaultEnvironment, string> = {
  production: '生产',
  staging: '预发',
  development: '开发',
  shared: '共享',
}

const environmentOptions = [
  { value: 'all', label: '全部环境' },
  { value: 'production', label: '生产' }, { value: 'staging', label: '预发' },
  { value: 'development', label: '开发' }, { value: 'shared', label: '全局共享' },
] as const

const secretKeyHeuristic = /(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD|CREDENTIAL|PRIVATE|AUTH)/i

export function parseDotEnvEntries(raw: string): VaultEntryInput[] {
  const result: VaultEntryInput[] = []
  const seen = new Map<string, number>()
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line
    const eq = normalized.indexOf('=')
    if (eq <= 0) continue
    const key = normalized.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(key)) continue
    let val = normalized.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    const entry: VaultEntryInput = {
      key,
      value: val,
      isSecret: secretKeyHeuristic.test(key) && !/(?:_URL|_HOST|_PORT|_ENDPOINT|_MODEL)$/i.test(key),
      comment: '',
    }
    const existingIdx = seen.get(key)
    if (existingIdx !== undefined) result[existingIdx] = entry
    else {
      seen.set(key, result.length)
      result.push(entry)
    }
  }
  return result
}

interface DraftEntry {
  rowId: string
  key: string
  value: string
  isSecret: boolean
  comment: string
  existingMasked?: string
}

function defaultEntriesForCategory(category: VaultCategory, presetUrl = ''): DraftEntry[] {
  if (category === 'model-provider') {
    return [
      { rowId: 'e-1', key: 'BASE_URL', value: presetUrl, isSecret: false, comment: '接口基础地址' },
      { rowId: 'e-2', key: 'API_KEY', value: '', isSecret: true, comment: '主密钥' },
    ]
  }
  if (category === 'mcp-connector') {
    return [
      { rowId: 'e-1', key: 'ENDPOINT', value: '', isSecret: false, comment: 'MCP 服务地址' },
      { rowId: 'e-2', key: 'BEARER_TOKEN', value: '', isSecret: true, comment: '访问令牌' },
    ]
  }
  if (category === 'login-credential') {
    return [
      { rowId: 'e-1', key: 'USERNAME', value: '', isSecret: false, comment: '登录账号或邮箱' },
      { rowId: 'e-2', key: 'PASSWORD', value: '', isSecret: true, comment: '登录密码或令牌' },
    ]
  }
  return [
    { rowId: 'e-1', key: 'APP_ENV_KEY', value: '', isSecret: true, comment: '' },
  ]
}

function categoryIcon(item: Pick<VaultItem, 'category' | 'providerPreset'>) {
  if (item.providerPreset) {
    const matched = providers.find(p => p.id === item.providerPreset)
    if (matched?.icon) return <span className="provider-brand" style={{width:26,height:26}}>
      <img src={import.meta.env.BASE_URL + 'model-brands/' + matched.icon + '.svg'} alt="" />
    </span>
  }
  if (item.category === 'model-provider') return <Sparkles size={18} />
  if (item.category === 'mcp-connector') return <Plug size={18} />
  if (item.category === 'login-credential') return <Globe size={18} />
  return <FileCode2 size={18} />
}

function subtitleFor(item: VaultItem): string {
  const nonSecret = item.entries.find(e => !e.isSecret && e.value && e.value !== item.name)?.value
  if (item.category === 'login-credential' && nonSecret) return nonSecret
  if (item.targetUrl && item.targetUrl !== item.name) return item.targetUrl
  return nonSecret || item.targetUrl || item.description || item.folderPath
}

type ActivePanel =
  | { mode: 'detail'; id: string }
  | { mode: 'create'; category: VaultCategory }
  | { mode: 'edit'; item: VaultItem }
  | { mode: 'delete'; item: VaultItem }

export function VaultWorkbench({
  api,
  embedded = false,
  onAccessError,
  onUseInModelService,
}: {
  api: VaultApi
  embedded?: boolean
  onAccessError?(error: unknown): void
  onUseInModelService?(item: VaultItem): void
}) {
  const [overview, setOverview] = useState<VaultOverview>({
    items: [],
    summary: { total: 0, byCategory: {}, byEnvironment: {}, linkedUpstreams: 0 },
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultCategory>('all')
  const [envFilter, setEnvFilter] = useState<'all' | VaultEnvironment>('all')
  const [query, setQuery] = useState('')
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [panel, setPanel] = useState<ActivePanel | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [revealedValues, setRevealedValues] = useState<Record<string, string>>({})
  const [revealingKey, setRevealingKey] = useState<string | null>(null)
  const [history, setHistory] = useState<VaultVersionHistory | null>(null)
  const [loadingHistory, setLoadingHistory] = useState(false)

  const reload = useCallback(async (signal?: AbortSignal) => {
    if (!api.vaultItems) {
      setLoading(false)
      setLoadError('当前服务端未启用配置保险库接口。')
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const next = await api.vaultItems(signal)
      if (!signal?.aborted) {
        setOverview(next)
        setLoading(false)
      }
    } catch (e) {
      if (isRequestAborted(e, signal)) return
      onAccessError?.(e)
      setLoadError(message(e))
      setLoading(false)
    }
  }, [api, onAccessError])

  useEffect(() => {
    const abort = new AbortController()
    void reload(abort.signal)
    return () => abort.abort()
  }, [reload])

  const detailItem = useMemo(() => {
    if (panel?.mode !== 'detail') return undefined
    return overview.items.find(x => x.id === panel.id)
  }, [overview.items, panel])

  useEffect(() => {
    setRevealedValues({})
    setHistory(null)
    if (panel?.mode !== 'detail' || !api.vaultVersions) return
    const abort = new AbortController()
    setLoadingHistory(true)
    api.vaultVersions(panel.id, abort.signal).then(
      res => { if (!abort.signal.aborted) { setHistory(res); setLoadingHistory(false) } },
      () => { if (!abort.signal.aborted) setLoadingHistory(false) },
    )
    return () => abort.abort()
  }, [api, panel])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return overview.items.filter(item => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false
      if (envFilter !== 'all' && item.environment !== envFilter) return false
      if (!q) return true
      return [
        item.name, item.id, item.targetUrl, item.referenceUri, item.folderPath, item.description,
        ...item.tags, ...item.entries.map(e => e.key),
      ].some(field => field?.toLowerCase().includes(q))
    })
  }, [overview.items, categoryFilter, envFilter, query])

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(`已复制${label}`)
    } catch {
      setError('浏览器未授予剪贴板权限，请手动复制。')
    }
  }

  async function toggleReveal(item: VaultItem, key: string) {
    if (Object.prototype.hasOwnProperty.call(revealedValues, key)) {
      const next = { ...revealedValues }
      delete next[key]
      setRevealedValues(next)
      return
    }
    if (!api.revealVaultItem) return
    setRevealingKey(key)
    setError('')
    try {
      const res = await api.revealVaultItem(item.id, key)
      setRevealedValues(prev => ({ ...prev, ...res.values }))
    } catch (e) {
      onAccessError?.(e)
      setError(message(e))
    } finally {
      setRevealingKey(null)
    }
  }

  async function handleSave(input: VaultItemInput, isUpdate: boolean) {
    if (!api.saveVaultItem || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.saveVaultItem(input, isUpdate)
      await reload()
      setPanel({ mode: 'detail', id: input.id })
      setNotice(isUpdate ? `已更新保险库项目「${input.name}」。` : `已创建保险库项目「${input.name}」。`)
    } catch (e) {
      onAccessError?.(e)
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleRollback(item: VaultItem, targetVersion: number) {
    if (!api.rollbackVaultItem || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.rollbackVaultItem(item.id, targetVersion, item.revision)
      await reload()
      if (api.vaultVersions) setHistory(await api.vaultVersions(item.id))
      setRevealedValues({})
      setNotice(`已回滚至历史版本 v${targetVersion}，关联的模型供应商已立即切换生效。`)
    } catch (e) {
      onAccessError?.(e)
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(item: VaultItem) {
    if (!api.deleteVaultItem || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.deleteVaultItem(item.id, item.revision)
      await reload()
      setPanel(null)
      setNotice(`已删除保险库项目「${item.name}」。`)
    } catch (e) {
      onAccessError?.(e)
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const addItems: readonly MenuEntry[] = [
    { id: 'model-provider', label: '模型供应商配置（API Key 池 + 地址）', icon: <Sparkles size={15} /> },
    { id: 'env-config', label: '环境变量配置组（支持 .env 导入）', icon: <FileCode2 size={15} /> },
    { id: 'mcp-connector', label: 'MCP 与连接器凭据', icon: <Plug size={15} /> },
    { id: 'login-credential', label: '登录信息与服务凭据', icon: <KeyRound size={15} /> },
  ]

  const categoryTabs: { id: 'all' | VaultCategory; label: string; count: number }[] = [
    { id: 'all', label: '全部', count: overview.summary.total },
    { id: 'model-provider', label: '模型供应商', count: overview.summary.byCategory['model-provider'] ?? 0 },
    { id: 'mcp-connector', label: 'MCP 与连接器', count: overview.summary.byCategory['mcp-connector'] ?? 0 },
    { id: 'env-config', label: '环境变量', count: overview.summary.byCategory['env-config'] ?? 0 },
    { id: 'login-credential', label: '登录信息', count: overview.summary.byCategory['login-credential'] ?? 0 },
  ]

  if (loading && !overview.items.length) {
    return (
      <section className="console-status" aria-busy="true">
        <Spinner />
        <h1>正在加载保险库</h1>
      </section>
    )
  }

  if (loadError && !overview.items.length) {
    return (
      <section className="console-status">
        <LockKeyhole aria-hidden="true" />
        <h1>暂时无法加载保险库</h1>
        <p role="alert">{loadError}</p>
        <Button variant="outline" onClick={() => void reload()} icon={<RefreshCw size={14} />}>重试</Button>
      </section>
    )
  }

  return (
    <section className="jx-vault-page" data-embedded={embedded} aria-label="保险库">
      {!embedded && (
        <header className="jx-vault-hero">
          <div>
            <h1>保险库</h1>
            <p>
              集中加密保管模型供应商 API Key 池、MCP 连接凭据、多环境配置变量与服务登录信息。密钥默认掩码脱敏，明文查看留存审计，支持多版本历史一键回滚，并在「模型服务」中直接引用生效。
            </p>
            <dl className="jx-vault-metrics">
              <div><dt>全部项目</dt><dd>{overview.summary.total}</dd></div>
              <div><dt>模型供应商凭据</dt><dd>{overview.summary.byCategory['model-provider'] ?? 0}</dd></div>
              <div><dt>环境变量与连接器</dt><dd>{(overview.summary.byCategory['env-config'] ?? 0) + (overview.summary.byCategory['mcp-connector'] ?? 0)}</dd></div>
              <div><dt>已关联模型上游</dt><dd>{overview.summary.linkedUpstreams}</dd></div>
            </dl>
          </div>
          <Button variant="outline" size="sm" onClick={() => void reload()} icon={<RefreshCw size={14} />}>
            刷新
          </Button>
        </header>
      )}

      {!panel && (error || notice) && (
        <Notice role={error ? 'alert' : 'status'} tone={error ? 'danger' : 'neutral'}>
          {error ? <CircleAlert aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
          <NoticeDescription>{error || notice}</NoticeDescription>
        </Notice>
      )}

      <div className="jx-vault-toolbar">
        <div className="jx-vault-pills" role="group" aria-label="保险库分类筛选">
          {categoryTabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              className="jx-vault-pill"
              aria-pressed={categoryFilter === tab.id}
              onClick={() => setCategoryFilter(tab.id)}
            >
              {tab.label}
              <span>{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="jx-vault-actions">
          <Select items={environmentOptions} value={envFilter}
            onValueChange={next => { if (next) setEnvFilter(next) }}>
            <SelectTrigger aria-label="筛选环境" className="jx-vault-env-select"><SelectValue /></SelectTrigger>
            <SelectContent>{environmentOptions.map(item =>
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
          </Select>

          <div className="jx-vault-search">
            <FormInput
              type="search"
              leadingIcon={<Search size={15} />}
              aria-label="搜索保险库"
              placeholder="搜索保险库名称、域名或键名"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>

          <Menu
            open={addMenuOpen}
            anchor={(
              <Button
                variant="primary"
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen(v => !v)}
                icon={<Plus size={15} />}
              >
                添加项目 <ChevronDown size={14} />
              </Button>
            )}
            items={addItems}
            align="end"
            portal
            autoFocus
            onSelect={id => {
              setAddMenuOpen(false)
              setError('')
              setNotice('')
              setPanel({ mode: 'create', category: id as VaultCategory })
            }}
            onClose={() => setAddMenuOpen(false)}
          />
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="jx-vault-list" role="list" aria-label="保险库项目列表">
          {filtered.map(item => (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className="jx-vault-card"
              onClick={() => { setError(''); setNotice(''); setPanel({ mode: 'detail', id: item.id }) }}
            >
              <div className="jx-vault-card-main">
                <span className="jx-vault-icon" aria-hidden="true">{categoryIcon(item)}</span>
                <div className="jx-vault-card-body">
                  <div className="jx-vault-card-title">
                    <strong>{item.name}</strong>
                    <Tag tone={item.environment === 'production' ? 'info' : 'neutral'}>
                      {vaultEnvLabels[item.environment] ?? item.environment}
                    </Tag>
                    <Tag tone="neutral">v{item.currentVersion}</Tag>
                    {item.referencedBy.length > 0 && (
                      <Tag tone="success">已关联 {item.referencedBy.length} 个模型供应商</Tag>
                    )}
                  </div>
                  <div className="jx-vault-card-sub">
                    <span>{subtitleFor(item)}</span>
                    <code>{item.referenceUri}</code>
                    <span>{item.secretCount} 项加密密钥 · {item.configCount} 项配置</span>
                  </div>
                </div>
              </div>
              <div className="jx-vault-card-right">
                <span>{vaultCategoryLabels[item.category]}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="jx-vault-empty">
          <LockKeyhole size={26} aria-hidden="true" />
          <p>{overview.items.length === 0 ? '保险库暂无保存的配置与密钥项目。' : '没有匹配的保险库项目。'}</p>
          {overview.items.length === 0 && (
            <Button
              variant="outline"
              size="sm"
              icon={<Plus size={14} />}
              onClick={() => setPanel({ mode: 'create', category: 'model-provider' })}
            >
              新建模型供应商凭据
            </Button>
          )}
        </div>
      )}

      <Drawer
        open={panel?.mode === 'detail' && Boolean(detailItem)}
        title={detailItem ? `${detailItem.name} · v${detailItem.currentVersion}` : '项目详情'}
        closeLabel="关闭保险库详情"
        width="min(720px, 96vw)"
        onClose={() => { if (!busy) setPanel(null) }}
      >
        {detailItem && (
          <PortalContainerProvider>
            <div className="jx-vault-detail">
              {(error || notice) && (
                <Notice role={error ? 'alert' : 'status'} tone={error ? 'danger' : 'neutral'}>
                  {error ? <CircleAlert aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
                  <NoticeDescription>{error || notice}</NoticeDescription>
                </Notice>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Clipboard size={14} />}
                    onClick={() => void copyText(detailItem.referenceUri, '引用地址')}
                  >
                    复制引用地址
                  </Button>
                  {onUseInModelService && (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<Sparkles size={14} />}
                      onClick={() => {
                        setPanel(null)
                        onUseInModelService(detailItem)
                      }}
                    >
                      用于添加模型供应商
                    </Button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Pencil size={14} />}
                    onClick={() => { setError(''); setNotice(''); setPanel({ mode: 'edit', item: detailItem }) }}
                  >
                    编辑 / 轮换密钥
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Trash2 size={14} />}
                    onClick={() => { setError(''); setNotice(''); setPanel({ mode: 'delete', item: detailItem }) }}
                  >
                    删除
                  </Button>
                </div>
              </div>

              <dl className="jx-vault-detail-meta">
                <div><dt>引用标识</dt><dd><code>{detailItem.referenceUri}</code></dd></div>
                <div><dt>分类与环境</dt><dd>{vaultCategoryLabels[detailItem.category]} · {vaultEnvLabels[detailItem.environment]}（{detailItem.folderPath}）</dd></div>
                <div><dt>目标地址</dt><dd>{detailItem.targetUrl || '未设置'}</dd></div>
                <div><dt>最近更新</dt><dd>{new Date(detailItem.updatedAt).toLocaleString('zh-CN')}（{detailItem.updatedBy}）</dd></div>
                {detailItem.description && (
                  <div style={{ gridColumn: '1 / -1' }}><dt>备注说明</dt><dd>{detailItem.description}</dd></div>
                )}
              </dl>

              <section aria-label="配置与密钥条目">
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>配置与密钥条目（{detailItem.entries.length}）</h3>
                <div className="jx-vault-entries-box">
                  <table className="jx-vault-entries-table" aria-label="键值列表">
                    <thead>
                      <tr>
                        <th>键名 (KEY)</th>
                        <th>值 / 掩码摘要</th>
                        <th>备注</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailItem.entries.map(entry => {
                        const revealed = revealedValues[entry.key]
                        const displayVal = entry.isSecret ? (revealed ?? entry.maskedValue) : (entry.value ?? '')
                        return (
                          <tr key={entry.key}>
                            <td>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <code>{entry.key}</code>
                                {entry.isSecret && <Tag tone="info">加密</Tag>}
                              </span>
                            </td>
                            <td className="jx-vault-entry-val">{displayVal || '（空）'}</td>
                            <td>{entry.comment || '—'}</td>
                            <td>
                              <div style={{ display: 'flex', gap: 4 }}>
                                {entry.isSecret && api.revealVaultItem && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label={(revealed !== undefined ? '隐藏 ' : '查看 ') + entry.key}
                                    disabled={revealingKey === entry.key}
                                    icon={revealed !== undefined ? <EyeOff size={13} /> : <Eye size={13} />}
                                    onClick={() => void toggleReveal(detailItem, entry.key)}
                                  >
                                    {revealed !== undefined ? '隐藏' : '查看'}
                                  </Button>
                                )}
                                {(!entry.isSecret || revealed !== undefined) && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label={'复制 ' + entry.key}
                                    icon={<Clipboard size={13} />}
                                    onClick={() => void copyText(displayVal, entry.key)}
                                  >
                                    复制
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {detailItem.referencedBy.length > 0 && (
                <section aria-label="已关联的模型供应商">
                  <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>正在引用此凭据的模型供应商（{detailItem.referencedBy.length}）</h3>
                  <div className="jx-vault-ref-list">
                    {detailItem.referencedBy.map(ref => (
                      <div key={ref.id} className="jx-vault-ref-row">
                        <div>
                          <strong>{ref.label}</strong> <code>{ref.id}</code>
                        </div>
                        <code>{ref.baseUrl}</code>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section aria-label="版本历史与回滚">
                <h3 style={{ margin: '0 0 8px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <History size={15} /> 版本历史与一键回滚
                </h3>
                {loadingHistory ? (
                  <p className="muted-copy">正在读取版本记录…</p>
                ) : history && history.versions.length > 0 ? (
                  <div className="jx-vault-versions">
                    {history.versions.map(ver => (
                      <div key={ver.version} className="jx-vault-version-item">
                        <div>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <strong>v{ver.version} · {ver.summary}</strong>
                            {ver.version === detailItem.currentVersion && <Tag tone="success">当前生效</Tag>}
                          </span>
                          <small>
                            {new Date(ver.createdAt).toLocaleString('zh-CN')} · {ver.createdBy} · 涉及键：{ver.changedKeys.join(', ') || '无'}
                          </small>
                        </div>
                        {ver.version < detailItem.currentVersion && api.rollbackVaultItem && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            icon={<RotateCcw size={13} />}
                            onClick={() => void handleRollback(detailItem, ver.version)}
                          >
                            回滚至 v{ver.version}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted-copy">当前为初始版本 v{detailItem.currentVersion}。</p>
                )}
              </section>
            </div>
          </PortalContainerProvider>
        )}
      </Drawer>

      <Drawer
        open={panel?.mode === 'create' || panel?.mode === 'edit'}
        title={panel?.mode === 'edit' ? `编辑保险库项目 · ${panel.item.name}` : '新建保险库项目'}
        closeLabel="关闭保险库编辑"
        width="min(760px, 96vw)"
        onClose={() => { if (!busy) setPanel(panel?.mode === 'edit' ? { mode: 'detail', id: panel.item.id } : null) }}
      >
        {(panel?.mode === 'create' || panel?.mode === 'edit') && (
          <PortalContainerProvider>
            {error && (
              <div className="editor-error">
                <Notice role="alert" tone="danger">
                  <CircleAlert aria-hidden="true" />
                  <NoticeDescription>{error}</NoticeDescription>
                </Notice>
              </div>
            )}
            <VaultItemEditorForm
              initialCategory={panel.mode === 'create' ? panel.category : panel.item.category}
              existing={panel.mode === 'edit' ? panel.item : undefined}
              busy={busy}
              close={() => setPanel(panel.mode === 'edit' ? { mode: 'detail', id: panel.item.id } : null)}
              save={input => void handleSave(input, panel.mode === 'edit')}
            />
          </PortalContainerProvider>
        )}
      </Drawer>

      <Modal
        open={panel?.mode === 'delete'}
        title="确认删除保险库项目"
        closeLabel="关闭"
        onClose={() => { if (!busy) setPanel(panel?.mode === 'delete' ? { mode: 'detail', id: panel.item.id } : null) }}
        footer={panel?.mode === 'delete' ? (
          <div className="editor-footer">
            <Button variant="outline" disabled={busy} onClick={() => setPanel({ mode: 'detail', id: panel.item.id })}>取消</Button>
            <Button variant="primary" className="jx-btn-danger" disabled={busy} onClick={() => void handleDelete(panel.item)}>
              {busy ? '正在删除…' : '确认删除'}
            </Button>
          </div>
        ) : undefined}
      >
        {panel?.mode === 'delete' && (
          <>
            {error && (
              <Notice role="alert" tone="danger">
                <CircleAlert aria-hidden="true" />
                <NoticeDescription>{error}</NoticeDescription>
              </Notice>
            )}
            <p className="confirm-copy">
              确定永久删除保险库项目「{panel.item.name}」（<code>{panel.item.referenceUri}</code>）及其全部历史版本？此操作不可撤销。
            </p>
          </>
        )}
      </Modal>
    </section>
  )
}

function VaultItemEditorForm({
  initialCategory,
  existing,
  busy,
  close,
  save,
}: {
  initialCategory: VaultCategory
  existing?: VaultItem
  busy: boolean
  close(): void
  save(input: VaultItemInput): void
}) {
  const [category, setCategory] = useState<VaultCategory>(existing?.category ?? initialCategory)
  const [environment, setEnvironment] = useState<VaultEnvironment>(existing?.environment ?? 'production')
  const [presetId, setPresetId] = useState<string>(existing?.providerPreset ?? (initialCategory === 'model-provider' ? 'deepseek' : ''))
  const [name, setName] = useState(existing?.name ?? (initialCategory === 'model-provider' ? 'DeepSeek 凭据' : ''))
  const [id, setId] = useState(existing?.id ?? (initialCategory === 'model-provider' ? 'deepseek-prod' : ''))
  const [folderPath, setFolderPath] = useState(existing?.folderPath ?? (initialCategory === 'model-provider' ? '/models' : '/'))
  const [targetUrl, setTargetUrl] = useState(() => {
    if (existing) return existing.targetUrl ?? ''
    if (initialCategory === 'model-provider') return providers.find(p => p.id === 'deepseek')?.url ?? ''
    return ''
  })
  const [description, setDescription] = useState(existing?.description ?? '')
  const [tagsText, setTagsText] = useState(existing?.tags.join(', ') ?? '')
  const [changeSummary, setChangeSummary] = useState('')
  const [dotenvOpen, setDotenvOpen] = useState(false)
  const [dotenvText, setDotenvText] = useState('')
  const [formError, setFormError] = useState('')
  const [entries, setEntries] = useState<DraftEntry[]>(() => {
    if (existing) {
      return existing.entries.map((e, i) => ({
        rowId: `saved-${i}-${e.key}`,
        key: e.key,
        value: e.isSecret ? '' : (e.value ?? ''),
        isSecret: e.isSecret,
        comment: e.comment ?? '',
        existingMasked: e.isSecret ? e.maskedValue : undefined,
      }))
    }
    const defaultUrl = initialCategory === 'model-provider' ? (providers.find(p => p.id === 'deepseek')?.url ?? '') : ''
    return defaultEntriesForCategory(initialCategory, defaultUrl)
  })

  function onPresetChange(nextPresetId: string) {
    setPresetId(nextPresetId)
    const found = providers.find(p => p.id === nextPresetId)
    if (!found || existing) return
    setName(`${found.label} 凭据`)
    setId(`${found.id}-${environment === 'production' ? 'prod' : environment}`.slice(0, 96))
    if (found.url) {
      setTargetUrl(found.url)
      setEntries(prev => prev.map(row => row.key === 'BASE_URL' ? { ...row, value: found.url } : row))
    }
  }

  function onCategoryChange(nextCat: VaultCategory) {
    setCategory(nextCat)
    if (existing) return
    if (nextCat === 'model-provider') {
      const ds = providers.find(p => p.id === 'deepseek')
      setPresetId('deepseek')
      setFolderPath('/models')
      setTargetUrl(ds?.url ?? '')
      setEntries(defaultEntriesForCategory('model-provider', ds?.url ?? ''))
    } else {
      setPresetId('')
      setFolderPath(nextCat === 'mcp-connector' ? '/mcp' : nextCat === 'login-credential' ? '/accounts' : '/env')
      setEntries(defaultEntriesForCategory(nextCat))
    }
  }

  function updateEntry(idx: number, change: Partial<DraftEntry>) {
    setEntries(prev => prev.map((row, i) => i === idx ? { ...row, ...change } : row))
  }

  function addEntry(defaultKey = '', isSecret = true) {
    if (entries.length >= 64) return
    const nextIdx = entries.length + 1
    const autoKey = defaultKey || (category === 'model-provider' ? `API_KEY_${nextIdx}` : `KEY_${nextIdx}`)
    setEntries(prev => [...prev, { rowId: `new-${Date.now()}-${nextIdx}`, key: autoKey, value: '', isSecret, comment: '' }])
  }

  function removeEntry(idx: number) {
    if (entries.length <= 1) return
    setEntries(prev => prev.filter((_, i) => i !== idx))
  }

  function applyDotEnv() {
    const parsed = parseDotEnvEntries(dotenvText)
    if (!parsed.length) {
      setFormError('未识别到有效的 KEY=VALUE 行（键名须以字母或下划线开头）。')
      return
    }
    setEntries(prev => {
      const kept = prev.filter(e => e.value.trim().length > 0 || Boolean(e.existingMasked))
      const byKey = new Map(kept.map(e => [e.key, e]))
      for (const item of parsed) {
        const old = byKey.get(item.key)
        byKey.set(item.key, {
          rowId: old?.rowId ?? `env-${Date.now()}-${item.key}`,
          key: item.key,
          value: item.value ?? '',
          isSecret: item.isSecret,
          comment: old?.comment || item.comment || '',
          existingMasked: old?.existingMasked,
        })
      }
      return Array.from(byKey.values()).filter(e => e.key.trim().length > 0)
    })
    setDotenvText('')
    setDotenvOpen(false)
    setFormError('')
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmedId = id.trim()
    const trimmedName = name.trim()
    if (!/^[a-z0-9][a-z0-9._-]{0,95}$/.test(trimmedId)) {
      setFormError('项目编号须以小写字母或数字开头，仅含小写字母、数字、点、下划线或连字符。')
      return
    }
    if (!trimmedName) {
      setFormError('请填写项目名称。')
      return
    }
    const seen = new Set<string>()
    const normalizedEntries: VaultEntryInput[] = []
    for (const row of entries) {
      const k = row.key.trim()
      if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(k)) {
        setFormError(`键名「${k || '空'}」无效，须以字母或下划线开头。`)
        return
      }
      if (seen.has(k)) {
        setFormError(`存在重复的键名「${k}」，请合并或重命名。`)
        return
      }
      seen.add(k)
      if (row.isSecret) {
        const hasNewVal = row.value.trim().length > 0
        if (!hasNewVal && !row.existingMasked) {
          setFormError(`加密密钥「${k}」不能为空。`)
          return
        }
        normalizedEntries.push({
          key: k,
          value: hasNewVal ? row.value.trim() : null,
          isSecret: true,
          comment: row.comment.trim() || null,
          keepExisting: !hasNewVal && Boolean(row.existingMasked),
        })
      } else {
        normalizedEntries.push({
          key: k,
          value: row.value.trim(),
          isSecret: false,
          comment: row.comment.trim() || null,
        })
      }
    }

    setFormError('')
    save({
      id: trimmedId,
      name: trimmedName,
      category,
      environment,
      folderPath: folderPath.trim() || '/',
      description: description.trim(),
      targetUrl: targetUrl.trim() || null,
      providerPreset: presetId || null,
      tags: tagsText.split(/[\s,，]+/).map(t => t.trim()).filter(Boolean),
      entries: normalizedEntries,
      changeSummary: changeSummary.trim() || undefined,
      revision: existing?.revision ?? 0,
    })
  }

  return (
    <form className="editor-form" onSubmit={submit}>
      <fieldset className="editor-scroll" disabled={busy}>
        <section className="form-section">
          <div className="field-grid">
            <Choice
              label="项目分类"
              current={category}
              choices={(Object.entries(vaultCategoryLabels) as [VaultCategory, string][]).map(([value, label]) => ({ value, label }))}
              change={v => onCategoryChange(v as VaultCategory)}
            />
            <Choice
              label="所属环境"
              current={environment}
              choices={(Object.entries(vaultEnvLabels) as [VaultEnvironment, string][]).map(([value, label]) => ({ value, label: `${label} (${value})` }))}
              change={v => setEnvironment(v as VaultEnvironment)}
            />
          </div>

          {category === 'model-provider' && (
            <Choice
              label="关联供应商预设"
              current={presetId || 'custom'}
              choices={providers.map(p => ({ value: p.id, label: `${p.label} · ${p.group}` }))}
              change={onPresetChange}
            />
          )}

          <div className="field-grid">
            <TextField
              label="项目名称"
              required
              maxLength={100}
              placeholder="例如 DeepSeek 生产密钥池、paypal.com"
              value={name}
              onChange={e => setName(e.target.value)}
            />
            <TextField
              label="项目编号"
              required
              readOnly={Boolean(existing)}
              maxLength={96}
              placeholder="例如 deepseek-prod"
              value={id}
              onChange={e => setId(e.target.value)}
              hint={`引用地址：vault://${environment}/${id || '编号'}`}
            />
          </div>

          <div className="field-grid">
            <TextField
              label="分组路径"
              maxLength={128}
              placeholder="/models"
              value={folderPath}
              onChange={e => setFolderPath(e.target.value)}
            />
            <TextField
              label="服务地址 / 域名"
              maxLength={1024}
              placeholder="例如 https://api.deepseek.com 或 paypal.com"
              value={targetUrl}
              onChange={e => setTargetUrl(e.target.value)}
            />
          </div>

          <div className="field-grid">
            <TextField
              label="标签"
              placeholder="多个标签用逗号分隔，例如 llm, core"
              value={tagsText}
              onChange={e => setTagsText(e.target.value)}
            />
            <TextField
              label="变更说明"
              maxLength={200}
              placeholder={existing ? '例如：轮换主账号 API Key' : '初始创建'}
              value={changeSummary}
              onChange={e => setChangeSummary(e.target.value)}
            />
          </div>

          <Field>
            <FieldLabel>备注说明</FieldLabel>
            <Textarea
              rows={2}
              maxLength={500}
              placeholder="记录密钥归属账号、用途或配额说明（选填）"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </Field>
        </section>

        <section className="form-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>配置与密钥键值对（{entries.length}）</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                icon={<FileCode2 size={14} />}
                onClick={() => setDotenvOpen(v => !v)}
              >
                {dotenvOpen ? '收起 .env 导入' : '粘贴 .env 批量导入'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                icon={<Plus size={14} />}
                onClick={() => addEntry()}
              >
                添加条目
              </Button>
            </div>
          </div>

          {dotenvOpen && (
            <div className="jx-vault-dotenv-box">
              <Textarea
                aria-label="粘贴 .env 内容"
                rows={4}
                placeholder={'支持多行 KEY=VALUE 格式，自动识别敏感键开启加密：\nBASE_URL=https://api.deepseek.com\nAPI_KEY=sk-xxxx\nAPI_KEY_2=sk-yyyy'}
                value={dotenvText}
                onChange={e => setDotenvText(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDotenvOpen(false)}>取消</Button>
                <Button type="button" size="sm" variant="primary" disabled={!dotenvText.trim()} onClick={applyDotEnv}>
                  解析并合并条目
                </Button>
              </div>
            </div>
          )}

          <div className="jx-vault-editor-entries">
            {entries.map((row, idx) => (
              <div key={row.rowId} className="jx-vault-editor-row">
                <FormInput
                  aria-label={`键名 ${idx + 1}`}
                  placeholder="键名（如 API_KEY）"
                  value={row.key}
                  onChange={e => updateEntry(idx, { key: e.target.value })}
                />
                {row.isSecret ? (
                  <PasswordInput
                    aria-label={`配置值 ${idx + 1}`}
                    autoComplete="off"
                    placeholder={row.existingMasked ? `已加密 ${row.existingMasked}（留空保持，输入即轮换）` : '输入加密密钥值'}
                    value={row.value}
                    onChange={e => updateEntry(idx, { value: e.target.value })}
                    showLabel="显示密钥"
                  />
                ) : (
                  <FormInput
                    aria-label={`配置值 ${idx + 1}`}
                    placeholder="输入明文配置值"
                    value={row.value}
                    onChange={e => updateEntry(idx, { value: e.target.value })}
                  />
                )}
                <label className="jx-vault-secret-check">
                  <input
                    type="checkbox"
                    checked={row.isSecret}
                    onChange={e => updateEntry(idx, { isSecret: e.target.checked, existingMasked: undefined })}
                  />
                  加密
                </label>
                <FormInput
                  aria-label={`条目备注 ${idx + 1}`}
                  placeholder="备注（如 主密钥）"
                  value={row.comment}
                  onChange={e => updateEntry(idx, { comment: e.target.value })}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={entries.length <= 1}
                  aria-label={`删除条目 ${idx + 1}`}
                  icon={<Trash2 size={14} />}
                  onClick={() => removeEntry(idx)}
                />
              </div>
            ))}
          </div>
        </section>

        {formError && <FieldError role="alert">{formError}</FieldError>}
      </fieldset>
      <Footer busy={busy} close={close} label={existing ? '保存并生成新版本' : '创建保险库项目'} />
    </form>
  )
}

export function createVaultRoute(api: VaultApi) {
  return function VaultRoute({ onAccessError }: JxPageProps) {
    return (
      <VaultWorkbench
        api={api}
        onAccessError={onAccessError}
        onUseInModelService={item => {
          const url = `/admin/?section=models&vault=${encodeURIComponent(item.id)}#add-provider`
          history.pushState(null, '', url)
          window.dispatchEvent(new PopStateEvent('popstate'))
        }}
      />
    )
  }
}
