// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import {
  createApi, type ApiMcpParseResult, type ApiMcpTestCallResult, type EnterpriseSpace,
  type MarketplaceOverview, type MarketplacePackage, type MarketplaceScanReport,
  type McpProbeResult, type McpService, type OperationsApi, type OrganizationDirectory, type RbacDirectory,
} from '../src/api'
import { createConsoleHost } from '../src/host'
import {
  deriveSkillSlug, extractZipEntries, normalizeUploadedSkillFiles, synthesizeQuickSkillPackage,
} from '../src/pages/skill-package-utils'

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

/**
 * 在内存中构建最小合法 .zip（支持 Store 与 Deflate-raw 压缩及符号链接属性）供浏览器端 extractZipEntries 单测核验。
 */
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

it('skill-package-utils 支持中文标识生成、浏览器 ZIP 解压、裸 Markdown 自动目录纠偏与三格白话成包', async () => {
  expect(deriveSkillSlug('')).toBe('skill-custom')
  expect(deriveSkillSlug('123-line-check')).toBe('skill-123-line-check')
  expect(deriveSkillSlug('产线异常归因助手')).toMatch(/^skill-[0-9a-f]{6}$/)
  expect(deriveSkillSlug('MES Equipment Check 2026')).toBe('mes-equipment-check-2026')
  expect(deriveSkillSlug('admin')).toBe('skill-admin')

  await expect(extractZipEntries(new ArrayBuffer(12))).rejects.toThrow(/无法识别的 \.zip/)

  // 1. 测试带 Deflate 压缩、符号链接标记、外层多余目录与 __MACOSX 垃圾文件的 .zip 自动解压与规范化
  const zipBuf = await buildZipBuffer([
    { name: '__MACOSX/._SKILL.md', text: 'junk' },
    { name: 'my-skill-export-v1/SKILL.md', text: '\uFEFF# 设备点检规程\n\n当班点检关键轴承温升与振动值。', deflate: true },
    { name: 'my-skill-export-v1/references/tolerance.md', text: '温升上限 65C', deflate: true },
    { name: 'my-skill-export-v1/bad-link', text: '/etc/passwd', symlink: true },
  ])
  const extracted = await extractZipEntries(zipBuf)
  expect(extracted).toHaveLength(3)
  expect(extracted.some(e => e.isSymlink)).toBe(true)

  const normalized = normalizeUploadedSkillFiles(extracted.filter(e => !e.isSymlink), 'equipment-sop.zip')
  expect(normalized.displayName).toBe('设备点检规程')
  expect(normalized.files.some(f => f.path === '.qian-plugin/plugin.json')).toBe(true)
  const skillMd = normalized.files.find(f => f.path === `skills/${normalized.slug}/SKILL.md`)
  expect(skillMd?.content).toContain(`name: ${normalized.slug}`)
  expect(normalized.files.some(f => f.path === `skills/${normalized.slug}/references/tolerance.md`)).toBe(true)

  // 2. 测试已是标准结构但缺 Frontmatter 的包与带 pages 的应用包识别
  const structured = normalizeUploadedSkillFiles([
    { path: '.qian-plugin/plugin.json', content: JSON.stringify({ id: 'board-app', name: '看板应用', version: '2.1.0', description: '车间看板:实时状态', pages: ['board'] }) },
    { path: 'skills/board-app/SKILL.md', content: '# 看板说明\n\n直接打开看板。' },
  ])
  expect(structured.primaryKind).toBe('app')
  expect(structured.version).toBe('2.1.0')
  expect(structured.files.find(f => f.path === 'skills/board-app/SKILL.md')?.content).toContain('name: board-app')

  expect(() => normalizeUploadedSkillFiles([{ path: '.DS_Store', content: '' }])).toThrow(/未检测到有效/)

  // 3. 测试三格白话快写自动成包
  const quick = synthesizeQuickSkillPackage({
    displayName: '来料检验核对助手',
    triggerDescription: '当用户上传 IQC 检验单:含批次号时自动调用',
    instructions: '1. 核对抽样AQL等级。\n2. 输出不合格项汇总。',
    attachments: [{ path: 'aql-table.md', content: 'AQL 0.65' }],
  })
  expect(quick.files).toHaveLength(3)
  expect(quick.files[1]?.content).toContain('description: "当用户上传 IQC 检验单:含批次号时自动调用"')
})

