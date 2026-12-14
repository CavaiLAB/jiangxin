import type { WechatBindingApi } from '@jx/auth-wechat/shared'
import { isRequestAborted } from '@jx/platform/contracts'
import type { paths as LoginChannels } from '@jx/contracts/kun/identity/v1/login-channels'
import type { PostJsonBody } from '@jx/contracts/type-assert'
import type {
  AuthSetupStatus,
  BootstrapSetupConfig,
  SetupConnectionProbeInput,
  SetupConnectionProbeResult,
  SetupDirectoriesInput,
  SetupDirectoriesResult,
} from '@jx/platform/contracts'
import { connectionSessions, isCsrfHeaderName, standardCsrfHeader, type CsrfReply } from '../../../shared/connection-session.ts'
import { connectorSegment, type ConnectionView, type AccountConnectionsApi, type ConnectionFlow, type Items, type MemberConnection, type Revocation, type UsageReport } from '@jx/connections/types'
import { ACCOUNT_CONNECTIONS_PATH, validateConnectionUrl, validateLinkUrl, validateUpstreamUrl, type LinkUrl, type UpstreamUrl } from './entry.ts'

/**
 * Kun 身份服务的账号接口（同源的 /api/identity/*）与确认登录的两个接口（同源的 /connect/consent），只封装认证页用得到的几个。
 * 接口的说明在 Kun 身份服务的 README。其中登录方式、验证码、注册与微信扫码几个接口已进 Kun 的公开契约（登录渠道）：
 * 组请求体时用 satisfies 对着从契约生成的类型（只在编译期起作用），页面用的类型和契约怎么对见 kun-contract.ts。
 * 其余接口还没有进 Kun 的公开契约，进了以后同样改从契约生成。
 *
 * 约束（都照身份服务的要求）：
 *   - 普通 POST 先从 /csrf 取防伪头；连接器写操作复核当前身份后发送原视图同一响应中的防伪头和连接上下文；
 *   - 请求体是 JSON，只放接口规定的字段；
 *   - fetch 用同源凭据、不跟随重定向、不缓存；
 *   - 登录票据（选择工作空间、强制改密用）只在内存里，装在 LoginTicket 里，序列化和打印都只出现 [ticket]；
 *   - 页面不碰任何令牌：账号 Cookie 由身份服务写、HttpOnly，页面拿不到。
 */

export const API_BASE = '/api/identity'
export const SIGNUP_SESSION_PATH = '/api/signup/session'
export const CONSENT_API_PATH = '/connect/consent'

/** 一次性登录票据。页面只在内存里留着它，提交选择或新密码时交回去。 */
export class LoginTicket {
  readonly #value: string | null
  readonly expiresAt: Date | null

  constructor(value: string | null, expiresAt: Date | null) {
    this.#value = value
    this.expiresAt = expiresAt
  }

