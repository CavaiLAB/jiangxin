// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import {
  createApi, type AuditOverview, type ConsoleNotification, type EnterpriseSpace, type IdentityBundle,
  type Invitation, type JoinApplication, type LoginEvent, type Member, type NotificationRule,
  type OperationEvent, type OperationsApi, type OrganizationDirectory, type Position, type Role,
} from '../src/api'
import { encodeQrMatrix } from '../src/pages/qr-code'
import { createConsoleHost } from '../src/host'

const now = '2026-12-10T05:00:00Z'
const space: EnterpriseSpace = {
  tenantId: 'tenant-cov',
  code: 'cov',
  name: '覆盖验证空间',
  status: 'active',
  memberCount: 2,
  pendingApprovalCount: 1,
  createdAt: now,
}

const baseDirectory: OrganizationDirectory = {
  organizations: [
    { id: 'org-co', parentId: null, code: 'co', orgType: 'company', name: '匠心总部', status: 'active', sortOrder: 0, depth: 0, leaderMembershipId: null, leaderName: null },
    { id: 'org-dept', parentId: 'org-co', code: 'dept', orgType: 'dept', name: '制造部', status: 'active', sortOrder: 1, depth: 1, leaderMembershipId: null, leaderName: null },
  ],
  positions: [
    { id: 'pos-eng', organizationId: 'org-dept', parentPositionId: null, code: 'eng', name: '工艺工程师', isDefault: true, isResponsible: false, status: 'active', maxHolders: null, mutexPositionIds: [], prerequisitePositionIds: [] },
  ],
  groups: [
    { id: 'grp-1', name: '白班巡检组', memberCount: 1 },
  ],
}

