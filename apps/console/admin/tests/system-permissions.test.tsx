// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultSystemSettings, SYSTEM_SETTINGS_UPDATED_EVENT, type SystemSettings } from '@jx/integrations'
import { App } from '../src/App'
import {
  createApi, type ActionItem, type EnterpriseSpace, type GrantSet, type HandoverPreview,
  type IdentityBundle, type Member, type MenuItem, type OperationsApi,
  type OrganizationDirectory, type PermissionGroup, type Role, type SubjectAuthorizeOverview,
} from '../src/api'
import { createConsoleHost } from '../src/host'
import { parseSpreadsheetText, IMPORT_SCHEMAS, triggerCsvDownload, triggerJsonDownload } from '../src/pages/permission-import-export'
import { FORM_LAYOUT_STANDARD, FormCol, FormGrid, renderMenuIcon } from '../src/pages/workbench'

const now = '2026-12-10T10:00:00Z'
const space: EnterpriseSpace = {
  tenantId: 'tenant-perm',
  code: 'perm',
  name: '权限验证企业空间',
  status: 'active',
  memberCount: 3,
  pendingApprovalCount: 0,
  createdAt: now,
}

const sampleDirectory: OrganizationDirectory = {
  organizations: [
    { id: 'org-group', parentId: null, code: 'zz.grp', orgType: 'group', name: '匠心智造集团', fullNamePath: '匠心智造集团', status: 'active', sortOrder: 0, depth: 0, leaderMembershipId: null, leaderName: null },
    { id: 'org-agency', parentId: null, code: 'zz.ag', orgType: 'agency', name: '华东质检院', fullNamePath: '华东质检院', status: 'active', sortOrder: 1, depth: 0, leaderMembershipId: null, leaderName: null },
    { id: 'org-dept', parentId: 'org-group', code: 'zz.dept', orgType: 'dept', name: '精密加工部', fullNamePath: '匠心智造集团/精密加工部', status: 'active', sortOrder: 2, depth: 1, leaderMembershipId: null, leaderName: null, dutyPositionId: 'pos-lead' },
  ],
  positions: [
    { id: 'pos-def', organizationId: 'org-dept', parentPositionId: null, code: 'gw.def', name: '默认岗位', fullNamePath: '精密加工部/默认岗位', isDefault: true, isResponsible: false, allowDuty: false, status: 'active', maxHolders: null, mutexPositionIds: [], prerequisitePositionIds: [] },
    { id: 'pos-lead', organizationId: 'org-dept', parentPositionId: null, code: 'gw.lead', name: '车间主任岗', fullNamePath: '精密加工部/车间主任岗', isDefault: false, isResponsible: true, allowDuty: true, status: 'active', maxHolders: 2, maxPermissions: 10, isCondition: true, constraintTypes: ['cardinality'], mutexPositionIds: [], prerequisitePositionIds: [] },
    { id: 'pos-qa', organizationId: 'org-dept', parentPositionId: 'pos-lead', code: 'gw.qa', name: '质量放行岗', fullNamePath: '精密加工部/质量放行岗', isDefault: false, isResponsible: false, allowDuty: false, isPrePosition: true, status: 'active', maxHolders: null, mutexPositionIds: [], prerequisitePositionIds: [] },
  ],
  groups: [
    { id: 'grp-day', name: '白班组', code: 'yh.day', sortOrder: 1, description: '日间产线值守', memberCount: 1 },
  ],
}

const activeMember: Member = {
  membershipId: 'm-active',
  personId: 'p-active',
  account: 'lisi',
  email: 'lisi@example.test',
  phone: '13800138001',
  displayName: '李四',
  gender: 'male',
  status: 'active',
  isLeader: false,
  isDutyUser: false,
  primaryOrgId: 'org-dept',
  primaryOrgName: '精密加工部',
  primaryPositionId: 'pos-lead',
  primaryPositionName: '车间主任岗',
  positionIds: ['pos-lead'],
  positionFullNames: ['精密加工部/车间主任岗'],
  secondaryOrgNames: [],
  groupIds: ['grp-day'],
  roleIds: ['role-dev'],
  roleNames: ['开发者'],
  sortOrder: 1,
  createdAt: now,
}

const lockedMember: Member = {
  ...activeMember,
  membershipId: 'm-locked',
  personId: 'p-locked',
  account: 'wangwu',
  displayName: '王五',
  status: 'locked',
}

const disabledMember: Member = {
  ...activeMember,
  membershipId: 'm-disabled',
  personId: 'p-disabled',
  account: 'zhaoliu',
  displayName: '赵六',
  status: 'disabled',
}

const sampleMenus: MenuItem[] = [
  {
    id: 'menu-dir',
    parentId: null,
    systemScope: 'system',
    appCode: 'system',
    appName: '平台控制台',
    category: 'Web',
    name: '生产执行目录',
    code: 'mes.root',
    icon: 'Folder',
    iconColor: '',
    type: 1,
    urlAddress: '/mes',
    pageAddress: '',
    linkTarget: '_self',
    moduleRef: null,
    sortOrder: 1,
    enabled: true,
    hidden: false,
    isMain: true,
    description: '核心目录',
    buttons: [],
    columns: [],
    forms: [],
    dataSchemes: [],
  },
  {
    id: 'menu-order',
    parentId: 'menu-dir',
    systemScope: 'system',
    appCode: 'system',
    appName: '平台控制台',
    category: 'Web',
    name: '工单排产',
    code: 'mes.workOrder',
    icon: 'FileCog',
    iconColor: '',
    type: 2,
    urlAddress: '/mes/orders',
    pageAddress: 'mes/orders/index',
    linkTarget: '_self',
    moduleRef: null,
    sortOrder: 2,
    enabled: true,
    hidden: false,
    isMain: false,
    description: '工单管理页面',
    buttons: [
      { id: 'btn-add', name: '新增工单', code: 'btn_add', sortOrder: 1, enabled: true, isMain: false, description: '' },
    ],
    columns: [
      { id: 'col-no', name: '工单号', code: 'orderNo', bindTable: 'mes_order', fieldRule: 0, childTableKey: null, fieldType: 'varchar', sortOrder: 1, enabled: true, isMain: false, description: '' },
    ],
    forms: [
      { id: 'frm-qty', name: '计划数量', code: 'planQty', bindTable: 'mes_order', fieldRule: 0, childTableKey: null, fieldType: 'int', sortOrder: 1, enabled: true, isMain: false, description: '' },
    ],
    dataSchemes: [
      { id: 'ds-dept', code: 'dept_only', name: '本组织及子孙数据', allData: false, matchLogic: 'and', groups: [], conditionText: 'organizeId == @organizeAndProgeny', isMain: false },
    ],
  },
]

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

async function mountConsole(route: string, operations: Partial<OperationsApi>, systemSettings: SystemSettings = defaultSystemSettings) {
  history.replaceState(null, '', '/admin/' + route)
  const api = {
    ...createApi(),
    session: async () => ({ subject: 'ops-root', displayName: '平台超管' }),
    enterprise: undefined,
    systemSettings: async () => systemSettings,
    catalog: async () => ({ models: [], upstreams: [] }),
    integrations: async () => ({ revision: 0, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null } }),
    operations: {
      spaces: async () => ({ items: [space] }),
      organizationDirectory: async () => sampleDirectory,
      ...operations,
    },
  } as ReturnType<typeof createApi>
  const host = await createConsoleHost(api)
  disposeHosts.push(() => host.dispose())
  render(<App host={host} api={api} />)
  await screen.findByRole('tablist', { name: '工作区页签' })
  return { host, api }
}

it('侧栏包含系统权限八大模块，关闭身份功能开关时动态隐藏身份管理，且各工作台不再显示黄色提示条', async () => {
  const user = userEvent.setup()
  await mountConsole('?section=org-directory', {
    members: async () => ({ items: [activeMember], total: 1 }),
  })

  // 无黄色警告提示条
  expect(screen.queryByText(/请查阅使用帮助/)).toBeNull()
  expect(document.querySelector('.jx-alert-warn')).toBeNull()

  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  expect(nav.getAllByRole('link').map(l => l.getAttribute('aria-label'))).toEqual([
    '组织管理', '用户管理', '角色管理', '身份管理', '权限管理', '权限集合', '动作管理', '菜单管理',
  ])

  // 动态派发系统参数关闭身份开关 -> 身份管理立即隐藏
  const disabledSettings: SystemSettings = {
    ...defaultSystemSettings,
    revision: 2,
    basic: { ...defaultSystemSettings.basic, standingSwitch: false },
  }
  fireEvent(window, new CustomEvent(SYSTEM_SETTINGS_UPDATED_EVENT, { detail: disabledSettings }))
  await waitFor(() => expect(nav.queryByRole('link', { name: '身份管理' })).toBeNull())

  // 重新开启身份开关 -> 身份管理恢复可见
  fireEvent(window, new CustomEvent(SYSTEM_SETTINGS_UPDATED_EVENT, { detail: defaultSystemSettings }))
  await waitFor(() => expect(nav.getByRole('link', { name: '身份管理' })).toBeTruthy())
  void user
})

it('组织管理支持七类组织矩阵、默认岗位编辑删除保护、岗位三类约束配置及责任岗位/责任人设置', async () => {
  const user = userEvent.setup()
  const saveOrganization = vi.fn<OperationsApi['saveOrganization']>(async (_t, input) => ({
    ...input, id: 'org-office', depth: 1, status: 'active', leaderMembershipId: null, leaderName: null,
  }))
  const savePosition = vi.fn<OperationsApi['savePosition']>(async (_t, input, id) => ({
    ...input, id: id ?? 'pos-new', status: 'active',
  }))
  const setDutyPosition = vi.fn<OperationsApi['setDutyPosition']>(async () => {})
  const setPositionDutyUser = vi.fn<OperationsApi['setPositionDutyUser']>(async () => {})

  await mountConsole('?section=org-directory', {
    members: async () => ({ items: [activeMember], total: 1 }),
    saveOrganization,
    savePosition,
    setDutyPosition,
    setPositionDutyUser,
  })

  const orgTree = within(await screen.findByRole('region', { name: '组织树' }))
  // 选中机构节点 -> 新建下级可选「机关 / 单位 / 部门」
  await user.click(await orgTree.findByRole('button', { name: /华东质检院/ }))
  await user.click(orgTree.getByRole('button', { name: '新建组织' }))
  const orgDialog = within(screen.getByRole('dialog', { name: '新建组织' }))
  await user.click(orgDialog.getByLabelText('组织类型'))
  expect(within(await screen.findByRole('listbox')).getAllByRole('option').map(o => o.textContent)).toEqual(['机关', '单位', '部门'])
  await user.keyboard('{Escape}')
  await user.type(orgDialog.getByLabelText('组织名称'), '计量检定处')
  await user.click(orgDialog.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveOrganization).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    parentId: 'org-agency', orgType: 'office', name: '计量检定处', code: '',
  })))

  // 切换到精密加工部：验证默认岗位无编辑/删除按钮，普通岗位可设责任岗位并配置三类岗位约束
  await user.click(orgTree.getByRole('button', { name: /精密加工部/ }))
  const posTree = within(screen.getByRole('region', { name: '岗位树' }))
  await user.click(posTree.getByRole('button', { name: /默认岗位/ }))
  expect(posTree.queryByRole('button', { name: '编辑当前岗位' })).toBeNull()
  expect(posTree.queryByRole('button', { name: '删除当前岗位' })).toBeNull()

  await user.click(posTree.getByRole('button', { name: /质量放行岗/ }))
  await user.click(posTree.getByRole('button', { name: '设为责任岗位' }))
  await user.click(within(screen.getByRole('dialog', { name: '设为责任岗位' })).getByRole('button', { name: '确定' }))
  await waitFor(() => expect(setDutyPosition).toHaveBeenCalledWith(space.tenantId, 'pos-qa'))

  // 编辑已作为先决岗位的质量放行岗：开启约束后先决约束复选框锁定
  await user.click(posTree.getByRole('button', { name: '编辑当前岗位' }))
  const editPosDialog = within(screen.getByRole('dialog', { name: '编辑岗位' }))
  await user.click(editPosDialog.getByRole('switch', { name: '岗位约束' }))
  expect((editPosDialog.getByLabelText('先决约束') as HTMLInputElement).disabled).toBe(true)
  await user.type(editPosDialog.getByLabelText(/用户基数/), '5')
  await user.type(editPosDialog.getByLabelText(/权限基数/), '12')
  await user.click(editPosDialog.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(savePosition).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    isCondition: true, maxHolders: 5, maxPermissions: 12,
  }), 'pos-qa'))

  // 选中责任岗位车间主任岗并设置责任人
  await user.click(posTree.getByRole('button', { name: /^车间主任岗/ }))
  await user.click(await screen.findByRole('button', { name: '设为责任人' }))
  await user.click(within(screen.getByRole('dialog', { name: '设为责任人' })).getByRole('button', { name: '保存' }))
  await waitFor(() => expect(setPositionDutyUser).toHaveBeenCalledWith(space.tenantId, 'pos-lead', 'm-active'))
})