  /** 只给本文件里组请求体用。 */
  reveal(): string {
    if (this.#value === null) throw new IdentityApiError(400, 'LOGIN_TICKET_INVALID')
    return this.#value
  }

  toJSON(): string {
    return '[ticket]'
  }

  toString(): string {
    return '[ticket]'
  }
}

/** 选择工作空间时的一项：成员身份、平台身份，或尚未建立成员身份的入组申请。 */
export interface WorkspaceChoice {
  /** 列表里的键：成员身份用成员 id，平台身份用 platform。 */
  key: string
  membershipId: string | null
  tenantId: string | null
  tenantCode: string | null
  tenantName: string | null
  displayName: string
  platform: boolean
  tenantAdmin: boolean
  organizationName?: string | null
  positionName?: string | null
  pending?: boolean
  applicationId?: string | null
  submittedAt?: string | null
}

export function onlyPendingWorkspaces(choices: readonly WorkspaceChoice[]): boolean {
  return choices.length > 0 && choices.every(choice => choice.pending === true)
}

/** 登录、选择、改密、切换之后的下一步。 */
export type SignInOutcome =
  | { kind: 'authenticated' }
  | { kind: 'select'; ticket: LoginTicket; choices: readonly WorkspaceChoice[] }
  | { kind: 'change-password'; ticket: LoginTicket }

export type FirstRunState = 'local' | 'key' | 'installer' | 'complete'
export interface FirstOperatorInput {
  username: string
  password: string
  setupKey?: string
  bootstrap?: BootstrapSetupConfig
}

export interface LoginMethods {
  registration: boolean
  email: boolean
  sms: boolean
  wechat: boolean
  password?: boolean
  sso?: boolean
}

/** 登录方式目录里的编号：微信扫码、手机号、邮箱、企业 SSO、账号密码。 */
export type LoginMethodId = 'wechat' | 'sms' | 'email' | 'sso' | 'password'
export const LOGIN_METHOD_IDS: readonly LoginMethodId[] = ['wechat', 'sms', 'email', 'sso', 'password']

export interface SsoSettings {
  /** 默认企业域名，就是租户代码。 */
  defaultDomain: string | null
  /** 企业域名后面显示的后缀，只用于显示。 */
  domainSuffix: string | null
  /** 能不能按企业名称搜索。 */
  searchEnabled: boolean
  /** 关联的企业邮箱后缀列表（用于邮箱登录智能引导跳转 SSO）。 */
  emailDomains?: readonly string[]
}

export interface EmailPolicy {
  enterpriseOnly: boolean
  allowedDomains: readonly string[]
}

export interface EnterpriseBranding {
  name: string
  shortName: string
  code: string | null
  logoDataUrl: string | null
  portalTitle: string
  welcomeMessage: string | null
}

export interface ApplicationBranding {
  clientId: string
  name: string
  appKind: 'web' | 'spa' | 'native'
  audienceMode: 'b2b' | 'consumer'
}

export interface TermsLinks {
  serviceUrl: LinkUrl | null
  privacyUrl: LinkUrl | null
}

/**
 * 紧凑排版读的登录方式目录：原来的四个开关，加上这个客户端形态下可用且打开的方式（按顺序）、企业 SSO 的设置、邮箱后缀策略、公开企业品牌、接入应用品牌与协议链接。
 */
export interface LoginDirectory {
  flags: LoginMethods
  methods: readonly LoginMethodId[] | null
  sso: SsoSettings
  terms: TermsLinks
  emailPolicy?: EmailPolicy | null
  enterprise?: EnterpriseBranding | null
  application?: ApplicationBranding | null
}

/** 按名称搜到的企业。 */
export interface Enterprise {
  name: string
  domain: string
}

export type CodeChannel = 'email' | 'sms'
export type CodePurpose = 'register' | 'login'

export interface CodeRequest {
  clientId: string
  identifier: string
  channel: CodeChannel
  purpose: CodePurpose
}

export interface CodeChallenge {
  id: string
  expiresIn: number
  retryAfter: number
}

export type InvitationStatus = 'ready' | 'pending_approval' | 'approved' | 'rejected' | 'expired' | 'revoked' | 'invalid'

export interface InvitationApplication {
  id: string | null
  email: string | null
  displayName: string | null
}

export interface InviteeDepartmentOption {
  id: string
  parentId: string | null
  name: string
  orgType?: string | null
}

export interface ResolvedInvitationCode {
  token: string
  inviteCode: string
  tenantName: string | null
  organizationName: string | null
}

export interface InvitationSummary {
  status: InvitationStatus
  kind?: 'email' | 'link' | null
  tenantName: string | null
  organizationId?: string | null
  organizationName: string | null
  positionName: string | null
  lockedEmail: string | null
  requireApproval?: boolean
  inviteCode?: string | null
  selectableDepartments?: readonly InviteeDepartmentOption[]
  application: InvitationApplication | null
}

export interface InvitationApplicationInput {
  email: string
  challengeId: string
  code: string
  displayName: string
  password: string
  remark?: string
  organizationId?: string
}

export type SubmittedInvitation = Pick<InvitationSummary, 'tenantName' | 'organizationName' | 'positionName'> & {
  status: 'pending_approval' | 'approved'
  application: InvitationApplication
}

export interface WechatChallenge {
  id: string
  image: Blob
  expiresIn: number
}

export type WechatStatus = SignInOutcome | { kind: 'pending' } | { kind: 'scanned' } | { kind: 'expired' }

export interface Connector {
  id: string
  displayName: string
}

/** 连接器流程的下一步：等待、确认绑定、完成、出错、要重新发起。 */
export type FlowNext = 'wait' | 'bind' | 'done' | 'error' | 'restart'

export interface ConnectorFlow {
  flow: string
  next: FlowNext
  connector: { id: string; displayName: string | null }
  binding: {
    external: { displayName: string | null; email: string | null; username: string | null }
    allowJit: boolean
    verified: boolean
    account: { displayName: string | null } | null
  } | null
  /** 出错时的错误码（流程里的结构化错误），没有就是 null。 */
  errorCode: string | null
  /** 完成态才有：回到的授权请求（原样，交给调用方再校验）。 */
  returnUrl: string | null
}

/**
 * 一次等人确认的登录请求：应用（桌面端这类装在电脑上的程序）发起登录，身份服务要人在浏览器里点一次「允许」才签发。
 * 里面的每一项都是身份服务给的：应用的名字取自它在身份服务上的登记，账号与工作空间是当前登录的会话。
 */
export interface ConsentRequest {
  client: { id: string; name: string }
  /** 当前登录的人的显示名；身份服务没给就是 null。 */
  accountName: string | null
  /** 平台身份（不属于任何企业）。 */
  platform: boolean
  /** 当前所进的工作空间的名字；平台身份或者身份服务没给就是 null。 */
  workspaceName: string | null
  tenantName?: string | null
  organizationName?: string | null
  positionName?: string | null
  email?: string | null
  /** 登录结果交给谁：回调地址的主机与端口，loopback 表示是这台电脑上的本机程序。 */
  redirect: { host: string; loopback: boolean } | null
}

export type ConsentDecision = 'allow' | 'deny'

/** 违反了密码策略的哪一条；取不到就是 null。 */
export type PasswordRule =
  | { kind: 'min-length'; value: number }
  | { kind: 'max-length'; value: number }
  | { kind: 'control-characters' }
  | { kind: 'edge-whitespace' }

/** 身份服务回的错误：带结构化错误码时 code 有值。 */
export class IdentityApiError extends Error {
  readonly status: number
  readonly code: string | null
  /** 出错的输入位置（JSON Pointer），比如 #/client_id。 */
  readonly pointer: string | null
  /** Retry-After 给的等待秒数。 */
  readonly retryAfterSeconds: number | null
  readonly passwordRule: PasswordRule | null

  constructor(status: number, code: string | null, extra: { pointer?: string | null; retryAfterSeconds?: number | null; passwordRule?: PasswordRule | null } = {}) {
    super(code ? `身份服务拒绝了请求：${code}（${status}）` : `身份服务返回 ${status}`)
    this.name = 'IdentityApiError'
    this.status = status
    this.code = code
    this.pointer = extra.pointer ?? null
    this.retryAfterSeconds = extra.retryAfterSeconds ?? null
    this.passwordRule = extra.passwordRule ?? null
  }
}

/** 连不上、被重定向、或者响应的样子不对。 */
export class IdentityNetworkError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'IdentityNetworkError'
  }
}

