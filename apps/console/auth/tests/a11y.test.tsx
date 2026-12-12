import { screen } from '@testing-library/react'
import axe from 'axe-core'
import { beforeEach, describe, expect, it } from 'vitest'
import { directory, fakeApi, invitation, pendingWorkspace, selection } from './fake-identity.ts'
import { AUTHORIZE, renderAt, spyNavigation } from './render.tsx'

// 无障碍的自动检查：在 jsdom 里把认证页的各个页面渲染出来，用 axe-core 扫一遍，和浏览器流程一样
// 要求零 serious、零 critical（auth/e2e/support.ts 的 accessible）。jsdom 不做布局和绘制，
// 颜色对比度这类要看真实画面的规则在这里查不了，关掉；它们和键盘焦点框一起留在浏览器流程里查。

const LOGIN_URL = `/login?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`
const SWITCH_URL = `/login/select-tenant?return_url=${encodeURIComponent(AUTHORIZE)}`
const CONSENT_URL = `/login/consent?flow=q3J5cHRvLXJhbmRvbS1mbG93LWlkLTAxMjM0NTY3ODk&return_url=${encodeURIComponent(AUTHORIZE)}`
const SETUP_URL = `/login/setup?ReturnUrl=${encodeURIComponent(AUTHORIZE)}`
const POPUP = `${AUTHORIZE}&display=popup`
const COMPACT_URL = `/login?ReturnUrl=${encodeURIComponent(POPUP)}`
const TERMS = { serviceUrl: 'https://legal.example.test/terms', privacyUrl: 'https://legal.example.test/privacy' }

async function blockingViolations(): Promise<string[]> {
  const results = await axe.run(document, { rules: { 'color-contrast': { enabled: false } } })
  return results.violations
    .filter(violation => violation.impact === 'critical' || violation.impact === 'serious')
    .map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join('; ')}`)
}

beforeEach(() => {
  spyNavigation()
})

describe('认证页的无障碍自动检查（axe，零 serious、零 critical）', () => {
  it('登录页（中文）', async () => {
    renderAt(LOGIN_URL, fakeApi())
    await screen.findByRole('heading', { name: '账号密码登录' })
    await screen.findByTestId('identity-login-form')
    expect(await blockingViolations()).toEqual([])
  })

  it('登录页（英文）', async () => {
    renderAt(LOGIN_URL, fakeApi(), { locale: 'en-US' })
    await screen.findByRole('heading', { name: 'Sign in with password' })
    await screen.findByTestId('identity-login-form')
    expect(await blockingViolations()).toEqual([])
  })

  it('登录页：照目录排的方式，底部有协议', async () => {
    renderAt(LOGIN_URL, fakeApi({
      loginDirectory: async () => directory({ methods: ['sms', 'password', 'wechat', 'email', 'sso'], flags: { sms: true, wechat: true, email: true, registration: true }, terms: TERMS }),
    }))
    await screen.findByRole('link', { name: '服务条款' })
    expect(await blockingViolations()).toEqual([])
  })

  it('登录入口无效', async () => {
    renderAt('/login', fakeApi())
    await screen.findByTestId('identity-invalid-entry')
    expect(await blockingViolations()).toEqual([])
  })

  it('选择工作空间', async () => {
    renderAt(SWITCH_URL, fakeApi())
    await screen.findByRole('button', { name: '乙方贸易' })
    expect(await blockingViolations()).toEqual([])
  })

  it('核验邀请与提交入组申请', async () => {
    renderAt('/login/invite?token=inv_example', fakeApi())
    await screen.findByRole('heading', { name: '验证邮箱并提交入组申请' })
    expect(await blockingViolations()).toEqual([])
  })

  it('邀请待审批的进度卡', async () => {
    renderAt('/login/invite?token=inv_example', fakeApi({ getInvitation: async () => invitation({ status: 'pending_approval' }) }))
    await screen.findByRole('heading', { name: '加入申请已提交，等待审批' })
    expect(await blockingViolations()).toEqual([])
  })

  it('选择工作空间时只有待审批的组织', async () => {
    renderAt(SWITCH_URL, fakeApi({ beginSwitch: async () => selection([pendingWorkspace()]) }))
    await screen.findByRole('heading', { name: '加入组织的申请正在审批中' })
    expect(await blockingViolations()).toEqual([])
  })

  it('确认登录', async () => {
    renderAt(CONSENT_URL, fakeApi())
    await screen.findByTestId('identity-consent')
    expect(await blockingViolations()).toEqual([])
  })

  it('紧凑排版：手机号登录（配了协议）', async () => {
    renderAt(COMPACT_URL, fakeApi({ loginDirectory: async () => directory({ methods: ['sms', 'email', 'sso', 'password'], flags: { sms: true, email: true }, terms: TERMS }) }))
    await screen.findByRole('heading', { name: '手机号登录' })
    expect(await blockingViolations()).toEqual([])
  })

  it('紧凑排版：企业 SSO（开了搜索）', async () => {
    const { user } = renderAt(COMPACT_URL, fakeApi({
      loginDirectory: async () => directory({ methods: ['sso', 'password'], sso: { defaultDomain: 'huachen', domainSuffix: 'jiangxin.example', searchEnabled: true }, terms: TERMS }),
      searchEnterprises: async () => [{ name: '华辰精工科技有限公司', domain: 'huachen' }],
    }))
    await screen.findByRole('heading', { name: 'SSO 登录' })
    expect(await blockingViolations()).toEqual([])
    await user.click(screen.getByRole('tab', { name: '搜索企业域名' }))
    await user.type(screen.getByLabelText('企业名称'), '华辰')
    await screen.findByRole('button', { name: /华辰精工科技有限公司/ })
    expect(await blockingViolations()).toEqual([])
  })

  it('紧凑排版：账号密码', async () => {
    renderAt(COMPACT_URL, fakeApi({ loginDirectory: async () => directory({ methods: ['password'] }) }))
    await screen.findByRole('heading', { name: '账号密码登录' })
    expect(await blockingViolations()).toEqual([])
  })

  it('紧凑排版：切换工作空间', async () => {
    renderAt(`/login/select-tenant?return_url=${encodeURIComponent(POPUP)}`, fakeApi())
    await screen.findByRole('button', { name: '乙方贸易' })
    expect(await blockingViolations()).toEqual([])
  })

  it('首次初始化：基础环境配置、目录选择器与创建超级管理员两步流程', async () => {
    const { user } = renderAt(SETUP_URL, fakeApi({
      readSetupStatus: async () => ({
        state: 'local',
        databaseConfigured: false,
        defaultProfile: 'standalone',
        profiles: ['standalone', 'cluster'],
      }),
    }))
    await screen.findByTestId('setup-profile-standalone')
    expect(await blockingViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: '选择目录…' }))
    await screen.findByRole('dialog', { name: '选择本地数据存储目录' })
    expect(await blockingViolations()).toEqual([])
    await user.click(screen.getByRole('button', { name: '取消' }))

    await user.click(screen.getByRole('radio', { name: /集团 \/ 集群环境/ }))
    await screen.findByTestId('setup-profile-cluster')
    expect(await blockingViolations()).toEqual([])

    await user.type(screen.getByLabelText('数据库主机'), 'pg-ha.kun-system.svc')
    await user.type(screen.getByLabelText('Redis 主机'), 'redis-ha.kun-system.svc')
    await user.click(screen.getByRole('button', { name: '验证连接并下一步' }))
    await screen.findByLabelText('用户名')
    expect(await blockingViolations()).toEqual([])
  })
})