it('用户管理支持 23 字段抽屉、重置密码、解锁、社交解绑、禁用用户工作交接、权限透视及三步导入导出', async () => {
  const user = userEvent.setup()
  const createMember = vi.fn<OperationsApi['createMember']>(async (_t, input) => ({
    ...activeMember, membershipId: 'm-new', account: input.account ?? 'new', displayName: input.displayName,
  }))
  const resetMemberPassword = vi.fn<OperationsApi['resetMemberPassword']>(async () => {})
  const unlockMember = vi.fn<OperationsApi['unlockMember']>(async () => {})
  const unbindMemberSocial = vi.fn<OperationsApi['unbindMemberSocial']>(async () => {})
  const executeHandover = vi.fn<OperationsApi['executeHandover']>(async () => ({
    id: 'ho-1', fromMembershipId: 'm-disabled', fromName: '赵六', toMembershipId: 'm-active', toName: '李四',
    appToMembershipId: 'm-active', appToName: '李四', flowIds: ['fl-1'], taskIds: ['tk-1'], appIds: ['ap-1'], createdAt: now,
  }))
  const previewImport = vi.fn<OperationsApi['previewImport']>(async (_t, type, rows) => ({
    type, total: rows.length, items: rows.map((fields, index) => ({ index, fields })),
  }))
  const commitImport = vi.fn<OperationsApi['commitImport']>(async () => ({
    resultType: 1,
    successCount: 1,
    failCount: 1,
    failures: [{ rowIndex: 2, fields: { account: 'dup', displayName: '重复人' }, errorsInfo: '账户编码已存在' }],
  }))
  const exportData = vi.fn<OperationsApi['exportData']>(async (_t, type) => ({
    type, rows: [{ account: 'lisi', displayName: '李四', gender: '男', status: '启用' }],
  }))

  const handoverData: HandoverPreview = {
    transferMemberId: 'm-disabled',
    transferName: '赵六',
    transferAccount: 'zhaoliu',
    isAppShow: true,
    flows: [{ id: 'fl-1', name: '采购审批流' }],
    tasks: [{ id: 'tk-1', name: '待审工单 #108' }],
    apps: [{ id: 'ap-1', name: '车间排产应用' }],
    samePositionCandidates: [{ membershipId: 'm-active', account: 'lisi', displayName: '李四' }],
    developerCandidates: [{ membershipId: 'm-active', account: 'lisi', displayName: '李四' }],
    history: [],
  }

  await mountConsole('?section=users', {
    members: async () => ({ items: [activeMember, lockedMember, disabledMember], total: 3 }),
    rbac: async () => ({
      roles: [{ id: 'role-dev', code: 'role.dev', name: '开发者', category: 'user', isSystem: true, dataScope: 'all', menuIds: [], actionCodes: [], bindings: [] }],
      identities: [{ id: 'id-dev', code: 'id.dev', name: '开发者', description: '', roleIds: ['role-dev'], positionIds: [], isSystem: true }],
    }),
    createMember,
    resetMemberPassword,
    unlockMember,
    memberSocials: async () => ({
      items: [{ connectorId: 'wechat', name: '企业微信', description: '扫码快捷登录', bound: true, bindingId: 'soc-1', subject: 'wx_lisi', boundAt: now }],
    }),
    unbindMemberSocial,
    handoverPreview: async () => handoverData,
    executeHandover,
    memberPermissions: async () => ({
      membershipId: 'm-active',
      displayName: '李四',
      isAdministrator: false,
      standingEnabled: true,
      scopes: [
        { id: 'all', scopeType: 'all', label: '全部权限', tags: [], children: [] },
        { id: 'grp-id', scopeType: 'group', label: '身份', tags: [], children: [
          { id: 'id-dev', scopeType: 'identity', scopeId: 'id-dev', label: '开发者', tags: ['PC', 'APP'], children: [] },
        ] },
      ],
      effective: { menuIds: ['menu-dir', 'menu-order'], buttonIds: ['btn-add'], columnIds: ['col-no'], formIds: ['frm-qty'], dataSchemeIds: ['ds-dept'], agentServiceIds: [] },
      menus: sampleMenus,
      agentServices: [],
      dataScopePlans: [{ menuId: 'menu-order', menuName: '工单排产', allData: false, expression: '(organizeId == @organizeAndProgeny)' }],
    }),
    previewImport,
    commitImport,
    exportData,
  })

  await screen.findByText('李四')

  // 1. 新建用户抽屉（无排序字段 + 手机/邮箱校验 + 内置默认头像/自定义上传「选择图片」弹窗 + 日历选择框）
  await user.click(screen.getByRole('button', { name: '新建' }))
  const createDrawer = within(screen.getByRole('dialog', { name: '新建用户' }))
  expect(createDrawer.queryByLabelText('排序')).toBeNull()
  await user.type(createDrawer.getByLabelText(/账户/), 'chenqi')
  await user.type(createDrawer.getByLabelText(/姓名/), '陈七')

  // 邮箱与手机号非法格式拦截 -> 修正后放行
  await user.type(createDrawer.getByLabelText('电子邮箱'), 'invalid@domain')
  await user.type(createDrawer.getByLabelText('手机号码'), '12345')
  await user.click(createDrawer.getByRole('button', { name: '保存' }))
  expect((await createDrawer.findByRole('alert')).textContent).toContain('有效的电子邮箱')
  expect(createMember).not.toHaveBeenCalled()

  await user.clear(createDrawer.getByLabelText('电子邮箱'))
  await user.type(createDrawer.getByLabelText('电子邮箱'), 'chenqi@company.com')
  await user.click(createDrawer.getByRole('button', { name: '保存' }))
  expect((await createDrawer.findByRole('alert')).textContent).toContain('有效的 11 位手机号码')

  await user.clear(createDrawer.getByLabelText('手机号码'))
  await user.type(createDrawer.getByLabelText('手机号码'), '13800138000')

  // 打开「选择图片」弹窗：体验自定义上传、清除选中与选择系统内置头像
  await user.click(createDrawer.getByRole('button', { name: '选择头像' }))
  const imgModal = within(await screen.findByRole('dialog', { name: '选择图片' }))
  const customAvatarFile = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', { type: 'image/png' })
  await user.upload(imgModal.getByLabelText('上传头像'), customAvatarFile)
  await waitFor(() => expect(imgModal.getByRole('button', { name: '自定义头像 1' })).toBeTruthy())
  await user.click(imgModal.getByRole('button', { name: '清除选中' }))
  await user.click(imgModal.getByRole('button', { name: '内置头像 03' }))
  await user.click(imgModal.getByRole('button', { name: '确定' }))

  await user.click(createDrawer.getByLabelText('职级'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '专家' }))
  await user.click(createDrawer.getByLabelText('民族'))
  const nationSearch = await screen.findByRole('searchbox', { name: '筛选下拉选项' })
  await user.type(nationSearch, '汉族')
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '汉族' }))
  // 日历时间选择框：翻页与点击「今天」快捷回填
  await user.click(createDrawer.getByLabelText('入职时间'))
  const calendar = within(await screen.findByRole('dialog', { name: /日历选择/ }))
  await user.click(calendar.getByRole('button', { name: '上一年' }))
  await user.click(calendar.getByRole('button', { name: '下一年' }))
  await user.click(calendar.getByRole('button', { name: '上一月' }))
  await user.click(calendar.getByRole('button', { name: '下一月' }))
  await user.click(calendar.getByRole('button', { name: '今天' }))
  await user.click(createDrawer.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(createMember).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    account: 'chenqi',
    displayName: '陈七',
    email: 'chenqi@company.com',
    phone: '13800138000',
    avatar: 'builtin:avatar-03',
    rank: '专家',
    nation: '汉族',
    entryDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  })))

  // 2. 更多菜单：启用用户工作交接处于禁用态；重置密码、社交解绑、查看权限（含数据范围合并表达式）
  await user.click(screen.getByRole('button', { name: '更多操作 李四' }))
  const activeHandoverItem = await screen.findByRole('menuitem', { name: /工作交接/ })
  expect(activeHandoverItem.getAttribute('aria-disabled') === 'true' || (activeHandoverItem as HTMLButtonElement).disabled).toBe(true)
  await user.click(screen.getByRole('menuitem', { name: '重置密码' }))
  const pwdModal = within(screen.getByRole('dialog', { name: '重置密码' }))
  await user.type(pwdModal.getByLabelText('新密码 *'), 'Pass-2026!')
  await user.type(pwdModal.getByLabelText('确认新密码 *'), 'Pass-2026!')
  await user.click(pwdModal.getByRole('button', { name: '确定重置' }))
  await waitFor(() => expect(resetMemberPassword).toHaveBeenCalledWith(space.tenantId, 'm-active', {
    newPassword: 'Pass-2026!', confirmPassword: 'Pass-2026!',
  }))

  await user.click(screen.getByRole('button', { name: '更多操作 李四' }))
  await user.click(await screen.findByRole('menuitem', { name: '社交账号' }))
  const socialDrawer = within(screen.getByRole('dialog', { name: /社交账号绑定/ }))
  await user.click(await socialDrawer.findByRole('button', { name: '解绑' }))
  await waitFor(() => expect(unbindMemberSocial).toHaveBeenCalledWith(space.tenantId, 'm-active', 'soc-1'))
  await user.click(socialDrawer.getByRole('button', { name: '关闭社交账号抽屉' }))

  await user.click(screen.getByRole('button', { name: '更多操作 李四' }))
  await user.click(await screen.findByRole('menuitem', { name: '查看权限' }))
  const permDrawer = within(screen.getByRole('dialog', { name: '李四的权限' }))
  expect(await permDrawer.findByText('PC')).toBeTruthy()
  await user.click(permDrawer.getByRole('tab', { name: '5. 数据权限' }))
  expect(await permDrawer.findByText('(organizeId == @organizeAndProgeny)')).toBeTruthy()
  await user.click(permDrawer.getByRole('button', { name: '关闭权限明细抽屉' }))

  // 3. 锁定用户解除锁定 & 禁用用户执行工作交接
  await user.click(screen.getByRole('button', { name: '更多操作 王五' }))
  await user.click(await screen.findByRole('menuitem', { name: '解除锁定' }))
  await user.click(within(screen.getByRole('dialog', { name: '解除锁定' })).getByRole('button', { name: '解除锁定' }))
  await waitFor(() => expect(unlockMember).toHaveBeenCalledWith(space.tenantId, 'm-locked'))

  await user.click(screen.getByRole('button', { name: '更多操作 赵六' }))
  await user.click(await screen.findByRole('menuitem', { name: '工作交接' }))
  const handoverModal = within(screen.getByRole('dialog', { name: '工作交接' }))
  await handoverModal.findByText('采购审批流')
  await user.click(handoverModal.getByRole('button', { name: '确认交接' }))
  await waitFor(() => expect(executeHandover).toHaveBeenCalledWith(space.tenantId, 'm-disabled', expect.objectContaining({
    handoverMemberId: 'm-active', appHandoverMemberId: 'm-active', flowIds: ['fl-1'], taskIds: ['tk-1'], appIds: ['ap-1'],
  })))

  // 4. 三步批量导入（上传 CSV -> 行内编辑预览 -> 异常明细与导出异常） & 自选字段导出
  const csvSample = '*账户,*姓名,*性别,*状态\nzhang_a,张甲,男,启用\ndup,重复人,女,启用'
  expect(parseSpreadsheetText(csvSample, IMPORT_SCHEMAS.user.columns)).toHaveLength(2)

  await user.click(screen.getByRole('button', { name: '导入' }))
  const importModal = within(screen.getByRole('dialog', { name: '批量导入用户' }))
  const file = new File([csvSample], 'users.csv', { type: 'text/csv' })
  await user.upload(importModal.getByLabelText('上传导入文件'), file)
  await importModal.findByText(/users\.csv/)
  await user.click(importModal.getByRole('button', { name: '下一步' }))
  const row1Name = await importModal.findByLabelText('第1行 *姓名')
  await user.clear(row1Name)
  await user.type(row1Name, '张甲修正')
  await user.click(importModal.getByRole('button', { name: '下一步' }))
  await importModal.findByText('账户编码已存在')
  await user.click(importModal.getByRole('button', { name: '导出异常数据' }))
  await user.click(importModal.getByRole('button', { name: '关闭' }))
  expect(commitImport).toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: '导出' }))
  const exportModal = within(screen.getByRole('dialog', { name: '导出用户数据' }))
  await user.click(exportModal.getByLabelText('全部页面数据'))
  await user.click(exportModal.getByRole('button', { name: '导出' }))
  await waitFor(() => expect(exportData).toHaveBeenCalledWith(space.tenantId, 'user', expect.objectContaining({
    fields: expect.stringContaining('account'),
  })))
})

