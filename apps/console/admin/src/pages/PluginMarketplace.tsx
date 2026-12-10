import { useContext, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Boxes, CheckCircle2, FileCheck2, Globe2, Layers, Pencil, Plus, Puzzle, Search, Send, ShieldAlert, ShieldCheck, Upload,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  MarketplaceImportFile, MarketplaceKind, MarketplaceOrigin, MarketplacePackage, MarketplaceScanReport,
  MarketplaceSource, MarketplaceSubmission, OperationsApi, Organization, Role,
} from '../api'
import { useNotifications } from '../notifications'
import {
  Badge, CheckList, field, formatDate, ReadStatus, required, Segments, SpacePicker, Table,
  useAction, useRead, useSpace, Warning, WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const tabs = [
  { id: 'catalog', label: '企业市场目录' },
  { id: 'delivery', label: '工作区分发与范围' },
  { id: 'submissions', label: '提交与审核' },
  { id: 'sources', label: '市场源与信任策略' },
] as const

const kindFilters = [
  { id: 'all', label: '全部形态' },
  { id: 'connector', label: '连接器' },
  { id: 'skill', label: '技能' },
  { id: 'app', label: '应用' },
] as const

const originFilters = [
  { id: 'all', label: '全部来源' },
  { id: 'official', label: '官方' },
  { id: 'enterprise', label: '企业' },
  { id: 'community', label: '社区' },
] as const

const kindLabels: Record<MarketplaceKind, string> = {
  connector: '连接器',
  skill: '技能',
  app: '工作台应用',
}

const originLabels: Record<MarketplaceOrigin, string> = {
  official: '官方',
  enterprise: '企业',
  community: '社区',
}

const trustLabels: Record<string, string> = {
  verified_official: '官方签名信任',
  verified_enterprise: '企业核验信任',
  sandbox_declarative: '受控声明式沙箱',
}

const defaultSkillTemplate = (slug: string, desc: string) =>
  `---\nname: ${slug || 'process-check'}\ndescription: ${desc || '标准工艺参数与质量规程核对技能'}\n---\n请遵循企业工序卡逐项核对关键参数并输出结构化结论。\n`

export function PluginMarketplace({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const tenant = space.tenant || undefined
  const feed = useNotifications()
  const [tab, setTab] = useState<typeof tabs[number]['id']>('catalog')
  const [kind, setKind] = useState<typeof kindFilters[number]['id']>('all')
  const [origin, setOrigin] = useState<typeof originFilters[number]['id']>('all')
  const [subFilter, setSubFilter] = useState<'pending' | 'all'>('pending')
  const [search, setSearch] = useState('')

  const [importing, setImporting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [editingPkg, setEditingPkg] = useState<MarketplacePackage | null>(null)
  const [policyPkg, setPolicyPkg] = useState<MarketplacePackage | null>(null)
  const [reviewing, setReviewing] = useState<{ submission: MarketplaceSubmission; approve: boolean } | null>(null)
  const [inspectingScan, setInspectingScan] = useState<{ title: string; report: MarketplaceScanReport } | null>(null)
  const [sourceEditor, setSourceEditor] = useState<MarketplaceSource | 'new' | null>(null)

  const overview = useRead(
    JSON.stringify(['marketplace', tenant ?? 'platform', feed?.sequence ?? 0]),
    signal => api.marketplace?.(tenant, signal),
    onAccessError,
  )
  const orgDir = useRead(
    tenant && (tab === 'delivery' || !!policyPkg) ? 'market-orgs:' + tenant : '',
    signal => tenant ? api.organizationDirectory?.(tenant, signal) : undefined,
    onAccessError,
  )
  const rbacDir = useRead(
    tenant && (tab === 'delivery' || !!policyPkg) ? 'market-rbac:' + tenant : '',
    signal => tenant ? api.rbac?.(tenant, signal) : undefined,
    onAccessError,
  )

  const packages = overview.data?.packages ?? []
  const submissions = overview.data?.submissions ?? []
  const sources = overview.data?.sources ?? []

  const listedCount = packages.filter(p => p.status === 'listed').length
  const builtinCount = packages.filter(p => p.isBuiltin).length
  const tenantEnabledCount = packages.filter(p => p.isBuiltin || p.tenantPolicy?.enabled).length
  const mandatoryCount = packages.filter(p => p.isBuiltin || (p.tenantPolicy?.enabled && p.tenantPolicy.deliveryMode === 'mandatory_push')).length
  const pendingSubCount = submissions.filter(s => s.status === 'pending_review').length
  const activeSourceCount = sources.filter(s => s.enabled).length

  const q = search.trim().toLocaleLowerCase()
  const filteredPackages = packages.filter(pkg => {
    if (kind !== 'all' && pkg.primaryKind !== kind) return false
    if (origin !== 'all' && pkg.originBadge !== origin) return false
    if (!q) return true
    return [pkg.id, pkg.displayName, pkg.summary, ...pkg.surfaces.skills, ...pkg.surfaces.mcpServers]
      .some(t => t.toLocaleLowerCase().includes(q))
  })

  const filteredSubmissions = submissions.filter(s => subFilter === 'all' || s.status === 'pending_review')

  return <Workspace title="插件市场">
    <Warning>
      统一纳管连接器、技能与工作台应用：技能按 DSH 标准注入工作区，远端连接器统一走平台托管代发，所有包体须通过 5 道静态安全扫描并锁定不可变 SHA-256 制品摘要后方可分发。
    </Warning>

    <div className="jx-work-toolbar jx-work-title">
      <h2>企业插件市场与工作区分发中心</h2>
      {space.items.length > 0 && <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />}
    </div>

    <div className="jx-audit-kpis">
      <article><Puzzle /><span>市场已上架能力</span><strong>{listedCount}</strong><small>含系统内置必装 {builtinCount} 项</small></article>
      <article><Layers /><span>当前空间已启用</span><strong>{tenant ? tenantEnabledCount : '—'}</strong><small>{tenant ? `强制预装 ${mandatoryCount} 项` : '选择空间配置分发'}</small></article>
      <article><FileCheck2 /><span>待审核提交申请</span><strong>{pendingSubCount}</strong><small>累计提交 {submissions.length} 条</small></article>
      <article><Globe2 /><span>受信任市场源</span><strong>{activeSourceCount}</strong><small>共登记 {sources.length} 个制品源</small></article>
    </div>

    <div className="jx-work-toolbar jx-underline-toolbar">
      <Segments underline label="插件市场工作台" options={tabs} value={tab} change={setTab} />
    </div>

    <ReadStatus state={overview} />

    {tab === 'catalog' && <>
      <div className="jx-card-container-header">
        <div className="jx-tools">
          <Button variant="primary" icon={<Upload size={15} />} onClick={() => setImporting(true)}>导入插件包</Button>
          <Button variant="outline" icon={<Send size={15} />} onClick={() => setSubmitting(true)}>提交上架申请</Button>
          <Segments label="能力形态" options={kindFilters} value={kind} change={setKind} />
          <Segments label="来源筛选" options={originFilters} value={origin} change={setOrigin} />
        </div>
        <label className="jx-pill-search">
          <Search size={15} aria-hidden />
          <input aria-label="搜索插件市场" placeholder="搜索插件、技能名或标识" value={search} onChange={e => setSearch(e.target.value)} />
        </label>
      </div>

      <div className="jx-card-grid-scroll">
        <div className="jx-card-grid">
          {filteredPackages.map(pkg => {
            const enabled = pkg.isBuiltin || !!pkg.tenantPolicy?.enabled
            const mandatory = pkg.isBuiltin || (enabled && pkg.tenantPolicy?.deliveryMode === 'mandatory_push')
            return <article className="jx-service-card" key={pkg.id}>
              <div className="jx-market-card-head">
                <span className="jx-market-brand-avatar" style={{ background: pkg.brandColor }} aria-hidden>
                  {Array.from(pkg.displayName)[0] ?? 'P'}
                </span>
                <div className="jx-market-card-title">
                  <h2 title={pkg.displayName}>{pkg.displayName}</h2>
                  <div className="jx-market-badges">
                    <Badge tone={pkg.isBuiltin ? 'amber' : pkg.originBadge === 'official' ? 'blue' : pkg.originBadge === 'enterprise' ? 'green' : 'neutral'}>
                      {pkg.isBuiltin ? '内置' : originLabels[pkg.originBadge]}
                    </Badge>
                    <Badge tone="neutral">{kindLabels[pkg.primaryKind]}</Badge>
                    {pkg.verified && <Badge tone="green">已验证</Badge>}
                    {pkg.status !== 'listed' && <Badge tone="red">{pkg.status === 'suspended' ? '已熔断下架' : '已隐藏'}</Badge>}
                  </div>
                </div>
              </div>
              <div title={pkg.id}>标识：<code>{pkg.id}@{pkg.latestVersion}</code></div>
              <div title={pkg.artifactDigest}>
                承载：技能 {pkg.surfaces.skills.length} · MCP {pkg.surfaces.mcpServers.length} · 页面 {pkg.surfaces.uiPages.length}
              </div>
              <p title={pkg.summary}>{pkg.summary}</p>
              <footer>
                {tenant
                  ? <Badge tone={mandatory ? 'blue' : enabled ? 'green' : 'neutral'}>
                      {mandatory ? '强制预装' : enabled ? '空间可选' : '空间未启用'}
                    </Badge>
                  : <code className="jx-hash-chip" title={pkg.artifactDigest}>{pkg.artifactDigest.slice(0, 16)}…</code>}
                <div className="jx-tools">
                  {tenant && <Button size="sm" variant="outline" aria-label={'分发策略 ' + pkg.displayName} onClick={() => setPolicyPkg(pkg)}>分发范围</Button>}
                  {!pkg.isBuiltin && <Button size="sm" variant="ghost" aria-label={'编辑插件 ' + pkg.displayName} icon={<Pencil size={14} />} onClick={() => setEditingPkg(pkg)} />}
                </div>
              </footer>
            </article>
          })}
        </div>
        {!filteredPackages.length && !overview.pending && <p className="jx-empty">暂无匹配的市场插件</p>}
      </div>
    </>}

    {tab === 'delivery' && <>
      {!tenant ? <p className="jx-empty">请先在上方选择目标企业空间，配置工作区分发与组织/角色可见范围。</p> : <>
        <ReadStatus state={orgDir} />
        <Table
          label="工作区插件分发策略"
          columns={['插件名称', '形态与来源', '空间启用状态', '分发方式', '版本策略', '可见成员范围', '操作']}
          rows={packages.filter(p => p.status === 'listed').map(pkg => {
            const policy = pkg.tenantPolicy
            const enabled = pkg.isBuiltin || !!policy?.enabled
            const delivery = pkg.isBuiltin ? 'mandatory_push' : (policy?.deliveryMode ?? 'catalog_optional')
            const scopeMode = pkg.isBuiltin ? 'all_members' : (policy?.scopeMode ?? 'all_members')
            return {
              id: pkg.id,
              cells: [
                <div key="name"><strong>{pkg.displayName}</strong><small><code>{pkg.id}</code></small></div>,
                <div key="kind">{kindLabels[pkg.primaryKind]}<small>{pkg.isBuiltin ? '系统内置（不可卸载）' : originLabels[pkg.originBadge]}</small></div>,
                <Badge key="en" tone={enabled ? 'green' : 'neutral'}>{enabled ? '已启用' : '未启用'}</Badge>,
                <Badge key="del" tone={delivery === 'mandatory_push' ? 'blue' : 'neutral'}>
                  {delivery === 'mandatory_push' ? '强制推送预装' : '目录可见（可选安装）'}
                </Badge>,
                <span key="ver">{policy?.pinnedVersion ? `锁定 ${policy.pinnedVersion}` : `跟随最新 (${pkg.latestVersion})`}</span>,
                <div key="scope">
                  {scopeMode === 'all_members'
                    ? '空间全体成员'
                    : `限定组织 ${policy?.allowedOrgIds.length ?? 0} 个 · 角色 ${policy?.allowedRoleIds.length ?? 0} 个`}
                  {scopeMode === 'scoped' && <small>{policy?.includeSubOrgs ? '含下级子部门继承' : '仅直属节点'}</small>}
                </div>,
                <Button key="act" size="sm" variant="outline" aria-label={'配置分发 ' + pkg.displayName} onClick={() => setPolicyPkg(pkg)}>
                  {pkg.isBuiltin ? '查看策略' : '配置分发策略'}
                </Button>,
              ],
            }
          })}
        />
      </>}
    </>}

    {tab === 'submissions' && <>
      <div className="jx-card-container-header">
        <div className="jx-tools">
          <Segments
            label="审核状态"
            options={[{ id: 'pending', label: `待审核 (${pendingSubCount})` }, { id: 'all', label: '全部提交记录' }] as const}
            value={subFilter}
            change={setSubFilter}
          />
        </div>
        <Button variant="outline" icon={<Send size={15} />} onClick={() => setSubmitting(true)}>发起插件提交</Button>
      </div>
      <Table
        label="插件提交与审核队列"
        empty="当前没有待处理的插件提交申请"
        columns={['插件名称与版本', '形态与上架范围', '提交人', '5 道安全门禁结果', '审核状态', '操作']}
        rows={filteredSubmissions.map(sub => ({
          id: sub.id,
          cells: [
            <div key="name"><strong>{sub.displayName}</strong><small><code>{sub.packageId}@{sub.version}</code></small></div>,
            <div key="scope">
              {kindLabels[sub.primaryKind]}
              <small>{sub.targetScope === 'workspace_only' ? '仅当前企业空间私有' : '企业全局插件市场'}</small>
            </div>,
            <div key="who">{sub.submitterName}<small>{formatDate(sub.createdAt)}</small></div>,
            <div key="scan">
              <Badge tone={sub.scanReport?.passed !== false ? 'green' : 'red'}>
                {sub.scanReport?.passed !== false ? '5 道门禁全通过' : '门禁拦截'}
              </Badge>
              <small><code>{sub.artifactDigest.slice(0, 20)}…</code></small>
            </div>,
            <div key="status">
              <Badge tone={sub.status === 'approved' ? 'green' : sub.status === 'rejected' ? 'red' : 'amber'}>
                {sub.status === 'approved' ? '已批准上架' : sub.status === 'rejected' ? '已驳回' : '待管理员核准'}
              </Badge>
              {sub.reviewNote && <small>意见：{sub.reviewNote}</small>}
            </div>,
            <div className="jx-tools" key="actions">
              {sub.scanReport && <Button size="sm" variant="ghost" onClick={() => setInspectingScan({ title: sub.displayName, report: sub.scanReport! })}>扫描报告</Button>}
              {sub.status === 'pending_review' && <>
                <Button size="sm" variant="primary" aria-label={'批准 ' + sub.displayName}
                  onClick={() => setReviewing({ submission: sub, approve: true })}>批准上架</Button>
                <Button size="sm" variant="outline" aria-label={'驳回 ' + sub.displayName}
                  onClick={() => setReviewing({ submission: sub, approve: false })}>驳回</Button>
              </>}
            </div>,
          ],
        }))}
      />
    </>}

    {tab === 'sources' && <>
      {!space.locked && <div className="jx-card-container-header">
        <div className="jx-tools">
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setSourceEditor('new')}>登记市场源</Button>
        </div>
      </div>}
      <Table
        label="市场源与签名信任策略"
        columns={['市场源名称与标识', '分类', '制品库地址', '默认信任与代码边界', '签名公钥', '状态', '操作']}
        rows={sources.map(src => ({
          id: src.id,
          cells: [
            <div key="name"><strong>{src.displayName}</strong><small><code>{src.id}</code></small></div>,
            <Badge key="type" tone={src.sourceType === 'official' ? 'blue' : src.sourceType === 'enterprise' ? 'green' : 'neutral'}>
              {originLabels[src.sourceType] ?? src.sourceType}
            </Badge>,
            <code key="loc">{src.location || '本地托管存储'}</code>,
            <span key="trust">{trustLabels[src.defaultTrustLevel] ?? src.defaultTrustLevel}</span>,
            <span key="keys">{src.publicKeys.length ? `${src.publicKeys.length} 把公钥` : '仅静态扫描摘要'}</span>,
            <Badge key="en" tone={src.enabled ? 'green' : 'neutral'}>{src.enabled ? '已启用' : '已停用'}</Badge>,
            !space.locked
              ? <Button key="act" size="sm" variant="outline" aria-label={'编辑市场源 ' + src.displayName} onClick={() => setSourceEditor(src)}>编辑策略</Button>
              : <span key="act" className="jx-muted">平台超管维护</span>,
          ],
        }))}
      />
    </>}

    {importing && <PackageImportModal
      mode="import"
      tenant={tenant}
      close={() => setImporting(false)}
      onError={onAccessError}
      scan={input => required(api.scanMarketplacePackage)(input)}
      submitImport={async input => { await required(api.importMarketplacePackage)(input); overview.refresh() }}
    />}

    {submitting && <PackageImportModal
      mode="submit"
      tenant={tenant}
      close={() => setSubmitting(false)}
      onError={onAccessError}
      scan={input => required(api.scanMarketplacePackage)(input)}
      submitApplication={async input => { await required(api.createMarketplaceSubmission)(input); overview.refresh() }}
    />}

    {editingPkg && <WorkbenchForm
      title={'目录管理 · ' + editingPkg.displayName}
      close={() => setEditingPkg(null)}
      onError={onAccessError}
      submit={async data => {
        await required(api.updateMarketplacePackage)(editingPkg.id, {
          displayName: field(data, 'displayName'),
          summary: field(data, 'summary'),
          status: field(data, 'status') as MarketplacePackage['status'],
          expectedRevision: editingPkg.revision,
        })
        overview.refresh()
      }}
    >
      <label>显示名称<input name="displayName" defaultValue={editingPkg.displayName} required /></label>
      <label>一句话简介<textarea name="summary" defaultValue={editingPkg.summary} required /></label>
      <label>目录上架状态<select name="status" defaultValue={editingPkg.status}>
        <option value="listed">正常上架 (listed)</option>
        <option value="unlisted">目录隐藏 (unlisted)</option>
        <option value="suspended">紧急熔断下架 (suspended)</option>
      </select></label>
    </WorkbenchForm>}

    {policyPkg && tenant && <DeliveryPolicyModal
      pkg={policyPkg}
      tenant={tenant}
      organizations={orgDir.data?.organizations ?? []}
      roles={rbacDir.data?.roles ?? []}
      close={() => setPolicyPkg(null)}
      onError={onAccessError}
      save={async input => {
        await required(api.saveTenantPluginPolicy)(tenant, policyPkg.id, input)
        overview.refresh()
      }}
    />}

    {reviewing && <WorkbenchForm
      title={(reviewing.approve ? '批准上架 · ' : '驳回申请 · ') + reviewing.submission.displayName}
      submitLabel={reviewing.approve ? '批准并授予认证徽标' : '确认驳回'}
      close={() => setReviewing(null)}
      onError={onAccessError}
      submit={async data => {
        await required(api.reviewMarketplaceSubmission)(reviewing.submission.id, reviewing.approve, field(data, 'reviewNote'))
        overview.refresh()
      }}
    >
      <p>
        {reviewing.approve
          ? `确认批准「${reviewing.submission.displayName} (${reviewing.submission.version})」上架并自动授予已验证徽标？`
          : `确认驳回「${reviewing.submission.displayName} (${reviewing.submission.version})」的上架申请？`}
      </p>
      <label>审核意见<textarea name="reviewNote" placeholder={reviewing.approve ? '选填：安全核验通过说明' : '请填写驳回原因供提交人整改'} required={!reviewing.approve} /></label>
    </WorkbenchForm>}

    {inspectingScan && <Modal open title={'5 道静态安全扫描报告 · ' + inspectingScan.title} closeLabel="关闭"
      onClose={() => setInspectingScan(null)} className="jx-work-modal jx-work-modal-wide">
      <div className="jx-work-form">
        <ScanReportBox report={inspectingScan.report} />
        <div className="jx-form-actions"><Button variant="primary" onClick={() => setInspectingScan(null)}>关闭</Button></div>
      </div>
    </Modal>}

    {sourceEditor && <WorkbenchForm
      title={sourceEditor === 'new' ? '登记插件市场源' : '编辑市场源 · ' + sourceEditor.displayName}
      close={() => setSourceEditor(null)}
      onError={onAccessError}
      submit={async data => {
        const src = sourceEditor === 'new' ? null : sourceEditor
        await required(api.saveMarketplaceSource)({
          id: src ? src.id : field(data, 'id'),
          displayName: field(data, 'displayName'),
          sourceType: field(data, 'sourceType') as MarketplaceOrigin,
          location: field(data, 'location') || null,
          defaultTrustLevel: field(data, 'defaultTrustLevel'),
          enabled: data.get('enabled') === 'on' || src?.id === 'official',
          publicKeys: field(data, 'publicKeys').split(/[\n,]+/).map(s => s.trim()).filter(Boolean),
          expectedRevision: src?.revision ?? 0,
        }, src?.id)
        overview.refresh()
      }}
    >
      <label>市场源标识<input name="id" defaultValue={sourceEditor === 'new' ? '' : sourceEditor.id} readOnly={sourceEditor !== 'new'} required /></label>
      <label>显示名称<input name="displayName" defaultValue={sourceEditor === 'new' ? '' : sourceEditor.displayName} required /></label>
      <label>源分类<select name="sourceType" defaultValue={sourceEditor === 'new' ? 'enterprise' : sourceEditor.sourceType}>
        <option value="enterprise">企业私有制品库</option>
        <option value="official">官方签名市场</option>
        <option value="community">受控社区精选源</option>
      </select></label>
      <label>制品仓库地址 (OCI / HTTPS)<input name="location" defaultValue={sourceEditor === 'new' ? '' : (sourceEditor.location ?? '')} placeholder="oci://harbor.enterprise.internal/plugins" /></label>
      <label>默认信任等级<select name="defaultTrustLevel" defaultValue={sourceEditor === 'new' ? 'verified_enterprise' : sourceEditor.defaultTrustLevel}>
        <option value="verified_enterprise">企业核验信任 (verified_enterprise)</option>
        <option value="verified_official">官方签名信任 (verified_official)</option>
        <option value="sandbox_declarative">仅声明式受控沙箱 (sandbox_declarative)</option>
      </select></label>
      <label>Ed25519 签名验证公钥（每行一把）
        <textarea name="publicKeys" defaultValue={sourceEditor === 'new' ? '' : sourceEditor.publicKeys.join('\n')} />
      </label>
      <label className="jx-tools">
        <input type="checkbox" name="enabled" defaultChecked={sourceEditor === 'new' ? true : sourceEditor.enabled}
          disabled={sourceEditor !== 'new' && sourceEditor.id === 'official'} />
        启用该市场源
      </label>
    </WorkbenchForm>}
  </Workspace>
}

function ScanReportBox({ report }: { report: MarketplaceScanReport }) {
  return <div className="jx-scan-gates" role="region" aria-label="安全扫描报告">
    <div className="jx-scan-gate-head">
      <span>{report.passed ? <CheckCircle2 size={15} aria-hidden /> : <ShieldAlert size={15} aria-hidden />} 扫描总结论</span>
      <Badge tone={report.passed ? 'green' : 'red'}>{report.passed ? '5 道门禁全部通过' : '存在阻断项'}</Badge>
    </div>
    <code>制品摘要：{report.artifactDigest}</code>
    <small>
      反向提取能力面：技能 [{report.surfaces.skills.join(', ') || '无'}] · MCP [{report.surfaces.mcpServers.join(', ') || '无'}] · 外联域名 [{report.surfaces.egressDomains.join(', ') || '无'}]
    </small>
    {report.gates.map(gate => <div className="jx-scan-gate-row" key={gate.gate}>
      <div className="jx-scan-gate-head">
        <span>{gate.title}</span>
        <Badge tone={gate.passed ? 'green' : 'red'}>{gate.passed ? '通过' : '拦截'}</Badge>
      </div>
      {gate.details.map((d, idx) => <small key={idx}>{d}</small>)}
    </div>)}
  </div>
}

function PackageImportModal({ mode, tenant, close, onError, scan, submitImport, submitApplication }: {
  mode: 'import' | 'submit'
  tenant?: string
  close(): void
  onError(error: unknown): void
  scan(input: { expectedId?: string; originBadge?: MarketplaceOrigin; files: MarketplaceImportFile[] }): Promise<MarketplaceScanReport>
  submitImport?(input: Parameters<OperationsApi['importMarketplacePackage']>[0]): Promise<void>
  submitApplication?(input: Parameters<OperationsApi['createMarketplaceSubmission']>[0]): Promise<void>
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const { busy, error, run } = useAction(onError)
  const [slug, setSlug] = useState('process-sop-assistant')
  const [displayName, setDisplayName] = useState('')
  const [version, setVersion] = useState('1.0.0')
  const [primaryKind, setPrimaryKind] = useState<MarketplaceKind>('skill')
  const [originBadge, setOriginBadge] = useState<MarketplaceOrigin>('enterprise')
  const [targetScope, setTargetScope] = useState<'workspace_only' | 'enterprise_market'>('enterprise_market')
  const [summary, setSummary] = useState('')
  const [filePath, setFilePath] = useState('skills/process-sop-assistant/SKILL.md')
  const [fileContent, setFileContent] = useState(() => defaultSkillTemplate('process-sop-assistant', '核对产线标准工序参数与质量记录'))
  const [autoEnable, setAutoEnable] = useState(true)
  const [report, setReport] = useState<MarketplaceScanReport | null>(null)

  function buildFiles(): MarketplaceImportFile[] {
    return [{ path: filePath.trim(), content: fileContent }]
  }

  return <Modal open={active} title={mode === 'import' ? '导入并核验插件包' : '提交插件上架申请'} closeLabel="关闭"
    onClose={() => { if (!busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form">
      <label>插件唯一标识 (kebab-case)<input aria-label="插件唯一标识" value={slug} onChange={e => {
        const next = e.target.value.trim().toLowerCase()
        setSlug(next)
        if (primaryKind === 'skill') setFilePath(`skills/${next || 'my-skill'}/SKILL.md`)
      }} required /></label>
      <label>显示名称<input aria-label="插件显示名称" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="例如 工序规程核对技能" required /></label>
      <label>语义化版本号<input aria-label="语义化版本号" value={version} onChange={e => setVersion(e.target.value)} required /></label>
      <label>主能力形态<select aria-label="主能力形态" value={primaryKind} onChange={e => setPrimaryKind(e.target.value as MarketplaceKind)}>
        <option value="skill">技能包 (SKILL.md)</option>
        <option value="connector">连接器包 (.mcp.json)</option>
        <option value="app">工作台应用 (plugin.json)</option>
      </select></label>
      <label>来源标识<select aria-label="来源标识" value={originBadge} onChange={e => setOriginBadge(e.target.value as MarketplaceOrigin)}>
        <option value="enterprise">企业私有</option>
        <option value="community">受控社区</option>
        {!tenant && <option value="official">官方签名</option>}
      </select></label>
      {mode === 'submit' && <label>申请上架范围<select aria-label="申请上架范围" value={targetScope} onChange={e => setTargetScope(e.target.value as typeof targetScope)}>
        <option value="enterprise_market">企业全局插件市场</option>
        <option value="workspace_only">仅当前企业工作区私有</option>
      </select></label>}
      <label>功能简介<input aria-label="功能简介" value={summary} onChange={e => setSummary(e.target.value)} placeholder="简述适用业务场景与权限需求" required /></label>
      <label>包内相对路径<input aria-label="包内相对路径" value={filePath} onChange={e => setFilePath(e.target.value)} required /></label>
      <label>清单或技能定义内容
        <textarea aria-label="清单或技能定义内容" rows={6} value={fileContent} onChange={e => setFileContent(e.target.value)} required />
      </label>
      {mode === 'import' && tenant && <label className="jx-tools">
        <input type="checkbox" checked={autoEnable} onChange={e => setAutoEnable(e.target.checked)} />导入后立即对当前企业空间启用
      </label>}

      <div className="jx-tools">
        <Button type="button" variant="outline" disabled={busy} icon={<ShieldCheck size={15} />}
          onClick={() => void run(async () => {
            const res = await scan({ expectedId: undefined, originBadge, files: buildFiles() })
            setReport(res)
          })}>执行 5 道安全扫描</Button>
      </div>

      {report && <ScanReportBox report={report} />}
      {error && <p role="alert">{error}</p>}

      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={busy || report?.passed === false} onClick={() => void run(async () => {
          if (mode === 'import' && submitImport) {
            await submitImport({
              id: slug,
              displayName,
              version,
              primaryKind,
              originBadge,
              summary,
              autoEnableForTenant: autoEnable,
              files: buildFiles(),
            })
          } else if (submitApplication) {
            await submitApplication({
              packageId: slug,
              displayName,
              version,
              primaryKind,
              originBadge,
              targetScope,
              summary,
              files: buildFiles(),
            })
          }
          close()
        })}>{busy ? '正在提交…' : mode === 'import' ? '通过核验并上架' : '提交审核申请'}</Button>
      </div>
    </div>
  </Modal>
}

function DeliveryPolicyModal({ pkg, organizations, roles, close, onError, save }: {
  pkg: MarketplacePackage
  tenant: string
  organizations: Organization[]
  roles: Role[]
  close(): void
  onError(error: unknown): void
  save(input: Parameters<OperationsApi['saveTenantPluginPolicy']>[2]): Promise<void>
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const { busy, error, run } = useAction(onError)
  const current = pkg.tenantPolicy
  const [enabled, setEnabled] = useState(pkg.isBuiltin || (current?.enabled ?? true))
  const [deliveryMode, setDeliveryMode] = useState<'mandatory_push' | 'catalog_optional'>(
    pkg.isBuiltin ? 'mandatory_push' : (current?.deliveryMode ?? 'catalog_optional'),
  )
  const [pinnedVersion, setPinnedVersion] = useState(current?.pinnedVersion ?? '')
  const [scopeMode, setScopeMode] = useState<'all_members' | 'scoped'>(
    pkg.isBuiltin ? 'all_members' : (current?.scopeMode ?? 'all_members'),
  )
  const [allowedOrgs, setAllowedOrgs] = useState<string[]>(current?.allowedOrgIds ?? [])
  const [includeSubOrgs, setIncludeSubOrgs] = useState(current?.includeSubOrgs ?? true)
  const [allowedRoles, setAllowedRoles] = useState<string[]>(current?.allowedRoleIds ?? [])

  return <Modal open={active} title={'配置工作区分发策略 · ' + pkg.displayName} closeLabel="关闭"
    onClose={() => { if (!busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form">
      {pkg.isBuiltin && <p className="jx-muted"><Boxes size={14} aria-hidden /> 系统内置核心能力默认对全体成员强制预装，不支持停用或缩减可见范围。</p>}

      <label className="jx-tools">
        <input type="checkbox" checked={enabled} disabled={pkg.isBuiltin} onChange={e => setEnabled(e.target.checked)} />
        在当前企业工作区启用该插件
      </label>

      <label>工作区分发方式<select aria-label="工作区分发方式" value={deliveryMode} disabled={pkg.isBuiltin}
        onChange={e => setDeliveryMode(e.target.value as typeof deliveryMode)}>
        <option value="catalog_optional">目录可见（成员按需自助安装）</option>
        <option value="mandatory_push">强制推送预装（工作区默认注入且不可卸载）</option>
      </select></label>

      <label>版本锁定策略<select aria-label="版本锁定策略" value={pinnedVersion} onChange={e => setPinnedVersion(e.target.value)}>
        <option value="">跟随最新已审版本 ({pkg.latestVersion})</option>
        {pkg.versions.map(v => <option key={v} value={v}>锁定版本 {v}</option>)}
      </select></label>

      <label>可见成员范围<select aria-label="可见成员范围" value={scopeMode} disabled={pkg.isBuiltin}
        onChange={e => setScopeMode(e.target.value as typeof scopeMode)}>
        <option value="all_members">当前企业空间全体在任成员</option>
        <option value="scoped">仅限指定组织部门或 RBAC 角色成员</option>
      </select></label>

      {scopeMode === 'scoped' && !pkg.isBuiltin && <>
        {organizations.length > 0
          ? <CheckList
              label="授权组织部门"
              items={organizations.map(o => ({ id: o.id, name: o.name }))}
              values={allowedOrgs}
              change={setAllowedOrgs}
            />
          : <p className="jx-muted">当前空间暂无组织节点</p>}
        <label className="jx-tools">
          <input type="checkbox" checked={includeSubOrgs} onChange={e => setIncludeSubOrgs(e.target.checked)} />
          自动覆盖所选组织的全部下级子部门
        </label>
        {roles.length > 0 && <CheckList
          label="授权角色（满足任一组织或角色即对该成员可见）"
          items={roles.map(r => ({ id: r.id, name: r.name }))}
          values={allowedRoles}
          change={setAllowedRoles}
        />}
      </>}

      {error && <p role="alert">{error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>取消</Button>
        {!pkg.isBuiltin && <Button type="button" variant="primary" disabled={busy} onClick={() => void run(async () => {
          await save({
            enabled,
            deliveryMode,
            pinnedVersion: pinnedVersion || null,
            scopeMode,
            allowedOrgIds: scopeMode === 'scoped' ? allowedOrgs : [],
            includeSubOrgs,
            allowedRoleIds: scopeMode === 'scoped' ? allowedRoles : [],
            expectedRevision: current?.revision ?? 0,
          })
          close()
        })}>{busy ? '正在保存…' : '保存分发策略'}</Button>}
      </div>
    </div>
  </Modal>
}
