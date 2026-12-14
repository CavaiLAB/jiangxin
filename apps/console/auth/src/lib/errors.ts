import { isRequestAborted } from '@jx/platform/contracts'
import type { AuthChannelErrorInfo } from '@jx/platform/contracts'
import type { Translate } from '../i18n/i18n.tsx'
import type { MessageKey } from '../i18n/messages.ts'
import { IdentityApiError, IdentityNetworkError } from './api.ts'

/**
 * 身份服务的错误码到页面文案。文案按错误码 code 由页面自己出，不用服务端回的 message：服务端的说明跟着
 * 服务进程的语言走，不跟页面的语言；而且同一个码在不同场景下要说的话不一样。
 *
 * 规则：
 *   - 账号不存在和密码错是同一个码 INVALID_CREDENTIALS，页面也只说同一句，不显示还剩几次；
 *   - 锁定（423 ACCOUNT_LOCKED）和限流（429 RATE_LIMITED）读 Retry-After，换成「n 秒」「n 分钟」；
 *   - 账号状态类的错误（停用、企业不能登录、没有可用的企业）只在密码对了以后才会出现，照实说；
 *   - 认不出的码按状态归类：5xx 和网关类是「身份服务暂时不可用」，其余是通用的一句。
 */

/** 等待时间：不到一分钟说秒，否则向上取整说分钟。 */
export function formatWait(seconds: number, t: Translate): string {
  if (seconds < 60) return t('wait.seconds', { n: Math.max(1, Math.round(seconds)) })
  return t('wait.minutes', { n: Math.ceil(seconds / 60) })
}

/** 页面根据错误要做的事：照常显示、回登录页重来、清掉密码让人重输。 */
export type ErrorAction = 'show' | 'restart' | 'retype-password' | 'reauthenticate'

const CODE_MESSAGES: Partial<Record<string, MessageKey>> = {
  INVALID_CREDENTIALS: 'error.invalidCredentials',
  ACCOUNT_DISABLED: 'error.disabled',
  TENANT_NOT_ACTIVE: 'error.tenantNotActive',
  NO_AVAILABLE_TENANT: 'error.noTenant',
  CAPTCHA_REQUIRED: 'error.captcha',
  CAPTCHA_INVALID: 'error.captcha',
  MFA_UNAVAILABLE: 'error.mfa',
  LOGIN_TICKET_INVALID: 'error.ticketInvalid',
  PASSWORD_REUSED: 'error.passwordReused',
  PASSWORD_CHANGED_LOGIN_REQUIRED: 'error.passwordSaved',
  AUTH_BINDING_CONFLICT: 'error.bindingConflict',
  AUTH_BINDING_EXPIRED: 'error.bindingExpired',
  AUTH_CONNECTOR_DENIED: 'error.connectorDenied',
  AUTH_CONNECTOR_STATE_INVALID: 'error.connectorState',
  BAD_GATEWAY: 'error.unavailable',
  GATEWAY_TIMEOUT: 'error.unavailable',
  UNAVAILABLE: 'error.unavailable',
  INTERNAL: 'error.unavailable',
  BAD_REQUEST: 'error.requestRejected',
  UNSUPPORTED_MEDIA_TYPE: 'error.requestRejected',
  PAYLOAD_TOO_LARGE: 'error.requestRejected',
}

/** 错误码到页面文案。 */
export function describeError(error: unknown, t: Translate): string {
  if (error instanceof IdentityNetworkError) return t('error.network')
  if (!(error instanceof IdentityApiError)) return t('error.unknown')
  const wait = error.retryAfterSeconds !== null ? formatWait(error.retryAfterSeconds, t) : null
  switch (error.code) {
    case 'ACCOUNT_LOCKED':
      return wait ? t('error.locked', { wait }) : t('error.lockedNoTime')
    case 'RATE_LIMITED':
      return wait ? t('error.rateLimited', { wait }) : t('error.rateLimitedNoTime')
    case 'PASSWORD_POLICY_VIOLATION': {
      const rule = error.passwordRule
      if (rule?.kind === 'min-length') return t('error.passwordMinLength', { n: rule.value })
      if (rule?.kind === 'max-length') return t('error.passwordMaxLength', { n: rule.value })
      if (rule?.kind === 'control-characters') return t('error.passwordControl')
      if (rule?.kind === 'edge-whitespace') return t('error.passwordEdgeSpace')
      return t('error.passwordPolicy')
    }
    case 'INPUT_INVALID':
      // 登录请求里的 client_id 没有登记：应用发来的登录请求本身不对。其余（多半是防伪令牌过期）刷新重试。
      return t(error.pointer === '#/client_id' ? 'error.clientInvalid' : 'error.requestRejected')
    default: {
      const key = error.code ? CODE_MESSAGES[error.code] : undefined
      if (key) return t(key)
      if (error.status === 429) return wait ? t('error.rateLimited', { wait }) : t('error.rateLimitedNoTime')
      if (error.status >= 500) return t('error.unavailable')
      return t('error.unknown')
    }
  }
}

/** 错误之后页面怎么办。 */
export function errorAction(error: unknown): ErrorAction {
  if (!(error instanceof IdentityApiError)) return 'show'
  if (error.code === 'LOGIN_TICKET_INVALID' || error.code === 'AUTH_BINDING_EXPIRED' || error.code === 'PASSWORD_CHANGED_LOGIN_REQUIRED') return 'restart'
  if (error.code === 'INVALID_CREDENTIALS') return 'retype-password'
  if (error.code === 'UNAUTHENTICATED' || (error.code === null && error.status === 401)) return 'reauthenticate'
  return 'show'
}

/** 请求被取消（离开页面、换了视图）：不当错误显示。 */
export function isAbort(error: unknown): boolean {
  return isRequestAborted(error)
}

/** 交给渠道插件的结构化错误特征：渠道插件拿不到内部的错误类。 */
export function inspectAuthError(error: unknown): AuthChannelErrorInfo {
  const apiError = error instanceof IdentityApiError
  return {
    isApiError: apiError,
    isAbort: isAbort(error),
    status: apiError ? error.status : null,
    code: apiError ? error.code : null,
    retryAfterSeconds: apiError ? error.retryAfterSeconds : null,
    shouldClearPassword: errorAction(error) === 'retype-password' || (apiError && error.status < 500),
  }
}
