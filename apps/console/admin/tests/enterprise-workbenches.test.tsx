// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import {
  createApi, type AgentService, type ConsoleNotification, type EnterpriseSpace, type Invitation, type JoinApplication,
  type Member, type Notifications, type OperationsApi, type OrganizationDirectory, type Role,
} from '../src/api'
import { APPEARANCE_STORAGE_KEY } from '../src/appearance'
import { createConsoleHost } from '../src/host'

const time = '2026-12-10T00:00:00Z'
const space: EnterpriseSpace = { tenantId: 'tenant-a', code: 'demo', name: '示例企业空间', status: 'active', memberCount: 1, pendingApprovalCount: 1, createdAt: time }
const directory: OrganizationDirectory = {
  organizations: [
    { id: 'company', parentId: null, code: 'demo', orgType: 'company', name: '示例公司', status: 'active', sortOrder: 0, depth: 0, leaderMembershipId: null, leaderName: null },
    { id: 'department', parentId: 'company', code: 'design', orgType: 'dept', name: '设计部', status: 'active', sortOrder: 1, depth: 1, leaderMembershipId: null, leaderName: null },
  ],
  positions: [
    { id: 'designer', organizationId: 'department', parentPositionId: null, code: 'designer', name: '设计师', isDefault: true, isResponsible: false, status: 'active', maxHolders: null, mutexPositionIds: [], prerequisitePositionIds: [] },
  ],
  groups: [],
}
const member: Member = {
  membershipId: 'member-1', personId: 'person-1', account: 'member', email: 'member@example.test', phone: null, displayName: '示例成员',
  status: 'active', isLeader: false, primaryOrgId: 'department', primaryOrgName: '设计部', primaryPositionId: 'designer',
  primaryPositionName: '设计师', secondaryOrgNames: [], groupIds: [], roleNames: [], createdAt: time,
}
const service: AgentService = { id: 'builtin', type: 'builtin', name: '设备巡检', code: 'inspection', agentName: '巡检助手', description: '检查设备巡检报告', updatedAt: time }
const pending: JoinApplication = {
  id: 'application-1', invitationId: 'invitation-1', tenantId: space.tenantId, tenantName: space.name, email: 'tester@example.test',
  displayName: '示例申请人', organizationId: 'company', organizationName: '示例公司', positionId: null, positionName: null,
  roleId: null, remark: null, status: 'pending_approval', submittedAt: time, reviewedAt: null, reviewedBy: null, reviewNote: null,
}
const notice: ConsoleNotification = {
  id: 'new-notice', category: 'approval', title: '一条新的入组申请', body: '示例申请人已提交审批', linkRoute: 'invitations',
  auditRef: 'audit-1', isRead: false, emailStatus: 'skipped', createdAt: time,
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
    ...createApi(), session: async () => ({ subject: 'reviewer', displayName: '示例管理员' }),
    enterprise: undefined, catalog: async () => ({ models: [], upstreams: [] }),
    integrations: async () => ({ revision: 0, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null } }),
    consoleAccess: async () => ({
      allowed: true,
      hasConsoleMenus: true,
      isPlatform: true,
      isAdministrator: true,
      workspaceName: '平台管理',
      consoleMenuIds: [],
      authorizedApps: [
        { code: 'intelligence_center', name: '智能中心', kind: 'official' as const, icon: 'bi:robot', entryUrl: '/admin/?app=intelligence_center&section=agent-services', description: '', deliveryMode: 'builtin_plugin' as const, openMode: 'embed_menu' as const },
        { code: 'compute_inference', name: '算力与推理', kind: 'official' as const, icon: 'bi:gpu-card', entryUrl: '/admin/?app=compute_inference&section=models', description: '', deliveryMode: 'builtin_plugin' as const, openMode: 'embed_menu' as const },
      ],
    }),
    operations,
  } as ReturnType<typeof createApi>
  const host = await createConsoleHost(api)
  disposeHosts.push(() => host.dispose())
  const view = render(<App host={host} api={api} />)
  await screen.findByRole('tablist', { name: '工作区页签' })
  return { view, host, api }
}

const tabs = () => within(screen.getByRole('tablist', { name: '工作区页签' }))
const menu = () => within(screen.getByRole('navigation', { name: '管理端导航' }))

