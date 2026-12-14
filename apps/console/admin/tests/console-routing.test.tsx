// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Integrations, LoginMethodSettings } from '@jx/integrations'
import { App } from '../src/App'
import { createApi, RequestError, type Catalog } from '../src/api'
import { signInPath } from '../src/console-route'
import { createConsoleHost } from '../src/host'
import { apiError, CHOICES, directory, fakeApi, selection, ticket } from '../../auth/tests/fake-identity'

const integrations: Integrations = {
  revision: 1, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null },
}
const emptyCatalog: Catalog = { upstreams: [], models: [] }
const loginSettings: LoginMethodSettings = {
  revision: 0,
  methods: (['password', 'wechat', 'sms', 'email', 'sso'] as const).map(id => ({ id, web: true, desktop: id !== 'password', available: id === 'password', reason: null })),
  sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' },
  terms: { serviceUrl: null, privacyUrl: null },
}
function testApi() {
  return {
    ...createApi(), session: vi.fn(async () => ({ subject: 'operator', displayName: '管理员' })),
    catalog: vi.fn(async () => emptyCatalog), integrations: vi.fn(async () => integrations), loginMethods: vi.fn(async () => loginSettings),
    consoleAccess: vi.fn(async () => ({
      allowed: true,
      hasConsoleMenus: true,
      isPlatform: true,
      isAdministrator: true,
      workspaceName: '平台管理',
      consoleMenuIds: [],
      authorizedApps: [{
        code: 'compute_inference',
        name: '算力与推理',
        kind: 'official' as const,
        icon: 'bi:gpu-card',
        entryUrl: '/admin/?app=compute_inference&section=models',
        description: '',
        deliveryMode: 'builtin_plugin' as const,
        openMode: 'embed_menu' as const,
      }],
    })),
  }
}
beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

it('首次改密已完成但网关未能登录时返回登录表单，保留原入口', async () => {
  history.replaceState(null, '', '/admin/?section=models')
  const user = userEvent.setup()
  const api = { ...testApi(), session: vi.fn(async () => { throw new RequestError(401) }) }
  const idApi = fakeApi({
    firstRun: async () => 'complete',
    loginDirectory: async () => directory({ methods: ['password'] }),
    login: async () => ({ kind: 'change-password', ticket: ticket() }),
    changePassword: async () => { throw apiError(409, 'PASSWORD_CHANGED_LOGIN_REQUIRED') },
  })
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} identityApi={idApi} />)
  await user.type(await screen.findByLabelText('用户名、手机号或邮箱'), 'demo')
  await user.type(screen.getByLabelText('密码'), 'pw-1')
  await user.click(screen.getByRole('button', { name: '登录' }))
  await user.type(await screen.findByLabelText('新密码'), 'New-password-1')
  await user.type(screen.getByLabelText('确认新密码'), 'New-password-1')
  await user.click(screen.getByRole('button', { name: '保存并继续' }))
  expect(await screen.findByText('新密码已保存。请使用新密码重新登录。')).toBeTruthy()
  expect((screen.getByLabelText('密码') as HTMLInputElement).value).toBe('')
  expect(screen.queryByLabelText('新密码')).toBeNull()
  expect(idApi.changePassword).toHaveBeenCalledTimes(1)
  expect(location.search).toBe('?section=models')
  host.dispose()
})

