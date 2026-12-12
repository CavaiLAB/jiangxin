import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { apiError, CHOICES, fakeApi, selection, ticket } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const LOGIN_URL = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
})

/** 打开网页登录页，等登录方式目录读到、账号密码表单出来。 */
async function openLogin(api: ReturnType<typeof fakeApi>) {
  const rendered = renderAt(LOGIN_URL, api)
  await screen.findByTestId('identity-login-form')
  return rendered
}

async function signIn(user: ReturnType<typeof renderAt>['user'], identifier = 'demo', password = 'pw-1') {
  await user.click(screen.getByRole('checkbox'))
  await user.type(screen.getByLabelText('用户名、手机号或邮箱'), identifier)
  await user.type(screen.getByLabelText('密码'), password)
  await user.click(screen.getByRole('button', { name: '登录' }))
}

describe('登录页的三种结果', () => {
  it('已完成改密但无法建立会话时使用新密码重新登录，不再提交改密', async () => {
    const api = fakeApi({
      login: async () => ({ kind: 'change-password', ticket: ticket() }),
      changePassword: async () => { throw apiError(409, 'PASSWORD_CHANGED_LOGIN_REQUIRED') },
    })
    const { user } = await openLogin(api)
    await signIn(user)
    await user.type(await screen.findByLabelText('新密码'), 'New-password-1')
    await user.type(screen.getByLabelText('确认新密码'), 'New-password-1')
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(await screen.findByText('新密码已保存。请使用新密码重新登录。')).toBeTruthy()
    expect((screen.getByLabelText('密码') as HTMLInputElement).value).toBe('')
    expect(screen.queryByLabelText('确认新密码')).toBeNull()
    expect(api.changePassword).toHaveBeenCalledTimes(1)
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('直接登录成功：回到授权请求', async () => {
    const api = fakeApi()
    const { user } = await openLogin(api)
    await waitFor(() => expect(document.title).toBe('账号密码登录 · 匠心工业智能体平台'))
    await signIn(user)
    expect(api.login).toHaveBeenCalledWith({ clientId: 'jx-shell', identifier: 'demo', password: 'pw-1' }, expect.anything())
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
    expect(screen.getByText('登录成功，正在回到应用…')).toBeTruthy()
  })

  it('要选工作空间：同一页换成选择，选了以后回到授权请求', async () => {
    const first = selection()
    const api = fakeApi({ login: async () => first })
    const { user } = await openLogin(api)
    await signIn(user)
    const heading = await screen.findByRole('heading', { name: '选择要进入的工作空间' })
    expect(document.activeElement).toBe(heading)
    expect(window.location.pathname + window.location.search).toBe(LOGIN_URL)
    // 卡片按钮的名字只有企业名，代码和角色经 aria-describedby 念出来。
    const acme = screen.getByRole('button', { name: '甲方科技' })
    expect(acme.getAttribute('aria-describedby')).toBeTruthy()
    expect(document.getElementById(acme.getAttribute('aria-describedby')!)?.textContent).toBe('acme · 管理员')
    await user.click(acme)
    expect(api.select).toHaveBeenCalledWith({ ticket: first.kind === 'select' ? first.ticket : null, membershipId: 'm-acme' }, expect.anything())
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('平台身份放进选择里，说明里数企业', async () => {
    const api = fakeApi({ login: async () => selection([{ key: 'platform', membershipId: null, tenantId: null, tenantCode: null, tenantName: null, displayName: '平台运营', platform: true, tenantAdmin: false }, ...CHOICES]) })
    const { user } = await openLogin(api)
    await signIn(user)
    expect(await screen.findByText('你有平台身份，也加入了 2 家企业，选一个进入。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '平台身份' }))
    expect(api.select).toHaveBeenCalledWith(expect.objectContaining({ membershipId: null }), expect.anything())
  })

  it('要强制改密：两次不一致不提交；改完还要选择就接着选', async () => {
    const api = fakeApi({ login: async () => ({ kind: 'change-password', ticket: ticket() }), changePassword: async () => selection() })
    const { user } = await openLogin(api)
    await signIn(user)
    expect(await screen.findByRole('heading', { name: '设置新密码' })).toBeTruthy()
    expect(document.title).toBe('设置新密码 · 匠心工业智能体平台')
    await user.type(screen.getByLabelText('新密码'), 'New-password-1')
    await user.type(screen.getByLabelText('确认新密码'), 'New-password-2')
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(screen.getByText('两次输入的新密码不一致。')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('确认新密码'))
    expect(api.changePassword).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('确认新密码'), 'New-password-1')
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(api.changePassword).toHaveBeenCalledWith(expect.objectContaining({ newPassword: 'New-password-1' }), expect.anything())
    await user.click(await screen.findByRole('button', { name: '乙方贸易' }))
    expect(api.select).toHaveBeenCalledWith(expect.objectContaining({ membershipId: 'm-beta' }), expect.anything())
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('密码策略不过：留在设新密码，照规则说', async () => {
    const api = fakeApi({
      login: async () => ({ kind: 'change-password', ticket: ticket() }),
      changePassword: async () => { throw apiError(422, 'PASSWORD_POLICY_VIOLATION', { passwordRule: { kind: 'min-length', value: 12 } }) },
    })
    const { user } = await openLogin(api)
    await signIn(user)
    await user.type(await screen.findByLabelText('新密码'), 'short')
    await user.type(screen.getByLabelText('确认新密码'), 'short')
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(await screen.findByText('新密码至少要 12 个字符。')).toBeTruthy()
    expect((screen.getByLabelText('新密码') as HTMLInputElement).value).toBe('')
  })
})

describe('登录页的错误', () => {
  it('空着提交：就近提示，不发请求', async () => {
    const api = fakeApi()
    const { user } = await openLogin(api)
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect(screen.getByText('请输入用户名、手机号或邮箱。')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('用户名、手机号或邮箱'))
    expect(api.login).not.toHaveBeenCalled()
  })

  it('账号或密码不对：一句话，清掉密码、焦点回密码框，账号留着', async () => {
    const api = fakeApi({ login: async () => { throw apiError(401, 'INVALID_CREDENTIALS') } })
    const { user } = await openLogin(api)
    await signIn(user, 'nobody', 'wrong')
    const alert = await screen.findByTestId('identity-login-error')
    expect(alert.textContent).toBe('账号或密码不正确。')
    expect((screen.getByLabelText('密码') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('用户名、手机号或邮箱') as HTMLInputElement).value).toBe('nobody')
    expect(document.activeElement).toBe(screen.getByLabelText('密码'))
  })

  it('锁定：读 Retry-After 说要等多久', async () => {
    const api = fakeApi({ login: async () => { throw apiError(423, 'ACCOUNT_LOCKED', { retryAfterSeconds: 900 }) } })
    const { user } = await openLogin(api)
    await signIn(user)
    expect((await screen.findByTestId('identity-login-error')).textContent).toBe('尝试次数过多，账号已暂时锁定。请 15 分钟后再试，或联系管理员。')
  })

  it('服务不可用时留着密码，方便重试', async () => {
    const api = fakeApi({ login: async () => { throw apiError(503, 'UNAVAILABLE') } })
    const { user } = await openLogin(api)
    await signIn(user)
    expect((await screen.findByTestId('identity-login-error')).textContent).toBe('身份服务暂时不可用，请稍后再试。')
    expect((screen.getByLabelText('密码') as HTMLInputElement).value).toBe('pw-1')
  })

  it('选择时票据失效：回到登录视图说明原因，标题拿到焦点', async () => {
    const api = fakeApi({ login: async () => selection(), select: async () => { throw apiError(400, 'LOGIN_TICKET_INVALID') } })
    const { user } = await openLogin(api)
    await signIn(user)
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    expect((await screen.findByTestId('identity-login-error')).textContent).toBe('登录已失效：停留得太久，或者已经在别处完成。请重新登录。')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '账号密码登录' }))
    expect(nav.assign).not.toHaveBeenCalled()
  })

  it('选择时企业不能登录：留在选择上提示', async () => {
    const api = fakeApi({ login: async () => selection(), select: async () => { throw apiError(403, 'TENANT_NOT_ACTIVE') } })
    const { user } = await openLogin(api)
    await signIn(user)
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    expect(await screen.findByText('所属企业现在不能登录，请联系企业管理员或平台运营。')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '选择要进入的工作空间' })).toBeTruthy()
  })

  it('返回登录：丢掉票据回到登录视图', async () => {
    const api = fakeApi({ login: async () => selection() })
    const { user } = await openLogin(api)
    await signIn(user)
    await user.click(await screen.findByRole('button', { name: '返回登录' }))
    expect(await screen.findByRole('heading', { name: '账号密码登录' })).toBeTruthy()
    expect(screen.queryByTestId('identity-login-error')).toBeNull()
  })

  it('换语言：标题和已经显示的错误都换成英文，只记住语言', async () => {
    const api = fakeApi({ login: async () => { throw apiError(401, 'INVALID_CREDENTIALS') } })
    const { user } = await openLogin(api)
    await signIn(user)
    await screen.findByTestId('identity-login-error')
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'Sign in with password' })).toBeTruthy()
    expect(screen.getByTestId('identity-login-error').textContent).toBe('The account or password is incorrect.')
    expect(document.documentElement.lang).toBe('en-US')
    expect(document.title).toBe('Sign in with password · Jiangxin')
    expect(Object.keys(window.localStorage)).toEqual(['jx.auth.locale'])
    expect(window.sessionStorage.length).toBe(0)
  })
})

