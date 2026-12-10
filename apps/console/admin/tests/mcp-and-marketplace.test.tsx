// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import {
  createApi, type EnterpriseSpace, type MarketplaceOverview, type MarketplacePackage,
  type MarketplaceScanReport, type McpProbeResult, type McpService, type OperationsApi,
  type OrganizationDirectory, type RbacDirectory,
} from '../src/api'
import { createConsoleHost } from '../src/host'

const now = '2026-12-10T04:00:00Z'
const space: EnterpriseSpace = {
  tenantId: 'tenant-mfg',
  code: 'mfg',
  name: '智造企业空间',
  status: 'active',
  memberCount: 24,
  pendingApprovalCount: 0,
  createdAt: now,
}

const orgDirectory: OrganizationDirectory = {
  organizations: [
    { id: 'org-root', parentId: null, code: 'root', orgType: 'company', name: '匠心智造总部', status: 'active', sortOrder: 0, depth: 0, leaderMembershipId: null, leaderName: null },
    { id: 'org-mfg', parentId: 'org-root', code: 'mfg', orgType: 'dept', name: '制造工程部', status: 'active', sortOrder: 1, depth: 1, leaderMembershipId: null, leaderName: null },
  ],
  positions: [],
  groups: [],
}

const rbacDirectory: RbacDirectory = {
  roles: [
    { id: 'role-qa', code: 'role.qa', name: '质量审核角色', category: 'user', isSystem: false, dataScope: 'dept', menuIds: [], actionCodes: [], bindings: [] },
  ],
  identities: [],
}

const seedMcp: McpService = {
  id: 'mes-workorder',
  displayName: 'MES 工单协同服务',
  summary: '提供车间工单查询与设备交互卡片',
  origin: 'enterprise',
  sourceKind: 'managed',
  ownerTenantId: space.tenantId,
  resourceUrl: 'https://mes.enterprise.internal/mcp',
  authMode: 'static_credential',
  credentialHeader: 'X-Mes-Token',
  credentialPrefix: 'Token ',
  hasSecret: true,
  oauth: null,
  allowedInternalIps: ['10.20.30.15'],
  mcpAppsPolicy: { allowedDomains: [], allowedFrameDomains: [], allowedBaseUriDomains: [] },
  approvedSnapshotId: null,
  approvedSchemaDigest: null,
  latestProbeDigest: null,
  latestProbeStatus: 'unprobed',
  latestProbedAt: null,
  reviewNeeded: false,
  hasUi: true,
  tools: [],
  uiResources: [],
  tenantEnabled: false,
  tenantRevision: 0,
  connectedMembers: 0,
  revision: 1,
  updatedAt: now,
}

const builtinPkg: MarketplacePackage = {
  id: 'pending-confirmations',
  sourceId: 'official',
  ownerTenantId: null,
  primaryKind: 'app',
  originBadge: 'official',
  displayName: '待确认事项',
  summary: '内置确认队列宿主应用',
  description: '内置确认队列宿主应用',
  brandColor: '#D97706',
  connectorId: null,
  isBuiltin: true,
  verified: true,
  latestVersion: '1.0.0',
  status: 'listed',
  artifactDigest: 'sha256:11112222333344445555666677778888',
  trustLevel: 'verified_official',
  surfaces: { skills: [], mcpServers: [], uiPages: ['pending-confirmations'], permissions: ['ui:workbench'], egressDomains: [], sandboxOnlyScripts: false },
  versions: ['1.0.0'],
  tenantPolicy: {
    tenantId: space.tenantId,
    packageId: 'pending-confirmations',
    enabled: true,
    deliveryMode: 'mandatory_push',
    pinnedVersion: null,
    scopeMode: 'all_members',
    allowedOrgIds: [],
    includeSubOrgs: true,
    allowedRoleIds: [],
    revision: 0,
    updatedAt: null,
  },
  revision: 1,
  updatedAt: now,
}

const workbenchPkg: MarketplacePackage = {
  id: 'enterprise-workbench',
  sourceId: 'enterprise-private',
  ownerTenantId: null,
  primaryKind: 'app',
  originBadge: 'enterprise',
  displayName: '设备台账',
  summary: '产线设备台账与点检工单应用',
  description: '产线设备台账与点检工单应用',
  brandColor: '#0D9488',
  connectorId: null,
  isBuiltin: false,
  verified: true,
  latestVersion: '1.1.0',
  status: 'listed',
  artifactDigest: 'sha256:aaaabbbbccccddddeeeeffff00001111',
  trustLevel: 'verified_enterprise',
  surfaces: { skills: ['equipment-inspect'], mcpServers: [], uiPages: ['equipment-ledger'], permissions: ['ui:workbench'], egressDomains: [], sandboxOnlyScripts: false },
  versions: ['1.1.0', '1.0.0'],
  tenantPolicy: null,
  revision: 2,
  updatedAt: now,
}

