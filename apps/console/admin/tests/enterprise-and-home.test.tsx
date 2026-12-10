// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  defaultSystemSettings, emptyEnterpriseProfile, enterpriseError, EnterpriseInfoSettings,
  type EnterpriseProfile, type Integrations, type LoginMethodSettings, type SystemSettings,
} from '@jx/integrations'
import { App } from '../src/App'
import { createApi, RequestError, type Catalog } from '../src/api'
import { createConsoleHost } from '../src/host'

const integrations: Integrations = {
  revision: 1, connections: [], templates: [], routes: { 'email-login': null, 'email-register': null, 'sms-login': null },
}
const sampleCatalog: Catalog = { upstreams: [], models: [] }
const sampleLoginMethods: LoginMethodSettings = {
  revision: 1,
  methods: (['password', 'wechat', 'sms', 'email', 'sso'] as const).map(id => ({
    id, web: true, desktop: id !== 'password', available: id === 'password' || id === 'email' || id === 'wechat', reason: null,
  })),
  sso: { defaultDomain: 'huachen', domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'ready', emailDomains: ['huachen.com'] },
  email: { enterpriseOnly: true, allowedDomains: ['huachen.com'] },
  wechat: { enabled: true, appId: 'wx123', hasAppSecret: true, environmentVersion: 'release', quickLoginEnabled: true, fromDeployment: false },
  terms: { serviceUrl: null, privacyUrl: null },
}

function makeTestApi(initialEnterprise: EnterpriseProfile = emptyEnterpriseProfile) {
  let stored = initialEnterprise
  let storedSys: SystemSettings = defaultSystemSettings
  return {
    ...createApi(),
    session: vi.fn(async () => ({ subject: 'operator', displayName: '张工' })),
    catalog: vi.fn(async () => sampleCatalog),
    integrations: vi.fn(async () => integrations),
    loginMethods: vi.fn(async () => sampleLoginMethods),
    enterprise: vi.fn(async () => stored),
    saveEnterprise: vi.fn(async (input) => {
      stored = {
        ...input,
        revision: input.revision + 1,
        configured: true,
        updatedAt: '2026-12-08T06:00:00Z',
      }
    }),
    systemSettings: vi.fn(async () => storedSys),
    saveSystemSettings: vi.fn(async (input) => {
      storedSys = {
        ...input,
        revision: input.revision + 1,
        updatedAt: '2026-12-09T06:00:00Z',
      }
    }),
  }
}

beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

