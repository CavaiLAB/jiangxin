// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Integrations, LoginMethodSettings } from '@jx/integrations'
import { App } from '../src/App'
import { createApi, RequestError, type Catalog } from '../src/api'
import { signInPath } from '../src/console-route'
import { createConsoleHost } from '../src/host'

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
  }
}
beforeEach(() => {
  history.replaceState(null, '', '/admin/')
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

it('模型服务和集成中心共用已认证外壳，页签支持前进、后退和重新打开', async () => {
  const user = userEvent.setup()
  const api = testApi()
  const host = await createConsoleHost(api)
  const mounted = render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '模型服务' })
  const nav = screen.getByRole('navigation', { name: '管理端导航' })
  await user.click(within(nav).getByRole('link', { name: '集成中心' }))
  await screen.findByRole('heading', { name: '集成中心' })
  expect(screen.getByRole('navigation', { name: '管理端导航' })).toBe(nav)
  await user.click(screen.getByRole('tab', { name: '短信服务' }))
  await user.click(screen.getByRole('tab', { name: '邮件服务' }))
  expect(location.search).toBe('?section=integrations&tab=email')
  expect(signInPath(true)).toBe('/auth/login?returnTo=%2Fadmin%2F%3Fsection%3Dintegrations%26tab%3Demail&prompt=select_account')
  act(() => history.back())
  await waitFor(() => expect(screen.getByRole('tab', { selected: true }).textContent).toBe('短信服务'))
  act(() => history.forward())
  await waitFor(() => expect(screen.getByRole('tab', { selected: true }).textContent).toBe('邮件服务'))
  expect(api.session).toHaveBeenCalledTimes(1)
  expect(api.integrations).toHaveBeenCalledTimes(1)
  mounted.unmount()
  render(<App host={host} api={api} />)
  expect((await screen.findByRole('tab', { selected: true })).textContent).toBe('邮件服务')
  expect(api.session).toHaveBeenCalledTimes(2)
  host.dispose()
})

it('旧模块的迟到响应不会改写当前模块，模块权限拒绝后侧栏仍可用', async () => {
  const user = userEvent.setup()
  const api = testApi()
  let finish!: (value: Catalog) => void
  api.catalog.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  api.integrations.mockRejectedValueOnce(new RequestError(403))
  const host = await createConsoleHost(api)
  render(<App host={host} api={api} />)
  const nav = await screen.findByRole('navigation', { name: '管理端导航' })
  await user.click(within(nav).getByRole('link', { name: '集成中心' }))
  await screen.findByRole('heading', { name: '需要平台管理权限' })
  await act(async () => finish(emptyCatalog))
  expect(within(nav).getByRole('link', { name: '集成中心' }).getAttribute('aria-current')).toBe('page')
  expect(screen.queryByRole('heading', { name: '模型服务' })).toBeNull()
  await user.click(within(nav).getByRole('link', { name: '模型服务' }))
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
  await screen.findByRole('heading', { name: '模型服务' })
  await user.click(screen.getAllByRole('button', { name: /^账号菜单/ })[0]!)
  await user.click(await screen.findByRole('menuitem', { name: '退出登录' }))
  expect((await screen.findByRole('alert')).textContent).toContain('退出未完成，请重试。')
  expect(screen.getByRole('navigation', { name: '管理端导航' })).toBeTruthy()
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
  expect((await screen.findByRole('tab', { selected: true })).textContent).toBe('供应商配置')
  center.unmount()
  history.replaceState(null, '', '/admin/?section=integrations&signed-out')
  render(<App host={host} api={api} />)
  expect((await screen.findByRole('link', { name: '登录管理端' })).getAttribute('href')).toBe('/auth/login?returnTo=%2Fadmin%2F%3Fsection%3Dintegrations')
  expect(screen.queryByRole('navigation', { name: '管理端导航' })).toBeNull()
  expect(api.session).toHaveBeenCalledTimes(2)
  host.dispose()
})

it('「登录方式」排在集成中心后面，地址可以直接打开；没有平台管理权限时与集成中心的提示一致', async () => {
  const user = userEvent.setup()
  const api = testApi()
  const host = await createConsoleHost(api)
  const first = render(<App host={host} api={api} />)
  const nav = await screen.findByRole('navigation', { name: '管理端导航' })
  const labels = within(nav).getAllByRole('link').map(link => link.getAttribute('aria-label'))
  expect(labels.indexOf('登录方式')).toBe(labels.indexOf('集成中心') + 1)
  await user.click(within(nav).getByRole('link', { name: '登录方式' }))
  await screen.findByRole('heading', { name: '登录方式', level: 1 })
  expect(location.search).toBe('?section=login-methods')
  expect(within(nav).getByRole('link', { name: '登录方式' }).getAttribute('href')).toBe('/admin/?section=login-methods')
  expect(document.title).toBe('登录方式 · 匠心管理端')
  first.unmount()
  api.loginMethods.mockRejectedValueOnce(new RequestError(403))
  render(<App host={host} api={api} />)
  await screen.findByRole('heading', { name: '需要平台管理权限' })
  expect(screen.getByRole('alert').textContent).toBe('此账号没有平台管理权限。')
  expect(api.loginMethods).toHaveBeenCalledTimes(2)
  host.dispose()
})