export interface IdentityApi extends AccountConnectionsApi, WechatBindingApi {
  beginConnection(id: string, view: ConnectionView, signal: AbortSignal): Promise<UpstreamUrl>
  firstRun(signal?: AbortSignal): Promise<FirstRunState>
  readSetupStatus?(signal?: AbortSignal): Promise<AuthSetupStatus>
  probeSetupConnection?(input: SetupConnectionProbeInput, signal?: AbortSignal): Promise<SetupConnectionProbeResult>
  browseSetupDirectories?(input: SetupDirectoriesInput, signal?: AbortSignal): Promise<SetupDirectoriesResult>
  createFirstOperator(input: FirstOperatorInput, signal?: AbortSignal): Promise<void>
  /** 登录方式目录（网页登录页和紧凑排版都读它）：带上 client_id，身份服务按这个客户端登记的端类型回可用且打开的方式。 */
  loginDirectory(clientId: string, signal?: AbortSignal): Promise<LoginDirectory>
  /** 按企业名称搜索开通了企业 SSO 的企业。搜索没开时身份服务回 404，照样抛出。 */
  searchEnterprises(query: string, signal?: AbortSignal): Promise<Enterprise[]>
  requestCode(input: CodeRequest, signal?: AbortSignal): Promise<CodeChallenge>
  resolveInvitationCode?(code: string, signal?: AbortSignal): Promise<ResolvedInvitationCode>
  getInvitation?(token: string, signal?: AbortSignal, applicationId?: string | null): Promise<InvitationSummary>
  sendInvitationCode?(token: string, email: string, signal?: AbortSignal): Promise<CodeChallenge>
  submitInvitationApplication?(token: string, input: InvitationApplicationInput, signal?: AbortSignal): Promise<SubmittedInvitation>
  loginWithCode(input: Omit<CodeRequest, 'purpose'> & { challengeId: string; code: string }, signal?: AbortSignal): Promise<SignInOutcome>
  register(input: { clientId: string; email: string; username: string; password: string; challengeId: string; code: string }, signal?: AbortSignal): Promise<void>
  startWechat(clientId: string, signal?: AbortSignal): Promise<WechatChallenge>
  pollWechat(input: { clientId: string; challengeId: string }, signal?: AbortSignal): Promise<WechatStatus>
  login(input: { clientId: string; identifier: string; password: string }, signal?: AbortSignal): Promise<SignInOutcome>
  select(input: { ticket: LoginTicket; membershipId: string | null }, signal?: AbortSignal): Promise<SignInOutcome>
  changeOwnPassword?(input: { clientId: string; subject: string; membershipId?: string | null; identifier: string; current: string; next: string }, signal: AbortSignal): Promise<void>
  changePassword(input: { ticket: LoginTicket; newPassword: string }, signal?: AbortSignal): Promise<SignInOutcome>
  beginSwitch(signal?: AbortSignal): Promise<SignInOutcome>
  listConnectors(tenant: string | null, signal?: AbortSignal): Promise<Connector[]>
  beginConnector(input: { connectorId: string; clientId: string; tenant: string; returnUrl: string }, signal?: AbortSignal): Promise<UpstreamUrl>
  readFlow(flow: string, signal?: AbortSignal): Promise<ConnectorFlow | null>
  flowSignIn(input: { flow: string; identifier: string; password: string }, signal?: AbortSignal): Promise<ConnectorFlow>
  flowBind(input: { flow: string; mode: 'link' | 'create' | 'cancel' }, signal?: AbortSignal): Promise<'authenticated' | 'cancelled'>
  /** 读一次等人确认的登录请求；过期、已经处理过、不是这个浏览器的会话发起的，都是 null。 */
  readConsent(flow: string, signal?: AbortSignal): Promise<ConsentRequest | null>
  /** 提交决定。记录读不到（过期、已经处理过）时身份服务回 404，这里照样抛出，由页面按「请求已失效」处理。 */
  decideConsent(input: { flow: string; decision: ConsentDecision }, signal?: AbortSignal): Promise<void>
  /** 开通申请组件装了没有：申请人会话接口答 200 或 401 才算装了。 */
  signupAvailable(signal?: AbortSignal): Promise<boolean>
}

type Fetch = typeof fetch


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function challengeId(data: Record<string, unknown>): string {
  if (typeof data.challenge_id !== 'string' || !data.challenge_id || data.challenge_id.length > 512) throw new IdentityNetworkError('验证请求编号的格式不对')
  return data.challenge_id
}

function seconds(value: unknown, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > 86400) throw new IdentityNetworkError('验证码时限的格式不对')
  return value
}

function parseCodeChallenge(raw: unknown): CodeChallenge {
  if (!isRecord(raw)) throw new IdentityNetworkError('验证码响应无效')
  return { id: challengeId(raw), retryAfter: seconds(raw.retry_after, 0), expiresIn: seconds(raw.expires_in, 1) }
}

/** 企业域名与企业名这类显示用的短文字：不太长、不含控制字符，前后的空白去掉；取不到就是 null。 */
function shortText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length > 0 && text.length <= max && !/[\u0000-\u001f\u007f-\u009f]/.test(text) ? text : null
}

function safeDomainList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    const clean = shortText(item, 253)?.toLowerCase().replace(/^@/, '') ?? null
    if (clean && /^[a-z0-9.-]+$/.test(clean) && clean.includes('.') && !result.includes(clean)) {
      result.push(clean)
    }
  }
  return result.slice(0, 32)
}

function safeLogoDataUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400_000) return null
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : null
}

