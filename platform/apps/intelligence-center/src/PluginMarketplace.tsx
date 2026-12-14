import { useContext, useId, useMemo, useState, type CSSProperties } from 'react'
import { Button, Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AlignJustify, CheckCircle2, ChevronDown, ChevronRight, FileClock, Globe2,
  Layers, Link2, PanelLeftOpen, Plus, RefreshCw, Search, ShieldCheck,
  Sparkles, Upload, UsersRound, X,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  MarketplaceKind, MarketplacePackage, MarketplaceSubmission, McpService, OperationsApi,
} from '@jx/console-workbench'
import {
  AddMarketplaceModal, CreatePluginModal, CustomConnectorModal,
  PluginSettingsModal, SubmissionReviewModal, UploadPluginModal,
} from './PluginCenterModals'
import {
  getCategoryDef, PLUGIN_CATEGORIES, resolveEffectiveCategory,
  resolveEffectiveTags, resolvePublisherLabel, TAXONOMY_BROWSE_GROUPS,
} from './plugin-taxonomy'
import {
  Badge, EmptyBox, formatDate, ReadStatus, renderMenuIcon, required,
  SelectBox, SpacePicker, useAction, useRead, useSpace, WorkbenchContext, Workspace,
} from '@jx/console-workbench'

type TreeSelection =
  | { kind: 'all' }
  | { kind: 'enabled' }
  | { kind: 'builtins' }
  | { kind: 'unlisted' }
  | { kind: 'submissions' }
  | { kind: 'category'; categoryId: string }
  | { kind: 'tag'; tag: string }

const kindLabels: Record<MarketplaceKind, string> = {
  connector: '连接器',
  skill: '技能',
  app: '应用',
}

function synthesizeStandaloneConnectorPackage(svc: McpService): MarketplacePackage {
  const cat = resolveEffectiveCategory({
    id: svc.id,
    connectorId: svc.id,
    displayName: svc.displayName,
    summary: svc.summary || svc.resourceUrl,
  })
  return {
    id: 'mcp-only:' + svc.id,
    sourceId: svc.origin === 'official' ? 'official' : 'enterprise-private',
    ownerTenantId: svc.ownerTenantId,
    primaryKind: 'connector',
    originBadge: svc.origin,
    displayName: svc.displayName,
    summary: svc.summary || svc.resourceUrl,
    description: svc.summary || svc.resourceUrl,
    brandColor: svc.origin === 'official' ? '#175CD3' : '#0F766E',
    connectorId: svc.id,
    isBuiltin: false,
    verified: svc.origin !== 'community',
    latestVersion: '1.0.0',
    status: 'listed',
    artifactDigest: svc.approvedSchemaDigest ?? 'sha256:managed-connector',
    trustLevel: svc.origin === 'official' ? 'verified_official' : 'verified_enterprise',
    surfaces: {
      skills: [],
      mcpServers: [svc.id],
      uiPages: [],
      permissions: [],
      egressDomains: [],
      sandboxOnlyScripts: svc.installKind === 'npx' || svc.installKind === 'uvx',
    },
    versions: ['1.0.0'],
    category: cat.id,
    tags: [...cat.defaultTags.slice(0, 2)],
    publisher: svc.origin === 'official' ? 'DSH Market' : '企业自建',
    tenantPolicy: {
      tenantId: '',
      packageId: 'mcp-only:' + svc.id,
      enabled: svc.tenantEnabled,
      deliveryMode: 'catalog_optional',
      pinnedVersion: null,
      scopeMode: 'all_members',
      allowedOrgIds: [],
      includeSubOrgs: true,
      allowedRoleIds: [],
      revision: svc.tenantRevision,
      updatedAt: svc.updatedAt,
    },
    revision: svc.revision,
    updatedAt: svc.updatedAt,
  }
}

function monogramOf(name: string): string {
  const clean = name.trim()
  if (!clean) return 'P'
  const latin = clean.match(/^[A-Za-z0-9]{1,2}/)?.[0]
  if (latin) return latin.toUpperCase()
  return Array.from(clean)[0]!.toUpperCase()
}