describe('管理端概览首页、企业信息与独立门户与品牌页', () => {
  it('所属行业支持预置下拉选择与手动自定义输入，门户与品牌作为独立功能提供左侧设置与右侧三端真实页面效果图', async () => {
    const user = userEvent.setup()
    const api = makeTestApi()
    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    await screen.findByRole('heading', { name: '你好，张工' })
    expect(await screen.findByText(/邮箱登录：仅限企业邮箱/)).toBeTruthy()
    expect(screen.getByText('待设置企业信息')).toBeTruthy()
    expect(screen.getByText('微信：支持已绑定一键快登')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '去设置基础参数' }))
    await screen.findByRole('heading', { name: '系统参数', level: 1 })
    expect(location.search).toBe('?section=system-params')

    await user.type(screen.getByLabelText('企业全称 *'), ' 华辰精密制造股份有限公司 ')
    await user.type(screen.getByLabelText('企业简称 *'), '华辰智造')
    await user.type(screen.getByLabelText('组织代码 / 企业标识'), 'HuaChen-01')

    // 1. 所属行业下拉列表：先从下拉预设中选择，再改为手动输入自定义细分行业
    const industryInput = screen.getByRole('combobox', { name: '所属行业' })
    await user.click(industryInput)
    const listbox = await screen.findByRole('listbox', { name: '预设行业列表' })
    await user.click(within(listbox).getByRole('option', { name: '高端装备制造' }))
    expect((industryInput as HTMLInputElement).value).toBe('高端装备制造')

    await user.clear(industryInput)
    await user.type(industryInput, '精密工业母机与数控系统')
    expect(within(await screen.findByRole('listbox', { name: '预设行业列表' })).getByText(/使用自定义行业：「精密工业母机与数控系统」/)).toBeTruthy()

    await user.type(screen.getByLabelText('企业管理员联系人 *'), '张工')
    await user.type(screen.getByLabelText('联系电话 *'), '+86 13800138000')
    await user.type(screen.getByLabelText('企业通知邮箱 *'), 'Admin@HuaChen.com')

    await user.click(screen.getByRole('button', { name: '保存基础参数' }))
    expect(api.saveEnterprise).toHaveBeenCalledWith({
      revision: 0,
      name: '华辰精密制造股份有限公司',
      shortName: '华辰智造',
      code: 'huachen-01',
      industry: '精密工业母机与数控系统',
      logoDataUrl: null,
      contactName: '张工',
      contactPhone: '+86 13800138000',
      contactEmail: 'admin@huachen.com',
      portalTitle: '华辰智造 · 匠心工作区',
      welcomeMessage: null,
    })
    expect(await screen.findByText('基础参数与企业信息已保存。')).toBeTruthy()

    // 混合垂直布局的顶栏品牌同步为企业简称
    const toolbar = screen.getByRole('banner', { name: '管理端顶栏' })
    await waitFor(() => expect(within(toolbar).getByText('华辰智造')).toBeTruthy())

    // 2. 在「系统参数」内切换到「门户与品牌」页签：左侧修改门户标题与欢迎语，右侧切换查看三张真实页面效果图
    await user.click(screen.getByRole('tab', { name: '门户与品牌' }))
    expect(location.search).toBe('?section=system-params&tab=branding')

    const stage = screen.getByRole('complementary', { name: '客户端与管理端页面效果图' })
    expect(within(stage).getByTestId('mockup-desktop-login')).toBeTruthy()
    expect(within(stage).getByText('华辰智造 · 匠心工作区')).toBeTruthy()

    const titleInput = screen.getByLabelText(/客户端与登录页展示名称/)
    await user.clear(titleInput)
    await user.type(titleInput, '华辰智造 · 智能协同门户')
    await user.type(screen.getByLabelText(/登录与工作区欢迎语/), '请使用华辰统一账号或微信一键登录工作区。')

    // 右侧客户端登录窗口效果图实时响应修改
    expect(within(stage).getByText('华辰智造 · 智能协同门户')).toBeTruthy()
    expect(within(stage).getByText('请使用华辰统一账号或微信一键登录工作区。')).toBeTruthy()

    // 切换到「管理端登录页」双栏效果图与「管理端控制台侧栏」效果图核验真实页面位置
    await user.click(within(stage).getByRole('tab', { name: /管理端登录页/ }))
    expect(within(stage).getByTestId('mockup-admin-login')).toBeTruthy()
    expect(within(stage).getByText('欢迎登录匠心')).toBeTruthy()
    expect(within(stage).getByText('华辰智造 · 智能协同门户')).toBeTruthy()

    await user.click(within(stage).getByRole('tab', { name: /管理端控制台侧栏/ }))
    expect(within(stage).getByTestId('mockup-admin-shell')).toBeTruthy()
    expect(within(stage).getByText('华辰智造')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '保存品牌展示' }))
    expect(api.saveEnterprise).toHaveBeenLastCalledWith(expect.objectContaining({
      revision: 1,
      portalTitle: '华辰智造 · 智能协同门户',
      welcomeMessage: '请使用华辰统一账号或微信一键登录工作区。',
    }))
    expect(await screen.findByText(/门户与品牌展示已保存/)).toBeTruthy()

    // 回到概览不再显示首次引导卡片，改为已配置状态
    await user.click(screen.getByRole('tab', { name: '概览' }))
    await screen.findByRole('heading', { name: '你好，张工' })
    expect(await screen.findByText('华辰精密制造股份有限公司')).toBeTruthy()
    expect(screen.queryByLabelText('企业初始化引导')).toBeNull()
    host.dispose()
  })

  it('校验企业信息表单与 Logo 文件限制，并处理并发保存冲突', async () => {
    const user = userEvent.setup()
    const api = makeTestApi()
    const onChange = vi.fn()
    const onAccessError = vi.fn()
    render(<EnterpriseInfoSettings api={api} data={emptyEnterpriseProfile} onChange={onChange} onAccessError={onAccessError} />)

    await user.type(screen.getByLabelText('企业全称 *'), 'A')
    await user.type(screen.getByLabelText('组织代码 / 企业标识'), '-bad-')
    await user.type(screen.getByLabelText('联系电话 *'), '12')
    await user.type(screen.getByLabelText('企业通知邮箱 *'), 'invalid-email')
    await user.click(screen.getByRole('button', { name: '保存企业信息' }))
    expect(screen.getByText('请填写 2–120 个字符的企业全称。')).toBeTruthy()
    expect(screen.getByText('请填写 1–40 个字符的企业简称。')).toBeTruthy()
    expect(screen.getByText('请使用 2–64 个小写字母、数字或短横线，首尾不能为短横线。')).toBeTruthy()
    expect(screen.getByText('请填写企业管理员联系人。')).toBeTruthy()
    expect(screen.getByText('请填写有效的联系电话（4–20 位数字）。')).toBeTruthy()
    expect(screen.getByText('请填写有效的企业通知邮箱。')).toBeTruthy()
    expect(api.saveEnterprise).not.toHaveBeenCalled()

    const fileInput = screen.getByLabelText('上传企业标志图片')
    const largeFile = new File([new Uint8Array(300 * 1024)], 'big.png', { type: 'image/png' })
    await user.upload(fileInput, largeFile)
    expect(screen.getByText('图片大小不能超过 256 KB。')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '放弃修改' }))
    api.saveEnterprise.mockRejectedValueOnce(new RequestError(409, '#/revision'))
    await user.type(screen.getByLabelText('企业全称 *'), '示例制造有限公司')
    await user.type(screen.getByLabelText('企业简称 *'), '示例制造')
    await user.type(screen.getByLabelText('企业管理员联系人 *'), '王工')
    await user.type(screen.getByLabelText('联系电话 *'), '13900139000')
    await user.type(screen.getByLabelText('企业通知邮箱 *'), 'ops@example.com')
    await user.click(screen.getByRole('button', { name: '保存企业信息' }))
    expect((await screen.findByRole('alert')).textContent).toContain('企业信息已被其他管理员修改')
    expect(enterpriseError(new RequestError(400, '#/logoDataUrl'))).toContain('256 KB')
  })
})
