import { describe, expect, it, vi } from 'vitest'
import { createApi, loginUrl, RequestError, type UpstreamInput } from '../src/api'

const input: UpstreamInput = { id: 'lab', label: '测试', provider: 'openai-compatible', baseUrl: 'https://models.example.com/v1', credentialRef: null, revision: 0 }
describe('管理端网关契约', () => {
  it('写请求先取会话的防伪头，并携带独立的幂等键', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ headerName: 'X-Request-CSRF', token: 'test-token', connection_context: crypto.randomUUID() })).mockResolvedValueOnce(new Response(null, { status: 204 }))
    await createApi(send).saveUpstream(input)
    expect(send.mock.calls[0]?.[0]).toBe('/auth/csrf')
    expect(send.mock.calls[1]?.[0]).toBe('/api/model-gateway/upstreams')
    expect(send.mock.calls[1]?.[1]).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store', headers: { 'X-Request-CSRF': 'test-token', 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) } })
    expect(new Headers(send.mock.calls[1]?.[1]?.headers).has('X-Connection-Context')).toBe(false)
    expect(loginUrl).toContain('returnTo=%2Fadmin%2F')
  })
  it('未认证与没有管理权限分别呈现', async () => {
    for (const status of [401, 403]) {
      const api = createApi(vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status })))
      await expect(api.session()).rejects.toMatchObject(new RequestError(status))
    }
  })
})

describe('登录方式的设置', () => {
  const input = {
    revision: 3,
    methods: (['wechat', 'sms', 'email', 'sso', 'password'] as const).map(id => ({ id, web: true, desktop: id !== 'password' })),
    sso: { defaultDomain: 'demo', domainSuffix: '.example.com', searchEnabled: false },
    terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: null },
  }
  it('读与整份写回都走集成中心的运营接口，写的时候带防伪头', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...input, revision: 0 }))
      .mockResolvedValueOnce(Response.json({ headerName: 'X-CSRF', token: 'test' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const api = createApi(send)
    expect((await api.loginMethods()).revision).toBe(0)
    await api.saveLoginMethods(input)
    expect(send.mock.calls.map(call => String(call[0]))).toEqual(['/api/integrations/login-methods', '/auth/csrf', '/api/integrations/login-methods'])
    expect(send.mock.calls[2]?.[1]).toMatchObject({ method: 'PUT', headers: { 'X-CSRF': 'test' }, body: JSON.stringify(input) })
  })
  it('修订号对不上时带着字段位置报错', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ headerName: 'X-CSRF', token: 'test' }))
      .mockResolvedValueOnce(Response.json({ code: 'CONFLICT', pointer: '#/revision' }, { status: 409 }))
    await expect(createApi(send).saveLoginMethods(input)).rejects.toMatchObject(new RequestError(409, '#/revision'))
  })
})