it('概览、模型服务和集成中心共用已认证外壳，页签支持前进、后退和重新打开', async () => {
  const user = userEvent.setup()
  const api = testApi()
  const host = await createConsoleHost(api)
  const mounted = render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '你好，管理员' })
  expect(screen.queryByRole('navigation', { name: '管理端导航' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '算力与推理' }))
  const nav = screen.getByRole('navigation', { name: '管理端导航' })
  await user.click(within(nav).getByRole('link', { name: '模型服务' }))
  await screen.findByRole('heading', { name: '模型服务' })
  await user.click(screen.getByRole('button', { name: '集成中心' }))
  await user.click(within(nav).getByRole('link', { name: '消息与验证码' }))
  await screen.findByRole('heading', { name: '消息与验证码' })
  expect(screen.getByRole('navigation', { name: '管理端导航' })).toBe(nav)
  await user.click(screen.getByRole('tab', { name: '短信服务' }))
  await user.click(screen.getByRole('tab', { name: '邮件服务' }))
  expect(location.search).toBe('?section=integrations&tab=email')
  expect(signInPath(true)).toBe('/auth/login?returnTo=%2Fadmin%2F%3Fsection%3Dintegrations%26tab%3Demail&prompt=select_account')
  act(() => history.back())
  await waitFor(() => expect(within(screen.getByRole('main')).getByRole('tab', { selected: true }).textContent).toBe('短信服务'))
  act(() => history.forward())
  await waitFor(() => expect(within(screen.getByRole('main')).getByRole('tab', { selected: true }).textContent).toBe('邮件服务'))
  expect(api.session).toHaveBeenCalledTimes(1)
  expect(api.integrations).toHaveBeenCalledTimes(1)
  mounted.unmount()
  render(<App host={host} api={api} />)
  expect((await screen.findByRole('tab', { name: '邮件服务', selected: true })).textContent).toBe('邮件服务')
  expect(api.session).toHaveBeenCalledTimes(2)
  host.dispose()
})

it('旧模块的迟到响应不会改写当前模块，模块权限拒绝后侧栏仍可用', async () => {
  const user = userEvent.setup()
  const api = testApi()
  let finish!: (value: Catalog) => void
  api.catalog.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  api.integrations.mockRejectedValueOnce(new RequestError(403))
  history.replaceState(null, '', '/admin/?section=models')
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  const nav = await screen.findByRole('navigation', { name: '管理端导航' })
  await user.click(screen.getByRole('button', { name: '集成中心' }))
  await user.click(within(nav).getByRole('link', { name: '消息与验证码' }))
  await screen.findByRole('heading', { name: '需要平台管理权限' })
  await act(async () => finish(emptyCatalog))
  expect(within(nav).getByRole('link', { name: '消息与验证码' }).getAttribute('aria-current')).toBe('page')
  expect(screen.queryByRole('heading', { name: '模型服务' })).toBeNull()
  await user.click(screen.getByRole('tab', { name: '模型服务' }))
  await screen.findByRole('heading', { name: '模型服务' })
  expect(api.session).toHaveBeenCalledTimes(1)
  host.dispose()
})

it('退出没成时留在管理端并提示重试，不显示成已退出', async () => {
  const user = userEvent.setup()
  // 身份服务连不上时网关回 502、会话保留：退出接口抛错。
  const api = { ...testApi(), logout: vi.fn<() => Promise<string>>().mockRejectedValue(new RequestError(502)) }
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '你好，管理员' })
  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '退出登录' }))
  expect((await screen.findByRole('alert')).textContent).toContain('退出未完成，请重试。')
  expect(screen.getByRole('navigation', { name: '一级模块' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: '已退出登录' })).toBeNull()
  expect(location.search).toBe('')
  // 可以再点一次重试。
  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '退出登录' }))
  await waitFor(() => expect(api.logout).toHaveBeenCalledTimes(2))
  host.dispose()
})

it('旧的集成中心与添加供应商书签仍然有效，退出后重新登录保留模块落点', async () => {
  const api = testApi()
  const host = await createConsoleHost(api)
  history.replaceState(null, '', '/admin/#add-provider')
  expect(signInPath()).toContain(encodeURIComponent('/admin/#add-provider'))
  const model = render(<App host={host} api={api} />)
  await screen.findByRole('dialog', { name: '添加供应商' })
  model.unmount()
  history.replaceState(null, '', '/admin/?section=integrations')
  const center = render(<App host={host} api={api} />)
  expect((await screen.findByRole('tab', { name: '供应商配置', selected: true })).textContent).toBe('供应商配置')
  center.unmount()
  history.replaceState(null, '', '/admin/?section=integrations&signed-out')
  const user = userEvent.setup()
  const idApi = fakeApi({
    firstRun: async () => 'complete',
    loginDirectory: async () => directory({ methods: ['password'], flags: { registration: false, email: false, sms: false, wechat: false } }),
  })
  render(<App host={host} api={api} identityApi={idApi} />)
  await screen.findByRole('heading', { name: '欢迎登录匠心' })
  // 首次仅开启 password 时，管理端只展示纯粹的账号密码登录表单，不渲染未配置/未启用的手机号、微信、邮箱与单点登录入口
  expect(screen.queryByRole('tab', { name: '手机号登录' })).toBeNull()
  expect(screen.queryByRole('button', { name: '微信' })).toBeNull()
  expect(screen.queryByRole('button', { name: '邮箱' })).toBeNull()
  expect(screen.queryByText('其他登录方式')).toBeNull()
  expect(screen.queryByRole('navigation', { name: '管理端导航' })).toBeNull()
  await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'ops')
  await user.type(screen.getByLabelText('密码'), 'Secret-123!')
  await user.click(screen.getByRole('button', { name: '登录' }))
  expect((await screen.findByRole('tab', { name: '供应商配置', selected: true })).textContent).toBe('供应商配置')
  expect(location.search).toBe('?section=integrations')
  expect(api.session).toHaveBeenCalledTimes(3)
  host.dispose()
})

