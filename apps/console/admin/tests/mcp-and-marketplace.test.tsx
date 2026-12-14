// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import {
  createApi, type ApiMcpParseResult, type ApiMcpTestCallResult, type EnterpriseSpace,
  type MarketplaceOverview, type MarketplacePackage, type MarketplaceScanReport,
  type MarketplaceSource, type MarketplaceSubmission, type McpDiscoverResult,
  type McpProbeResult, type McpService, type OperationsApi, type OrganizationDirectory, type RbacDirectory,
} from '../src/api'
import { createConsoleHost } from '../src/host'
import {
  deriveSkillSlug, extractZipEntries, normalizeUploadedSkillFiles, synthesizeQuickSkillPackage,
} from '@jx/intelligence-center'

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
  reviewNeeded: true,
  hasUi: true,
  tools: [
    { name: 'query_workorder', description: '查询车间工单', modelEnabled: true, appAllowed: true, confirmRequired: false, visibility: ['model', 'app'] },
  ],
  uiResources: [],
  tenantEnabled: true,
  tenantRevision: 1,
  connectedMembers: 0,
  revision: 1,
  updatedAt: now,
  installKind: 'http',
  deploymentMode: 'direct',
  runtimeStatus: 'direct_ready',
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
  category: 'workorders-tasks',
  tags: ['工单和任务', '运营'],
  publisher: '匠心内置',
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
  category: 'manufacturing-ops',
  tags: ['制造业', '生产与工艺'],
  publisher: '企业自建',
  tenantPolicy: null,
  revision: 2,
  updatedAt: now,
}

const mesConnectorPkg: MarketplacePackage = {
  id: 'mes-workorder',
  sourceId: 'enterprise-private',
  ownerTenantId: space.tenantId,
  primaryKind: 'connector',
  originBadge: 'enterprise',
  displayName: 'MES 工单协同服务',
  summary: '提供车间工单查询与设备交互卡片',
  description: '提供车间工单查询与设备交互卡片',
  brandColor: '#C2410C',
  connectorId: 'mes-workorder',
  isBuiltin: false,
  verified: true,
  latestVersion: '1.0.0',
  status: 'listed',
  artifactDigest: 'sha256:bbbbccccddddeeeeffff000011112222',
  trustLevel: 'verified_enterprise',
  surfaces: { skills: [], mcpServers: ['mes-workorder'], uiPages: [], permissions: [], egressDomains: [], sandboxOnlyScripts: false },
  versions: ['1.0.0'],
  category: 'manufacturing-ops',
  tags: ['制造业', '工单和任务'],
  publisher: '企业自建',
  tenantPolicy: {
    tenantId: space.tenantId,
    packageId: 'mes-workorder',
    enabled: true,
    deliveryMode: 'catalog_optional',
    pinnedVersion: null,
    scopeMode: 'all_members',
    allowedOrgIds: [],
    includeSubOrgs: true,
    allowedRoleIds: [],
    revision: 1,
    updatedAt: now,
  },
  revision: 1,
  updatedAt: now,
}