const scanReport: MarketplaceScanReport = {
  passed: true,
  artifactDigest: 'sha256:99887766554433221100aabbccddeeff',
  detectedId: 'process-sop-assistant',
  detectedName: 'process-sop-assistant',
  detectedVersion: '1.0.0',
  detectedDescription: '核对产线标准工序参数与质量记录',
  surfaces: { skills: ['process-sop-assistant'], mcpServers: [], uiPages: [], permissions: [], egressDomains: [], sandboxOnlyScripts: false },
  gates: [
    { gate: 'structure_and_symlinks', title: '包体结构与软链边界', passed: true, details: ['零符号链接与路径穿越'] },
    { gate: 'manifest_and_frontmatter', title: '清单与技能元数据契约', passed: true, details: ['Frontmatter 契约合规'] },
    { gate: 'secrets_and_code_boundary', title: '凭据零泄露与代码边界', passed: true, details: ['无硬编码凭据'] },
    { gate: 'permissions_and_egress', title: '反向权限与外联域名核验', passed: true, details: ['权限边界清晰'] },
    { gate: 'immutable_digest', title: '不可变制品 SHA-256 锁定', passed: true, details: ['摘要已锁定'] },
  ],
  errors: [],
  warnings: [],
}

const disposeHosts: (() => void)[] = []

beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('EventSource', undefined)
})