it('角色管理与身份管理支持三分类角色约束、批量绑定解绑以及内置身份锁定关联保护', async () => {
  const user = userEvent.setup()
  let roles: Role[] = [
    { id: 'role-admin', code: 'role.admin', name: '管理员', category: 'user', isSystem: true, dataScope: 'all', menuIds: [], actionCodes: [], bindings: [] },
    { id: 'role-custom', code: 'js.audit', name: '工艺审核员', category: 'user', isSystem: false, isPreRole: true, dataScope: 'dept', menuIds: [], actionCodes: [], bindings: [] },
  ]
  let identities: IdentityBundle[] = [
    { id: 'id-admin', code: 'sf.admin', name: '管理员', description: '系统管理员身份', roleIds: ['role-admin', 'role-custom'], positionIds: [], isSystem: true, lockedRoleIds: ['role-admin'] },
  ]

  const saveRole = vi.fn<OperationsApi['saveRole']>(async (_t, input, id) => {
    const saved: Role = { ...input, id: id ?? 'role-created', isSystem: false, bindings: [] }
    roles = id ? roles.map(r => r.id === id ? saved : r) : [...roles, saved]
    return saved
  })
  const batchRoleBindings = vi.fn<OperationsApi['batchRoleBindings']>(async (_t, roleId, input) => {
    const created = input.targetIds.map(tid => ({ id: 'rb-' + tid, targetType: input.targetType, targetId: tid, targetName: '李四' }))
    roles = roles.map(r => r.id === roleId ? { ...r, bindings: [...r.bindings, ...created] } : r)
    return { items: created }
  })
  const removeIdentityObjects = vi.fn<OperationsApi['removeIdentityObjects']>(async (_t, id, input) => {
    identities = identities.map(item => item.id === id ? { ...item, roleIds: item.roleIds.filter(rid => !input.ids.includes(rid)) } : item)
    return identities[0]!
  })

  await mountConsole('?section=roles', {
    members: async () => ({ items: [activeMember], total: 1 }),
    rbac: async () => ({ roles, identities }),
    saveRole,
    batchRoleBindings,
    removeIdentityObjects,
  })

  // 内置「管理员」角色没有编辑/删除入口
  await screen.findByRole('heading', { name: '管理员' })
  expect(screen.queryByRole('button', { name: '删除角色' })).toBeNull()

  // 选中自定义「工艺审核员」：编辑约束（isPreRole 锁定先决约束）并批量添加用户
  const rolePane = within(screen.getByRole('complementary', { name: '角色列表' }))
  await user.click(rolePane.getByRole('button', { name: /工艺审核员/ }))
  await user.click(screen.getByRole('button', { name: '编辑角色' }))
  const roleModal = within(screen.getByRole('dialog', { name: '编辑用户角色' }))
  await user.click(roleModal.getByRole('switch', { name: '角色约束' }))
  expect((roleModal.getByLabelText('先决约束') as HTMLInputElement).disabled).toBe(true)
  await user.type(roleModal.getByLabelText(/用户基数/), '10')
  await user.click(roleModal.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveRole).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    isCondition: true, maxUsers: 10,
  }), 'role-custom'))

  await user.click(screen.getByRole('button', { name: '添加用户' }))
  const picker = within(screen.getByRole('dialog', { name: '选择用户' }))
  await user.click(within(picker.getByLabelText('候选对象列表')).getByText('李四'))
  await user.click(picker.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(batchRoleBindings).toHaveBeenCalledWith(space.tenantId, 'role-custom', {
    targetType: 'member', targetIds: ['m-active'],
  }))

  // 切换到身份管理：验证管理员身份中「管理员」角色复选框被系统锁定不可移除，而自定义附加角色可移除
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '身份管理' }))
  await screen.findByText('系统固定关联')
  expect((screen.getByRole('checkbox', { name: '选择身份角色 管理员' }) as HTMLInputElement).disabled).toBe(true)
  await user.click(screen.getByRole('checkbox', { name: '选择身份角色 工艺审核员' }))
  await user.click(screen.getAllByRole('button', { name: '移除' })[0]!)
  await user.click(within(screen.getByRole('dialog', { name: '移除身份关联' })).getByRole('button', { name: '移除' }))
  await waitFor(() => expect(removeIdentityObjects).toHaveBeenCalledWith(space.tenantId, 'id-admin', {
    objectType: 'role', ids: ['role-custom'],
  }))
})

it('权限管理与权限集合支持五维权限矩阵任意步骤直跳保存、上级天花板禁用提示、集合复制与目标批量授权', async () => {
  const user = userEvent.setup()
  let currentGrant: GrantSet = {
    menuIds: ['menu-dir', 'menu-order'],
    buttonIds: [],
    columnIds: [],
    formIds: [],
    dataSchemeIds: [],
    agentServiceIds: [],
  }
  const overview: SubjectAuthorizeOverview = {
    subjectType: 'position',
    subjectId: 'pos-lead',
    grant: currentGrant,
    ceiling: {
      menuIds: ['menu-dir', 'menu-order'],
      buttonIds: ['btn-add'],
      columnIds: ['col-no'],
      formIds: ['frm-qty'],
      dataSchemeIds: ['ds-dept'],
      agentServiceIds: [],
    },
    maxPermissions: 10,
    menus: sampleMenus,
    agentServices: [],
  }

  const saveSubjectAuthorize = vi.fn<OperationsApi['saveSubjectAuthorize']>(async (_t, subjectType, subjectId, input) => {
    currentGrant = { ...currentGrant, ...input }
    return { subjectType, subjectId, grant: currentGrant, truncated: false, maxPermissions: 10, message: '权限已保存并完成下级裁剪' }
  })
  const copyPermissionGroup = vi.fn<OperationsApi['copyPermissionGroup']>(async () => ({
    id: 'pg-copy', name: '生产班组权限包.副本01', code: 'qx.prod_copy', sortOrder: 1, description: '', createdAt: now, members: [],
  }))
  const authorizePermissionGroupTargets = vi.fn<OperationsApi['authorizePermissionGroupTargets']>(async (_t, _id, targets) => ({
    id: 'pg-1', name: '生产班组权限包', code: 'qx.prod', sortOrder: 1, description: '', createdAt: now, members: targets,
  }))

  const groups: PermissionGroup[] = [
    { id: 'pg-1', name: '生产班组权限包', code: 'qx.prod', sortOrder: 1, description: '一线排产标准包', createdAt: now, members: [] },
  ]

  await mountConsole('?section=permissions', {
    rbac: async () => ({ roles: [], identities: [] }),
    subjectAuthorize: async () => ({ ...overview, grant: currentGrant }),
    saveSubjectAuthorize,
    permissionGroups: async () => ({ items: groups }),
    copyPermissionGroup,
    authorizePermissionGroupTargets,
  })

  // 1. 权限管理：左侧混合组织+岗位树选中「车间主任岗」，直接跳到「2. 按钮权限」勾选并即时保存
  const subjectTree = within(await screen.findByRole('complementary', { name: '授权对象树' }))
  await user.click(await subjectTree.findByRole('button', { name: /^车间主任岗/ }))
  await screen.findByText(/功能菜单基数：1 \/ 10/)
  await user.click(screen.getByRole('tab', { name: '2. 按钮权限' }))
  await user.click(await screen.findByLabelText(/新增工单/))
  await user.click(screen.getByRole('button', { name: '保存权限' }))
  await waitFor(() => expect(saveSubjectAuthorize).toHaveBeenCalledWith(
    space.tenantId, 'position', 'pos-lead', expect.objectContaining({ buttonIds: ['btn-add'] }),
  ))

  // 2. 权限集合：配置权限抽屉、目标授权弹窗（选岗位）与复制集合
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '权限集合' }))
  await screen.findByText('生产班组权限包')

  await user.click(screen.getByRole('button', { name: '更多操作 生产班组权限包' }))
  await user.click(await screen.findByRole('menuitem', { name: '授权' }))
  const targetModal = within(screen.getByRole('dialog', { name: /权限集合授权/ }))
  await user.click(targetModal.getByRole('button', { name: '岗位' }))
  await user.click(within(targetModal.getByLabelText('授权候选列表')).getByText('精密加工部/车间主任岗'))
  await user.click(targetModal.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(authorizePermissionGroupTargets).toHaveBeenCalledWith(space.tenantId, 'pg-1', [
    { targetType: 'position', targetId: 'pos-lead', targetName: '精密加工部/车间主任岗' },
  ]))

  await user.click(screen.getByRole('button', { name: '更多操作 生产班组权限包' }))
  await user.click(await screen.findByRole('menuitem', { name: '复制' }))
  await user.click(within(screen.getByRole('dialog', { name: '复制权限集合' })).getByRole('button', { name: '确定复制' }))
  await waitFor(() => expect(copyPermissionGroup).toHaveBeenCalledWith(space.tenantId, 'pg-1'))
})

