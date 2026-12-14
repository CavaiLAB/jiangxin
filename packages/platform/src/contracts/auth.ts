import type { ComponentType, ReactNode } from 'react'

/** 认证页多语言翻译函数。 */
export type AuthTranslate = (key: string, values?: Record<string, string | number>) => string

/** 身份服务返回的可用登录渠道开关。 */
export interface AuthLoginMethods {
  readonly registration: boolean
  readonly email: boolean
  readonly sms: boolean
  readonly wechat: boolean
  readonly password?: boolean
  readonly sso?: boolean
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
  /** 配对的 Kun 后端身份渠道插件组件 ID（如 kun.identity.auth.email）。 */
  readonly kunPluginId?: string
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

// ─────────────── 登录初始化插件（底座 + 单机/集群形态插件）与登录界面插件契约 ───────────────

/** 首次安装引导的访问状态。 */
export type AuthSetupAccessState = 'local' | 'key' | 'installer' | 'complete'

/** 服务端返回的首次安装状态与已挂载初始化形态/渠道插件清单。 */
export interface AuthSetupStatus {
  readonly state: AuthSetupAccessState
  readonly databaseConfigured?: boolean
  readonly defaultProfile?: string
  readonly defaultDataDirectory?: string
  readonly profiles?: readonly string[]
  readonly channels?: readonly AuthMethodId[]
}

/** PostgreSQL 数据库连接配置。 */
export interface SetupPostgresConfig {
  readonly host: string
  readonly port: number
  readonly database: string
  readonly username: string
  readonly password: string
  readonly sslMode: 'disable' | 'prefer' | 'require'
}

/** Redis 缓存连接配置。 */
export interface SetupRedisConfig {
  readonly enabled: boolean
  readonly host: string
  readonly port: number
  readonly password?: string
  readonly database?: number
  readonly useTls?: boolean
}

/** S3 / RustFS 对象存储配置（集群插件使用）。 */
export interface SetupObjectStorageConfig {
  readonly provider: 's3' | 'rustfs'
  readonly endpointUrl: string
  readonly region: string
  readonly bucket: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly forcePathStyle: boolean
}

/** 站点与企业基础配置。 */
export interface SetupSiteConfig {
  readonly systemName: string
  readonly enterpriseName?: string
  readonly publicOrigin?: string
  readonly dataDirectory?: string
}

/** 集群网络与 K3s 接入配置（集群插件使用）。 */
export interface SetupClusterConfig {
  readonly issuerUrl: string
  readonly trustedProxyCidrs: readonly string[]
  readonly k3sEnabled: boolean
  readonly k3sApiServerUrl?: string
  readonly k3sNamespace?: string
}

/** 初始化形态插件汇总提交的基础设施与部署配置。 */
export interface BootstrapSetupConfig {
  readonly profile: string
  readonly postgres?: SetupPostgresConfig
  readonly redis?: SetupRedisConfig
  readonly storage?: SetupObjectStorageConfig
  readonly site?: SetupSiteConfig
  readonly cluster?: SetupClusterConfig
}

/** 初始化向导实时连通性探测目标。 */
export type SetupConnectionProbeTarget = 'postgres' | 'redis' | 'storage' | 'k3s'

export interface SetupConnectionProbeInput {
  readonly target: SetupConnectionProbeTarget
  readonly setupKey?: string
  readonly postgres?: SetupPostgresConfig
  readonly redis?: SetupRedisConfig
  readonly storage?: SetupObjectStorageConfig
  readonly k3sApiServerUrl?: string
}

export interface SetupConnectionProbeResult {
  readonly ok: boolean
  readonly target: SetupConnectionProbeTarget
  readonly latencyMs: number
  readonly detail: string
}

/** 服务端目录选择器条目与快捷位置。 */
export interface SetupDirectoryPreset {
  readonly label: string
  readonly path: string
}

export interface SetupDirectoryEntry {
  readonly name: string
  readonly path: string
}

export interface SetupDirectoriesInput {
  readonly path?: string
  readonly createName?: string
  readonly setupKey?: string
}

export interface SetupDirectoriesResult {
  readonly current: string
  readonly parent: string | null
  readonly breadcrumbs?: readonly SetupDirectoryEntry[]
  readonly defaultDataDirectory?: string
  readonly presets: readonly SetupDirectoryPreset[]
  readonly directories: readonly SetupDirectoryEntry[]
}

export interface CreateFirstOperatorPayload {
  readonly username: string
  readonly password: string
  readonly setupKey?: string
  readonly bootstrap?: BootstrapSetupConfig
}

/** 宿主提供给登录初始化向导插件的受限接口。 */
export interface AuthSetupApi {
  readStatus(signal?: AbortSignal): Promise<AuthSetupStatus>
  probeConnection?(input: SetupConnectionProbeInput, signal?: AbortSignal): Promise<SetupConnectionProbeResult>
  browseDirectories?(input: SetupDirectoriesInput, signal?: AbortSignal): Promise<SetupDirectoriesResult>
  initialize(input: CreateFirstOperatorPayload, signal?: AbortSignal): Promise<void>
}

/** 初始化形态插件（单机插件 / 集群插件）视图收到的属性。 */
export interface AuthSetupProfileViewProps {
  readonly value: BootstrapSetupConfig
  readonly onChange: (next: BootstrapSetupConfig) => void
  readonly disabled: boolean
  readonly databaseConfigured: boolean
  readonly t: AuthTranslate
  readonly onProbe?: (input: Omit<SetupConnectionProbeInput, 'setupKey'>) => Promise<SetupConnectionProbeResult>
  readonly onBrowseDirectories?: (input: Omit<SetupDirectoriesInput, 'setupKey'>, signal?: AbortSignal) => Promise<SetupDirectoriesResult>
}

/** 单机 / 集群等可插拔登录初始化形态插件描述符。 */
export interface AuthSetupProfileDescriptor {
  readonly id: string
  readonly order: number
  /** 配对的 Kun 后端初始化形态组件 ID（如 kun.identity.setup.standalone）。 */
  readonly kunPluginId: string
  readonly label: (t: AuthTranslate) => string
  readonly summary: (t: AuthTranslate) => string
  readonly createInitialConfig: () => BootstrapSetupConfig
  /** 校验当前形态必填项；通过返回 null，否则返回中文/多语言错误提示。 */
  readonly validate: (config: BootstrapSetupConfig, t: AuthTranslate) => string | null
  readonly View: ComponentType<AuthSetupProfileViewProps>
}

export interface JxAuthSetupProfilesService {
  register(descriptor: AuthSetupProfileDescriptor): () => void
  list(): readonly AuthSetupProfileDescriptor[]
  get(id: string): AuthSetupProfileDescriptor | undefined
  subscribe(listener: () => void): () => void
}

/** 登录初始化向导插件视图属性（同时兼容 /login/setup 独立页与 /admin 内嵌首次引导）。 */
export interface AuthSetupSurfaceProps {
  readonly api: AuthSetupApi
  readonly locale?: 'zh-CN' | 'en-US'
  /** /login/setup 授权请求携带的回跳登录页地址；存在时展示「前往账号登录」按钮并在已初始化时自动跳转。 */
  readonly loginRedirectUrl?: string | null
  readonly onNavigateLogin?: (url: string) => void
  /** /admin 内嵌模式下初始化完成后的原地回调。 */
  readonly onCompleted?: () => void
}

export interface AuthSetupSurfaceDescriptor {
  readonly id: string
  readonly kunPluginId: string
  readonly View: ComponentType<AuthSetupSurfaceProps>
}

export interface JxAuthSetupService {
  register(descriptor: AuthSetupSurfaceDescriptor): () => void
  current(): AuthSetupSurfaceDescriptor | undefined
  subscribe(listener: () => void): () => void
}

/** 登录界面插件统一数据结构：供 /login（授权卡片与紧凑卡片）与 /admin（分栏控制台登录门禁）共同消费。 */
export interface AuthTermsLinks {
  readonly serviceUrl: string | null
  readonly privacyUrl: string | null
}

export interface AuthApplicationBranding {
  readonly clientId: string
  readonly name: string
  readonly appKind: 'web' | 'spa' | 'native'
  readonly audienceMode: 'b2b' | 'consumer'
}

export interface AuthLoginDirectory {
  readonly flags: AuthLoginMethods
  readonly methods: readonly AuthMethodId[] | null
  readonly sso: AuthSsoSettings
  readonly terms: AuthTermsLinks
  readonly emailPolicy?: AuthEmailPolicy | null
  readonly enterprise?: AuthEnterpriseBranding | null
  readonly application?: AuthApplicationBranding | null
}

export interface AuthAuthorizeEntry {
  readonly returnUrl: string
  readonly clientId: string
  readonly compact: false | 'desktop' | 'popup'
}

/** 宿主授予登录界面插件的身份接口适配器。 */
export interface AuthLoginHostApi {
  loginDirectory(clientId: string, signal?: AbortSignal): Promise<AuthLoginDirectory>
  login(input: { clientId: string; identifier: string; password: string }, signal?: AbortSignal): Promise<AuthSignInOutcome>
  requestCode(input: { clientId: string; identifier: string; channel: 'email' | 'sms'; purpose: 'login' | 'register' }, signal?: AbortSignal): Promise<AuthCodeChallenge>
  loginWithCode(input: { clientId: string; identifier: string; channel: 'email' | 'sms'; challengeId: string; code: string }, signal?: AbortSignal): Promise<AuthSignInOutcome>
  register(input: { clientId: string; email: string; username: string; password: string; challengeId: string; code: string }, signal?: AbortSignal): Promise<void>
  startWechat(clientId: string, signal?: AbortSignal): Promise<AuthWechatChallenge>
  pollWechat(input: { clientId: string; challengeId: string }, signal?: AbortSignal): Promise<AuthWechatStatus>
  listConnectors(tenant: string | null, signal?: AbortSignal): Promise<AuthConnector[]>
  beginConnector?(input: { connectorId: string; clientId: string; tenant: string; returnUrl: string }, signal?: AbortSignal): Promise<string>
  searchEnterprises(query: string, signal?: AbortSignal): Promise<AuthEnterprise[]>
  select<Ticket = unknown>(input: { ticket: Ticket; membershipId: string | null }, signal?: AbortSignal): Promise<AuthSignInOutcome<Ticket>>
  changePassword<Ticket = unknown>(input: { ticket: Ticket; newPassword: string }, signal?: AbortSignal): Promise<AuthSignInOutcome<Ticket>>
}

/** /login 卡片式登录界面属性。 */
export interface AuthCardLoginProps {
  readonly entry: AuthAuthorizeEntry
  readonly api: AuthLoginHostApi
  readonly channelApi: AuthChannelApi
  readonly onAuthenticated: (result: AuthSignInOutcome) => void
  readonly onNotice: (error: unknown) => void
  readonly onClearNotice: () => void
  readonly returned: boolean
  readonly notice: unknown
  /** 嵌入式弹窗切换到系统浏览器的跳转链接（由宿主按 entry 规则生成）。 */
  readonly browserLoginUrl?: string | null
  /** 可选插槽：在非弹窗网页登录卡片下方附加企业开户等宿主链接。 */
  readonly footerExtra?: ReactNode
}

/** /admin 分栏式控制台登录界面属性。 */
export interface AuthConsoleLoginProps {
  readonly api: AuthLoginHostApi
  readonly clientId?: string
  readonly locale?: 'zh-CN' | 'en-US'
  readonly justInitialized?: boolean
  readonly onDismissInitialized?: () => void
  readonly onAuthenticated: () => void
  readonly onBeginSsoRedirect?: () => void
}

export interface AuthLoginSurfaceDescriptor {
  readonly id: string
  readonly kunPluginId: string
  readonly CardView: ComponentType<AuthCardLoginProps>
  readonly ConsoleView: ComponentType<AuthConsoleLoginProps>
}

export interface JxAuthLoginService {
  register(descriptor: AuthLoginSurfaceDescriptor): () => void
  current(): AuthLoginSurfaceDescriptor | undefined
  subscribe(listener: () => void): () => void
}

/** 前后端成套认证与初始化组合包（Bundle）清单描述。 */
export interface AuthPluginBundleDescriptor {
  readonly id: string
  readonly name: string
  /** 配对的 Kun 后端组合包 ID（如 kun.bundle.auth-standalone / kun.bundle.auth-cluster）。 */
  readonly kunBundleId: string
  /** 该组合包对应的 Kun 后端组件 ID 列表。 */
  readonly kunPlugins: readonly string[]
  /** 该组合包包含的前端 Cordis 插件包名列表。 */
  readonly frontendPackages: readonly string[]
}

/** 解析 PostgreSQL URI（postgresql://...）或键值连接串（Host=...;Port=...;Database=...）。 */
export function parsePostgresConnectionString(raw: string): Partial<SetupPostgresConfig> | null {
  const text = raw.trim()
  if (!text) return null

  if (/^postgres(?:ql)?:\/\//i.test(text)) {
    try {
      const normalized = 'http://' + text.replace(/^postgres(?:ql)?:\/\//i, '')
      const url = new URL(normalized)
      if (!url.hostname) return null
      const dbSegment = url.pathname.replace(/^\/+/, '')
      const sslParam = (url.searchParams.get('sslmode') ?? url.searchParams.get('ssl') ?? '').toLowerCase()
      const sslMode: SetupPostgresConfig['sslMode'] | undefined =
        sslParam === 'disable' || sslParam === 'false'
          ? 'disable'
          : sslParam === 'require' || sslParam === 'verify-ca' || sslParam === 'verify-full' || sslParam === 'true'
            ? 'require'
            : sslParam === 'prefer'
              ? 'prefer'
              : undefined
      const port = url.port ? Number(url.port) : 5432
      return {
        host: url.hostname,
        ...(Number.isInteger(port) && port >= 1 && port <= 65535 ? { port } : {}),
        ...(dbSegment ? { database: decodeURIComponent(dbSegment) } : {}),
        ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
        ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
        ...(sslMode ? { sslMode } : {}),
      }
    } catch {
      return null
    }
  }

  if (text.includes('=') && (text.includes(';') || /^(?:host|server)\s*=/i.test(text))) {
    const out: {
      host?: string
      port?: number
      database?: string
      username?: string
      password?: string
      sslMode?: SetupPostgresConfig['sslMode']
    } = {}
    for (const part of text.split(';')) {
      const eq = part.indexOf('=')
      if (eq <= 0) continue
      const key = part.slice(0, eq).trim().toLowerCase().replace(/[\s_-]+/g, '')
      const val = part.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
      if (!val && key !== 'password' && key !== 'pwd') continue
      if (key === 'host' || key === 'server' || key === 'datasource') out.host = val
      else if (key === 'port') {
        const n = Number(val)
        if (Number.isInteger(n) && n >= 1 && n <= 65535) out.port = n
      } else if (key === 'database' || key === 'initialcatalog') out.database = val
      else if (key === 'username' || key === 'userid' || key === 'uid' || key === 'user') out.username = val
      else if (key === 'password' || key === 'pwd') out.password = val
      else if (key === 'sslmode') {
        const lower = val.toLowerCase()
        if (lower === 'disable') out.sslMode = 'disable'
        else if (lower === 'prefer') out.sslMode = 'prefer'
        else if (lower === 'require' || lower === 'verifyca' || lower === 'verifyfull') out.sslMode = 'require'
      }
    }
    return out.host ? out : null
  }

  return null
}

/** 解析 Redis URI（redis://[:password@]host:port[/db] 或 rediss://...）或 StackExchange.Redis 连接串（host:port,password=...）。 */
export function parseRedisConnectionString(raw: string): Partial<SetupRedisConfig> | null {
  const text = raw.trim()
  if (!text) return null

  if (/^rediss?:\/\//i.test(text)) {
    try {
      const isTls = /^rediss:\/\//i.test(text)
      const url = new URL('http://' + text.replace(/^rediss?:\/\//i, ''))
      if (!url.hostname) return null
      const port = url.port ? Number(url.port) : 6379
      const dbRaw = url.pathname.replace(/^\/+/, '')
      const dbNum = dbRaw !== '' ? Number(dbRaw) : undefined
      const password = url.password
        ? decodeURIComponent(url.password)
        : url.username && !text.includes(`${url.username}:`)
          ? decodeURIComponent(url.username)
          : undefined
      return {
        enabled: true,
        host: url.hostname,
        ...(Number.isInteger(port) && port >= 1 && port <= 65535 ? { port } : {}),
        ...(password !== undefined ? { password } : {}),
        ...(dbNum !== undefined && Number.isInteger(dbNum) && dbNum >= 0 && dbNum <= 15 ? { database: dbNum } : {}),
        useTls: isTls,
      }
    } catch {
      return null
    }
  }

  const segments = text.split(',').map(s => s.trim()).filter(Boolean)
  if (segments.length === 0) return null
  const first = segments[0]!
  if (first.includes('=')) return null
  let host = first
  let port = 6379
  const lastColon = first.lastIndexOf(':')
  if (lastColon > 0 && !first.endsWith(']')) {
    const maybePort = Number(first.slice(lastColon + 1))
    if (Number.isInteger(maybePort) && maybePort >= 1 && maybePort <= 65535) {
      host = first.slice(0, lastColon)
      port = maybePort
    }
  }
  if (!host) return null
  const out: {
    enabled: boolean
    host: string
    port: number
    password?: string
    database?: number
    useTls?: boolean
  } = { enabled: true, host, port }
  for (const seg of segments.slice(1)) {
    const eq = seg.indexOf('=')
    if (eq <= 0) continue
    const key = seg.slice(0, eq).trim().toLowerCase()
    const val = seg.slice(eq + 1).trim()
    if (key === 'password') out.password = val
    else if (key === 'ssl') out.useTls = val.toLowerCase() === 'true' || val === '1'
    else if (key === 'defaultdatabase') {
      const db = Number(val)
      if (Number.isInteger(db) && db >= 0 && db <= 15) out.database = db
    }
  }
  return out
}