const scanReport: MarketplaceScanReport = {
  passed: true,
  artifactDigest: 'sha256:99887766554433221100aabbccddeeff',
  detectedId: 'notion-workspace-suite',
  detectedName: 'Notion 协同套件',
  detectedVersion: '1.0.0',
  detectedDescription: '连接 Notion 工作空间并内置会议准备技能',
  surfaces: { skills: ['notion-meeting-prep'], mcpServers: ['notion'], uiPages: [], permissions: [], egressDomains: ['mcp.notion.com'], sandboxOnlyScripts: false },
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

async function buildZipBuffer(entries: { name: string; text: string; deflate?: boolean; symlink?: boolean }[]): Promise<ArrayBuffer> {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const cdParts: Uint8Array[] = []
  let localOffset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const rawBytes = encoder.encode(entry.text)
    let dataBytes = rawBytes
    let method = 0

    if (entry.deflate && typeof CompressionStream !== 'undefined') {
      method = 8
      const cs = new CompressionStream('deflate-raw')
      const writer = cs.writable.getWriter()
      void writer.write(rawBytes)
      void writer.close()
      const reader = cs.readable.getReader()
      const chunks: Uint8Array[] = []
      let len = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        len += value.byteLength
      }
      dataBytes = new Uint8Array(len)
      let off = 0
      for (const c of chunks) { dataBytes.set(c, off); off += c.byteLength }
    }

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(8, method, true)
    lv.setUint32(18, dataBytes.length, true)
    lv.setUint32(22, rawBytes.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(dataBytes, 30 + nameBytes.length)
    localParts.push(local)

    const cd = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(10, method, true)
    cv.setUint32(20, dataBytes.length, true)
    cv.setUint32(24, rawBytes.length, true)
    cv.setUint16(28, nameBytes.length, true)
    if (entry.symlink) cv.setUint32(38, (0o120000 << 16) >>> 0, true)
    cv.setUint32(42, localOffset, true)
    cd.set(nameBytes, 46)
    cdParts.push(cd)

    localOffset += local.length
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, localOffset, true)

  const total = localOffset + cdSize + eocd.length
  const out = new Uint8Array(total)
  let ptr = 0
  for (const p of localParts) { out.set(p, ptr); ptr += p.length }
  for (const p of cdParts) { out.set(p, ptr); ptr += p.length }
  out.set(eocd, ptr)
  return out.buffer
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
    consoleAccess: async () => ({
      allowed: true,
      hasConsoleMenus: true,
      isPlatform: false,
      isAdministrator: true,
      workspaceName: space.name,
      consoleMenuIds: [],
      authorizedApps: [
        { code: 'intelligence_center', name: '智能中心', kind: 'official' as const, icon: 'bi:robot', entryUrl: '/admin/?app=intelligence_center&section=agent-services', description: '', deliveryMode: 'builtin_plugin' as const, openMode: 'embed_menu' as const },
      ],
    }),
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

it('skill-package-utils 支持中文标识生成、浏览器 ZIP 解压、含 mcp_config.json 的复合插件包识别与三格快写合成', async () => {
  expect(deriveSkillSlug('')).toBe('skill-custom')
  expect(deriveSkillSlug('---Line  01 / 质检 --Final--')).toBe('line-01-final')
  expect(deriveSkillSlug('---Admin---')).toBe('skill-admin')
  expect(deriveSkillSlug('A'.repeat(39) + ' / test')).toBe('a'.repeat(39))
  expect(deriveSkillSlug('---')).toMatch(/^skill-[0-9a-f]{6}$/)
  expect(deriveSkillSlug('123-line-check')).toBe('skill-123-line-check')
  expect(deriveSkillSlug('产线异常归因助手')).toMatch(/^skill-[0-9a-f]{6}$/)
  expect(deriveSkillSlug('MES Equipment Check 2026')).toBe('mes-equipment-check-2026')
  expect(deriveSkillSlug('admin')).toBe('skill-admin')

  await expect(extractZipEntries(new ArrayBuffer(12))).rejects.toThrow(/无法识别的 \.zip/)

  const zipBuf = await buildZipBuffer([
    { name: '__MACOSX/._SKILL.md', text: 'junk' },
    { name: 'notion-suite/plugin.json', text: JSON.stringify({ name: 'notion-workspace-suite', displayName: 'Notion 协同套件', version: '1.0.0', description: '连接 Notion 工作空间并附带会议技能' }), deflate: true },
    { name: 'notion-suite/mcp_config.json', text: JSON.stringify({ mcpServers: { notion: { serverUrl: 'https://mcp.notion.com/mcp' } } }), deflate: true },
    { name: 'notion-suite/skills/notion-meeting-prep/SKILL.md', text: '\uFEFF# Notion 会议准备\n\n自动汇总议题与决议。', deflate: true },
    { name: 'notion-suite/bad-link', text: '/etc/passwd', symlink: true },
  ])
  const extracted = await extractZipEntries(zipBuf)
  expect(extracted).toHaveLength(4)
  expect(extracted.some(e => e.isSymlink)).toBe(true)

  const normalized = normalizeUploadedSkillFiles(extracted.filter(e => !e.isSymlink), 'notion-suite.zip')
  expect(normalized.displayName).toBe('Notion 协同套件')
  expect(normalized.slug).toBe('notion-workspace-suite')
  expect(normalized.primaryKind).toBe('connector')
  expect(normalized.files.some(f => f.path === 'mcp_config.json')).toBe(true)

  const quick = synthesizeQuickSkillPackage({
    displayName: '来料检验核对助手',
    triggerDescription: '当用户上传 IQC 检验单:含批次号时自动调用',
    instructions: '1. 核对抽样AQL等级。\n2. 输出不合格项汇总。',
    attachments: [{ path: 'aql-table.md', content: 'AQL 0.65' }],
  })
  expect(quick.files).toHaveLength(3)
  expect(quick.files[1]?.content).toContain('description: "当用户上传 IQC 检验单:含批次号时自动调用"')
})

it('统一插件中心支持按分类与多维标签检索、单行 Notion 地址自动发现上架、DSH Market 精选源与仓库源管理', async () => {
  const user = userEvent.setup()
  let services: McpService[] = [seedMcp]
  let packages: MarketplacePackage[] = [builtinPkg, workbenchPkg, mesConnectorPkg]
  let sources: MarketplaceSource[] = [
    { id: 'official', displayName: 'DSH Market 精选源', sourceType: 'builtin_snapshot', location: null, defaultTrustLevel: 'verified_official', enabled: true, publicKeys: [], revision: 1, updatedAt: now },
  ]

  const discoverMcpService = vi.fn<OperationsApi['discoverMcpService']>(async input => {
    const res: McpDiscoverResult = {
      suggestedId: 'notion',
      suggestedName: 'Notion',
      suggestedSummary: '连接 Notion 工作空间，实时检索知识库文档与项目数据库',
      suggestedBrandColor: '#191919',
      suggestedCategory: 'notes-memory',
      suggestedTags: ['笔记与记忆', '文件和文档', '产品'],
      suggestedPublisher: 'DSH Market',
      installKind: 'http',
      resourceUrl: input.rawInput.trim(),
      normalizedMcpServersJson: '{"mcpServers":{"notion":{"url":"https://mcp.notion.com/mcp"}}}',
      hasEmbeddedSecret: false,
      recommendedAuthMode: 'oauth_delegated',
      oauthSupported: true,
      dynamicRegistrationSupported: true,
      manualClientIdRequired: false,
      discoveredIssuer: 'https://mcp.notion.com',
      discoveredScopes: ['default'],
      callbackPath: '/connect/grant/callback/notion',
      callbackUrl: 'https://id.jx.local/connect/grant/callback/notion',
      reachabilityStatus: 'oauth_discovered',
      statusMessage: '已自动识别标准 OAuth 2.1 授权服务并支持自动客户端注册，无需填写 Client ID。',
      toolsPreview: [],
    }
    return res
  })

  const saveMcpService = vi.fn<OperationsApi['saveMcpService']>(async (input, id) => {
    const cid = id ?? input.id ?? 'custom-conn'
    const created: McpService = {
      ...seedMcp,
      id: cid,
      displayName: input.displayName,
      summary: input.summary ?? input.displayName,
      origin: input.origin,
      resourceUrl: input.apiSpec?.baseUrl ?? input.rawInput ?? input.resourceUrl ?? 'https://mcp.notion.com/mcp',
      authMode: input.authMode === 'auto' || !input.authMode ? 'oauth_delegated' : input.authMode,
      oauth: input.authMode === 'oauth_delegated'
        ? { issuer: 'https://mcp.notion.com', clientId: 'dcr-notion-01', tokenEndpointAuthMethod: 'none', scopes: ['default'], callbackPath: '/connect/grant/callback/notion' }
        : null,
      tenantEnabled: Boolean(input.autoEnableForTenant),
      installKind: input.installKind ?? 'http',
      apiSpec: input.apiSpec ?? null,
    }
    services = [...services.filter(s => s.id !== cid), created]
    packages = [
      ...packages.filter(p => p.id !== cid),
      {
        ...mesConnectorPkg,
        id: cid,
        connectorId: cid,
        displayName: input.displayName,
        summary: input.summary ?? input.displayName,
        originBadge: input.origin,
        category: input.category ?? 'notes-memory',
        tags: input.tags ?? ['笔记与记忆'],
        publisher: input.publisher ?? 'DSH Market',
        tenantPolicy: {
          ...mesConnectorPkg.tenantPolicy!,
          packageId: cid,
          enabled: Boolean(input.autoEnableForTenant),
        },
      },
    ]
    return created
  })

  const saveMarketplaceSource = vi.fn<OperationsApi['saveMarketplaceSource']>(async (input, id) => {
    const next: MarketplaceSource = {
      id: id ?? input.id ?? 'corp-git',
      displayName: input.displayName,
      sourceType: input.sourceType,
      location: input.location ?? null,
      defaultTrustLevel: input.defaultTrustLevel,
      enabled: input.enabled,
      publicKeys: [],
      revision: (input.expectedRevision ?? 0) + 1,
      updatedAt: now,
    }
    sources = [...sources.filter(s => s.id !== next.id), next]
    return next
  })

  // 验证旧书签 ?section=mcp-services 自动路由至统一的「插件中心」
  await mount('?section=mcp-services', {
    marketplace: async (): Promise<MarketplaceOverview> => ({ packages, submissions: [], sources }),
    mcpServices: async () => ({ items: services }),
    discoverMcpService,
    saveMcpService,
    saveMarketplaceSource,
  })

  // 1. 验证 JNPF 左右分栏布局（无冗余大标题横幅）、左侧可隐藏/展开分类树，且界面不含竞品品牌文案
  const leftTree = await screen.findByRole('complementary', { name: '插件分类' })
  expect(within(leftTree).getByText('全部插件')).toBeTruthy()
  expect(within(leftTree).getByText('本空间已启用')).toBeTruthy()
  expect(within(leftTree).getByText('业务分类')).toBeTruthy()
  expect(within(leftTree).getByText('部门场景')).toBeTruthy()
  expect(within(leftTree).getByText('行业领域')).toBeTruthy()
  expect(screen.getByText(/已默认内置：待确认事项/)).toBeTruthy()
  expect(screen.getByRole('region', { name: '分类：生产与制造' })).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/Anthropic|Claude/i)

  // 2. 验证左侧分类树筛选、树内搜索、展开系统内置分组、一键隐藏左侧分类栏与重新展开、以及右侧「重置」按钮
  await user.type(within(leftTree).getByLabelText('搜索插件分类'), '笔记')
  await user.clear(within(leftTree).getByLabelText('搜索插件分类'))
  await user.click(within(leftTree).getByRole('button', { name: '展开 系统与归档' }))
  await user.click(within(leftTree).getByRole('button', { name: /系统内置能力/ }))
  expect(screen.getByText('待确认事项')).toBeTruthy()
  await user.click(within(leftTree).getByRole('button', { name: /本空间已启用/ }))
  await user.click(within(leftTree).getByRole('button', { name: /生产与工艺/ }))
  expect(screen.getByRole('button', { name: '清除分类筛选' })).toBeTruthy()
  await user.click(within(leftTree).getByRole('button', { name: '隐藏左侧分类' }))
  expect(screen.queryByRole('complementary', { name: '插件分类' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '展开左侧分类' }))
  expect(await screen.findByRole('complementary', { name: '插件分类' })).toBeTruthy()
  await user.type(screen.getByLabelText('搜索插件'), '设备台账')
  await user.click(screen.getByRole('button', { name: '重置' }))
  expect(screen.queryByRole('button', { name: '清除分类筛选' })).toBeNull()

  // 3. 点击「添加 -> 添加自定义连接器」：仅输入一行 Notion 地址自动识别 OAuth 2.1 动态注册并上架到「笔记与记忆」分类
  await user.click(screen.getByRole('button', { name: /添加/ }))
  await user.click(await screen.findByRole('menuitem', { name: '添加自定义连接器' }))
  const connDialog = within(await screen.findByRole('dialog', { name: '添加自定义连接器' }))
  await user.type(connDialog.getByLabelText('连接器服务地址'), 'https://mcp.notion.com/mcp')
  await user.click(connDialog.getByRole('button', { name: '继续' }))

  expect(discoverMcpService).toHaveBeenCalledWith({
    rawInput: 'https://mcp.notion.com/mcp',
    allowedInternalIps: [],
  })
  await connDialog.findByText(/已自动识别标准 OAuth 2.1 授权服务并支持自动客户端注册/)
  expect((connDialog.getByLabelText('连接器名称') as HTMLInputElement).value).toBe('Notion')
  await user.click(connDialog.getByRole('button', { name: '立即上架' }))

  expect(saveMcpService).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'notion',
      displayName: 'Notion',
      rawInput: 'https://mcp.notion.com/mcp',
      authMode: 'oauth_delegated',
      oauthClientId: null,
      category: 'notes-memory',
      publisher: 'DSH Market',
      syncToMarketplace: true,
      autoEnableForTenant: true,
    }),
    undefined,
  )
  const notesSection = await screen.findByRole('region', { name: '分类：笔记与记忆' })
  expect(within(notesSection).getByText('Notion')).toBeTruthy()
  expect(within(notesSection).getByText(/连接器 · 来自 DSH Market/)).toBeTruthy()

  // 4. 点击「添加 -> 添加市场」：验证「浏览 DSH Market 来源」（Notion 显示已上架，一键上架 GitHub）与「从仓库添加」
  await user.click(screen.getByRole('button', { name: /添加/ }))
  await user.click(await screen.findByRole('menuitem', { name: '添加市场' }))
  const marketChooser = within(await screen.findByRole('dialog', { name: '添加市场' }))
  expect(marketChooser.getByText('来自 DSH Market 及合作伙伴的精选插件市场')).toBeTruthy()
  await user.click(marketChooser.getByRole('button', { name: /浏览 DSH Market 来源/ }))

  const dshDialog = within(await screen.findByRole('dialog', { name: '浏览 DSH Market 来源' }))
  expect(dshDialog.getByText('已上架')).toBeTruthy()
  const githubRow = dshDialog.getByText('GitHub').closest('[role="listitem"]') as HTMLElement
  await user.click(within(githubRow).getByRole('button', { name: '一键上架' }))
  expect(saveMcpService).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'github',
      rawInput: 'https://api.githubcopilot.com/mcp/',
      publisher: 'DSH Market',
    }),
  )

  await user.click(dshDialog.getByRole('button', { name: '返回来源选择' }))
  const marketChooserAgain = within(await screen.findByRole('dialog', { name: '添加市场' }))
  await user.click(marketChooserAgain.getByRole('button', { name: /从仓库添加/ }))
  const repoDialog = within(await screen.findByRole('dialog', { name: '从仓库添加插件市场' }))
  await user.type(repoDialog.getByLabelText('市场源名称'), '集团研发插件仓库')
  await user.type(repoDialog.getByLabelText('仓库或制品源 URL'), 'https://git.enterprise.internal/ai/plugins.git')
  await user.click(repoDialog.getByRole('button', { name: '添加仓库源' }))
  expect(saveMarketplaceSource).toHaveBeenCalledWith(
    expect.objectContaining({
      displayName: '集团研发插件仓库',
      location: 'https://git.enterprise.internal/ai/plugins.git',
    }),
  )
  await user.click(repoDialog.getAllByRole('button', { name: '关闭' })[0]!)
})