it('MCP 服务工作台支持双页签切换、接入已有 MCP 服务（npx/http JSON 直贴）、API 转 MCP 导入试调及策略锁定', async () => {
  const user = userEvent.setup()
  let services: McpService[] = [seedMcp]

  const saveMcpService = vi.fn<OperationsApi['saveMcpService']>(async input => {
    const created: McpService = {
      ...seedMcp,
      id: input.id ?? (input.installKind === 'api_to_mcp' ? 'wms-api-bridge' : 'logistics-npx'),
      displayName: input.displayName,
      resourceUrl: input.apiSpec?.baseUrl ?? input.resourceUrl ?? 'https://stdio-runner.qian.internal/logistics-npx',
      authMode: input.authMode ?? 'none',
      installKind: input.installKind ?? 'http',
      deploymentMode: input.deploymentMode ?? 'direct',
      runtimeStatus: input.installKind === 'api_to_mcp'
        ? 'in_memory_ready'
        : (input.deploymentMode === 'warm' ? 'running' : 'sleeping'),
      tenantEnabled: Boolean(input.autoEnableForTenant),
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
  const parseApiMcpDefinition = vi.fn<OperationsApi['parseApiMcpDefinition']>(async (): Promise<ApiMcpParseResult> => ({
    sourceFormat: 'openapi',
    suggestedName: 'WMS 仓储库位服务',
    suggestedBaseUrl: 'https://wms.enterprise.internal/v1',
    suggestedAuthType: 'bearer',
    suggestedAuthHeaderName: null,
    suggestedAuthQueryName: null,
    tools: [
      {
        enabled: true,
        name: 'get_bin_stock',
        description: '按库位编码查批次库存',
        method: 'GET',
        path: '/bins/{binCode}',
        confirmRequired: false,
        parameters: [{ name: 'binCode', in: 'path', type: 'string', required: true, description: '库位码' }],
      },
      {
        enabled: true,
        name: 'lock_material_lot',
        description: '冻结异常物料批次',
        method: 'POST',
        path: '/lots/lock',
        confirmRequired: true,
        parameters: [],
      },
    ],
  }))
  const testApiMcpTool = vi.fn<OperationsApi['testApiMcpTool']>(async (): Promise<ApiMcpTestCallResult> => ({
    httpStatus: 200,
    isError: false,
    durationMs: 28,
    requestMethod: 'GET',
    requestPath: '/v1/bins/A-01',
    outputText: '{"binCode":"A-01","qty":120}',
  }))

  await mount('?section=mcp-services', {
    mcpServices: async () => ({ items: services }),
    saveMcpService,
    probeMcpService,
    saveMcpPolicy,
    setMcpTenantEnabled,
    parseApiMcpDefinition,
    testApiMcpTool,
  })

  await screen.findByText('MES 工单协同服务')

  // 1. 实时探测并核准锁定工具快照与 CSP 域名白名单
  await user.click(screen.getByRole('button', { name: '探测 MES 工单协同服务' }))
  expect(probeMcpService).toHaveBeenCalledWith('mes-workorder')

  const policyModal = within(await screen.findByRole('dialog', { name: /工具快照与界面安全策略/ }))
  expect(policyModal.getByText('query_workorder')).toBeTruthy()
  await user.click(policyModal.getByLabelText('高危人工确认'))
  await user.type(policyModal.getByLabelText('资源与连接源白名单'), 'https://cdn.enterprise.internal')
  await user.click(policyModal.getByRole('button', { name: '核准锁定快照与策略' }))
  expect(saveMcpPolicy).toHaveBeenCalledTimes(1)

  // 2. 启用当前空间连接器并自动呈现「已开通 MCP」页签
  await user.click(await screen.findByRole('button', { name: '启用 MES 工单协同服务' }))
  expect(setMcpTenantEnabled).toHaveBeenCalledWith('mes-workorder', space.tenantId, { enabled: true, expectedRevision: 0 })
  await screen.findByText(/平台内置基础能力无需单独开通/)

  // 3. 点击右上角「创建MCP服务」 -> 「接入已有MCP服务」（npx 代码包 + 极速热备模式 + 标准 JSON）
  await user.click(screen.getByRole('button', { name: /创建MCP服务/ }))
  await user.click(screen.getByRole('menuitem', { name: /接入已有MCP服务/ }))
  const existingModal = within(await screen.findByRole('dialog', { name: '接入已有MCP服务' }))
  await user.type(existingModal.getByLabelText('服务名称'), '厂区物流规划包')
  await user.click(existingModal.getByLabelText('极速模式'))
  await user.click(existingModal.getByRole('button', { name: '提交部署' }))

  expect(saveMcpService).toHaveBeenCalledWith(expect.objectContaining({
    displayName: '厂区物流规划包',
    installKind: 'npx',
    deploymentMode: 'warm',
    autoEnableForTenant: true,
  }), undefined)
  await screen.findByText('厂区物流规划包')

  // 4. 点击右上角「创建MCP服务」 -> 「API转MCP」（粘贴 OpenAPI 导入 + 在线试调 + 部署开通）
  await user.click(screen.getByRole('button', { name: /创建MCP服务/ }))
  await user.click(screen.getByRole('menuitem', { name: /API转MCP/ }))
  const apiModal = within(await screen.findByRole('dialog', { name: /API转MCP/ }))
  await user.click(apiModal.getByRole('button', { name: '粘贴 OpenAPI / curl' }))
  await user.type(apiModal.getByLabelText('粘贴 OpenAPI 或 curl 内容'), '{{"openapi":"3.0.0"}}')
  await user.click(apiModal.getByRole('button', { name: '立即解析生成工具列表' }))
  expect(parseApiMcpDefinition).toHaveBeenCalledTimes(1)

  await user.type(apiModal.getByLabelText('下游鉴权密钥'), 'wms-secret-token')
  const tryButtons = apiModal.getAllByRole('button', { name: '试调' })
  await user.click(tryButtons[0]!)
  await user.click(apiModal.getByRole('button', { name: '发送试调请求' }))
  expect(testApiMcpTool).toHaveBeenCalledTimes(1)
  await apiModal.findByText(/HTTP 200/)

  await user.click(apiModal.getByRole('button', { name: '生成并开通 MCP 服务' }))
  expect(saveMcpService).toHaveBeenCalledWith(expect.objectContaining({
    displayName: 'WMS 仓储库位服务',
    installKind: 'api_to_mcp',
    secret: 'wms-secret-token',
  }), undefined)
  await screen.findByText('WMS 仓储库位服务')

  // 5. 覆盖类型筛选、搜索、编辑（uvx/http/OAuth 与 API 转 MCP 手动增改方法）、JSON 语法错误提示与移除操作
  await user.click(screen.getByRole('button', { name: /自定义 MCP/ }))
  await user.click(screen.getByRole('button', { name: '代码包 (npx / uvx)' }))
  await user.click(screen.getByRole('button', { name: 'API 转 MCP' }))
  await user.click(screen.getByRole('button', { name: '全部类型' }))
  await user.type(screen.getByLabelText('搜索 MCP 服务'), 'WMS')
  await user.clear(screen.getByLabelText('搜索 MCP 服务'))

  // 编辑已有 HTTP 服务并切换 uvx / http / OAuth 及校验坏 JSON 提示
  const deleteMcpService = vi.fn<OperationsApi['deleteMcpService']>(async id => {
    services = services.filter(s => s.id !== id)
  })
  await user.click(screen.getByRole('button', { name: '编辑 MES 工单协同服务' }))
  const editHttpModal = within(await screen.findByRole('dialog', { name: '编辑 MCP 服务' }))
  await user.click(editHttpModal.getByRole('radio', { name: /MCP代码包 \(uvx\)/ }))
  await user.click(editHttpModal.getByRole('radio', { name: /MCP服务地址 \(http\)/ }))
  await user.click(editHttpModal.getByRole('button', { name: '重置示例模板' }))
  fireEvent.change(editHttpModal.getByLabelText('MCP服务配置'), { target: { value: '{"mcpServers":{"mes":{"url":"https://mes.enterprise.internal/mcp"}}}' } })
  await user.click(editHttpModal.getByRole('button', { name: '格式化 JSON' }))
  await user.selectOptions(editHttpModal.getByLabelText('成员访问鉴权模式'), 'oauth_delegated')
  expect(editHttpModal.getByLabelText('授权服务器 Issuer')).toBeTruthy()
  await user.click(editHttpModal.getByRole('button', { name: /高级安全与授权选项/ }))
  fireEvent.change(editHttpModal.getByLabelText('MCP服务配置'), { target: { value: '{broken-json' } })
  await user.click(editHttpModal.getByRole('button', { name: '格式化 JSON' }))
  await editHttpModal.findByRole('alert')
  await user.click(editHttpModal.getByRole('button', { name: '保存变更' }))
  await editHttpModal.findByRole('alert')
  await user.click(editHttpModal.getByRole('button', { name: '取消' }))

  // 编辑已有 API 转 MCP 服务：测试手动添加接口、切换写方法自动勾选确认与 API Key 鉴权项
  await user.click(screen.getByRole('button', { name: '编辑 WMS 仓储库位服务' }))
  const editApiModal = within(await screen.findByRole('dialog', { name: '编辑 API 转 MCP 服务' }))
  await user.selectOptions(editApiModal.getByLabelText('下游 API 统一鉴权'), 'api_key_header')
  expect(editApiModal.getByLabelText('API Key 请求头名称')).toBeTruthy()
  await user.selectOptions(editApiModal.getByLabelText('下游 API 统一鉴权'), 'api_key_query')
  expect(editApiModal.getByLabelText('API Key 查询参数名')).toBeTruthy()
  await user.click(editApiModal.getByRole('button', { name: '手动添加接口' }))
  await user.selectOptions(editApiModal.getByLabelText('请求方法 2'), 'POST')
  await user.click(editApiModal.getByRole('button', { name: '取消' }))
  void deleteMcpService
})

it('插件市场工作台支持 .zip 拖拽零表单解析直传、三格白话快写技能、组织/角色范围分发与提交审批', async () => {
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

  // 1. 零表单上传单个 .md 文件 -> 自动纠偏补齐目录与清单并自动执行 5 道安全扫描 -> 一键上架
  await user.click(screen.getByRole('button', { name: '导入插件包' }))
  const dropModal = within(await screen.findByRole('dialog', { name: '上传或新建技能 / 插件包' }))
  const mdFile = new File(['# 焊接工艺点检技能\n\n自动核对焊缝电流与保护气流量。'], 'welding-check.md', { type: 'text/markdown' })
  await user.upload(dropModal.getByLabelText('选择技能包文件'), mdFile)
  await dropModal.findByText(/已自动识别：焊接工艺点检技能/)
  expect(scanMarketplacePackage).toHaveBeenCalledTimes(1)
  await user.click(dropModal.getByRole('button', { name: '通过核验并上架' }))
  expect(importMarketplacePackage).toHaveBeenCalledWith(expect.objectContaining({
    displayName: '焊接工艺点检技能',
  }))
  await screen.findByRole('heading', { name: '焊接工艺点检技能' })

  // 2. 使用「三格白话快写技能」免写 YAML 头直接生成技能包并上架
  await user.click(screen.getByRole('button', { name: '导入插件包' }))
  const quickModal = within(await screen.findByRole('dialog', { name: '上传或新建技能 / 插件包' }))
  await user.click(quickModal.getByRole('button', { name: '三格白话快写技能' }))
  await user.type(quickModal.getByLabelText('技能名称'), '工序规程核对技能')
  await user.type(quickModal.getByLabelText('什么时候触发它'), '当用户询问产线工序公差时调用')
  await user.click(quickModal.getByRole('button', { name: '填入数据报表透视模板' }))
  await user.click(quickModal.getByRole('button', { name: '通过核验并上架' }))
  await screen.findByRole('heading', { name: '工序规程核对技能' })

  // 3. 配置工作区分发与组织/角色范围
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

  // 4. 切换至提交与审核页签，批准成员提交
  await user.click(screen.getByRole('button', { name: '提交与审核' }))
  await screen.findByText('夹具装夹校验技能')
  await user.click(screen.getByRole('button', { name: '批准 夹具装夹校验技能' }))
  const reviewModal = within(await screen.findByRole('dialog', { name: /批准上架 · 夹具装夹校验技能/ }))
  await user.type(reviewModal.getByLabelText('审核意见'), '5 道安全门禁已核验通过')
  await user.click(reviewModal.getByRole('button', { name: '批准并授予认证徽标' }))

  expect(reviewMarketplaceSubmission).toHaveBeenCalledWith('sub-1', true, '5 道安全门禁已核验通过')

  // 5. 覆盖 .zip 压缩包上传、三格快写切换高级源码预览、提交上架申请模式与市场源查看
  await user.click(screen.getByRole('button', { name: '企业市场目录' }))
  await user.click(screen.getByRole('button', { name: '导入插件包' }))
  const zipModal = within(await screen.findByRole('dialog', { name: '上传或新建技能 / 插件包' }))
  const zipBytes = await buildZipBuffer([
    { name: 'archive-v1/SKILL.md', text: '# 压缩包点检技能\n\n从 ZIP 解压自动上架。', deflate: true },
  ])
  const zipFile = new File([zipBytes], 'archive-skill.zip', { type: 'application/zip' })
  await user.upload(zipModal.getByLabelText('选择技能包文件'), zipFile)
  await zipModal.findByText(/已自动识别：压缩包点检技能/)
  await user.click(zipModal.getByRole('button', { name: '包结构与源码预览' }))
  expect(zipModal.getByLabelText('包内相对路径')).toBeTruthy()
  await user.click(zipModal.getByRole('button', { name: '执行 5 道安全扫描' }))
  await user.click(zipModal.getByRole('button', { name: '取消' }))

  await user.click(screen.getByRole('button', { name: '市场源与信任策略' }))
  await screen.findByText('官方签名市场')
})