it('动作管理与菜单管理支持内置保护、.bm 模板导入导出、JSON 批量字段与多分组运行时变量数据权限方案', async () => {
  const user = userEvent.setup()
  let actions: ActionItem[] = [
    { id: 'act-sys', name: '新增', code: 'btn_add', sortOrder: 1, description: '系统标准新增', isSystem: true },
    { id: 'act-cus', name: '工艺放行', code: 'btn_release', sortOrder: 2, description: '放行工序', isSystem: false },
  ]
  const saveAction = vi.fn<OperationsApi['saveAction']>(async (_t, input, id) => {
    const saved: ActionItem = { id: id ?? 'act-new', name: input.name, code: input.code, description: input.description ?? '', sortOrder: input.sortOrder ?? 10, isSystem: false }
    actions = [...actions, saved]
    return saved
  })
  const importMenuButtonsFromActions = vi.fn<OperationsApi['importMenuButtonsFromActions']>(async () => ({ items: [] }))
  const batchSaveMenuFields = vi.fn<OperationsApi['batchSaveMenuFields']>(async () => ({ items: [] }))
  const saveMenuDataScheme = vi.fn<OperationsApi['saveMenuDataScheme']>(async (_t, _m, input) => ({
    id: 'ds-new', ...input, allData: false, conditionText: 'orderNo == @organizeAndProgeny', isMain: false,
  }))

  await mountConsole('?section=actions', {
    actions: async () => ({ items: actions, total: actions.length }),
    saveAction,
    menus: async () => ({ items: sampleMenus, apps: [] }),
    importMenuButtonsFromActions,
    batchSaveMenuFields,
    saveMenuDataScheme,
  })

  // 1. 动作管理：系统动作编辑/删除禁用，可新建自定义动作
  await screen.findByText('工艺放行')
  const editButtons = screen.getAllByRole('button', { name: '编辑' })
  expect((editButtons[0] as HTMLButtonElement).disabled).toBe(true)
  expect((editButtons[1] as HTMLButtonElement).disabled).toBe(false)

  await user.click(screen.getByRole('button', { name: '新建' }))
  const actModal = within(screen.getByRole('dialog', { name: '新建动作' }))
  await user.type(actModal.getByLabelText('动作名称 *'), '质检归档')
  await user.type(actModal.getByLabelText('动作编码 *'), 'btn_archive')
  await user.click(actModal.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveAction).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    name: '质检归档', code: 'btn_archive',
  }), undefined))

  // 2. 菜单管理：已移除顶栏「导入模板 (.bm)」按钮，打开「权限资源」抽屉完成全局动作导入、JSON 批量字段与多分组数据权限条件构建
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '菜单管理' }))
  await screen.findByText('工单排产')
  expect(screen.queryByRole('button', { name: '导入模板 (.bm)' })).toBeNull()

  // 打开工单排产的权限资源抽屉（目录节点已精简隐藏无效的权限资源按钮）
  const resButtons = screen.getAllByRole('button', { name: '权限资源' })
  expect(resButtons).toHaveLength(1)
  await user.click(resButtons[0]!)
  const resDrawer = within(screen.getByRole('dialog', { name: '权限资源管理 · 工单排产' }))

  // 从动作管理选取动作
  await user.click(resDrawer.getByRole('button', { name: '从动作管理选取' }))
  const pickModal = within(screen.getByRole('dialog', { name: '从全局动作管理选取' }))
  await user.click(await pickModal.findByLabelText(/工艺放行/))
  await user.click(pickModal.getByRole('button', { name: '导入所选动作' }))
  await waitFor(() => expect(importMenuButtonsFromActions).toHaveBeenCalledWith(space.tenantId, 'menu-order', ['act-cus']))

  // 列表字段 JSON 批量新增
  await user.click(resDrawer.getByRole('button', { name: '列表字段' }))
  await user.click(resDrawer.getByRole('button', { name: 'JSON 批量新增' }))
  const jsonModal = within(screen.getByRole('dialog', { name: 'JSON 批量新增字段' }))
  await user.click(jsonModal.getByRole('button', { name: '解析并批量导入' }))
  await waitFor(() => expect(batchSaveMenuFields).toHaveBeenCalledWith(
    space.tenantId, 'menu-order', 'column', expect.arrayContaining([expect.objectContaining({ code: 'orderNo' })]),
  ))

  // 数据权限多分组且/或条件构建器（选择 @organizeAndProgeny 系统变量）
  await user.click(resDrawer.getByRole('button', { name: '数据权限' }))
  await user.click(resDrawer.getByRole('button', { name: '新建数据权限方案' }))
  const dsModal = within(screen.getByRole('dialog', { name: '新建数据权限方案' }))
  await user.type(dsModal.getByLabelText('方案编码 *'), 'org_tree_scope')
  await user.type(dsModal.getByLabelText('方案名称 *'), '本组织及所有子孙组织')
  await user.click(dsModal.getByRole('button', { name: '添加条件分组' }))
  await user.click(dsModal.getByLabelText('分组1条件1变量值'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: /@organizeAndProgeny/ }))
  await user.click(dsModal.getByRole('button', { name: '保存方案' }))
  await waitFor(() => expect(saveMenuDataScheme).toHaveBeenCalledWith(
    space.tenantId,
    'menu-order',
    expect.objectContaining({
      code: 'org_tree_scope',
      name: '本组织及所有子孙组织',
      groups: expect.arrayContaining([
        expect.objectContaining({
          conditions: expect.arrayContaining([expect.objectContaining({ valueType: 'systemVar', value: '@organizeAndProgeny' })]),
        }),
      ]),
    }),
    undefined,
  ))
})