const sampleMember: Member = {
  membershipId: 'mem-1',
  personId: 'per-1',
  account: 'zhangsan',
  email: 'zhangsan@example.test',
  phone: null,
  displayName: '张三',
  status: 'active',
  isLeader: false,
  primaryOrgId: 'org-dept',
  primaryOrgName: '制造部',
  primaryPositionId: 'pos-eng',
  primaryPositionName: '工艺工程师',
  secondaryOrgNames: ['总装车间'],
  groupIds: ['grp-1'],
  roleNames: ['班组长'],
  createdAt: now,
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
    session: async () => ({ subject: 'admin-cov', displayName: '测试管理员' }),
    enterprise: async () => ({
      configured: false,
      revision: 0,
      name: '',
      shortName: '',
      code: null,
      industry: null,
      portalTitle: '匠心平台',
      welcomeMessage: null,
      logoDataUrl: null,
      contactName: '',
      contactEmail: '',
      contactPhone: '',
      updatedAt: null,
    }),
    loginMethods: async () => ({
      revision: 1,
      methods: [
        { id: 'password' as const, web: true, desktop: true, available: true, reason: null },
        { id: 'email' as const, web: true, desktop: true, available: true, reason: null },
      ],
      sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' as const },
      terms: { serviceUrl: null, privacyUrl: null },
      email: { enterpriseOnly: true, allowedDomains: ['example.test'] },
      wechat: { enabled: true, quickLoginEnabled: true, appId: null, hasAppSecret: false, environmentVersion: 'release' as const, fromDeployment: false },
    }),
    catalog: async () => ({ models: [], upstreams: [] }),
    integrations: async () => ({ revision: 0, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null } }),
    consoleAccess: async () => ({
      allowed: true,
      hasConsoleMenus: true,
      isPlatform: true,
      isAdministrator: true,
      workspaceName: '平台管理',
      consoleMenuIds: [],
      authorizedApps: [
        { code: 'compute_inference', name: '算力与推理', kind: 'official' as const, icon: 'bi:gpu-card', entryUrl: '/admin/?app=compute_inference&section=models', description: '', deliveryMode: 'builtin_plugin' as const, openMode: 'embed_menu' as const },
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

it('平台推理角色可绑定菜单读权限和操作权限，并支持空间应用内角色自授权', async () => {
  const user = userEvent.setup()
  const view = 'kun.model-gateway:compute:read'
  const manage = 'kun.model-gateway:deployment:write'
  const savePlatformModelRole = vi.fn<OperationsApi['savePlatformModelRole']>(async () => {})
  const saveAppRoleGrant = vi.fn<OperationsApi['saveAppRoleGrant']>(async (_t, _code, input) => ({
    appCode: 'compute_inference',
    appName: '算力与推理',
    menus: [{ id: 'models', code: 'inference.models', name: '模型服务', buttons: [{ id: 'b-1', code: 'model.test', name: '在线探测模型可用性' }] }],
    roles: [{
      roleId: input.roleId,
      roleCode: 'role.developer',
      roleName: '开发者',
      category: 'user',
      isSystem: true,
      appAuthorized: input.appAuthorized,
      menuCodes: input.menuCodes,
      buttonCodes: input.buttonCodes,
    }],
  }))
  await mount('?section=inference-permissions', {
    platformModelRoles: async () => ({ roles: [], permissions: [view, manage] }),
    savePlatformModelRole,
    appGrants: async () => ({
      appCode: 'compute_inference',
      appName: '算力与推理',
      menus: [{ id: 'models', code: 'inference.models', name: '模型服务', buttons: [{ id: 'b-1', code: 'model.test', name: '在线探测模型可用性' }] }],
      roles: [{
        roleId: 'role-dev-1',
        roleCode: 'role.developer',
        roleName: '开发者',
        category: 'user',
        isSystem: true,
        appAuthorized: false,
        menuCodes: [],
        buttonCodes: [],
      }],
    }),
    saveAppRoleGrant,
  })
  await user.click(await screen.findByRole('button', { name: '新建平台推理角色' }))
  const form = within(await screen.findByRole('dialog', { name: '新建平台推理角色' }))
  await user.type(form.getByLabelText('角色编码'), 'platform.inference')
  await user.type(form.getByLabelText('平台用户标识'), 'observer{enter}operator')
  await user.click(form.getByRole('checkbox', { name: '查看算力概览、监控与计算资源' }))
  await user.click(form.getByRole('checkbox', { name: '创建推理部署与扩缩副本' }))
  await user.click(form.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(savePlatformModelRole).toHaveBeenCalledWith({
    code: 'platform.inference', permissions: [view, manage], members: ['observer', 'operator'],
  }))

  await user.click(screen.getByRole('tab', { name: '空间应用授权' }))
  await user.click(await screen.findByRole('checkbox', { name: '允许该角色访问「算力与推理」应用' }))
  await user.click(screen.getByRole('checkbox', { name: /模型服务/ }))
  await user.click(screen.getByRole('checkbox', { name: '在线探测模型可用性' }))
  await user.click(screen.getByRole('button', { name: '保存角色授权' }))
  await waitFor(() => expect(saveAppRoleGrant).toHaveBeenCalledWith(space.tenantId, 'compute_inference', {
    roleId: 'role-dev-1',
    appAuthorized: true,
    menuCodes: ['inference.models'],
    buttonCodes: ['model.test'],
  }))
})

it('智能中心应用内授权支持配置角色菜单、操作权限与智能体服务调用范围', async () => {
  const user = userEvent.setup()
  const saveAppRoleGrant = vi.fn<OperationsApi['saveAppRoleGrant']>(async (_t, _code, input) => ({
    appCode: 'intelligence_center',
    appName: '智能中心',
    menus: [{ id: 'agent-services', code: 'intel.agents', name: '智能服务', buttons: [{ id: 'b-ag-1', code: 'agent.create', name: '新建智能服务' }] }],
    agentServices: [{ id: 'mainWorkspace', name: '主工作台智能体', code: 'main', agentName: 'main', type: 'builtin', description: '默认智能体', updatedAt: now }],
    roles: [{
      roleId: input.roleId,
      roleCode: 'role.developer',
      roleName: '开发者',
      category: 'user',
      isSystem: true,
      appAuthorized: input.appAuthorized,
      menuCodes: input.menuCodes,
      buttonCodes: input.buttonCodes,
      agentServiceIds: input.agentServiceIds,
    }],
  }))
  await mount('?section=intelligence-permissions', {
    appGrants: async () => ({
      appCode: 'intelligence_center',
      appName: '智能中心',
      menus: [{ id: 'agent-services', code: 'intel.agents', name: '智能服务', buttons: [{ id: 'b-ag-1', code: 'agent.create', name: '新建智能服务' }] }],
      agentServices: [{ id: 'mainWorkspace', name: '主工作台智能体', code: 'main', agentName: 'main', type: 'builtin', description: '默认智能体', updatedAt: now }],
      roles: [{
        roleId: 'role-dev-1',
        roleCode: 'role.developer',
        roleName: '开发者',
        category: 'user',
        isSystem: true,
        appAuthorized: false,
        menuCodes: [],
        buttonCodes: [],
        agentServiceIds: [],
      }],
    }),
    saveAppRoleGrant,
  })
  await user.click(await screen.findByRole('checkbox', { name: /允许该角色访问「智能中心」应用/ }))
  await user.click(screen.getByRole('checkbox', { name: /intel\.agents/ }))
  await user.click(screen.getByRole('checkbox', { name: '新建智能服务' }))
  await user.click(screen.getByRole('checkbox', { name: '允许调用该智能体' }))
  await user.click(screen.getByRole('button', { name: '保存角色授权' }))
  await waitFor(() => expect(saveAppRoleGrant).toHaveBeenCalledWith(space.tenantId, 'intelligence_center', {
    roleId: 'role-dev-1',
    appAuthorized: true,
    menuCodes: ['intel.agents'],
    buttonCodes: ['agent.create'],
    agentServiceIds: ['mainWorkspace'],
  }))
})

it('角色与身份权限工作台支持角色增删改、用户绑定与解绑以及标准化身份管理', async () => {
  const user = userEvent.setup()
  let roles: Role[] = [
    {
      id: 'role-1',
      code: 'role.leader',
      name: '班组长',
      description: '车间班组日常调度',
      category: 'user',
      isSystem: false,
      dataScope: 'dept',
      menuIds: ['home'],
      actionCodes: [],
      bindings: [],
    },
  ]
  let identities: IdentityBundle[] = []

  const saveRole = vi.fn<OperationsApi['saveRole']>(async (_t, input, id) => {
    if (id) {
      const updated = { ...roles.find(r => r.id === id)!, ...input }
      roles = roles.map(r => r.id === id ? updated : r)
      return updated
    }
    const created: Role = { ...input, id: 'role-2', isSystem: false, bindings: [] }
    roles = [...roles, created]
    return created
  })
  const deleteRole = vi.fn<OperationsApi['deleteRole']>(async (_t, id) => {
    roles = roles.filter(r => r.id !== id)
  })
  const createRoleBinding = vi.fn<OperationsApi['createRoleBinding']>(async (_t, roleId, input) => {
    const binding = { id: 'bind-1', ...input }
    roles = roles.map(r => r.id === roleId ? { ...r, bindings: [...r.bindings, binding] } : r)
    return binding
  })
  const deleteRoleBinding = vi.fn<OperationsApi['deleteRoleBinding']>(async (_t, roleId, bindId) => {
    roles = roles.map(r => r.id === roleId ? { ...r, bindings: r.bindings.filter(b => b.id !== bindId) } : r)
  })
  const saveIdentity = vi.fn<OperationsApi['saveIdentity']>(async (_t, input, id) => {
    const saved: IdentityBundle = { ...input, id: id ?? 'ident-1' }
    identities = [...identities.filter(i => i.id !== saved.id), saved]
    return saved
  })
  const deleteIdentity = vi.fn<OperationsApi['deleteIdentity']>(async (_t, id) => {
    identities = identities.filter(i => i.id !== id)
  })

  await mount('?section=roles-permissions', {
    organizationDirectory: async () => baseDirectory,
    members: async () => ({ items: [sampleMember], total: 1 }),
    rbac: async () => ({ roles, identities }),
    saveRole,
    deleteRole,
    createRoleBinding,
    deleteRoleBinding,
    saveIdentity,
    deleteIdentity,
  })

  await screen.findByRole('heading', { name: '班组长' })

  // 添加绑定并移除绑定
  await user.click(screen.getByRole('button', { name: '添加用户' }))
  const bindDialog = within(await screen.findByRole('dialog', { name: '选择用户' }))
  await user.type(bindDialog.getByLabelText('搜索候选对象'), '张')
  await user.click(await within(bindDialog.getByLabelText('候选对象列表')).findByText('张三'))
  await user.click(bindDialog.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(createRoleBinding).toHaveBeenCalledWith(space.tenantId, 'role-1', {
    targetType: 'member',
    targetId: 'mem-1',
    targetName: '张三',
  }))

  await user.click(await within(screen.getByRole('table', { name: '角色成员列表' })).findByRole('button', { name: '移除' }))
  await user.click(within(screen.getByRole('dialog', { name: '移除角色绑定' })).getByRole('button', { name: '移除' }))
  await waitFor(() => expect(deleteRoleBinding).toHaveBeenCalledWith(space.tenantId, 'role-1', 'bind-1'))

  // 新建、编辑、删除角色
  await user.click(screen.getByRole('button', { name: '新建角色' }))
  const createDialog = within(screen.getByRole('dialog', { name: '新建用户角色' }))
  await user.type(createDialog.getByLabelText('角色名称 *'), '质检员')
  await user.type(createDialog.getByLabelText('角色编码'), 'role.qa')
  await user.type(createDialog.getByLabelText('角色说明'), '负责来料质检')
  await user.click(createDialog.getByRole('button', { name: '保存' }))
  await screen.findByRole('heading', { name: '质检员' })

  await user.click(screen.getByRole('button', { name: '编辑角色' }))
  const editDialog = within(screen.getByRole('dialog', { name: '编辑用户角色' }))
  await user.clear(editDialog.getByLabelText('角色说明'))
  await user.type(editDialog.getByLabelText('角色说明'), '负责来料与出货质检')
  await user.click(editDialog.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveRole).toHaveBeenCalledTimes(2))

  await user.click(screen.getByRole('button', { name: '删除角色' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除角色' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteRole).toHaveBeenCalledWith(space.tenantId, 'role-2'))

  // 切换到独立「身份管理」页面：新建、编辑、关联角色与岗位、删除
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '身份管理' }))
  await user.click(await screen.findByRole('button', { name: '新建身份' }))
  const idCreate = within(screen.getByRole('dialog', { name: '新建身份' }))
  await user.type(idCreate.getByLabelText('身份名称 *'), '制造班组标准身份')
  await user.type(idCreate.getByLabelText('身份编码'), 'id.mfg.lead')
  await user.type(idCreate.getByLabelText('身份描述'), '含班组长角色与工艺岗位')
  await user.click(idCreate.getByRole('button', { name: '保存' }))
  await screen.findByRole('heading', { name: '制造班组标准身份' })

  await user.click(screen.getByRole('button', { name: '添加用户角色' }))
  const roleObjPicker = within(screen.getByRole('dialog', { name: '选择用户角色' }))
  await user.click(within(roleObjPicker.getByLabelText('候选列表')).getByText('班组长'))
  await user.click(roleObjPicker.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(saveIdentity).toHaveBeenCalledTimes(2))

  await user.click(screen.getByRole('button', { name: '编辑身份' }))
  const idEdit = within(screen.getByRole('dialog', { name: '编辑身份' }))
  await user.click(idEdit.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveIdentity).toHaveBeenCalledTimes(3))

  await user.click(screen.getByRole('button', { name: '删除身份' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除身份' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteIdentity).toHaveBeenCalledWith(space.tenantId, 'ident-1'))
})

it('用户管理与邀请支持用户组增删、成员批量调岗、部门链接邀请、撤销邀请与驳回申请', async () => {
  const user = userEvent.setup()
  let directory = baseDirectory
  let invitations: Invitation[] = [
    {
      id: 'inv-link-1',
      kind: 'link',
      targetEmail: null,
      organizationId: 'org-dept',
      organizationName: '制造部',
      positionId: 'pos-eng',
      positionName: '工艺工程师',
      roleId: null,
      inviteUrl: 'https://example.test/login/invite?token=dept-link',
      status: 'active',
      emailDelivered: false,
      emailError: null,
      expiresAt: now,
      createdAt: now,
    },
  ]
  let applications: JoinApplication[] = [
    {
      id: 'app-reject-1',
      invitationId: 'inv-link-1',
      tenantId: space.tenantId,
      tenantName: space.name,
      email: 'visitor@example.test',
      displayName: '外部访客',
      organizationId: 'org-dept',
      organizationName: '制造部',
      positionId: null,
      positionName: null,
      roleId: null,
      remark: '申请加入制造部',
      status: 'pending_approval',
      submittedAt: now,
      reviewedAt: null,
      reviewedBy: null,
      reviewNote: null,
    },
  ]

  const createGroup = vi.fn<OperationsApi['createGroup']>(async (_t, input) => {
    const created = { id: 'grp-2', name: input.name, memberCount: 0 }
    directory = { ...directory, groups: [...directory.groups, created] }
    return created
  })
  const deleteGroup = vi.fn<OperationsApi['deleteGroup']>(async (_t, id) => {
    directory = { ...directory, groups: directory.groups.filter(g => g.id !== id) }
  })
  const batchMembers = vi.fn<OperationsApi['batchMembers']>(async () => ({ affected: 1 }))
  const createInvitations = vi.fn<OperationsApi['createInvitations']>(async () => ({ items: invitations }))
  const revokeInvitation = vi.fn<OperationsApi['revokeInvitation']>(async (_t, id) => {
    invitations = invitations.map(i => i.id === id ? { ...i, status: 'revoked' } : i)
  })
  const rejectApplication = vi.fn<OperationsApi['rejectApplication']>(async (_t, id, input) => {
    applications = applications.map(a => a.id === id ? { ...a, status: 'rejected', reviewNote: input.reviewNote ?? null } : a)
    return { status: 'rejected' as const }
  })

  await mount('?section=invitations', {
    organizationDirectory: async () => directory,
    rbac: async () => ({ roles: [], identities: [] }),
    members: async () => ({ items: [sampleMember], total: 1 }),
    invitations: async () => ({ invitations, applications }),
    createGroup,
    deleteGroup,
    batchMembers,
    createInvitations,
    revokeInvitation,
    rejectApplication,
  })

  await screen.findByText('张三')

  // 搜索与重置、全选与批量调整岗位
  await user.type(screen.getByLabelText('关键词'), '张三')
  await user.click(screen.getByLabelText('状态'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '正常' }))
  await user.click(screen.getByRole('button', { name: '查询' }))
  await user.click(screen.getByRole('button', { name: '重置' }))

  await user.click(screen.getByRole('checkbox', { name: '全选本页用户' }))
  await user.click(screen.getAllByRole('button', { name: '调整岗位' })[0]!)
  const assignDialog = within(screen.getByRole('dialog', { name: '调整岗位用户' }))
  await user.click(assignDialog.getByLabelText('归属组织'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: '制造部' }))
  await user.click(assignDialog.getByLabelText('主岗位'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: /工艺工程师/ }))
  await user.type(assignDialog.getByLabelText('原因'), '调入工艺组')
  await user.click(assignDialog.getByRole('button', { name: '调整岗位' }))
  await waitFor(() => expect(batchMembers).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    action: 'assign_position',
    membershipIds: ['mem-1'],
    organizationId: 'org-dept',
    positionId: 'pos-eng',
    reason: '调入工艺组',
  })))

  // 用户组新建与删除
  await user.click(screen.getByRole('button', { name: '新建用户组' }))
  const grpDialog = within(screen.getByRole('dialog', { name: '新建用户组' }))
  await user.type(grpDialog.getByLabelText('用户组名称'), '夜班巡检组')
  await user.click(grpDialog.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(createGroup).toHaveBeenCalledWith(space.tenantId, { name: '夜班巡检组' }))

  await user.click(await screen.findByRole('button', { name: '删除用户组 夜班巡检组' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除用户组' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteGroup).toHaveBeenCalledWith(space.tenantId, 'grp-2'))

  // 确认工具栏与左侧树已移除发送邮件邀请、生成部门邀请链接、第三方同步及已发邮件与邀请链接入口，仅保留待审批入组申请与邀请成员
  expect(screen.queryByRole('button', { name: '发送邮件邀请' })).toBeNull()
  expect(screen.queryByRole('button', { name: '生成部门邀请链接' })).toBeNull()
  expect(screen.queryByRole('button', { name: '第三方同步' })).toBeNull()
  expect(screen.queryByRole('button', { name: /已发邮件与邀请链接/ })).toBeNull()

  // 入组申请驳回并查看已处理申请（唯一保留的左侧审批入口）
  await user.click(screen.getByRole('button', { name: /待审批入组申请/ }))
  await user.click(await screen.findByRole('button', { name: '驳回' }))
  const rejectDialog = within(screen.getByRole('dialog', { name: '驳回入组申请' }))
  await user.type(rejectDialog.getByLabelText('驳回原因'), '非本部门编制')
  await user.click(rejectDialog.getByRole('button', { name: '确认驳回' }))
  await waitFor(() => expect(rejectApplication).toHaveBeenCalledWith(space.tenantId, 'app-reject-1', { reviewNote: '非本部门编制' }))
  await user.click(screen.getByLabelText('包含已处理申请'))
  await screen.findByText('非本部门编制')

  // 直链路由（?section=invitations&view=send 与 ?section=invitations&view=history）兼容保持正常
  cleanup()
  await mount('?section=invitations&view=send', {
    organizationDirectory: async () => directory,
    rbac: async () => ({ roles: [], identities: [] }),
    members: async () => ({ items: [sampleMember], total: 1 }),
    invitations: async () => ({ invitations, applications }),
    createInvitations,
    revokeInvitation,
  })
  const mailDrawer = within(await screen.findByRole('dialog', { name: '发送邮件邀请' }))
  await user.type(mailDrawer.getByLabelText('受邀人邮箱'), 'not-an-email')
  await user.click(mailDrawer.getByRole('button', { name: '发送邮件邀请' }))
  await mailDrawer.findByText('请输入有效的邮箱地址。')
  await user.clear(mailDrawer.getByLabelText('受邀人邮箱'))
  await user.type(mailDrawer.getByLabelText('受邀人邮箱'), 'ok@example.test')
  await user.click(mailDrawer.getByRole('button', { name: '发送邮件邀请' }))
  await mailDrawer.findByText(/已创建 1 条邀请/)
  await user.click(mailDrawer.getByRole('button', { name: '完成' }))
  await user.click(await screen.findByRole('button', { name: '撤销' }))
  await user.click(within(screen.getByRole('dialog', { name: '撤销邀请' })).getByRole('button', { name: '撤销' }))
  await waitFor(() => expect(revokeInvitation).toHaveBeenCalledWith(space.tenantId, 'inv-link-1'))
})

it('日志审计与消息支持空间筛选、操作审计详情抽屉、模拟消息推送与订阅规则保存', async () => {
  const user = userEvent.setup()
  const overview: AuditOverview = {
    chainValid: true,
    latestBlock: 12,
    todayLogins: 8,
    todayFailedLogins: 1,
    activePushSubscribers: 3,
    todayNotifications: 5,
  }
  const loginEvents: LoginEvent[] = [
    {
      id: 'lg-1',
      occurredAt: now,
      account: 'zhangsan',
      displayName: '张三',
      tenantId: space.tenantId,
      clientId: 'jx-console',
      channel: 'password',
      ipAddress: '10.0.0.8',
      userAgent: 'Mozilla/5.0',
      outcome: 'succeeded',
      reason: null,
    },
  ]
  const opEvents: OperationEvent[] = [
    {
      id: 'op-1',
      sequence: 12,
      occurredAt: now,
      actor: '测试管理员',
      tenantId: space.tenantId,
      category: 'org',
      action: 'org.create',
      summary: '创建制造部',
      status: 'succeeded',
      previousHash: 'sha256:0000111122223333',
      entryHash: 'sha256:444455556666777788889999',
      payloadJson: '{"orgName":"制造部"}',
    },
  ]
  let rules: NotificationRule[] = [
    { category: 'approval', label: '入组审批通知', sseEnabled: true, emailEnabled: false },
  ]
  const saveNotificationRules = vi.fn<OperationsApi['saveNotificationRules']>(async next => { rules = next })
  const simulateNotification = vi.fn<OperationsApi['simulateNotification']>(async (): Promise<ConsoleNotification> => ({
    id: 'sim-1',
    category: 'approval',
    title: '模拟入组通知',
    body: '张三提交了入组申请',
    linkRoute: 'invitations',
    auditRef: 'op-1',
    isRead: false,
    emailStatus: 'sent',
    createdAt: now,
  }))

  await mount('?section=audit-notify', {
    auditOverview: async () => overview,
    auditLogins: async () => ({ items: loginEvents, total: 1 }),
    auditOperations: async () => ({ items: opEvents, total: 1 }),
    auditRuntimeLogs: async () => ({
      source: 'in_memory_otel',
      edition: 'standalone',
      host: 'standalone-node-01',
      capturedLogCount: 1,
      total: 1,
      items: [{
        timestamp: now,
        level: 'WARN',
        service: 'kun-platform',
        category: 'Kun.Identity.Server',
        message: '单机版进程内运行日志采样记录',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
        host: 'standalone-node-01',
        attributes: { env: 'standalone' },
      }],
    }),
    notifications: async () => ({ unreadCount: 0, items: [], rules }),
    saveNotificationRules,
    simulateNotification,
  })

  await screen.findByText('校验通过')
  await user.click(screen.getByLabelText('审计范围'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '指定企业空间' }))

  // 切换到操作与审批哈希链审计并查看详情
  await user.click(screen.getByRole('button', { name: '操作与审批哈希链审计' }))
  await user.click(screen.getByLabelText('类别'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '组织' }))
  await user.click(screen.getByRole('button', { name: '查询' }))
  await user.click(await screen.findByRole('button', { name: '查看详情' }))
  const detailDrawer = within(screen.getByRole('dialog', { name: '审计链详情' }))
  expect(detailDrawer.getByText(/"orgName": "制造部"/)).toBeTruthy()
  await user.click(detailDrawer.getByRole('button', { name: '关闭审计链详情' }))

  // 切换到消息通知与前端推送
  await user.click(screen.getByRole('button', { name: '消息通知与前端推送' }))
  await user.click(await screen.findByRole('button', { name: '模拟推送一条新入组消息到前端' }))
  await waitFor(() => expect(simulateNotification).toHaveBeenCalled())

  const smtpCheck = await screen.findByLabelText('SMTP 邮件通知')
  await user.click(smtpCheck)
  await user.click(screen.getByRole('button', { name: '保存订阅规则' }))
  await waitFor(() => expect(saveNotificationRules).toHaveBeenCalledWith([
    expect.objectContaining({ category: 'approval', emailEnabled: true }),
  ]))

  // 切换到单机运行日志并查看结构化详情
  await user.click(screen.getByRole('button', { name: '单机运行日志' }))
  expect(await screen.findByText('单机版进程内运行日志采样记录')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '详情' }))
  const runtimeModal = within(await screen.findByRole('dialog', { name: '运行日志详情' }))
  expect(runtimeModal.getByText('4bf92f3577b34da6a3ce929d0e0e4736')).toBeTruthy()
  await user.click(runtimeModal.getByRole('button', { name: '关闭日志详情' }))
})

