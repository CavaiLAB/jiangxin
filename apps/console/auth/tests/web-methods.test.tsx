import { screen, waitFor } from '@testing-library/react'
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

/** 页签的名字，按顺序。 */
function tabs(): string[] {
  return screen.queryAllByRole('tab').map(tab => tab.textContent ?? '')
}

/** 「其他登录方式」下面的按钮，按顺序。 */
function others(): string[] {
  return Array.from(document.querySelectorAll('.jx-social-btn')).map(button => button.textContent ?? '')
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
    // 只剩一个页签：不画页签条，直接是手机号的表单。
    expect(tabs()).toEqual([])
    expect(screen.getByLabelText('手机号')).toBeTruthy()
    expect(screen.queryByTestId('identity-login-form')).toBeNull()
    expect(screen.queryByTestId('identity-sso')).toBeNull()
    expect(others()).toEqual(['微信'])
    // 注册不是登录方式，照开关显示。
    expect(screen.getByRole('button', { name: '注册账号' })).toBeTruthy()
  })

  it('页签之间、「其他登录方式」之间按 methods 排；排在第一的页签是缺省页签', async () => {
    await openWith(directory({ methods: ['sms', 'password', 'email', 'wechat', 'sso'], flags: ALL_ON }))
    expect(tabs()).toEqual(['手机号登录', '账号登录'])
    expect(screen.getByRole('tab', { name: '手机号登录' }).getAttribute('aria-selected')).toBe('true')
    expect(others()).toEqual(['邮箱', '微信'])
    expect(screen.getByTestId('identity-sso')).toBeTruthy()
  })

  it('排在第一的是「其他登录方式」里的一种：打开就显示它，返回到页签', async () => {
    const { user } = await openWith(directory({ methods: ['email', 'password'], flags: ALL_ON }))
    expect(screen.getByRole('heading', { name: '邮箱验证码登录' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '返回登录' }))
    expect(await screen.findByTestId('identity-login-form')).toBeTruthy()
    expect(tabs()).toEqual([])
    expect(others()).toEqual(['邮箱'])
  })

  it('没给 methods（身份服务还没有这个字段）：照原来的推法，账号密码与企业 SSO 总在', async () => {
    await openWith(directory({ flags: ALL_ON }))
    expect(tabs()).toEqual(['账号登录', '手机号登录'])
    expect(screen.getByRole('tab', { name: '账号登录' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('identity-sso')).toBeTruthy()
    expect(others()).toEqual(['微信', '邮箱'])
  })

  it('methods 是空的：照身份服务的规则回落成账号密码', async () => {
    await openWith(directory({ methods: [], flags: ALL_ON }))
    expect(tabs()).toEqual([])
    expect(screen.getByTestId('identity-login-form')).toBeTruthy()
    expect(screen.queryByTestId('identity-sso')).toBeNull()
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
    const { user } = await openWith(directory({ methods: ['password', 'email'], flags: ALL_ON, terms: TERMS }))
    expect(screen.getByText(/登录即表示已阅读并同意/)).toBeTruthy()
    const service = screen.getByRole('link', { name: '服务条款' })
    expect(service.getAttribute('href')).toBe(TERMS.serviceUrl)
    expect(service.getAttribute('target')).toBe('_blank')
    expect(service.getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.getByRole('link', { name: '隐私政策' }).getAttribute('href')).toBe(TERMS.privacyUrl)
    await user.click(screen.getByRole('button', { name: '邮箱' }))
    expect(await screen.findByRole('heading', { name: '邮箱验证码登录' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '服务条款' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '返回登录' }))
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
})