it('用户组加减成员、编辑删除用户、批量状态操作、组织岗位更多菜单导出与文件下载助手完整工作', async () => {
  const user = userEvent.setup()
  const createUrl = vi.fn(() => 'blob:mock-url')
  const revokeUrl = vi.fn()
  const origCreate = URL.createObjectURL
  const origRevoke = URL.revokeObjectURL
  URL.createObjectURL = createUrl
  URL.revokeObjectURL = revokeUrl
  try {
    expect(triggerCsvDownload('demo.csv', [{ key: 'a', label: '列A' }], [{ a: 'hello, "world"' }])).toContain('"hello, ""world"""')
    expect(triggerJsonDownload('demo.bm', { ok: true })).toContain('"ok": true')
    expect(createUrl).toHaveBeenCalledTimes(2)
    expect(revokeUrl).toHaveBeenCalledTimes(2)
  } finally {
    URL.createObjectURL = origCreate
    URL.revokeObjectURL = origRevoke
  }

  const updateMember = vi.fn<OperationsApi['updateMember']>(async () => ({
    summary: activeMember,
    profile: {
      gender: 'male', rank: 'P8', sortOrder: 1, description: '', avatar: '', nation: '汉族',
      nativePlace: '上海', certificateType: '身份证', certificateNumber: '310000', entryDate: '2026-01-01',
      education: '硕士', birthday: '1995-01-01', officePhone: '', landline: '', emergencyContact: '',
      emergencyPhone: '', postalAddress: '上海市浦东新区', standingId: 'id-dev', appStandingId: 'id-dev',
    },
  }))
  const deleteMember = vi.fn<OperationsApi['deleteMember']>(async () => {})
  const batchMembers = vi.fn<OperationsApi['batchMembers']>(async () => ({ affected: 1 }))
  const addGroupMembers = vi.fn<OperationsApi['addGroupMembers']>(async () => ({ affected: 1 }))
  const removeGroupMembers = vi.fn<OperationsApi['removeGroupMembers']>(async () => ({ affected: 1 }))
  const saveGroup = vi.fn<OperationsApi['saveGroup']>(async (_t, input, id) => ({
    id: id ?? 'grp-new', name: input.name, code: input.code, memberCount: 1,
  }))
  const exportData = vi.fn<OperationsApi['exportData']>(async (_t, type) => ({ type, rows: [] }))
  const deletePosition = vi.fn<OperationsApi['deletePosition']>(async () => {})

  await mountConsole('?section=users', {
    members: async (_t, q) => q?.groupId === 'grp-day'
      ? { items: [activeMember], total: 1 }
      : { items: [activeMember, lockedMember], total: 2 },
    memberDetail: async () => ({
      summary: activeMember,
      profile: {
        gender: 'male', rank: 'P7', sortOrder: 1, description: '骨干', avatar: '', nation: '汉族',
        nativePlace: '苏州', certificateType: '身份证', certificateNumber: '', entryDate: '2025-05-01',
        education: '本科', birthday: null, officePhone: '', landline: '', emergencyContact: '',
        emergencyPhone: '', postalAddress: '', standingId: 'id-dev', appStandingId: 'id-dev',
      },
    }),
    rbac: async () => ({
      roles: [{ id: 'role-dev', code: 'role.dev', name: '开发者', category: 'user', isSystem: true, dataScope: 'all', menuIds: [], actionCodes: [], bindings: [] }],
      identities: [{ id: 'id-dev', code: 'id.dev', name: '开发者', description: '', roleIds: ['role-dev'], positionIds: [], isSystem: true }],
    }),
    updateMember,
    deleteMember,
    batchMembers,
    addGroupMembers,
    removeGroupMembers,
    saveGroup,
    exportData,
    deletePosition,
  })

  // 1. 编辑现有用户（加载 memberDetail 并切换身份保存）与删除单个用户
  await screen.findByText('李四')
  await user.click(screen.getAllByRole('button', { name: '编辑' })[0]!)
  const editDrawer = within(screen.getByRole('dialog', { name: /编辑用户 · 李四/ }))
  await waitFor(() => expect((editDrawer.getByLabelText('籍贯') as HTMLInputElement).value).toBe('苏州'))
  await user.click(editDrawer.getByLabelText('职级'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '总监' }))
  await user.click(editDrawer.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(updateMember).toHaveBeenCalledWith(space.tenantId, 'm-active', expect.objectContaining({ rank: '总监' })))

  await user.click(screen.getAllByRole('button', { name: '删除' })[0]!)
  await user.click(within(screen.getByRole('dialog', { name: '删除用户' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteMember).toHaveBeenCalledWith(space.tenantId, 'm-active'))

  // 2. 勾选用户执行批量禁用
  await user.click(screen.getByRole('checkbox', { name: '选择 王五' }))
  await user.click(screen.getByRole('button', { name: '禁用' }))
  await user.click(within(screen.getByRole('dialog', { name: '禁用用户' })).getByRole('button', { name: '禁用' }))
  await waitFor(() => expect(batchMembers).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    action: 'disable', membershipIds: ['m-locked'],
  })))

  // 3. 选中用户组「白班组」：编辑分组、添加现有成员入组、移出用户组
  await user.click(screen.getByRole('button', { name: '编辑用户组 白班组' }))
  await user.click(within(screen.getByRole('dialog', { name: '编辑用户组' })).getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveGroup).toHaveBeenCalled())

  const groupPane = within(screen.getByRole('complementary', { name: '用户目录与分组' }))
  await user.click(groupPane.getByRole('button', { name: /^白班组/ }))
  await user.click(await screen.findByRole('button', { name: '添加用户' }))
  const picker = within(screen.getByRole('dialog', { name: '选择用户' }))
  await user.click(await within(picker.getByLabelText('候选用户列表')).findByText(/王五/))
  await user.click(picker.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(addGroupMembers).toHaveBeenCalledWith(space.tenantId, 'grp-day', ['m-locked']))

  await user.click(await screen.findByRole('checkbox', { name: '选择 李四' }))
  await user.click(screen.getByRole('button', { name: '移出用户组' }))
  await user.click(within(screen.getByRole('dialog', { name: '移出用户组' })).getByRole('button', { name: '移出' }))
  await waitFor(() => expect(removeGroupMembers).toHaveBeenCalledWith(space.tenantId, 'grp-day', ['m-active']))

  // 4. 切换到组织管理：更多菜单导出组织 + 删除普通岗位
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '组织管理' }))
  const orgTree = within(await screen.findByRole('region', { name: '组织树' }))
  await user.click(orgTree.getByRole('button', { name: '组织更多操作' }))
  await user.click(await screen.findByRole('menuitem', { name: '导出组织' }))
  await waitFor(() => expect(exportData).toHaveBeenCalledWith(space.tenantId, 'organize'))

  await user.click(orgTree.getByRole('button', { name: /精密加工部/ }))
  const posTree = within(screen.getByRole('region', { name: '岗位树' }))
  await user.click(posTree.getByRole('button', { name: /质量放行岗/ }))
  await user.click(posTree.getByRole('button', { name: '删除当前岗位' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除岗位' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deletePosition).toHaveBeenCalledWith(space.tenantId, 'pos-qa'))
})

it('覆盖组织/岗位角色分类、身份岗位绑定、权限集合抽屉、菜单权限资源双视图与 App 顶级目录锁定', async () => {
  const user = userEvent.setup()
  const orgRole: Role = {
    id: 'r-org', code: 'js.org', name: '制造分厂组织角色', category: 'org', isSystem: false,
    dataScope: 'dept', menuIds: [], actionCodes: [],
    bindings: [{ id: 'b-org-1', targetType: 'org', targetId: 'org-dept', targetName: '精密加工部' }],
  }
  const posRole: Role = {
    id: 'r-pos', code: 'js.pos', name: '主任岗位角色', category: 'position', isSystem: false,
    dataScope: 'dept', menuIds: [], actionCodes: [],
    bindings: [{ id: 'b-pos-1', targetType: 'position', targetId: 'pos-lead', targetName: '车间主任岗' }],
  }
  const customIdentity: IdentityBundle = {
    id: 'id-mfg', code: 'sf.mfg', name: '生产指挥身份', description: '车间指挥台',
    roleIds: [], positionIds: ['pos-lead'], isSystem: false,
  }

  const addIdentityObjects = vi.fn<OperationsApi['addIdentityObjects']>(async () => customIdentity)
  const savePermissionGroup = vi.fn<OperationsApi['savePermissionGroup']>(async (_t, input, id) => ({
    id: id ?? 'pg-new', name: input.name, code: input.code ?? 'qx.new', sortOrder: 1, description: '', createdAt: now, members: [],
  }))
  const deletePermissionGroup = vi.fn<OperationsApi['deletePermissionGroup']>(async () => {})
  const saveSubjectAuthorize = vi.fn<OperationsApi['saveSubjectAuthorize']>(async (_t, subjectType, subjectId, grant) => ({
    subjectType, subjectId,
    grant: { menuIds: grant.menuIds ?? [], buttonIds: grant.buttonIds ?? [], columnIds: grant.columnIds ?? [], formIds: grant.formIds ?? [], dataSchemeIds: grant.dataSchemeIds ?? [], agentServiceIds: grant.agentServiceIds ?? [] },
    truncated: false, maxPermissions: null, message: '保存完成',
  }))
  const saveMenu = vi.fn<OperationsApi['saveMenu']>(async () => sampleMenus[0]!)
  const saveMenuButton = vi.fn<OperationsApi['saveMenuButton']>(async () => sampleMenus[1]!.buttons[0]!)
  const saveMenuField = vi.fn<OperationsApi['saveMenuField']>(async () => sampleMenus[1]!.columns[0]!)
  const createPresetAllDataScheme = vi.fn<OperationsApi['createPresetAllDataScheme']>(async () => ({
    id: 'ds-all', code: 'all_data', name: '全部数据', allData: true, matchLogic: 'and', groups: [], conditionText: '全部数据', isMain: false,
  }))
  const exportMenuTemplate = vi.fn<OperationsApi['exportMenuTemplate']>(async () => ({
    formatVersion: '1.0', menu: sampleMenus[1]!,
  }))

  await mountConsole('?section=roles', {
    rbac: async () => ({ roles: [orgRole, posRole], identities: [customIdentity] }),
    addIdentityObjects,
    permissionGroups: async () => ({
      items: [{ id: 'pg-1', name: '标准班组包', code: 'qx.std', sortOrder: 1, description: '', createdAt: now, members: [{ targetType: 'role', targetId: 'r-org', targetName: '制造分厂组织角色' }] }],
    }),
    savePermissionGroup,
    deletePermissionGroup,
    subjectAuthorize: async (_t, subjectType, subjectId) => ({
      subjectType, subjectId,
      grant: { menuIds: ['menu-dir', 'menu-order'], buttonIds: [], columnIds: ['col-no'], formIds: ['frm-qty'], dataSchemeIds: [], agentServiceIds: [] },
      ceiling: { menuIds: ['menu-dir', 'menu-order'], buttonIds: ['btn-add'], columnIds: ['col-no'], formIds: ['frm-qty'], dataSchemeIds: ['ds-dept'], agentServiceIds: ['ag-1'] },
      maxPermissions: null,
      menus: sampleMenus,
      agentServices: [{ id: 'ag-1', name: '排产助手', code: 'sched', agentName: '排产Agent', description: '自动排产', type: 'builtin', updatedAt: now }],
    }),
    saveSubjectAuthorize,
    menus: async () => ({ items: sampleMenus, apps: [] }),
    saveMenu,
    saveMenuButton,
    saveMenuField,
    createPresetAllDataScheme,
    exportMenuTemplate,
  })

  // 1. 角色管理：切换组织角色与岗位角色提示及列表展示
  await user.click(await screen.findByRole('button', { name: '组织角色' }))
  expect(await screen.findByText('组织角色用于给组织附加权限')).toBeTruthy()
  expect(await screen.findByText('精密加工部')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '岗位角色' }))
  expect(await screen.findByText('岗位角色用于给岗位附加权限')).toBeTruthy()
  expect(await screen.findByText('车间主任岗')).toBeTruthy()

  // 2. 身份管理：岗位列表页签与添加岗位
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '身份管理' }))
  await user.click(await screen.findByRole('button', { name: '岗位列表' }))
  await user.click(screen.getByRole('button', { name: '添加岗位' }))
  const posPicker = within(screen.getByRole('dialog', { name: '选择岗位' }))
  await user.click(within(posPicker.getByLabelText('候选列表')).getByText('质量放行岗'))
  await user.click(posPicker.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(addIdentityObjects).toHaveBeenCalledWith(space.tenantId, 'id-mfg', {
    objectType: 'position', ids: ['pos-qa'],
  }))

  // 3. 权限集合：新建、配置权限抽屉（含全部勾选/取消全选/折叠全部/智能体与扩展权限页签）、删除
  await user.click(nav.getByRole('link', { name: '权限集合' }))
  await user.click(await screen.findByRole('button', { name: '新建' }))
  const pgForm = within(screen.getByRole('dialog', { name: '新建权限集合' }))
  await user.type(pgForm.getByLabelText('权限集合名称 *'), '检验员权限集合')
  await user.click(pgForm.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(savePermissionGroup).toHaveBeenCalled())

  await user.click(screen.getByRole('button', { name: '配置权限' }))
  const pgDrawer = within(screen.getByRole('dialog', { name: '标准班组包的权限' }))
  await user.click(await pgDrawer.findByRole('button', { name: '折叠全部' }))
  await user.click(pgDrawer.getByRole('button', { name: '展开全部' }))
  await user.click(pgDrawer.getByRole('button', { name: '下一步' }))
  await user.click(pgDrawer.getByRole('button', { name: '全部勾选' }))
  await user.click(pgDrawer.getByRole('button', { name: '取消全选' }))
  await user.click(pgDrawer.getByRole('button', { name: '智能体与扩展权限' }))
  await user.click(await pgDrawer.findByLabelText(/排产助手/))
  await user.click(pgDrawer.getByRole('button', { name: '保存权限' }))
  await waitFor(() => expect(saveSubjectAuthorize).toHaveBeenCalledWith(
    space.tenantId, 'permissionGroup', 'pg-1', expect.objectContaining({ agentServiceIds: ['ag-1'] }),
  ))
  await user.click(pgDrawer.getByRole('button', { name: '关闭权限配置抽屉' }))

  await user.click(screen.getByRole('button', { name: '更多操作 标准班组包' }))
  await user.click(await screen.findByRole('menuitem', { name: '删除' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除权限集合' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deletePermissionGroup).toHaveBeenCalledWith(space.tenantId, 'pg-1'))

  // 4. 菜单管理：导出 .bm 模板、树形上级目录选择新建菜单、打开「权限资源」抽屉新建动作/子表字段/全部数据预设方案
  await user.click(nav.getByRole('link', { name: '菜单管理' }))
  await user.click(await screen.findByRole('button', { name: '更多菜单操作 工单排产' }))
  await user.click(await screen.findByRole('menuitem', { name: '导出模板 (.bm)' }))
  await waitFor(() => expect(exportMenuTemplate).toHaveBeenCalledWith(space.tenantId, 'menu-order'))

  await user.click(screen.getByRole('button', { name: '新建菜单' }))
  const menuModal = within(screen.getByRole('dialog', { name: '新建菜单' }))
  await user.click(menuModal.getByLabelText('上级'))
  const parentTree = within(await screen.findByRole('tree'))
  expect(parentTree.getByRole('button', { name: '顶级节点' })).toBeTruthy()
  await user.click(parentTree.getByRole('button', { name: '生产执行目录' }))
  await user.type(menuModal.getByLabelText('名称'), '工艺看板外链')
  await user.type(menuModal.getByLabelText('编码'), 'mes.board.link')
  await user.click(menuModal.getByLabelText('图标'))
  const iconDialog = within(await screen.findByRole('dialog', { name: '选择菜单图标' }))
  await user.click(await iconDialog.findByRole('button', { name: 'bi:grid-fill' }))
  await user.click(menuModal.getByLabelText('类型'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '外链' }))
  await user.type(menuModal.getByLabelText('路由地址'), 'board-frame')
  await user.type(menuModal.getByLabelText('页面地址'), 'https://board.example.test')
  await user.click(menuModal.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(saveMenu).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    parentId: 'menu-dir',
    icon: 'bi:grid-fill',
    iconColor: '',
    type: 7,
    urlAddress: '/board-frame',
    pageAddress: 'https://board.example.test',
  }), undefined))

  await user.click(screen.getByRole('button', { name: '权限资源' }))
  const resDrawer2 = within(screen.getByRole('dialog', { name: '权限资源管理 · 工单排产' }))
  await user.click(await resDrawer2.findByRole('button', { name: '新建动作' }))
  const btnModal = within(screen.getByRole('dialog', { name: '新建菜单动作' }))
  await user.type(btnModal.getByLabelText('动作名称 *'), '一键排程')
  await user.type(btnModal.getByLabelText('动作编码 *'), 'btn_schedule')
  await user.click(btnModal.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveMenuButton).toHaveBeenCalled())

  await user.click(resDrawer2.getByRole('button', { name: '列表字段' }))
  await user.click(resDrawer2.getByRole('button', { name: '新建列表字段' }))
  const colModal = within(screen.getByRole('dialog', { name: '新建列表字段' }))
  await user.type(colModal.getByLabelText('字段编码 *'), 'subItemCode')
  await user.type(colModal.getByLabelText('字段名称 *'), '子件物料号')
  await user.click(colModal.getByLabelText('字段规则'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: /子表规则/ }))
  await user.type(colModal.getByLabelText('关联子表标识 Key *'), 'tableField_bom')
  await user.click(colModal.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(saveMenuField).toHaveBeenCalledWith(
    space.tenantId, 'menu-order', 'column', expect.objectContaining({ fieldRule: 2, childTableKey: 'tableField_bom' }), undefined,
  ))

  await user.click(resDrawer2.getByRole('button', { name: '数据权限' }))
  await user.click(resDrawer2.getByRole('button', { name: '常用方案 · 全部数据' }))
  await waitFor(() => expect(createPresetAllDataScheme).toHaveBeenCalledWith(space.tenantId, 'menu-order'))
})

