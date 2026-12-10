import { useContext, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Activity, AppWindow, ChevronDown, ChevronRight, Code2, Cpu, FileJson, Globe, KeyRound, Lock, Pencil, Play, Plug, Plus, RefreshCw, Search, ShieldCheck, Terminal, Trash2, Webhook,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  ApiMcpSpec, ApiMcpTestCallResult, ApiMcpToolDefinition, MarketplaceOrigin, McpAuthMode,
  McpInstallKind, McpProbeResult, McpService, McpServiceInput, McpToolPolicy, OperationsApi,
} from '../api'
import {
  Badge, formatDate, ReadStatus, required, Segments, SpacePicker, Table,
  useAction, useRead, useSpace, Warning, WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const kindFilters = [
  { id: 'all', label: '全部类型' },
  { id: 'http', label: 'HTTP 直连' },
  { id: 'stdio', label: '代码包 (npx / uvx)' },
  { id: 'api_to_mcp', label: 'API 转 MCP' },
  { id: 'review', label: '待复核 Schema' },
] as const

const authLabels: Record<McpAuthMode, string> = {
  oauth_delegated: 'OAuth 2.1 个人授权',
  static_credential: '平台托管凭据',
  none: '内网 / 沙箱托管',
  auto_connect: '自动连接 (预留)',
}

const installKindLabels: Record<McpInstallKind, string> = {
  http: 'HTTP 直连',
  npx: 'npx 代码包',
  uvx: 'uvx 代码包',
  api_to_mcp: 'API 转 MCP',
}

const originLabels: Record<MarketplaceOrigin, string> = {
  official: '官方',
  enterprise: '企业',
  community: '社区',
}

const MCP_JSON_TEMPLATES: Record<'npx' | 'uvx' | 'http', string> = {
  npx: JSON.stringify({
    mcpServers: {
      'enterprise-logistics-map': {
        command: 'npx',
        args: ['-y', '@enterprise/logistics-mcp-server'],
        env: {
          LOGISTICS_API_KEY: '在此填入您的密钥（提交后自动剥离加密托管）',
        },
      },
    },
  }, null, 2),
  uvx: JSON.stringify({
    mcpServers: {
      'quality-spc-stats': {
        command: 'uvx',
        args: ['mcp-server-spc-stats'],
        env: {
          SPC_READONLY_TOKEN: '在此填入您的只读访问密钥',
        },
      },
    },
  }, null, 2),
  http: JSON.stringify({
    mcpServers: {
      'mes-workorder-sse': {
        url: 'https://mcp.enterprise.internal/mcp?key=在此填入密钥',
        type: 'streamableHttp',
      },
    },
  }, null, 2),
}

function splitList(raw: string): string[] {
  return raw.split(/[\n,;，；\s]+/).map(s => s.trim()).filter(Boolean)
}

function isWriteHttpMethod(method: string): boolean {
  return method.toUpperCase() !== 'GET'
}

function describeRuntime(item: McpService): { label: string; tone: 'green' | 'blue' | 'amber' | 'red' | 'neutral' } {
  const kind = item.installKind ?? 'http'
  if (kind === 'api_to_mcp') return { label: '内存协议引擎 · 0 容器开销', tone: 'blue' }
  if (kind === 'npx' || kind === 'uvx') {
    if (item.runtimeStatus === 'running') {
      return {
        label: item.deploymentMode === 'warm'
          ? `极速热备运行中${item.runnerPid ? ` (PID ${item.runnerPid})` : ''}`
          : `按需运行中${item.runnerPid ? ` (PID ${item.runnerPid})` : ''}`,
        tone: 'green',
      }
    }
    if (item.runtimeStatus === 'error') return { label: '沙箱进程异常', tone: 'red' }
    if (item.runtimeStatus === 'runner_unconfigured') return { label: '按需就绪（待连接沙箱池）', tone: 'amber' }
    return {
      label: item.deploymentMode === 'warm' ? '热备预热待命' : '按需休眠 · 空闲 15m 自动释放',
      tone: 'neutral',
    }
  }
  return { label: '直连就绪', tone: 'green' }
}

function deriveKeyFromJson(rawJson: string): string {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>
    const servers = (parsed.mcpServers && typeof parsed.mcpServers === 'object'
      ? parsed.mcpServers
      : parsed) as Record<string, unknown>
    const firstKey = Object.keys(servers)[0] ?? ''
    return firstKey.trim()
  } catch {
    return ''
  }
}