it('以同一页签缓存页面，支持切换、固定、关闭、最大数量和刷新后恢复', async () => {
  const user = userEvent.setup()
  const { view, host, api } = await mount('?section=agent-services', { agentServices: async () => ({ items: [service] }) })
  const search = await screen.findByRole('textbox', { name: '搜索智能服务' })
  await user.type(search, '巡检')
  await user.click(tabs().getByRole('tab', { name: '概览' }))
  expect(screen.queryByRole('textbox', { name: '搜索智能服务' })).toBeNull()
  await user.click(tabs().getByRole('tab', { name: '智能服务' }))
  expect(screen.getByRole('textbox', { name: '搜索智能服务' })).toBe(search)
  expect((search as HTMLInputElement).value).toBe('巡检')
  fireEvent.contextMenu(tabs().getByRole('tab', { name: '智能服务' }))
  await user.click(await screen.findByRole('menuitem', { name: '固定' }))
  expect(screen.queryByRole('button', { name: '关闭 智能服务' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '算力与推理' }))
  await screen.findByRole('heading', { name: '模型服务' })
  await user.click(screen.getByRole('button', { name: '关闭 模型服务' }))
  expect(tabs().getAllByRole('tab')).toHaveLength(2)
  expect(tabs().getByRole('tab', { selected: true }).textContent).toBe('智能服务')
  await user.click(screen.getByRole('button', { name: '偏好设置' }))
  const drawer = within(screen.getByRole('dialog', { name: '偏好设置' }))
  await user.click(drawer.getByRole('button', { name: '布局与标签栏' }))
  await user.click(drawer.getByRole('button', { name: '谷歌' }))
  fireEvent.change(drawer.getByRole('slider', { name: /最多打开页签/ }), { target: { value: '3' } })
  await user.click(drawer.getByRole('button', { name: '关闭偏好设置' }))
  expect(screen.getByRole('tablist', { name: '工作区页签' }).closest('[data-style]')?.getAttribute('data-style')).toBe('chrome')
  await user.click(screen.getByRole('button', { name: '算力与推理' }))
  await screen.findByRole('heading', { name: '模型服务' })
  await user.click(screen.getByRole('button', { name: '集成中心' }))
  await user.click(menu().getByRole('link', { name: '消息与验证码' }))
  expect(tabs().queryByRole('tab', { name: '模型服务' })).toBeNull()
  view.unmount()
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '消息与验证码' })
  expect(tabs().getAllByRole('tab').map(tab => tab.textContent)).toEqual(['概览', '智能服务', '消息与验证码'])
  expect(screen.getByRole('tablist', { name: '工作区页签' }).closest('[data-style]')?.getAttribute('data-style')).toBe('chrome')
})

it('两个偏好入口共用分组并即时持久化，个人中心不提供假保存且支持内容全屏恢复', async () => {
  const user = userEvent.setup()
  await mount('', {})
  await user.click(screen.getByRole('button', { name: '偏好设置' }))
  const drawer = within(screen.getByRole('dialog', { name: '偏好设置' }))
  await user.click(drawer.getByRole('button', { name: '紫藤萝兰' }))
  await user.click(drawer.getByRole('button', { name: '紫罗兰' }))
  expect(document.body.dataset.consoleBackground).toBe('purple')
  expect(document.body.style.getPropertyValue('--brand')).toBe('#7166f0')
  expect(document.body.style.getPropertyValue('--dsw-alias-button-primary-fill')).toBeTruthy()
  await user.click(drawer.getByRole('button', { name: '关闭偏好设置' }))
  await user.click(screen.getByRole('button', { name: /^账号菜单/ }))
  await user.click(await screen.findByRole('menuitem', { name: '个人中心 · 偏好设置' }))
  const profile = within(screen.getByRole('dialog', { name: '个人中心 · 偏好设置' }))
  expect(profile.queryByRole('button', { name: '保存' })).toBeNull()
  await user.click(profile.getByRole('button', { name: '布局与标签栏' }))
  await user.click(profile.getByRole('button', { name: '内容全屏' }))
  await user.click(profile.getByRole('button', { name: '动画与通用' }))
  await user.click(profile.getByRole('switch', { name: '全局安全水印' }))
  expect(profile.queryByRole('combobox', { name: '页面动画' })?.tagName).not.toBe('SELECT')
  await user.click(profile.getByRole('button', { name: '关闭' }))
  expect(screen.queryByRole('banner', { name: '管理端顶栏' })).toBeNull()
  expect(document.querySelector('.jx-watermark')?.textContent).toContain('示例管理员')
  expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY)!)).toMatchObject({ color: '#7166f0', background: 'purple', layout: 'full-content', watermark: true })
  await user.click(screen.getByRole('button', { name: '还原布局' }))
  expect(screen.getByRole('banner', { name: '管理端顶栏' })).toBeTruthy()
})

