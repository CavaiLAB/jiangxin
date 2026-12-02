import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UpstreamUrl } from '../src/lib/entry.ts'
import { fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const LOGIN_URL = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})

describe('落点与入口', () => {
  it.each([
    ['登录页没有 ReturnUrl', '/login'],
    ['登录页的 ReturnUrl 跨源', `/login?ReturnUrl=${encodeURIComponent('https://evil.example/connect/authorize?client_id=x')}`],
    ['选择页没有 return_url', '/login/select-tenant'],
    ['不认识的路径', '/login/somewhere'],
  ])('入口无效：%s', (_name, url) => {
    const api = fakeApi()
    renderAt(url, api)
    const invalid = screen.getByTestId('identity-invalid-entry')
    expect(invalid.textContent).toContain('登录入口无效')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(api.beginSwitch).not.toHaveBeenCalled()
  })

  it('品牌栏：产品名、定位句、Logo；换语言的按钮标着要换到的语言', () => {
    renderAt(LOGIN_URL, fakeApi())
    expect(screen.getByText('匠心工业智能体平台')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '企业级的 AI 原生平台。' })).toBeTruthy()
    const toggle = screen.getByRole('button', { name: 'English' })
    expect(toggle.getAttribute('lang')).toBe('en')
  })

  it('英文界面', async () => {
    renderAt(LOGIN_URL, fakeApi(), { locale: 'en-US' })
    expect(screen.getByRole('heading', { name: 'Welcome to Jiangxin' })).toBeTruthy()
    expect(await screen.findByLabelText('Username, phone or email')).toBeTruthy()
    expect(screen.getByRole('button', { name: '中文' })).toBeTruthy()
  })
})

describe('单点登录面板', () => {
  it('先填租户代码再选方式；发起后跳到校验过的上游地址', async () => {
    const api = fakeApi({
      listConnectors: async tenant => (tenant === 'acme' ? [{ id: 'dex', displayName: 'Dex 本机身份源' }, { id: 'corp', displayName: '甲方统一认证' }] : [{ id: 'dex', displayName: 'Dex 本机身份源' }]),
    })
    const { user } = renderAt(LOGIN_URL, api)
    const toggle = await screen.findByTestId('identity-sso')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(api.listConnectors).not.toHaveBeenCalled()
    await user.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(toggle.getAttribute('aria-controls')).toBe(screen.getByTestId('identity-connectors').id)
    // 没填租户代码就点连接器：只提示，焦点移到租户代码。
    await user.click(await screen.findByRole('button', { name: 'Dex 本机身份源' }))
    expect(screen.getByText('请先填写租户代码。')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('租户代码'))
    expect(api.beginConnector).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('租户代码'), 'acme')
    await waitFor(() => expect(api.listConnectors).toHaveBeenCalledWith('acme', expect.anything()))
    await user.click(await screen.findByRole('button', { name: '甲方统一认证' }))
    expect(api.beginConnector).toHaveBeenCalledWith({ connectorId: 'corp', clientId: 'jx-shell', tenant: 'acme', returnUrl: AUTHORIZE }, expect.any(AbortSignal))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith('https://sso.example.test/auth'))
  })

  /** 发起单点登录，让上游地址迟一点回来：返回放行函数和发起时带的取消信号。 */
  async function beginDex(api: ReturnType<typeof fakeApi>, user: ReturnType<typeof renderAt>['user']) {
    let release: (url: UpstreamUrl) => void = () => {}
    api.beginConnector.mockImplementation(() => new Promise<UpstreamUrl>(resolve => { release = resolve }))
    await user.click(await screen.findByTestId('identity-sso'))
    await user.type(screen.getByLabelText('租户代码'), 'acme')
    await user.click(await screen.findByRole('button', { name: 'Dex 本机身份源' }))
    await waitFor(() => expect(api.beginConnector).toHaveBeenCalledTimes(1))
    const signal = api.beginConnector.mock.calls[0]![1]!
    return { release: (url: string) => release(url as UpstreamUrl), signal }
  }

  it('发起以后组件卸载：取消发起，上游地址回来了也不跳', async () => {
    const api = fakeApi({ listConnectors: async () => [{ id: 'dex', displayName: 'Dex 本机身份源' }] })
    const { user, unmount } = renderAt(LOGIN_URL, api)
    const { release, signal } = await beginDex(api, user)
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
    release('https://sso.example.test/auth')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('发起单点登录时账号密码先登录成功：页面换了视图，只回到授权请求，不再跳到上游', async () => {
    const api = fakeApi({ listConnectors: async () => [{ id: 'dex', displayName: 'Dex 本机身份源' }] })
    const { user } = renderAt(LOGIN_URL, api)
    const { release, signal } = await beginDex(api, user)
    await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'demo')
    await user.type(screen.getByLabelText('密码'), 'pw-1')
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(signal.aborted).toBe(true)
    release('https://sso.example.test/auth')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(nav.assign).toHaveBeenCalledTimes(1)
    expect(nav.assign).not.toHaveBeenCalledWith('https://sso.example.test/auth')
  })

  it('这个租户没有可用方式：照实说', async () => {
    const api = fakeApi({ listConnectors: async () => [] })
    const { user } = renderAt(LOGIN_URL, api)
    await user.click(await screen.findByTestId('identity-sso'))
    await user.type(screen.getByLabelText('租户代码'), 'beta')
    expect(await screen.findByText('这个租户没有可用的单点登录方式，请改用账号密码登录。')).toBeTruthy()
  })
})

describe('开通申请的入口', () => {
  it('装了开通申请才显示，带着回来的地址', async () => {
    renderAt(LOGIN_URL, fakeApi({ signupAvailable: async () => true }))
    const apply = await screen.findByRole('link', { name: '申请开通' })
    expect(apply.getAttribute('href')).toBe(`/signup?next=${encodeURIComponent(LOGIN_URL)}`)
    expect(screen.getByRole('link', { name: '查看申请进度' }).getAttribute('href')).toBe(`/signup/status?next=${encodeURIComponent(LOGIN_URL)}`)
  })

  it('没装就不显示', async () => {
    const api = fakeApi({ signupAvailable: async () => false })
    renderAt(LOGIN_URL, api)
    await waitFor(() => expect(api.signupAvailable).toHaveBeenCalled())
    expect(screen.queryByTestId('identity-signup-links')).toBeNull()
  })
})
