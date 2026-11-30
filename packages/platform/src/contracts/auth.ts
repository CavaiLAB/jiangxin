import type { ComponentType, ReactNode } from 'react'

/** 认证页多语言翻译函数。 */
export type AuthTranslate = (key: string, values?: Record<string, string | number>) => string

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
  readonly platform: boolean
  readonly tenantAdmin: boolean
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

/** 认证流程内核为渠道插件解析好的结构化错误特征（不暴露内部实现类）。 */
export interface AuthChannelErrorInfo {
  readonly isApiError: boolean
  readonly isAbort: boolean
  readonly status: number | null
  readonly code: string | null
  readonly retryAfterSeconds: number | null
  readonly shouldClearPassword: boolean
}

/** 验证码发送后的挑战摘要。 */
export interface AuthCodeChallenge {
  readonly id: string
  readonly expiresIn: number
  readonly retryAfter: number
}

/** 微信扫码挑战摘要（仅包含已校验的内存位图）。 */
export interface AuthWechatChallenge {
  readonly id: string
  readonly image: Blob
  readonly expiresIn: number
}

/** 微信扫码状态轮询结果。 */
export type AuthWechatStatus<Ticket = unknown> =
  | AuthSignInOutcome<Ticket>
  | { readonly kind: 'pending' }
  | { readonly kind: 'expired' }

/** 单点登录连接器条目。 */
export interface AuthConnector {
  readonly id: string
  readonly displayName: string
}

/**
 * 认证流程内核授予渠道插件的最小受限接口：
 *   - 自动绑定当前授权请求的 clientId 与 returnUrl，渠道插件拿不到也不改写 returnUrl；
 *   - 发起外部 SSO 跳转由内核校验上游地址并执行顶层导航；
 *   - 不暴露 select、changePassword 或 LoginTicket 消费接口。
 */
export interface AuthChannelApi {
  loginWithPassword(input: { identifier: string; password: string }, signal?: AbortSignal): Promise<AuthSignInOutcome>
  requestCode(input: { identifier: string; channel: 'email' | 'sms'; purpose: 'login' | 'register' }, signal?: AbortSignal): Promise<AuthCodeChallenge>
  loginWithCode(input: { identifier: string; channel: 'email' | 'sms'; challengeId: string; code: string }, signal?: AbortSignal): Promise<AuthSignInOutcome>
  registerWithCode(input: { email: string; username: string; password: string; challengeId: string; code: string }, signal?: AbortSignal): Promise<void>
  startWechat(signal?: AbortSignal): Promise<AuthWechatChallenge>
  pollWechat(input: { challengeId: string }, signal?: AbortSignal): Promise<AuthWechatStatus>
  listConnectors(tenant: string | null, signal?: AbortSignal): Promise<AuthConnector[]>
  /**
   * 发起单点登录：内核取上游地址、校验后顶层跳转。signal 可选；取消以后（不管请求还在途、还是已经返回）内核不再跳转，
   * Promise 以 AbortError 拒绝。渠道插件在卸载时取消，免得换了视图以后还被拉走。
   */
  beginConnector(input: { connectorId: string; tenant: string }, signal?: AbortSignal): Promise<void>
}

/** 认证流程内核交给渠道插件视图的最小受限属性。 */
export interface AuthChannelViewProps {
  readonly clientId: string
  readonly methods: AuthLoginMethods | null
  readonly discoveryFailed: boolean
  readonly notice: unknown
  readonly returned: boolean
  readonly t: AuthTranslate
  readonly setDocumentTitle: (key: string) => void
  readonly describeError: (error: unknown) => string
  readonly inspectError: (error: unknown) => AuthChannelErrorInfo
  readonly api: AuthChannelApi
  readonly onAuthenticated: (outcome: AuthSignInOutcome) => void
  readonly onNotice: (error: unknown) => void
  readonly onBack: () => void
  readonly onClearNotice: () => void
}

/** 一个可插拔登录渠道的 Cordis 注册描述符。 */
export interface AuthChannelDescriptor {
  readonly id: string
  readonly placement: AuthChannelPlacement
  readonly order: number
  /** 按当前语言返回标签文案（不提供固定字符串以支持中英热切）。 */
  readonly label: (t: AuthTranslate) => string
  /** 独立入口按钮前的引导语（如「还没有匠心账号？」）。 */
  readonly prompt?: (t: AuthTranslate) => string
  /** 渠道不可用页的标题文案键（可选）。 */
  readonly titleKey?: string
  /** 渠道不可用页的说明文案键（可选）。 */
  readonly unavailableKey?: string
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
