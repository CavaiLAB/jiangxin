import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createIdentityApi, parseConsent, parseSignIn } from '../src/lib/api.ts'
import { apiError, CHOICES, consent, fakeApi, invitation, pendingWorkspace, selection } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

const token = 'inv_example'
const inviteUrl = `/login/invite?token=${token}`
const loginUrl = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`
const switchUrl = `/login/select-tenant?return_url=${encodeURIComponent(AUTHORIZE)}`
const consentUrl = `/login/consent?flow=consent-1&return_url=${encodeURIComponent(AUTHORIZE)}`
const ownEmail = 'invitee@example.test'

class ApprovalStream extends EventTarget {
  static last: ApprovalStream | undefined
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  close = vi.fn()

  constructor(readonly url: string) {
    super()
    ApprovalStream.last = this
  }

  status(status: string) {
    this.dispatchEvent(new MessageEvent('status', { data: JSON.stringify({ status }) }))
  }
}

let nav: ReturnType<typeof spyNavigation>
beforeEach(() => {
  nav = spyNavigation()
  ApprovalStream.last = undefined
})
afterEach(() => vi.unstubAllGlobals())

describe('邀请核验与审批', () => {
  it('定向邀请锁定邮箱，发送验证码、提交申请，经推送解锁并保留 ReturnUrl', async () => {
    vi.stubGlobal('EventSource', ApprovalStream)
    const api = fakeApi()
    const { user } = renderAt(`${inviteUrl}&ReturnUrl=${encodeURIComponent(AUTHORIZE)}`, api)
    expect(await screen.findByRole('heading', { name: '验证邮箱并提交入组申请' })).toBeTruthy()
    for (const value of ['甲方科技', '工业智能体工程部', '工艺知识库工程师', '受邀邮箱']) expect(screen.getByText(value)).toBeTruthy()
    const email = screen.getByRole('textbox', { name: '邮箱地址' })
    expect(email).toHaveProperty('value', ownEmail)
    expect(email).toHaveProperty('readOnly', true)

    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(api.sendInvitationCode).toHaveBeenCalledWith(token, ownEmail, expect.any(AbortSignal))
    expect(await screen.findByRole('button', { name: '60 秒后重发' })).toHaveProperty('disabled', true)
    expect(document.activeElement).toBe(screen.getByLabelText('六位邮箱验证码'))
    await user.type(screen.getByLabelText('六位邮箱验证码'), '582914')
    await user.type(screen.getByLabelText('真实姓名'), '陈宇')
    await user.type(screen.getByLabelText('设置登录密码'), 'password-example-1')
    await user.type(screen.getByLabelText('申请备注（选填）'), '工号 082')
    await user.click(screen.getByRole('button', { name: '提交加入申请（需管理员审批）' }))
    expect(api.submitInvitationApplication).toHaveBeenCalledWith(token, {
      email: ownEmail, challengeId: 'invite-challenge', code: '582914', displayName: '陈宇', password: 'password-example-1', remark: '工号 082',
    }, expect.any(AbortSignal))

    expect(await screen.findByRole('heading', { name: '加入申请已提交，等待审批' })).toBeTruthy()
    const steps = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]?.textContent).toContain('邮箱核验与个人账号已就绪')
    expect(steps[1]?.textContent).toContain('等待企业管理员审批入组')
    expect(steps[1]?.getAttribute('aria-current')).toBe('step')
    expect(steps[2]?.textContent).toContain('审批通过后登录匠心客户端')
    expect(screen.queryByLabelText('设置登录密码')).toBeNull()

    const stream = ApprovalStream.last!
    expect(stream.url).toBe(`/api/identity/invitations/${token}/events`)
    await act(async () => stream.onopen?.())
    expect(screen.getByRole('status').textContent).toContain('实时推送已连接')
    act(() => stream.status('approved'))
    expect(await screen.findByRole('heading', { name: '入组审批已通过' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '前往登录' }).getAttribute('href')).toBe(loginUrl)
    expect(stream.close).toHaveBeenCalled()
  })

  it('可用部门邀请填写邮箱；更换地址后旧验证码不可提交', async () => {
    const api = fakeApi({ getInvitation: async () => invitation({ lockedEmail: null }) })
    const { user } = renderAt(inviteUrl, api)
    const email = await screen.findByLabelText('邮箱地址')
    expect(email).toHaveProperty('readOnly', false)
    expect(screen.queryByText('受邀邮箱')).toBeNull()
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(api.sendInvitationCode).not.toHaveBeenCalled()
    await user.type(email, 'other@example.test')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(api.sendInvitationCode).toHaveBeenCalledWith(token, 'other@example.test', expect.any(AbortSignal))
    await user.type(screen.getByLabelText('六位邮箱验证码'), '582914')
    await user.clear(email)
    await user.type(email, ownEmail)
    expect(screen.getByLabelText('六位邮箱验证码')).toHaveProperty('value', '')
    expect(screen.getByRole('button', { name: '提交加入申请（需管理员审批）' })).toHaveProperty('disabled', true)
    expect(api.submitInvitationApplication).not.toHaveBeenCalled()
  })

  it('直接打开待审批邀请时可手动刷新；没有授权请求时显示客户端登录指引', async () => {
    vi.stubGlobal('EventSource', undefined)
    const api = fakeApi({ getInvitation: async () => invitation({ status: 'pending_approval' }) })
    const { user } = renderAt(inviteUrl, api)
    await screen.findByRole('heading', { name: '加入申请已提交，等待审批' })
    expect(screen.queryByText(/实时推送已连接/)).toBeNull()
    api.getInvitation.mockResolvedValueOnce(invitation({ status: 'approved' }))
    await user.click(screen.getByRole('button', { name: '刷新审批状态' }))
    expect(await screen.findByRole('heading', { name: '入组审批已通过' })).toBeTruthy()
    expect(screen.getByText('请打开匠心客户端发起登录。')).toBeTruthy()
    expect(screen.getByRole('link', { name: '查看登录指引' }).getAttribute('href')).toBe('/login')
    expect(api.getInvitation).toHaveBeenCalledTimes(2)
  })

  it('推送断开、重连并读到审批结果；用后关闭连接', async () => {
    vi.stubGlobal('EventSource', ApprovalStream)
    const api = fakeApi({ getInvitation: async () => invitation({ status: 'pending_approval' }) })
    renderAt(inviteUrl, api)
    await screen.findByRole('heading', { name: '加入申请已提交，等待审批' })
    const stream = ApprovalStream.last!
    await act(async () => stream.onopen?.())
    act(() => stream.onerror?.())
    expect(screen.getByRole('status').textContent).toBe('可手动刷新审批状态。')
    api.getInvitation.mockResolvedValueOnce(invitation({ status: 'approved' }))
    await act(async () => stream.onopen?.())
    await screen.findByRole('heading', { name: '入组审批已通过' })
    expect(stream.close).toHaveBeenCalled()
  })

  it.each([
    ['invalid', 'This invitation link is invalid'],
    ['expired', 'This invitation link has expired'],
    ['revoked', 'This invitation has been withdrawn'],
  ] as const)('英文邀请指导：%s', async (status, heading) => {
    renderAt(inviteUrl, fakeApi({ getInvitation: async () => invitation({ status }) }), { locale: 'en-US' })
    expect(await screen.findByRole('heading', { name: heading })).toBeTruthy()
    expect(screen.getByText('Ask your workspace administrator for a new invitation link.')).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('重复或无效的 token 不请求摘要；404 显示失效指引', async () => {
    const api = fakeApi({ getInvitation: async () => { throw apiError(404, null) } })
    const invalid = renderAt(`${inviteUrl}&token=inv_other`, api)
    expect(screen.getByRole('heading', { name: '邀请链接无效' })).toBeTruthy()
    expect(api.getInvitation).not.toHaveBeenCalled()
    invalid.unmount()
    renderAt(inviteUrl, api)
    expect(await screen.findByRole('heading', { name: '邀请链接无效' })).toBeTruthy()
    expect(api.getInvitation).toHaveBeenCalledOnce()
  })
})

describe('登录后的组织空间', () => {
  const pending = pendingWorkspace()

  it('登录只有待审批申请时展示详情，重新登录后可继续原授权请求', async () => {
    const api = fakeApi({ login: async () => selection([pending]) })
    const { user } = renderAt(loginUrl, api)
    const signIn = async () => {
      await user.type(await screen.findByLabelText('用户名、手机号或邮箱'), ownEmail)
      await user.type(screen.getByLabelText('密码'), 'password-example-1')
      await user.click(screen.getByRole('checkbox'))
      await user.click(screen.getByRole('button', { name: '登录' }))
    }
    await signIn()
    await screen.findByRole('heading', { name: '加入组织的申请正在审批中' })
    const list = screen.getByRole('list')
    expect(list.textContent).toContain(pending.tenantName)
    expect(list.textContent).toContain(pending.organizationName)
    expect(list.textContent).toContain(pending.positionName)
    expect(list.querySelector('time')?.getAttribute('datetime')).toBe(pending.submittedAt)
    expect(screen.getByRole('button', { name: '切换其他账号登录' })).toBeTruthy()
    expect(api.select).not.toHaveBeenCalled()
    api.login.mockResolvedValueOnce({ kind: 'authenticated' })
    await user.click(screen.getByRole('button', { name: '我已收到通过通知，重新检查登录' }))
    expect(await screen.findByLabelText('密码')).toHaveProperty('value', '')
    await signIn()
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('保留已激活空间的选择动作，展示部门及岗位，待审批空间不可选', async () => {
    const api = fakeApi({ beginSwitch: async () => selection([
      { ...CHOICES[0]!, organizationName: '工业智能体工程部', positionName: '工艺知识库工程师' },
      { ...CHOICES[1]!, organizationName: '质量部', positionName: '质检员' },
      pending,
    ]) })
    const { user } = renderAt(switchUrl, api)
    expect(await screen.findByText('工业智能体工程部 · 工艺知识库工程师')).toBeTruthy()
    expect(screen.getByText('质量部 · 质检员')).toBeTruthy()
    expect(screen.getAllByText('已激活')).toHaveLength(2)
    const locked = screen.getByText('入组审批中').closest('li')!
    expect(locked.getAttribute('aria-disabled')).toBe('true')
    expect(within(locked).getByText('申请部门：产线联调实验室（待审批解锁）')).toBeTruthy()
    expect(within(locked).queryByRole('button')).toBeNull()
    await user.click(locked)
    expect(api.select).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '甲方科技' }))
    expect(api.select).toHaveBeenCalledWith(expect.objectContaining({ membershipId: 'm-acme' }), expect.any(AbortSignal))
    await waitFor(() => expect(nav.assign).toHaveBeenCalledWith(AUTHORIZE))
  })

  it('授权确认展示服务端返回的企业空间、部门和岗位', async () => {
    const api = fakeApi({ readConsent: async () => parseConsent({
      client: { id: 'jx-shell', name: '匠心桌面端' }, account: { display_name: '陈宇' }, tenant: { name: '甲方科技' },
      tenant_name: '甲方科技企业空间', organization_name: '工业智能体工程部', position_name: '工艺知识库工程师', email: ownEmail,
    }) })
    renderAt(consentUrl, api)
    const facts = (await screen.findByTestId('identity-consent')).querySelector('dl')!
    expect(Array.from(facts.querySelectorAll('dt, dd'), node => node.textContent)).toEqual(expect.arrayContaining([
      `陈宇 · ${ownEmail}`, '所属企业空间', '甲方科技企业空间', '归属部门', '工业智能体工程部', '主岗位', '工艺知识库工程师',
    ]))
    expect(within(facts).queryByText('甲方科技')).toBeNull()
  })

  it('授权字段为 null 时继续使用原有工作空间字段', async () => {
    renderAt(consentUrl, fakeApi({ readConsent: async () => consent({ tenantName: null, organizationName: null, positionName: null }) }))
    await screen.findByText('甲方科技')
    expect(screen.getByText('工作空间')).toBeTruthy()
    expect(screen.queryByText('归属部门')).toBeNull()
    expect(screen.queryByText('主岗位')).toBeNull()
  })

  it.each(['select', 'selection_required', 'pending_approval'])('读待审批登录结果 %s，可没有选择票据或成员 id', (status) => {
    const outcome = parseSignIn({ status, choices: [{
      pending: true, tenant_id: 't-research', tenant_name: '装备研究院', tenant_code: 'research',
      organization_name: '产线联调实验室', position_name: '联调工程师', application_id: 'application-1', submitted_at: '2026-12-10T00:05:00Z',
    }] })
    if (outcome.kind !== 'select') throw new Error('应当返回工作空间列表')
    expect(outcome.choices[0]).toEqual({ ...pending, displayName: '' })
    expect(() => outcome.ticket.reveal()).toThrow('LOGIN_TICKET_INVALID')
  })
})

it('邀请接口沿用同源和防伪规则，读摘要用 camelCase，写申请用 snake_case', async () => {
  const path = `/api/identity/invitations/${token}`
  const calls: Array<{ path: string; request?: RequestInit }> = []
  const api = createIdentityApi({ fetch: async (url, request) => {
    calls.push({ path: String(url), request })
    if (url === path) return Response.json({ valid: true, status: 'ready', tenantName: '甲方科技', organizationName: '工业智能体工程部', positionName: '工艺知识库工程师', lockedEmail: ownEmail, application: null })
    if (url === '/api/identity/csrf') return Response.json({ header: 'RequestVerificationToken', token: 'csrf-fixture' })
    if (url === `${path}/send-code`) return Response.json({ challenge_id: 'invite-challenge', expires_in: 300, retry_after: 60 })
    if (url === `${path}/apply`) return Response.json({ status: 'pending_approval', application_id: 'application-1', tenant_name: '甲方科技', organization_name: '工业智能体工程部', position_name: '工艺知识库工程师', display_name: '陈宇', email: ownEmail })
    return new Response(null, { status: 404 })
  } })
  await expect(api.getInvitation(token)).resolves.toEqual(invitation())
  const challenge = await api.sendInvitationCode(token, ownEmail)
  expect(challenge).toEqual({ id: 'invite-challenge', expiresIn: 300, retryAfter: 60 })
  await expect(api.submitInvitationApplication(token, { email: ownEmail, challengeId: challenge.id, code: '582914', displayName: '陈宇', password: 'password-example-1' })).resolves.toMatchObject({
    status: 'pending_approval', tenantName: '甲方科技', organizationName: '工业智能体工程部', positionName: '工艺知识库工程师', application: { id: 'application-1', email: ownEmail, displayName: '陈宇' },
  })
  expect(calls.map(call => `${call.request?.method} ${call.path}`)).toEqual([
    `GET ${path}`, 'GET /api/identity/csrf', `POST ${path}/send-code`, 'GET /api/identity/csrf', `POST ${path}/apply`,
  ])
  for (const call of calls) expect(call.request).toMatchObject({ credentials: 'same-origin', redirect: 'error', cache: 'no-store' })
  for (const call of [calls[2], calls[4]]) expect(call?.request?.headers).toMatchObject({ RequestVerificationToken: 'csrf-fixture' })
  expect(JSON.parse(String(calls[2]?.request?.body))).toEqual({ email: ownEmail })
  expect(JSON.parse(String(calls[4]?.request?.body))).toEqual({ email: ownEmail, challenge_id: 'invite-challenge', code: '582914', display_name: '陈宇', password: 'password-example-1' })
})
