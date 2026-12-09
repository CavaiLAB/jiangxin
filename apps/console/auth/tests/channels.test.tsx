import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { loginCardPlugin } from '../src/host.tsx'
import { authPasswordPlugin } from '@jx/auth-password'
import { createStandaloneHost } from '@jx/platform/standalone'
import { fakeApi, apiError, directory, selection } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const entry = '/login?ReturnUrl=' + encodeURIComponent(AUTHORIZE)
const available = { email: true, sms: true, registration: true, wechat: false }
let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})

describe('验证码与注册', () => {
  it('注册信息只在验证码核验时提交。返回修改用户名可以沿用同一封邮件', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ flags: available }) })
    const { user } = renderAt(entry, api)
    await user.click(await screen.findByRole('button', { name: '注册账号' }))
    await user.type(screen.getByLabelText('邮箱'), 'new@example.test')
    await user.type(screen.getByLabelText('用户名'), 'new-user')
    const password = screen.getByLabelText('创建密码') as HTMLInputElement
    await user.type(password, 'example-password')
    // 设密码的框不受控：口令不进 DOM 的 value 属性。
    expect(password.getAttribute('value')).toBeNull()
    expect(password.outerHTML).not.toContain('example-password')
    await user.click(screen.getByRole('button', { name: '继续' }))
    const target = await screen.findByLabelText('六位验证码')
    expect(api.requestCode).toHaveBeenCalledWith(
      { clientId: 'jx-shell', purpose: 'register', channel: 'email', identifier: 'new@example.test' },
      expect.any(AbortSignal)
    )
    const resend = screen.getByRole('button', { name: /秒后可重发/ })
    expect((resend as HTMLButtonElement).disabled || resend.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(target.getAttribute('autocomplete')).toBe('one-time-code')
    expect(document.activeElement).toBe(target)
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    // 回来修改时密码框重新挂上：先前填的密码写回输入框，仍然不进 value 属性。
    const restored = screen.getByLabelText('创建密码') as HTMLInputElement
    expect(restored.value).toBe('example-password')
    expect(restored.getAttribute('value')).toBeNull()
    expect(document.body.innerHTML).not.toContain('example-password')
    await user.clear(screen.getByLabelText('用户名'))
    await user.type(screen.getByLabelText('用户名'), 'changed-user')
    await user.click(screen.getByRole('button', { name: '继续' }))
    expect(api.requestCode).toHaveBeenCalledTimes(1)
    await user.click(await screen.findByLabelText('六位验证码'))
    await user.paste('１２３ ４５６')
    await user.click(screen.getByRole('button', { name: '验证邮箱并注册' }))
    await screen.findByRole('heading', { name: '注册成功' })
    expect(api.register).toHaveBeenCalledWith(
      {
        clientId: 'jx-shell',
        email: 'new@example.test',
        username: 'changed-user',
        password: 'example-password',
        challengeId: 'challenge',
        code: '123456',
      },
      expect.any(AbortSignal)
    )
    expect(nav.assign).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '返回登录' }))
    expect(await screen.findByRole('heading', { name: '账号密码登录' })).toBeTruthy()
  })

  it('已用的邮箱或用户名会返回注册表单，释放已消费的挑战', async () => {
    const api = fakeApi({
      loginDirectory: async () => directory({ flags: available }),
      register: async () => {
        throw apiError(409, 'IDENTIFIER_IN_USE')
      },
    })
    const { user } = renderAt(entry, api)
    await user.click(await screen.findByRole('button', { name: '注册账号' }))
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(document.title).toBe('Create your Jiangxin account · Jiangxin')
    await user.click(screen.getByRole('button', { name: '中文' }))
    await user.type(screen.getByLabelText('邮箱'), 'existing@example.test')
    await user.type(screen.getByLabelText('用户名'), 'possible-duplicate')
    await user.type(screen.getByLabelText('创建密码'), 'example-password')
    await user.click(screen.getByRole('button', { name: '继续' }))
    await user.type(await screen.findByLabelText('六位验证码'), '012345')
    await user.click(screen.getByRole('button', { name: '验证邮箱并注册' }))
    expect((await screen.findByRole('alert')).textContent).toContain('该邮箱或用户名已被使用')
    expect(screen.queryByLabelText('六位验证码')).toBeNull()
    expect(screen.getByLabelText('邮箱')).toHaveProperty('value', 'existing@example.test')
    await user.clear(screen.getByLabelText('邮箱'))
    await user.type(screen.getByLabelText('邮箱'), 'new@example.test')
    await user.click(screen.getByRole('button', { name: '继续' }))
    expect(api.requestCode).toHaveBeenCalledTimes(2)
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('改到另一邮箱会丢弃原挑战；新码登录沿用工作空间选择', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ flags: available }), loginWithCode: async () => selection() })
    api.requestCode
      .mockResolvedValueOnce({ id: 'first', retryAfter: 60, expiresIn: 300 })
      .mockResolvedValueOnce({ id: 'second', retryAfter: 60, expiresIn: 300 })
    const { user } = renderAt(entry, api)
    const start = await screen.findByRole('button', { name: '邮箱' })
    await user.click(start)
    await user.type(screen.getByLabelText('邮箱'), 'one@example.test')
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    await screen.findByText(/秒后重发/)
    await user.clear(screen.getByLabelText('邮箱'))
    await user.type(screen.getByLabelText('邮箱'), 'two@example.test')
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    await user.type(await screen.findByLabelText('六位验证码'), '012345')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect(await screen.findByRole('heading', { name: '选择要进入的工作空间' })).toBeTruthy()
    expect(api.loginWithCode).toHaveBeenCalledWith(
      { clientId: 'jx-shell', channel: 'email', identifier: 'two@example.test', challengeId: 'second', code: '012345' },
      expect.any(AbortSignal)
    )
  })

  it('取码响应稍晚于粘贴时保留六位码，收到新挑战才允许提交', async () => {
    const api = fakeApi({ loginDirectory: async () => directory({ methods: ['sms'], flags: available }) })
    let sent: () => void = () => {}
    api.requestCode.mockImplementation(() => new Promise(resolve => {
      sent = () => resolve({ id: 'sent', retryAfter: 30, expiresIn: 120 })
    }))
    const { user } = renderAt(entry, api)
    await user.type(await screen.findByLabelText('手机号'), '13800138000')
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    await user.type(screen.getByLabelText('六位验证码'), '012345')
    await user.click(screen.getByRole('checkbox'))
    const submit = screen.getByRole('button', { name: '登录' })
    expect(submit).toHaveProperty('disabled', true)
    sent()
    await waitFor(() => expect(submit).toHaveProperty('disabled', false))
    await user.click(submit)
    expect(api.loginWithCode).toHaveBeenCalledWith(expect.objectContaining({ challengeId: 'sent', code: '012345' }), expect.any(AbortSignal))
  })

  it('目录失败时仍可用账号密码，重试后只显示已开放的渠道', async () => {
    const api = fakeApi({
      loginDirectory: async () => {
        throw apiError(503, 'UNAVAILABLE')
      },
    })
    const { user } = renderAt(entry, api)
    await screen.findByRole('button', { name: '重新获取登录方式' })
    expect(screen.queryByRole('button', { name: '注册账号' })).toBeNull()
    expect(screen.getByTestId('identity-login-form')).toBeTruthy()
    api.loginDirectory.mockResolvedValue(directory({ flags: available }))
    await user.click(screen.getByRole('button', { name: '重新获取登录方式' }))
    await screen.findByRole('button', { name: '注册账号' })
    expect(screen.queryByRole('button', { name: '微信扫码' })).toBeNull()
    expect(api.startWechat).not.toHaveBeenCalled()
    expect(screen.getByTestId('identity-login-form')).toBeTruthy()
  })

  it('登录渠道由 Cordis 插件注册表驱动：仅装载账号密码插件时不渲染其他渠道入口', async () => {
    const minimalHost = createStandaloneHost({ mountSprite: false })
    await minimalHost.ctx.plugin(loginCardPlugin)
    await minimalHost.ctx.plugin(authPasswordPlugin)
    const api = fakeApi({ loginDirectory: async () => directory({ flags: { ...available, wechat: true } }) })
    renderAt(entry, api, { host: minimalHost })
    expect(await screen.findByTestId('identity-login-form')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '手机号' })).toBeNull()
    expect(screen.queryByRole('button', { name: '微信扫码' })).toBeNull()
    expect(screen.queryByRole('button', { name: '邮箱' })).toBeNull()
    expect(screen.queryByRole('button', { name: '企业 SSO' })).toBeNull()
    expect(screen.queryByRole('button', { name: '注册账号' })).toBeNull()
    minimalHost.dispose()
  })

  it('展示企业自定义品牌，邮箱登录拦截非企业后缀，并对匹配 SSO 域名的企业邮箱智能引导一键跳转 SSO', async () => {
    const api = fakeApi({
      loginDirectory: async () => directory({
        methods: ['email', 'sso', 'password'],
        flags: { email: true, sms: false, wechat: false, registration: false },
        sso: { defaultDomain: 'huachen', domainSuffix: null, searchEnabled: false, emailDomains: ['huachen.com'] },
        emailPolicy: { enterpriseOnly: true, allowedDomains: ['huachen.com'] },
        enterprise: {
          name: '华辰精密制造股份有限公司',
          shortName: '华辰智造',
          code: 'huachen',
          logoDataUrl: null,
          portalTitle: '华辰智造 · 匠心工作区',
          welcomeMessage: '欢迎登录华辰企业智能体工作区。',
        },
      }),
    })
    const { user } = renderAt(entry, api)
    expect(await screen.findByText('华辰智造 · 匠心工作区')).toBeTruthy()
    expect(screen.getByText('仅允许以下企业邮箱登录：@huachen.com')).toBeTruthy()

    // 非白名单外部邮箱：本地直接拦截并提示，不调用 requestCode
    await user.type(screen.getByLabelText('邮箱'), 'visitor@example.org')
    await user.click(screen.getByRole('button', { name: '获取验证码' }))
    expect((await screen.findByRole('alert')).textContent).toContain('当前仅允许使用企业邮箱（@huachen.com）获取验证码。')
    expect(api.requestCode).not.toHaveBeenCalled()

    // 输入属于 SSO 关联域名的企业邮箱：立即出现 SSO 智能引导卡片，一键切换至 SSO 登录并预填默认企业标识
    await user.clear(screen.getByLabelText('邮箱'))
    await user.type(screen.getByLabelText('邮箱'), 'engineer@huachen.com')
    expect(await screen.findByText(/企业邮箱 @huachen.com 已启用企业单点登录/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '前往企业单点登录' }))
    expect(await screen.findByRole('heading', { name: 'SSO 登录' })).toBeTruthy()
    expect((screen.getByLabelText('企业域名') as HTMLInputElement).value).toBe('huachen')
  })
})
