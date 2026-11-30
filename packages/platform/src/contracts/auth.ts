import type { ComponentType, ReactNode } from 'react'

/** 身份服务返回的可用登录渠道开关。 */
export interface AuthLoginMethods {
  readonly registration: boolean
  readonly email: boolean
  readonly sms: boolean
  readonly wechat: boolean
}

/** 可选工作空间条目。 */
export interface AuthWorkspaceChoice {
  readonly key: string
  readonly membershipId: string | null
  readonly tenantId: string | null
  readonly tenantCode: string | null
  readonly tenantName: string | null
  readonly displayName: string
  readonly role: string
}

/**
 * 渠道插件登录成功后的推进结果。
 * 票据对象保持不透明（opaque），仅由认证流程内核持有与消费，插件不得持久化或读取其内容。
 */
export type AuthSignInOutcome<Ticket = unknown> =
  | { readonly kind: 'authenticated' }
  | { readonly kind: 'select'; readonly ticket: Ticket; readonly choices: readonly AuthWorkspaceChoice[] }
  | { readonly kind: 'change-password'; readonly ticket: Ticket }

/** 渠道位置：主标签页、下方次级入口按钮、内嵌面板（如企业 SSO）或独立入口（如注册）。 */
export type AuthChannelPlacement = 'tab' | 'secondary' | 'inline' | 'action'

/** 认证流程内核交给渠道插件视图的最小受限属性。 */
export interface AuthChannelViewProps {
  readonly clientId: string
  readonly methods: AuthLoginMethods | null
  readonly discoveryFailed: boolean
  readonly notice: unknown
  readonly returned: boolean
  readonly onAuthenticated: (outcome: AuthSignInOutcome) => void
  readonly onBack: () => void
  readonly onClearNotice: () => void
}

/** 一个可插拔登录渠道的 Cordis 注册描述符。 */
export interface AuthChannelDescriptor {
  readonly id: string
  readonly placement: AuthChannelPlacement
  readonly order: number
  /** 按当前语言返回标签文案（不提供固定字符串以支持中英热切）。 */
  readonly label: (t: (key: string) => string) => string
  /** 二级入口或独立页面的标题键（可选）。 */
  readonly title?: (t: (key: string) => string) => string
  /** 当渠道在服务端未开通时的提示文案（可选）。 */
  readonly unavailableMessage?: (t: (key: string) => string) => string
  /** 独立渲染时的页面宽度模式。 */
  readonly layoutWidth?: 'form' | 'wide' | 'focused'
  /** 按钮图标（可选）。 */
  readonly icon?: () => ReactNode
  /** 根据服务端能力判断该渠道当前是否可用。 */
  readonly available: (methods: AuthLoginMethods | null) => boolean
  /** 渠道视图组件。 */
  readonly View: ComponentType<AuthChannelViewProps>
}

/**
 * 认证页渠道注册服务：各登录方式（密码、短信/邮箱验证码、微信扫码、企业 SSO）通过 Cordis 插件向此服务注册。
 */
export interface JxAuthChannelsService {
  register(descriptor: AuthChannelDescriptor): () => void
  list(placement?: AuthChannelPlacement): readonly AuthChannelDescriptor[]
  get(id: string): AuthChannelDescriptor | undefined
  subscribe(listener: () => void): () => void
}