it('未初始化时在管理端右侧手动创建超级管理员，完成后原地切换到欢迎登录界面', async () => {
  const user = userEvent.setup()
  const api = { ...testApi(), session: vi.fn<() => Promise<{ subject: string; displayName: string }>>().mockRejectedValueOnce(new RequestError(401)).mockResolvedValue({ subject: 'admin', displayName: '超管' }) }
  const idApi = fakeApi({
    firstRun: async () => 'local',
    loginDirectory: async () => directory({ methods: ['password'], flags: { registration: false, email: false, sms: false, wechat: false } }),
  })
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} identityApi={idApi} />)
  await screen.findByRole('heading', { name: '配置基础环境' })
  await user.type(await screen.findByLabelText('数据库主机'), 'pg.internal')
  await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
  await screen.findByRole('heading', { name: '创建超级管理员' })
  await user.type(screen.getByLabelText('用户名'), 'superadmin')
  await user.type(screen.getByLabelText('创建密码'), 'Strong-Pass-9!')
  await user.type(screen.getByLabelText('确认密码'), 'Strong-Pass-9!')
  await user.click(screen.getByRole('button', { name: '创建超级管理员' }))
  expect(idApi.createFirstOperator).toHaveBeenCalledWith(
    expect.objectContaining({ username: 'superadmin', password: 'Strong-Pass-9!' }),
    expect.any(AbortSignal),
  )
  await screen.findByRole('heading', { name: '欢迎登录匠心' })
  expect(screen.getByText('现在可以使用超级管理员账号和密码登录管理端。')).toBeTruthy()
  expect(location.pathname).toBe('/admin/')
  host.dispose()
})

it('「系统参数」与「系统策略」收拢于系统设置组，兼容旧书签直达，无平台管理权限时与集成中心提示一致', async () => {
  const user = userEvent.setup()
  const api = testApi()
  const host = await createConsoleHost(api)
  const first = render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '你好，管理员' })
  await user.click(screen.getByRole('button', { name: '系统管理' }))
  const nav = await screen.findByRole('navigation', { name: '管理端导航' })
  const labels = within(nav).getAllByRole('link').map(link => link.getAttribute('aria-label'))
  expect(labels).toEqual(['系统参数', '系统策略'])
  expect(within(nav).getByRole('button', { name: '系统权限' })).toBeTruthy()
  expect(within(nav).getByText('系统设置')).toBeTruthy()
  expect(within(nav).queryByText('企业与身份')).toBeNull()

  await user.click(within(nav).getByRole('link', { name: '系统策略' }))
  await screen.findByRole('heading', { name: '系统策略', level: 1 })
  expect(location.search).toBe('?section=system-strategy')
  expect(within(nav).getByRole('link', { name: '系统策略' }).getAttribute('href')).toBe('/admin/?section=system-strategy')
  expect(document.title).toBe('系统策略 · 匠心管理端')

  await user.click(screen.getByRole('tab', { name: '登录方式' }))
  expect(location.search).toBe('?section=system-strategy&tab=methods')

  // 从登录方式的手机号未绑定状态一键跳到消息与验证码（短信服务），再一键回跳登录方式页签
  await user.click(screen.getByRole('button', { name: '去配置短信通道 →' }))
  await screen.findByRole('heading', { name: '消息与验证码', level: 1 })
  expect(location.search).toBe('?section=integrations&tab=sms')
  await user.click(screen.getByRole('button', { name: '前往登录方式' }))
  await screen.findByRole('heading', { name: '系统策略', level: 1 })
  expect(location.search).toBe('?section=system-strategy&tab=methods')
  first.unmount()

  // 旧书签 ?section=login-methods 仍可直接打开系统策略页并校验权限
  history.replaceState(null, '', '/admin/?section=login-methods')
  // 首次点一级模块也会激活默认页，早于左栏点击发起请求。单独计数旧书签的请求。
  expect(api.loginMethods).toHaveBeenCalledTimes(4)
  api.loginMethods.mockClear().mockRejectedValueOnce(new RequestError(403))
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '需要平台管理权限' })
  expect(screen.getByRole('alert').textContent).toBe('此账号没有平台管理权限。')
  expect(api.loginMethods).toHaveBeenCalledTimes(1)
  host.dispose()
})