it('智能服务可创建、过滤、编辑和删除，内置服务没有删除入口', async () => {
  const user = userEvent.setup()
  let items = [service]
  const save = vi.fn<OperationsApi['saveAgentService']>(async (input, id) => {
    const saved = { ...input, id: id ?? 'custom', type: 'custom' as const, updatedAt: time }
    items = [...items.filter(item => item.id !== saved.id), saved]
    return saved
  })
  const remove = vi.fn(async (id: string) => { items = items.filter(item => item.id !== id) })
  await mount('?section=agent-services', { agentServices: async () => ({ items }), saveAgentService: save, deleteAgentService: remove })
  await screen.findByRole('heading', { name: '使用场景：设备巡检' })
  expect(screen.queryByRole('button', { name: '删除 设备巡检' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '新建' }))
  const create = within(screen.getByRole('dialog', { name: '新建智能服务' }))
  await user.type(create.getByLabelText('使用场景'), '知识查询')
  await user.type(create.getByLabelText('服务编码'), 'knowledge')
  await user.type(create.getByLabelText('绑定智能体'), '知识助手')
  await user.type(create.getByLabelText('服务描述'), '查询工艺知识')
  await user.click(create.getByRole('button', { name: '保存' }))
  await screen.findByRole('heading', { name: '使用场景：知识查询' })
  expect(save).toHaveBeenCalledWith({ name: '知识查询', code: 'knowledge', agentName: '知识助手', description: '查询工艺知识' }, undefined)
  await user.click(screen.getByRole('button', { name: '自定义' }))
  expect(screen.queryByRole('heading', { name: '使用场景：设备巡检' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '编辑 知识查询' }))
  const editor = within(screen.getByRole('dialog', { name: '编辑智能服务' }))
  await user.type(editor.getByLabelText('服务描述'), '与资料')
  await user.click(editor.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ description: '查询工艺知识与资料' }), 'custom'))
  await user.click(await screen.findByRole('button', { name: '删除 知识查询' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除智能服务' })).getByRole('button', { name: '删除' }))
  await screen.findByText('暂无匹配的智能服务')
  expect(remove).toHaveBeenCalledWith('custom')
})

it('组织三栏按组织及岗位筛选成员，并限制上级组织允许的类型', async () => {
  const user = userEvent.setup()
  const list = vi.fn<OperationsApi['members']>(async (_tenant, query) => query?.orgId === 'department' ? { total: 1, items: [member] } : { total: 0, items: [] })
  const save = vi.fn<OperationsApi['saveOrganization']>(async (_tenant, input) => ({ ...input, id: 'new', depth: 2, status: 'active', leaderMembershipId: null, leaderName: null }))
  await mount('?section=org-directory', {
    spaces: async () => ({ items: [space] }), organizationDirectory: async () => directory, members: list, saveOrganization: save,
  })
  const org = within(await screen.findByRole('region', { name: '组织树' }))
  await user.click(await org.findByRole('button', { name: /设计部/ }))
  const positions = within(screen.getByRole('region', { name: '岗位树' }))
  await user.click(positions.getByRole('button', { name: /设计师/ }))
  await within(screen.getByRole('table', { name: '用户列表' })).findByText('示例成员')
  expect(list).toHaveBeenLastCalledWith(space.tenantId, expect.objectContaining({ orgId: 'department', positionId: 'designer', descendants: false }), expect.any(AbortSignal))
  await user.click(org.getByRole('button', { name: '新建组织' }))
  const form = within(screen.getByRole('dialog', { name: '新建组织' }))
  const readTypeOptions = async () => {
    await user.click(form.getByLabelText('组织类型'))
    const listbox = await screen.findByRole('listbox')
    const names = within(listbox).getAllByRole('option').map(option => option.textContent)
    await user.keyboard('{Escape}')
    return names
  }
  const pickParentNode = async (nodeName: string) => {
    await user.click(form.getByLabelText('上级组织'))
    const tree = within(await screen.findByRole('tree'))
    await user.click(tree.getByRole('button', { name: nodeName }))
  }
  expect(await readTypeOptions()).toEqual(['部门'])
  await pickParentNode('根节点')
  expect(await readTypeOptions()).toEqual(['集团', '公司', '机构', '机关'])
  await pickParentNode('示例公司')
  expect(await readTypeOptions()).toEqual(['子公司', '部门'])
  // 测试树形下拉的折叠与展开小三角
  await user.click(form.getByLabelText('上级组织'))
  const orgTree = within(await screen.findByRole('tree'))
  await user.click(orgTree.getByRole('button', { name: '折叠 示例公司' }))
  expect(orgTree.queryByRole('button', { name: '设计部' })).toBeNull()
  await user.click(orgTree.getByRole('button', { name: '展开 示例公司' }))
  await user.click(orgTree.getByRole('button', { name: '设计部' }))
  await user.type(form.getByLabelText(/组织名称/), '研发组')
  await user.type(form.getByLabelText('组织编码'), 'rd')
  await user.click(form.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith(space.tenantId, { parentId: 'department', orgType: 'dept', name: '研发组', code: 'rd', sortOrder: 10 }))
})

it('邮件邀请支持批量收件人与 SMTP 失败后的链接，入组申请在调整组织和岗位后提交审批', async () => {
  const user = userEvent.setup()
  let application = pending
  const invite: Invitation = {
    id: 'invitation-1', kind: 'email', targetEmail: 'tester@example.test', organizationId: 'department', organizationName: '设计部',
    positionId: 'designer', positionName: '设计师', roleId: null, inviteUrl: 'https://example.test/login/invite?token=example',
    status: 'active', emailDelivered: false, emailError: '发件服务暂不可用', expiresAt: time, createdAt: time,
  }
  const send = vi.fn<OperationsApi['createInvitations']>(async () => ({ items: [invite] }))
  const approve = vi.fn<OperationsApi['approveApplication']>(async () => {
    application = { ...application, status: 'approved' }
    return { membershipId: 'member-1', status: 'approved' }
  })
  await mount('?section=invitations&view=send', {
    spaces: async () => ({ items: [space] }), organizationDirectory: async () => directory,
    invitations: async () => ({ invitations: [], applications: [application] }), createInvitations: send, approveApplication: approve,
  })
  const dialog = within(await screen.findByRole('dialog', { name: '发送邮件邀请' }))
  await user.click(dialog.getByLabelText('归属组织'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: '设计部' }))
  await user.click(dialog.getByLabelText('主岗位'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: /设计师/ }))
  await user.type(dialog.getByLabelText('受邀人邮箱'), 'tester@example.test, another@example.test')
  expect(dialog.getByText(/邀请你加入.*设计部/)).toBeTruthy()
  await user.click(dialog.getByRole('button', { name: '发送邮件邀请' }))
  expect(await dialog.findByText('SMTP 未投递 · 发件服务暂不可用')).toBeTruthy()
  expect((dialog.getByLabelText('邀请链接') as HTMLInputElement).value).toBe(invite.inviteUrl)
  await user.click(dialog.getByRole('button', { name: '复制邀请链接' }))
  await dialog.findByText('链接已复制')
  expect(await navigator.clipboard.readText()).toBe(invite.inviteUrl)
  expect(send).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({ kind: 'email', emails: ['tester@example.test', 'another@example.test'], organizationId: 'department', positionId: 'designer' }))
  await user.click(dialog.getByRole('button', { name: '完成' }))
  await user.click(screen.getByRole('button', { name: /待审批入组申请/ }))
  const table = within(await screen.findByRole('table', { name: '入组申请' }))
  await table.findByText('示例申请人')
  await user.click(table.getByLabelText('归属组织'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: '设计部' }))
  await user.click(table.getByLabelText('主岗位'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: /设计师/ }))
  await user.click(table.getByRole('button', { name: '审批通过' }))
  expect(approve).toHaveBeenCalledWith(space.tenantId, pending.id, expect.objectContaining({ organizationId: 'department', positionId: 'designer' }))
  await waitFor(() => expect(table.queryByText('示例申请人')).toBeNull())
})

