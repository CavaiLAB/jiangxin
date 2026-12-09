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

/**
 * 微信扫码状态轮询结果。scanned 是「已经扫了、等手机上确认」：身份服务的契约里现在还没有这个状态，
 * 服务端返回这个状态时，登录卡片显示「扫码成功」，等待手机确认。
 */
export type AuthWechatStatus<Ticket = unknown> =
  | AuthSignInOutcome<Ticket>
  | { readonly kind: 'pending' }
  | { readonly kind: 'scanned' }
  | { readonly kind: 'expired' }

/** 单点登录连接器条目。 */
export interface AuthConnector {
  readonly id: string
  readonly displayName: string
}

/** 按名称搜到的企业。domain 是企业域名，也就是租户代码。 */
export interface AuthEnterprise {
  readonly name: string
  readonly domain: string
}

/** 身份服务登录方式目录里的编号：微信扫码、手机号、邮箱、企业 SSO、账号密码。 */
export type AuthMethodId = 'wechat' | 'sms' | 'email' | 'sso' | 'password'

/** 网页首屏优先选已开放的微信。旧目录只有开关，缺少显式顺序时保留账号密码回退。 */
export function defaultWebLoginMethod(methods: readonly AuthMethodId[], legacyDirectory = false): AuthMethodId | undefined {
  if (methods.includes('wechat')) return 'wechat'
  if (legacyDirectory && methods.includes('password')) return 'password'
  return methods[0]
}

/** 企业 SSO 的设置：默认企业域名（租户代码）、只用于显示的域名后缀、能不能按企业名称搜索、关联企业邮箱域名。 */
export interface AuthSsoSettings {
  readonly defaultDomain: string | null
  readonly domainSuffix: string | null
  readonly searchEnabled: boolean
  readonly emailDomains?: readonly string[]
}

/** 邮箱验证码登录的企业后缀限制策略。 */
export interface AuthEmailPolicy {
  readonly enterpriseOnly: boolean
  readonly allowedDomains: readonly string[]
}

/** 当前公司的公开企业品牌摘要（不含内部联系人信息）。 */
export interface AuthEnterpriseBranding {
  readonly name: string
  readonly shortName: string
  readonly code: string | null
  readonly logoDataUrl: string | null
  readonly portalTitle: string
  readonly welcomeMessage: string | null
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
  /** 按企业名称搜索开通了企业 SSO 的企业（关键词至少 2 个字）。搜索没开时身份服务回 404，这里照样抛出。 */
  searchEnterprises(query: string, signal?: AbortSignal): Promise<AuthEnterprise[]>
}

/**
 * 客户端紧凑登录卡片中，认证内核提供给渠道视图的界面元素。
 * 卡片外壳、品牌行、「其他登录方式」一排、协议与勾选框都由内核画好，渠道视图只决定放在自己版式的哪里。
 */
export interface AuthCompactProps {
  /** 这一个就是本机记住的上次登录成功用的方式：标「上次登录」。 */
  readonly lastUsed: boolean
  /** 品牌行：标志加产品名（扫码页用）。 */
  readonly brand: ReactNode
  /**
   * 表单页的头：左边返回键（回到缺省显示的那一个，缺省那一个自己没有）、居中的标题，上次登录的那一个在标题旁带标。
   * 换到这一页时焦点移到标题上。
   */
  readonly header: (title: string) => ReactNode
  /**
   * 「其他登录方式」那一排，不含当前这一个：large 给扫码页，small 放在表单页底部；note 是那一排下面的一行说明。
   * 没有别的方式时只剩说明。
   */
  readonly otherMethods: (options: { readonly size: 'large' | 'small'; readonly note?: ReactNode }) => ReactNode
  /** 扫码页底部的一行「登录即表示已阅读并同意……」；没配协议时为 null。 */
  readonly terms: ReactNode
  /** 表单页主按钮下面的协议勾选框；没配协议时为 null。 */
  readonly agreement: ReactNode
  /** 勾上了协议，或者没配协议：表单页的主按钮要它为 true 才能点。 */
  readonly accepted: boolean
  /** 企业 SSO 的设置。 */
  readonly sso: AuthSsoSettings
  /** 嵌入式弹窗的「在浏览器中登录」链接。系统浏览器中的卡片传 null。 */
  readonly browserLink: ReactNode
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
  /** Web、桌面和弹窗登录卡片提供的共用控件。独立注册等完整页面传 null。 */
  readonly compact: AuthCompactProps | null
  /** 邮箱验证码登录的企业后缀白名单策略（不限制时为 null）。 */
  readonly emailPolicy?: AuthEmailPolicy | null
  /** 企业 SSO 关联的企业邮箱后缀列表，用于在邮箱登录识别企业邮箱后一键引导至 SSO。 */
  readonly ssoEmailDomains?: readonly string[]
  /** 检测到 SSO 关联企业邮箱时，一键切换到企业单点登录。 */
  readonly onSwitchToSso?: (() => void) | null
  /** 网页端单点登录面板预填的默认企业标识。 */
  readonly ssoDefaultDomain?: string | null
  /** 网页端从邮箱智能分流切回时自动展开单点登录面板的递增信号。 */
  readonly ssoOpenSignal?: number
}

/** 紧凑排版里渠道的登记：在「其他登录方式」一排里叫什么、用什么图标。 */
export interface AuthChannelCompact {
  readonly label: (t: AuthTranslate) => string
  readonly icon: () => ReactNode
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
  /**
   * 这个渠道是登录方式目录里的哪一种。目录给了 methods（后台配的登录方式与顺序）时，网页登录页和紧凑排版都只显示
   * 其中有的、按它排先后；不对应登录方式的渠道（比如注册）不填，照旧显示。
   */
  readonly method?: AuthMethodId
  /** 渠道视图组件。 */
  readonly View: ComponentType<AuthChannelViewProps>
  /** 紧凑排版里的登记；不登记或没填 method 的渠道不出现在紧凑排版里。 */
  readonly compact?: AuthChannelCompact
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
