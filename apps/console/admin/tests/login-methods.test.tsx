// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PRIVACY_URL, DEFAULT_SERVICE_URL, domainSuffixValid, emailDomainValid, httpsLink,
  loginMethodsError, LoginMethodsSettings, parseDomainList, reasonText,
  type LoginMethodSettings, type LoginMethodState,
} from '@jx/integrations'
import { createApi, RequestError } from '../src/api'

const state = (id: LoginMethodState['id'], web: boolean, desktop: boolean, reason: LoginMethodState['reason'] = null): LoginMethodState =>
  ({ id, web, desktop, available: reason === null, reason })

function settings(overrides: Partial<LoginMethodSettings> = {}): LoginMethodSettings {
  return {
    revision: 2,
    methods: [
      state('password', true, false), state('wechat', true, true, 'wechat_not_configured'), state('sms', true, true, 'delivery_not_bound'),
      state('email', true, true), state('sso', true, true, 'no_connector'),
    ],
    sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none', emailDomains: [] },
    email: { enterpriseOnly: false, allowedDomains: [] },
    wechat: { enabled: false, appId: null, hasAppSecret: false, environmentVersion: 'release', quickLoginEnabled: true, fromDeployment: false },
    terms: { serviceUrl: null, privacyUrl: null },
    ...overrides,
  }
}

function setup(data: LoginMethodSettings) {
  const api = { ...createApi(), loginMethods: vi.fn(async () => ({ ...data, revision: data.revision + 1 })), saveLoginMethods: vi.fn(async () => {}) }
  const onChange = vi.fn()
  const onAccessError = vi.fn()
  render(<LoginMethodsSettings api={api} data={data} onChange={onChange} onAccessError={onAccessError} />)
  return { api, onChange, onAccessError, user: userEvent.setup() }
}