it('权限管理矩阵按角色加载并保存五维菜单与智能体扩展权限', async () => {
  const user = userEvent.setup()
  const role: Role = { id: 'r1', name: '示例角色', code: 'example', category: 'org', isSystem: false,
    dataScope: 'self', menuIds: ['home'], actionCodes: ['extension.manage'], bindings: [] }
  const saveSubjectAuthorize = vi.fn<OperationsApi['saveSubjectAuthorize']>(async (_t, subjectType, subjectId, input) => ({
    subjectType,
    subjectId,
    grant: { menuIds: input.menuIds ?? [], buttonIds: input.buttonIds ?? [], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: input.agentServiceIds ?? [] },
    truncated: false,
    maxPermissions: null,
    message: '已保存',
  }))
  await mount('?section=permissions', {
    spaces: async () => ({ items: [space] }),
    organizationDirectory: async () => directory,
    rbac: async () => ({ roles: [role], identities: [] }),
    subjectAuthorize: async (_t, subjectType, subjectId) => ({
      subjectType,
      subjectId,
      grant: { menuIds: ['m-home'], buttonIds: [], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: [] },
      ceiling: { menuIds: ['m-home', 'm-org'], buttonIds: ['b-create'], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: [service.id] },
      maxPermissions: null,
      menus: [
        { id: 'm-home', parentId: null, systemScope: 'system', appCode: 'sys', appName: '系统', category: 'Web', name: '概览', code: 'home', icon: '', iconColor: '', type: 2, urlAddress: '/admin/', pageAddress: '', linkTarget: '_self', moduleRef: null, sortOrder: 1, enabled: true, hidden: false, isMain: true, description: '', buttons: [], columns: [], forms: [], dataSchemes: [] },
        { id: 'm-org', parentId: null, systemScope: 'system', appCode: 'sys', appName: '系统', category: 'Web', name: '组织管理', code: 'org', icon: '', iconColor: '', type: 2, urlAddress: '/admin/?section=org-directory', pageAddress: '', linkTarget: '_self', moduleRef: null, sortOrder: 2, enabled: true, hidden: false, isMain: true, description: '', buttons: [{ id: 'b-create', name: '新建组织', code: 'org.create', sortOrder: 1, enabled: true, isMain: false, description: '' }], columns: [], forms: [], dataSchemes: [] },
      ],
      agentServices: [service],
    }),
    saveSubjectAuthorize,
  })
  const tree = within(await screen.findByRole('complementary', { name: '授权对象树' }))
  await user.click(tree.getByRole('button', { name: '角色权限' }))
  await user.click(await tree.findByRole('button', { name: /示例角色/ }))
  const matrixTree = within(await screen.findByRole('list', { name: '权限项树' }))
  await user.click(await matrixTree.findByLabelText(/组织管理/))
  await user.click(screen.getByRole('tab', { name: '2. 按钮权限' }))
  await user.click(await within(await screen.findByRole('list', { name: '权限项树' })).findByLabelText(/新建组织/))
  await user.click(screen.getByRole('button', { name: '保存权限' }))
  expect(saveSubjectAuthorize).toHaveBeenCalledWith(
    space.tenantId,
    'role',
    role.id,
    expect.objectContaining({ menuIds: ['m-home', 'm-org'], buttonIds: ['b-create'] }),
  )
})