it('覆盖菜单子资源删除、条件构建器自定义常量切换、导入模板下载及移除文件确认', async () => {
  const user = userEvent.setup()
  const deleteMenuButton = vi.fn<OperationsApi['deleteMenuButton']>(async () => {})
  const deleteMenuField = vi.fn<OperationsApi['deleteMenuField']>(async () => {})
  const deleteMenuDataScheme = vi.fn<OperationsApi['deleteMenuDataScheme']>(async () => {})
  const deleteMenu = vi.fn<OperationsApi['deleteMenu']>(async () => {})
  const saveMenuDataScheme = vi.fn<OperationsApi['saveMenuDataScheme']>(async (_t, _m, input) => ({
    id: 'ds-2', ...input, allData: false, conditionText: 'planQty >= 100', isMain: false,
  }))

  await mountConsole('?section=menus', {
    menus: async () => ({ items: sampleMenus, apps: [] }),
    deleteMenuButton,
    deleteMenuField,
    deleteMenuDataScheme,
    deleteMenu,
    saveMenuDataScheme,
  })

  // 菜单树：先打开权限资源抽屉完成子资源删除与自定义数值条件数据方案，再删除非核心菜单
  await screen.findByText('工单排产')
  await user.click(screen.getByRole('button', { name: '权限资源' }))
  const resDrawer3 = within(screen.getByRole('dialog', { name: '权限资源管理 · 工单排产' }))
  await user.click(await resDrawer3.findByRole('button', { name: '删除' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除菜单动作' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteMenuButton).toHaveBeenCalledWith(space.tenantId, 'menu-order', 'btn-add'))

  await user.click(resDrawer3.getByRole('button', { name: '表单字段' }))
  await user.click(await resDrawer3.findByRole('button', { name: '删除' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除字段资源' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteMenuField).toHaveBeenCalledWith(space.tenantId, 'menu-order', 'form', 'frm-qty'))

  await user.click(resDrawer3.getByRole('button', { name: '数据权限' }))
  await user.click(resDrawer3.getByRole('button', { name: '新建数据权限方案' }))
  const dsModal = within(screen.getByRole('dialog', { name: '新建数据权限方案' }))
  await user.type(dsModal.getByLabelText('方案编码 *'), 'high_qty')
  await user.type(dsModal.getByLabelText('方案名称 *'), '大批量排产工单')
  await user.click(dsModal.getByLabelText('分组1条件1字段'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: /planQty/ }))
  await user.click(dsModal.getByLabelText('分组1条件1运算符'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: /大于等于/ }))
  await user.click(dsModal.getByLabelText('分组1条件1值类型'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '自定义常量' }))
  await user.type(dsModal.getByLabelText('分组1条件1常量值'), '100')
  await user.click(dsModal.getByRole('button', { name: '保存方案' }))
  await waitFor(() => expect(saveMenuDataScheme).toHaveBeenCalledWith(
    space.tenantId, 'menu-order', expect.objectContaining({ code: 'high_qty' }), undefined,
  ))

  await user.click(await resDrawer3.findByRole('button', { name: '删除' }))
  await user.click(within(screen.getByRole('dialog', { name: '删除数据权限方案' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteMenuDataScheme).toHaveBeenCalledWith(space.tenantId, 'menu-order', 'ds-dept'))
  await user.click(resDrawer3.getByRole('button', { name: '关闭权限资源抽屉' }))

  // 目录节点含子级菜单时禁止直接删除；叶子非核心菜单可删除
  const delButtons = screen.getAllByRole('button', { name: '删除' })
  expect((delButtons[0] as HTMLButtonElement).disabled).toBe(true)
  await user.click(delButtons[1]!)
  await user.click(within(screen.getByRole('dialog', { name: '删除菜单' })).getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteMenu).toHaveBeenCalledWith(space.tenantId, 'menu-order'))

  // 用户管理导入向导：下载模板 + 上传后确认移除文件
  const nav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(nav.getByRole('link', { name: '用户管理' }))
  await user.click(await screen.findByRole('button', { name: '导入' }))
  const imp = within(screen.getByRole('dialog', { name: '批量导入用户' }))
  await user.click(imp.getByRole('button', { name: '下载模板' }))
  const file = new File(['*账户,*姓名,*性别,*状态\nu1,测试,男,启用'], 'u.csv', { type: 'text/csv' })
  await user.upload(imp.getByLabelText('上传导入文件'), file)
  await user.click(await imp.findByRole('button', { name: '移除文件' }))
  await user.click(within(screen.getByRole('dialog', { name: '确认移除文件' })).getByRole('button', { name: '确定' }))
  expect(imp.queryByText(/u\.csv/)).toBeNull()
})

it('覆盖双图标库（Bootstrap Icons / Simple Icons / 系统精选）、菜单页面类型与 24 栅格表单布局规范', async () => {
  const user = userEvent.setup()
  const saveMenu = vi.fn<OperationsApi['saveMenu']>(async (_t, body) => ({ ...sampleMenus[1]!, ...body, id: 'menu-page-new' }))
  await mountConsole('?section=menus', {
    menus: async () => ({ items: sampleMenus, apps: [] }),
    saveMenu,
  })

  await user.click(await screen.findByRole('button', { name: '新建菜单' }))
  const modal = within(screen.getByRole('dialog', { name: '新建菜单' }))

  // 1. 必填与编码格式校验：未选上级 -> 报错；选顶级节点 + 非法编码 -> 报错
  await user.type(modal.getByLabelText('名称'), '质量追溯大屏')
  await user.type(modal.getByLabelText('编码'), '.bad.code.')
  await user.click(modal.getByRole('button', { name: '确定' }))
  expect((await modal.findByRole('alert')).textContent).toContain('请选择上级菜单')

  await user.click(modal.getByLabelText('上级'))
  await user.type(modal.getByLabelText('上级'), '生产')
  await user.clear(modal.getByLabelText('上级'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: '顶级节点' }))
  await user.click(modal.getByRole('button', { name: '确定' }))
  expect((await modal.findByRole('alert')).textContent).toContain('编码只能输入英文')

  await user.clear(modal.getByLabelText('编码'))
  await user.type(modal.getByLabelText('编码'), 'mes.quality.trace')
  await user.click(modal.getByRole('button', { name: '确定' }))
  expect((await modal.findByRole('alert')).textContent).toContain('请选择菜单图标')

  // 2. 双图标库切换：Bootstrap 通用（实心/描边过滤 + 中文同义词搜索 + 分页）与 Simple 品牌库
  await user.click(modal.getByLabelText('图标'))
  const picker = within(await screen.findByRole('dialog', { name: '选择菜单图标' }))
  await waitFor(() => expect(picker.getByRole('button', { name: '图标下一页' })).toBeTruthy())
  await user.click(picker.getByRole('button', { name: '图标下一页' }))
  await user.click(picker.getByRole('button', { name: '图标上一页' }))
  await user.click(picker.getByRole('button', { name: '实心' }))
  await user.click(picker.getByRole('button', { name: '描边' }))
  await user.type(picker.getByLabelText('搜索图标'), '权限')
  await user.clear(picker.getByLabelText('搜索图标'))
  await user.click(picker.getByRole('tab', { name: '系统精选' }))
  expect(picker.getByRole('button', { name: /系统权限/ })).toBeTruthy()
  await user.click(picker.getByRole('tab', { name: 'Simple 品牌' }))
  await user.click(await picker.findByRole('button', { name: 'simple-icons:github' }))

  // 3. 页面类型（type=2）：校验类型必填后选择「页面」，填写路由地址与页面地址并切换开关
  await user.click(modal.getByRole('button', { name: '确定' }))
  expect((await modal.findByRole('alert')).textContent).toContain('请选择菜单类型')

  await user.click(modal.getByLabelText('类型'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '页面' }))
  await user.type(modal.getByLabelText('路由地址'), 'quality/trace')
  await user.type(modal.getByLabelText('页面地址'), 'mes/quality/index')
  await user.click(modal.getByRole('switch', { name: '隐藏' }))
  await user.click(modal.getByRole('button', { name: '确定' }))

  await waitFor(() => expect(saveMenu).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    parentId: null,
    name: '质量追溯大屏',
    code: 'mes.quality.trace',
    icon: 'simple-icons:github',
    iconColor: '',
    type: 2,
    urlAddress: '/quality/trace',
    pageAddress: 'mes/quality/index',
    hidden: true,
  }), undefined))

  // 4. 校验标准化表单栅格规范（24 栅格 / 600px 弹窗基准 / 主题色图标渲染）
  expect(FORM_LAYOUT_STANDARD.carriers.modal.widths.sm).toBe(600)
  expect(FORM_LAYOUT_STANDARD.grid.columns).toBe(24)
  expect(FORM_LAYOUT_STANDARD.grid.itemGap).toBe(20)
  const { container } = render(
    <FormGrid>
      <FormCol span={12}>{renderMenuIcon('bi:grid-fill', 16)}</FormCol>
      <FormCol span={12}>{renderMenuIcon('simple-icons:openai', 16)}</FormCol>
    </FormGrid>,
  )
  expect(container.querySelector('.jx-form-grid-24')).toBeTruthy()
  expect(container.querySelectorAll('.jx-form-col').length).toBe(2)
  expect(container.querySelector('.jx-theme-icon')).toBeTruthy()
})