it('插件中心支持上传复合插件包、在线快写技能与 HTTP 接口转连接器试调、空间部门范围设置、工具核准及下架移除', async () => {
  const user = userEvent.setup()
  let services: McpService[] = [seedMcp]
  let packages: MarketplacePackage[] = [builtinPkg, workbenchPkg, mesConnectorPkg]
  let submissions: MarketplaceSubmission[] = [
    {
      id: 'sub-1',
      tenantId: space.tenantId,
      submitterPersonId: 'person-2',
      submitterName: '张工',
      packageId: 'cnc-fixture-guide',
      displayName: '夹具装夹校验技能',
      version: '1.0.0',
      primaryKind: 'skill',
      originBadge: 'enterprise',
      targetScope: 'workspace_only',
      summary: '精加工夹具零点与扭矩核对作业指导',
      brandColor: '#0F766E',
      connectorId: null,
      artifactDigest: 'sha256:4444555566667777888899990000aaaa',
      surfaces: { skills: ['cnc-fixture-guide'], mcpServers: [], uiPages: [], permissions: [], egressDomains: [], sandboxOnlyScripts: false },
      scanReport,
      status: 'pending_review',
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: now,
      category: 'manufacturing-ops',
      tags: ['制造业', '质量'],
    },
  ]

  const importMarketplacePackage = vi.fn<OperationsApi['importMarketplacePackage']>(async input => {
    const created: MarketplacePackage = {
      ...workbenchPkg,
      id: input.id ?? 'imported-plugin',
      primaryKind: input.files.some(f => f.path.endsWith('mcp_config.json')) ? 'connector' : 'skill',
      displayName: input.displayName ?? '新导入插件',
      summary: input.summary ?? '新导入摘要',
      category: input.category ?? 'docs-files',
      tags: input.tags ?? ['文件和文档'],
      publisher: input.publisher ?? '企业自建',
      tenantPolicy: input.autoEnableForTenant
        ? { ...mesConnectorPkg.tenantPolicy!, packageId: input.id ?? 'imported-plugin', enabled: true }
        : null,
    }
    packages = [...packages, created]
    return created
  })

  const parseApiMcpDefinition = vi.fn<OperationsApi['parseApiMcpDefinition']>(async (): Promise<ApiMcpParseResult> => ({
    sourceFormat: 'openapi',
    suggestedName: 'WMS 库位服务',
    suggestedBaseUrl: 'https://wms.enterprise.internal/v1',
    suggestedAuthType: 'bearer',
    suggestedAuthHeaderName: 'Authorization',
    suggestedAuthQueryName: null,
    tools: [
      { enabled: true, name: 'get_bin', description: '查询库位库存', method: 'GET', path: '/bins/{code}', confirmRequired: false, parameters: [] },
      { enabled: true, name: 'lock_lot', description: '锁定异常批次', method: 'POST', path: '/lots/lock', confirmRequired: true, parameters: [] },
    ],
  }))

  const testApiMcpTool = vi.fn<OperationsApi['testApiMcpTool']>(async (): Promise<ApiMcpTestCallResult> => ({
    httpStatus: 200,
    isError: false,
    durationMs: 18,
    requestMethod: 'GET',
    requestPath: '/v1/bins/BIN-01',
    outputText: '{"binCode":"BIN-01","qty":120}',
  }))

  const saveMcpService = vi.fn<OperationsApi['saveMcpService']>(async input => {
    const created: McpService = {
      ...seedMcp,
      id: input.id ?? 'wms-api-bridge',
      displayName: input.displayName,
      installKind: input.installKind ?? 'api_to_mcp',
      apiSpec: input.apiSpec ?? null,
      tenantEnabled: Boolean(input.autoEnableForTenant),
    }
    services = [...services, created]
    return created
  })

  const saveTenantPluginPolicy = vi.fn<OperationsApi['saveTenantPluginPolicy']>(async (tenantId, packageId, input) => {
    const policy = {
      tenantId,
      packageId,
      enabled: input.enabled,
      deliveryMode: input.deliveryMode,
      pinnedVersion: null,
      scopeMode: input.scopeMode,
      allowedOrgIds: input.allowedOrgIds ?? [],
      includeSubOrgs: input.includeSubOrgs ?? true,
      allowedRoleIds: input.allowedRoleIds ?? [],
      revision: (input.expectedRevision ?? 0) + 1,
      updatedAt: now,
    }
    packages = packages.map(p => p.id === packageId ? { ...p, tenantPolicy: policy } : p)
    return policy
  })

  const updateMarketplacePackage = vi.fn<OperationsApi['updateMarketplacePackage']>(async (id, input) => {
    let updated = packages.find(p => p.id === id)!
    updated = {
      ...updated,
      displayName: input.displayName ?? updated.displayName,
      category: input.category ?? updated.category,
      tags: input.tags ?? updated.tags,
      revision: updated.revision + 1,
    }
    packages = packages.map(p => p.id === id ? updated : p)
    return updated
  })

  const probeMcpService = vi.fn<OperationsApi['probeMcpService']>(async (): Promise<McpProbeResult> => ({
    connectorId: seedMcp.id,
    snapshotId: 'snap-101',
    schemaDigest: 'sha256:abcdef012345',
    approvedSchemaDigest: null,
    reviewNeeded: true,
    probeMode: 'live_rpc',
    addedTools: ['dispatch_order'],
    removedTools: [],
    changedTools: [],
    tools: [
      { name: 'query_workorder', description: '查询车间工单', modelEnabled: true, appAllowed: true, confirmRequired: false, visibility: ['model', 'app'] },
      { name: 'dispatch_order', description: '下发车间工单', modelEnabled: true, appAllowed: false, confirmRequired: true, visibility: ['model'] },
    ],
    uiResources: [],
  }))

  const saveMcpPolicy = vi.fn<OperationsApi['saveMcpPolicy']>(async (id, input) => {
    const updated: McpService = {
      ...seedMcp,
      id,
      reviewNeeded: false,
      approvedSnapshotId: input.snapshotId ?? 'snap-101',
      tools: input.tools ?? seedMcp.tools,
      revision: seedMcp.revision + 1,
    }
    services = services.map(s => s.id === id ? updated : s)
    return updated
  })

  const deleteMarketplacePackage = vi.fn<OperationsApi['deleteMarketplacePackage']>(async id => {
    packages = packages.filter(p => p.id !== id)
  })

  const reviewMarketplaceSubmission = vi.fn<OperationsApi['reviewMarketplaceSubmission']>(async (id, approve, note) => {
    const target = submissions.find(s => s.id === id)!
    const next: MarketplaceSubmission = {
      ...target,
      status: approve ? 'approved' : 'rejected',
      reviewNote: note ?? null,
      reviewedBy: 'admin-1',
      reviewedAt: now,
    }
    submissions = submissions.map(s => s.id === id ? next : s)
    return next
  })

  await mount('?section=plugins', {
    marketplace: async (): Promise<MarketplaceOverview> => ({ packages, submissions, sources: [] }),
    mcpServices: async () => ({ items: services }),
    organizationDirectory: async () => orgDirectory,
    rbac: async () => rbacDirectory,
    scanMarketplacePackage: async () => scanReport,
    importMarketplacePackage,
    parseApiMcpDefinition,
    testApiMcpTool,
    saveMcpService,
    saveTenantPluginPolicy,
    updateMarketplacePackage,
    probeMcpService,
    saveMcpPolicy,
    deleteMarketplacePackage,
    reviewMarketplaceSubmission,
  })

  await screen.findByRole('complementary', { name: '插件分类' })

  // 1. 上传复合插件包 (.md / .zip) 并添加自定义标签后一键上架
  await user.click(screen.getByRole('button', { name: /添加/ }))
  await user.click(await screen.findByRole('menuitem', { name: '上传插件包' }))
  const uploadModal = within(await screen.findByRole('dialog', { name: '上传插件包' }))
  const mdFile = new File(['# 焊接扭矩巡检指南\n\n核对关键工位扭矩记录。'], 'torque-guide.md', { type: 'text/markdown' })
  fireEvent.change(uploadModal.getByLabelText('选择插件包或技能文件'), { target: { files: [mdFile] } })
  await uploadModal.findByText('静态安全扫描已通过')
  const tagInput = uploadModal.getByLabelText('新增自定义标签')
  await user.type(tagInput, '焊接工艺{Enter}')
  await user.click(uploadModal.getByRole('button', { name: '上传并上架' }))
  expect(importMarketplacePackage).toHaveBeenCalledWith(
    expect.objectContaining({
      displayName: '焊接扭矩巡检指南',
      tags: expect.arrayContaining(['焊接工艺']),
      autoEnableForTenant: true,
    }),
  )

  // 2. 在线创建插件：测试「在线编写技能」模板快写与「HTTP 接口转连接器」导入试调
  await user.click(screen.getByRole('button', { name: /添加/ }))
  await user.click(await screen.findByRole('menuitem', { name: '创建技能或接口插件' }))
  const createModal = within(await screen.findByRole('dialog', { name: '在线创建插件' }))
  await user.click(createModal.getByRole('button', { name: 'SOP 规程核对' }))
  await user.click(createModal.getByRole('button', { name: '创建并上架技能' }))
  expect(importMarketplacePackage).toHaveBeenCalledTimes(2)

  await user.click(screen.getByRole('button', { name: /添加/ }))
  await user.click(await screen.findByRole('menuitem', { name: '创建技能或接口插件' }))
  const apiModal = within(await screen.findByRole('dialog', { name: '在线创建插件' }))
  await user.click(apiModal.getByRole('tab', { name: /HTTP 接口转连接器/ }))
  await user.click(apiModal.getByRole('button', { name: '粘贴 OpenAPI / curl' }))
  fireEvent.change(apiModal.getByLabelText('粘贴 OpenAPI 或 curl 内容'), { target: { value: '{"openapi":"3.0.1"}' } })
  await user.click(apiModal.getByRole('button', { name: '立即解析生成工具列表' }))
  expect((apiModal.getByLabelText('接口连接器名称') as HTMLInputElement).value).toBe('WMS 库位服务')
  await user.type(apiModal.getByLabelText('下游鉴权密钥'), 'wms-secret-token')
  await user.click(apiModal.getAllByRole('button', { name: '试调' })[0]!)
  await user.click(apiModal.getByRole('button', { name: '发送试调请求' }))
  await apiModal.findByText(/HTTP 200/)
  await user.click(apiModal.getByRole('button', { name: '创建并上架连接器' }))
  expect(saveMcpService).toHaveBeenCalledWith(
    expect.objectContaining({
      displayName: 'WMS 库位服务',
      installKind: 'api_to_mcp',
    }),
    undefined,
  )

  // 3. 插件统一设置：配置「设备台账」按部门与角色可见范围，并测试分类修改
  await user.click(screen.getAllByRole('button', { name: '设置 设备台账' })[0]!)
  const settingsModal = within(await screen.findByRole('dialog', { name: '插件设置 · 设备台账' }))
  await user.click(settingsModal.getByLabelText('在当前空间启用'))
  await user.selectOptions(settingsModal.getByLabelText('可用成员范围'), 'scoped')
  await user.click(settingsModal.getByLabelText(/制造工程部/))
  await user.click(settingsModal.getByLabelText(/质量审核角色/))
  await user.click(settingsModal.getByRole('button', { name: '保存空间开通范围' }))
  expect(saveTenantPluginPolicy).toHaveBeenCalledWith(
    space.tenantId,
    'enterprise-workbench',
    expect.objectContaining({
      enabled: true,
      scopeMode: 'scoped',
      allowedOrgIds: ['org-mfg'],
      allowedRoleIds: ['role-qa'],
    }),
  )

  // 4. 连接器插件设置：在线探测工具并核准锁定策略、打开编辑连接器地址或凭据、以及快捷启用与下架移除插件
  await user.click(screen.getAllByRole('button', { name: '设置 MES 工单协同服务' })[0]!)
  const mesSettings = within(await screen.findByRole('dialog', { name: '插件设置 · MES 工单协同服务' }))
  await user.click(mesSettings.getByRole('button', { name: '在线探测工具列表' }))
  expect(probeMcpService).toHaveBeenCalledWith('mes-workorder')
  await user.click(mesSettings.getByRole('button', { name: '核准并锁定工具安全策略' }))
  expect(saveMcpPolicy).toHaveBeenCalledWith(
    'mes-workorder',
    expect.objectContaining({ snapshotId: 'snap-101' }),
  )

  await user.click(screen.getAllByRole('button', { name: '设置 MES 工单协同服务' })[0]!)
  const mesSettingsEdit = within(await screen.findByRole('dialog', { name: '插件设置 · MES 工单协同服务' }))
  await user.click(mesSettingsEdit.getByRole('button', { name: '修改连接地址或凭据' }))
  const editConnModal = within(await screen.findByRole('dialog', { name: /编辑连接器/ }))
  await user.click(editConnModal.getByRole('button', { name: '保存连接器设置' }))

  await user.click(screen.getAllByRole('button', { name: '设置 设备台账' })[0]!)
  const deleteDialog = within(await screen.findByRole('dialog', { name: '插件设置 · 设备台账' }))
  await user.selectOptions(deleteDialog.getByLabelText('所属类别'), 'workorders-tasks')
  await user.click(deleteDialog.getByRole('button', { name: '保存分类与基础信息' }))
  expect(updateMarketplacePackage).toHaveBeenCalledWith(
    'enterprise-workbench',
    expect.objectContaining({ category: 'workorders-tasks' }),
  )

  await user.click(screen.getAllByRole('button', { name: '设置 设备台账' })[0]!)
  const removeDialog = within(await screen.findByRole('dialog', { name: '插件设置 · 设备台账' }))
  await user.click(removeDialog.getByRole('button', { name: '下架并移除' }))
  await user.click(removeDialog.getByRole('button', { name: '确认永久移除' }))
  expect(deleteMarketplacePackage).toHaveBeenCalledWith('enterprise-workbench')

  // 5. 待审核队列审批闭环
  await user.click(screen.getByRole('button', { name: /待审核 \(1\)/ }))
  await user.click(await screen.findByRole('button', { name: '批准上架' }))
  const reviewDialog = within(await screen.findByRole('dialog', { name: '批准上架 · 夹具装夹校验技能' }))
  await user.type(reviewDialog.getByLabelText('审核意见'), '安全扫描通过，准予使用')
  await user.click(reviewDialog.getByRole('button', { name: '确认批准上架' }))
  expect(reviewMarketplaceSubmission).toHaveBeenCalledWith('sub-1', true, '安全扫描通过，准予使用')
})