/** 登录方式目录的新字段。认不出的方式丢掉，重复的只留第一个；字段不是数组时当作没给。 */
export function parseLoginDirectory(data: Record<string, unknown>): LoginDirectory {
  const flags: LoginMethods = {
    registration: data.registration === true,
    email: data.email === true,
    sms: data.sms === true,
    wechat: data.wechat === true,
    ...(typeof data.password === 'boolean' ? { password: data.password } : {}),
    ...(typeof data.sso === 'boolean' ? { sso: data.sso } : {}),
  }
  const methods = Array.isArray(data.methods)
    ? data.methods.filter((value, index, all): value is LoginMethodId =>
        typeof value === 'string' && (LOGIN_METHOD_IDS as readonly string[]).includes(value) && all.indexOf(value) === index)
    : null
  const sso = isRecord(data.sso) ? data.sso : {}
  const terms = isRecord(data.terms) ? data.terms : {}
  const rawEmailPolicy = isRecord(data.email_policy) ? data.email_policy : null
  const allowedDomains = rawEmailPolicy ? safeDomainList(rawEmailPolicy.allowed_domains) : []
  const emailPolicy: EmailPolicy | null =
    rawEmailPolicy?.enterprise_only === true && allowedDomains.length > 0
      ? { enterpriseOnly: true, allowedDomains }
      : null
  const rawEnterprise = isRecord(data.enterprise) ? data.enterprise : null
  const entName = rawEnterprise ? shortText(rawEnterprise.name, 120) : null
  const entShort = rawEnterprise ? shortText(rawEnterprise.short_name, 40) : null
  const entTitle = rawEnterprise ? shortText(rawEnterprise.portal_title, 80) : null
  const enterprise: EnterpriseBranding | null =
    entName && entShort && entTitle
      ? {
          name: entName,
          shortName: entShort,
          code: shortText(rawEnterprise?.code, 64),
          logoDataUrl: safeLogoDataUrl(rawEnterprise?.logo_data_url),
          portalTitle: entTitle,
          welcomeMessage: shortText(rawEnterprise?.welcome_message, 200),
        }
      : null
  const rawApp = isRecord(data.application) ? data.application : null
  const appClientId = rawApp ? shortText(rawApp.client_id, 100) : null
  const appName = rawApp ? shortText(rawApp.name, 80) : null
  const appKind = rawApp?.app_kind === 'web' || rawApp?.app_kind === 'spa' || rawApp?.app_kind === 'native' ? rawApp.app_kind : null
  const audienceMode = rawApp?.audience_mode === 'b2b' || rawApp?.audience_mode === 'consumer' ? rawApp.audience_mode : null
  const application: ApplicationBranding | null =
    appClientId && appName && appKind && audienceMode
      ? { clientId: appClientId, name: appName, appKind, audienceMode }
      : null
  const ssoEmailDomains = safeDomainList(sso.email_domains)
  return {
    flags,
    methods,
    sso: {
      defaultDomain: shortText(sso.default_domain, 100),
      domainSuffix: shortText(sso.domain_suffix, 253),
      searchEnabled: sso.search_enabled === true,
      ...(ssoEmailDomains.length > 0 ? { emailDomains: ssoEmailDomains } : {}),
    },
    terms: {
      serviceUrl: validateLinkUrl(terms.service_url),
      privacyUrl: validateLinkUrl(terms.privacy_url),
    },
    ...(emailPolicy ? { emailPolicy } : {}),
    ...(enterprise ? { enterprise } : {}),
    ...(application ? { application } : {}),
  }
}

/** 只解码服务端返回的小程序码位图，在内存中使用，页面的 CSP 仍只放行同源图片。 */
function decodeQrImage(value: unknown): Blob {
  if (typeof value !== 'string' || value.length > 1_400_000) throw new IdentityNetworkError('微信小程序码无效')
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) throw new IdentityNetworkError('微信小程序码格式无效')
  try {
    const bytes = Uint8Array.from(atob(match[2]!), c => c.charCodeAt(0))
    const signature = match[1] === 'image/png' ? [137,80,78,71,13,10,26,10] : [255,216,255]
    if (!signature.every((byte, index) => bytes[index] === byte)) throw new Error('无效的位图')
    return new Blob([bytes], { type: match[1] })
  } catch (cause) {
    throw new IdentityNetworkError('微信小程序码解码失败', { cause })
  }
}

/** Retry-After：秒数或 HTTP 日期，换成等待的秒数。 */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (value === null || value.trim() === '') return null
  if (/^\d+$/.test(value.trim())) return Number(value.trim())
  const at = Date.parse(value)
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - now) / 1000))
}

/** 密码策略的规则在错误说明里是固定的英文记号（minLength=12 这类），不随语言变；认不出就不给。 */
export function parsePasswordRule(message: unknown): PasswordRule | null {
  if (typeof message !== 'string') return null
  const min = /\bminLength=(\d+)\b/.exec(message)
  if (min) return { kind: 'min-length', value: Number(min[1]) }
  const max = /\bmaxLength=(\d+)\b/.exec(message)
  if (max) return { kind: 'max-length', value: Number(max[1]) }
  if (/\bnoControlCharacters\b/.test(message)) return { kind: 'control-characters' }
  if (/\bnoEdgeWhitespace\b/.test(message)) return { kind: 'edge-whitespace' }
  return null
}

function parseTicket(data: Record<string, unknown>): LoginTicket {
  if (typeof data.ticket !== 'string' || data.ticket.length === 0) throw new IdentityNetworkError('登录票据缺失')
  const expires = typeof data.expires_at === 'string' ? new Date(data.expires_at) : null
  return new LoginTicket(data.ticket, expires && !Number.isNaN(expires.getTime()) ? expires : null)
}

function parseChoice(raw: unknown): WorkspaceChoice {
  if (!isRecord(raw)) throw new IdentityNetworkError('可选身份的格式不对')
  const pending = raw.pending === true
  const platform = !pending && raw.platform === true
  const membershipId = platform || pending ? null : optionalString(raw.membership_id)
  const tenantId = optionalString(raw.tenant_id)
  const applicationId = optionalString(raw.application_id)
  const displayName = optionalString(raw.display_name)
  const pendingKey = applicationId ?? tenantId ?? optionalString(raw.tenant_code)
  if (pending && !pendingKey) throw new IdentityNetworkError('入组申请缺少标识')
  if (!pending && (displayName === null || (!platform && membershipId === null))) throw new IdentityNetworkError('可选身份的格式不对')
  return {
    key: pending ? `application:${pendingKey}` : platform ? 'platform' : `member:${membershipId}`,
    membershipId,
    tenantId,
    tenantCode: optionalString(raw.tenant_code),
    tenantName: optionalString(raw.tenant_name),
    displayName: displayName ?? '',
    platform,
    tenantAdmin: !pending && raw.tenant_admin === true,
    ...('pending' in raw ? { pending } : {}),
    ...('organization_name' in raw ? { organizationName: optionalString(raw.organization_name) } : {}),
    ...('position_name' in raw ? { positionName: optionalString(raw.position_name) } : {}),
    ...('application_id' in raw ? { applicationId } : {}),
    ...('submitted_at' in raw ? { submittedAt: optionalString(raw.submitted_at) } : {}),
  }
}

/** 三种结果之一；别的状态当作响应不对。 */
export function parseSignIn(data: unknown): SignInOutcome {
  if (!isRecord(data) || typeof data.status !== 'string') throw new IdentityNetworkError('登录结果的格式不对')
  switch (data.status) {
    case 'authenticated':
      return { kind: 'authenticated' }
    case 'selection_required':
    case 'select':
    case 'pending_approval':
      return parseSelection(data)
    case 'password_change_required':
      return { kind: 'change-password', ticket: parseTicket(data) }
    default:
      throw new IdentityNetworkError(`认不出的登录结果：${data.status}`)
  }
}

