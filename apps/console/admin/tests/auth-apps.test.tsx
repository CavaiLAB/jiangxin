// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AuthApplicationsManager,
  authAppsError,
  emptyEnterpriseProfile,
  LoginMethodsSettings,
  type OidcApplication,
  type OidcApplicationsOverview,
} from '@jx/integrations'
import { createApi, RequestError } from '../src/api'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function makeOverview(applications: OidcApplication[] = []): OidcApplicationsOverview {
  return {
    issuer: 'http://127.0.0.1:54562/',
    endpoints: {
      discovery: 'http://127.0.0.1:54562/.well-known/openid-configuration',
      jwks: 'http://127.0.0.1:54562/.well-known/jwks',
      authorize: 'http://127.0.0.1:54562/connect/authorize',
      token: 'http://127.0.0.1:54562/connect/token',
      userinfo: 'http://127.0.0.1:54562/connect/userinfo',
      revocation: 'http://127.0.0.1:54562/connect/revocation',
      endSession: 'http://127.0.0.1:54562/connect/logout',
    },
    builtIn: [
      {
        clientId: 'jiangxin-gateway',
        displayName: '管理端网关',
        clientType: 'confidential',
        deviceType: 'pc',
        redirectUris: ['https://localhost:47918/auth/callback'],
      },
    ],
    applications,
  }
}