it('组织管理支持新建空间、帮助说明、岗位增改、设置责任人与组织角色快速创建绑定，以及顶栏搜索与锁屏', async () => {
  const user = userEvent.setup()
  let directory = baseDirectory
  let roles: Role[] = []
  const createSpace = vi.fn<OperationsApi['createSpace']>(async input => ({
    tenantId: 'tenant-new',
    code: input.code,
    name: input.name,
    status: 'active',
    memberCount: 0,
    pendingApprovalCount: 0,
    createdAt: now,
  }))
  const savePosition = vi.fn<OperationsApi['savePosition']>(async (_t, input, id): Promise<Position> => {
    const saved: Position = { ...input, id: id ?? 'pos-lead', status: 'active' }
    directory = { ...directory, positions: [...directory.positions.filter(p => p.id !== saved.id), saved] }
    return saved
  })
  const assignMember = vi.fn<OperationsApi['assignMember']>(async () => {})
  const saveRole = vi.fn<OperationsApi['saveRole']>(async (_t, input) => {
    const created: Role = { ...input, id: 'org-role-1', isSystem: false, bindings: [] }
    roles = [...roles, created]
    return created
  })
  const createRoleBinding = vi.fn<OperationsApi['createRoleBinding']>(async (_t, roleId, input) => {
    const binding = { id: 'org-bind-1', ...input }
    roles = roles.map(r => r.id === roleId ? { ...r, bindings: [...r.bindings, binding] } : r)
    return binding
  })

  await mount('?section=org-directory', {
    createSpace,
    organizationDirectory: async () => directory,
    members: async () => ({ items: [sampleMember], total: 1 }),
    rbac: async () => ({ roles, identities: [] }),
    savePosition,
    assignMember,
    saveRole,
    createRoleBinding,
  })

  // 顶部不再显示黄色警告提示条
  await screen.findByRole('region', { name: '组织树' })
  expect(screen.queryByText(/请查阅使用帮助/)).toBeNull()

  // 选中部门并设置责任人、新建岗位
  const orgTree = within(screen.getByRole('region', { name: '组织树' }))
  await user.click(orgTree.getByRole('button', { name: /制造部/ }))
  await user.click(await screen.findByRole('button', { name: '设为责任人' }))
  await user.click(within(screen.getByRole('dialog', { name: '设为责任人' })).getByRole('button', { name: '保存' }))
  await waitFor(() => expect(assignMember).toHaveBeenCalledWith(space.tenantId, 'mem-1', expect.objectContaining({ isLeader: true })))

  const posTree = within(screen.getByRole('region', { name: '岗位树' }))
  await user.click(posTree.getByRole('button', { name: '新建岗位' }))
  const posForm = within(screen.getByRole('dialog', { name: '新建岗位' }))
  await user.type(posForm.getByLabelText(/岗位名称/), '车间主任')
  await user.type(posForm.getByLabelText('岗位编码'), 'director')
  await user.click(posForm.getByLabelText('责任岗位'))
  await user.click(posForm.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(savePosition).toHaveBeenCalled())

  // 岗位角色页签与快速新建角色绑定
  await user.click(screen.getByRole('button', { name: '岗位角色' }))
  await user.click(await screen.findByRole('button', { name: '添加岗位角色' }))
  const roleModal = within(screen.getByRole('dialog', { name: '选择岗位角色' }))
  await user.click(roleModal.getByRole('button', { name: '新建岗位角色' }))
  await user.type(roleModal.getByLabelText('新角色名称'), '主任排产角色')
  await user.type(roleModal.getByLabelText('新角色编码'), 'role.pos.plan')
  await user.click(roleModal.getByRole('button', { name: '创建并选中' }))
  await waitFor(() => expect(saveRole).toHaveBeenCalled())
  await user.click(roleModal.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(createRoleBinding).toHaveBeenCalled())

  // 新建企业空间
  await user.click(screen.getByRole('button', { name: '新建企业空间' }))
  const spaceForm = within(screen.getByRole('dialog', { name: '新建企业空间' }))
  await user.type(spaceForm.getByLabelText('企业空间名称'), '新分厂空间')
  await user.type(spaceForm.getByLabelText('企业空间编码'), 'plant2')
  await user.click(spaceForm.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(createSpace).toHaveBeenCalledWith({ code: 'plant2', name: '新分厂空间' }))

  // 全局搜索、顶栏工具与工作区锁屏解锁
  await user.click(screen.getByRole('button', { name: '折叠侧栏菜单' }))
  await user.click(screen.getByRole('button', { name: '展开侧栏菜单' }))
  await user.click(screen.getByRole('button', { name: '全局搜索' }))
  const searchDialog = within(await screen.findByRole('dialog', { name: '全局搜索' }))
  await user.type(searchDialog.getByLabelText('搜索管理端页面'), '概览')
  await user.click(searchDialog.getByRole('button', { name: /概览/ }))
  await screen.findByText('快速开始：完成匠心工业平台底座初始化')
  expect(screen.queryByRole('button', { name: '折叠侧栏菜单' })).toBeNull()

  await user.click(screen.getByRole('button', { name: '刷新当前页' }))

  await user.click(screen.getByRole('button', { name: '锁屏' }))
  const lockSet = within(await screen.findByRole('dialog', { name: '设置本次锁屏口令' }))
  await user.type(lockSet.getByLabelText('锁屏口令'), '1234')
  await user.click(lockSet.getByRole('button', { name: '锁定工作区' }))

  const lockedModal = within(await screen.findByRole('dialog', { name: '工作区已锁定' }))
  await user.type(lockedModal.getByLabelText('锁屏口令'), '0000')
  await user.click(lockedModal.getByRole('button', { name: '解锁返回工作区' }))
  await lockedModal.findByText('口令不正确，请重试。')
  await user.clear(lockedModal.getByLabelText('锁屏口令'))
  await user.type(lockedModal.getByLabelText('锁屏口令'), '1234')
  await user.click(lockedModal.getByRole('button', { name: '解锁返回工作区' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '工作区已锁定' })).toBeNull())
})