export function McpServices({ api, onAccessError, navigate }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const tenant = space.tenant || undefined
  const workbench = useContext(WorkbenchContext)
  const directory = useRead('mcp-services:' + (tenant ?? 'platform'), signal => api.mcpServices?.(tenant, signal), onAccessError)

  const [userMainTab, setUserMainTab] = useState<'enabled' | 'custom' | null>(null)
  const [filter, setFilter] = useState<typeof kindFilters[number]['id']>('all')
  const [search, setSearch] = useState('')
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [existingEditor, setExistingEditor] = useState<McpService | 'new' | null>(null)
  const [apiEditor, setApiEditor] = useState<McpService | 'new' | null>(null)
  const [deleting, setDeleting] = useState<McpService | null>(null)
  const [policyTarget, setPolicyTarget] = useState<{ service: McpService; probe?: McpProbeResult } | null>(null)
  const quickAction = useAction(onAccessError)

  const allItems = directory.data?.items ?? []
  const enabledItems = allItems.filter(i => i.tenantEnabled)
  const customItems = allItems.filter(i => i.sourceKind === 'managed')

  const mainTab: 'enabled' | 'custom' = userMainTab ?? (tenant && enabledItems.length > 0 ? 'enabled' : 'custom')

  const q = search.trim().toLocaleLowerCase()
  const baseList = mainTab === 'enabled' ? enabledItems : allItems
  const items = baseList.filter(item => {
    const kind = item.installKind ?? 'http'
    if (filter === 'review' && !item.reviewNeeded) return false
    if (filter === 'http' && kind !== 'http') return false
    if (filter === 'stdio' && kind !== 'npx' && kind !== 'uvx') return false
    if (filter === 'api_to_mcp' && kind !== 'api_to_mcp') return false
    if (!q) return true
    return [item.id, item.displayName, item.resourceUrl, item.summary].some(t => t.toLocaleLowerCase().includes(q))
  })

  const lockedCount = allItems.filter(i => i.approvedSchemaDigest && !i.reviewNeeded).length
  const totalTools = allItems.reduce((sum, i) => sum + i.tools.length, 0)
  const stdioCount = allItems.filter(i => i.installKind === 'npx' || i.installKind === 'uvx').length
  const apiBridgeCount = allItems.filter(i => i.installKind === 'api_to_mcp').length

  function handleProbe(item: McpService) {
    void quickAction.run(async () => {
      const probe = await required(api.probeMcpService)(item.id)
      directory.refresh()
      setPolicyTarget({ service: item, probe })
    })
  }

  function handleToggleTenant(item: McpService) {
    if (!tenant) return
    void quickAction.run(async () => {
      await required(api.setMcpTenantEnabled)(item.id, tenant, {
        enabled: !item.tenantEnabled,
        expectedRevision: item.tenantRevision,
      })
      directory.refresh()
    })
  }

  function handleEdit(item: McpService) {
    if (item.installKind === 'api_to_mcp') {
      setApiEditor(item)
    } else {
      setExistingEditor(item)
    }
  }

  return <Workspace title="MCP 服务">
    <Warning extra={workbench?.session.tenantId && navigate
      ? <button type="button" className="jx-alert-link" onClick={() => navigate('connectors')}>成员授权与 180 天用量 →</button>
      : undefined}>
      统一通过服务器 <code>/api/connections/&#123;id&#125;/mcp</code> 网关代发全部 MCP 请求：代码包（<code>npx</code> / <code>uvx</code>）在服务器受控隔离沙箱池运行，<code>API转MCP</code> 在内存中直接完成协议转换，客户端零环境安装、零明文密钥接触。
    </Warning>

    <div className="jx-work-toolbar jx-work-title">
      <Segments
        underline
        label="MCP 服务视角"
        options={[
          { id: 'enabled', label: `已开通 MCP (${enabledItems.length})` },
          { id: 'custom', label: `自定义 MCP (${customItems.length})` },
        ] as const}
        value={mainTab}
        change={tab => setUserMainTab(tab)}
      />
      <div className="jx-tools">
        {space.items.length > 0 && <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />}
        <div className="jx-mcp-create-wrap">
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            aria-haspopup="menu"
            aria-expanded={createMenuOpen}
            onClick={() => setCreateMenuOpen(prev => !prev)}
          >
            创建MCP服务 <ChevronDown size={14} />
          </Button>
          {createMenuOpen && <div className="jx-mcp-create-menu" role="menu" aria-label="创建 MCP 服务方式">
            <button
              type="button"
              role="menuitem"
              className="jx-mcp-create-item"
              onClick={() => { setCreateMenuOpen(false); setExistingEditor('new') }}
            >
              <span className="jx-mcp-create-icon" aria-hidden><Code2 size={16} /></span>
              <span className="jx-mcp-create-copy">
                <strong>接入已有MCP服务</strong>
                <small>已有 MCP 代码包（npx / uvx）或服务器地址</small>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="jx-mcp-create-item"
              onClick={() => { setCreateMenuOpen(false); setApiEditor('new') }}
            >
              <span className="jx-mcp-create-icon" aria-hidden><Webhook size={16} /></span>
              <span className="jx-mcp-create-copy">
                <strong>API转MCP <Badge tone="blue">New</Badge></strong>
                <small>把企业存量 HTTP API 零代码包装成 MCP</small>
              </span>
            </button>
          </div>}
        </div>
      </div>
    </div>

    {mainTab === 'enabled' && <div className="jx-mcp-info-banner" role="note">
      <span>以下是在当前空间与企业市场中开通使用的 MCP 服务；平台内置基础能力无需单独开通，不在此列表展示。</span>
      {customItems.length > enabledItems.length && (
        <Button size="sm" variant="ghost" onClick={() => setUserMainTab('custom')}>
          管理全部自定义 MCP ({customItems.length}) →
        </Button>
      )}
    </div>}

    <div className="jx-audit-kpis">
      <article><Plug /><span>MCP 服务总数</span><strong>{allItems.length}</strong><small>自定义 {customItems.length} · 预置 {allItems.length - customItems.length}</small></article>
      <article><Cpu /><span>服务器托管引擎</span><strong>{stdioCount + apiBridgeCount}</strong><small>代码包沙箱 {stdioCount} · API 转 MCP {apiBridgeCount}</small></article>
      <article><Lock /><span>已锁定工具快照</span><strong>{lockedCount}</strong><small>累计核准 {totalTools} 个工具</small></article>
      <article><Activity /><span>当前空间已开通</span><strong>{tenant ? enabledItems.length : '—'}</strong><small>{tenant ? 'Web 与桌面端即开即用' : '选择空间管理开通态'}</small></article>
    </div>

    <div className="jx-card-container-header">
      <div className="jx-tools">
        <Segments label="接入类型筛选" options={kindFilters} value={filter} change={setFilter} />
      </div>
      <label className="jx-pill-search">
        <Search size={15} aria-hidden />
        <input aria-label="搜索 MCP 服务" placeholder="搜索标识、名称或地址" value={search} onChange={e => setSearch(e.target.value)} />
      </label>
    </div>

    {quickAction.error && <div className="jx-work-status" role="alert">{quickAction.error}</div>}
    <ReadStatus state={directory} />

    <Table
      label="MCP 服务目录"
      empty={mainTab === 'enabled' ? '当前空间尚未开通任何 MCP 服务，可切换至「自定义 MCP」或点击右上角「创建MCP服务」' : '暂无匹配的 MCP 服务'}
      columns={['服务名称与标识', '接入方式与服务器运行态', '目标配置与凭据托管', '工具快照与界面策略', '空间状态', '操作']}
      rows={items.map(item => {
        const kind = item.installKind ?? 'http'
        const runtime = describeRuntime(item)
        return {
          id: item.id,
          cells: [
            <div key="name">
              <strong>{item.displayName}</strong>
              <small><code>{item.id}</code> · {originLabels[item.origin] ?? item.origin} · {item.sourceKind === 'managed' ? '自定义' : '静态种子'}</small>
            </div>,
            <div key="kind">
              <div className="jx-mcp-meta-chips">
                <Badge tone={kind === 'api_to_mcp' ? 'blue' : kind === 'npx' || kind === 'uvx' ? 'amber' : 'neutral'}>
                  {installKindLabels[kind] ?? kind}
                </Badge>
                <Badge tone={runtime.tone}>{runtime.label}</Badge>
              </div>
              <small>{item.summary || '标准 MCP 协议接入'}</small>
            </div>,
            <div key="url">
              <code title={item.resourceUrl}>{kind === 'npx' || kind === 'uvx' ? `${kind} 受控沙箱托管` : item.resourceUrl}</code>
              <small>
                {item.hasSecret ? '凭据已剥离加密托管 (******)' : authLabels[item.authMode] ?? item.authMode}
                {item.allowedInternalIps.length > 0 ? ` · 白名单 ${item.allowedInternalIps.join(', ')}` : ''}
              </small>
            </div>,
            <div key="schema">
              <div className="jx-mcp-meta-chips">
                {item.reviewNeeded
                  ? <Badge tone="amber">待核准 Schema</Badge>
                  : item.approvedSchemaDigest
                    ? <Badge tone="green">已锁定 ({item.tools.length} 工具)</Badge>
                    : <Badge tone="neutral">未探测</Badge>}
                {item.hasUi && <Badge tone="blue"><AppWindow size={11} /> ui:// 界面</Badge>}
              </div>
              <small>{item.approvedSchemaDigest ? item.approvedSchemaDigest.slice(0, 22) + '…' : '探测并核准后锁定工具目录'}</small>
            </div>,
            <div key="tenant">
              {tenant
                ? <Badge tone={item.tenantEnabled ? 'green' : 'neutral'}>{item.tenantEnabled ? '空间已启用' : '空间未启用'}</Badge>
                : <Badge tone="neutral">平台视图</Badge>}
              {tenant && item.authMode === 'oauth_delegated' && <small>已授权成员 {item.connectedMembers} 人</small>}
            </div>,
            <div className="jx-tools" key="actions">
              <Button size="sm" variant="outline" disabled={quickAction.busy} icon={<RefreshCw size={13} />}
                aria-label={'探测 ' + item.displayName} onClick={() => handleProbe(item)}>探测</Button>
              <Button size="sm" variant="outline" icon={<ShieldCheck size={13} />}
                aria-label={'策略 ' + item.displayName} onClick={() => setPolicyTarget({ service: item })}>工具与策略</Button>
              {tenant && <Button size="sm" variant="ghost" disabled={quickAction.busy}
                aria-label={(item.tenantEnabled ? '停用 ' : '启用 ') + item.displayName}
                onClick={() => handleToggleTenant(item)}>{item.tenantEnabled ? '停用' : '启用'}</Button>}
              {item.sourceKind === 'managed' && <>
                <Button size="sm" variant="ghost" aria-label={'编辑 ' + item.displayName} icon={<Pencil size={14} />} onClick={() => handleEdit(item)} />
                <Button size="sm" variant="ghost" aria-label={'移除 ' + item.displayName} icon={<Trash2 size={14} />} onClick={() => setDeleting(item)} />
              </>}
            </div>,
          ],
        }
      })}
    />

    {existingEditor && <ExistingMcpModal
      value={existingEditor === 'new' ? null : existingEditor}
      hasTenant={!!tenant}
      close={() => setExistingEditor(null)}
      onError={onAccessError}
      save={async (input, id) => {
        await required(api.saveMcpService)(input, id)
        directory.refresh()
      }}
    />}

    {apiEditor && <ApiToMcpModal
      value={apiEditor === 'new' ? null : apiEditor}
      hasTenant={!!tenant}
      api={api}
      close={() => setApiEditor(null)}
      onError={onAccessError}
      save={async (input, id) => {
        await required(api.saveMcpService)(input, id)
        directory.refresh()
      }}
    />}

    {policyTarget && <McpPolicyModal
      service={policyTarget.service}
      probe={policyTarget.probe}
      close={() => setPolicyTarget(null)}
      onError={onAccessError}
      save={async (id, input) => {
        await required(api.saveMcpPolicy)(id, input)
        directory.refresh()
      }}
    />}

    {deleting && <WorkbenchForm title="移除 MCP 服务" close={() => setDeleting(null)} onError={onAccessError} submitLabel="确认移除"
      submit={async () => { await required(api.deleteMcpService)(deleting.id); directory.refresh() }}>
      <p>确认从目录移除 MCP 服务「{deleting.displayName} (<code>{deleting.id}</code>)」？托管密钥、沙箱进程与工具快照将一并清理。</p>
    </WorkbenchForm>}
  </Workspace>
}

function ExistingMcpModal({ value, hasTenant, close, onError, save }: {
  value: McpService | null
  hasTenant: boolean
  close(): void
  onError(error: unknown): void
  save(input: McpServiceInput, id?: string): Promise<void>
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const { busy, error, run } = useAction(onError)

  const initialKind: 'npx' | 'uvx' | 'http' =
    value?.installKind === 'npx' || value?.installKind === 'uvx' || value?.installKind === 'http'
      ? value.installKind
      : (value ? 'http' : 'npx')

  const [displayName, setDisplayName] = useState(value?.displayName ?? '')
  const [summary, setSummary] = useState(value?.summary ?? '')
  const [installKind, setInstallKind] = useState<'npx' | 'uvx' | 'http'>(initialKind)
  const [warmMode, setWarmMode] = useState(value?.deploymentMode === 'warm')
  const [jsonEdited, setJsonEdited] = useState(Boolean(value))
  const [mcpJson, setMcpJson] = useState(() => {
    if (value?.maskedMcpServersJson) return value.maskedMcpServersJson
    if (value) {
      return JSON.stringify({
        mcpServers: {
          [value.id]: {
            url: value.resourceUrl,
            type: 'streamableHttp',
          },
        },
      }, null, 2)
    }
    return MCP_JSON_TEMPLATES[initialKind]
  })
  const [localJsonError, setLocalJsonError] = useState<string | null>(null)

  const [explicitId, setExplicitId] = useState(value?.id ?? '')
  const [origin, setOrigin] = useState<MarketplaceOrigin>(value?.origin ?? 'enterprise')
  const [authMode, setAuthMode] = useState<McpAuthMode>(value?.authMode ?? 'none')
  const [allowedIps, setAllowedIps] = useState(value?.allowedInternalIps.join(', ') ?? '')
  const [oauthIssuer, setOauthIssuer] = useState(value?.oauth?.issuer ?? '')
  const [oauthClientId, setOauthClientId] = useState(value?.oauth?.clientId ?? '')
  const [oauthMethod, setOauthMethod] = useState(value?.oauth?.tokenEndpointAuthMethod ?? 'client_secret_basic')
  const [oauthScopes, setOauthScopes] = useState(value?.oauth?.scopes.join(' ') ?? '')
  const [oauthSecret, setOauthSecret] = useState('')
  const [syncMarket, setSyncMarket] = useState(true)
  const [autoEnable, setAutoEnable] = useState(hasTenant && !value)
  const [advancedOpen, setAdvancedOpen] = useState(() =>
    Boolean(value && (value.allowedInternalIps.length > 0 || value.authMode === 'oauth_delegated')),
  )

  const editorLineCount = Math.max(10, mcpJson.split('\n').length)

  function switchKind(next: 'npx' | 'uvx' | 'http') {
    setInstallKind(next)
    setLocalJsonError(null)
    if (!jsonEdited) {
      setMcpJson(MCP_JSON_TEMPLATES[next])
    }
  }

  function formatJson() {
    try {
      const parsed = JSON.parse(mcpJson) as unknown
      setMcpJson(JSON.stringify(parsed, null, 2))
      setLocalJsonError(null)
    } catch {
      setLocalJsonError('当前 JSON 存在语法错误，请检查括号、逗号与双引号后再格式化。')
    }
  }

  return <Modal open={active} title={value ? '编辑 MCP 服务' : '接入已有MCP服务'} closeLabel="关闭"
    onClose={() => { if (!busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form jx-mcp-modal-form">
      <div className="jx-mcp-modal-scroll">
        <label className="jx-field-block">
          <span className="jx-field-head">
            <span className="jx-field-title">服务名称<span className="jx-field-req" aria-hidden>*</span></span>
            <span className="jx-field-count">{displayName.length} / 50</span>
          </span>
          <input
            aria-label="服务名称"
            maxLength={50}
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            placeholder="MCP服务名称（例如：厂区物流地图、MES 工单服务）"
            required
          />
        </label>

        <label className="jx-field-block">
          <span className="jx-field-head">
            <span className="jx-field-title">描述</span>
            <span className="jx-field-count">{summary.length} / 500</span>
          </span>
          <textarea
            aria-label="描述"
            rows={2}
            maxLength={500}
            value={summary}
            onChange={e => setSummary(e.target.value)}
            placeholder="选填：描述该 MCP 服务的用途与适用业务场景"
          />
        </label>

        <div className="jx-field-block">
          <div className="jx-field-head">
            <span className="jx-field-title">安装方式<span className="jx-field-req" aria-hidden>*</span></span>
          </div>
          <div className="jx-install-cards" role="radiogroup" aria-label="安装方式">
            {([
              { id: 'npx', label: 'MCP代码包 (npx)', color: '#CB3837', icon: <span>n</span> },
              { id: 'uvx', label: 'MCP代码包 (uvx)', color: '#2563EB', icon: <Terminal size={15} strokeWidth={2.3} aria-hidden /> },
              { id: 'http', label: 'MCP服务地址 (http)', color: '#111827', icon: <Globe size={15} strokeWidth={2.2} aria-hidden /> },
            ] as const).map(opt => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={installKind === opt.id}
                className="jx-install-card"
                onClick={() => switchKind(opt.id)}
              >
                <span className="jx-install-card-main">
                  <span className="jx-install-badge" style={{ background: opt.color }}>{opt.icon}</span>
                  <span>{opt.label}</span>
                </span>
                <span className="jx-install-dot" aria-hidden />
              </button>
            ))}
          </div>
        </div>

        {(installKind === 'npx' || installKind === 'uvx') && (
          <div className="jx-deploy-box" role="group" aria-label="服务器运行模式">
            <div>
              <div className="jx-field-head">
                <strong className="jx-field-title">服务器沙箱运行模式<span className="jx-field-req" aria-hidden>*</span></strong>
                <Badge tone="blue">服务器隔离沙箱托管</Badge>
              </div>
              <div className="jx-field-hint" style={{ marginTop: 4 }}>
                基础模式（默认按需唤醒）：首次调用在服务器受控沙箱拉起进程，连接空闲 15 分钟后自动释放内存。
              </div>
            </div>
            <label className="jx-deploy-mode-row">
              <span>
                <strong style={{ fontSize: 13 }}>极速模式（常驻热备）</strong>
                <span className="jx-field-hint" style={{ display: 'block', marginTop: 2 }}>
                  在服务器沙箱池保持预热常驻实例（冷启动 ≤ 5 毫秒），适用于高频生产协同场景
                </span>
              </span>
              <input
                type="checkbox"
                aria-label="极速模式"
                checked={warmMode}
                onChange={e => setWarmMode(e.target.checked)}
              />
            </label>
          </div>
        )}

        <div className="jx-field-block">
          <div className="jx-field-head">
            <span className="jx-field-title">
              MCP服务配置<span className="jx-field-req" aria-hidden>*</span>
              <span className="jx-field-sub">使用标准 mcpServers JSON 表示，env / headers / URL 中的密钥自动剥离加密</span>
            </span>
          </div>
          <div className="jx-dark-editor">
            <div className="jx-dark-editor-bar">
              <span>{installKind === 'http' ? '支持 streamableHttp 或 sse 地址' : `受控 ${installKind} 代码包白名单沙箱`}</span>
              <div className="jx-dark-editor-actions">
                <button type="button" className="jx-dark-editor-btn" onClick={formatJson}>格式化 JSON</button>
                <button type="button" className="jx-dark-editor-btn" onClick={() => {
                  setJsonEdited(false)
                  setLocalJsonError(null)
                  setMcpJson(MCP_JSON_TEMPLATES[installKind])
                }}>重置示例模板</button>
              </div>
            </div>
            <div className="jx-dark-editor-body">
              <div className="jx-dark-editor-gutter" aria-hidden>
                {Array.from({ length: editorLineCount }, (_, idx) => <div key={idx}>{idx + 1}</div>)}
              </div>
              <textarea
                aria-label="MCP服务配置"
                className="jx-dark-editor-input"
                spellCheck={false}
                value={mcpJson}
                onChange={e => {
                  setJsonEdited(true)
                  setLocalJsonError(null)
                  setMcpJson(e.target.value)
                }}
              />
            </div>
          </div>
        </div>

        <div className="jx-adv-panel">
          <button
            type="button"
            className="jx-adv-toggle"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen(v => !v)}
          >
            <span className="jx-adv-toggle-main">
              <ChevronRight size={15} className="jx-adv-chevron" aria-hidden />
              <span>高级安全与授权选项</span>
              <Badge tone="neutral">选填</Badge>
            </span>
            <span className="jx-adv-toggle-meta">
              {installKind === 'http'
                ? '默认：托管凭据免登录 · 公网 HTTPS 直连'
                : '默认：自动生成标识 · 空间即开即用'}
            </span>
          </button>

          {advancedOpen && (
            <div className="jx-adv-body">
              <div className="jx-field-grid-2">
                <label className="jx-field-block">
                  <span className="jx-field-title">连接器标识</span>
                  <input
                    aria-label="连接器标识"
                    value={explicitId}
                    readOnly={!!value}
                    onChange={e => setExplicitId(e.target.value)}
                    placeholder="留空则从 JSON 服务键名自动生成"
                  />
                  <span className="jx-field-hint">用于网关路由与审计检索，一般保持留空自动生成即可。</span>
                </label>

                <label className="jx-field-block">
                  <span className="jx-field-title">来源分类</span>
                  <select aria-label="来源分类" value={origin} onChange={e => setOrigin(e.target.value as MarketplaceOrigin)}>
                    <option value="enterprise">企业私有连接器</option>
                    <option value="official">官方维护连接器</option>
                    <option value="community">受控社区连接器</option>
                  </select>
                  <span className="jx-field-hint">决定该服务在企业插件市场卡片上展示的来源角标。</span>
                </label>
              </div>

              {installKind === 'http' && (
                <>
                  <label className="jx-field-block">
                    <span className="jx-field-title">内网单 IP 白名单</span>
                    <input
                      aria-label="内网单 IP 白名单"
                      value={allowedIps}
                      onChange={e => setAllowedIps(e.target.value)}
                      placeholder="公网 HTTPS 服务无需填写；访问企业私网时填精确单 IP（逗号分隔，如 10.20.30.40）"
                    />
                    <span className="jx-field-hint">安全防线：网关默认拦截指向内网网段的请求；仅在此处显式登记的企业内网单 IP 允许连通。</span>
                  </label>

                  <label className="jx-field-block">
                    <span className="jx-field-title">成员访问鉴权模式</span>
                    <select aria-label="成员访问鉴权模式" value={authMode} onChange={e => setAuthMode(e.target.value as McpAuthMode)}>
                      <option value="none">使用 JSON 配置中的统一托管凭据（成员免个人登录）</option>
                      <option value="oauth_delegated">OAuth 2.1 成员个人账号授权（按每人身份隔离权限）</option>
                    </select>
                    <span className="jx-field-hint">若全员共用同一套服务密钥，保持默认即可；若下游系统需识别每位员工各自的账号权限，可切换为 OAuth 2.1。</span>
                  </label>
                </>
              )}

              {installKind === 'http' && authMode === 'oauth_delegated' && (
                <div className="jx-field-grid-2">
                  <label className="jx-field-block">
                    <span className="jx-field-title">授权服务器 Issuer (HTTPS)</span>
                    <input aria-label="授权服务器 Issuer" value={oauthIssuer} onChange={e => setOauthIssuer(e.target.value)} placeholder="https://sso.enterprise.internal" />
                  </label>
                  <label className="jx-field-block">
                    <span className="jx-field-title">OAuth Client ID</span>
                    <input aria-label="OAuth Client ID" value={oauthClientId} onChange={e => setOauthClientId(e.target.value)} placeholder="jx-mcp-client" />
                  </label>
                  <label className="jx-field-block">
                    <span className="jx-field-title">换码认证方式</span>
                    <select aria-label="换码认证方式" value={oauthMethod} onChange={e => setOauthMethod(e.target.value)}>
                      <option value="client_secret_basic">client_secret_basic</option>
                      <option value="client_secret_post">client_secret_post</option>
                      <option value="none">none（公开客户端）</option>
                    </select>
                  </label>
                  <label className="jx-field-block">
                    <span className="jx-field-title">授权 Scopes</span>
                    <input aria-label="授权 Scopes" value={oauthScopes} onChange={e => setOauthScopes(e.target.value)} placeholder="mcp:tools" />
                  </label>
                  <label className="jx-field-block" style={{ gridColumn: '1 / -1' }}>
                    <span className="jx-field-title">OAuth Client Secret</span>
                    <input aria-label="OAuth Client Secret" type="password" value={oauthSecret} onChange={e => setOauthSecret(e.target.value)} placeholder="机密客户端密钥（只写不回显）" />
                  </label>
                </div>
              )}

              <div className="jx-field-block" style={{ paddingTop: 4 }}>
                <label className="jx-tools">
                  <input type="checkbox" checked={syncMarket} onChange={e => setSyncMarket(e.target.checked)} />
                  <span>同步生成或更新企业插件市场「连接器」条目</span>
                </label>
                {hasTenant && !value && (
                  <label className="jx-tools">
                    <input type="checkbox" checked={autoEnable} onChange={e => setAutoEnable(e.target.checked)} />
                    <span>部署后立即在当前企业空间开通启用</span>
                  </label>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {(localJsonError || error) && <p role="alert">{localJsonError ?? error}</p>}

      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={busy} onClick={() => {
          try {
            JSON.parse(mcpJson)
          } catch {
            setLocalJsonError('MCP服务配置 JSON 格式有误，请检查括号与引号是否完整。')
            return
          }
          const finalName = displayName.trim() || deriveKeyFromJson(mcpJson)
          if (!finalName) {
            setLocalJsonError('请填写服务名称或在 JSON 中指定服务键名。')
            return
          }
          void run(async () => {
            await save({
              id: value ? value.id : (explicitId.trim() || undefined),
              displayName: finalName,
              summary: summary.trim(),
              origin,
              installKind,
              deploymentMode: installKind === 'http' ? 'direct' : (warmMode ? 'warm' : 'on_demand'),
              mcpServersJson: mcpJson,
              authMode: installKind === 'http' && authMode === 'oauth_delegated' ? 'oauth_delegated' : 'none',
              oauthIssuer: authMode === 'oauth_delegated' ? oauthIssuer.trim() : null,
              oauthClientId: authMode === 'oauth_delegated' ? oauthClientId.trim() : null,
              oauthTokenEndpointAuthMethod: authMode === 'oauth_delegated' ? oauthMethod : null,
              oauthScopes: authMode === 'oauth_delegated' ? splitList(oauthScopes) : [],
              secret: authMode === 'oauth_delegated' && oauthSecret ? oauthSecret : null,
              allowedInternalIps: installKind === 'http' ? splitList(allowedIps) : [],
              syncToMarketplace: syncMarket,
              autoEnableForTenant: autoEnable,
              expectedRevision: value?.revision ?? 0,
            }, value?.id)
            close()
          })
        }}>{busy ? '正在提交部署…' : value ? '保存变更' : '提交部署'}</Button>
      </div>
    </div>
  </Modal>
}

const DEFAULT_API_TOOL: ApiMcpToolDefinition = {
  enabled: true,
  name: 'query_work_order',
  description: '按工单编号查询实时生产进度',
  method: 'GET',
  path: '/orders/{orderNo}',
  confirmRequired: false,
  responseJsonPath: null,
  maxResponseBytes: 32768,
  parameters: [
    { name: 'orderNo', in: 'path', type: 'string', required: true, description: '工单编号' },
  ],
}

function ApiToMcpModal({ value, hasTenant, api, close, onError, save }: {
  value: McpService | null
  hasTenant: boolean
  api: Partial<OperationsApi>
  close(): void
  onError(error: unknown): void
  save(input: McpServiceInput, id?: string): Promise<void>
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const { busy, error, run } = useAction(onError)

  const existingSpec = value?.apiSpec
  const [displayName, setDisplayName] = useState(value?.displayName ?? '')
  const [summary, setSummary] = useState(value?.summary ?? '')
  const [baseUrl, setBaseUrl] = useState(existingSpec?.baseUrl ?? value?.resourceUrl ?? '')
  const [authType, setAuthType] = useState<ApiMcpSpec['authType']>(existingSpec?.authType ?? 'none')
  const [authHeaderName, setAuthHeaderName] = useState(existingSpec?.authHeaderName ?? 'X-Api-Key')
  const [authQueryName, setAuthQueryName] = useState(existingSpec?.authQueryName ?? 'api_key')
  const [secret, setSecret] = useState('')
  const [allowedIps, setAllowedIps] = useState(value?.allowedInternalIps.join(', ') ?? '')
  const [tools, setTools] = useState<ApiMcpToolDefinition[]>(() =>
    existingSpec?.tools?.length ? existingSpec.tools : [DEFAULT_API_TOOL],
  )
  const [autoEnable, setAutoEnable] = useState(hasTenant && !value)

  const [importTextOpen, setImportTextOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [testingToolName, setTestingToolName] = useState<string | null>(null)
  const [testArgsJson, setTestArgsJson] = useState('{}')
  const [testResult, setTestResult] = useState<ApiMcpTestCallResult | null>(null)

  async function applyImportContent(rawContent: string) {
    if (!rawContent.trim()) return
    await run(async () => {
      const parsed = await required(api.parseApiMcpDefinition)({ content: rawContent })
      if (parsed.suggestedName && !displayName.trim()) setDisplayName(parsed.suggestedName.slice(0, 50))
      if (parsed.suggestedBaseUrl) setBaseUrl(parsed.suggestedBaseUrl)
      if (parsed.suggestedAuthType && parsed.suggestedAuthType !== 'none') {
        setAuthType(parsed.suggestedAuthType)
        if (parsed.suggestedAuthHeaderName) setAuthHeaderName(parsed.suggestedAuthHeaderName)
        if (parsed.suggestedAuthQueryName) setAuthQueryName(parsed.suggestedAuthQueryName)
      }
      if (parsed.tools.length > 0) setTools(parsed.tools)
      setImportTextOpen(false)
      setImportText('')
    })
  }

  function updateTool(index: number, patch: Partial<ApiMcpToolDefinition>) {
    setTools(prev => prev.map((t, i) => i === index ? { ...t, ...patch } : t))
  }

  function buildCurrentSpec(): ApiMcpSpec {
    return {
      baseUrl: baseUrl.trim(),
      authType,
      authHeaderName: authType === 'api_key_header' ? authHeaderName.trim() : null,
      authQueryName: authType === 'api_key_query' ? authQueryName.trim() : null,
      tools,
    }
  }

  return <Modal open={active} title={value ? '编辑 API 转 MCP 服务' : 'API转MCP（把 HTTP API 包装成 MCP）'} closeLabel="关闭"
    onClose={() => { if (!busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form jx-mcp-modal-form">
      <div className="jx-mcp-modal-scroll">
      <div className="jx-deploy-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 13 }}>快速导入接口定义</strong>
            <small style={{ display: 'block', color: 'var(--jx-muted)' }}>支持上传 OpenAPI 3.0 / Swagger 2.0 JSON，或直接粘贴 curl 命令一键解析</small>
          </div>
          <div className="jx-tools">
            <label className="jx-alert-link" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <FileJson size={14} /> 上传 OpenAPI 文件
              <input
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={async e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const text = await file.text()
                  await applyImportContent(text)
                }}
              />
            </label>
            <Button size="sm" variant="outline" type="button" onClick={() => setImportTextOpen(v => !v)}>
              粘贴 OpenAPI / curl
            </Button>
            <Button size="sm" variant="outline" type="button" icon={<Plus size={13} />} onClick={() => {
              setTools(prev => [
                ...prev,
                {
                  enabled: true,
                  name: `api_tool_${prev.length + 1}`,
                  description: '新建 HTTP 接口工具',
                  method: 'GET',
                  path: '/items',
                  confirmRequired: false,
                  parameters: [],
                },
              ])
            }}>手动添加接口</Button>
          </div>
        </div>

        {importTextOpen && (
          <div className="jx-work-form" style={{ marginTop: 6 }}>
            <textarea
              aria-label="粘贴 OpenAPI 或 curl 内容"
              rows={4}
              value={importText}
              onChange={e => setImportText(e.target.value)}
              placeholder="在此粘贴 openapi.json / swagger.json 全文，或粘贴一条 curl -X POST https://... 命令"
            />
            <div className="jx-tools">
              <Button size="sm" variant="primary" type="button" disabled={busy || !importText.trim()} onClick={() => void applyImportContent(importText)}>
                立即解析生成工具列表
              </Button>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label>
          MCP 服务名称 *
          <input aria-label="MCP 服务名称" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="例如：WMS 仓储库位查询服务" required />
        </label>
        <label>
          基础地址 (Base URL) *
          <input aria-label="基础地址" value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://wms-api.enterprise.internal/v1" required />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label>
          下游 API 统一鉴权
          <select aria-label="下游 API 统一鉴权" value={authType} onChange={e => setAuthType(e.target.value as ApiMcpSpec['authType'])}>
            <option value="none">内网免鉴权</option>
            <option value="bearer">Bearer Token (Authorization)</option>
            <option value="api_key_header">API Key 请求头</option>
            <option value="api_key_query">API Key 查询参数</option>
            <option value="basic">Basic Auth (用户名:口令)</option>
          </select>
        </label>
        {authType !== 'none' ? (
          <label>
            鉴权密钥（存入平台凭据库，零明文回显）*
            <input
              aria-label="下游鉴权密钥"
              type="password"
              value={secret}
              onChange={e => setSecret(e.target.value)}
              placeholder={value?.hasSecret ? '已托管密钥，留空保持不变' : '输入访问令牌或密钥'}
            />
          </label>
        ) : (
          <label>
            内网单 IP 白名单（访问私网接口时必填单 IP）
            <input aria-label="API 内网单 IP 白名单" value={allowedIps} onChange={e => setAllowedIps(e.target.value)} placeholder="例如 10.20.30.15" />
          </label>
        )}
      </div>

      {authType === 'api_key_header' && (
        <label>自定义 API Key 请求头名称<input aria-label="API Key 请求头名称" value={authHeaderName} onChange={e => setAuthHeaderName(e.target.value)} placeholder="X-Api-Key" /></label>
      )}
      {authType === 'api_key_query' && (
        <label>自定义 API Key 查询参数名<input aria-label="API Key 查询参数名" value={authQueryName} onChange={e => setAuthQueryName(e.target.value)} placeholder="api_key" /></label>
      )}
      {authType !== 'none' && (
        <label>
          内网单 IP 白名单（访问私网接口时必填单 IP，逗号分隔）
          <input aria-label="API 内网单 IP 白名单" value={allowedIps} onChange={e => setAllowedIps(e.target.value)} placeholder="例如 10.20.30.15" />
        </label>
      )}

      <label>
        服务描述
        <input aria-label="API 服务描述" value={summary} onChange={e => setSummary(e.target.value)} placeholder="选填：说明该组 API 面向的业务系统与数据范围" />
      </label>

      <div className="jx-deploy-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>
            工具映射清单（已启用 {tools.filter(t => t.enabled).length} / {tools.length} 个接口）
          </strong>
          <small style={{ color: 'var(--jx-muted)' }}>写操作（POST / PUT / DELETE / PATCH）默认开启人工确认保护</small>
        </div>

        <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
          {tools.map((tool, idx) => (
            <div className="jx-api-tool-card" key={idx}>
              <div className="jx-api-tool-head">
                <input
                  type="checkbox"
                  aria-label={`启用工具 ${tool.name}`}
                  checked={tool.enabled}
                  onChange={e => updateTool(idx, { enabled: e.target.checked })}
                />
                <select
                  aria-label={`请求方法 ${idx + 1}`}
                  value={tool.method}
                  onChange={e => {
                    const nextMethod = e.target.value as ApiMcpToolDefinition['method']
                    updateTool(idx, {
                      method: nextMethod,
                      confirmRequired: isWriteHttpMethod(nextMethod) ? true : tool.confirmRequired,
                    })
                  }}
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="DELETE">DELETE</option>
                  <option value="PATCH">PATCH</option>
                </select>
                <input
                  aria-label={`接口路径 ${idx + 1}`}
                  value={tool.path}
                  onChange={e => updateTool(idx, { path: e.target.value })}
                  placeholder="/orders/{id}"
                />
                <input
                  aria-label={`工具名称 ${idx + 1}`}
                  value={tool.name}
                  onChange={e => updateTool(idx, { name: e.target.value })}
                  placeholder="英文工具名"
                />
                <label className="jx-tools" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={tool.confirmRequired}
                    onChange={e => updateTool(idx, { confirmRequired: e.target.checked })}
                  />
                  需人工确认
                </label>
                <div className="jx-tools">
                  {api.testApiMcpTool && (
                    <Button size="sm" variant="outline" type="button" icon={<Play size={12} />} onClick={() => {
                      setTestingToolName(tool.name)
                      setTestResult(null)
                    }}>试调</Button>
                  )}
                  {tools.length > 1 && (
                    <Button size="sm" variant="ghost" type="button" aria-label={`删除接口 ${tool.name}`} icon={<Trash2 size={13} />}
                      onClick={() => setTools(prev => prev.filter((_, i) => i !== idx))} />
                  )}
                </div>
              </div>
              <input
                aria-label={`工具说明 ${idx + 1}`}
                value={tool.description}
                onChange={e => updateTool(idx, { description: e.target.value })}
                placeholder="给大模型看的工具触发时机与作用说明"
              />
            </div>
          ))}
        </div>
      </div>

      {testingToolName && (
        <div className="jx-deploy-box" role="region" aria-label="接口在线试调">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13 }}>在线试调工具：<code>{testingToolName}</code></strong>
            <Button size="sm" variant="ghost" type="button" onClick={() => setTestingToolName(null)}>收起</Button>
          </div>
          <label>
            测试参数 JSON
            <input aria-label="测试参数 JSON" value={testArgsJson} onChange={e => setTestArgsJson(e.target.value)} placeholder='例如 {"orderNo": "WO-1001"}' />
          </label>
          <div className="jx-tools">
            <Button size="sm" variant="primary" type="button" disabled={busy} onClick={() => void run(async () => {
              const parsedArgs = JSON.parse(testArgsJson || '{}') as Record<string, unknown>
              const res = await required(api.testApiMcpTool)({
                toolName: testingToolName,
                arguments: parsedArgs,
                draftSpec: buildCurrentSpec(),
                draftSecret: secret || null,
                allowedInternalIps: splitList(allowedIps),
              }, value?.id)
              setTestResult(res)
            })}>发送试调请求</Button>
          </div>
          {testResult && (
            <div>
              <Badge tone={testResult.isError ? 'red' : 'green'}>
                HTTP {testResult.httpStatus} · {testResult.durationMs}ms
              </Badge>
              <pre className="jx-audit-json" style={{ marginTop: 6 }}>{testResult.outputText}</pre>
            </div>
          )}
        </div>
      )}

      {hasTenant && !value && (
        <label className="jx-tools">
          <input type="checkbox" checked={autoEnable} onChange={e => setAutoEnable(e.target.checked)} />
          生成后立即在当前企业空间开通并同步至企业插件市场
        </label>
      )}
      </div>

      {error && <p role="alert">{error}</p>}

      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={busy || !displayName.trim() || !baseUrl.trim()} onClick={() => void run(async () => {
          await save({
            id: value?.id,
            displayName: displayName.trim(),
            summary: summary.trim(),
            origin: value?.origin ?? 'enterprise',
            installKind: 'api_to_mcp',
            deploymentMode: 'direct',
            apiSpec: buildCurrentSpec(),
            secret: secret || null,
            allowedInternalIps: splitList(allowedIps),
            syncToMarketplace: true,
            autoEnableForTenant: autoEnable,
            expectedRevision: value?.revision ?? 0,
          }, value?.id)
          close()
        })}>{busy ? '正在生成服务…' : value ? '保存 API 转 MCP 变更' : '生成并开通 MCP 服务'}</Button>
      </div>
    </div>
  </Modal>
}

function McpPolicyModal({ service, probe, close, onError, save }: {
  service: McpService
  probe?: McpProbeResult
  close(): void
  onError(error: unknown): void
  save(id: string, input: { snapshotId?: string | null; tools: McpToolPolicy[]; mcpAppsPolicy: McpService['mcpAppsPolicy']; expectedRevision: number }): Promise<void>
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const { busy, error, run } = useAction(onError)
  const [tools, setTools] = useState<McpToolPolicy[]>(() => probe?.tools ?? service.tools)
  const [allowedDomains, setAllowedDomains] = useState(() => service.mcpAppsPolicy.allowedDomains.join(', '))
  const [frameDomains, setFrameDomains] = useState(() => service.mcpAppsPolicy.allowedFrameDomains.join(', '))
  const [baseUriDomains, setBaseUriDomains] = useState(() => service.mcpAppsPolicy.allowedBaseUriDomains.join(', '))
  const digest = probe?.schemaDigest ?? service.latestProbeDigest ?? service.approvedSchemaDigest

  function toggleTool(name: string, patch: Partial<McpToolPolicy>) {
    setTools(prev => prev.map(t => t.name === name ? { ...t, ...patch } : t))
  }

  return <Modal open={active} title={'工具快照与界面安全策略 · ' + service.displayName} closeLabel="关闭"
    onClose={() => { if (!busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form">
      <div className="jx-scan-gates">
        <div className="jx-scan-gate-head">
          <span><KeyRound size={14} aria-hidden /> 工具目录 SHA-256 摘要</span>
          <Badge tone={(probe?.reviewNeeded ?? service.reviewNeeded) ? 'amber' : 'green'}>
            {(probe?.reviewNeeded ?? service.reviewNeeded) ? '检测到变更待核准' : '已锁定生效'}
          </Badge>
        </div>
        <code>{digest ?? '尚未探测工具快照（可直接配置 CSP 白名单或手动核准空目录）'}</code>
        {probe && (probe.addedTools.length > 0 || probe.changedTools.length > 0 || probe.removedTools.length > 0) && (
          <small>
            本次探测差异：新增 {probe.addedTools.join(', ') || '无'} · 变更 {probe.changedTools.join(', ') || '无'} · 移除 {probe.removedTools.join(', ') || '无'}
          </small>
        )}
        <small>上次探测时间：{formatDate(service.latestProbedAt)}</small>
      </div>

      {tools.length > 0 ? <div className="jx-tool-policy-list" aria-label="工具准入清单">
        {tools.map(tool => <div className="jx-tool-policy-item" key={tool.name}>
          <div className="jx-tool-policy-copy">
            <strong><code>{tool.name}</code> {tool.uiResourceUri && <Badge tone="blue">{tool.uiResourceUri}</Badge>}</strong>
            <small>{tool.description || '无描述'}</small>
          </div>
          <div className="jx-tools">
            <label><input type="checkbox" checked={tool.modelEnabled}
              onChange={e => toggleTool(tool.name, { modelEnabled: e.target.checked })} />允许模型调用</label>
            <label><input type="checkbox" checked={tool.appAllowed}
              onChange={e => toggleTool(tool.name, { appAllowed: e.target.checked })} />允许界面调用</label>
            <label><input type="checkbox" checked={tool.confirmRequired}
              onChange={e => toggleTool(tool.name, { confirmRequired: e.target.checked })} />高危人工确认</label>
          </div>
        </div>)}
      </div> : <p className="jx-empty">当前快照暂无工具条目</p>}

      <h3>MCP Apps 界面沙箱 CSP 域名白名单</h3>
      <label>资源与连接源白名单 (allowedDomains，逗号分隔 HTTPS/WSS 源)
        <input aria-label="资源与连接源白名单" value={allowedDomains} onChange={e => setAllowedDomains(e.target.value)} placeholder="https://cdn.enterprise.internal" />
      </label>
      <label>嵌套框架源白名单 (allowedFrameDomains)
        <input aria-label="嵌套框架源白名单" value={frameDomains} onChange={e => setFrameDomains(e.target.value)} placeholder="默认禁止外部 iframe" />
      </label>
      <label>基础 URI 白名单 (allowedBaseUriDomains)
        <input aria-label="基础 URI 白名单" value={baseUriDomains} onChange={e => setBaseUriDomains(e.target.value)} placeholder="默认 self" />
      </label>

      {error && <p role="alert">{error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={busy} onClick={() => void run(async () => {
          await save(service.id, {
            snapshotId: probe?.snapshotId ?? service.approvedSnapshotId,
            tools,
            mcpAppsPolicy: {
              allowedDomains: splitList(allowedDomains),
              allowedFrameDomains: splitList(frameDomains),
              allowedBaseUriDomains: splitList(baseUriDomains),
            },
            expectedRevision: service.revision,
          })
          close()
        })}>{busy ? '正在核准…' : '核准锁定快照与策略'}</Button>
      </div>
    </div>
  </Modal>
}
