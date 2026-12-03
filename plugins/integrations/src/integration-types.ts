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
/** 登录页的两个入口：网页登录页与客户端。 */
export type LoginSurface = 'web' | 'desktop'
/** 某种方式此刻用不了的原因。 */
export type LoginMethodReason = 'wechat_not_configured' | 'delivery_not_bound' | 'cache_unavailable' | 'no_connector'
/** 默认企业域名对应的企业现在能不能用企业 SSO 登录。 */
export type DefaultDomainStatus = 'none' | 'ready' | 'unavailable' | 'no_connector'

export interface LoginMethodSetting { id: LoginMethodId; web: boolean; desktop: boolean }
export interface LoginMethodState extends LoginMethodSetting { available: boolean; reason: LoginMethodReason | null }
export interface LoginSsoSetting { defaultDomain: string | null; domainSuffix: string | null; searchEnabled: boolean }
export interface LoginTerms { serviceUrl: string | null; privacyUrl: string | null }
/** 读到的设置：顺序就是登录页上的顺序，每种方式带能不能用；`revision` 为 0 表示从没配过。 */
export interface LoginMethodSettings {
  revision: number; methods: LoginMethodState[]; sso: LoginSsoSetting & { defaultDomainStatus: DefaultDomainStatus }; terms: LoginTerms
}
/** 写入：整份替换，带读到时的修订号。 */
export interface LoginMethodSettingsInput { revision: number; methods: LoginMethodSetting[]; sso: LoginSsoSetting; terms: LoginTerms }

export interface IntegrationsApi {
  integrations(signal?: AbortSignal): Promise<Integrations>
  saveConnection(connection: Connection, revision: number, accessId?: string, secret?: string): Promise<void>
  saveTemplate(template: DeliveryTemplate, revision: number): Promise<void>
  bindTemplate(scene: Scene, templateId: string | null, revision: number): Promise<void>
  removeIntegration(section: 'connections' | 'templates', id: string, revision: number): Promise<void>
  loginMethods(signal?: AbortSignal): Promise<LoginMethodSettings>
  saveLoginMethods(input: LoginMethodSettingsInput): Promise<void>
}
export const kindNames: Record<ConnectionKind, string> = { aliyun: '阿里云', tencent: '腾讯云', smtp: 'SMTP' }
export const sceneNames: Record<Scene, string> = { 'sms-login': '手机号验证码登录', 'email-register': '注册邮箱验证', 'email-login': '邮箱验证码登录' }
export const connectionName = (c: Connection) => c.purpose ? c.name + ' · ' + c.purpose : c.name
export const loginMethodNames: Record<LoginMethodId, string> = { password: '账号密码', wechat: '微信扫码', sms: '手机号', email: '邮箱', sso: '企业 SSO' }
export const surfaceNames: Record<LoginSurface, string> = { web: '网页登录页', desktop: '客户端' }

export function previewMail(source: string) {
  return source.replace(/\{\{\s*\.(Token|Email|ExpiryMinutes)\s*\}\}/g, (_, key: string) =>
    ({ Token: '482619', Email: 'reader@example.com', ExpiryMinutes: '5' })[key]!)
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.integrationsApi': IntegrationsApi
  }
}
