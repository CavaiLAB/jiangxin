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
export const kindNames: Record<ConnectionKind, string> = { aliyun: '阿里云', tencent: '腾讯云', smtp: 'SMTP' }
export const sceneNames: Record<Scene, string> = { 'sms-login': '手机号验证码登录', 'email-register': '注册邮箱验证', 'email-login': '邮箱验证码登录' }
export const connectionName = (c: Connection) => c.purpose ? c.name + ' · ' + c.purpose : c.name

export function previewMail(source: string) {
  return source.replace(/\{\{\s*\.(Token|Email|ExpiryMinutes)\s*\}\}/g, (_, key: string) =>
    ({ Token: '482619', Email: 'reader@example.com', ExpiryMinutes: '5' })[key]!)
}
