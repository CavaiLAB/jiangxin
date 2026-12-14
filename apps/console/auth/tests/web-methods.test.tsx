import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { LoginDirectory } from '../src/lib/api.ts'
import { directory, fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

// 网页登录页（授权请求不带 display=popup）也照登录方式目录：后台配的方式、先后、首选和协议对它起作用。

const WEB_LOGIN = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`
const ALL_ON = { registration: true, email: true, sms: true, wechat: true }
const TERMS = { serviceUrl: 'https://legal.example.test/terms', privacyUrl: 'https://legal.example.test/privacy' }

beforeEach(() => {
  spyNavigation()
})

/** 按在卡片里显示的顺序读取插件提供的入口。 */
function others(): string[] {
  const list = screen.queryByRole('list', { name: '其他登录方式' })
  return list ? within(list).getAllByRole('button').map(button => button.textContent ?? '') : []
}

/** 打开网页登录页，等目录读到（「正在读取」没了）。 */
async function openWith(value: LoginDirectory) {
  const api = fakeApi({ loginDirectory: async () => value })
  const rendered = renderAt(WEB_LOGIN, api)
  await waitFor(() => expect(screen.queryByText('正在读取可用的登录方式…')).toBeNull())
  return { api, ...rendered }
}

describe('网页登录页照登录方式目录', () => {
  it('带 client_id 读；目录给了 methods 就只显示它列的，账号密码与企业 SSO 也看它', async () => {
    const { api } = await openWith(directory({ methods: ['sms', 'wechat'], flags: ALL_ON }))
    expect(api.loginDirectory).toHaveBeenCalledWith('jx-shell', expect.any(AbortSignal))
    expect(screen.getByRole('heading', { name: '微信扫码登录' })).toBeTruthy()
    await waitFor(() => expect(api.startWechat).toHaveBeenCalledTimes(1))
    expect(others()).toEqual(['手机号'])
    expect(screen.getByRole('button', { name: '注册账号' })).toBeTruthy()
  })

  it('网页始终优先已开放的扫码，其他入口按目录排，切换会取消扫码请求，返回重新取码', async () => {
    localStorage.setItem('jx.auth.method', 'email')
    const { api, user } = await openWith(directory({ methods: ['sms', 'password', 'email', 'wechat', 'sso'], flags: ALL_ON }))
    expect(others()).toEqual(['手机号', '账号密码', '邮箱', '企业 SSO'])
    await waitFor(() => expect(api.startWechat).toHaveBeenCalledTimes(1))
    const signal = api.startWechat.mock.calls[0]![1]!
    await user.click(screen.getByRole('button', { name: '手机号' }))
    expect(signal.aborted).toBe(true)
    expect(screen.getByRole('heading', { name: '手机号登录' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '返回微信扫码' }))
    expect(await screen.findByRole('heading', { name: '微信扫码登录' })).toBeTruthy()
    await waitFor(() => expect(api.startWechat).toHaveBeenCalledTimes(2))
    expect(localStorage.getItem('jx.auth.method')).toBe('email')
  })

  it('未开放扫码时首屏使用目录中的第一个可用渠道，切换后可返回', async () => {
    const { user, api } = await openWith(directory({ methods: ['email', 'password'], flags: ALL_ON }))
    expect(screen.getByRole('heading', { name: '邮箱登录' })).toBeTruthy()
    expect(others()).toEqual(['账号密码'])
    await user.click(screen.getByRole('button', { name: '账号密码' }))
    expect(await screen.findByTestId('identity-login-form')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '返回邮箱' }))
    expect(screen.getByRole('heading', { name: '邮箱登录' })).toBeTruthy()
    expect(api.startWechat).not.toHaveBeenCalled()
  })

  it('旧目录按能力开关显示扫码及其他已安装的渠道', async () => {
    await openWith(directory({ flags: ALL_ON, sso: { searchEnabled: true } }))
    expect(screen.getByRole('heading', { name: '微信扫码登录' })).toBeTruthy()
    expect(others()).toEqual(['手机号', '邮箱', '企业 SSO', '账号密码'])
  })

  it('空目录回退账号密码，只有一个入口时省略其他登录方式', async () => {
    await openWith(directory({ methods: [], flags: ALL_ON }))
    expect(screen.getByTestId('identity-login-form')).toBeTruthy()
    expect(screen.queryByText('其他登录方式')).toBeNull()
    expect(others()).toEqual([])
  })

  it('读到目录以前只显示「正在读取」，不先露出可能被关掉的方式', async () => {
    let release: (value: LoginDirectory) => void = () => {}
    const api = fakeApi({ loginDirectory: () => new Promise<LoginDirectory>(resolve => { release = resolve }) })
    renderAt(WEB_LOGIN, api)
    expect(screen.getByText('正在读取可用的登录方式…')).toBeTruthy()
    expect(screen.queryByTestId('identity-login-form')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByTestId('identity-sso')).toBeNull()
    release(directory({ methods: ['sms'], flags: ALL_ON }))
    expect(await screen.findByLabelText('手机号')).toBeTruthy()
    expect(screen.queryByTestId('identity-login-form')).toBeNull()
  })

  it('配了协议：卡片底部一行说明，链接在新窗口打开；「其他登录方式」的页里也有，注册页没有', async () => {
    const { user } = await openWith(directory({ methods: ['wechat', 'password', 'email'], flags: ALL_ON, terms: TERMS }))
    expect(screen.getByText(/登录即表示已阅读并同意/)).toBeTruthy()
    const service = screen.getByRole('link', { name: '服务条款' })
    expect(service.getAttribute('href')).toBe(TERMS.serviceUrl)
    expect(service.getAttribute('target')).toBe('_blank')
    expect(service.getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.getByRole('link', { name: '隐私政策' }).getAttribute('href')).toBe(TERMS.privacyUrl)
    await user.click(screen.getByRole('button', { name: '邮箱' }))
    expect(await screen.findByRole('heading', { name: '邮箱登录' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '服务条款' })).toBeTruthy()
    expect(screen.getByRole('checkbox')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '返回微信扫码' }))
    await user.click(await screen.findByRole('button', { name: '注册账号' }))
    expect(screen.queryByText(/登录即表示已阅读并同意/)).toBeNull()
  })

  it('没配协议时回落默认服务条款与隐私政策；只配了一个时只显示那一个', async () => {
    const first = await openWith(directory({ methods: ['password'] }))
    expect(screen.getByRole('link', { name: '服务条款' }).getAttribute('href')).toBe('https://legal.deepsingularity.cn/legal/user-privacy-policy.html')
    expect(screen.getByRole('link', { name: '隐私政策' }).getAttribute('href')).toBe('https://legal.deepsingularity.cn/legal/privacy-policy.html')
    first.unmount()
    await openWith(directory({ methods: ['password'], terms: { privacyUrl: TERMS.privacyUrl } }))
    expect(screen.getByRole('link', { name: '隐私政策' }).getAttribute('href')).toBe(TERMS.privacyUrl)
    expect(screen.queryByRole('link', { name: '服务条款' })).toBeNull()
  })

  it('接入应用在卡片头部自然展示登录到该应用的副标题，保留纯粹卡片与底部其他登录方式圆图标布局', async () => {
    const { user } = await openWith(directory({
      methods: ['password', 'sms', 'email'],
      flags: ALL_ON,
      application: { clientId: 'app_order', name: '订单协同系统', appKind: 'web', audienceMode: 'b2b' },
      enterprise: { name: '奥特曼大本营', shortName: '奥特曼', code: 'atm', logoDataUrl: null, portalTitle: '奥特曼工作台', welcomeMessage: null },
    }))
    expect(screen.getByText('登录到 订单协同系统')).toBeTruthy()
    expect(others()).toEqual(['手机号', '邮箱'])
    await user.click(screen.getByRole('button', { name: '手机号' }))
    expect(await screen.findByRole('heading', { name: '手机号登录' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '注册账号' })).toBeTruthy()
  })

  it('后台保存新配置后切回已打开的登录页标签时，自动静默刷新登录方式目录', async () => {
    let current = directory({ methods: ['password', 'email'], flags: { email: true, sms: false, wechat: false, registration: false } })
    const api = fakeApi({ loginDirectory: async () => current })
    renderAt(WEB_LOGIN, api)
    expect(await screen.findByRole('heading', { name: '账号密码登录' })).toBeTruthy()
    expect(others()).toEqual(['邮箱'])

    current = directory({ methods: ['email'], flags: { email: true, sms: false, wechat: false, registration: false } })
    window.dispatchEvent(new Event('focus'))
    expect(await screen.findByRole('heading', { name: '邮箱登录' })).toBeTruthy()
    expect(others()).toEqual([])
  })
})