it('邀请成员三卡工作台支持邀请码/链接/二维码、编辑部门与全局邀请配置、申请列表筛选审批及表格列展示设置', async () => {
  const user = userEvent.setup()
  const directory: OrganizationDirectory = {
    ...baseDirectory,
    organizations: [
      { id: 'org-root', parentId: null, orgType: 'company', name: '英伟达', code: 'nvidia', sortOrder: 0, depth: 0, status: 'active', leaderMembershipId: null, leaderName: null },
      { id: 'org-rd', parentId: 'org-root', orgType: 'dept', name: '研发中心', code: 'rd', sortOrder: 1, depth: 1, status: 'active', leaderMembershipId: null, leaderName: null },
    ],
  }
  const saveDept = vi.fn<OperationsApi['saveDepartmentInvitationSettings']>(async (_t, input) => ({
    organizationId: input.organizationId,
    enabled: input.enabled ?? true,
    expiresDays: input.expiresDays ?? 42,
    requireApproval: input.requireApproval ?? true,
    activeInvitationId: 'inv-link-new',
    inviteUrl: 'https://localhost:47918/login/invite?token=inv_nvidia_new',
    inviteCode: input.rotate ? 'NEWC ODE9' : 'RGBG MLLZ',
    expiresAt: '2027-01-22T00:00:00Z',
  }))
  const saveGlobal = vi.fn<OperationsApi['saveGlobalInvitationSettings']>(async (_t, input) => ({
    enabled: input.enabled ?? true,
    allowAllMembers: input.allowAllMembers ?? true,
    nonAdminScope: input.nonAdminScope ?? 'specified',
    specifiedOrgIds: input.specifiedOrgIds ?? ['org-root'],
    nonAdminExpiresDays: input.nonAdminExpiresDays ?? 3,
    nonAdminRequireApproval: input.nonAdminRequireApproval ?? false,
  }))
  const approveApplication = vi.fn<OperationsApi['approveApplication']>(async () => ({ membershipId: 'mem-approved', status: 'approved' as const }))

  await mount('?section=users', {
    organizationDirectory: async () => directory,
    members: async () => ({ items: [sampleMember], total: 1 }),
    rbac: async () => ({ roles: [], identities: [] }),
    invitations: async () => ({
      invitations: [{
        id: 'inv-link-1',
        kind: 'link',
        targetEmail: null,
        organizationId: 'org-root',
        organizationName: '英伟达',
        positionId: null,
        positionName: null,
        roleId: null,
        status: 'active',
        emailDelivered: false,
        emailError: null,
        expiresAt: '2027-01-22T00:00:00Z',
        createdAt: '2026-12-11T00:00:00Z',
        inviteUrl: 'https://localhost:47918/login/invite?token=inv_nvidia',
        inviteCode: 'RGBG MLLZ',
      }],
      applications: [{
        id: 'app-1',
        invitationId: 'inv-link-1',
        tenantId: space.tenantId,
        tenantName: space.name,
        email: 'applicant@example.test',
        displayName: '周申请人',
        organizationId: 'org-rd',
        organizationName: '研发中心',
        positionId: null,
        positionName: null,
        roleId: null,
        remark: '芯片组报到',
        status: 'pending_approval',
        submittedAt: '2026-12-11T01:00:00Z',
        reviewedAt: null,
        reviewedBy: null,
        reviewNote: null,
        createdBy: '测试管理员',
      }],
      globalSettings: {
        enabled: true,
        allowAllMembers: true,
        nonAdminScope: 'specified',
        specifiedOrgIds: ['org-root'],
        nonAdminExpiresDays: 3,
        nonAdminRequireApproval: false,
      },
      departmentSettings: [
        { organizationId: 'org-root', enabled: true, expiresDays: 42, requireApproval: true },
      ],
    }),
    saveDepartmentInvitationSettings: saveDept,
    saveGlobalInvitationSettings: saveGlobal,
    approveApplication,
  })

  // 1. JNPF 表格列展示设置弹窗（隐藏/重置列）与局部无闪烁刷新
  const colSettingBtn = await screen.findByRole('button', { name: '列展示设置' })
  await user.click(colSettingBtn)
  const colMenu = within(screen.getByRole('dialog', { name: '表格列展示设置' }))
  await user.click(colMenu.getByLabelText('性别'))
  await user.click(colMenu.getByRole('button', { name: '重置' }))
  await user.click(colSettingBtn)
  await user.click(screen.getByRole('button', { name: '刷新列表' }))

  // 2. 点击左侧「邀请成员」进入三卡工作台（邀请码 / 邀请链接 / 邀请二维码）
  const leftPane = within(screen.getByRole('complementary', { name: '用户目录与分组' }))
  await user.click(leftPane.getByRole('button', { name: /邀请成员/ }))
  expect(await screen.findByText('当前配置')).toBeTruthy()
  expect(screen.getByText('邀请码')).toBeTruthy()
  expect(screen.getByText('RGBG MLLZ')).toBeTruthy()
  expect(screen.getByText('邀请链接')).toBeTruthy()
  expect(screen.getByText('邀请二维码')).toBeTruthy()
  expect(screen.getByRole('img', { name: /邀请二维码/ })).toBeTruthy()

  // 刷新轮换邀请码与邀请链接、复制邀请码与邀请链接、下载二维码（含长链接 Version>=7 编码）
  expect(encodeQrMatrix('https://localhost:47918/login/invite?token=' + 'x'.repeat(160)).length).toBeGreaterThan(40)
  const fakeCtx = { fillStyle: '', font: '', textAlign: '', textBaseline: '', fillRect: vi.fn(), fillText: vi.fn() }
  const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D)
  const dataUrlSpy = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==')
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await user.click(screen.getByRole('button', { name: /复制邀请码/ }))
  await user.click(screen.getByRole('button', { name: /复制邀请链接/ }))
  await user.click(screen.getByRole('button', { name: /下载二维码/ }))
  expect(fakeCtx.fillText).toHaveBeenCalled()
  ctxSpy.mockRestore()
  dataUrlSpy.mockRestore()
  clickSpy.mockRestore()

  // 悬浮提示说明标记校验
  expect(screen.getByRole('note', { name: /当前配置说明/ })).toBeTruthy()

  await user.click(within(screen.getByRole('region', { name: '邀请方式' })).getByRole('button', { name: '刷新' }))
  await waitFor(() => expect(saveDept).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({ rotate: true })))
  expect(await screen.findByText('NEWC ODE9')).toBeTruthy()

  // 编辑邀请设置弹窗（切换部门、关闭再开启功能开关、修改审批设置）
  await user.click(within(screen.getByRole('region', { name: '当前配置' })).getByRole('button', { name: '编辑' }))
  const editDeptModal = within(await screen.findByRole('dialog', { name: '编辑邀请设置' }))
  await user.click(editDeptModal.getByRole('button', { name: '切换邀请部门' }))
  await user.click(editDeptModal.getByLabelText('部门'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: '研发中心' }))
  await user.click(editDeptModal.getByLabelText('需要管理员审批'))
  await user.click(editDeptModal.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveDept).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({ organizationId: 'org-rd', requireApproval: false })))

  // 全局设置子页面与编辑弹窗
  await user.click(screen.getByRole('button', { name: '全局设置' }))
  expect(await screen.findByText('发送加入组织邀请的全局设置，可设置功能开启状态和允许发送邀请的角色')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '编辑' }))
  const editGlobalModal = within(await screen.findByRole('dialog', { name: '编辑全局邀请设置' }))
  await user.click(editGlobalModal.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveGlobal).toHaveBeenCalled())
  await user.click(screen.getByRole('button', { name: '返回邀请成员' }))

  // 申请列表子页面：筛选「仅展示我邀请的人」、关键词检索、审批通过
  await user.click(await screen.findByRole('button', { name: /申请列表/ }))
  expect(await screen.findByText('周申请人')).toBeTruthy()
  await user.type(screen.getByLabelText('搜索申请人'), '周申请')
  await user.click(screen.getByLabelText('仅展示我邀请的人'))
  await user.click(screen.getByRole('button', { name: '通过' }))
  const approveDialog = within(await screen.findByRole('dialog', { name: '审批通过 · 周申请人' }))
  await user.click(approveDialog.getByRole('button', { name: '确认通过' }))
  await waitFor(() => expect(approveApplication).toHaveBeenCalled())

  // 校验 createApi 中部门邀请配置与全局邀请配置 REST 路径封装
  const capturedCalls: string[] = []
  const rawClient = createApi(async (url, init) => {
    if (String(url) === '/auth/csrf') {
      return new Response(JSON.stringify({ headerName: 'x-csrf-token', token: 'csrf-token-123' }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    capturedCalls.push(`${init?.method ?? 'GET'} ${String(url)}`)
    return new Response(JSON.stringify({ enabled: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  await rawClient.operations!.saveGlobalInvitationSettings!(space.tenantId, {
    enabled: true, allowAllMembers: false, nonAdminScope: 'own_dept', specifiedOrgIds: [], nonAdminExpiresDays: 3, nonAdminRequireApproval: true,
  })
  await rawClient.operations!.saveDepartmentInvitationSettings!(space.tenantId, { organizationId: 'org-rd', enabled: true })
  expect(capturedCalls).toEqual([
    `PUT /api/integrations/org-console/${space.tenantId}/invitations/global-settings`,
    `PUT /api/integrations/org-console/${space.tenantId}/invitations/department-settings`,
  ])
})
