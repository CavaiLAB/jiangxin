// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  domainSuffixValid, httpsLink, loginMethodsError, LoginMethodsSettings, reasonText,
  type LoginMethodSettings, type LoginMethodState,
} from '@jx/integrations'
import { createApi, RequestError } from '../src/api'

const state = (id: LoginMethodState['id'], web: boolean, desktop: boolean, reason: LoginMethodState['reason'] = null): LoginMethodState =>
  ({ id, web, desktop, available: reason === null, reason })

// 和 Kun 从没配过时一样：网页上账号密码在前，客户端不显示账号密码；微信、短信、企业 SSO 没配好，邮箱能用。
function settings(overrides: Partial<LoginMethodSettings> = {}): LoginMethodSettings {
  return {
    revision: 2,
    methods: [
      state('password', true, false), state('wechat', true, true, 'wechat_not_configured'), state('sms', true, true, 'delivery_not_bound'),
      state('email', true, true), state('sso', true, true, 'no_connector'),
    ],
    sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' },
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

describe('登录方式页', () => {
  it('网页标出的首选与卡片一致：有微信时优先微信，关闭后回到排在前面的方式', async () => {
    const { user } = setup(settings({ methods: [state('password', true, true), state('wechat', true, true)] }))
    expect(preferredIn('微信扫码')).toBe(1)
    expect(preferredIn('账号密码')).toBe(1)
    await user.click(screen.getByRole('switch', { name: '在网页登录页显示微信扫码' }))
    expect(preferredIn('微信扫码')).toBe(0)
    expect(preferredIn('账号密码')).toBe(2)
  })

  it('每种方式一行：没配好的说清缺什么、去哪配；微信未就绪时按开放顺序选首选，排序和开关跟着变；保存带修订号整份写回', async () => {
    const data = settings()
    const { api, onChange, user } = setup(data)
    expect(screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['账号密码', '微信扫码', '手机号', '邮箱', '企业 SSO'])
    expect(within(row('手机号')).getByText('集成中心里还没给「手机号验证码登录」绑模板。')).toBeTruthy()
    expect(within(row('微信扫码')).getByText('部署配置里还没有配微信小程序的参数，要在部署时配。')).toBeTruthy()
    expect(within(row('企业 SSO')).getByText('还没有启用的企业 SSO 连接器。')).toBeTruthy()
    expect(within(row('邮箱')).getByText('可用')).toBeTruthy()
    // 网页：账号密码在前；客户端不显示账号密码，微信与短信没配好，首选是邮箱。
    expect([preferredIn('账号密码'), preferredIn('邮箱')]).toEqual([1, 1])
    expect((screen.getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: '上移 邮箱' }))
    await user.click(screen.getByRole('switch', { name: '在网页登录页显示账号密码' }))
    expect(screen.getByText('有未保存的修改')).toBeTruthy()
    expect([preferredIn('账号密码'), preferredIn('邮箱')]).toEqual([0, 2])
    expect((screen.getByRole('button', { name: '上移 账号密码' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: '下移 企业 SSO' }) as HTMLButtonElement).disabled).toBe(true)

    await user.type(screen.getByLabelText('默认企业域名'), ' Demo ')
    await user.type(screen.getByLabelText('域名后缀'), '.Example.COM')
    await user.click(screen.getByRole('switch', { name: '允许按企业名称搜索' }))
    await user.type(screen.getByLabelText('用户服务协议'), 'https://www.example.com/terms')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(api.saveLoginMethods).toHaveBeenCalledWith({
      revision: 2,
      methods: [
        { id: 'password', web: false, desktop: false }, { id: 'wechat', web: true, desktop: true }, { id: 'email', web: true, desktop: true },
        { id: 'sms', web: true, desktop: true }, { id: 'sso', web: true, desktop: true },
      ],
      sso: { defaultDomain: 'demo', domainSuffix: '.example.com', searchEnabled: true },
      terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: null },
    })
    expect(api.loginMethods).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ revision: 3 }))
    expect(await screen.findByText('设置已保存。')).toBeTruthy()
  })

  it('某个入口一个可用且打开的方式都没有时，页面上写明，保存前再提示会回退成账号密码', async () => {
    const data = settings({ methods: settings().methods.map((m) => m.id === 'email' ? { ...m, available: false, reason: 'delivery_not_bound' as const } : m) })
    const { api, user } = setup(data)
    expect(screen.getByText('客户端现在没有可用且打开的方式，登录页会回退成账号密码。')).toBeTruthy()
    expect(within(row('邮箱')).getByText('集成中心里还没给「邮箱验证码登录」绑模板。')).toBeTruthy()
    await user.click(screen.getByRole('switch', { name: '允许按企业名称搜索' }))
    await user.click(screen.getByRole('button', { name: '保存' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('客户端上没有可用且打开的登录方式，保存后登录页只显示账号密码。')).toBeTruthy()
    await user.click(dialog.getByRole('button', { name: '返回修改' }))
    expect(api.saveLoginMethods).not.toHaveBeenCalled()
    await user.click(screen.getByRole('switch', { name: '在网页登录页显示账号密码' }))
    expect(screen.getByText('网页登录页和客户端现在没有可用且打开的方式，登录页会回退成账号密码。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '保存' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '仍然保存' }))
    expect(api.saveLoginMethods).toHaveBeenCalledWith(expect.objectContaining({ revision: 2, sso: expect.objectContaining({ searchEnabled: true }) }))
  })

  it('协议链接只收 https、企业域名与后缀照规则检查，不合规不提交；别人先改了时提示刷新', async () => {
    const data = settings({
      sso: { defaultDomain: 'demo', domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'no_connector' },
      terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: null },
    })
    const { api, onChange, onAccessError, user } = setup(data)
    expect(screen.getByText('这个企业还没有启用的连接器；登录页不会预先填它。')).toBeTruthy()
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
    expect(api.saveLoginMethods).not.toHaveBeenCalled()
    // 改回去的那一格，提示随即消失。
    await user.clear(screen.getByLabelText('默认企业域名'))
    expect(screen.queryByText('只能用小写字母和数字，最多 64 个字。')).toBeNull()

    await user.click(screen.getByRole('button', { name: '放弃修改' }))
    expect((screen.getByLabelText('用户服务协议') as HTMLInputElement).value).toBe('https://www.example.com/terms')
    expect(screen.queryByText('要填以 https:// 开头的完整链接。')).toBeNull()

    api.saveLoginMethods.mockRejectedValueOnce(new RequestError(409, '#/revision'))
    await user.click(screen.getByRole('switch', { name: '在客户端显示邮箱' }))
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
  it('协议链接要以 https:// 开头，再按 URL 解析看协议和主机', () => {
    for (const ok of ['', '  ', 'https://www.example.com/terms', 'HTTPS://www.example.com/a?b=1#c']) expect(httpsLink(ok)).toBe(true)
    for (const bad of ['http://www.example.com', 'https://', 'https:www.example.com', 'https:/www.example.com', '//www.example.com', 'javascript:alert(1)', 'https://a b.example.com',
      'https://reader@www.example.com', 'www.example.com', 'https://www.example.com/' + 'a'.repeat(2048)]) expect(httpsLink(bad)).toBe(false)
  })
  it('域名后缀逐段检查', () => {
    for (const ok of ['', '.example.com', 'example.com', '.Example.COM', '.a-b.example']) expect(domainSuffixValid(ok)).toBe(true)
    for (const bad of ['.', '..example', 'bad..example', '.-a.example', '.a-.example', '.exa_mple.com', '.' + 'a'.repeat(64) + '.com', 'a.'.repeat(130)]) expect(domainSuffixValid(bad)).toBe(false)
  })
  it('原因与错误的文案', () => {
    expect(reasonText('wechat', 'cache_unavailable')).toBe('平台的共享缓存连不上，扫码暂时用不了。')
    expect(reasonText('sms', 'cache_unavailable')).toBe('平台的共享缓存连不上，验证码暂时用不了。')
    expect(reasonText('password', null)).toBe('暂时用不了。')
    expect(loginMethodsError(new Error('x'))).toBe('连接失败，请检查网络后重试。')
    expect(loginMethodsError(new RequestError(400, '#/terms/privacyUrl'))).toBe('隐私政策要填以 https:// 开头的完整链接。')
    expect(loginMethodsError(new RequestError(400, '#/sso/domainSuffix'))).toBe('域名后缀的格式不对，例如 .example.com。')
    expect(loginMethodsError(new RequestError(400))).toBe('请核对填写的设置。')
    expect(loginMethodsError(new RequestError(401))).toBe('会话已过期，请重新登录。')
    expect(loginMethodsError(new RequestError(403))).toBe('此账号没有平台管理权限。')
    expect(loginMethodsError(new RequestError(404))).toBe('当前平台尚未启用登录方式设置。')
    expect(loginMethodsError(new RequestError(503))).toBe('登录方式设置暂时不可用，请稍后重试。')
  })
})