describe('应用接入 3 步可视化向导与多框架快速接入面板', () => {
  it('支持 3 步左配右实时预览创建应用，并展示一次性密钥、五种框架代码片段及配置编辑/轮换/删除', async () => {
    const user = userEvent.setup()
    let storedApps: OidcApplication[] = []
    const createdApp: OidcApplication = {
      clientId: 'app_order_hub',
      displayName: '订单协同中心',
      appKind: 'web',
      audienceMode: 'b2b',
      allowedMethods: ['email', 'sms', 'password'],
      redirectUris: ['http://localhost:3000/api/auth/callback'],
      postLogoutRedirectUris: [],
      allowedOrigins: ['http://localhost:3000'],
      scopes: ['email', 'offline_access', 'openid', 'profile', 'kun.api'],
      resource: 'urn:jx:app:app_order_hub',
      secretHint: 'jx_sec_abc••••9f12',
      enabled: true,
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:00:00Z',
    }

    const createApplication = vi.fn(async () => {
      storedApps = [createdApp]
      return { application: createdApp, clientSecret: 'jx_sec_plaintext_secret_9f12' }
    })
    const updateApplication = vi.fn(async (_id: string, patch: { name?: string; enabled?: boolean }) => {
      const updated = { ...createdApp, displayName: patch.name ?? createdApp.displayName, enabled: patch.enabled ?? true }
      storedApps = [updated]
      return updated
    })
    const rotateApplicationSecret = vi.fn(async () => ({
      application: createdApp,
      clientSecret: 'jx_sec_rotated_secret_8899',
    }))
    const deleteApplication = vi.fn(async () => {
      storedApps = []
    })
    const applications = vi.fn(async () => makeOverview(storedApps))
    const api = {
      ...createApi(),
      applications,
      createApplication,
      updateApplication,
      rotateApplicationSecret,
      deleteApplication,
    }

    let current = makeOverview()
    const renderManager = () => (
      <AuthApplicationsManager
        api={api}
        overview={current}
        enterprise={{
          ...emptyEnterpriseProfile,
          configured: true,
          revision: 1,
          name: '奥特曼大本营',
          shortName: '奥特曼',
          portalTitle: '奥特曼智能平台',
        }}
        onChange={next => {
          current = next
          rerender(renderManager())
        }}
        onAccessError={vi.fn()}
      />
    )
    const { rerender } = render(renderManager())

    // 第 1 步：应用类型、名称与实时预览联动
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('登录到 未命名应用')
    const nameInput = screen.getByLabelText('应用名称')
    await user.clear(nameInput)
    await user.type(nameInput, '订单协同中心')
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('登录到 订单协同中心')
    await user.click(screen.getByRole('button', { name: '下一步' }))

    // 第 2 步：勾选登录方式并测试右侧客户端圆形方式切换与网页分屏下划线标签切换
    expect(screen.getByRole('heading', { name: '自定义登录选项' })).toBeTruthy()
    await user.click(screen.getByRole('switch', { name: '为该应用启用微信扫码快速登录' }))
    await user.click(within(screen.getByTestId('auth-preview-signin-card')).getByRole('button', { name: '手机号' }))
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('手机号登录')
    await user.click(screen.getByRole('tab', { name: '网页分屏' }))
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('账号登录')
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('手机号登录')
    await user.click(screen.getByRole('button', { name: '下一步' }))

    // 第 3 步：多组织身份选择预览（04-SelectOrg 布局）与提交创建
    expect(screen.getByTestId('auth-preview-org-card').textContent).toContain('请选择登录身份')
    await user.click(screen.getByRole('button', { name: '创建应用并生成接入代码' }))

    expect(createApplication).toHaveBeenCalledWith(expect.objectContaining({
      name: '订单协同中心',
      appKind: 'web',
      audienceMode: 'b2b',
      redirectUris: ['http://localhost:3000/api/auth/callback'],
      allowedMethods: ['email', 'sms', 'password'],
    }))

    // 创建完成后自动进入快速接入指南并展示一次性密钥与多框架代码
    expect((await screen.findAllByText(/jx_sec_plaintext_secret_9f12/)).length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText(/NextAuth/).length).toBeGreaterThanOrEqual(1)

    await user.click(screen.getByRole('tab', { name: 'Vue / 前端 SPA' }))
    expect(screen.getByText(/signInWithRedirect/)).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Node.js' }))
    expect(screen.getByText(/buildLoginUrl/)).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Python (FastAPI)' }))
    expect(screen.getByText(/authorize_access_token/)).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: '.NET' }))
    expect(screen.getByText(/AddOpenIdConnect/)).toBeTruthy()

    // 切换到「应用配置与密钥」执行保存与轮换密钥、删除应用
    await user.click(screen.getByRole('tab', { name: '应用配置与密钥' }))
    const editNameInput = screen.getByLabelText('应用名称')
    await user.clear(editNameInput)
    await user.type(editNameInput, '订单协同中心 Pro')
    await user.click(screen.getByRole('button', { name: '保存应用配置' }))
    expect(updateApplication).toHaveBeenCalledWith('app_order_hub', expect.objectContaining({ name: '订单协同中心 Pro' }))

    await user.click(screen.getByRole('button', { name: '轮换 Client Secret' }))
    expect(rotateApplicationSecret).toHaveBeenCalledWith('app_order_hub')
    expect((await screen.findAllByText(/jx_sec_rotated_secret_8899/)).length).toBeGreaterThanOrEqual(2)

    await user.click(screen.getByRole('tab', { name: '应用配置与密钥' }))
    await user.click(screen.getByRole('button', { name: '删除应用' }))
    const confirmModal = within(await screen.findByRole('dialog'))
    await user.click(confirmModal.getByRole('button', { name: '确认删除' }))
    expect(deleteApplication).toHaveBeenCalledWith('app_order_hub')
  })

  it('登录方式页支持开启新用户自助注册并实时同步到右侧登录卡片预览底部', async () => {
    const user = userEvent.setup()
    const saveLoginMethods = vi.fn(async () => {})
    const initial = {
      revision: 1,
      methods: [
        { id: 'password' as const, web: true, desktop: true, available: true, reason: null },
        { id: 'wechat' as const, web: false, desktop: false, available: false, reason: 'wechat_not_configured' as const },
        { id: 'sms' as const, web: true, desktop: true, available: true, reason: null },
        { id: 'email' as const, web: true, desktop: true, available: true, reason: null },
        { id: 'sso' as const, web: false, desktop: false, available: false, reason: 'no_connector' as const },
      ],
      sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' as const, emailDomains: [] },
      email: { enterpriseOnly: false, allowedDomains: [] },
      wechat: { enabled: false, appId: null, hasAppSecret: false, environmentVersion: 'release' as const, quickLoginEnabled: true, fromDeployment: false },
      registration: { enabled: false, available: true, reason: null },
      terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: 'https://www.example.com/privacy' },
    }
    const api = { ...createApi(), loginMethods: vi.fn(async () => ({ ...initial, revision: 2 })), saveLoginMethods }

    render(<LoginMethodsSettings api={api} data={initial} onChange={vi.fn()} onAccessError={vi.fn()} />)
    expect(screen.getByTestId('auth-preview-signin-card').textContent).not.toContain('还没有账号？')

    await user.click(screen.getByRole('switch', { name: '允许新用户自助注册账号' }))
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('还没有账号？')

    await user.click(screen.getByRole('tab', { name: '多组织空间' }))
    expect(screen.getByTestId('auth-preview-org-card')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(saveLoginMethods).toHaveBeenCalledWith(expect.objectContaining({
      revision: 1,
      registrationEnabled: true,
    }))
  })

  it('客户端勾选了未配置渠道时，右侧预览默认与真实登录页一致仅展示可用渠道，并提示待配置渠道及支持切换预期布局', async () => {
    const user = userEvent.setup()
    const initial = {
      revision: 1,
      methods: [
        { id: 'password' as const, web: true, desktop: false, available: true, reason: null },
        { id: 'wechat' as const, web: false, desktop: true, available: false, reason: 'wechat_not_configured' as const },
        { id: 'sms' as const, web: true, desktop: true, available: false, reason: 'delivery_not_bound' as const },
        { id: 'email' as const, web: true, desktop: true, available: true, reason: null },
        { id: 'sso' as const, web: false, desktop: true, available: false, reason: 'no_connector' as const },
      ],
      sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false, defaultDomainStatus: 'none' as const, emailDomains: [] },
      email: { enterpriseOnly: true, allowedDomains: ['emergen.cn'] },
      wechat: { enabled: false, appId: null, hasAppSecret: false, environmentVersion: 'release' as const, quickLoginEnabled: true, fromDeployment: false },
      registration: { enabled: false, available: true, reason: null },
      terms: { serviceUrl: 'https://www.example.com/terms', privacyUrl: 'https://www.example.com/privacy' },
    }
    const api = { ...createApi(), loginMethods: vi.fn(async () => initial), saveLoginMethods: vi.fn(async () => {}) }
    render(<LoginMethodsSettings api={api} data={initial} onChange={vi.fn()} onAccessError={vi.fn()} />)

    // 默认按真实生效状态预览：只有邮箱可用，不误导显示未配置的微信扫码/手机号/企业 SSO
    expect(screen.getByTestId('preview-availability-banner').textContent).toContain('微信扫码、手机号、企业 SSO')
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('邮箱登录')
    expect(screen.getByTestId('auth-preview-signin-card').textContent).not.toContain('微信扫码登录')

    // 点击「预览全部已勾选布局」可查看配齐后的预期全量卡片
    await user.click(screen.getByRole('button', { name: '预览全部已勾选布局' }))
    expect(screen.getByTestId('auth-preview-signin-card').textContent).toContain('微信扫码登录')
  })

  it('错误提示映射覆盖常见状态码与字段指针', () => {
    expect(authAppsError(new RequestError(400, '#/redirectUris'))).toContain('回调地址')
    expect(authAppsError(new RequestError(409, '#/clientId'))).toContain('Client ID')
    expect(authAppsError(new RequestError(404))).toContain('应用接入服务')
  })
})