function parseSelection(data: Record<string, unknown>): SignInOutcome {
  if (!Array.isArray(data.choices) || data.choices.length === 0) throw new IdentityNetworkError('没有可选的身份')
  const choices = data.choices.map(parseChoice)
  // 待审批结果可能没有票据。保留选择结果的接口形状，空票据不能提交选择。
  const ticket = onlyPendingWorkspaces(choices) && !data.ticket ? new LoginTicket(null, null) : parseTicket(data)
  return { kind: 'select', ticket, choices }
}

export function parseFlow(raw: unknown): ConnectorFlow {
  if (!isRecord(raw) || typeof raw.flow !== 'string') throw new IdentityNetworkError('连接器流程的格式不对')
  const next: FlowNext = (['wait', 'bind', 'done', 'error', 'restart'] as const).find(value => value === raw.next) ?? 'error'
  const connector = isRecord(raw.connector) ? raw.connector : {}
  const binding = isRecord(raw.binding) ? raw.binding : null
  const external = binding && isRecord(binding.external) ? binding.external : {}
  const account = binding && isRecord(binding.account) ? binding.account : null
  const error = isRecord(raw.error) ? raw.error : null
  return {
    flow: raw.flow,
    next,
    connector: { id: optionalString(connector.id) ?? '', displayName: optionalString(connector.display_name) },
    binding: binding
      ? {
          external: { displayName: optionalString(external.display_name), email: optionalString(external.email), username: optionalString(external.username) },
          allowJit: binding.allow_jit === true,
          verified: binding.verified === true,
          account: account ? { displayName: optionalString(account.display_name) } : null,
        }
      : null,
    errorCode: error ? optionalString(error.code) : null,
    returnUrl: optionalString(raw.return_url),
  }
}

/** 显示用的短文字：只收不太长、不含控制字符的字符串。 */
function displayText(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f-\u009f]/.test(value) ? value : null
}

export function parseConsent(raw: unknown): ConsentRequest {
  if (!isRecord(raw) || !isRecord(raw.client)) throw new IdentityNetworkError('登录请求的格式不对')
  const id = displayText(raw.client.id, 200)
  const name = displayText(raw.client.name, 200)
  if (id === null || name === null) throw new IdentityNetworkError('登录请求里没有应用的名字')
  const account = isRecord(raw.account) ? raw.account : {}
  const tenant = isRecord(raw.tenant) ? raw.tenant : null
  const redirect = isRecord(raw.redirect) ? raw.redirect : null
  const host = redirect ? displayText(redirect.host, 255) : null
  return {
    client: { id, name },
    accountName: displayText(account.display_name, 200),
    platform: raw.platform === true,
    workspaceName: tenant ? displayText(tenant.name, 200) : null,
    ...('tenant_name' in raw ? { tenantName: displayText(raw.tenant_name, 200) } : {}),
    ...('organization_name' in raw ? { organizationName: displayText(raw.organization_name, 200) } : {}),
    ...('position_name' in raw ? { positionName: displayText(raw.position_name, 200) } : {}),
    ...('email' in raw ? { email: displayText(raw.email, 320) } : {}),
    redirect: host !== null && /^[A-Za-z0-9.:[\]-]+$/.test(host) ? { host, loopback: redirect?.loopback === true } : null,
  }
}

function parseInvitationApplication(raw: Record<string, unknown>): InvitationApplication {
  return {
    id: shortText(raw.application_id ?? raw.applicationId ?? raw.id, 200),
    email: shortText(raw.email, 320),
    displayName: shortText(raw.display_name ?? raw.displayName, 200),
  }
}

function parseSelectableDepartments(raw: readonly unknown[]): InviteeDepartmentOption[] {
  return raw.flatMap((entry): InviteeDepartmentOption[] => {
    if (!isRecord(entry)) return []
    const id = shortText(entry.id, 200)
    const name = shortText(entry.name, 200)
    if (!id || !name) return []
    const orgType = shortText(entry.orgType ?? entry.org_type, 64)
    return [{
      id,
      parentId: shortText(entry.parentId ?? entry.parent_id, 200),
      name,
      ...(orgType !== null ? { orgType } : {}),
    }]
  })
}

function parseInvitation(raw: unknown): InvitationSummary {
  if (!isRecord(raw)) throw new IdentityNetworkError('邀请摘要的格式不对')
  const statuses = ['ready', 'pending_approval', 'approved', 'rejected', 'expired', 'revoked'] as const
  const status = statuses.find(value => value === raw.status) ?? 'invalid'
  const kind = raw.kind === 'email' || raw.kind === 'link' ? raw.kind : null
  return {
    status: status === 'ready' && raw.valid !== true ? 'invalid' : status,
    ...(kind !== null ? { kind } : {}),
    tenantName: shortText(raw.tenantName, 200),
    ...('organizationId' in raw ? { organizationId: shortText(raw.organizationId, 200) } : {}),
    organizationName: shortText(raw.organizationName, 200),
    positionName: shortText(raw.positionName, 200),
    lockedEmail: shortText(raw.lockedEmail, 320),
    ...(typeof raw.requireApproval === 'boolean' ? { requireApproval: raw.requireApproval } : {}),
    ...('inviteCode' in raw ? { inviteCode: shortText(raw.inviteCode, 32) } : {}),
    ...(Array.isArray(raw.selectableDepartments) ? { selectableDepartments: parseSelectableDepartments(raw.selectableDepartments) } : {}),
    application: isRecord(raw.application) ? parseInvitationApplication(raw.application) : null,
  }
}

function invitationPath(token: string, base = API_BASE): string {
  return `${base}/invitations/${encodeURIComponent(token)}`
}

export function invitationEventsPath(token: string, applicationId?: string | null): string {
  const base = `${invitationPath(token)}/events`
  return applicationId ? `${base}?applicationId=${encodeURIComponent(applicationId)}` : base
}

const DEFAULT_API_BASE = API_BASE

