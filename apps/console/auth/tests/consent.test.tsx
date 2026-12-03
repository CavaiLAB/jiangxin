import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { apiError, consent, fakeApi } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const FLOW = 'q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk'
const CONSENT_URL = `/login/consent?flow=${FLOW}&return_url=${encodeURIComponent(AUTHORIZE)}`

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})

describe('确认登录', () => {
  it('显示身份服务给的应用名、账号、工作空间与登录结果的去向；标题层级与按钮的名字', async () => {
    const api = fakeApi()
    renderAt(CONSENT_URL, api)
    const view = await screen.findByTestId('identity-consent')
    expect(document.title).toBe('确认登录 · 匠心工业智能体平台')
    expect(api.readConsent).toHaveBeenCalledWith(FLOW, expect.anything())
    expect(within(view).getByRole('heading', { level: 1, name: '确认登录' })).toBeTruthy()
    expect(within(view).getByText('匠心桌面端 请求用你的账号登录。')).toBeTruthy()
    const facts = [...view.querySelectorAll('dl > dt')].map(term => [term.textContent, term.nextElementSibling?.textContent])
    expect(facts).toEqual([
      ['应用', '匠心桌面端'],
      ['账号', '演示用户'],
      ['工作空间', '甲方科技'],
      ['登录结果交给', '这台电脑上的本机程序（127.0.0.1:53124）'],
    ])
    expect(within(view).getByRole('note').textContent).toBe('只有你自己刚刚在这个应用里点了登录，才点「允许」。不是你发起的，请点「拒绝」。')
    // 只有「拒绝」「允许」两个决定，拒绝在前；没有勾选框，也没有「以后不再问」。
    expect(within(view).getAllByRole('button').map(button => button.textContent)).toEqual(['拒绝', '允许'])
    expect(within(view).queryByRole('checkbox')).toBeNull()
    expect(view.querySelector('form')).toBeNull()
    expect(within(view).getByText('每次从这个应用登录，都要在这里确认一次。')).toBeTruthy()
  })

  it('打开时焦点在标题上，不在任何一个按钮上；不点就不提交决定，也不离开页面', async () => {
    const api = fakeApi()
    const { user } = renderAt(CONSENT_URL, api)
    const view = await screen.findByTestId('identity-consent')
    const heading = within(view).getByRole('heading', { level: 1, name: '确认登录' })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    // 直接按回车、空格：什么都不提交。
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(api.decideConsent).not.toHaveBeenCalled()
    expect(nav.assign).not.toHaveBeenCalled()
    expect(nav.replace).not.toHaveBeenCalled()
    // 键盘可达：从标题往后 Tab，先到「拒绝」再到「允许」。
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '拒绝' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '允许' }))
  })

  it('点「允许」：提交 allow，回到授权请求；决定不写进地址', async () => {
    const api = fakeApi()
    const { user } = renderAt(CONSENT_URL, api)
    await user.click(await screen.findByRole('button', { name: '允许' }))
    expect(api.decideConsent).toHaveBeenCalledTimes(1)
    expect(api.decideConsent).toHaveBeenCalledWith({ flow: FLOW, decision: 'allow' }, expect.anything())
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(screen.getByText('已允许，正在回到应用…')).toBeTruthy()
    expect(window.location.href).not.toMatch(/allow|deny|decision/)
  })

  it('点「拒绝」：提交 deny，同样回到授权请求，由身份服务把拒绝带回应用', async () => {
    const api = fakeApi()
    const { user } = renderAt(CONSENT_URL, api)
    await user.click(await screen.findByRole('button', { name: '拒绝' }))
    expect(api.decideConsent).toHaveBeenCalledWith({ flow: FLOW, decision: 'deny' }, expect.anything())
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(screen.getByText('已拒绝，正在回到应用…')).toBeTruthy()
  })

  it('提交中两个按钮都不能再点，只提交一次', async () => {
    let release: () => void = () => {}
    const api = fakeApi({ decideConsent: () => new Promise<void>(resolve => { release = resolve }) })
    const { user } = renderAt(CONSENT_URL, api)
    await user.click(await screen.findByRole('button', { name: '允许' }))
    expect((screen.getByRole('button', { name: '允许' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: '拒绝' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: '拒绝' }))
    expect(api.decideConsent).toHaveBeenCalledTimes(1)
    release()
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('应用的名字只取身份服务给的：地址里自报的名字不显示', async () => {
    const api = fakeApi()
    renderAt(`${CONSENT_URL}&client_name=${encodeURIComponent('冒名的应用')}&name=${encodeURIComponent('冒名的应用')}`, api)
    const view = await screen.findByTestId('identity-consent')
    expect(view.textContent).toContain('匠心桌面端')
    expect(document.body.textContent).not.toContain('冒名')
  })

  it('平台身份、没给显示名、回调不是本机地址：照实显示', async () => {
    const api = fakeApi({ readConsent: async () => consent({ accountName: null, platform: true, workspaceName: null, redirect: { host: 'app.example.test', loopback: false } }) })
    renderAt(CONSENT_URL, api)
    const view = await screen.findByTestId('identity-consent')
    const facts = [...view.querySelectorAll('dl > dt')].map(term => [term.textContent, term.nextElementSibling?.textContent])
    expect(facts).toEqual([
      ['应用', '匠心桌面端'],
      ['工作空间', '平台身份'],
      ['登录结果交给', 'app.example.test'],
    ])
  })

  it('读不到这一次请求（过期、已经处理过）：说明已失效，请回到应用重新发起；没有按钮，也不跳转', async () => {
    const api = fakeApi({ readConsent: async () => null })
    renderAt(CONSENT_URL, api)
    const gone = await screen.findByTestId('identity-consent-gone')
    expect(within(gone).getByRole('heading', { level: 1, name: '这次登录请求已失效' })).toBeTruthy()
    expect(within(gone).getByText('请求已经过期，或者已经处理过。请回到应用，重新发起登录。')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '允许' })).toBeNull()
    expect(screen.queryByRole('button', { name: '拒绝' })).toBeNull()
    expect(nav.assign).not.toHaveBeenCalled()
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it('停留太久再点：身份服务回 404，换成已失效的说明，不回到授权请求', async () => {
    const api = fakeApi({ decideConsent: async () => { throw apiError(404, 'NOT_FOUND') } })
    const { user } = renderAt(CONSENT_URL, api)
    await user.click(await screen.findByRole('button', { name: '允许' }))
    expect(await screen.findByTestId('identity-consent-gone')).toBeTruthy()
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('请求里的应用和回去的授权请求不是同一个：当作读不到', async () => {
    const api = fakeApi({ readConsent: async () => consent({ client: { id: 'another-client', name: '别的应用' } }) })
    renderAt(CONSENT_URL, api)
    expect(await screen.findByTestId('identity-consent-gone')).toBeTruthy()
    expect(document.body.textContent).not.toContain('别的应用')
  })

  it('账号 Cookie 失效（401）：换到登录页，登录完仍回到同一个授权请求', async () => {
    const api = fakeApi({ readConsent: async () => { throw apiError(401, 'UNAUTHENTICATED') } })
    renderAt(CONSENT_URL, api)
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`))
    expect(screen.getByText('登录已失效，正在回到登录页…')).toBeTruthy()
  })

  it('提交时账号 Cookie 失效（401）：同样换到登录页', async () => {
    const api = fakeApi({ decideConsent: async () => { throw apiError(401, 'UNAUTHENTICATED') } })
    const { user } = renderAt(CONSENT_URL, api)
    await user.click(await screen.findByRole('button', { name: '允许' }))
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`))
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('读取失败：可以重试', async () => {
    let calls = 0
    const api = fakeApi({ readConsent: async () => { calls += 1; if (calls === 1) throw apiError(503, 'UNAVAILABLE'); return consent() } })
    const { user } = renderAt(CONSENT_URL, api)
    expect(await screen.findByText('没能读取这次登录请求。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('button', { name: '允许' })).toBeTruthy()
  })

  it('提交失败（不是失效）：照错误码说明，按钮恢复，可以再点；换语言提示跟着换', async () => {
    const api = fakeApi()
    api.decideConsent.mockRejectedValueOnce(apiError(503, 'UNAVAILABLE'))
    const { user } = renderAt(CONSENT_URL, api)
    await user.click(await screen.findByRole('button', { name: '允许' }))
    expect((await screen.findByRole('alert')).textContent).toBe('身份服务暂时不可用，请稍后再试。')
    expect(nav.assign).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('alert').textContent).toBe('The identity service is temporarily unavailable. Try again later.')
    await user.click(screen.getByRole('button', { name: 'Allow' }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('英文界面', async () => {
    renderAt(CONSENT_URL, fakeApi(), { locale: 'en-US' })
    const view = await screen.findByTestId('identity-consent')
    expect(document.title).toBe('Confirm sign-in · Jiangxin')
    expect(within(view).getByRole('heading', { level: 1, name: 'Confirm sign-in' })).toBeTruthy()
    expect(within(view).getByText('匠心桌面端 is asking to sign in with your account.')).toBeTruthy()
    expect(within(view).getAllByRole('button').map(button => button.textContent)).toEqual(['Deny', 'Allow'])
    expect(within(view).getByText('A program on this computer (127.0.0.1:53124)')).toBeTruthy()
  })

  it.each([
    ['没有 flow', `/login/consent?return_url=${encodeURIComponent(AUTHORIZE)}`],
    ['两个 flow', `/login/consent?flow=a&flow=b&return_url=${encodeURIComponent(AUTHORIZE)}`],
    ['flow 有非法字符', `/login/consent?flow=${encodeURIComponent('<script>')}&return_url=${encodeURIComponent(AUTHORIZE)}`],
    ['没有 return_url', `/login/consent?flow=${FLOW}`],
    ['return_url 跨源', `/login/consent?flow=${FLOW}&return_url=${encodeURIComponent('https://evil.example/connect/authorize?client_id=x')}`],
    ['return_url 不是授权端点', `/login/consent?flow=${FLOW}&return_url=${encodeURIComponent('/somewhere?client_id=jx-shell')}`],
  ])('入口无效：%s，不调接口', (_name, url) => {
    const api = fakeApi()
    renderAt(url, api)
    expect(screen.getByTestId('identity-invalid-entry')).toBeTruthy()
    expect(api.readConsent).not.toHaveBeenCalled()
    expect(api.decideConsent).not.toHaveBeenCalled()
  })
})
