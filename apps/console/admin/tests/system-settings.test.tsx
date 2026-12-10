// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkPasswordAgainstPolicy, defaultSystemSettings, emptyEnterpriseProfile,
  isValidIpOrCidr, parseIpList, systemSettingsError,
  type EnterpriseProfile, type Integrations, type LoginMethodSettings, type SystemSettings,
} from '@jx/integrations'
import { App } from '../src/App'
import { createApi, RequestError, type Catalog } from '../src/api'
import { createConsoleHost } from '../src/host'

const emptyIntegrations: Integrations = {
  revision: 1, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null },
}
const emptyCatalog: Catalog = { upstreams: [], models: [] }
const configuredEnterprise: EnterpriseProfile = {
  revision: 2,
  configured: true,
  name: '华辰精密制造股份有限公司',
  shortName: '华辰智造',
  code: 'huachen',
  industry: '高端装备制造',
  logoDataUrl: null,
  contactName: '张工',
  contactPhone: '13800138000',
  contactEmail: 'admin@huachen.com',
  portalTitle: '华辰智造 · 匠心工作区',
  welcomeMessage: null,
  updatedAt: '2026-12-09T00:00:00Z',
}
const sampleLoginMethods: LoginMethodSettings = {
  revision: 1,
  methods: (['password', 'wechat', 'sms', 'email', 'sso'] as const).map(id => ({
    id, web: true, desktop: id !== 'password', available: id === 'password' || id === 'email', reason: null,
  })),
  sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' },
  terms: { serviceUrl: null, privacyUrl: null },
}

function makeHarness(initialSys: SystemSettings = defaultSystemSettings, initialEnt: EnterpriseProfile = configuredEnterprise) {
  let storedSys = structuredClone(initialSys)
  let storedEnt = structuredClone(initialEnt)
  const api = {
    ...createApi(),
    session: vi.fn(async () => ({ subject: 'admin', displayName: '管理员' })),
    catalog: vi.fn(async () => emptyCatalog),
    integrations: vi.fn(async () => emptyIntegrations),
    loginMethods: vi.fn(async () => sampleLoginMethods),
    enterprise: vi.fn(async () => storedEnt),
    saveEnterprise: vi.fn(async (input) => {
      storedEnt = { ...input, revision: input.revision + 1, configured: true, updatedAt: '2026-12-09T08:00:00Z' }
    }),
    systemSettings: vi.fn(async () => storedSys),
    saveSystemSettings: vi.fn(async (input) => {
      storedSys = { ...input, revision: input.revision + 1, updatedAt: '2026-12-09T08:00:00Z' }
    }),
  }
  return { api, getStoredSys: () => storedSys }
}

beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('系统设置：系统参数（基础参数 / 日程设置 / 日志设置，不含流程设置）', () => {
  it('支持保存平台与组织身份基础参数、日程设置和日志自动清理策略', async () => {
    const user = userEvent.setup()
    const { api, getStoredSys } = makeHarness()
    history.replaceState(null, '', '/admin/?section=system-params')
    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    await screen.findByRole('heading', { name: '系统参数', level: 1 })
    // 确认不包含「流程设置」页签
    expect(screen.queryByRole('tab', { name: /流程设置/ })).toBeNull()
    expect(within(screen.getByRole('main')).getAllByRole('tab').map(t => t.textContent)).toEqual(['基础参数', '门户与品牌', '日程设置', '日志设置'])

    // 1. 基础参数（整合身份与组织层级参数）
    const sysNameInput = screen.getByLabelText('系统名称 *')
    await user.clear(sysNameInput)
    await user.type(sysNameInput, '华辰智能制造协同平台')
    await user.type(screen.getByLabelText('企业地址'), '苏州市工业园区星湖街')
    const orgLevelInput = screen.getByLabelText('组织默认最大层级')
    await user.clear(orgLevelInput)
    await user.type(orgLevelInput, '6')
    const posInput = screen.getByLabelText('系统默认岗位名称 *')
    await user.clear(posInput)
    await user.type(posInput, '工程师')
    await user.click(screen.getByRole('button', { name: '保存基础参数' }))

    expect(await screen.findByText('基础参数与企业信息已保存。')).toBeTruthy()
    expect(getStoredSys().basic).toMatchObject({
      systemName: '华辰智能制造协同平台',
      companyAddress: '苏州市工业园区星湖街',
      orgLevel: 6,
      defaultPositionName: '工程师',
    })

    // 2. 日程设置页签
    await user.click(screen.getByRole('tab', { name: '日程设置' }))
    expect(location.search).toBe('?section=system-params&tab=schedule')
    await user.click(screen.getByRole('radio', { name: /周视图/ }))
    await user.click(screen.getByRole('switch', { name: '显示农历' }))
    await user.click(screen.getByRole('radio', { name: '周日' }))
    await user.click(screen.getByRole('radio', { name: '1 小时 30 分钟' }))
    await user.click(screen.getByRole('button', { name: '保存日程设置' }))

    expect(await screen.findByText('日程设置已保存。')).toBeTruthy()
    expect(getStoredSys().schedule).toEqual({
      defaultView: 'timeGridWeek',
      showLunarCalendar: false,
      firstDay: 0,
      defaultDurationMinutes: 90,
    })

    // 3. 日志设置页签
    await user.click(screen.getByRole('tab', { name: '日志设置' }))
    expect(location.search).toBe('?section=system-params&tab=log')
    await user.click(screen.getByRole('switch', { name: '是否定期清理' }))
    await user.click(screen.getByRole('radio', { name: '15 天' }))
    await user.click(screen.getByRole('button', { name: '保存日志设置' }))

    expect(await screen.findByText('日志设置已保存。')).toBeTruthy()
    expect(getStoredSys().log).toMatchObject({
      autoCleanEnabled: true,
      cleanPeriodDays: 15,
    })
    host.dispose()
  })
})