export function createIdentityApi(options: { fetch?: Fetch; baseUrl?: string } = {}): IdentityApi & Required<Pick<IdentityApi, 'getInvitation' | 'sendInvitationCode' | 'submitInvitationApplication' | 'changeOwnPassword'>> {
  const doFetch: Fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const API_BASE = options.baseUrl ?? DEFAULT_API_BASE

  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await doFetch(path, { credentials: 'same-origin', redirect: 'error', cache: 'no-store', ...init })
    } catch (error) {
      if (isRequestAborted(error)) throw error
      if (init.signal?.aborted) throw new DOMException('请求已取消', 'AbortError')
      throw new IdentityNetworkError('连不上身份服务', { cause: error })
    }
  }

  async function readBody(response: Response): Promise<unknown> {
    const text = await response.text()
    if (text.length === 0) return null
    try {
      return JSON.parse(text) as unknown
    } catch (error) {
      throw new IdentityNetworkError('身份服务的响应不是 JSON', { cause: error })
    }
  }

  async function fail(response: Response): Promise<never> {
    const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'))
    let detail: unknown = null
    if ((response.headers.get('Content-Type') ?? '').includes('json')) {
      try {
        detail = await readBody(response)
      } catch {
        detail = null
      }
    } else {
      await response.body?.cancel()
    }
    if (isRecord(detail) && typeof detail.code === 'string' && detail.status === response.status) {
      const errors = Array.isArray(detail.errors) ? detail.errors : []
      const first: unknown = errors[0]
      const pointer = optionalString(detail.pointer) ?? (isRecord(first) ? optionalString(first.pointer) : null)
      const passwordRule = detail.code === 'PASSWORD_POLICY_VIOLATION' ? parsePasswordRule(detail.message) : null
      throw new IdentityApiError(response.status, detail.code, { pointer, retryAfterSeconds, passwordRule })
    }
    throw new IdentityApiError(response.status, null, { retryAfterSeconds })
  }

  async function get(path: string, signal?: AbortSignal): Promise<Response> {
    return send(path, { method: 'GET', headers: { Accept: 'application/json' }, signal: signal ?? null })
  }

  async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
    const response = await get(path, signal)
    if (!response.ok) return fail(response)
    return await response.json() as T
  }

  async function antiforgery(signal?: AbortSignal): Promise<CsrfReply> {
    const response = await get(`${API_BASE}/csrf`, signal)
    if (!response.ok) return fail(response)
    const data = await readBody(response)
    if (!isRecord(data) || !isCsrfHeaderName(data.header) || typeof data.token !== 'string' || data.token === '') {
      throw new IdentityNetworkError('防伪令牌的格式不对')
    }
    return { headerName: data.header, token: data.token, connection_context: data.connection_context }
  }

  const views = connectionSessions(async signal => {
    const me = await getJson<{ person_id: string; tenant_id?: string; membership_id?: string; identity_revision?: number }>(API_BASE + '/me', signal)
    return { subject: me.person_id, tenant: me.tenant_id, member: me.membership_id, revision: me.identity_revision }
  }, antiforgery)

  /** 先取防伪令牌，再 POST。body 由调用方按接口逐个字段写出来。 */
  async function post(path: string, body: Record<string, unknown> | undefined, signal?: AbortSignal, bound?: Record<string, string>): Promise<Response> {
    const headers = bound ?? standardCsrfHeader(await antiforgery(signal))
    const response = await send(path, {
      method: 'POST',
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: JSON.stringify(body),
      signal: signal ?? null,
    })
    if (!response.ok) return fail(response)
    return response
  }

  async function signIn(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<SignInOutcome> {
    return parseSignIn(await readBody(await post(path, body, signal)))
  }

  return {
    openAccountView: views.open,
    async wechatBinding(signal) {
      const response = await get(API_BASE + '/wechat/binding', signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      if (!isRecord(data) || typeof data.bound !== 'boolean') throw new IdentityNetworkError('微信绑定状态无效')
      return { bound: data.bound }
    },
    async bindWechat(signal) {
      const data = await readBody(await post(API_BASE + '/wechat/binding/start', {}, signal))
      if (!isRecord(data)) throw new IdentityNetworkError('微信绑定信息无效')
      return { image: decodeQrImage(data.qr_image), expiresIn: seconds(data.expires_in, 1) }
    },
    unbindWechat: async signal => { await post(API_BASE + '/wechat/binding/remove', {}, signal) },
    myConnections: signal => getJson<Items<MemberConnection>>(API_BASE + '/connections', signal),
    myConnectionUsage: signal => getJson<UsageReport>(API_BASE + '/connections/usage', signal),
    connectionFlow: (flow, signal) => {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(flow)) throw new IdentityNetworkError('连接流程编号无效')
      return getJson<ConnectionFlow>(API_BASE + '/connection-flows/' + flow, signal)
    },
    async beginConnection(id, view, operation) {
      const path = API_BASE + '/connections/' + connectorSegment(id) + '/begin'
      const signal = AbortSignal.any([view.signal, operation])
      const res = await post(path, { return_url: ACCOUNT_CONNECTIONS_PATH }, signal, await views.authorize(view, signal))
      const data = await readBody(res)
      const destination = validateConnectionUrl(isRecord(data) ? data.redirect_uri : undefined)
      if (!destination) throw new IdentityNetworkError('授权地址无效')
      await view.verify(signal)
      return destination
    },
    async disconnectConnection(id, view, operation) {
      const path = API_BASE + '/connections/' + connectorSegment(id) + ':disconnect'
      const signal = AbortSignal.any([view.signal, operation])
      const res = await post(path, undefined, signal, await views.authorize(view, signal))
      return await res.json() as Revocation
    },
    async firstRun(signal) {
      const response = await get(`${API_BASE}/setup`, signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      if (isRecord(data) && (data.state === 'local' || data.state === 'key' || data.state === 'installer' || data.state === 'complete')) return data.state
      throw new IdentityNetworkError('初始化状态无效')
    },
    async readSetupStatus(signal) {
      const response = await get(`${API_BASE}/setup`, signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      if (!isRecord(data) || (data.state !== 'local' && data.state !== 'key' && data.state !== 'installer' && data.state !== 'complete')) {
        throw new IdentityNetworkError('初始化状态无效')
      }
      const profiles = Array.isArray(data.profiles)
        ? data.profiles.filter((item): item is string => typeof item === 'string' && item.length > 0)
        : undefined
      const channels = Array.isArray(data.channels)
        ? data.channels.filter((item): item is LoginMethodId => typeof item === 'string' && (LOGIN_METHOD_IDS as readonly string[]).includes(item))
        : undefined
      return {
        state: data.state,
        ...(typeof data.databaseConfigured === 'boolean'
          ? { databaseConfigured: data.databaseConfigured }
          : typeof data.database_configured === 'boolean'
            ? { databaseConfigured: data.database_configured }
            : {}),
        ...(typeof data.defaultDataDirectory === 'string' ? { defaultDataDirectory: data.defaultDataDirectory } : {}),
        ...(typeof data.defaultProfile === 'string'
          ? { defaultProfile: data.defaultProfile }
          : typeof data.default_profile === 'string'
            ? { defaultProfile: data.default_profile }
            : {}),
        ...(profiles ? { profiles } : {}),
        ...(channels ? { channels } : {}),
      }
    },
    async probeSetupConnection(input, signal) {
      const data = await readBody(await post(`${API_BASE}/setup/probe`, { ...input }, signal))
      if (!isRecord(data) || typeof data.ok !== 'boolean') {
        throw new IdentityNetworkError('连接探测响应无效')
      }
      return {
        ok: data.ok,
        target: input.target,
        latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : typeof data.latency_ms === 'number' ? data.latency_ms : 0,
        detail: typeof data.detail === 'string' ? data.detail : '',
      }
    },
    async browseSetupDirectories(input, signal) {
      const data = await readBody(await post(`${API_BASE}/setup/directories`, { ...input }, signal))
      if (!isRecord(data) || typeof data.current !== 'string') {
        throw new IdentityNetworkError('目录浏览响应无效')
      }
      const presets = Array.isArray(data.presets)
        ? data.presets.flatMap(item =>
            isRecord(item) && typeof item.label === 'string' && typeof item.path === 'string'
              ? [{ label: item.label, path: item.path }]
              : [])
        : []
      const entries = (value: unknown) => Array.isArray(value)
        ? value.flatMap(item =>
            isRecord(item) && typeof item.name === 'string' && typeof item.path === 'string'
              ? [{ name: item.name, path: item.path }]
              : [])
        : []
      return {
        current: data.current,
        parent: typeof data.parent === 'string' ? data.parent : null,
        presets,
        directories: entries(data.directories),
        breadcrumbs: entries(data.breadcrumbs),
        ...(typeof data.defaultDataDirectory === 'string' ? { defaultDataDirectory: data.defaultDataDirectory } : {}),
      }
    },
    async createFirstOperator(input, signal) {
      await post(`${API_BASE}/setup`, { ...input }, signal)
    },
    async loginDirectory(clientId, signal) {
      const response = await get(`${API_BASE}/login-methods?client_id=${encodeURIComponent(clientId)}`, signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      if (!isRecord(data)) throw new IdentityNetworkError('登录方式目录无效')
      return parseLoginDirectory(data)
    },
    async searchEnterprises(query, signal) {
      const response = await get(`${API_BASE}/sso/enterprises?q=${encodeURIComponent(query)}`, signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      if (!isRecord(data) || !Array.isArray(data.items)) throw new IdentityNetworkError('企业搜索结果的格式不对')
      return data.items.flatMap((item: unknown) => {
        if (!isRecord(item)) return []
        const name = shortText(item.name, 200)
        const domain = shortText(item.domain, 100)
        return name !== null && domain !== null ? [{ name, domain }] : []
      })
    },
    async requestCode({ clientId, channel, identifier, purpose }, signal) {
      const data = await readBody(await post(`${API_BASE}/codes`, { client_id: clientId, channel, identifier, purpose } satisfies PostJsonBody<LoginChannels, '/api/identity/codes'>, signal))
      return parseCodeChallenge(data)
    },
    async resolveInvitationCode(code, signal) {
      const cleaned = code.replace(/[\s-]+/g, '').toUpperCase()
      const response = await get(`${API_BASE}/invitations/by-code/${encodeURIComponent(cleaned)}`, signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      const token = isRecord(data) ? shortText(data.token, 512) : null
      if (!isRecord(data) || !token) throw new IdentityNetworkError('邀请码解析结果的格式不对')
      return {
        token,
        inviteCode: shortText(data.inviteCode ?? data.invite_code, 32) ?? cleaned,
        tenantName: shortText(data.tenantName ?? data.tenant_name, 200),
        organizationName: shortText(data.organizationName ?? data.organization_name, 200),
      }
    },
    async getInvitation(token, signal, applicationId) {
      const base = invitationPath(token, API_BASE)
      const url = applicationId ? `${base}?applicationId=${encodeURIComponent(applicationId)}` : base
      const response = await get(url, signal)
      if (!response.ok) return fail(response)
      return parseInvitation(await readBody(response))
    },
    async sendInvitationCode(token, email, signal) {
      const response = await post(`${invitationPath(token, API_BASE)}/send-code`, { email }, signal)
      return parseCodeChallenge(await readBody(response))
    },
    async submitInvitationApplication(token, { email, challengeId, code, displayName, password, remark, organizationId }, signal) {
      const response = await post(`${invitationPath(token, API_BASE)}/apply`, {
        email,
        challenge_id: challengeId,
        code,
        display_name: displayName,
        password,
        remark,
        ...(organizationId ? { organization_id: organizationId } : {}),
      }, signal)
      const data = await readBody(response)
      if (!isRecord(data) || (data.status !== 'pending_approval' && data.status !== 'approved')) throw new IdentityNetworkError('入组申请的提交结果无效')
      return {
        status: data.status,
        application: parseInvitationApplication(data),
        tenantName: shortText(data.tenant_name, 200),
        organizationName: shortText(data.organization_name, 200),
        positionName: shortText(data.position_name, 200),
      }
    },
    loginWithCode: ({ clientId, channel, identifier, challengeId, code }, signal) =>
      signIn(`${API_BASE}/codes/login`, { client_id: clientId, channel, identifier, challenge_id: challengeId, code } satisfies PostJsonBody<LoginChannels, '/api/identity/codes/login'>, signal),
    async register({ clientId, email, username, password, challengeId, code }, signal) {
      const data = await readBody(await post(`${API_BASE}/register/verify`, { client_id: clientId, email, username, password, challenge_id: challengeId, code } satisfies PostJsonBody<LoginChannels, '/api/identity/register/verify'>, signal))
      if (!isRecord(data) || data.status !== 'registered') throw new IdentityNetworkError('注册结果无效')
    },
    async startWechat(clientId, signal) {
      const data = await readBody(await post(`${API_BASE}/wechat/start`, { client_id: clientId } satisfies PostJsonBody<LoginChannels, '/api/identity/wechat/start'>, signal))
      if (!isRecord(data)) throw new IdentityNetworkError('微信扫码响应无效')
      return { id: challengeId(data), image: decodeQrImage(data.qr_image), expiresIn: seconds(data.expires_in, 1) }
    },
    async pollWechat({ clientId, challengeId }, signal) {
      const data = await readBody(await post(`${API_BASE}/wechat/status`, { client_id: clientId, challenge_id: challengeId } satisfies PostJsonBody<LoginChannels, '/api/identity/wechat/status'>, signal))
      if (isRecord(data) && (data.status === 'pending' || data.status === 'scanned' || data.status === 'expired')) return { kind: data.status }
      return parseSignIn(data)
    },
    login: ({ clientId, identifier, password }, signal) =>
      signIn(`${API_BASE}/login`, { client_id: clientId, identifier, password, tenant_id: null }, signal),

    select: ({ ticket, membershipId }, signal) =>
      signIn(`${API_BASE}/login/select`, { ticket: ticket.reveal(), membership_id: membershipId }, signal),

    changePassword: ({ ticket, newPassword }, signal) =>
      signIn(`${API_BASE}/login/password`, { ticket: ticket.reveal(), new_password: newPassword }, signal),

    async changeOwnPassword({ clientId, subject, membershipId, identifier, current, next }, signal) {
      // 只在身份页同源使用账号 Cookie。管理端的 BFF 会话不能用作身份服务的账号会话。
      let outcome = await signIn(`${API_BASE}/login`, {
        client_id: clientId, identifier, password: current, tenant_id: null,
      }, signal)
      if (outcome.kind === 'select') {
        const choice = outcome.choices.find(c => !c.pending && c.membershipId === (membershipId ?? null))
        if (!choice) throw new IdentityApiError(409, 'ACCOUNT_CHANGED')
        outcome = await signIn(`${API_BASE}/login/select`, {
          ticket: outcome.ticket.reveal(), membership_id: choice.membershipId,
        }, signal)
      }
      if (outcome.kind !== 'authenticated') throw new IdentityApiError(409, 'LOGIN_REQUIRED')
      const me = await getJson<{ person_id: string; membership_id?: string | null }>(`${API_BASE}/me`, signal)
      if (!subject || me.person_id !== subject || (me.membership_id ?? null) !== (membershipId ?? null)) {
        throw new IdentityApiError(409, 'ACCOUNT_CHANGED')
      }
      await post(`${API_BASE}/me/password`, { current_password: current, new_password: next }, signal)
    },

    beginSwitch: signal => signIn(`${API_BASE}/session/switch`, {}, signal),

    async listConnectors(tenant, signal) {
      const query = tenant ? `?tenant=${encodeURIComponent(tenant)}` : ''
      const response = await get(`${API_BASE}/connectors${query}`, signal)
      if (!response.ok) return fail(response)
      const data = await readBody(response)
      if (!isRecord(data) || !Array.isArray(data.items)) throw new IdentityNetworkError('连接器目录的格式不对')
      return data.items.flatMap((item: unknown) =>
        isRecord(item) && typeof item.id === 'string' && typeof item.display_name === 'string' ? [{ id: item.id, displayName: item.display_name }] : [])
    },

    async beginConnector({ connectorId, clientId, tenant, returnUrl }, signal) {
      const response = await post(`${API_BASE}/connectors/${encodeURIComponent(connectorId)}/begin`, { client_id: clientId, tenant, return_url: returnUrl }, signal)
      const data = await readBody(response)
      const upstream = isRecord(data) ? validateUpstreamUrl(data.redirect_uri) : null
      if (upstream === null) throw new IdentityNetworkError('上游身份源的地址不对')
      return upstream
    },

    async readFlow(flow, signal) {
      const response = await get(`${API_BASE}/connector-flows/${encodeURIComponent(flow)}`, signal)
      if (response.status === 404) {
        await response.body?.cancel()
        return null
      }
      if (!response.ok) return fail(response)
      return parseFlow(await readBody(response))
    },

    async flowSignIn({ flow, identifier, password }, signal) {
      const response = await post(`${API_BASE}/connector-flows/${encodeURIComponent(flow)}/signin`, { identifier, password }, signal)
      return parseFlow(await readBody(response))
    },

    async flowBind({ flow, mode }, signal) {
      const response = await post(`${API_BASE}/connector-flows/${encodeURIComponent(flow)}/bind`, { mode }, signal)
      if (response.status === 204) {
        await response.body?.cancel()
        return 'cancelled'
      }
      const data = await readBody(response)
      if (isRecord(data) && data.status === 'authenticated') return 'authenticated'
      throw new IdentityNetworkError('确认绑定的结果不对')
    },

    async readConsent(flow, signal) {
      const response = await get(`${CONSENT_API_PATH}?flow=${encodeURIComponent(flow)}`, signal)
      if (response.status === 404) {
        await response.body?.cancel()
        return null
      }
      if (!response.ok) return fail(response)
      return parseConsent(await readBody(response))
    },

    async decideConsent({ flow, decision }, signal) {
      const response = await post(CONSENT_API_PATH, { flow, decision }, signal)
      const data = await readBody(response)
      if (!isRecord(data) || data.status !== (decision === 'allow' ? 'allowed' : 'denied')) throw new IdentityNetworkError('提交决定的结果不对')
    },

    async signupAvailable(signal) {
      try {
        const response = await get(SIGNUP_SESSION_PATH, signal)
        await response.body?.cancel()
        return response.status === 200 || response.status === 401
      } catch {
        return false
      }
    },
  }
}