it('点击「切换工作空间」进入空间选择页且不退出当前会话，取消后原地返回，确认后切换空间会话', async () => {
  const user = userEvent.setup()
  const api = {
    ...testApi(),
    logout: vi.fn<() => Promise<string>>(),
  }
  const idApi = fakeApi({
    beginSwitch: async () => selection([
      { key: 'platform', membershipId: null, tenantId: null, tenantCode: null, tenantName: null, displayName: '超级管理员', platform: true, tenantAdmin: false },
      ...CHOICES,
    ]),
  })
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} identityApi={idApi} />)
  await screen.findByRole('heading', { name: '你好，管理员' })

  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '切换工作空间' }))

  await screen.findByRole('heading', { name: '请选择登录空间' })
  expect(api.logout).not.toHaveBeenCalled()
  expect(idApi.beginSwitch).toHaveBeenCalledTimes(1)
  expect(screen.getByText('当前登录')).toBeTruthy()
  expect(screen.getByText('平台超级管理员')).toBeTruthy()

  // 展开标签说明
  await user.click(screen.getByRole('button', { name: /标签说明/ }))
  expect(screen.getByRole('note').textContent).toContain('标识你当前正在使用或上一次进入的工作空间')

  // 点击取消：直接回到控制台，会话没有被销毁
  await user.click(screen.getByRole('button', { name: '取消，返回当前控制台' }))
  await screen.findByRole('heading', { name: '你好，管理员' })
  expect(api.logout).not.toHaveBeenCalled()

  // 再次进入切换空间并选择企业组织确认登录
  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '切换工作空间' }))
  await screen.findByRole('heading', { name: '请选择登录空间' })
  await user.click(screen.getByRole('button', { name: /甲方科技/ }))
  await user.click(screen.getByRole('button', { name: '登录' }))

  expect(idApi.select).toHaveBeenCalledWith(expect.objectContaining({ membershipId: 'm-acme' }), expect.any(AbortSignal))
  await screen.findByRole('heading', { name: '你好，管理员' })
  expect(api.logout).not.toHaveBeenCalled()
  host.dispose()
})