describe('系统设置：系统策略（登录策略 / 密码策略 / 登录方式）', () => {
  it('登录策略支持单一登录/同时登录、错误锁定与延时、验证码、上次登录提示卡与 IP 白名单校验', async () => {
    const user = userEvent.setup()
    const { api, getStoredSys } = makeHarness()
    history.replaceState(null, '', '/admin/?section=system-strategy')
    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    await screen.findByRole('heading', { name: '系统策略', level: 1 })
    expect(within(screen.getByRole('main')).getAllByRole('tab').map(t => t.textContent)).toEqual(['登录策略', '密码策略', '登录方式'])

    await user.click(screen.getByRole('radio', { name: /单一登录/ }))
    const timeoutInput = screen.getByLabelText('超时登出')
    await user.clear(timeoutInput)
    await user.type(timeoutInput, '120')

    await user.click(screen.getByRole('radio', { name: /延时登录/ }))
    const delayInput = screen.getByLabelText('延迟时间')
    await user.clear(delayInput)
    await user.type(delayInput, '10')

    await user.click(screen.getByRole('switch', { name: '启用登录验证码' }))
    await user.click(screen.getByRole('radio', { name: '每次登录均要求' }))

    await user.click(screen.getByRole('switch', { name: '开启登录提示语' }))
    expect(screen.getByRole('region', { name: '上次登录信息提示预览' })).toBeTruthy()

    await user.click(screen.getByRole('switch', { name: '启用白名单验证' }))
    // 先不填 IP 直接保存应拦截报错
    await user.click(screen.getByRole('button', { name: '保存登录策略' }))
    expect(screen.getByText('开启白名单验证时，请至少填写一个允许访问的 IP 或网段。')).toBeTruthy()
    expect(api.saveSystemSettings).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/白名单设置/), '192.168.1.10, 10.0.0.0/8')
    await user.click(screen.getByRole('button', { name: '保存登录策略' }))

    expect(await screen.findByText('登录策略已保存并生效。')).toBeTruthy()
    expect(getStoredSys().loginPolicy).toEqual({
      singleLoginMode: 'single',
      maxConcurrentSessions: 5,
      sessionTimeoutMinutes: 120,
      maxFailedAttempts: 5,
      lockoutMode: 'delay',
      lockoutMinutes: 10,
      enableCaptcha: true,
      captchaTrigger: 'always',
      captchaLength: 4,
      lastLoginPromptEnabled: true,
      ipWhitelistEnabled: true,
      ipWhitelist: ['192.168.1.10', '10.0.0.0/8'],
    })
    host.dispose()
  })

  it('密码策略校验强度组合、定期更新周期与新用户默认密码合规性', async () => {
    const user = userEvent.setup()
    const { api, getStoredSys } = makeHarness()
    history.replaceState(null, '', '/admin/?section=system-strategy&tab=password')
    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    await screen.findByRole('heading', { name: '系统策略', level: 1 })

    // 勾选要求包含大写字母和特殊字符，并把最小长度调到 10 位
    const minLen = screen.getByLabelText('密码最小长度位数')
    await user.clear(minLen)
    await user.type(minLen, '10')
    await user.click(screen.getByLabelText('包含大写字母（A–Z）'))
    await user.click(screen.getByLabelText('包含特殊字符（如 !@#$%_-）'))

    // 开启密码定期更新：提前天数大于周期时报错
    await user.click(screen.getByRole('switch', { name: '启用密码定期更新' }))
    const cycleInput = screen.getByLabelText('更新周期')
    const remindInput = screen.getByLabelText('提前提醒')
    await user.clear(cycleInput)
    await user.type(cycleInput, '10')
    await user.clear(remindInput)
    await user.type(remindInput, '15')

    // 当前默认密码 Jx@123456 只有 9 位，不足 10 位，同时触发两条校验
    await user.click(screen.getByRole('button', { name: '保存密码策略' }))
    expect(screen.getByText('提前提醒天数不能大于密码更新周期。')).toBeTruthy()
    expect(screen.getByText('新用户默认密码长度不能少于 10 位。')).toBeTruthy()

    await user.clear(cycleInput)
    await user.type(cycleInput, '90')
    await user.clear(remindInput)
    await user.type(remindInput, '7')
    const defaultPwd = screen.getByLabelText('新用户默认密码 *')
    await user.clear(defaultPwd)
    await user.type(defaultPwd, 'Jx@2026Safe!')

    await user.click(screen.getByRole('button', { name: '保存密码策略' }))
    expect(await screen.findByText('密码策略已保存并生效。')).toBeTruthy()
    expect(getStoredSys().passwordPolicy).toMatchObject({
      periodicUpdateEnabled: true,
      updateCycleDays: 90,
      remindAdvanceDays: 7,
      minLength: 10,
      requireUppercase: true,
      requireSymbol: true,
      newUserDefaultPassword: 'Jx@2026Safe!',
    })
    host.dispose()
  })

  it('校验辅助函数、服务端未重启 404 本地兜底与旧书签兼容', async () => {
    expect(parseIpList(' 192.168.1.1, 10.0.0.0/8；192.168.1.1 ')).toEqual(['192.168.1.1', '10.0.0.0/8'])
    expect(isValidIpOrCidr('192.168.1.1')).toBe(true)
    expect(isValidIpOrCidr('10.0.0.0/24')).toBe(true)
    expect(isValidIpOrCidr('::1')).toBe(true)
    expect(isValidIpOrCidr('999.1.1.1')).toBe(false)
    expect(isValidIpOrCidr('not-an-ip')).toBe(false)
    expect(checkPasswordAgainstPolicy('short1!', defaultSystemSettings.passwordPolicy)).toContain('不能少于 8 位')
    expect(systemSettingsError(new RequestError(409, '#/revision'))).toContain('已被其他管理员修改')

    // createApi 对 404 的平滑回退（兼容旧运行进程）
    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/auth/csrf') {
        return new Response(JSON.stringify({ headerName: 'X-JX-CSRF', token: 't1' }), { status: 200 })
      }
      return new Response(JSON.stringify({ pointer: '' }), { status: 404 })
    }) as unknown as typeof fetch

    const fallbackApi = createApi(fakeFetch)
    const initial = await fallbackApi.systemSettings!()
    expect(initial.revision).toBe(0)
    await fallbackApi.saveSystemSettings!({
      revision: 0,
      basic: { ...initial.basic, systemName: '离线兜底保存' },
      schedule: initial.schedule,
      log: initial.log,
      loginPolicy: initial.loginPolicy,
      passwordPolicy: initial.passwordPolicy,
    })
    const reloaded = await fallbackApi.systemSettings!()
    expect(reloaded.revision).toBe(1)
    expect(reloaded.basic.systemName).toBe('离线兜底保存')

    // 旧书签 ?section=enterprise 自动落到系统参数的基础参数页签
    const { api } = makeHarness(defaultSystemSettings, emptyEnterpriseProfile)
    history.replaceState(null, '', '/admin/?section=enterprise')
    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)
    await screen.findByRole('heading', { name: '系统参数', level: 1 })
    expect(within(screen.getByRole('main')).getByRole('tab', { selected: true }).textContent).toBe('基础参数')
    host.dispose()
  })
})
