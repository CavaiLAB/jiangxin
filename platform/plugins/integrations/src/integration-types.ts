import type {} from '@deepseek-ai/cordis'

export type IntegrationTab = 'providers' | 'sms' | 'email'
export type ConnectionKind = 'aliyun' | 'tencent' | 'smtp'
export type Channel = 'sms' | 'email'
export type Scene = 'sms-login' | 'email-login' | 'email-register'

export interface Connection {
  id: string; name: string; kind: ConnectionKind; usage: Channel | 'other'; purpose: string
  host?: string | null; port: number; security?: string | null; sender?: string | null; username?: string | null
  fromDeployment?: boolean
}
export interface DeliveryTemplate {
  id: string; name: string; channel: Channel; connectionId: string | null
  subject?: string | null; html?: string | null; text?: string | null
  sign?: string | null; templateCode?: string | null; tokenParameter?: string | null; minutesParameter?: string | null
  appId?: string | null; region?: string | null; parameterOrder?: string | null
}
export interface Integrations {
  revision: number; connections: Connection[]; templates: DeliveryTemplate[]; routes: Record<Scene, string | null>
}
/** 登录方式（Kun 身份服务的平台级设置，运营接口 `/api/integrations/login-methods`）。 */
export type LoginMethodId = 'password' | 'wechat' | 'sms' | 'email' | 'sso'
/** 登录页的两个入口：管理端（网页控制台）与客户端（员工工作区）。 */
export type LoginSurface = 'web' | 'desktop'
/** 某种方式此刻用不了的原因。 */
export type LoginMethodReason = 'wechat_not_configured' | 'delivery_not_bound' | 'cache_unavailable' | 'no_connector'
/** 默认企业域名对应的企业现在能不能用企业 SSO 登录。 */
export type DefaultDomainStatus = 'none' | 'ready' | 'unavailable' | 'no_connector'
export type WechatEnvVersion = 'release' | 'trial' | 'develop'

export interface LoginMethodSetting { id: LoginMethodId; web: boolean; desktop: boolean }
export interface LoginMethodState extends LoginMethodSetting { available: boolean; reason: LoginMethodReason | null }
export interface LoginSsoSetting {
  defaultDomain: string | null
  domainSuffix: string | null
  searchEnabled: boolean
  emailDomains?: string[]
}
export interface LoginEmailPolicy {
  enterpriseOnly: boolean
  allowedDomains: string[]
}
export interface LoginWechatState {
  enabled: boolean
  appId: string | null
  hasAppSecret: boolean
  supportsSecretRef?: boolean
  environmentVersion: WechatEnvVersion
  quickLoginEnabled: boolean
  fromDeployment: boolean
}
export interface LoginWechatSettingInput {
  enabled: boolean
  appId: string | null
  appSecret?: string | null
  appSecretRef?: string | null
  clearAppSecret?: boolean
  environmentVersion?: WechatEnvVersion
  quickLoginEnabled: boolean
}
export interface LoginTerms { serviceUrl: string | null; privacyUrl: string | null }
export interface LoginRegistrationState {
  enabled: boolean
  available: boolean
  reason: 'delivery_not_bound' | 'cache_unavailable' | null
}
/** 读到的设置：顺序就是登录页上的顺序，每种方式带能不能用；`revision` 为 0 表示从没配过。 */
export interface LoginMethodSettings {
  revision: number
  methods: LoginMethodState[]
  sso: LoginSsoSetting & { defaultDomainStatus: DefaultDomainStatus; emailDomains?: string[] }
  terms: LoginTerms
  email?: LoginEmailPolicy
  wechat?: LoginWechatState
  registration?: LoginRegistrationState
}
/** 写入：整份替换，带读到时的修订号。 */
export interface LoginMethodSettingsInput {
  revision: number
  methods: LoginMethodSetting[]
  sso: LoginSsoSetting
  terms: LoginTerms
  email?: LoginEmailPolicy
  wechat?: LoginWechatSettingInput
  registrationEnabled?: boolean
}

/** 当前公司的企业信息档案（运营接口 `/api/integrations/enterprise`）。 */
export interface EnterpriseProfile {
  revision: number
  configured: boolean
  name: string
  shortName: string
  code: string | null
  industry: string | null
  logoDataUrl: string | null
  contactName: string
  contactPhone: string
  contactEmail: string
  portalTitle: string
  welcomeMessage: string | null
  updatedAt: string | null
}