describe('票据和口令不出内存', () => {
  it('走完登录、选择以后，存储里和地址上都没有票据、账号和口令', async () => {
    const api = fakeApi({ login: async () => selection() })
    const { user } = await openLogin(api)
    await signIn(user, 'demo', 'pw-secret')
    await user.click(await screen.findByRole('button', { name: '甲方科技' }))
    await waitFor(() => expect(nav.assign).toHaveBeenCalled())
    const stored = JSON.stringify({ ...window.localStorage }) + JSON.stringify({ ...window.sessionStorage }) + document.cookie
    for (const secret of ['opaque-ticket-value', 'pw-secret', 'demo']) {
      expect(stored).not.toContain(secret)
      expect(window.location.href).not.toContain(secret)
    }
    expect(within(document.body).queryByDisplayValue('pw-secret')).toBeNull()
  })

  it('登录的口令框不受控：口令不进 DOM 的 value 属性，必填照旧，提交的是输入的值', async () => {
    const api = fakeApi({ login: async () => { throw apiError(503, 'UNAVAILABLE') } })
    const { user } = await openLogin(api)
    const password = screen.getByLabelText('密码') as HTMLInputElement
    await user.type(screen.getByLabelText('用户名、手机号或邮箱'), 'demo')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect(screen.getByText('请输入密码。')).toBeTruthy()
    expect(document.activeElement).toBe(password)
    expect(api.login).not.toHaveBeenCalled()
    await user.type(password, 'pw-secret')
    expect(screen.queryByText('请输入密码。')).toBeNull()
    await user.click(screen.getByRole('button', { name: '显示密码' }))
    expect(password.type).toBe('text')
    expect(password.value).toBe('pw-secret')
    expect(password.getAttribute('value')).toBeNull()
    expect(password.outerHTML).not.toContain('pw-secret')
    await user.click(screen.getByRole('button', { name: '登录' }))
    expect(api.login).toHaveBeenCalledWith({ clientId: 'jx-shell', identifier: 'demo', password: 'pw-secret' }, expect.anything())
    await screen.findByTestId('identity-login-error')
    expect(password.getAttribute('value')).toBeNull()
    expect(document.body.innerHTML).not.toContain('pw-secret')
  })

  it('设新密码的两个框不受控：口令不进 DOM 的 value 属性，必填与两次不一致照旧', async () => {
    const api = fakeApi({ login: async () => ({ kind: 'change-password', ticket: ticket() }), changePassword: async () => { throw apiError(503, 'UNAVAILABLE') } })
    const { user } = await openLogin(api)
    await signIn(user)
    const fresh = (await screen.findByLabelText('新密码')) as HTMLInputElement
    const confirm = screen.getByLabelText('确认新密码') as HTMLInputElement
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(screen.getByText('请输入新密码。')).toBeTruthy()
    await user.type(fresh, 'New-password-1')
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(screen.getByText('请再输入一次新密码。')).toBeTruthy()
    await user.type(confirm, 'New-password-1')
    for (const field of [fresh, confirm]) {
      expect(field.value).toBe('New-password-1')
      expect(field.getAttribute('value')).toBeNull()
      expect(field.outerHTML).not.toContain('New-password-1')
    }
    await user.click(screen.getByRole('button', { name: '保存并继续' }))
    expect(api.changePassword).toHaveBeenCalledWith(expect.objectContaining({ newPassword: 'New-password-1' }), expect.anything())
    expect(await screen.findByText('身份服务暂时不可用，请稍后再试。')).toBeTruthy()
    expect(fresh.value).toBe('')
    expect(confirm.value).toBe('')
    expect(document.body.innerHTML).not.toContain('New-password-1')
  })
})