it('同源登录遇多身份时展示空间选择卡片，切换空间支持失败重试、票据过期自动刷新与切换其他账号登录', async () => {
  const user = userEvent.setup()
  let authed = false
  const api = {
    ...testApi(),
    systemSettings: vi.fn(),
    session: vi.fn(async () => {
      if (!authed) throw new RequestError(401)
      return { subject: 'operator', tenantId: 't-acme', membershipId: 'm-acme', displayName: '管理员' }
    }),
    logout: vi.fn(async () => { authed = false; return '' }),
  }
  const multiChoices = [
    { key: 'platform', membershipId: null, tenantId: null, tenantCode: null, tenantName: null, displayName: '超级管理员', platform: true, tenantAdmin: false },
    ...CHOICES,
  ]
  const idApi = fakeApi({
    firstRun: async () => 'complete',
    loginDirectory: async () => directory({ methods: ['password'] }),
    login: async () => selection(multiChoices),
    select: vi.fn(async () => { authed = true; return { kind: 'authenticated' as const } }),
    beginSwitch: vi.fn()
      .mockRejectedValueOnce(apiError(503, 'UNAVAILABLE'))
      .mockResolvedValue(selection(multiChoices)),
  })

  const host = await createConsoleHost(api)
  render(<App host={host} api={api} identityApi={idApi} />)

  // 1. 同源登录返回多空间时直接进入空间选择页
  await screen.findByRole('heading', { name: '欢迎登录匠心' })
  await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'ops')
  await user.type(screen.getByLabelText('密码'), 'Secret-123!')
  await user.click(screen.getByRole('button', { name: '登录' }))
  await screen.findByRole('heading', { name: '请选择登录空间' })
  await user.click(screen.getByRole('button', { name: /乙方贸易/ }))
  await user.click(screen.getByRole('button', { name: '登录' }))
  await screen.findByRole('heading', { name: '你好，管理员' })

  expect(api.systemSettings).not.toHaveBeenCalled() // 组织身份不能读取平台专用设置。

  // 2. 发起切换首次 503 失败 -> 点击重试恢复 -> 票据过期自动刷新 -> 切换其他账号登录
  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '切换工作空间' }))
  expect(await screen.findByText('暂时无法读取可切换的工作空间，当前登录会话保持不变。')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '重试' }))
  await screen.findByRole('heading', { name: '请选择登录空间' })

  idApi.select.mockRejectedValueOnce(apiError(400, 'LOGIN_TICKET_INVALID'))
  await user.click(screen.getByRole('button', { name: '登录' }))
  expect(await screen.findByText(/选择票据已过期，已为你刷新空间列表/)).toBeTruthy()

  await user.click(screen.getByRole('button', { name: '切换其他账号登录' }))
  await waitFor(() => expect(api.logout).toHaveBeenCalledTimes(1))
  await screen.findByRole('heading', { name: '欢迎登录匠心' })
  host.dispose()
})

it('管理端与认证页共用登录与初始化组合包：按需挂载单机包与密码+邮箱独立通道插件时自动隐藏未挂载的短信、微信与单点登录', async () => {
  const user = userEvent.setup()
  let authed = false
  const api = {
    ...testApi(),
    session: vi.fn(async () => {
      if (!authed) throw new RequestError(401)
      return { subject: 'opsadmin', tenantId: null, membershipId: null, displayName: '运维管理员' }
    }),
  }
  const idApi = fakeApi({
    readSetupStatus: async () => ({
      state: 'local',
      databaseConfigured: false,
      defaultProfile: 'standalone',
      profiles: ['standalone'],
    }),
    loginDirectory: async () => directory({
      methods: ['password', 'email', 'sms', 'wechat', 'sso'],
      flags: { email: true, sms: true, wechat: true, registration: true },
    }),
    login: async () => {
      authed = true
      return { kind: 'authenticated' as const }
    },
  })

  const host = await createConsoleHost(api, {
    authBundleMode: 'standalone',
    authChannels: ['password', 'email'],
  })
  render(<App host={host} api={api} identityApi={idApi} />)

  // 1. 冷启动单机初始化插件在 /admin 内先完成基础环境探测，通过后再创建超管（因只挂载了单机插件，不渲染集群切换器）
  await screen.findByTestId('setup-profile-standalone')
  expect(screen.queryByRole('radio', { name: /集团 \/ 集群环境/ })).toBeNull()
  expect(screen.queryByLabelText('用户名')).toBeNull()
  await user.type(await screen.findByLabelText('数据库主机'), 'pg.internal')
  await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
  await user.type(await screen.findByLabelText('用户名'), 'opsadmin')
  await user.type(screen.getByLabelText('创建密码'), 'Admin-Setup-Pass-1')
  await user.type(screen.getByLabelText('确认密码'), 'Admin-Setup-Pass-1')
  await user.click(screen.getByRole('button', { name: '创建超级管理员' }))

  // 2. 初始化完成后原地切入共用 @jx/auth-login ConsoleView：仅显示已挂载的密码与邮箱（含注册），不显示未挂载的手机号、微信与单点登录
  await screen.findByRole('heading', { name: '欢迎登录匠心' })
  expect(screen.queryByRole('tab', { name: '手机号登录' })).toBeNull()
  expect(screen.queryByRole('button', { name: '微信' })).toBeNull()
  expect(screen.queryByRole('button', { name: '单点登录' })).toBeNull()
  expect(screen.getByRole('button', { name: '邮箱' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '注册账号' })).toBeTruthy()

  await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'opsadmin')
  await user.type(screen.getByLabelText('密码'), 'Admin-Setup-Pass-1')
  await user.click(screen.getByRole('button', { name: '登录' }))
  await screen.findByRole('heading', { name: '你好，运维管理员' })
  host.dispose()
})