describe('退出登录', () => {
  // 按路径答复的假网关。config 是 /app-config.json 的答复，缺省 404（站点没有这个文件）；logout 是 POST /auth/logout 的状态码，缺省 204。
  function gateway(options: { config?: () => Response; logout?: number } = {}) {
    return vi.fn<typeof fetch>(async input => {
      const path = String(input)
      if (path === '/app-config.json') return options.config?.() ?? new Response('Not Found', { status: 404 })
      if (path === '/auth/csrf') return Response.json({ headerName: 'X-CSRF', token: 'test' })
      if (path === '/auth/logout') return options.logout ? Response.json({ code: 'BAD_GATEWAY' }, { status: options.logout }) : new Response(null, { status: 204 })
      throw new Error('没有预期的请求：' + path)
    })
  }
  const paths = (send: ReturnType<typeof gateway>) => send.mock.calls.map(call => String(call[0]))

  it('一次 POST /auth/logout 完成，落到已退出的页面；站点没有 app-config.json、内容不是 JSON 或没有配结束会话地址都一样', async () => {
    const configs: ((() => Response) | undefined)[] = [
      undefined,
      () => new Response('<!doctype html><title>管理端</title>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
      () => Response.json({}),
      () => Response.json({ endSessionPath: null }),
    ]
    for (const config of configs) {
      const send = gateway({ config })
      expect(await createApi(send).logout()).toBe('/admin/?signed-out')
      // 网关的退出接口连身份服务里的那次登录一起结束，页面不用再去别的地址。
      expect(paths(send).filter(path => path !== '/app-config.json')).toEqual(['/auth/csrf', '/auth/logout'])
      expect(send.mock.calls.at(-1)?.[1]).toMatchObject({ method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF': 'test' } })
    }
  })
  it('网关没能结束身份服务里的登录时报错，不当作已经退出', async () => {
    // 身份服务连不上时网关回 502、会话保留：这里抛错，页面提示重试。
    await expect(createApi(gateway({ logout: 502 })).logout()).rejects.toMatchObject(new RequestError(502))
  })
  it('过渡：站点配了 endSessionPath 时退出后进入它；不是同源路径的值不执行退出', async () => {
    const send = gateway({ config: () => Response.json({ endSessionPath: '/auth/end-session' }) })
    expect(await createApi(send).logout()).toBe('/auth/end-session')
    expect(paths(send)).toEqual(['/app-config.json', '/auth/csrf', '/auth/logout'])
    for (const value of ['//evil.example/x', 'https://evil.example/x', '/a/../b', '/a?next=1', 42, '']) {
      const rejected = gateway({ config: () => Response.json({ endSessionPath: value }) })
      await expect(createApi(rejected).logout()).rejects.toThrow('invalid end-session path')
      expect(paths(rejected)).toEqual(['/app-config.json'])
    }
  })
})

describe('企业管理工作台接口', () => {
  it('在旧接口返回 404 时提供空数据，并保留写入错误和访问拒绝', async () => {
    const send = vi.fn<typeof fetch>(async path => {
      if (path === '/auth/csrf') return Response.json({ headerName: 'X-CSRF', token: 'test' })
      if (path === '/api/integrations/audit/overview') return Response.json({}, { status: 403 })
      return Response.json({}, { status: 404 })
    })
    const api = createApi(send).operations!
    await expect(api.spaces!()).resolves.toEqual({ items: [] })
    await expect(api.organizationDirectory!('tenant')).resolves.toEqual({ organizations: [], positions: [], groups: [] })
    await expect(api.notifications!()).resolves.toEqual({ items: [], unreadCount: 0, rules: [] })
    await expect(api.auditOverview!()).rejects.toMatchObject(new RequestError(403))
    await expect(api.deleteAgentService!('item')).rejects.toMatchObject(new RequestError(404))
  })

  it('成员筛选保留 false 和 0，入组审批用驼峰载荷和同源防伪头', async () => {
    const send = vi.fn<typeof fetch>(async path => {
      if (path === '/auth/csrf') return Response.json({ headerName: 'X-CSRF', token: 'test' })
      return Response.json({ items: [], total: 0 })
    })
    const api = createApi(send).operations!
    await api.members!('space', { orgId: 'org', descendants: false, q: '示例 成员', offset: 0, limit: 50 })
    const path = new URL(String(send.mock.calls[0]?.[0]), 'https://example.test')
    expect(path.pathname).toBe('/api/integrations/org-console/space/members')
    expect(Object.fromEntries(path.searchParams)).toEqual({ orgId: 'org', descendants: 'false', q: '示例 成员', offset: '0', limit: '50' })
    const input = { organizationId: 'org', positionId: 'position', reviewNote: '已确认' }
    await api.approveApplication!('space', 'application', input)
    expect(send).toHaveBeenLastCalledWith('/api/integrations/org-console/space/applications/application/approve', expect.objectContaining({
      method: 'POST', credentials: 'same-origin', headers: expect.objectContaining({ 'X-CSRF': 'test', 'Idempotency-Key': expect.any(String) }),
      body: JSON.stringify(input),
    }))
  })

  it('完整覆盖组织、权限、邀请、审计、通知、智能服务、MCP、市场、应用接入与模型批量保存接口路径', async () => {
    const calls: { path: string; method: string }[] = []
    const send = vi.fn<typeof fetch>(async (rawPath, init) => {
      const path = String(rawPath)
      calls.push({ path, method: init?.method ?? 'GET' })
      if (path === '/auth/csrf') return Response.json({ headerName: 'X-CSRF', token: 'csrf-1', connection_context: '11111111-1111-4111-8111-111111111111' })
      if (path === '/auth/session') return Response.json({ subject: 'u-1', kind: 'user', tenantId: 't-1', membershipId: 'm-1', identityRevision: 2 })
      if (path.startsWith('/api/integrations/system-settings')) return Response.json({}, { status: 404 })
      if (path.endsWith('/upstreams') || path.endsWith('/models')) return Response.json([])
      return Response.json({ ok: true })
    })

    const client = createApi(send)
    const ops = client.operations!

    await ops.createSpace!({ code: 'mfg', name: '智造空间' })
    await ops.saveOrganization!('t-1', { parentId: null, orgType: 'company', name: '总部', code: 'hq', sortOrder: 1 })
    await ops.saveOrganization!('t-1', { parentId: null, orgType: 'company', name: '总部2', code: 'hq2', sortOrder: 2 }, 'org-1')
    await ops.deleteOrganization!('t-1', 'org-1')
    await ops.savePosition!('t-1', { organizationId: 'org-1', parentPositionId: null, name: '工程师', code: 'eng', isDefault: true, isResponsible: false, maxHolders: null, mutexPositionIds: [], prerequisitePositionIds: [] })
    await ops.savePosition!('t-1', { organizationId: 'org-1', parentPositionId: null, name: '高工', code: 'sr', isDefault: false, isResponsible: true, maxHolders: 1, mutexPositionIds: [], prerequisitePositionIds: [] }, 'pos-1')
    await ops.deletePosition!('t-1', 'pos-1')
    await ops.createGroup!('t-1', { name: '巡检组' })
    await ops.deleteGroup!('t-1', 'grp-1')
    await ops.createMember!('t-1', { identifier: 'user@example.com', displayName: '张三' })
    await ops.memberDetail!('t-1', 'm-1')
    await ops.updateMember!('t-1', 'm-1', { displayName: '张三改' })
    await ops.deleteMember!('t-1', 'm-1')
    await ops.assignMember!('t-1', 'm-1', { primaryOrgId: 'org-1', primaryPositionId: 'pos-1', isLeader: true })
    await ops.batchMembers!('t-1', { action: 'disable', membershipIds: ['m-1'] })
    await ops.setDutyPosition!('t-1', 'pos-1')
    await ops.setPositionDutyUser!('t-1', 'pos-1', 'm-1')
    await ops.saveGroup!('t-1', { name: '白班组' })
    await ops.saveGroup!('t-1', { name: '夜班组' }, 'grp-1')
    await ops.addGroupMembers!('t-1', 'grp-1', ['m-1'])
    await ops.removeGroupMembers!('t-1', 'grp-1', ['m-1'])
    await ops.resetMemberPassword!('t-1', 'm-1', { newPassword: 'Password1!', confirmPassword: 'Password1!' })
    await ops.unlockMember!('t-1', 'm-1')
    await ops.memberSocials!('t-1', 'm-1')
    await ops.unbindMemberSocial!('t-1', 'm-1', 'soc-1')
    await ops.handoverPreview!('t-1', 'm-1')
    await ops.executeHandover!('t-1', 'm-1', { handoverMemberId: 'm-2', flowIds: ['f-1'] })
    await ops.memberPermissions!('t-1', 'm-1', { scopeType: 'all' })
    await ops.previewImport!('t-1', 'user', [{ account: 'u1', displayName: 'U1' }])
    await ops.commitImport!('t-1', 'user', [{ account: 'u1', displayName: 'U1' }])
    await ops.exportData!('t-1', 'user', { fields: 'account,displayName' })
    await ops.rbac!('t-1')
    await ops.saveRole!('t-1', { code: 'r1', name: '角色1', category: 'user', dataScope: 'self', menuIds: [], actionCodes: [] })
    await ops.saveRole!('t-1', { code: 'r1', name: '角色1改', category: 'user', dataScope: 'dept', menuIds: [], actionCodes: [] }, 'role-1')
    await ops.deleteRole!('t-1', 'role-1')
    await ops.createRoleBinding!('t-1', 'role-1', { targetType: 'member', targetId: 'm-1', targetName: '张三' })
    await ops.batchRoleBindings!('t-1', 'role-1', { targetType: 'member', targetIds: ['m-1'] })
    await ops.removeRoleBindings!('t-1', 'role-1', { bindingIds: ['bind-1'] })
    await ops.deleteRoleBinding!('t-1', 'role-1', 'bind-1')
    await ops.saveIdentity!('t-1', { code: 'id1', name: '身份1', description: '', roleIds: [], positionIds: [] })
    await ops.saveIdentity!('t-1', { code: 'id1', name: '身份1改', description: '', roleIds: [], positionIds: [] }, 'ident-1')
    await ops.addIdentityObjects!('t-1', 'ident-1', { objectType: 'role', ids: ['role-1'] })
    await ops.removeIdentityObjects!('t-1', 'ident-1', { objectType: 'role', ids: ['role-1'] })
    await ops.deleteIdentity!('t-1', 'ident-1')
    await ops.subjectAuthorize!('t-1', 'role', 'role-1')
    await ops.saveSubjectAuthorize!('t-1', 'role', 'role-1', { menuIds: ['home'] })
    await ops.permissionGroups!('t-1', '班组')
    await ops.savePermissionGroup!('t-1', { name: '集合1' })
    await ops.savePermissionGroup!('t-1', { name: '集合1改' }, 'pg-1')
    await ops.copyPermissionGroup!('t-1', 'pg-1')
    await ops.authorizePermissionGroupTargets!('t-1', 'pg-1', [{ targetType: 'role', targetId: 'role-1', targetName: '角色1' }])
    await ops.deletePermissionGroup!('t-1', 'pg-1')
    await ops.actions!('t-1', { q: 'add', type: 'system' })
    await ops.saveAction!('t-1', { name: '放行', code: 'btn_release' })
    await ops.saveAction!('t-1', { name: '放行改', code: 'btn_release' }, 'act-1')
    await ops.deleteAction!('t-1', 'act-1')
    await ops.menus!('t-1', { systemScope: 'system', category: 'Web' })
    await ops.saveMenu!('t-1', { name: '工单', code: 'mes.order', type: 2 })
    await ops.saveMenu!('t-1', { name: '工单改', code: 'mes.order', type: 2 }, 'menu-1')
    await ops.exportMenuTemplate!('t-1', 'menu-1')
    await ops.importMenuTemplate!('t-1', { conflictMode: 'skip', template: { id: 'menu-1', parentId: null, systemScope: 'system', appCode: 'sys', appName: '系统', category: 'Web', name: '工单', code: 'mes.order', icon: '', iconColor: '', type: 2, urlAddress: '', pageAddress: '', linkTarget: '_self', moduleRef: null, sortOrder: 1, enabled: true, hidden: false, isMain: false, description: '', buttons: [], columns: [], forms: [], dataSchemes: [] } })
    await ops.saveMenuButton!('t-1', 'menu-1', { name: '导出', code: 'btn_export' })
    await ops.saveMenuButton!('t-1', 'menu-1', { name: '导出改', code: 'btn_export' }, 'btn-1')
    await ops.importMenuButtonsFromActions!('t-1', 'menu-1', ['act-1'])
    await ops.deleteMenuButton!('t-1', 'menu-1', 'btn-1')
    await ops.saveMenuField!('t-1', 'menu-1', 'column', { name: '工单号', code: 'orderNo' })
    await ops.saveMenuField!('t-1', 'menu-1', 'form', { name: '数量', code: 'qty' }, 'fld-1')
    await ops.batchSaveMenuFields!('t-1', 'menu-1', 'column', [{ name: '工单号', code: 'orderNo' }])
    await ops.batchSaveMenuFields!('t-1', 'menu-1', 'form', [{ name: '数量', code: 'qty' }])
    await ops.deleteMenuField!('t-1', 'menu-1', 'column', 'col-1')
    await ops.deleteMenuField!('t-1', 'menu-1', 'form', 'fld-1')
    await ops.saveMenuDataScheme!('t-1', 'menu-1', { code: 'dept', name: '本部门', matchLogic: 'and', groups: [] })
    await ops.saveMenuDataScheme!('t-1', 'menu-1', { code: 'dept', name: '本部门改', matchLogic: 'or', groups: [] }, 'ds-1')
    await ops.createPresetAllDataScheme!('t-1', 'menu-1')
    await ops.deleteMenuDataScheme!('t-1', 'menu-1', 'ds-1')
    await ops.deleteMenu!('t-1', 'menu-1')
    await ops.invitations!('t-1')
    await ops.createInvitations!('t-1', { kind: 'link', organizationId: 'org-1', expiresInHours: 24 })
    await ops.revokeInvitation!('t-1', 'inv-1')
    await ops.rejectApplication!('t-1', 'app-1', { reviewNote: '不符' })
    await ops.auditOverview!('t-1')
    await ops.auditLogins!({ tenantId: 't-1', status: 'succeeded' })
    await ops.auditOperations!({ tenantId: 't-1', category: 'org' })
    await ops.readNotification!('n-1')
    await ops.readAllNotifications!()
    await ops.saveNotificationRules!([])
    await ops.simulateNotification!()
    await ops.agentServices!()
    await ops.saveAgentService!({ name: '场景', code: 'sc', agentName: '助手', description: '说明' })
    await ops.saveAgentService!({ name: '场景2', code: 'sc', agentName: '助手', description: '说明' }, 'svc-1')
    await ops.deleteAgentService!('svc-1')
    await ops.mcpServices!('t-1')
    await ops.saveMcpService!({ displayName: 'MCP', summary: '', origin: 'enterprise', resourceUrl: 'https://mcp.example.com', authMode: 'none' })
    await ops.saveMcpService!({ displayName: 'MCP2', summary: '', origin: 'enterprise', resourceUrl: 'https://mcp.example.com', authMode: 'none', expectedRevision: 1 }, 'mcp-1')
    await ops.deleteMcpService!('mcp-1')
    await ops.probeMcpService!('mcp-1')
    await ops.saveMcpPolicy!('mcp-1', { expectedRevision: 1, tools: [], mcpAppsPolicy: { allowedDomains: [], allowedFrameDomains: [], allowedBaseUriDomains: [] } })
    await ops.setMcpTenantEnabled!('mcp-1', 't-1', { enabled: true, expectedRevision: 0 })
    await ops.marketplace!('t-1')
    await ops.scanMarketplacePackage!({ files: [{ path: 'SKILL.md', content: '# Demo' }] })
    await ops.importMarketplacePackage!({ originBadge: 'enterprise', sourceId: 'enterprise-private', primaryKind: 'skill', files: [{ path: 'SKILL.md', content: '# Demo' }] })
    await ops.updateMarketplacePackage!('pkg-1', { expectedRevision: 1, status: 'listed' })
    await ops.saveTenantPluginPolicy!('t-1', 'pkg-1', { enabled: true, deliveryMode: 'catalog_optional', pinnedVersion: null, scopeMode: 'all_members', allowedOrgIds: [], includeSubOrgs: true, allowedRoleIds: [], expectedRevision: 0 })
    await ops.createMarketplaceSubmission!({ packageId: 'pkg-1', version: '1.0.0', originBadge: 'enterprise', targetScope: 'enterprise_market', files: [] })
    await ops.reviewMarketplaceSubmission!('sub-1', true, '通过')
    await ops.reviewMarketplaceSubmission!('sub-2', false, '退回')
    await ops.saveMarketplaceSource!({ displayName: '私有源', sourceType: 'enterprise', location: 'https://market.example.com', defaultTrustLevel: 'verified_enterprise', enabled: true })
    await ops.saveMarketplaceSource!({ displayName: '私有源2', sourceType: 'enterprise', location: 'https://market.example.com', defaultTrustLevel: 'verified_enterprise', enabled: true }, 'src-1')

    await client.integrations()
    await client.saveConnection({ id: 'smtp-1', name: 'SMTP', kind: 'smtp', usage: 'email', purpose: '验证码', host: 'smtp.example.com', port: 465 }, 0, 'u', 'p')
    await client.saveTemplate({ id: 'tpl-1', name: '验证码', channel: 'email', connectionId: 'smtp-1', subject: 'Code', text: '{{code}}' }, 0)
    await client.bindTemplate('email-login', 'tpl-1', 0)
    await client.removeIntegration('templates', 'tpl-1', 1)
    await client.testEmail!({ connectionId: 'smtp-1', recipient: 'a@example.com' })
    await client.enterprise!()
    await client.saveEnterprise!({ revision: 0, name: '匠心', shortName: '匠心', code: 'jx', industry: '制造', portalTitle: '匠心', welcomeMessage: null, logoDataUrl: null, contactName: '', contactEmail: '', contactPhone: '' })

    const initialSettings = await client.systemSettings!()
    expect(initialSettings.revision).toBe(0)
    await client.saveSystemSettings!({ ...initialSettings, revision: 0 })
    const savedSettings = await client.systemSettings!()
    expect(savedSettings.revision).toBe(1)
    await expect(client.saveSystemSettings!({ ...initialSettings, revision: 0 })).rejects.toMatchObject(new RequestError(409, '#/revision'))

    await client.applications!()
    await client.createApplication!({ name: 'MES', appKind: 'web', audienceMode: 'b2b', redirectUris: ['https://mes.example.com/cb'], postLogoutRedirectUris: [], allowedMethods: ['password'] })
    await client.updateApplication!('mes-app', { name: 'MES2', enabled: true, audienceMode: 'b2b', redirectUris: ['https://mes.example.com/cb'], postLogoutRedirectUris: [], allowedMethods: ['password'] })
    await client.rotateApplicationSecret!('mes-app')
    await client.deleteApplication!('mes-app')

    await client.catalog()
    await client.directory('deepseek')
    const upstream = { ...input, reviewed: true, active: null, health: 'healthy' as const, checkedAt: null, discovered: [], candidateModels: [], apiKeys: [], connectionMode: 'public' as const, revision: 1 }
    const modelBase = { name: 'deepseek-chat', label: 'DeepSeek Chat', kind: 'chat' as const, upstreamId: 'lab', remoteName: 'deepseek-chat', capabilities: null, capacity: 0, allTenants: true, tenants: [] }
    await client.probe(upstream, 'deepseek-chat', 'chat')
    await client.saveUpstream({ ...input, revision: 0, configuredModels: [{ ...modelBase, enabled: true, revision: 0 }] })
    await client.saveUpstream({ ...input, revision: 1, configuredModels: [{ ...modelBase, enabled: true, revision: 1 }] })
    await client.batchModels({ models: [{ name: 'deepseek-chat', revision: 1 }], modules: ['workspace'], capabilities: null })
    await client.saveModel({ ...modelBase, revision: 0 })
    await client.saveModel({ ...modelBase, revision: 1 })
    await client.publish({ ...modelBase, enabled: false, revision: 1 })
    await client.remove('models', 'deepseek-chat', 2)
    await client.discover(upstream)

    const abort = new AbortController()
    await client.tenantConnectors(abort.signal)
    await client.tenantConnectionUsage(abort.signal)
    await client.memberGrants(0, 20, abort.signal)
    const view = await client.openAdminView({ subject: 'u-1', tenantId: 't-1', membershipId: 'm-1', identityRevision: 2 }, abort.signal)
    await client.setConnectorEnabled('github', true, 1, view, abort.signal)
    await expect(client.revokeConnection('invalid-id', view, abort.signal)).rejects.toThrow('成员连接编号无效')
    await client.revokeConnection('22222222-2222-4222-8222-222222222222', view, abort.signal)

    expect(calls.some(c => c.path === '/api/model-gateway/upstreams:configure' && c.method === 'POST')).toBe(true)
    expect(calls.some(c => c.path === '/api/model-gateway/upstreams/lab:configure' && c.method === 'PUT')).toBe(true)
    expect(calls.some(c => c.path === '/api/integrations/marketplace/submissions/sub-1/approve' && c.method === 'POST')).toBe(true)
    expect(calls.some(c => c.path === '/api/integrations/marketplace/submissions/sub-2/reject' && c.method === 'POST')).toBe(true)
  })
})