export function PluginMarketplace({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const kindSelectId = useId()
  const space = useSpace(api, onAccessError)
  const tenant = space.tenant || undefined
  const notificationSequence = useContext(WorkbenchContext)?.notificationSequence ?? 0
  const { busy: quickBusy, error: quickError, run: runQuick } = useAction(onAccessError)

  // JNPF 左侧分类栏状态（支持一键隐藏/展开、树内关键词检索与分组折叠）
  const [leftHidden, setLeftHidden] = useState(false)
  const [treeQuery, setTreeQuery] = useState('')
  const [closedGroups, setClosedGroups] = useState<string[]>(['system-group'])
  const [treeSelection, setTreeSelection] = useState<TreeSelection>({ kind: 'all' })

  // 右侧 JNPF 标准查询栏状态
  const [keyword, setKeyword] = useState('')
  const [kindFilter, setKindFilter] = useState<'all' | MarketplaceKind>('all')
  const [addMenuOpen, setAddMenuOpen] = useState(false)

  // 弹窗状态
  const [uploadOpen, setUploadOpen] = useState(false)
  const [connectorModal, setConnectorModal] = useState<{ open: boolean; editing?: McpService | null }>({ open: false })
  const [createModal, setCreateModal] = useState<{ open: boolean; mode: 'skill' | 'api'; editingApi?: McpService | null }>({
    open: false,
    mode: 'skill',
  })
  const [marketModalOpen, setMarketModalOpen] = useState(false)
  const [settingsPkgId, setSettingsPkgId] = useState<string | null>(null)
  const [reviewingSub, setReviewingSub] = useState<{ submission: MarketplaceSubmission; approve: boolean } | null>(null)

  const overview = useRead(
    JSON.stringify(['plugin-center-market', tenant ?? 'platform', notificationSequence]),
    signal => api.marketplace?.(tenant, signal),
    onAccessError,
  )
  const mcpDir = useRead(
    api.mcpServices ? JSON.stringify(['plugin-center-mcp', tenant ?? 'platform', notificationSequence]) : '',
    signal => api.mcpServices?.(tenant, signal),
    onAccessError,
  )
  const orgDir = useRead(
    tenant && settingsPkgId ? 'plugin-orgs:' + tenant : '',
    signal => tenant ? api.organizationDirectory?.(tenant, signal) : undefined,
    onAccessError,
  )
  const rbacDir = useRead(
    tenant && settingsPkgId ? 'plugin-rbac:' + tenant : '',
    signal => tenant ? api.rbac?.(tenant, signal) : undefined,
    onAccessError,
  )

  function refreshAll() {
    overview.refresh()
    mcpDir.refresh()
  }

  function toggleTreeGroup(groupId: string) {
    setClosedGroups(prev => prev.includes(groupId) ? prev.filter(g => g !== groupId) : [...prev, groupId])
  }

  const mcpById = useMemo(() => {
    const map = new Map<string, McpService>()
    for (const item of mcpDir.data?.items ?? []) map.set(item.id, item)
    return map
  }, [mcpDir.data])

  const allUnifiedPackages = useMemo(() => {
    const rawPackages = overview.data?.packages ?? []
    const boundConnectorIds = new Set<string>()
    for (const pkg of rawPackages) {
      if (pkg.connectorId) boundConnectorIds.add(pkg.connectorId)
      boundConnectorIds.add(pkg.id)
    }
    const merged: MarketplacePackage[] = [...rawPackages]
    for (const svc of mcpDir.data?.items ?? []) {
      if (!boundConnectorIds.has(svc.id)) {
        merged.push(synthesizeStandaloneConnectorPackage(svc))
      }
    }
    return merged
  }, [overview.data, mcpDir.data])

  const existingIds = useMemo(() => {
    const set = new Set<string>()
    for (const pkg of allUnifiedPackages) {
      set.add(pkg.id.replace(/^mcp-only:/, ''))
      if (pkg.connectorId) set.add(pkg.connectorId)
    }
    return set
  }, [allUnifiedPackages])

  const submissions = overview.data?.submissions ?? []
  const sources = overview.data?.sources ?? []
  const pendingSubmissions = submissions.filter(s => s.status === 'pending_review')

  const listedNonBuiltins = useMemo(
    () => allUnifiedPackages.filter(p => p.status === 'listed' && !p.isBuiltin),
    [allUnifiedPackages],
  )
  const builtinPackages = useMemo(
    () => allUnifiedPackages.filter(p => p.isBuiltin),
    [allUnifiedPackages],
  )
  const unlistedPackages = useMemo(
    () => allUnifiedPackages.filter(p => p.status !== 'listed'),
    [allUnifiedPackages],
  )

  const enabledNonBuiltinCount = useMemo(
    () => listedNonBuiltins.filter(pkg => {
      const linked = pkg.connectorId ? mcpById.get(pkg.connectorId) : undefined
      return Boolean(pkg.tenantPolicy?.enabled ?? linked?.tenantEnabled)
    }).length,
    [listedNonBuiltins, mcpById],
  )

  // 统计各分类与标签条目数供左侧分类树展示
  const taxonomyCounts = useMemo(() => {
    const byCat = new Map<string, number>()
    const byTag = new Map<string, number>()
    for (const pkg of listedNonBuiltins) {
      const catId = resolveEffectiveCategory(pkg).id
      byCat.set(catId, (byCat.get(catId) ?? 0) + 1)
      for (const tag of resolveEffectiveTags(pkg)) {
        byTag.set(tag, (byTag.get(tag) ?? 0) + 1)
      }
    }
    return { byCat, byTag }
  }, [listedNonBuiltins])

  const q = keyword.trim().toLocaleLowerCase()
  const filteredPackages = useMemo(() => {
    const basePool = treeSelection.kind === 'builtins'
      ? builtinPackages
      : treeSelection.kind === 'unlisted'
        ? unlistedPackages
        : listedNonBuiltins

    return basePool.filter(pkg => {
      if (kindFilter !== 'all' && pkg.primaryKind !== kindFilter) return false

      if (treeSelection.kind === 'enabled') {
        const linked = pkg.connectorId ? mcpById.get(pkg.connectorId) : undefined
        if (!Boolean(pkg.tenantPolicy?.enabled ?? linked?.tenantEnabled)) return false
      } else if (treeSelection.kind === 'category') {
        if (resolveEffectiveCategory(pkg).id !== treeSelection.categoryId) return false
      } else if (treeSelection.kind === 'tag') {
        if (!resolveEffectiveTags(pkg).includes(treeSelection.tag)) return false
      }

      if (!q) return true
      const publisher = resolvePublisherLabel(pkg)
      const catLabel = resolveEffectiveCategory(pkg).label
      const tags = resolveEffectiveTags(pkg)
      return [
        pkg.id,
        pkg.displayName,
        pkg.summary,
        publisher,
        catLabel,
        ...tags,
        ...pkg.surfaces.skills,
        ...pkg.surfaces.mcpServers,
      ].some(token => token.toLocaleLowerCase().includes(q))
    })
  }, [builtinPackages, unlistedPackages, listedNonBuiltins, kindFilter, treeSelection, mcpById, q])

  const groupedSections = useMemo(() => {
    return PLUGIN_CATEGORIES.map(cat => ({
      category: cat,
      items: filteredPackages.filter(pkg => resolveEffectiveCategory(pkg).id === cat.id),
    })).filter(section => section.items.length > 0)
  }, [filteredPackages])

  const settingsPkg = useMemo(
    () => settingsPkgId ? allUnifiedPackages.find(p => p.id === settingsPkgId) ?? null : null,
    [allUnifiedPackages, settingsPkgId],
  )
  const settingsLinkedService = settingsPkg?.connectorId ? (mcpById.get(settingsPkg.connectorId) ?? null) : null

  const addMenuEntries: readonly MenuEntry[] = [
    { id: 'upload', label: '上传插件包', icon: <Upload size={15} /> },
    { id: 'connector', label: '添加自定义连接器', icon: <Link2 size={15} /> },
    { id: 'create', label: '创建技能或接口插件', icon: <Sparkles size={15} /> },
    { type: 'separator', id: 'add-sep' },
    { id: 'marketplace', label: '添加市场', icon: <Globe2 size={15} /> },
  ]

  const treeKw = treeQuery.trim().toLocaleLowerCase()
  const departmentGroup = TAXONOMY_BROWSE_GROUPS.find(g => g.id === 'department')!
  const industryGroup = TAXONOMY_BROWSE_GROUPS.find(g => g.id === 'industry')!

  const visibleCategories = PLUGIN_CATEGORIES.filter(cat =>
    !treeKw || cat.label.toLocaleLowerCase().includes(treeKw) || cat.description.toLocaleLowerCase().includes(treeKw),
  )
  const visibleDeptItems = departmentGroup.items.filter(item =>
    !treeKw || item.label.toLocaleLowerCase().includes(treeKw),
  )
  const visibleIndustryItems = industryGroup.items.filter(item =>
    !treeKw || item.label.toLocaleLowerCase().includes(treeKw),
  )

  const activeCrumbLabel = useMemo(() => {
    if (treeSelection.kind === 'enabled') return '本空间已启用'
    if (treeSelection.kind === 'builtins') return '系统内置能力'
    if (treeSelection.kind === 'unlisted') return '已隐藏条目'
    if (treeSelection.kind === 'submissions') return '待审核提交'
    if (treeSelection.kind === 'category') return getCategoryDef(treeSelection.categoryId).label
    if (treeSelection.kind === 'tag') return `标签 · ${treeSelection.tag}`
    return null
  }, [treeSelection])

  async function quickToggleEnable(pkg: MarketplacePackage) {
    if (!tenant) {
      setSettingsPkgId(pkg.id)
      return
    }
    const linked = pkg.connectorId ? mcpById.get(pkg.connectorId) : undefined
    const currentlyEnabled = Boolean(pkg.tenantPolicy?.enabled ?? linked?.tenantEnabled)
    await runQuick(async () => {
      if (pkg.id.startsWith('mcp-only:') && linked) {
        await required(api.setMcpTenantEnabled)(linked.id, tenant, {
          enabled: !currentlyEnabled,
          expectedRevision: linked.tenantRevision,
        })
      } else {
        await required(api.saveTenantPluginPolicy)(tenant, pkg.id, {
          enabled: !currentlyEnabled,
          deliveryMode: pkg.tenantPolicy?.deliveryMode ?? 'catalog_optional',
          scopeMode: pkg.tenantPolicy?.scopeMode ?? 'all_members',
          allowedOrgIds: pkg.tenantPolicy?.allowedOrgIds ? [...pkg.tenantPolicy.allowedOrgIds] : [],
          includeSubOrgs: pkg.tenantPolicy?.includeSubOrgs ?? true,
          allowedRoleIds: pkg.tenantPolicy?.allowedRoleIds ? [...pkg.tenantPolicy.allowedRoleIds] : [],
          expectedRevision: pkg.tenantPolicy?.revision ?? 0,
        })
      }
      refreshAll()
    })
  }

  function renderPluginCard(pkg: MarketplacePackage, sectionKey: string) {
    const linked = pkg.connectorId ? mcpById.get(pkg.connectorId) : undefined
    const isEnabled = pkg.isBuiltin || Boolean(pkg.tenantPolicy?.enabled ?? linked?.tenantEnabled)
    const publisher = resolvePublisherLabel(pkg)
    const tags = resolveEffectiveTags(pkg)
    const activeTagValue = treeSelection.kind === 'tag' ? treeSelection.tag : null

    return (
      <article key={`${sectionKey}:${pkg.id}`} className="jx-plugin-row-card" data-enabled={isEnabled || undefined}>
        <button
          type="button"
          className="jx-plugin-brand-tile"
          style={{ background: pkg.brandColor || '#175CD3' }}
          aria-hidden
          tabIndex={-1}
          onClick={() => setSettingsPkgId(pkg.id)}
        >
          {monogramOf(pkg.displayName)}
        </button>

        <div className="jx-plugin-row-main">
          <div className="jx-plugin-row-title">
            <button
              type="button"
              className="jx-plugin-title-btn"
              onClick={() => setSettingsPkgId(pkg.id)}
            >
              {pkg.displayName}
            </button>
            {pkg.verified && <ShieldCheck size={14} className="jx-verified-icon" aria-label="已验证" />}
            {isEnabled && <span className="jx-plugin-state-pill" data-tone="green">{pkg.isBuiltin ? '内置' : '已启用'}</span>}
            {pkg.tenantPolicy?.enabled && pkg.tenantPolicy.scopeMode === 'scoped' && (
              <span className="jx-plugin-state-pill" data-tone="blue">指定范围</span>
            )}
            {linked?.reviewNeeded && (
              <span className="jx-plugin-state-pill" data-tone="amber">待核准工具</span>
            )}
            {pkg.status !== 'listed' && (
              <span className="jx-plugin-state-pill" data-tone="neutral">已隐藏</span>
            )}
          </div>

          <p className="jx-plugin-row-summary" title={pkg.summary}>{pkg.summary}</p>

          <div className="jx-plugin-row-meta">
            <span className="jx-plugin-attribution">
              {kindLabels[pkg.primaryKind]} · 来自 {publisher}
            </span>
            {tags.slice(0, 3).map(tag => (
              <button
                key={tag}
                type="button"
                className="jx-plugin-mini-tag"
                data-active={activeTagValue === tag || undefined}
                onClick={() => setTreeSelection(
                  activeTagValue === tag ? { kind: 'all' } : { kind: 'tag', tag },
                )}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        <div className="jx-plugin-row-actions">
          {tenant && !pkg.isBuiltin && !isEnabled && (
            <Button
              size="sm"
              variant="primary"
              type="button"
              disabled={quickBusy}
              aria-label={`启用 ${pkg.displayName}`}
              onClick={() => void quickToggleEnable(pkg)}
            >
              启用
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            type="button"
            aria-label={`设置 ${pkg.displayName}`}
            onClick={() => setSettingsPkgId(pkg.id)}
          >
            设置
          </Button>
        </div>
      </article>
    )
  }

  return (
    <Workspace title="插件中心">
      <div className="jx-directory-split jx-plugin-jnpf-split">
        {/* ── JNPF 标准左侧可隐藏分类树 ── */}
        {!leftHidden && (
          <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="插件分类">
            <header className="jx-tree-header">
              <strong>插件分类</strong>
              <button
                type="button"
                className="jx-tree-header-btn"
                aria-label="隐藏左侧分类"
                title="隐藏左侧分类"
                onClick={() => setLeftHidden(true)}
              >
                <AlignJustify size={15} />
              </button>
            </header>

            <div className="jx-plugin-tree-search">
              <input
                type="search"
                aria-label="搜索插件分类"
                placeholder="请输入关键词"
                value={treeQuery}
                onChange={e => setTreeQuery(e.target.value)}
              />
              <Search size={14} aria-hidden />
            </div>

            <ul className="jx-org-tree-list jx-plugin-tree-list" aria-label="插件分类树">
              {!treeKw && (
                <>
                  <li>
                    <div className="jx-tree-row" data-selected={treeSelection.kind === 'all' || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                      <span className="jx-tree-expander" aria-hidden />
                      <button
                        type="button"
                        className="jx-tree-item"
                        aria-pressed={treeSelection.kind === 'all'}
                        onClick={() => setTreeSelection({ kind: 'all' })}
                      >
                        <span className="jx-tree-node-icon" aria-hidden><Layers size={14} /></span>
                        <span className="jx-tree-node-name">全部插件</span>
                        <span className="jx-plugin-tree-count">{listedNonBuiltins.length}</span>
                      </button>
                    </div>
                  </li>
                  <li>
                    <div className="jx-tree-row" data-selected={treeSelection.kind === 'enabled' || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                      <span className="jx-tree-expander" aria-hidden />
                      <button
                        type="button"
                        className="jx-tree-item"
                        aria-pressed={treeSelection.kind === 'enabled'}
                        onClick={() => setTreeSelection({ kind: 'enabled' })}
                      >
                        <span className="jx-tree-node-icon" aria-hidden><CheckCircle2 size={14} /></span>
                        <span className="jx-tree-node-name">本空间已启用</span>
                        <span className="jx-plugin-tree-count">{enabledNonBuiltinCount}</span>
                      </button>
                    </div>
                  </li>
                  {submissions.length > 0 && (
                    <li>
                      <div className="jx-tree-row" data-selected={treeSelection.kind === 'submissions' || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-pressed={treeSelection.kind === 'submissions'}
                          onClick={() => setTreeSelection({ kind: 'submissions' })}
                        >
                          <span className="jx-tree-node-icon" aria-hidden><FileClock size={14} /></span>
                          <span className="jx-tree-node-name">提交与审核</span>
                          <Badge tone={pendingSubmissions.length > 0 ? 'amber' : 'neutral'}>
                            {pendingSubmissions.length || submissions.length}
                          </Badge>
                        </button>
                      </div>
                    </li>
                  )}
                </>
              )}

              {/* 分组 1：业务与主题分类 */}
              {visibleCategories.length > 0 && (
                <li>
                  <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                    <button
                      type="button"
                      className="jx-tree-expander"
                      aria-label={closedGroups.includes('topic-group') ? '展开 业务分类' : '收起 业务分类'}
                      aria-expanded={!closedGroups.includes('topic-group')}
                      onClick={() => toggleTreeGroup('topic-group')}
                    >
                      {closedGroups.includes('topic-group') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <button type="button" className="jx-tree-item jx-plugin-tree-group-btn" onClick={() => toggleTreeGroup('topic-group')}>
                      <span className="jx-tree-node-name">业务分类</span>
                    </button>
                  </div>
                  {(!closedGroups.includes('topic-group') || Boolean(treeKw)) && (
                    <ul>
                      {visibleCategories.map(cat => {
                        const active = treeSelection.kind === 'category' && treeSelection.categoryId === cat.id
                        const count = taxonomyCounts.byCat.get(cat.id) ?? 0
                        return (
                          <li key={cat.id}>
                            <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                              <span className="jx-tree-expander" aria-hidden />
                              <button
                                type="button"
                                className="jx-tree-item"
                                aria-pressed={active}
                                onClick={() => setTreeSelection(active ? { kind: 'all' } : { kind: 'category', categoryId: cat.id })}
                              >
                                <span className="jx-tree-node-icon" aria-hidden>{renderMenuIcon(cat.icon, 14)}</span>
                                <span className="jx-tree-node-name">{cat.label}</span>
                                {count > 0 && <span className="jx-plugin-tree-count">{count}</span>}
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </li>
              )}

              {/* 分组 2：部门标签 */}
              {visibleDeptItems.length > 0 && (
                <li>
                  <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                    <button
                      type="button"
                      className="jx-tree-expander"
                      aria-label={closedGroups.includes('dept-group') ? '展开 部门场景' : '收起 部门场景'}
                      aria-expanded={!closedGroups.includes('dept-group')}
                      onClick={() => toggleTreeGroup('dept-group')}
                    >
                      {closedGroups.includes('dept-group') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <button type="button" className="jx-tree-item jx-plugin-tree-group-btn" onClick={() => toggleTreeGroup('dept-group')}>
                      <span className="jx-tree-node-name">部门场景</span>
                    </button>
                  </div>
                  {(!closedGroups.includes('dept-group') || Boolean(treeKw)) && (
                    <ul>
                      {visibleDeptItems.map(item => {
                        const active = treeSelection.kind === 'tag' && treeSelection.tag === item.target
                        const count = taxonomyCounts.byTag.get(item.target) ?? 0
                        return (
                          <li key={item.id}>
                            <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                              <span className="jx-tree-expander" aria-hidden />
                              <button
                                type="button"
                                className="jx-tree-item"
                                aria-pressed={active}
                                onClick={() => setTreeSelection(active ? { kind: 'all' } : { kind: 'tag', tag: item.target })}
                              >
                                <span className="jx-tree-node-icon" aria-hidden>{renderMenuIcon(item.icon, 14)}</span>
                                <span className="jx-tree-node-name">{item.label}</span>
                                {count > 0 && <span className="jx-plugin-tree-count">{count}</span>}
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </li>
              )}

              {/* 分组 3：行业领域 */}
              {visibleIndustryItems.length > 0 && (
                <li>
                  <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                    <button
                      type="button"
                      className="jx-tree-expander"
                      aria-label={closedGroups.includes('ind-group') ? '展开 行业领域' : '收起 行业领域'}
                      aria-expanded={!closedGroups.includes('ind-group')}
                      onClick={() => toggleTreeGroup('ind-group')}
                    >
                      {closedGroups.includes('ind-group') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <button type="button" className="jx-tree-item jx-plugin-tree-group-btn" onClick={() => toggleTreeGroup('ind-group')}>
                      <span className="jx-tree-node-name">行业领域</span>
                    </button>
                  </div>
                  {(!closedGroups.includes('ind-group') || Boolean(treeKw)) && (
                    <ul>
                      {visibleIndustryItems.map(item => {
                        const active = item.filterType === 'category'
                          ? (treeSelection.kind === 'category' && treeSelection.categoryId === item.target)
                          : (treeSelection.kind === 'tag' && treeSelection.tag === item.target)
                        const count = item.filterType === 'category'
                          ? (taxonomyCounts.byCat.get(item.target) ?? 0)
                          : (taxonomyCounts.byTag.get(item.target) ?? 0)
                        return (
                          <li key={item.id}>
                            <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                              <span className="jx-tree-expander" aria-hidden />
                              <button
                                type="button"
                                className="jx-tree-item"
                                aria-pressed={active}
                                onClick={() => {
                                  if (active) setTreeSelection({ kind: 'all' })
                                  else if (item.filterType === 'category') setTreeSelection({ kind: 'category', categoryId: item.target })
                                  else setTreeSelection({ kind: 'tag', tag: item.target })
                                }}
                              >
                                <span className="jx-tree-node-icon" aria-hidden>{renderMenuIcon(item.icon, 14)}</span>
                                <span className="jx-tree-node-name">{item.label}</span>
                                {count > 0 && <span className="jx-plugin-tree-count">{count}</span>}
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </li>
              )}

              {/* 分组 4：系统内置与隐藏项 */}
              {!treeKw && (builtinPackages.length > 0 || unlistedPackages.length > 0) && (
                <li>
                  <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                    <button
                      type="button"
                      className="jx-tree-expander"
                      aria-label={closedGroups.includes('system-group') ? '展开 系统与归档' : '收起 系统与归档'}
                      aria-expanded={!closedGroups.includes('system-group')}
                      onClick={() => toggleTreeGroup('system-group')}
                    >
                      {closedGroups.includes('system-group') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <button type="button" className="jx-tree-item jx-plugin-tree-group-btn" onClick={() => toggleTreeGroup('system-group')}>
                      <span className="jx-tree-node-name">系统与归档</span>
                    </button>
                  </div>
                  {!closedGroups.includes('system-group') && (
                    <ul>
                      {builtinPackages.length > 0 && (
                        <li>
                          <div className="jx-tree-row" data-selected={treeSelection.kind === 'builtins' || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                            <span className="jx-tree-expander" aria-hidden />
                            <button
                              type="button"
                              className="jx-tree-item"
                              aria-pressed={treeSelection.kind === 'builtins'}
                              onClick={() => setTreeSelection({ kind: 'builtins' })}
                            >
                              <span className="jx-tree-node-name">系统内置能力</span>
                              <span className="jx-plugin-tree-count">{builtinPackages.length}</span>
                            </button>
                          </div>
                        </li>
                      )}
                      {unlistedPackages.length > 0 && (
                        <li>
                          <div className="jx-tree-row" data-selected={treeSelection.kind === 'unlisted' || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                            <span className="jx-tree-expander" aria-hidden />
                            <button
                              type="button"
                              className="jx-tree-item"
                              aria-pressed={treeSelection.kind === 'unlisted'}
                              onClick={() => setTreeSelection({ kind: 'unlisted' })}
                            >
                              <span className="jx-tree-node-name">已隐藏插件</span>
                              <span className="jx-plugin-tree-count">{unlistedPackages.length}</span>
                            </button>
                          </div>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              )}
            </ul>
          </aside>
        )}

        {/* ── JNPF 标准右侧主工作台（顶部查询栏 + 动作工具栏 + 清爽内容区） ── */}
        <section className="jx-work-center" aria-label="插件目录">
          <form
            className="jx-work-toolbar jx-search-header"
            onSubmit={e => e.preventDefault()}
            onReset={() => {
              setKeyword('')
              setKindFilter('all')
              setTreeSelection({ kind: 'all' })
            }}
          >
            {leftHidden && (
              <button
                type="button"
                className="jx-plugin-expand-tree-btn"
                aria-label="展开左侧分类"
                title="展开左侧分类"
                onClick={() => setLeftHidden(false)}
              >
                <PanelLeftOpen size={15} />
                <span>分类</span>
              </button>
            )}

            <label>
              关键词
              <input
                aria-label="搜索插件"
                value={keyword}
                onChange={e => setKeyword(e.target.value)}
                placeholder="请输入名称、标识或标签"
              />
            </label>

            <div className="jx-inline-select-field">
              <label htmlFor={kindSelectId}>类型</label>
              <SelectBox
                id={kindSelectId}
                compact
                value={kindFilter}
                change={val => setKindFilter((val || 'all') as 'all' | MarketplaceKind)}
                items={[
                  { id: 'all', name: '全部' },
                  { id: 'connector', name: '连接器' },
                  { id: 'skill', name: '技能' },
                  { id: 'app', name: '应用' },
                ]}
              />
            </div>

            {(!space.locked || space.items.length > 1) && (
              <SpacePicker
                items={space.items}
                tenant={space.tenant}
                change={space.select}
                disabled={space.locked}
              />
            )}

            <Button type="submit" variant="primary" size="sm">查询</Button>
            <Button type="reset" variant="outline" size="sm">重置</Button>
          </form>

          <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
            <div className="jx-tools">
              <Menu
                open={addMenuOpen}
                portal
                autoFocus
                align="start"
                anchor={
                  <Button
                    variant="primary"
                    size="sm"
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={addMenuOpen}
                    icon={<Plus size={14} />}
                    onClick={() => setAddMenuOpen(v => !v)}
                  >
                    添加 <ChevronDown size={13} />
                  </Button>
                }
                items={addMenuEntries}
                onClose={() => setAddMenuOpen(false)}
                onSelect={id => {
                  setAddMenuOpen(false)
                  if (id === 'upload') setUploadOpen(true)
                  if (id === 'connector') setConnectorModal({ open: true, editing: null })
                  if (id === 'create') setCreateModal({ open: true, mode: 'skill', editingApi: null })
                  if (id === 'marketplace') setMarketModalOpen(true)
                }}
              />

              {activeCrumbLabel ? (
                <span className="jx-plugin-tag-chip" data-active="true">
                  {activeCrumbLabel}
                  <button type="button" aria-label="清除分类筛选" onClick={() => setTreeSelection({ kind: 'all' })}>
                    <X size={11} />
                  </button>
                </span>
              ) : builtinPackages.length > 0 ? (
                <span className="jx-muted" style={{ marginInlineStart: 4 }}>
                  已默认内置：{builtinPackages.map(b => b.displayName).join('、')}
                </span>
              ) : null}
            </div>

            <div className="jx-tools">
              {submissions.length > 0 && treeSelection.kind !== 'submissions' && (
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() => setTreeSelection({ kind: 'submissions' })}
                >
                  待审核 ({pendingSubmissions.length})
                </Button>
              )}
              {tenant && (
                <Button
                  size="sm"
                  variant="ghost"
                  type="button"
                  icon={<UsersRound size={14} />}
                  onClick={() => navigate('connectors')}
                >
                  成员授权与用量
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                type="button"
                aria-label="刷新插件列表"
                title="刷新"
                icon={<RefreshCw size={14} />}
                onClick={refreshAll}
              />
            </div>
          </div>

          {quickError && <div className="jx-work-status" role="alert">{quickError}</div>}
          <ReadStatus state={overview} />

          <div className="jx-plugin-catalog-scroll">
            {treeSelection.kind === 'submissions' ? (
              <div className="jx-submission-list" role="region" aria-label="插件提交审核列表">
                {submissions.length === 0 ? (
                  <EmptyBox label="暂无插件提交记录" />
                ) : (
                  submissions.map(sub => (
                    <article key={sub.id} className="jx-submission-card">
                      <div className="jx-submission-main">
                        <div className="jx-plugin-row-title">
                          <strong>{sub.displayName}</strong>
                          <code>{sub.packageId}@{sub.version}</code>
                          <Badge tone={sub.status === 'approved' ? 'green' : sub.status === 'rejected' ? 'red' : 'amber'}>
                            {sub.status === 'approved' ? '已批准上架' : sub.status === 'rejected' ? '已驳回' : '待审核'}
                          </Badge>
                          <Badge tone="neutral">{getCategoryDef(sub.category).label}</Badge>
                        </div>
                        <p>{sub.summary}</p>
                        <small style={{ color: 'var(--jx-muted)' }}>
                          提交人：{sub.submitterName} · {formatDate(sub.createdAt)} · 范围：{sub.targetScope === 'workspace_only' ? '当前工作空间私有' : '企业全局目录'}
                        </small>
                      </div>
                      {sub.status === 'pending_review' && (
                        <div className="jx-tools">
                          <Button size="sm" variant="primary" type="button" onClick={() => setReviewingSub({ submission: sub, approve: true })}>
                            批准上架
                          </Button>
                          <Button size="sm" variant="outline" type="button" onClick={() => setReviewingSub({ submission: sub, approve: false })}>
                            驳回
                          </Button>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            ) : treeSelection.kind === 'all' ? (
              groupedSections.length > 0 ? (
                <div className="jx-plugin-flat-sections">
                  {groupedSections.map(({ category, items }) => (
                    <section key={category.id} className="jx-plugin-flat-group" aria-label={`分类：${category.label}`}>
                      <header className="jx-plugin-flat-group-head">
                        <span className="jx-plugin-flat-group-icon" aria-hidden>{renderMenuIcon(category.icon, 15)}</span>
                        <h3>{category.label}</h3>
                        <span className="jx-plugin-cat-count">{items.length}</span>
                        <small>{category.description}</small>
                      </header>
                      <div className="jx-plugin-grid">
                        {items.map(pkg => renderPluginCard(pkg, category.id))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : !overview.pending ? (
                <EmptyBox label={q ? '未找到匹配的插件，可点击「重置」或从「添加 -> 添加市场」浏览 DSH Market 精选插件' : '暂无数据'} />
              ) : null
            ) : filteredPackages.length > 0 ? (
              <div className="jx-plugin-grid">
                {filteredPackages.map(pkg => renderPluginCard(pkg, 'filtered'))}
              </div>
            ) : !overview.pending ? (
              <EmptyBox
                label={
                  treeSelection.kind === 'enabled'
                    ? '当前空间尚未开通业务插件，可切换至左侧分类启用或点击「+ 添加」上架 Notion 等服务'
                    : '当前分类下暂无插件，可点击「+ 添加 -> 添加市场」从 DSH Market 一键上架'
                }
              />
            ) : null}
          </div>
        </section>
      </div>

      {uploadOpen && (
        <UploadPluginModal
          api={api}
          hasTenant={Boolean(tenant)}
          close={() => setUploadOpen(false)}
          onError={onAccessError}
          onSaved={refreshAll}
        />
      )}

      {connectorModal.open && (
        <CustomConnectorModal
          api={api}
          hasTenant={Boolean(tenant)}
          editingService={connectorModal.editing}
          close={() => setConnectorModal({ open: false, editing: null })}
          onError={onAccessError}
          onSaved={refreshAll}
        />
      )}

      {createModal.open && (
        <CreatePluginModal
          api={api}
          hasTenant={Boolean(tenant)}
          initialMode={createModal.mode}
          editingApiService={createModal.editingApi}
          close={() => setCreateModal({ open: false, mode: 'skill', editingApi: null })}
          onError={onAccessError}
          onSaved={refreshAll}
        />
      )}

      {marketModalOpen && (
        <AddMarketplaceModal
          api={api}
          hasTenant={Boolean(tenant)}
          sources={sources}
          existingIds={existingIds}
          close={() => setMarketModalOpen(false)}
          onError={onAccessError}
          onSaved={refreshAll}
        />
      )}

      {settingsPkg && (
        <PluginSettingsModal
          api={api}
          tenant={tenant}
          pkg={settingsPkg}
          linkedService={settingsLinkedService}
          organizations={orgDir.data?.organizations ?? []}
          roles={rbacDir.data?.roles ?? []}
          close={() => setSettingsPkgId(null)}
          onError={onAccessError}
          onSaved={refreshAll}
          onEditConnector={service => {
            setSettingsPkgId(null)
            if (service.installKind === 'api_to_mcp') {
              setCreateModal({ open: true, mode: 'api', editingApi: service })
            } else {
              setConnectorModal({ open: true, editing: service })
            }
          }}
        />
      )}

      {reviewingSub && (
        <SubmissionReviewModal
          api={api}
          submissionId={reviewingSub.submission.id}
          displayName={reviewingSub.submission.displayName}
          approve={reviewingSub.approve}
          close={() => setReviewingSub(null)}
          onError={onAccessError}
          onSaved={refreshAll}
        />
      )}
    </Workspace>
  )
}