it.each([
  { methods: ['password', 'email'] as const, sso: undefined },
  { methods: ['password', 'email', 'wechat', 'sms', 'sso'] as const, sso: false },
  { methods: null, sso: undefined },
])('管理端按目录和能力开关共同控制渠道，不显示未配置的入口 %j', async ({ methods, sso }) => {
  history.replaceState(null, '', '/admin/?signed-out')
  const api = testApi()
  const host = await createConsoleHost(api)
  const identityApi = fakeApi({ loginDirectory: async () => directory({
    methods: methods ? [...methods] : null, flags: { email: true, wechat: false, sms: false, sso },
  }) })
  render(<App host={host} api={api} identityApi={identityApi} />)
  await screen.findByRole('button', { name: '邮箱' })
  expect(screen.getByTestId('identity-login-form')).toBeTruthy()
  expect(screen.queryByRole('tab', { name: '手机号登录' })).toBeNull()
  expect(screen.queryByRole('button', { name: /微信|单点登录/ })).toBeNull()
  expect(identityApi.startWechat).not.toHaveBeenCalled()
  expect(api.session).not.toHaveBeenCalled()
  host.dispose()
})

it('概览不为没有入口的外部应用生成无效跳转', async () => {
  const base = testApi()
  const access = await base.consoleAccess()
  const api = { ...base, consoleAccess: async () => ({ ...access, authorizedApps: [
    { code: 'external', kind: 'lowcode' as const, name: '生产协同', icon: 'bi:app', description: '',
      entryUrl: null, deliveryMode: 'external_sso' as const, openMode: 'new_tab' as const },
  ] }) }
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await screen.findByText('未配置地址')
  expect(screen.queryByRole('link', { name: '打开' })).toBeNull()
  expect(screen.getByText('暂无应用描述')).toBeTruthy()
  host.dispose()
})

it.each([
  { platform: true, revision: undefined, listed: false, visible: true },
  { platform: false, revision: undefined, listed: false, visible: false },
  { platform: true, revision: 1, listed: false, visible: false },
  { platform: true, revision: undefined, listed: true, visible: false },
])('仅旧平台管理员且目录确实缺少两组内置模块时恢复菜单 %j', async ({ platform, revision, listed, visible }) => {
  const base = testApi()
  const item = (code: string) => ({ code, name: code, kind: 'official' as const, icon: 'bi:app', entryUrl: null,
    description: '', oidcClientId: null, accessPolicy: 'admin_only' as const, enabled: false, isBuiltin: true, sortOrder: 0 })
  const apps = vi.fn(async () => ({ items: [item('mainSystem'), ...(listed ? [item('compute_inference')] : [])] }))
  const api = { ...base, consoleAccess: async () => ({
    allowed: true, hasConsoleMenus: true, isPlatform: platform, isAdministrator: true,
    identityRevision: revision, consoleMenuIds: [], authorizedApps: [{ ...item('dsh_client'), enabled: true }],
  }), operations: {
    spaces: async () => ({ items: [{ tenantId: 'first', code: 'one', name: '演示', status: 'active', memberCount: 1, pendingApprovalCount: 0, createdAt: '' }] }),
    apps,
  } }
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '你好，管理员' })
  for (const name of ['智能中心', '算力与推理']) expect(!!screen.queryByRole('button', { name })).toBe(visible)
  if (!platform || revision) expect(apps).not.toHaveBeenCalled()
  if (visible) {
    await screen.findByText(/统筹云端与自托管模型接入/)
    expect(screen.queryByText(/compute_inference|intelligence_center|微信：|邮箱登录：/)).toBeNull()
  }
  host.dispose()
})
