import { useContext, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Activity, AppWindow, KeyRound, Lock, Pencil, Plug, Plus, RefreshCw, Search, ShieldCheck, Trash2 } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  McpAuthMode, McpProbeResult, McpService, McpServiceInput, McpToolPolicy, MarketplaceOrigin, OperationsApi,
} from '../api'
import {
  Badge, field, formatDate, ReadStatus, required, Segments, SpacePicker, Table,
  useAction, useRead, useSpace, Warning, WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const authFilters = [
  { id: 'all', label: '全部' },
  { id: 'oauth_delegated', label: 'OAuth 个人授权' },
  { id: 'static_credential', label: '静态凭据代发' },
  { id: 'none', label: '免鉴权' },
  { id: 'review', label: '待复核 Schema' },
] as const

const authLabels: Record<McpAuthMode, string> = {
  oauth_delegated: 'OAuth 2.1 个人授权',
  static_credential: '平台托管静态凭据',
  none: '内网免鉴权直连',
  auto_connect: '自动连接 (预留)',
}

const originLabels: Record<MarketplaceOrigin, string> = {
  official: '官方',
  enterprise: '企业',
  community: '社区',
}

function splitList(raw: string): string[] {
  return raw.split(/[\n,;，；\s]+/).map(s => s.trim()).filter(Boolean)
}

export function McpServices({ api, onAccessError, navigate }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const tenant = space.tenant || undefined
  const workbench = useContext(WorkbenchContext)
  const directory = useRead('mcp-services:' + (tenant ?? 'platform'), signal => api.mcpServices?.(tenant, signal), onAccessError)
  const [filter, setFilter] = useState<typeof authFilters[number]['id']>('all')
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<McpService | 'new' | null>(null)
  const [deleting, setDeleting] = useState<McpService | null>(null)
  const [policyTarget, setPolicyTarget] = useState<{ service: McpService; probe?: McpProbeResult } | null>(null)
  const quickAction = useAction(onAccessError)

  const allItems = directory.data?.items ?? []
  const q = search.trim().toLocaleLowerCase()
  const items = allItems.filter(item => {
    if (filter === 'review' && !item.reviewNeeded) return false
    if (filter !== 'all' && filter !== 'review' && item.authMode !== filter) return false
    if (!q) return true
    return [item.id, item.displayName, item.resourceUrl, item.summary].some(t => t.toLocaleLowerCase().includes(q))
  })

  const lockedCount = allItems.filter(i => i.approvedSchemaDigest && !i.reviewNeeded).length
  const totalTools = allItems.reduce((sum, i) => sum + i.tools.length, 0)
  const uiCount = allItems.filter(i => i.hasUi).length
  const enabledCount = allItems.filter(i => i.tenantEnabled).length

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

  return <Workspace title="MCP 服务">
    <Warning extra={workbench?.session.tenantId && navigate
      ? <button type="button" className="jx-alert-link" onClick={() => navigate('connectors')}>成员授权与 180 天用量 →</button>
      : undefined}>
      所有远端 MCP 调用均经由平台 <code>/api/connections/&#123;id&#125;/mcp</code> 统一代发，上游令牌与静态密钥全程托管不落前端；内网服务须登记单 IP 白名单，工具目录经 SHA-256 摘要锁定后向工作区生效。
    </Warning>

    <div className="jx-work-toolbar jx-work-title">
      <h2>MCP 服务与工具安全目录</h2>
      {space.items.length > 0 && <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />}
    </div>

    <div className="jx-audit-kpis">
      <article><Plug /><span>已登记 MCP 服务</span><strong>{allItems.length}</strong><small>托管 {allItems.filter(i => i.sourceKind === 'managed').length} · 种子 {allItems.filter(i => i.sourceKind === 'seed').length}</small></article>
      <article><Lock /><span>已锁定工具快照</span><strong>{lockedCount}</strong><small>累计发现 {totalTools} 个工具</small></article>
      <article><AppWindow /><span>含界面扩展 (ui://)</span><strong>{uiCount}</strong><small>受控 CSP 沙箱隔离</small></article>
      <article><Activity /><span>当前空间已启用</span><strong>{tenant ? enabledCount : '—'}</strong><small>{tenant ? '工作区可代发连接器' : '选择空间查看启用态'}</small></article>
    </div>

    <div className="jx-card-container-header">
      <div className="jx-tools">
        <Button variant="primary" onClick={() => setEditor('new')} icon={<Plus size={15} />}>登记 MCP 服务</Button>
        <Segments label="凭据模式筛选" options={authFilters} value={filter} change={setFilter} />
      </div>
      <label className="jx-pill-search">
        <Search size={15} aria-hidden />
        <input aria-label="搜索 MCP 服务" placeholder="搜索标识、名称或远端地址" value={search} onChange={e => setSearch(e.target.value)} />
      </label>
    </div>

    {quickAction.error && <div className="jx-work-status" role="alert">{quickAction.error}</div>}
    <ReadStatus state={directory} />

    <Table
      label="MCP 服务目录"
      empty="暂无匹配的 MCP 服务"
      columns={['服务名称与标识', '远端地址与内网白名单', '凭据代持模式', '工具快照与界面策略', '空间状态', '操作']}
      rows={items.map(item => ({
        id: item.id,
        cells: [
          <div key="name">
            <strong>{item.displayName}</strong>
            <small><code>{item.id}</code> · {originLabels[item.origin] ?? item.origin} · {item.sourceKind === 'seed' ? '静态种子' : '在线登记'}</small>
          </div>,
          <div key="url">
            <code title={item.resourceUrl}>{item.resourceUrl}</code>
            <small>{item.allowedInternalIps.length ? '单 IP 白名单：' + item.allowedInternalIps.join(', ') : '仅公网 HTTPS / 无内网豁免'}</small>
          </div>,
          <div key="auth">
            <Badge tone={item.authMode === 'oauth_delegated' ? 'blue' : item.authMode === 'static_credential' ? 'amber' : 'neutral'}>
              {authLabels[item.authMode] ?? item.authMode}
            </Badge>
            <small>{item.hasSecret ? '密钥已加密托管（零回显）' : item.authMode === 'none' ? '无附加凭据头' : '公开客户端 / 待配密钥'}</small>
          </div>,
          <div key="schema">
            <div className="jx-mcp-meta-chips">
              {item.reviewNeeded
                ? <Badge tone="amber">待核准 Schema</Badge>
                : item.approvedSchemaDigest
                  ? <Badge tone="green">已锁定 ({item.tools.length} 工具)</Badge>
                  : <Badge tone="neutral">未探测</Badge>}
              {item.hasUi && <Badge tone="blue">ui:// 界面</Badge>}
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
              <Button size="sm" variant="ghost" aria-label={'编辑 ' + item.displayName} icon={<Pencil size={14} />} onClick={() => setEditor(item)} />
              <Button size="sm" variant="ghost" aria-label={'移除 ' + item.displayName} icon={<Trash2 size={14} />} onClick={() => setDeleting(item)} />
            </>}
          </div>,
        ],
      }))}
    />

    {editor && <McpEditorModal
      value={editor === 'new' ? null : editor}
      close={() => setEditor(null)}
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
      <p>确认从目录移除 MCP 服务「{deleting.displayName} (<code>{deleting.id}</code>)」？托管密钥与工具快照将一并清理。</p>
    </WorkbenchForm>}
  </Workspace>
}

function McpEditorModal({ value, close, onError, save }: {
  value: McpService | null
  close(): void
  onError(error: unknown): void
  save(input: McpServiceInput, id?: string): Promise<void>
}) {
  const [authMode, setAuthMode] = useState<McpAuthMode>(value?.authMode ?? 'static_credential')
  const [origin, setOrigin] = useState<MarketplaceOrigin>(value?.origin ?? 'enterprise')
  const [syncMarket, setSyncMarket] = useState(true)

  return <WorkbenchForm
    wide
    title={value ? '编辑 MCP 服务' : '登记 MCP 服务'}
    submitLabel={value ? '保存变更' : '登记服务'}
    close={close}
    onError={onError}
    submit={async data => {
      const input: McpServiceInput = {
        id: value ? value.id : field(data, 'id'),
        displayName: field(data, 'displayName'),
        summary: field(data, 'summary'),
        origin,
        resourceUrl: field(data, 'resourceUrl'),
        authMode,
        credentialHeader: authMode === 'static_credential' ? field(data, 'credentialHeader') || 'Authorization' : null,
        credentialPrefix: authMode === 'static_credential' ? String(data.get('credentialPrefix') ?? 'Bearer ') : null,
        secret: field(data, 'secret') || null,
        oauthIssuer: authMode === 'oauth_delegated' ? field(data, 'oauthIssuer') : null,
        oauthClientId: authMode === 'oauth_delegated' ? field(data, 'oauthClientId') : null,
        oauthTokenEndpointAuthMethod: authMode === 'oauth_delegated' ? field(data, 'oauthTokenEndpointAuthMethod') || 'client_secret_basic' : null,
        oauthScopes: authMode === 'oauth_delegated' ? splitList(field(data, 'oauthScopes')) : [],
        allowedInternalIps: splitList(field(data, 'allowedInternalIps')),
        syncToMarketplace: syncMarket,
        expectedRevision: value?.revision ?? 0,
      }
      await save(input, value?.id)
    }}
  >
    <label>连接器标识 (kebab-case)<input name="id" defaultValue={value?.id} readOnly={!!value} placeholder="例如 mes-workorder" required /></label>
    <label>服务显示名称<input name="displayName" defaultValue={value?.displayName} placeholder="例如 MES 工单协同服务" required /></label>
    <label>来源分类<select value={origin} onChange={e => setOrigin(e.target.value as MarketplaceOrigin)}>
      <option value="enterprise">企业私有连接器</option>
      <option value="official">官方维护连接器</option>
      <option value="community">受控社区连接器</option>
    </select></label>
    <label>远端 Streamable HTTP 地址<input name="resourceUrl" defaultValue={value?.resourceUrl} placeholder="https://mcp.enterprise.internal/mcp" required /></label>
    <label>凭据代持模式<select aria-label="凭据代持模式" value={authMode} onChange={e => setAuthMode(e.target.value as McpAuthMode)}>
      <option value="static_credential">平台托管静态凭据（API Key / 固定 Bearer）</option>
      <option value="oauth_delegated">OAuth 2.1 个人代持授权（PKCE S256）</option>
      <option value="none">内网免鉴权直连（受单 IP 白名单保护）</option>
      <option value="auto_connect" disabled>自动连接（SEP-1763 规范预留）</option>
    </select></label>

    {authMode === 'static_credential' && <>
      <label>凭据请求头名称<input name="credentialHeader" defaultValue={value?.credentialHeader ?? 'Authorization'} placeholder="Authorization 或 X-Api-Key" /></label>
      <label>凭据前缀<input name="credentialPrefix" defaultValue={value?.credentialPrefix ?? 'Bearer '} placeholder="Bearer " /></label>
      <label>上游静态密钥（托管加密存储，保存后永不回显）
        <input name="secret" type="password" autoComplete="new-password" placeholder={value?.hasSecret ? '已托管密钥，留空保持不变' : '输入上游访问密钥'} required={!value?.hasSecret} />
      </label>
    </>}

    {authMode === 'oauth_delegated' && <>
      <label>授权服务器 Issuer (HTTPS)<input name="oauthIssuer" defaultValue={value?.oauth?.issuer ?? ''} placeholder="https://auth.provider.example" required /></label>
      <label>OAuth Client ID<input name="oauthClientId" defaultValue={value?.oauth?.clientId ?? ''} placeholder="kun-mcp-client" required /></label>
      <label>换码认证方式<select name="oauthTokenEndpointAuthMethod" defaultValue={value?.oauth?.tokenEndpointAuthMethod ?? 'client_secret_basic'}>
        <option value="client_secret_basic">client_secret_basic</option>
        <option value="client_secret_post">client_secret_post</option>
        <option value="none">none（公开客户端）</option>
      </select></label>
      <label>授权 Scopes（空格或逗号分隔）<input name="oauthScopes" defaultValue={value?.oauth?.scopes.join(' ') ?? ''} placeholder="mcp:tools read:orders" /></label>
      <label>OAuth Client Secret（机密客户端选填，保存后永不回显）
        <input name="secret" type="password" autoComplete="new-password" placeholder={value?.hasSecret ? '已托管客户端密钥，留空保持不变' : '留空则为公开客户端'} />
      </label>
    </>}

    <label>内网单 IP 白名单（遵循 D25.13 仅填精确单 IP，禁填网段，逗号分隔）
      <input name="allowedInternalIps" defaultValue={value?.allowedInternalIps.join(', ') ?? ''} placeholder="例如 10.20.30.40" />
    </label>
    <label>服务简介<textarea name="summary" defaultValue={value?.summary ?? ''} placeholder="描述该 MCP 服务提供的业务工具与适用场景" /></label>
    <label className="jx-tools"><input type="checkbox" checked={syncMarket} onChange={e => setSyncMarket(e.target.checked)} />同步生成或更新企业插件市场连接器条目</label>
  </WorkbenchForm>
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