it('覆盖匠心工业平台动态品牌、应用中心模块（官方 OTA 空间级开通与外部 MES 接入）、多应用菜单切换与应用级准入矩阵', async () => {
  const user = userEvent.setup()
  const appsList = [
    {
      code: 'mainSystem',
      name: '平台管理后台',
      kind: 'console' as const,
      icon: 'bi:shield-lock-fill',
      oidcClientId: 'jiangxin-gateway',
      entryUrl: '/admin/',
      accessPolicy: 'admin_only' as const,
      enabled: true,
      isBuiltin: true,
      operatorControlled: true,
      sortOrder: 1,
      description: '企业组织与多应用权限管理后台',
      menuCount: 19,
      totalNodeCount: 24,
      buttonCount: 42,
    },
    {
      code: 'dsh_client',
      name: 'DSH 客户端',
      kind: 'client' as const,
      icon: 'bi:terminal-fill',
      oidcClientId: 'jiangxin-desktop',
      entryUrl: null,
      accessPolicy: 'all_members_default' as const,
      enabled: true,
      isBuiltin: true,
      operatorControlled: true,
      sortOrder: 2,
      description: '全员默认开通的智能体桌面与工作区客户端',
      menuCount: 3,
      totalNodeCount: 4,
      buttonCount: 4,
    },
    {
      code: 'ota_market',
      name: 'OTA 软件市场',
      kind: 'official' as const,
      icon: 'bi:cloud-arrow-up-fill',
      oidcClientId: 'ota-market',
      entryUrl: '/admin/?app=ota_market&section=ota-overview',
      deliveryMode: 'builtin_plugin' as const,
      openMode: 'embed_menu' as const,
      accessPolicy: 'role_granted' as const,
      enabled: false,
      isBuiltin: true,
      operatorControlled: true,
      sortOrder: 3,
      description: '官方版本分发与终端升级中心',
      tags: ['设备运维', '制造业'],
      pinned: false,
      menuCount: 7,
      totalNodeCount: 7,
      buttonCount: 13,
    },
  ]

  const saveApp = vi.fn<OperationsApi['saveApp']>(async (_t, input, code) => {
    if (code) {
      const idx = appsList.findIndex(a => a.code === code)
      if (idx >= 0) {
        appsList[idx] = { ...appsList[idx]!, ...input, enabled: input.enabled ?? appsList[idx]!.enabled } as typeof appsList[number]
        return appsList[idx]!
      }
    }
    const created = {
      code: input.code ?? 'mes_prod',
      name: input.name,
      kind: (input.kind ?? 'external') as 'external',
      icon: input.icon ?? 'bi:box-seam-fill',
      oidcClientId: input.oidcClientId ?? null,
      entryUrl: input.entryUrl ?? null,
      accessPolicy: (input.accessPolicy ?? 'role_granted') as 'role_granted',
      enabled: input.enabled ?? true,
      isBuiltin: false,
      operatorControlled: false,
      sortOrder: input.sortOrder ?? 0,
      description: input.description ?? '',
      tags: input.tags ?? [],
      pinned: input.pinned ?? false,
      menuCount: 0,
      totalNodeCount: 0,
      buttonCount: 0,
    }
    appsList.push(created as unknown as typeof appsList[number])
    return created
  })
  const deleteApp = vi.fn<OperationsApi['deleteApp']>(async (_t, code) => {
    const idx = appsList.findIndex(a => a.code === code)
    if (idx >= 0) appsList.splice(idx, 1)
  })
  const menus = vi.fn<OperationsApi['menus']>(async (_t, query) => ({
    items: query?.appCode === 'mes_prod' ? [] : sampleMenus,
    apps: appsList.map(a => ({ appCode: a.code, appName: a.name, kind: a.kind, enabled: a.enabled })),
  }))
  const saveMenu = vi.fn<OperationsApi['saveMenu']>(async (_t, body) => ({
    ...sampleMenus[1]!,
    ...body,
    id: 'mes-menu-1',
    systemScope: body.systemScope ?? 'app',
    appCode: body.appCode ?? 'mes_prod',
    appName: body.appName ?? 'MES 制造执行系统',
  }))
  const saveSubjectAuthorize = vi.fn<OperationsApi['saveSubjectAuthorize']>(async (_t, subjectType, subjectId, draft) => ({
    subjectType,
    subjectId,
    grant: {
      menuIds: draft.menuIds ?? [],
      buttonIds: draft.buttonIds ?? [],
      columnIds: draft.columnIds ?? [],
      formIds: draft.formIds ?? [],
      dataSchemeIds: draft.dataSchemeIds ?? [],
      agentServiceIds: draft.agentServiceIds ?? [],
      appCodes: draft.appCodes ?? [],
    },
    truncated: false,
    maxPermissions: null,
    message: '权限配置已保存。',
  }))

  await mountConsole('?section=home', {
    apps: async () => ({ items: [...appsList] }),
    saveApp,
    deleteApp,
    menus,
    saveMenu,
    rbac: async () => ({
      applications: [...appsList],
      roles: [
        { id: 'role-member', code: 'role.space_member', name: '使用者', category: 'user', dataScope: 'self', menuIds: [], actionCodes: [], isSystem: true, bindings: [] },
      ],
      identities: [],
    }),
    subjectAuthorize: async (_t, subjectType, subjectId): Promise<SubjectAuthorizeOverview> => ({
      subjectType,
      subjectId,
      applications: [...appsList],
      menus: sampleMenus,
      agentServices: [],
      maxPermissions: null,
      grant: { menuIds: ['menu-dir', 'menu-order'], buttonIds: [], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: [], appCodes: ['dsh_client', 'mes_prod'] },
      ceiling: { menuIds: sampleMenus.map(m => m.id), buttonIds: ['btn-add'], columnIds: [], formIds: ['frm-qty'], dataSchemeIds: ['ds-dept'], agentServiceIds: [], appCodes: ['mainSystem', 'dsh_client', 'mes_prod', 'ota_market'] },
    }),
    saveSubjectAuthorize,
  })

  // 1. 默认平台品牌为「匠心工业平台」，系统参数更新事件实时刷新顶栏品牌与页脚
  expect(screen.getByRole('link', { name: '匠心工业平台 · 管理端首页' })).toBeTruthy()
  fireEvent(window, new CustomEvent(SYSTEM_SETTINGS_UPDATED_EVENT, {
    detail: {
      ...defaultSystemSettings,
      basic: { ...defaultSystemSettings.basic, systemName: '匠心智造云平台', copyright: '© 2026 匠心智造云平台' },
    },
  }))
  await waitFor(() => expect(screen.getByRole('link', { name: '匠心智造云平台 · 管理端首页' })).toBeTruthy())

  // 2. 切换至一级模块「应用中心」（单页模块自动收起左侧冗余导航栏）
  await user.click(screen.getByRole('button', { name: '应用中心' }))
  expect(await screen.findByText('OTA 软件市场')).toBeTruthy()
  expect(screen.queryByRole('complementary', { name: '管理端侧栏' })).toBeNull()

  // 停用项和桌面端只打开详情。语言切换保留分类、来源与访问状态。
  await user.click(screen.getByRole('button', { name: '全部分类' }))
  for (const [name, access] of [['DSH 客户端', '从桌面端启动'], ['OTA 软件市场', '未启用']] as const) {
    await user.click(screen.getByRole('button', { name }))
    const details = within(await screen.findByRole('dialog', { name: '应用详情 · ' + name }))
    expect(details.getByText(access)).toBeTruthy()
    expect(details.queryByRole('button', { name: '访问应用' })).toBeNull()
    expect(location.search).toBe('?section=app-center')
    await user.click(details.getByRole('button', { name: '关闭' }))
  }
  expect(saveApp).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: '切换导航语言' }))
  expect(screen.getByText('All sources')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Install' })).toBeTruthy()
  expect(screen.getByText('Desktop')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'DSH Client' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Maintenance' }))
  expect(screen.queryByText('DSH Client')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'All categories' }))
  const search = screen.getByRole('searchbox', { name: 'Search apps' })
  await user.type(search, 'marketplace')
  expect(screen.getByRole('heading', { name: 'OTA Marketplace' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'DSH Client' })).toBeNull()
  await user.clear(search)
  await user.click(screen.getByRole('button', { name: '切换导航语言' }))

  // 平台超管一键安装 OTA 软件市场：默认「嵌入菜单」立即挂载为顶栏一级模块，并支持一键切换为「新页面打开」独立工作区
  await user.click(screen.getByRole('button', { name: '安装' }))
  await waitFor(() => expect(saveApp).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({ enabled: true, openMode: 'embed_menu' }), 'ota_market'))
  const topModules = within(screen.getByRole('navigation', { name: '一级模块' }))
  expect(await topModules.findByRole('button', { name: 'OTA 软件市场' })).toBeTruthy()
  const otaCard = within(screen.getByRole('heading', { name: 'OTA 软件市场' }).closest('[role="listitem"]') as HTMLElement)
  expect(otaCard.getByRole('button', { name: '访问应用' })).toBeTruthy()
  await user.click(otaCard.getByRole('button', { name: '嵌入菜单' }))
  await waitFor(() => expect(saveApp).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({ openMode: 'new_tab' }), 'ota_market'))
  expect(Object.keys(saveApp.mock.calls.at(-1)![1]).sort()).toEqual([
    'code', 'name', 'kind', 'icon', 'entryUrl', 'description', 'tags', 'sortOrder', 'enabled', 'pinned',
    'deliveryMode', 'openMode', 'oidcClientId', 'accessPolicy', 'remoteEntry',
  ].sort())
  expect(topModules.queryByRole('button', { name: 'OTA 软件市场' })).toBeNull()
  const otaCardNewTab = within(screen.getByRole('heading', { name: 'OTA 软件市场' }).closest('[role="listitem"]') as HTMLElement)
  expect(otaCardNewTab.getByRole('link', { name: '访问应用' }).getAttribute('href')).toBe(
    '/admin/?app=ota_market&section=ota-overview',
  )

  // 创建外部独立业务应用 MES 制造执行系统（含应用标签与免登入口 URL）
  await user.click(screen.getByRole('button', { name: '创建应用' }))
  const appModal = within(screen.getByRole('dialog', { name: '创建应用' }))
  await user.type(appModal.getByLabelText('应用名称'), 'MES 制造执行系统')
  await user.type(appModal.getByLabelText('应用编码'), 'mes_prod')
  await user.click(appModal.getByRole('button', { name: '质量追溯' }))
  await user.type(appModal.getByLabelText('应用URL'), 'https://mes.example.test')
  await user.click(appModal.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(saveApp).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    code: 'mes_prod',
    name: 'MES 制造执行系统',
    entryUrl: 'https://mes.example.test',
    tags: ['质量追溯'],
  }), undefined))

  // 标签页签筛选、置顶切换，并从 MES 卡片底部操作栏一键跳转至该应用的菜单与权限
  await user.click(screen.getByRole('button', { name: '质量追溯' }))
  const mesCard = within(await screen.findByRole('listitem'))
  expect(mesCard.getByText('MES 制造执行系统')).toBeTruthy()
  expect(mesCard.getByRole('link', { name: '访问应用' }).getAttribute('href')).toBe(
    '/auth/sso/launch?target=https%3A%2F%2Fmes.example.test',
  )
  await user.click(mesCard.getByRole('button', { name: '置顶' }))
  await waitFor(() => expect(saveApp).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({ pinned: true }), 'mes_prod'))
  await user.click(mesCard.getByRole('button', { name: '菜单与权限' }))

  // 3. 菜单管理自动聚焦到 MES 制造执行系统，在此应用下新建页面菜单自动携带 systemScope='app' & appCode='mes_prod'
  const appBar = within(await screen.findByRole('region', { name: '所属应用切换' }))
  expect(appBar.getByRole('button', { name: 'MES 制造执行系统' }).getAttribute('aria-pressed')).toBe('true')
  await user.click(screen.getByRole('button', { name: '新建菜单' }))
  const mModal = within(screen.getByRole('dialog', { name: '新建菜单' }))
  await user.click(mModal.getByLabelText('上级'))
  await user.click(within(await screen.findByRole('tree')).getByRole('button', { name: '顶级节点' }))
  await user.type(mModal.getByLabelText('名称'), '工单执行看板')
  await user.type(mModal.getByLabelText('编码'), 'mes.workorder')
  await user.click(mModal.getByLabelText('图标'))
  const picker = within(await screen.findByRole('dialog', { name: '选择菜单图标' }))
  await user.click(await picker.findByRole('button', { name: 'bi:grid-fill' }))
  await user.click(mModal.getByLabelText('类型'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '页面' }))
  await user.type(mModal.getByLabelText('路由地址'), 'mes/workorder')
  await user.type(mModal.getByLabelText('页面地址'), 'mes/workorder/index')
  await user.click(mModal.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(saveMenu).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    systemScope: 'app',
    appCode: 'mes_prod',
    appName: 'MES 制造执行系统',
    code: 'mes.workorder',
    type: 2,
  }), undefined))

  // 4. 权限管理矩阵支持应用级访问准入勾选（勾选/取消应用准入并保存 appCodes）
  await user.click(screen.getByRole('button', { name: '系统管理' }))
  const sysNav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(sysNav.getByRole('link', { name: '权限管理' }))
  await user.click(await screen.findByRole('button', { name: /角色/ }))
  await user.click(await screen.findByRole('button', { name: /使用者/ }))
  const appAccessGroup = within(await screen.findByRole('group', { name: '应用访问准入' }))
  const otaCheckbox = within(appAccessGroup.getByText('OTA 软件市场').closest('label')!).getByRole('checkbox')
  await user.click(otaCheckbox)
  await user.click(screen.getByRole('button', { name: '保存权限' }))
  await waitFor(() => expect(saveSubjectAuthorize).toHaveBeenCalledWith(
    space.tenantId,
    'role',
    'role-member',
    expect.objectContaining({
      appCodes: expect.arrayContaining(['ota_market']),
    }),
  ))
})