afterEach(() => {
  cleanup()
  for (const dispose of disposeHosts.splice(0)) dispose()
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function mount(route: string, operations: Partial<OperationsApi>) {
  history.replaceState(null, '', '/admin/' + route)
  const api = {
    ...createApi(),
    session: async () => ({ subject: 'admin-1', displayName: '智造管理员', kind: 'user', tenantId: space.tenantId, membershipId: 'mem-1' }),
    enterprise: undefined,
    catalog: async () => ({ models: [], upstreams: [] }),
    integrations: async () => ({ revision: 0, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null } }),
    operations: {
      spaces: async () => ({ items: [space] }),
      ...operations,
    },
  } as ReturnType<typeof createApi>
  const host = await createConsoleHost(api)
  disposeHosts.push(() => host.dispose())
  render(<App host={host} api={api} />)
  await screen.findByRole('tablist', { name: '工作区页签' })
  return { host, api }
}

it('MCP 服务工作台支持在线登记、实时探测、工具与 CSP 策略核准锁定以及空间启用切换', async () => {
  const user = userEvent.setup()
  let services: McpService[] = [seedMcp]

  const saveMcpService = vi.fn<OperationsApi['saveMcpService']>(async input => {
    const created: McpService = {
      ...seedMcp,
      id: input.id ?? 'qms-mcp',
      displayName: input.displayName,
      resourceUrl: input.resourceUrl,
      authMode: input.authMode,
      allowedInternalIps: input.allowedInternalIps ?? [],
      revision: 1,
    }
    services = [...services, created]
    return created
  })

  const probeResult: McpProbeResult = {
    connectorId: seedMcp.id,
    snapshotId: 'snap-1',
    schemaDigest: 'sha256:abcdef0123456789abcdef0123456789',
    approvedSchemaDigest: null,
    reviewNeeded: true,
    probeMode: 'live_rpc',
    addedTools: ['query_workorder'],
    removedTools: [],
    changedTools: [],
    tools: [
      {
        name: 'query_workorder',
        description: '查询实时车间工单',
        uiResourceUri: 'ui://mes/workorder-card.html',
        visibility: ['model', 'app'],
        modelEnabled: true,
        appAllowed: true,
        confirmRequired: false,
      },
    ],
    uiResources: [],
  }

  const probeMcpService = vi.fn<OperationsApi['probeMcpService']>(async () => probeResult)
  const saveMcpPolicy = vi.fn<OperationsApi['saveMcpPolicy']>(async (id, input) => {
    const updated: McpService = {
      ...seedMcp,
      id,
      approvedSnapshotId: input.snapshotId ?? 'snap-1',
      approvedSchemaDigest: probeResult.schemaDigest,
      reviewNeeded: false,
      tools: input.tools ?? [],
      mcpAppsPolicy: input.mcpAppsPolicy,
      revision: 2,
    }
    services = services.map(s => s.id === id ? updated : s)
    return updated
  })
  const setMcpTenantEnabled = vi.fn<OperationsApi['setMcpTenantEnabled']>(async (id, _tenantId, input) => {
    const updated = { ...services.find(s => s.id === id)!, tenantEnabled: input.enabled, tenantRevision: input.expectedRevision + 1 }
    services = services.map(s => s.id === id ? updated : s)
    return updated
  })

  await mount('?section=mcp-services', {
    mcpServices: async () => ({ items: services }),
    saveMcpService,
    probeMcpService,
    saveMcpPolicy,
    setMcpTenantEnabled,
  })

  await screen.findByText('MES 工单协同服务')
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  expect(nav.getByRole('link', { name: 'MCP 服务' })).toBeTruthy()
  expect(nav.getByRole('link', { name: '插件市场' })).toBeTruthy()

  // 1. 实时探测并核准锁定工具快照与 CSP 域名白名单
  await user.click(screen.getByRole('button', { name: '探测 MES 工单协同服务' }))
  expect(probeMcpService).toHaveBeenCalledWith('mes-workorder')

  const policyModal = within(await screen.findByRole('dialog', { name: /工具快照与界面安全策略/ }))
  expect(policyModal.getByText('query_workorder')).toBeTruthy()
  await user.click(policyModal.getByLabelText('高危人工确认'))
  await user.type(policyModal.getByLabelText('资源与连接源白名单'), 'https://cdn.enterprise.internal')
  await user.click(policyModal.getByRole('button', { name: '核准锁定快照与策略' }))

  expect(saveMcpPolicy).toHaveBeenCalledWith('mes-workorder', expect.objectContaining({
    snapshotId: 'snap-1',
    mcpAppsPolicy: {
      allowedDomains: ['https://cdn.enterprise.internal'],
      allowedFrameDomains: [],
      allowedBaseUriDomains: [],
    },
  }))
  expect(saveMcpPolicy.mock.calls[0]![1].tools?.[0]?.confirmRequired).toBe(true)

  // 2. 启用当前空间连接器
  await user.click(await screen.findByRole('button', { name: '启用 MES 工单协同服务' }))
  expect(setMcpTenantEnabled).toHaveBeenCalledWith('mes-workorder', space.tenantId, { enabled: true, expectedRevision: 0 })
  await screen.findByText('空间已启用')

  // 3. 在线登记新连接器
  await user.click(screen.getByRole('button', { name: '登记 MCP 服务' }))
  const regModal = within(await screen.findByRole('dialog', { name: '登记 MCP 服务' }))
  await user.type(regModal.getByLabelText(/连接器标识/), 'qms-inspection')
  await user.type(regModal.getByLabelText('服务显示名称'), 'QMS 质量检验连接器')
  await user.type(regModal.getByLabelText(/远端 Streamable HTTP 地址/), 'https://qms.enterprise.internal/mcp')
  await user.type(regModal.getByLabelText(/上游静态密钥/), 'top-secret-key')
  await user.type(regModal.getByLabelText(/内网单 IP 白名单/), '10.20.30.99')
  await user.click(regModal.getByRole('button', { name: '登记服务' }))

  expect(saveMcpService).toHaveBeenCalledWith(expect.objectContaining({
    id: 'qms-inspection',
    displayName: 'QMS 质量检验连接器',
    authMode: 'static_credential',
    allowedInternalIps: ['10.20.30.99'],
    syncToMarketplace: true,
  }), undefined)
  await screen.findByText('QMS 质量检验连接器')
})

it('插件市场工作台支持 5 道静态安全扫描导入、组织/角色范围分发配置以及提交申请审批', async () => {
  const user = userEvent.setup()
  let state: MarketplaceOverview = {
    packages: [builtinPkg, workbenchPkg],
    submissions: [
      {
        id: 'sub-1',
        tenantId: space.tenantId,
        submitterPersonId: 'person-9',
        submitterName: '车间工程师',
        packageId: 'cnc-fixture-guide',
        displayName: '夹具装夹校验技能',
        version: '1.0.0',
        primaryKind: 'skill',
        originBadge: 'enterprise',
        targetScope: 'workspace_only',
        summary: '核对夹具扭矩与定位基准',
        brandColor: '#4F46E5',
        connectorId: null,
        artifactDigest: 'sha256:5566778899aabbccddeeff0011223344',
        surfaces: { skills: ['cnc-fixture-guide'], mcpServers: [], uiPages: [], permissions: [], egressDomains: [], sandboxOnlyScripts: false },
        scanReport,
        status: 'pending_review',
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        createdAt: now,
      },
    ],
    sources: [
      {
        id: 'official',
        displayName: '官方签名市场',
        sourceType: 'official',
        location: 'https://registry.qian.internal/official',
        defaultTrustLevel: 'verified_official',
        enabled: true,
        publicKeys: ['ed25519:qian-root'],
        revision: 1,
        updatedAt: now,
      },
    ],
  }

  const scanMarketplacePackage = vi.fn<OperationsApi['scanMarketplacePackage']>(async () => scanReport)
  const importMarketplacePackage = vi.fn<OperationsApi['importMarketplacePackage']>(async input => {
    const imported: MarketplacePackage = {
      ...workbenchPkg,
      id: input.id ?? 'process-sop-assistant',
      displayName: input.displayName ?? '工序规程核对技能',
      primaryKind: input.primaryKind ?? 'skill',
      summary: input.summary ?? '标准工序核对',
    }
    state = { ...state, packages: [...state.packages, imported] }
    return imported
  })
  const saveTenantPluginPolicy = vi.fn<OperationsApi['saveTenantPluginPolicy']>(async (tenantId, packageId, input) => {
    const policy = {
      tenantId,
      packageId,
      enabled: input.enabled,
      deliveryMode: input.deliveryMode,
      pinnedVersion: input.pinnedVersion ?? null,
      scopeMode: input.scopeMode,
      allowedOrgIds: input.allowedOrgIds ?? [],
      includeSubOrgs: input.includeSubOrgs ?? true,
      allowedRoleIds: input.allowedRoleIds ?? [],
      revision: 1,
      updatedAt: now,
    }
    state = {
      ...state,
      packages: state.packages.map(p => p.id === packageId ? { ...p, tenantPolicy: policy } : p),
    }
    return policy
  })
  const reviewMarketplaceSubmission = vi.fn<OperationsApi['reviewMarketplaceSubmission']>(async (id, approve, reviewNote) => {
    const target = state.submissions.find(s => s.id === id)!
    const updated = { ...target, status: approve ? 'approved' as const : 'rejected' as const, reviewNote: reviewNote ?? null }
    state = { ...state, submissions: state.submissions.map(s => s.id === id ? updated : s) }
    return updated
  })

  await mount('?section=plugins', {
    marketplace: async () => state,
    organizationDirectory: async () => orgDirectory,
    rbac: async () => rbacDirectory,
    scanMarketplacePackage,
    importMarketplacePackage,
    saveTenantPluginPolicy,
    reviewMarketplaceSubmission,
  })

  await screen.findByRole('heading', { name: '待确认事项' })
  expect(screen.getByRole('heading', { name: '设备台账' })).toBeTruthy()

  // 1. 导入插件包并执行 5 道安全扫描
  await user.click(screen.getByRole('button', { name: '导入插件包' }))
  const importModal = within(await screen.findByRole('dialog', { name: '导入并核验插件包' }))
  await user.type(importModal.getByLabelText('插件显示名称'), '工序规程核对技能')
  await user.type(importModal.getByLabelText('功能简介'), '核对产线关键工序参数')
  await user.click(importModal.getByRole('button', { name: '执行 5 道安全扫描' }))
  expect(scanMarketplacePackage).toHaveBeenCalledTimes(1)
  await importModal.findByText('5 道门禁全部通过')
  await user.click(importModal.getByRole('button', { name: '通过核验并上架' }))
  expect(importMarketplacePackage).toHaveBeenCalledWith(expect.objectContaining({
    id: 'process-sop-assistant',
    displayName: '工序规程核对技能',
  }))
  await screen.findByRole('heading', { name: '工序规程核对技能' })

  // 2. 配置工作区分发与组织/角色范围
  await user.click(screen.getByRole('button', { name: '工作区分发与范围' }))
  await user.click(await screen.findByRole('button', { name: '配置分发 设备台账' }))
  const policyModal = within(await screen.findByRole('dialog', { name: /配置工作区分发策略 · 设备台账/ }))
  await user.selectOptions(policyModal.getByLabelText('工作区分发方式'), 'mandatory_push')
  await user.selectOptions(policyModal.getByLabelText('可见成员范围'), 'scoped')
  await user.click(await policyModal.findByLabelText('制造工程部'))
  await user.click(policyModal.getByLabelText('质量审核角色'))
  await user.click(policyModal.getByRole('button', { name: '保存分发策略' }))

  expect(saveTenantPluginPolicy).toHaveBeenCalledWith(space.tenantId, 'enterprise-workbench', expect.objectContaining({
    enabled: true,
    deliveryMode: 'mandatory_push',
    scopeMode: 'scoped',
    allowedOrgIds: ['org-mfg'],
    allowedRoleIds: ['role-qa'],
  }))

  // 3. 切换至提交与审核页签，批准成员提交
  await user.click(screen.getByRole('button', { name: '提交与审核' }))
  await screen.findByText('夹具装夹校验技能')
  await user.click(screen.getByRole('button', { name: '批准 夹具装夹校验技能' }))
  const reviewModal = within(await screen.findByRole('dialog', { name: /批准上架 · 夹具装夹校验技能/ }))
  await user.type(reviewModal.getByLabelText('审核意见'), '5 道安全门禁已核验通过')
  await user.click(reviewModal.getByRole('button', { name: '批准并授予认证徽标' }))

  expect(reviewMarketplaceSubmission).toHaveBeenCalledWith('sub-1', true, '5 道安全门禁已核验通过')
})