it('审计抽屉展示哈希和脱敏载荷，模拟与 SSE 事件去重并可点开审批页签', async () => {
  const user = userEvent.setup()
  let stream: FakeEventSource
  class FakeEventSource extends EventTarget {
    close = vi.fn()
    constructor(readonly url: string) { super(); stream = this }
    push(item: ConsoleNotification) { this.dispatchEvent(new MessageEvent('notification', { data: JSON.stringify(item) })) }
  }
  vi.stubGlobal('EventSource', FakeEventSource)
  let notifications: Notifications = { unreadCount: 0, items: [], rules: [] }
  const markRead = vi.fn(async () => {
    notifications = { ...notifications, unreadCount: 0, items: notifications.items.map(item => ({ ...item, isRead: true })) }
  })
  const simulate = vi.fn(async () => { notifications = { ...notifications, unreadCount: 1, items: [notice] }; return notice })
  const { view } = await mount('?section=audit-notify', {
    spaces: async () => ({ items: [space] }), notifications: async () => notifications, simulateNotification: simulate, readNotification: markRead,
    auditOverview: async () => ({ chainValid: true, latestBlock: 42, todayLogins: 18, todayFailedLogins: 1, activePushSubscribers: 2, todayNotifications: 0 }),
    auditOperations: async () => ({ total: 1, items: [{ id: 'audit-1', sequence: 42, occurredAt: time, actor: '示例管理员', tenantId: space.tenantId,
      category: 'approval', action: 'invitation.approved', summary: '审批示例申请', status: 'succeeded', previousHash: 'sha256:previous',
      entryHash: 'sha256:current', payloadJson: '{"email":"***"}' }] }),
  })
  expect(await screen.findByText('校验通过')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '操作与审批哈希链审计' }))
  await user.click(await screen.findByRole('button', { name: '查看详情' }))
  const drawer = within(screen.getByRole('dialog', { name: '审计链详情' }))
  expect(drawer.getByText('sha256:current')).toBeTruthy()
  expect(drawer.getByText(/"email": "\*\*\*"/)).toBeTruthy()
  await user.click(drawer.getByRole('button', { name: '关闭审计链详情' }))
  await user.click(screen.getByRole('button', { name: '消息通知与前端推送' }))
  await user.click(screen.getByRole('button', { name: '模拟推送一条新入组消息到前端' }))
  expect(simulate).toHaveBeenCalledWith({ category: 'approval' })
  expect(stream!.url).toBe('/api/integrations/notifications/stream')
  expect(within(screen.getByRole('status')).getByText(notice.title)).toBeTruthy()
  act(() => stream!.push(notice))
  await user.click(await screen.findByRole('button', { name: '消息通知，1 条未读' }))
  const messages = within(screen.getByRole('dialog', { name: '消息通知' }))
  await user.click(messages.getByRole('button', { name: '入组审批' }))
  await user.click(messages.getByLabelText('仅显示未读'))
  await user.click(messages.getByRole('button', { name: /一条新的入组申请/ }))
  await screen.findByRole('heading', { name: '用户管理' })
  expect(location.search).toBe('?section=invitations&view=approvals')
  expect(markRead).toHaveBeenCalledWith(notice.id)
  const remote = { ...notice, id: 'remote-notice', title: '另一条审批消息' }
  notifications = { ...notifications, unreadCount: 1, items: [remote, ...notifications.items] }
  act(() => stream!.push(remote))
  await screen.findByRole('button', { name: '消息通知，1 条未读' })
  expect(within(await screen.findByRole('status')).getByText(remote.title)).toBeTruthy()
  view.unmount()
  expect(stream!.close).toHaveBeenCalledTimes(1)
})