const row = (name: string) => screen.getByRole('row', { name: new RegExp('^' + name) })
const preferredIn = (name: string) => within(row(name)).queryAllByText('首选').length

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('登录方式页（区分管理端与客户端）', () => {
  it('显式区分管理端（控制台）与客户端（工作区），管理端有微信时优先微信，关闭后回到排在前面的方式', async () => {
    const { user } = setup(settings({ methods: [state('password', true, true), state('wechat', true, true)] }))
    expect(screen.getAllByText('管理端（控制台）').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('客户端（工作区）').length).toBeGreaterThanOrEqual(2)
    expect(preferredIn('微信扫码')).toBe(1)
    expect(preferredIn('账号密码')).toBe(1)
    await user.click(screen.getByRole('switch', { name: '在管理端（控制台）显示微信扫码' }))
    expect(preferredIn('微信扫码')).toBe(0)
    expect(preferredIn('账号密码')).toBe(2)
  })

  it('支持排序、双入口开关、企业邮箱后缀白名单、微信小程序凭据与快速登录、SSO 关联邮箱分流保存', async () => {
    const data = settings()
    const { api, onChange, user } = setup(data)
    expect(screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['账号密码', '微信扫码', '手机号', '邮箱', '企业 SSO'])
    expect(within(row('手机号')).getByText('「消息与验证码」里还没给「手机号验证码登录」绑模板。')).toBeTruthy()
    expect(within(row('微信扫码')).getByText('尚未配置微信小程序参数，可在下方「微信登录设置」中开启并填写，或由部署配置提供。')).toBeTruthy()
    expect(within(row('企业 SSO')).getByText('还没有启用的企业 SSO 连接器。')).toBeTruthy()
    expect(within(row('邮箱')).getByText('可用')).toBeTruthy()
    expect([preferredIn('账号密码'), preferredIn('邮箱')]).toEqual([1, 1])
    // 后台未配置协议时，默认展示产品现有的用户服务协议与隐私政策地址
    expect((screen.getByLabelText('用户服务协议') as HTMLInputElement).value).toBe(DEFAULT_SERVICE_URL)
    expect((screen.getByLabelText('隐私政策') as HTMLInputElement).value).toBe(DEFAULT_PRIVACY_URL)
    expect((screen.getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: '上移 邮箱' }))
    await user.click(screen.getByRole('switch', { name: '在管理端（控制台）显示账号密码' }))

    // 开启仅允许企业邮箱后缀
    await user.click(screen.getByRole('tab', { name: '仅允许本企业邮箱后缀' }))
    await user.type(screen.getByLabelText('允许的企业邮箱后缀'), '@HuaChen.com, huachen.cn')

    // 后台开启微信小程序与一键快登
    await user.click(screen.getByRole('switch', { name: '在后台启用微信小程序扫码登录' }))
    await user.type(screen.getByLabelText('小程序 AppID'), 'wx1234567890abcdef')
    await user.type(screen.getByLabelText('小程序 AppSecret'), 'wx-secret-value')

    // 配置 SSO 关联企业邮箱后缀、默认企业域名与自定义协议（同时验证一键恢复默认协议地址）
    await user.type(screen.getByLabelText('SSO 关联企业邮箱后缀（智能分流引导）'), 'huachen.com')
    await user.type(screen.getByLabelText('默认企业域名'), ' Demo ')
    await user.type(screen.getByLabelText('域名后缀'), '.Example.COM')
    await user.click(screen.getByRole('switch', { name: '允许按企业名称搜索' }))
    await user.clear(screen.getByLabelText('用户服务协议'))
    await user.clear(screen.getByLabelText('隐私政策'))
    await user.click(screen.getByRole('button', { name: '恢复默认协议地址' }))
    expect((screen.getByLabelText('用户服务协议') as HTMLInputElement).value).toBe(DEFAULT_SERVICE_URL)
    expect((screen.getByLabelText('隐私政策') as HTMLInputElement).value).toBe(DEFAULT_PRIVACY_URL)
    await user.clear(screen.getByLabelText('用户服务协议'))
    await user.clear(screen.getByLabelText('隐私政策'))
    await user.type(screen.getByLabelText('用户服务协议'), 'https://www.example.com/terms')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(api.saveLoginMethods).toHaveBeenCalledWith({
      revision: 2,
      methods: [
        { id: 'password', web: false, desktop: false }, { id: 'wechat', web: true, desktop: true }, { id: 'email', web: true, desktop: true },
        { id: 'sms', web: true, desktop: true }, { id: 'sso', web: true, desktop: true },
      ],
      sso: { defaultDomain: 'demo', domainSuffix: '.example.com', searchEnabled: true, emailDomains: ['huachen.com'] },
      email: { enterpriseOnly: true, allowedDomains: ['huachen.com', 'huachen.cn'] },
      wechat: {
        enabled: true,
        appId: 'wx1234567890abcdef',
        appSecret: 'wx-secret-value',
        clearAppSecret: false,
        environmentVersion: 'release',
        quickLoginEnabled: true,
      },
      terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: null },
    })
    expect(api.loginMethods).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ revision: 3 }))
    expect(await screen.findByText('设置已保存。')).toBeTruthy()
  })

  it('某个入口一个可用且打开的方式都没有时，页面上写明，保存前再提示会回退成账号密码', async () => {
    const data = settings({ methods: settings().methods.map((m) => m.id === 'email' ? { ...m, available: false, reason: 'delivery_not_bound' as const } : m) })
    const { api, user } = setup(data)
    expect(screen.getByText('客户端（工作区）现在没有可用且打开的方式，登录页会回退成账号密码。')).toBeTruthy()
    await user.click(screen.getByRole('switch', { name: '允许按企业名称搜索' }))
    await user.click(screen.getByRole('button', { name: '保存' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('客户端（工作区）上没有可用且打开的登录方式，保存后登录页只显示账号密码。')).toBeTruthy()
    await user.click(dialog.getByRole('button', { name: '返回修改' }))
    expect(api.saveLoginMethods).not.toHaveBeenCalled()
    await user.click(screen.getByRole('switch', { name: '在管理端（控制台）显示账号密码' }))
    expect(screen.getByText('管理端（控制台）和客户端（工作区）现在没有可用且打开的方式，登录页会回退成账号密码。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '保存' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '仍然保存' }))
    expect(api.saveLoginMethods).toHaveBeenCalledWith(expect.objectContaining({ revision: 2, sso: expect.objectContaining({ searchEnabled: true }) }))
  })

  it('校验协议链接、邮箱后缀白名单、微信小程序首次密钥与并发冲突', async () => {
    const data = settings({
      sso: { defaultDomain: 'demo', domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'no_connector', emailDomains: [] },
      terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: null },
    })
    const { api, onChange, onAccessError, user } = setup(data)
    expect(screen.getByText('这个企业还没有启用的连接器；登录页不会预先填它。')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: '仅允许本企业邮箱后缀' }))
    await user.click(screen.getByRole('switch', { name: '在后台启用微信小程序扫码登录' }))
    const service = screen.getByLabelText('用户服务协议')
    await user.clear(service)
    await user.type(service, 'http://www.example.com/terms')
    await user.type(screen.getByLabelText('隐私政策'), 'https://reader:secret@www.example.com/privacy')
    await user.type(screen.getByLabelText('默认企业域名'), '-x')
    await user.type(screen.getByLabelText('域名后缀'), 'bad..example')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(screen.getAllByText('要填以 https:// 开头的完整链接。')).toHaveLength(2)
    expect(screen.getByText('只能用小写字母和数字，最多 64 个字。')).toBeTruthy()
    expect(screen.getByText('格式不对，例如 .example.com。')).toBeTruthy()
    expect(screen.getByText('开启「仅允许本企业邮箱后缀」时，请至少填写一个企业邮箱域名。')).toBeTruthy()
    expect(screen.getByText('启用微信小程序登录时，请填写小程序 AppID。')).toBeTruthy()
    expect(screen.getByText('首次启用微信小程序登录时，请填写小程序 AppSecret。')).toBeTruthy()
    expect(api.saveLoginMethods).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '放弃修改' }))
    expect((screen.getByLabelText('用户服务协议') as HTMLInputElement).value).toBe('https://www.example.com/terms')

    api.saveLoginMethods.mockRejectedValueOnce(new RequestError(409, '#/revision'))
    await user.click(screen.getByRole('switch', { name: '在客户端（工作区）显示邮箱' }))
    await user.click(screen.getByRole('button', { name: '保存' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '仍然保存' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('设置已被其他管理员修改，请刷新后再改。')
    expect(onAccessError).toHaveBeenCalledWith(expect.any(RequestError))
    await user.click(within(alert).getByRole('button', { name: '刷新设置' }))
    expect(api.loginMethods).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ revision: 3 }))
  })

  it('读到新的修订就换成服务端的那一份；同一修订再读只更新状态，不丢正在改的', async () => {
    const data = settings()
    const api = { ...createApi(), loginMethods: vi.fn(async () => data), saveLoginMethods: vi.fn(async () => {}) }
    const view = render(<LoginMethodsSettings api={api} data={data} onChange={vi.fn()} onAccessError={vi.fn()} />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('默认企业域名'), 'demo')
    const ready = settings({ methods: data.methods.map((m) => m.id === 'sso' ? { ...m, available: true, reason: null } : m) })
    view.rerender(<LoginMethodsSettings api={api} data={ready} onChange={vi.fn()} onAccessError={vi.fn()} />)
    expect((screen.getByLabelText('默认企业域名') as HTMLInputElement).value).toBe('demo')
    expect(within(row('企业 SSO')).getByText('可用')).toBeTruthy()
    view.rerender(<LoginMethodsSettings api={api} data={{ ...ready, revision: 5, sso: { ...ready.sso, defaultDomain: 'other' } }} onChange={vi.fn()} onAccessError={vi.fn()} />)
    expect((screen.getByLabelText('默认企业域名') as HTMLInputElement).value).toBe('other')
    expect(screen.queryByText('有未保存的修改')).toBeNull()
  })
})