it('普通员工（仅客户端权限）访问平台管理后台时拦截并展示已授权客户端与业务应用引导页', async () => {
  const user = userEvent.setup()
  history.replaceState(null, '', '/admin/')
  const logout = vi.fn(async () => '/admin/?signed-out')
  const api = {
    ...createApi(),
    session: async () => ({ subject: 'worker-01', displayName: '李作业员', kind: 'user', tenantId: space.tenantId, membershipId: 'm-worker' }),
    consoleAccess: async () => ({
      allowed: false,
      isPlatform: false,
      isAdministrator: false,
      workspaceName: space.name,
      consoleMenuIds: [],
      authorizedApps: [
        { code: 'dsh_client', name: 'DSH 客户端', kind: 'client' as const, icon: 'bi:terminal-fill', entryUrl: null, description: '全员默认开通的智能体客户端' },
        { code: 'mes_prod', name: 'MES 制造执行系统', kind: 'external' as const, icon: 'bi:boxes', entryUrl: 'https://mes.example.test', description: '车间生产执行系统' },
      ],
    }),
    logout,
  } as ReturnType<typeof createApi>

  const host = await createConsoleHost(api)
  disposeHosts.push(() => host.dispose())
  render(<App host={host} api={api} />)

  const gate = within(await screen.findByRole('region', { name: '仅限平台管理员访问' }))
  expect(gate.getByRole('heading', { name: '仅限平台管理员访问' })).toBeTruthy()
  expect(gate.getByText('DSH 客户端')).toBeTruthy()
  expect(gate.getByText('MES 制造执行系统')).toBeTruthy()
  expect(gate.getByRole('link', { name: '打开应用' }).getAttribute('href')).toBe(
    '/auth/sso/launch?target=https%3A%2F%2Fmes.example.test',
  )
  expect(screen.queryByRole('tablist', { name: '工作区页签' })).toBeNull()

  await user.click(gate.getByRole('button', { name: '退出并切换管理员账号' }))
  await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
})

it('覆盖应用中心编辑/删除/标签回车/图标方格/URL复制与平台推理角色授权', async () => {
  const user = userEvent.setup()
  const appsList = [
    {
      code: 'custom_wms',
      name: 'WMS 仓储中心',
      kind: 'external' as const,
      icon: 'bi:boxes',
      oidcClientId: 'wms-web',
      entryUrl: 'https://wms.example.test',
      accessPolicy: 'role_granted' as const,
      enabled: true,
      isBuiltin: false,
      operatorControlled: false,
      sortOrder: 5,
      description: '智能立体仓库系统',
      tags: ['仓储物流'],
      pinned: false,
      menuCount: 0,
      totalNodeCount: 0,
      buttonCount: 0,
    },
    {
      code: 'compute_inference',
      name: '算力与推理',
      kind: 'official' as const,
      icon: 'bi:gpu-card',
      oidcClientId: 'compute-inference',
      entryUrl: '/admin/?app=compute_inference&section=models',
      accessPolicy: 'role_granted' as const,
      enabled: true,
      isBuiltin: true,
      operatorControlled: true,
      sortOrder: 3,
      description: '统筹模型管理与算力推理服务',
      tags: ['设备运维'],
      pinned: false,
      deliveryMode: 'builtin_plugin' as const,
      openMode: 'embed_menu' as const,
      menuCount: 11,
      totalNodeCount: 11,
      buttonCount: 15,
    },
  ]
  const saveApp = vi.fn<OperationsApi['saveApp']>(async (_t, input, code) => {
    const idx = appsList.findIndex(item => item.code === (code ?? input.code ?? 'custom_wms'))
    if (idx >= 0) {
      appsList[idx] = { ...appsList[idx]!, ...input } as typeof appsList[number]
      return { ...appsList[idx]!, code: code ?? input.code ?? 'custom_wms' }
    }
    return { ...appsList[0]!, ...input, code: code ?? input.code ?? 'custom_wms' }
  })
  const deleteApp = vi.fn<OperationsApi['deleteApp']>(async (_t, code) => {
    const idx = appsList.findIndex(item => item.code === code)
    if (idx >= 0) appsList.splice(idx, 1)
  })
  const savePlatformModelRole = vi.fn<OperationsApi['savePlatformModelRole']>(async () => {})

  await mountConsole('?section=app-center', {
    apps: async () => ({ items: [...appsList] }),
    saveApp,
    deleteApp,
    rbac: async () => ({ roles: [], identities: [] }),
    platformModelRoles: async () => ({
      permissions: ['kun.model-gateway:inference.manage', 'kun.model-gateway:models.manage'],
      roles: [{ code: 'platform.inference', permissions: ['kun.model-gateway:inference.manage'], members: ['ops-1'] }],
    }),
    savePlatformModelRole,
  })

  // 1. 应用中心：搜索、范围与排序筛选、卡片主体跳转、编辑应用（64x64 图标方格选图标、回车新增自定义标签、打开与复制 URL、移除标签）、删除自建应用
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
  const wmsCard = within((await screen.findByText('WMS 仓储中心')).closest('[role="listitem"]') as HTMLElement)
  await user.click(screen.getByText('WMS 仓储中心'))
  expect(openSpy).not.toHaveBeenCalled()
  const details = within(screen.getByRole('dialog', { name: '应用详情 · WMS 仓储中心' }))
  expect(details.getByText('新页面打开')).toBeTruthy()
  await user.click(details.getByRole('button', { name: '访问应用' }))
  expect(openSpy).toHaveBeenCalledWith('/auth/sso/launch?target=https%3A%2F%2Fwms.example.test', '_blank', 'noopener,noreferrer')

  await user.click(screen.getByLabelText('应用来源筛选'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '自定义接入' }))
  await user.click(screen.getByLabelText('应用排序方式'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '按排序降序' }))
  await user.click(screen.getByLabelText('应用排序方式'))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: '按名称排序' }))

  await user.type(screen.getByLabelText('搜索应用'), 'WMS')
  expect(screen.getByText('WMS 仓储中心')).toBeTruthy()

  await user.click(wmsCard.getByRole('button', { name: '编辑应用' }))
  const editDialog = within(screen.getByRole('dialog', { name: '编辑应用' }))
  const tagInput = editDialog.getByLabelText('应用标签')
  await user.type(tagInput, '冷链追溯{Enter}')
  expect(editDialog.getByText('冷链追溯')).toBeTruthy()
  await user.click(editDialog.getByRole('button', { name: '移除标签 仓储物流' }))
  await user.click(editDialog.getByRole('button', { name: '打开' }))
  await user.click(editDialog.getByRole('button', { name: '复制' }))
  await user.click(editDialog.getByLabelText('应用图标'))
  const iconDialog = within(await screen.findByRole('dialog', { name: '选择菜单图标' }))
  await user.click(await iconDialog.findByRole('button', { name: 'bi:cpu-fill' }))
  await user.click(editDialog.getByRole('button', { name: '确定' }))
  await waitFor(() => expect(saveApp).toHaveBeenCalledWith(space.tenantId, expect.objectContaining({
    icon: 'bi:cpu-fill',
    tags: ['冷链追溯'],
  }), 'custom_wms'))

  const refreshedCard = within((await screen.findByText('WMS 仓储中心')).closest('[role="listitem"]') as HTMLElement)
  await user.click(refreshedCard.getByRole('button', { name: '删除' }))
  const delDialog = within(screen.getByRole('dialog', { name: '删除应用' }))
  await user.click(delDialog.getByRole('button', { name: '删除' }))
  await waitFor(() => expect(deleteApp).toHaveBeenCalledWith(space.tenantId, 'custom_wms'))

  // 2. 应用内独立授权：从已启用的「算力与推理」导航进入「权限与角色」，覆盖新建与编辑平台推理角色授权
  await user.click(screen.getByRole('button', { name: '算力与推理' }))
  const ciNav = within(screen.getByRole('navigation', { name: '管理端导航' }))
  await user.click(ciNav.getByRole('link', { name: '权限与角色' }))
  expect(await screen.findByText('platform.inference')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '新建平台推理角色' }))
  const createRoleDialog = within(screen.getByRole('dialog', { name: '新建平台推理角色' }))
  await user.type(createRoleDialog.getByPlaceholderText('platform.inference'), 'platform.ops')
  await user.type(createRoleDialog.getByPlaceholderText(/一行一个用户标识/), 'ops-2')
  await user.click(createRoleDialog.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(savePlatformModelRole).toHaveBeenCalledWith(expect.objectContaining({
    code: 'platform.ops',
    members: ['ops-2'],
  })))
  await user.click(screen.getByRole('button', { name: '编辑授权' }))
  const roleDialog = within(screen.getByRole('dialog', { name: '编辑平台推理角色' }))
  await user.click(roleDialog.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(savePlatformModelRole).toHaveBeenCalledWith(expect.objectContaining({
    code: 'platform.inference',
  })))
  openSpy.mockRestore()
})