it('从组织目录发起邀请会带入同一空间的选定部门进入邀请成员工作台', async () => {
  const user = userEvent.setup()
  await mount('?section=org-directory', {
    spaces: async () => ({ items: [space] }), organizationDirectory: async () => directory,
  })
  await user.click(await within(await screen.findByRole('region', { name: '组织树' })).findByRole('button', { name: /设计部/ }))
  await user.click(within(screen.getByRole('region', { name: '岗位树' })).getByRole('button', { name: /设计师/ }))
  expect(screen.queryByRole('button', { name: '发送邮件邀请' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '邀请成员' }))
  const cfg = within(await screen.findByRole('region', { name: '当前配置' }))
  expect(cfg.getByText('设计部')).toBeTruthy()
})

it('没有事件流时全局同步仍发现新消息，并支持全部已读', async () => {
  const user = userEvent.setup()
  let current: Notifications = { items: [], unreadCount: 0, rules: [] }
  const fetchFeed = vi.fn(async () => current)
  const markAll = vi.fn(async () => {
    current = { ...current, unreadCount: 0, items: current.items.map(item => ({ ...item, isRead: true })) }
  })
  await mount('?section=agent-services', { notifications: fetchFeed, readAllNotifications: markAll })
  await waitFor(() => expect(fetchFeed).toHaveBeenCalledTimes(1))
  current = { ...current, unreadCount: 1, items: [notice] }
  fireEvent(window, new Event('focus'))
  await user.click(await screen.findByRole('button', { name: '消息通知，1 条未读' }))
  await user.click(within(screen.getByRole('dialog', { name: '消息通知' })).getByRole('button', { name: '全部已读' }))
  expect(markAll).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(screen.queryByRole('button', { name: '消息通知，1 条未读' })).toBeNull())
})

it('组织管理支持穿梭选择现有用户、附加与移除岗位角色，以及组织/岗位宽屏折叠切换', async () => {
  const user = userEvent.setup()
  const candidate: Member = {
    ...member, membershipId: 'member-2', personId: 'person-2', account: 'candidate', displayName: '待定岗员工',
    primaryOrgId: 'company', primaryOrgName: '示例公司', primaryPositionId: null, primaryPositionName: null,
  }
  let boundMembers: Member[] = [member]
  let rolesList: Role[] = [
    { id: 'role-pos-1', name: '工艺审核岗权限', code: 'role.pos.audit', category: 'position', isSystem: false,
      dataScope: 'dept', menuIds: ['home'], actionCodes: [], description: '赋予岗位工艺路线放行权限', bindings: [] },
  ]
  const batchMembers = vi.fn<OperationsApi['batchMembers']>(async (_tenant, input) => {
    if (input.action === 'bind_node') boundMembers = [...boundMembers, candidate]
    if (input.action === 'unbind_node') boundMembers = boundMembers.filter(m => !input.membershipIds.includes(m.membershipId))
    return { affected: input.membershipIds.length }
  })
  const createRoleBinding = vi.fn<OperationsApi['createRoleBinding']>(async (_tenant, roleId, input) => {
    const binding = { id: 'bind-' + roleId, ...input }
    rolesList = rolesList.map(r => r.id === roleId ? { ...r, bindings: [...r.bindings, binding] } : r)
    return binding
  })
  const deleteRoleBinding = vi.fn<OperationsApi['deleteRoleBinding']>(async (_tenant, roleId, bindingId) => {
    rolesList = rolesList.map(r => r.id === roleId ? { ...r, bindings: r.bindings.filter(b => b.id !== bindingId) } : r)
  })
  await mount('?section=org-directory', {
    spaces: async () => ({ items: [space] }),
    organizationDirectory: async () => directory,
    members: async (_tenant, query) => query?.positionId === 'designer'
      ? { total: boundMembers.length, items: boundMembers }
      : { total: 2, items: [member, candidate] },
    batchMembers,
    rbac: async () => ({ roles: rolesList, identities: [] }),
    createRoleBinding,
    deleteRoleBinding,
  })

  const org = within(await screen.findByRole('region', { name: '组织树' }))
  await user.click(org.getByRole('button', { name: '展开组织面板' }))
  expect(screen.queryByRole('region', { name: '岗位树' })).toBeNull()
  await user.click(org.getByRole('button', { name: '收起组织面板' }))
  expect(screen.getByRole('region', { name: '岗位树' })).toBeTruthy()

  await user.click(await org.findByRole('button', { name: /设计部/ }))
  await user.click(within(screen.getByRole('region', { name: '岗位树' })).getByRole('button', { name: /设计师/ }))

  // 1. 穿梭选择现有用户加入当前岗位，再从当前岗位移除（不删账号）
  await user.click(screen.getByRole('button', { name: '添加用户' }))
  const userModal = within(await screen.findByRole('dialog', { name: '选择用户' }))
  const candidateList = within(userModal.getByLabelText('候选用户列表'))
  await candidateList.findByText(/待定岗员工/)
  await user.click(candidateList.getByText(/待定岗员工/))
  expect(userModal.getByText('已选（1）')).toBeTruthy()
  await user.click(userModal.getByRole('button', { name: '确定' }))
  expect(batchMembers).toHaveBeenCalledWith(space.tenantId, {
    action: 'bind_node', membershipIds: ['member-2'], organizationId: 'department', positionId: 'designer',
  })
  const userTable = within(await screen.findByRole('table', { name: '用户列表' }))
  await userTable.findByText('待定岗员工')
  await user.click(userTable.getByRole('checkbox', { name: '选择 待定岗员工' }))
  await user.click(screen.getByRole('button', { name: '移除' }))
  await user.click(within(await screen.findByRole('dialog', { name: '移除节点成员' })).getByRole('button', { name: '移除' }))
  expect(batchMembers).toHaveBeenLastCalledWith(space.tenantId, {
    action: 'unbind_node', membershipIds: ['member-2'], organizationId: 'department', positionId: 'designer',
  })

  // 2. 切换至「岗位角色」，附加岗位角色并支持勾选移除
  await user.click(screen.getByRole('button', { name: '岗位角色' }))
  expect(screen.getByText('给当前岗位节点附加额外权限')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '添加岗位角色' }))
  const roleModal = within(await screen.findByRole('dialog', { name: '选择岗位角色' }))
  await user.click(within(roleModal.getByLabelText('候选角色列表')).getByText('工艺审核岗权限'))
  expect(roleModal.getByText('已选（1）')).toBeTruthy()
  await user.click(roleModal.getByRole('button', { name: '确定' }))
  expect(createRoleBinding).toHaveBeenCalledWith(space.tenantId, 'role-pos-1', {
    targetType: 'position', targetId: 'designer', targetName: '设计师',
  })
  const roleTable = within(await screen.findByRole('table', { name: '岗位角色' }))
  await roleTable.findByText('赋予岗位工艺路线放行权限')
  await user.click(roleTable.getByRole('checkbox', { name: '选择角色 工艺审核岗权限' }))
  await user.click(screen.getByRole('button', { name: '移除' }))
  await user.click(within(await screen.findByRole('dialog', { name: '移除岗位角色' })).getByRole('button', { name: '移除' }))
  expect(deleteRoleBinding).toHaveBeenCalledWith(space.tenantId, 'role-pos-1', 'bind-role-pos-1')
})