export interface EnterpriseProfileInput {
  revision: number
  name: string
  shortName: string
  code: string | null
  industry: string | null
  logoDataUrl: string | null
  contactName: string
  contactPhone: string
  contactEmail: string
  portalTitle: string
  welcomeMessage: string | null
}

export interface TestEmailInput {
  recipient: string
  connectionId?: string
  connection?: Connection
  secret?: string
  templateId?: string
  subject?: string
  html?: string
  text?: string
}

export interface TestEmailResult {
  ok: boolean
  code?: string | null
  error?: string | null
}

export type OidcAppKind = 'web' | 'spa' | 'native'
export type OidcAudienceMode = 'b2b' | 'consumer'

export interface OidcEndpointsView {
  discovery: string
  jwks: string
  authorize: string
  token: string
  userinfo: string
  revocation: string
  endSession: string
}

export interface BuiltInOidcClient {
  clientId: string
  displayName: string
  clientType: string
  deviceType: string
  redirectUris: string[]
}

export interface OidcApplication {
  clientId: string
  displayName: string
  appKind: OidcAppKind
  audienceMode: OidcAudienceMode
  allowedMethods: LoginMethodId[]
  redirectUris: string[]
  postLogoutRedirectUris: string[]
  allowedOrigins: string[]
  scopes: string[]
  resource: string
  secretHint: string | null
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export interface OidcApplicationsOverview {
  issuer: string
  endpoints: OidcEndpointsView
  builtIn: BuiltInOidcClient[]
  applications: OidcApplication[]
}

export interface CreateOidcApplicationInput {
  name: string
  appKind: OidcAppKind
  audienceMode: OidcAudienceMode
  clientId?: string | null
  redirectUris: string[]
  postLogoutRedirectUris?: string[]
  allowedMethods: LoginMethodId[]
}

export interface UpdateOidcApplicationInput {
  name?: string
  audienceMode?: OidcAudienceMode
  redirectUris?: string[]
  postLogoutRedirectUris?: string[]
  allowedMethods?: LoginMethodId[]
  enabled?: boolean
}

export interface OidcApplicationSecretResult {
  application: OidcApplication
  clientSecret: string | null
}

export type ScheduleDefaultView = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay'
export type SingleLoginMode = 'single' | 'concurrent'
export type LockoutStrategyMode = 'lock' | 'delay'
export type CaptchaTriggerMode = 'after_failures' | 'always'

export interface SystemBasicParams {
  systemName: string
  systemVersion: string
  copyright: string
  companyAddress: string | null
  systemDescription: string | null
  standingSwitch: boolean
  orgLevel: number
  positionLevel: number
  defaultPositionName: string
}

export interface SystemScheduleSettings {
  defaultView: ScheduleDefaultView
  showLunarCalendar: boolean
  firstDay: 0 | 1 | 2 | 3 | 4 | 5 | 6
  defaultDurationMinutes: 30 | 60 | 90 | 120 | 180
}

export interface SystemLogSettings {
  recordOperateLog: boolean
  recordErrorLog: boolean
  autoCleanEnabled: boolean
  cleanPeriodDays: 7 | 15 | 30 | 90 | 180
}

export interface SystemLoginPolicy {
  singleLoginMode: SingleLoginMode
  maxConcurrentSessions: number
  sessionTimeoutMinutes: number
  maxFailedAttempts: number
  lockoutMode: LockoutStrategyMode
  lockoutMinutes: number
  enableCaptcha: boolean
  captchaTrigger: CaptchaTriggerMode
  captchaLength: number
  lastLoginPromptEnabled: boolean
  ipWhitelistEnabled: boolean
  ipWhitelist: string[]
}

export interface SystemPasswordPolicy {
  periodicUpdateEnabled: boolean
  updateCycleDays: number
  remindAdvanceDays: number
  strengthLimitEnabled: boolean
  minLengthEnabled: boolean
  minLength: number
  requireDigit: boolean
  requireLowercase: boolean
  requireUppercase: boolean
  requireSymbol: boolean
  disallowOldPasswords: boolean
  oldPasswordCount: number
  forceChangeInitialPassword: boolean
  newUserDefaultPassword: string
}

export interface SystemSettings {
  revision: number
  basic: SystemBasicParams
  schedule: SystemScheduleSettings
  log: SystemLogSettings
  loginPolicy: SystemLoginPolicy
  passwordPolicy: SystemPasswordPolicy
  updatedAt: string | null
}

export interface SystemSettingsInput {
  revision: number
  basic: SystemBasicParams
  schedule: SystemScheduleSettings
  log: SystemLogSettings
  loginPolicy: SystemLoginPolicy
  passwordPolicy: SystemPasswordPolicy
}

export const defaultSystemSettings: SystemSettings = {
  revision: 0,
  basic: {
    systemName: '匠心工业平台',
    systemVersion: 'v1.0.0',
    copyright: '© 2026 匠心工业平台',
    companyAddress: null,
    systemDescription: null,
    standingSwitch: true,
    orgLevel: 9,
    positionLevel: 9,
    defaultPositionName: '员工',
  },
  schedule: {
    defaultView: 'dayGridMonth',
    showLunarCalendar: true,
    firstDay: 1,
    defaultDurationMinutes: 60,
  },
  log: {
    recordOperateLog: true,
    recordErrorLog: true,
    autoCleanEnabled: false,
    cleanPeriodDays: 30,
  },
  loginPolicy: {
    singleLoginMode: 'concurrent',
    maxConcurrentSessions: 5,
    sessionTimeoutMinutes: 480,
    maxFailedAttempts: 5,
    lockoutMode: 'lock',
    lockoutMinutes: 15,
    enableCaptcha: false,
    captchaTrigger: 'after_failures',
    captchaLength: 4,
    lastLoginPromptEnabled: false,
    ipWhitelistEnabled: false,
    ipWhitelist: [],
  },
  passwordPolicy: {
    periodicUpdateEnabled: false,
    updateCycleDays: 90,
    remindAdvanceDays: 7,
    strengthLimitEnabled: true,
    minLengthEnabled: true,
    minLength: 8,
    requireDigit: true,
    requireLowercase: true,
    requireUppercase: false,
    requireSymbol: false,
    disallowOldPasswords: true,
    oldPasswordCount: 5,
    forceChangeInitialPassword: true,
    newUserDefaultPassword: 'Jx@123456',
  },
  updatedAt: null,
}

import type { VaultApi } from '@jx/vault/shared'
export interface IntegrationsApi extends VaultApi {
  integrations(signal?: AbortSignal): Promise<Integrations>
  saveConnection(connection: Connection, revision: number, accessId?: string, secret?: string): Promise<void>
  saveTemplate(template: DeliveryTemplate, revision: number): Promise<void>
  bindTemplate(scene: Scene, templateId: string | null, revision: number): Promise<void>
  removeIntegration(section: 'connections' | 'templates', id: string, revision: number): Promise<void>
  testEmail?(input: TestEmailInput): Promise<TestEmailResult>
  loginMethods(signal?: AbortSignal): Promise<LoginMethodSettings>
  saveLoginMethods(input: LoginMethodSettingsInput): Promise<void>
  enterprise?(signal?: AbortSignal): Promise<EnterpriseProfile>
  saveEnterprise?(input: EnterpriseProfileInput): Promise<void>
  systemSettings?(signal?: AbortSignal): Promise<SystemSettings>
  saveSystemSettings?(input: SystemSettingsInput): Promise<void>
  applications?(signal?: AbortSignal): Promise<OidcApplicationsOverview>
  createApplication?(input: CreateOidcApplicationInput): Promise<OidcApplicationSecretResult>
  updateApplication?(clientId: string, input: UpdateOidcApplicationInput): Promise<OidcApplication>
  rotateApplicationSecret?(clientId: string): Promise<OidcApplicationSecretResult>
  deleteApplication?(clientId: string): Promise<void>
}
export const kindNames: Record<ConnectionKind, string> = { aliyun: '阿里云', tencent: '腾讯云', smtp: 'SMTP' }
export const sceneNames: Record<Scene, string> = { 'sms-login': '手机号验证码登录', 'email-register': '注册邮箱验证', 'email-login': '邮箱验证码登录' }
export const connectionName = (c: Connection) => c.purpose ? c.name + ' · ' + c.purpose : c.name
export const loginMethodNames: Record<LoginMethodId, string> = { password: '账号密码', wechat: '微信扫码', sms: '手机号', email: '邮箱', sso: '企业 SSO' }
export const surfaceNames: Record<LoginSurface, string> = { web: '管理端（控制台）', desktop: '客户端（工作区）' }

export function previewMail(source: string) {
  return source.replace(/\{\{\s*\.(Token|Email|ExpiryMinutes)\s*\}\}/g, (_, key: string) =>
    ({ Token: '482619', Email: 'reader@example.com', ExpiryMinutes: '5' })[key]!)
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.integrationsApi': IntegrationsApi
  }
}