describe('登录方式的检查与文案', () => {
  it('协议链接与邮箱域名列表解析', () => {
    for (const ok of ['', '  ', 'https://www.example.com/terms', 'HTTPS://www.example.com/a?b=1#c']) expect(httpsLink(ok)).toBe(true)
    for (const bad of ['http://www.example.com', 'https://', 'https:www.example.com', 'https:/www.example.com', '//www.example.com', 'javascript:alert(1)']) expect(httpsLink(bad)).toBe(false)
    expect(parseDomainList(' @HuaChen.com, huachen.cn；huachen.com ')).toEqual(['huachen.com', 'huachen.cn'])
    expect(emailDomainValid('huachen.com')).toBe(true)
    expect(emailDomainValid('sub.huachen.com')).toBe(true)
    expect(emailDomainValid('localhost')).toBe(false)
    expect(emailDomainValid('-bad.com')).toBe(false)
  })
  it('域名后缀逐段检查与错误文案', () => {
    for (const ok of ['', '.example.com', 'example.com', '.Example.COM', '.a-b.example']) expect(domainSuffixValid(ok)).toBe(true)
    for (const bad of ['.', '..example', 'bad..example', '.-a.example', '.a-.example']) expect(domainSuffixValid(bad)).toBe(false)
    expect(reasonText('wechat', 'cache_unavailable')).toBe('平台的共享缓存连不上，扫码暂时用不了。')
    expect(reasonText('sms', 'cache_unavailable')).toBe('平台的共享缓存连不上，验证码暂时用不了。')
    expect(loginMethodsError(new RequestError(400, '#/email/allowedDomains'))).toBe('企业邮箱后缀白名单不能为空且格式需如 company.com。')
    expect(loginMethodsError(new RequestError(400, '#/wechat/appSecret'))).toBe('启用微信小程序登录时请填写有效的小程序 AppSecret。')
  })
})
