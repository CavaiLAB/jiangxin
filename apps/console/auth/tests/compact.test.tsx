import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthWechatChallenge } from '@jx/platform/contracts'
import { COMPACT_SSO_SESSION_KEY, LAST_METHOD_STORAGE_KEY } from '../src/lib/compact.ts'
import type { UpstreamUrl } from '../src/lib/entry.ts'
import { apiError, consent, directory, fakeApi, flow, selection } from './fake-identity.ts'
import { AUTHORIZE, DESKTOP_AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

// 紧凑排版：授权请求带 display=popup 时，客户端登录窗口里的一张卡片。

const POPUP = AUTHORIZE + '&display=popup'
const COMPACT_LOGIN = `/login?ReturnUrl=${encodeURIComponent(POPUP)}`
const WEB_LOGIN = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`
const FLOW = 'q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk'
const TERMS = { serviceUrl: 'https://legal.example.test/terms', privacyUrl: 'https://legal.example.test/privacy' }

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})
afterEach(() => {
  window.sessionStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 「其他登录方式」一排里各个按钮的名字，按顺序。 */
function otherMethods(): string[] {
  const list = screen.queryByRole('list', { name: '其他登录方式' })
  return list ? within(list).getAllByRole('button').map(button => button.textContent ?? '') : []
}

/** 小程序码的解码与绘制换成替身：jsdom 没有 createImageBitmap，画布也画不了。 */
function stubQrDrawing() {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 8, height: 8, close: vi.fn() })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
}

const QR: AuthWechatChallenge = { id: 'qr-1', image: new Blob([new Uint8Array([1])], { type: 'image/png' }), expiresIn: 120 }

describe('触发：授权请求带 display=popup', () => {
  it('紧凑卡片：没有页头、品牌栏、语言切换和关闭按钮，整页透明；目录带 client_id 读', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sso', 'password'] }) })
    renderAt(COMPACT_LOGIN, api)
    expect(await screen.findByRole('heading', { name: 'SSO 登录' })).toBeTruthy()
    expect(document.documentElement.classList.contains('jx-compact')).toBe(true)
    expect(document.querySelector('.jx-compact-card')).toBeTruthy()
    expect(document.querySelector('.jx-auth-header, .jx-brand-panel')).toBeNull()
    expect(screen.queryByRole('button', { name: 'English' })).toBeNull()
    expect(screen.queryByRole('button', { name: /关闭/ })).toBeNull()
    expect(api.loginDirectory).toHaveBeenCalledWith('jx-shell', expect.any(AbortSignal))
  })

  it('桌面浏览器以扫码为主界面，目录未就绪的方式仍保留入口', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sso', 'password'] }) })
    renderAt(`/login?ReturnUrl=${encodeURIComponent(DESKTOP_AUTHORIZE)}`, api)
    await screen.findByRole('heading', { name: '微信扫码登录' })
    expect(document.querySelector('[data-layout="desktop"] .jx-compact-card')).toBeTruthy()
    expect(document.querySelector('.jx-brand-panel')).toBeNull()
    expect(otherMethods()).toEqual(['手机号', '邮箱', '企业 SSO', '账号密码'])
    expect(screen.getByText('微信扫码尚未配置或未就绪，请联系企业管理员。')).toBeTruthy()
    expect(api.startWechat).not.toHaveBeenCalled()
    expect(document.querySelector('.jx-cc-brand')?.textContent).toBe('匠心工业智能体平台')
    expect(api.loginDirectory).toHaveBeenCalledWith('plant-client', expect.any(AbortSignal))
    expect(screen.queryByRole('link', { name: '在浏览器中登录' })).toBeNull()
    expect(screen.getByText('登录匠心客户端')).toBeTruthy()
    expect(screen.getByText('在浏览器完成登录后，请返回匠心继续使用。')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'English' })).toBeTruthy()
  })

  it('只有密码可用时，邮箱、SSO 与手机号可查看未配置提示，密码仍可正常登录', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['password'] }) })
    const { user } = renderAt(`/login?ReturnUrl=${encodeURIComponent(DESKTOP_AUTHORIZE)}`, api)
    await screen.findByText('微信扫码暂不可用')
    for (const [button, heading, message] of [
      ['邮箱', '邮箱登录', '邮箱尚未配置或未就绪，请联系企业管理员。'],
      ['企业 SSO', 'SSO 登录', '企业 SSO尚未配置或未就绪，请联系企业管理员。'],
      ['手机号', '手机号登录', '手机号尚未配置或未就绪，请联系企业管理员。'],
    ] as const) {
      await user.click(screen.getByRole('button', { name: button }))
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy()
      expect(screen.getByText(message)).toBeTruthy()
    }
    expect(api.startWechat).not.toHaveBeenCalled()
    expect(api.requestCode).not.toHaveBeenCalled()
    expect(api.listConnectors).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '账号密码' }))
    await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'demo')
    await user.type(screen.getByLabelText('密码'), 'pw-1')
    await user.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(api.login).toHaveBeenCalledTimes(1))
    expect(nav.assign).toHaveBeenCalledWith(DESKTOP_AUTHORIZE)
  })

  it('渠道配置就绪后重新检查可显示真实小程序码', async () => {
    stubQrDrawing()
    const api = fakeApi({ startWechat: async () => QR })
    api.loginDirectory.mockResolvedValueOnce(directory({ methods: ['password'] }))
      .mockResolvedValue(directory({ methods: ['wechat', 'password'], flags: { wechat: true } }))
    const { user } = renderAt(`/login?ReturnUrl=${encodeURIComponent(DESKTOP_AUTHORIZE)}`, api)
    await screen.findByText('微信扫码暂不可用')
    expect(api.startWechat).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '重新检查' }))
    await screen.findByRole('img', { name: '使用微信扫描此小程序码' })
    expect(api.startWechat).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('微信扫码暂不可用')).toBeNull()
  })

  it('旧客户端省略 display 时仍显示桌面浏览器引导，并可直接切换语言', async () => {
    const request = new URL(DESKTOP_AUTHORIZE, window.location.origin)
    request.searchParams.delete('display')
    const { user } = renderAt(`/login?ReturnUrl=${encodeURIComponent(request.pathname + request.search)}`, fakeApi())
    await screen.findByText('登录匠心客户端')
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByText('Sign in to the Jiangxin desktop app')).toBeTruthy()
    expect(screen.getByText('After signing in in your browser, return to Jiangxin to continue.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /关闭/ })).toBeNull()
  })

  it('浏览器已有会话直接进入桌面授权确认时，显示产品品牌和桌面卡片', async () => {
    renderAt(`/login/consent?flow=${FLOW}&return_url=${encodeURIComponent(DESKTOP_AUTHORIZE)}`, fakeApi({
      readConsent: async () => consent({ client: { id: 'plant-client', name: '匠心桌面端' } }),
    }))
    await screen.findByTestId('identity-consent')
    expect(document.querySelector('[data-layout="desktop"] .jx-cc-brand')?.textContent).toBe('匠心工业智能体平台')
    expect(screen.getByRole('button', { name: '允许' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '拒绝' })).toBeTruthy()
    expect(screen.getByText('登录匠心客户端')).toBeTruthy()
    expect(screen.getByText('在浏览器完成登录后，请返回匠心继续使用。')).toBeTruthy()
  })

  it('从桌面卡片发起的单点登录返回时仍在品牌背景里，出错后清理会话内的布局选择', async () => {
    window.sessionStorage.setItem(COMPACT_SSO_SESSION_KEY, 'desktop')
    renderAt('/login/connector/dex?flow=f-1', fakeApi({ readFlow: async () => flow({ next: 'error', binding: null }) }))
    await screen.findByTestId('identity-connector-error')
    expect(document.querySelector('[data-layout="desktop"] .jx-compact-card')).toBeTruthy()
    expect(window.sessionStorage.getItem(COMPACT_SSO_SESSION_KEY)).toBeNull()
  })

  it.each([
    ['不带 display', WEB_LOGIN],
    ['display 是别的值', `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE + '&display=page')}`],
    ['display 给了两次', `/login?ReturnUrl=${encodeURIComponent(POPUP + '&display=popup')}`],
  ])('%s：使用 Web 品牌卡片', async (_name, url) => {
    const api = fakeApi()
    renderAt(url, api)
    expect(screen.getByRole('heading', { name: '欢迎登录匠心' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'English' })).toBeTruthy()
    expect(await screen.findByTestId('identity-login-form')).toBeTruthy()
    // 网页登录页也带 client_id 读同一个目录。
    expect(api.loginDirectory).toHaveBeenCalledTimes(1)
    expect(api.loginDirectory).toHaveBeenCalledWith('jx-shell', expect.any(AbortSignal))
    expect(screen.getByRole('main').parentElement?.dataset.layout).toBe('web')
  })

  it('切换工作空间：return_url 里带 display=popup 时用同样的卡片外壳，内容照旧', async () => {
    renderAt(`/login/select-tenant?return_url=${encodeURIComponent(POPUP)}`, fakeApi())
    await screen.findByRole('button', { name: '乙方贸易' })
    expect(document.querySelector('.jx-compact-card')).toBeTruthy()
    expect(document.querySelector('.jx-auth-header')).toBeNull()
    expect(screen.getByRole('heading', { name: '选择要进入的工作空间' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '取消，回到应用' })).toBeTruthy()
  })

  it('确认登录：卡片外壳，仍然每次都问，两个按钮都在', async () => {
    renderAt(`/login/consent?flow=${FLOW}&return_url=${encodeURIComponent(POPUP)}`, fakeApi())
    await screen.findByTestId('identity-consent')
    expect(document.querySelector('.jx-compact-card')).toBeTruthy()
    expect(document.querySelector('.jx-auth-header')).toBeNull()
    expect(screen.getByRole('button', { name: '拒绝' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '允许' })).toBeTruthy()
    expect(screen.getByText('每次从这个应用登录，都要在这里确认一次。')).toBeTruthy()
  })

  it('登录以后要选工作空间：同一张卡片里换成选择，选了回到授权请求', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['password'] }), login: async () => selection() })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.type(await screen.findByLabelText('用户名、手机号或邮箱'), 'demo')
    await user.type(screen.getByLabelText('密码'), 'pw-1')
    await user.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))
    await user.click(screen.getByRole('button', { name: '登录' }))
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    expect(document.querySelector('.jx-compact-card')).toBeTruthy()
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(POPUP))
  })

  it('单点登录的落点：从紧凑排版发起过就接着用卡片，完成时记下企业 SSO、清掉那一笔', async () => {
    window.sessionStorage.setItem(COMPACT_SSO_SESSION_KEY, 'popup')
    renderAt(`/login/connector/dex?flow=f-1`, fakeApi({ readFlow: async () => flow({ next: 'done', binding: null, returnUrl: POPUP }) }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(POPUP))
    expect(document.querySelector('.jx-compact-card')).toBeTruthy()
    expect(window.localStorage.getItem(LAST_METHOD_STORAGE_KEY)).toBe('sso')
    expect(window.sessionStorage.getItem(COMPACT_SSO_SESSION_KEY)).toBeNull()
  })

  it('单点登录的落点失败：照样用卡片说明，清掉那一笔，以后同一个标签页里的落点是网页的排版', async () => {
    window.sessionStorage.setItem(COMPACT_SSO_SESSION_KEY, 'popup')
    const failed = renderAt(`/login/connector/dex?flow=f-1`, fakeApi({ readFlow: async () => flow({ next: 'error', binding: null }) }))
    expect(await screen.findByText(/身份源的登录失败或已经失效/)).toBeTruthy()
    expect(document.querySelector('.jx-compact-card')).toBeTruthy()
    expect(window.sessionStorage.getItem(COMPACT_SSO_SESSION_KEY)).toBeNull()
    failed.unmount()
    renderAt(`/login/connector/dex?flow=f-1`, fakeApi({ readFlow: async () => flow({ next: 'error', binding: null }) }))
    expect(await screen.findByText(/身份源的登录失败或已经失效/)).toBeTruthy()
    expect(document.querySelector('.jx-compact-card')).toBeNull()
  })

  it('单点登录的落点：没从紧凑排版发起过就是网页的排版，不记方式', async () => {
    renderAt(`/login/connector/dex?flow=f-1`, fakeApi({ readFlow: async () => flow({ next: 'done', binding: null, returnUrl: AUTHORIZE }) }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(document.querySelector('.jx-compact-card')).toBeNull()
    expect(window.localStorage.getItem(LAST_METHOD_STORAGE_KEY)).toBeNull()
  })
})

describe('方式与顺序', () => {
  it('目录没有 methods：按四个开关推，企业 SSO 与账号密码总是在', async () => {
    stubQrDrawing()
    const api = fakeApi({ loginDirectory: async () => directory({ flags: { wechat: true, sms: true, email: true } }), startWechat: async () => QR })
    renderAt(COMPACT_LOGIN, api)
    expect(await screen.findByRole('heading', { name: '微信扫码登录' })).toBeTruthy()
    expect(otherMethods()).toEqual(['手机号', '邮箱', '企业 SSO', '账号密码'])
  })

  it('目录没有 methods、四个开关都关：企业 SSO 在前，账号密码在「其他登录方式」里', async () => {
    renderAt(COMPACT_LOGIN, fakeApi())
    expect(await screen.findByRole('heading', { name: 'SSO 登录' })).toBeTruthy()
    expect(otherMethods()).toEqual(['账号密码'])
  })

  it('目录给了 methods：照它的顺序，只显示它列的；账号密码出现不出现全看它', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sso', 'sms'], flags: { sms: true, wechat: true } }) })
    renderAt(COMPACT_LOGIN, api)
    expect(await screen.findByRole('heading', { name: 'SSO 登录' })).toBeTruthy()
    expect(otherMethods()).toEqual(['手机号'])
  })

  it('methods 里列了、开关却关着的方式不显示；methods 是空的回落成账号密码', async () => {
    const first = renderAt(COMPACT_LOGIN, fakeApi({ loginDirectory: async () => directory({ methods: ['wechat', 'email'], flags: { email: true } }) }))
    expect(await screen.findByRole('heading', { name: '邮箱登录' })).toBeTruthy()
    expect(otherMethods()).toEqual([])
    first.unmount()
    renderAt(COMPACT_LOGIN, fakeApi({ loginDirectory: async () => directory({ methods: [] }) }))
    expect(await screen.findByRole('heading', { name: '账号密码登录' })).toBeTruthy()
  })

  it('缺省显示上次登录的那一种并标「上次登录」，没有返回键；换到别的方式可以返回', async () => {
    window.localStorage.setItem(LAST_METHOD_STORAGE_KEY, 'sms')
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['wechat', 'sms', 'sso'], flags: { wechat: true, sms: true } }) })
    const { user } = renderAt(COMPACT_LOGIN, api)
    const heading = await screen.findByRole('heading', { name: '手机号登录' })
    expect(document.activeElement).toBe(heading)
    expect(screen.getByText('上次登录')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^返回/ })).toBeNull()
    expect(otherMethods()).toEqual(['微信扫码', '企业 SSO'])
    expect(api.startWechat).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '企业 SSO' }))
    expect(await screen.findByRole('heading', { name: 'SSO 登录' })).toBeTruthy()
    expect(screen.queryByText('上次登录')).toBeNull()
    await user.click(screen.getByRole('button', { name: '返回手机号' }))
    expect(await screen.findByRole('heading', { name: '手机号登录' })).toBeTruthy()
    // 只是换方式，记住的那一种不变。
    expect(window.localStorage.getItem(LAST_METHOD_STORAGE_KEY)).toBe('sms')
  })

  it('记住的那一种不可用时显示排在第一的', async () => {
    window.localStorage.setItem(LAST_METHOD_STORAGE_KEY, 'email')
    renderAt(COMPACT_LOGIN, fakeApi({ loginDirectory: async () => directory({ methods: ['sso', 'sms'], flags: { sms: true } }) }))
    expect(await screen.findByRole('heading', { name: 'SSO 登录' })).toBeTruthy()
    expect(screen.queryByText('上次登录')).toBeNull()
  })

  it('登录成功以后记下这一次用的方式；记的只是方式的编号', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sms', 'sso'], flags: { sms: true } }) })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.type(await screen.findByLabelText('手机号'), '13800138000')
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    await user.type(screen.getByLabelText('六位验证码'), '１２３４５６')
    await user.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(POPUP))
    expect(api.requestCode).toHaveBeenCalledWith({ clientId: 'jx-shell', identifier: '13800138000', channel: 'sms', purpose: 'login' }, expect.any(AbortSignal))
    expect(api.loginWithCode).toHaveBeenCalledWith({ clientId: 'jx-shell', identifier: '13800138000', channel: 'sms', challengeId: 'challenge', code: '123456' }, expect.any(AbortSignal))
    expect({ ...window.localStorage }).toEqual({ [LAST_METHOD_STORAGE_KEY]: 'sms' })
  })

  it('目录读不到：说明并可以重试', async () => {
    const api = fakeApi({ loginDirectory: async () => { throw apiError(503, 'UNAVAILABLE') } })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.click(await screen.findByRole('button', { name: '重新获取登录方式' }))
    expect(api.loginDirectory).toHaveBeenCalledTimes(2)
  })
})

describe('协议勾选', () => {
  it('配了协议：勾上协议、码也填齐才能点登录；勾选框的名字带着两个协议，链接在新窗口打开', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['email'], flags: { email: true }, terms: TERMS }) })
    const { user } = renderAt(COMPACT_LOGIN, api)
    const submit = await screen.findByRole('button', { name: '登录' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    await user.type(screen.getByLabelText('邮箱'), 'one@example.test')
    // 获取验证码不看协议。
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    expect(screen.getByRole('button', { name: /秒后重发/ })).toHaveProperty('disabled', true)
    await user.type(screen.getByLabelText('六位验证码'), '012345')
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    const box = screen.getByRole('checkbox', { name: '我已阅读并同意 服务条款 和 隐私政策' })
    await user.click(box)
    expect((submit as HTMLButtonElement).disabled).toBe(false)
    for (const name of ['服务条款', '隐私政策']) {
      const link = screen.getByRole('link', { name })
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    }
    expect(screen.getByRole('link', { name: '服务条款' }).getAttribute('href')).toBe(TERMS.serviceUrl)
    // 回车提交也一样拦着：取消勾选以后按回车不提交。
    await user.click(box)
    await user.type(screen.getByLabelText('六位验证码'), '{Enter}')
    expect(api.loginWithCode).not.toHaveBeenCalled()
  })

  it('配了协议：扫码页底部是一行说明，没有勾选框', async () => {
    stubQrDrawing()
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['wechat'], flags: { wechat: true }, terms: TERMS }), startWechat: async () => QR })
    renderAt(COMPACT_LOGIN, api)
    await screen.findByRole('heading', { name: '微信扫码登录' })
    expect(screen.getByText(/登录即表示已阅读并同意/).textContent).toBe('登录即表示已阅读并同意 服务条款 和 隐私政策')
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('没配协议时回落默认服务条款与隐私政策；只配了一个协议时只显示那一个', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['password'] }) })
    const first = renderAt(COMPACT_LOGIN, api)
    const submit = await screen.findByRole('button', { name: '登录' })
    expect(screen.getByRole('checkbox', { name: '我已阅读并同意 服务条款 和 隐私政策' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '服务条款' }).getAttribute('href')).toBe('https://legal.deepsingularity.cn/legal/user-privacy-policy.html')
    expect(screen.getByRole('link', { name: '隐私政策' }).getAttribute('href')).toBe('https://legal.deepsingularity.cn/legal/privacy-policy.html')
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    first.unmount()
    renderAt(COMPACT_LOGIN, fakeApi({ loginDirectory: async () => directory({ methods: ['password'], terms: { privacyUrl: TERMS.privacyUrl } }) }))
    expect(await screen.findByRole('checkbox', { name: '我已阅读并同意 隐私政策' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: '服务条款' })).toBeNull()
  })
})

describe('企业 SSO', () => {
  it('没开搜索：只有企业域名；预填默认企业域名并说明，改成别的以后说明不显示', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sso'], sso: { defaultDomain: 'huachen', domainSuffix: 'jiangxin.example' } }) })
    const { user } = renderAt(COMPACT_LOGIN, api)
    const field = await screen.findByLabelText('企业域名')
    expect(field).toHaveProperty('value', 'huachen')
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByText('.jiangxin.example')).toBeTruthy()
    expect(screen.getByText('已按管理员的配置填好，也可以改成别的企业')).toBeTruthy()
    await user.clear(field)
    await user.type(field, 'other')
    expect(screen.queryByText('已按管理员的配置填好，也可以改成别的企业')).toBeNull()
  })

  it('开了搜索：至少两个字才搜，关键词高亮，选中以后前往；只有一个连接器就直接去', async () => {
    const api = fakeApi({
      loginDirectory: async () => directory({ methods: ['sso'], sso: { searchEnabled: true, domainSuffix: 'jiangxin.example' }, terms: TERMS }),
      searchEnterprises: async () => [{ name: '华辰精工科技有限公司', domain: 'huachen' }, { name: '华辰智能装备有限公司', domain: 'hczb' }],
      listConnectors: async () => [{ id: 'corp', displayName: '华辰统一认证' }],
      beginConnector: async () => 'https://sso.example.test/auth' as UpstreamUrl,
    })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.click(await screen.findByRole('tab', { name: '搜索企业域名' }))
    const query = screen.getByLabelText('企业名称')
    await user.type(query, '华')
    await new Promise(resolve => setTimeout(resolve, 350))
    expect(api.searchEnterprises).not.toHaveBeenCalled()
    await user.type(query, '辰')
    const result = await screen.findByRole('button', { name: /华辰精工科技有限公司/ })
    expect(api.searchEnterprises).toHaveBeenCalledWith('华辰', expect.any(AbortSignal))
    expect(result.querySelector('mark')?.textContent).toBe('华辰')
    expect(result.textContent).toContain('huachen.jiangxin.example')
    const go = screen.getByRole('button', { name: '前往企业登录页面' })
    expect((go as HTMLButtonElement).disabled).toBe(true)
    await user.click(result)
    expect(result.getAttribute('aria-pressed')).toBe('true')
    expect((go as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))
    await user.click(go)
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith('https://sso.example.test/auth'))
    expect(api.listConnectors).toHaveBeenCalledWith('huachen', expect.any(AbortSignal))
    expect(api.beginConnector).toHaveBeenCalledWith({ connectorId: 'corp', clientId: 'jx-shell', tenant: 'huachen', returnUrl: POPUP }, expect.any(AbortSignal))
    // 落点的地址里没有授权请求：记下一笔，回来接着用紧凑排版。
    expect(window.sessionStorage.getItem(COMPACT_SSO_SESSION_KEY)).toBe('popup')
    expect(screen.getByText('只列开通了企业 SSO、允许被搜到的企业')).toBeTruthy()
  })

  it('选中的企业在列表没了以后作废：关键词删到不足两个字、搜索失败，「前往」都不能点', async () => {
    const api = fakeApi({
      loginDirectory: async () => directory({ methods: ['sso'], sso: { searchEnabled: true } }),
      searchEnterprises: async () => [{ name: '华辰精工科技有限公司', domain: 'huachen' }],
    })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.click(await screen.findByRole('tab', { name: '搜索企业域名' }))
    await user.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))
    const query = screen.getByLabelText('企业名称')
    const go = screen.getByRole('button', { name: '前往企业登录页面' }) as HTMLButtonElement
    await user.type(query, '华辰')
    await user.click(await screen.findByRole('button', { name: /华辰精工科技有限公司/ }))
    expect(go.disabled).toBe(false)
    await user.clear(query)
    await waitFor(() => expect(go.disabled).toBe(true))
    expect(screen.queryByRole('button', { name: /华辰精工科技有限公司/ })).toBeNull()

    await user.type(query, '华辰')
    await user.click(await screen.findByRole('button', { name: /华辰精工科技有限公司/ }))
    expect(go.disabled).toBe(false)
    api.searchEnterprises.mockRejectedValueOnce(apiError(503, 'UNAVAILABLE'))
    await user.type(query, '精')
    expect(await screen.findByText('搜索没有完成，请稍后重试。')).toBeTruthy()
    expect(go.disabled).toBe(true)
    await user.click(go)
    expect(api.listConnectors).not.toHaveBeenCalled()
  })

  it('转小写会改变长度的企业名（土耳其语的 İ）不标高亮，别的照标', async () => {
    const api = fakeApi({
      loginDirectory: async () => directory({ methods: ['sso'], sso: { searchEnabled: true } }),
      searchEnterprises: async () => [{ name: 'İzmir 华辰贸易', domain: 'izmir' }, { name: '华辰精工科技有限公司', domain: 'huachen' }],
    })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.click(await screen.findByRole('tab', { name: '搜索企业域名' }))
    await user.type(screen.getByLabelText('企业名称'), '华辰')
    const turkish = await screen.findByRole('button', { name: /İzmir 华辰贸易/ })
    expect(turkish.querySelector('mark')).toBeNull()
    expect(screen.getByRole('button', { name: /华辰精工科技有限公司/ }).querySelector('mark')?.textContent).toBe('华辰')
  })

  it('多个连接器让人选，选了再去', async () => {
    const api = fakeApi({
      loginDirectory: async () => directory({ methods: ['sso'], sso: { defaultDomain: 'huachen' } }),
      listConnectors: async () => [{ id: 'dex', displayName: 'Dex 本机身份源' }, { id: 'corp', displayName: '华辰统一认证' }],
    })
    const { user } = renderAt(COMPACT_LOGIN, api)
    await user.click(await screen.findByRole('checkbox', { name: /我已阅读并同意/ }))
    await user.click(screen.getByRole('button', { name: '前往企业登录页面' }))
    expect(api.beginConnector).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: '华辰统一认证' }))
    await waitFor(() => expect(api.beginConnector).toHaveBeenCalledWith(expect.objectContaining({ connectorId: 'corp', tenant: 'huachen' }), expect.any(AbortSignal)))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith('https://sso.example.test/auth'))
  })

  it('一个连接器都没有就说明，不跳', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sso'] }), listConnectors: async () => [] })
    const { user } = renderAt(COMPACT_LOGIN, api)
    const go = await screen.findByRole('button', { name: '前往企业登录页面' })
    expect((go as HTMLButtonElement).disabled).toBe(true)
    await user.type(screen.getByLabelText('企业域名'), 'empty')
    await user.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))
    await user.click(go)
    expect((await screen.findByRole('alert')).textContent).toContain('这个企业没有可用的单点登录方式')
    expect(api.listConnectors).toHaveBeenCalledWith('empty', expect.any(AbortSignal))
    expect(api.beginConnector).not.toHaveBeenCalled()
  })

  it('「在浏览器中登录」是同一个授权请求去掉 display，在新窗口打开', async () => {
    renderAt(COMPACT_LOGIN, fakeApi({ loginDirectory: async () => directory({ methods: ['sso'] }) }))
    const link = await screen.findByRole('link', { name: '在浏览器中登录' })
    expect(link.getAttribute('href')).toBe(AUTHORIZE)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('网页登录页发起单点登录：清掉紧凑排版的那一笔', async () => {
    window.sessionStorage.setItem(COMPACT_SSO_SESSION_KEY, 'popup')
    const api = fakeApi({ listConnectors: async () => [{ id: 'dex', displayName: 'Dex 本机身份源' }] })
    const { user } = renderAt(WEB_LOGIN, api)
    await user.click(await screen.findByRole('button', { name: '企业 SSO' }))
    await user.type(screen.getByLabelText('企业域名'), 'acme')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: '前往企业登录页面' }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalled())
    expect(window.sessionStorage.getItem(COMPACT_SSO_SESSION_KEY)).toBeNull()
  })
})

describe('扫码', () => {
  it('取到码以后显示扫码框，上次登录的那一种在框上标出来', async () => {
    stubQrDrawing()
    window.localStorage.setItem(LAST_METHOD_STORAGE_KEY, 'wechat')
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['wechat', 'sms'], flags: { wechat: true, sms: true } }), startWechat: async () => QR })
    renderAt(COMPACT_LOGIN, api)
    expect(await screen.findByRole('img', { name: '使用微信扫描此小程序码' })).toBeTruthy()
    expect(screen.getByText('上次登录')).toBeTruthy()
    expect(screen.getByText('打开微信，扫一扫登录')).toBeTruthy()
    expect(document.querySelector('.jx-cc-scanline')).toBeTruthy()
    expect(api.startWechat).toHaveBeenCalledTimes(1)
  })

  it('已扫等手机上确认；「重新扫码」重新取码', async () => {
    stubQrDrawing()
    const api = fakeApi({
      loginDirectory: async () => directory({ methods: ['wechat'], flags: { wechat: true } }),
      startWechat: async () => QR,
      pollWechat: async () => ({ kind: 'scanned' }),
    })
    const { user } = renderAt(COMPACT_LOGIN, api)
    expect(await screen.findByText('扫码成功', undefined, { timeout: 4000 })).toBeTruthy()
    expect(screen.getByText('请在手机上点「确认登录」')).toBeTruthy()
    expect(api.pollWechat).toHaveBeenCalledWith({ clientId: 'jx-shell', challengeId: 'qr-1' }, expect.any(AbortSignal))
    await user.click(screen.getByRole('button', { name: '重新扫码' }))
    await waitFor(() => expect(api.startWechat).toHaveBeenCalledTimes(2))
  })

  it('过期以后说有效期、可以刷新；扫码登录成功记下微信扫码', async () => {
    vi.useFakeTimers()
    stubQrDrawing()
    const api = fakeApi({
      loginDirectory: async () => directory({ methods: ['wechat'], flags: { wechat: true } }),
      startWechat: async () => QR,
    })
    renderAt(COMPACT_LOGIN, api)
    // 假时钟下一步一步推：先让目录落定、渲染出扫码页，再让取码的定时器走，最后走过有效期。
    const step = (ms: number) => act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
    await step(0)
    await step(10)
    expect(screen.getByRole('img', { name: '使用微信扫描此小程序码' })).toBeTruthy()
    await step(120_000)
    expect(screen.getByText('二维码已过期')).toBeTruthy()
    expect(screen.getByText('为了安全，二维码 2 分钟内有效')).toBeTruthy()
    api.pollWechat.mockResolvedValue({ kind: 'authenticated' })
    await act(async () => {
      screen.getByRole('button', { name: '点击刷新' }).click()
    })
    await step(10)
    await step(1600)
    expect(api.startWechat).toHaveBeenCalledTimes(2)
    expect(nav.assign).toHaveBeenCalledWith(POPUP)
    expect(window.localStorage.getItem(LAST_METHOD_STORAGE_KEY)).toBe('wechat')
  })
})