it('左侧导航折叠后展示分组图标磁贴，悬停或点击弹出白底圆角子菜单浮层并可直接跳转', async () => {
  const user = userEvent.setup()
  await mount('?section=org-directory', {
    spaces: async () => ({ items: [space] }), organizationDirectory: async () => directory,
  })
  await user.click(screen.getByRole('button', { name: '折叠侧栏菜单' }))
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  const activeGroupTile = nav.getByRole('button', { name: '系统权限' })
  expect(activeGroupTile.getAttribute('data-active')).toBe('true')

  const settingsGroupTile = nav.getByRole('button', { name: '系统设置' })
  fireEvent.mouseEnter(settingsGroupTile)
  const popover = within(await screen.findByRole('region', { name: '系统设置子菜单' }))
  expect(popover.getByRole('link', { name: '系统参数' })).toBeTruthy()
  await user.click(popover.getByRole('link', { name: '系统策略' }))
  expect(location.search).toBe('?section=system-strategy')
  expect(tabs().getByRole('tab', { name: '系统策略', selected: true })).toBeTruthy()
  expect(screen.queryByRole('region', { name: '系统设置子菜单' })).toBeNull()
})

it('智能服务、日志审计与系统权限各工作台均支持 JNPF 左侧分类树检索、折叠与隐藏/展开切换', async () => {
  const user = userEvent.setup()
  const sampleRole: Role = {
    id: 'role-admin',
    code: 'admin',
    name: '管理员',
    category: 'user',
    dataScope: 'all',
    isSystem: true,
    menuIds: [],
    actionCodes: [],
    description: '系统管理员',
    bindings: [],
  }
  await mount('?section=agent-services', {
    spaces: async () => ({ items: [space] }),
    agentServices: async () => ({ items: [service] }),
    auditOverview: async () => ({
      chainValid: true,
      latestBlock: 12,
      todayLogins: 3,
      todayFailedLogins: 0,
      activePushSubscribers: 1,
      todayNotifications: 2,
    }),
    notifications: async (): Promise<Notifications> => ({
      unreadCount: 0,
      items: [],
      rules: [],
    }),
    menus: async () => ({ items: [], apps: [] }),
    apps: async () => ({ items: [] }),
    organizationDirectory: async () => directory,
    members: async () => ({ total: 1, items: [member] }),
    invitations: async () => ({ invitations: [], applications: [pending] }),
    rbac: async () => ({
      roles: [sampleRole],
      identities: [{ id: 'id-1', code: 'admin_view', name: '管理视角', description: '', sortOrder: 1, isSystem: true, roleIds: ['role-admin'], lockedRoleIds: ['role-admin'], positionIds: [] }],
    }),
    subjectAuthorize: async (_t, subjectType, subjectId) => ({
      subjectType,
      subjectId,
      applications: [],
      menus: [],
      agentServices: [service],
      maxPermissions: null,
      grant: { menuIds: [], buttonIds: [], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: [] },
      ceiling: { menuIds: [], buttonIds: [], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: [] },
    }),
  })

  // 1. 智能服务：左侧分类树检索、按绑定智能体筛选、折叠/隐藏/展开与重置
  const agentPage = within(await screen.findByRole('region', { name: '智能服务' }))
  await user.click(await agentPage.findByRole('button', { name: /巡检助手/ }))
  await user.type(agentPage.getByLabelText('搜索服务分类'), '巡检')
  await user.clear(agentPage.getByLabelText('搜索服务分类'))
  await user.click(agentPage.getByRole('button', { name: '收起 绑定智能体' }))
  await user.click(agentPage.getByRole('button', { name: '展开 绑定智能体' }))
  await user.click(agentPage.getByRole('button', { name: '隐藏左侧分类' }))
  expect(agentPage.queryByRole('complementary', { name: '智能服务分类' })).toBeNull()
  await user.click(agentPage.getByRole('button', { name: '展开左侧分类' }))
  expect(agentPage.getByRole('complementary', { name: '智能服务分类' })).toBeTruthy()
  await user.click(agentPage.getByRole('button', { name: '重置' }))

  // 2. 日志审计与消息：切换至一级模块「系统管理」，验证左侧树分组收起展开、隐藏与展开
  await user.click(screen.getByRole('button', { name: '系统管理' }))
  const nav = menu()
  const auditGroup = nav.getByRole('button', { name: '系统日志与消息' })
  if (auditGroup.getAttribute('aria-expanded') === 'false') await user.click(auditGroup)
  await user.click(nav.getByRole('link', { name: '日志审计与消息' }))
  const auditPage = within(await screen.findByRole('region', { name: '日志审计与消息' }))
  await user.click(await auditPage.findByRole('button', { name: '收起 日志审计中心' }))
  await user.click(auditPage.getByRole('button', { name: '展开 日志审计中心' }))
  await user.click(auditPage.getByRole('button', { name: '隐藏左侧分类' }))
  await user.click(auditPage.getByRole('button', { name: '展开左侧分类' }))
  await user.click(auditPage.getByRole('button', { name: '重置' }))

  // 3. 系统权限各页（菜单管理、组织管理、用户管理、角色管理、身份管理、权限管理）左侧树隐藏与展开
  const permGroup = nav.getByRole('button', { name: '系统权限' })
  if (permGroup.getAttribute('aria-expanded') === 'false') await user.click(permGroup)

  await user.click(nav.getByRole('link', { name: '菜单管理' }))
  const menuPage = within(await screen.findByRole('region', { name: '菜单管理' }))
  await user.type(await menuPage.findByLabelText('搜索所属应用'), 'DSH')
  await user.click(menuPage.getByRole('button', { name: '隐藏左侧分类' }))
  await user.click(menuPage.getByRole('button', { name: '展开左侧分类' }))

  await user.click(nav.getByRole('link', { name: '组织管理' }))
  const orgPage = within(await screen.findByRole('region', { name: '组织管理' }))
  await user.click(await orgPage.findByRole('button', { name: '隐藏组织栏' }))
  await user.click(orgPage.getByRole('button', { name: '展开左侧分类' }))

  await user.click(nav.getByRole('link', { name: '用户管理' }))
  const usersPage = within(await screen.findByRole('region', { name: '用户管理' }))
  await user.click(await usersPage.findByRole('button', { name: '隐藏左侧分类' }))
  await user.click(usersPage.getByRole('button', { name: '展开左侧分类' }))

  await user.click(nav.getByRole('link', { name: '角色管理' }))
  const rolesPage = within(await screen.findByRole('region', { name: '角色管理' }))
  await user.click(await rolesPage.findByRole('button', { name: '隐藏左侧分类' }))
  await user.click(rolesPage.getByRole('button', { name: '展开左侧分类' }))

  await user.click(nav.getByRole('link', { name: '身份管理' }))
  const idPage = within(await screen.findByRole('region', { name: '身份管理' }))
  await user.click(await idPage.findByRole('button', { name: '隐藏左侧分类' }))
  await user.click(idPage.getByRole('button', { name: '展开左侧分类' }))

  await user.click(nav.getByRole('link', { name: '权限管理' }))
  const permPage = within(await screen.findByRole('region', { name: '权限管理' }))
  await user.click(await permPage.findByRole('button', { name: '隐藏左侧分类' }))
  await user.click(permPage.getByRole('button', { name: '展开左侧分类' }))
})
