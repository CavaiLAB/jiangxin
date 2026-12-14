import { isRequestAborted } from '@jx/platform/contracts'
import type { AuthChannelErrorInfo } from '@jx/platform/contracts'
import type { Translate } from './i18n.tsx'
import type { MessageKey } from './messages.ts'

export type AuthPasswordRule =
  | { kind: 'min-length'; value: number }
  | { kind: 'max-length'; value: number }
  | { kind: 'control-characters' }
  | { kind: 'edge-whitespace' }

export interface AuthApiErrorShape {
  readonly name: string
  readonly status: number
  readonly code: string | null
  readonly pointer?: string | null
  readonly retryAfterSeconds?: number | null
  readonly passwordRule?: AuthPasswordRule | null
}

export function isAuthApiError(error: unknown): error is AuthApiErrorShape {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'IdentityApiError' &&
    typeof (error as { status?: unknown }).status === 'number'
  )
}

export function isAuthNetworkError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'IdentityNetworkError'
}

export function formatWait(seconds: number, t: Translate): string {
  if (seconds < 60) return t('wait.seconds', { n: Math.max(1, Math.round(seconds)) })
  return t('wait.minutes', { n: Math.ceil(seconds / 60) })
}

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

export function describeAuthError(error: unknown, t: Translate): string {
  if (isAuthNetworkError(error)) return t('error.network')
  if (!isAuthApiError(error)) return t('error.unknown')
  const retry = error.retryAfterSeconds ?? null
  const wait = retry !== null ? formatWait(retry, t) : null
  switch (error.code) {
    case 'ACCOUNT_LOCKED':
      return wait ? t('error.locked', { wait }) : t('error.lockedNoTime')
    case 'RATE_LIMITED':
      return wait ? t('error.rateLimited', { wait }) : t('error.rateLimitedNoTime')
    case 'PASSWORD_POLICY_VIOLATION': {
      const rule = error.passwordRule ?? null
      if (rule?.kind === 'min-length') return t('error.passwordMinLength', { n: rule.value })
      if (rule?.kind === 'max-length') return t('error.passwordMaxLength', { n: rule.value })
      if (rule?.kind === 'control-characters') return t('error.passwordControl')
      if (rule?.kind === 'edge-whitespace') return t('error.passwordEdgeSpace')
      return t('error.passwordPolicy')
    }
    case 'INPUT_INVALID':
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

export function errorAction(error: unknown): ErrorAction {
  if (!isAuthApiError(error)) return 'show'
  if (error.code === 'LOGIN_TICKET_INVALID' || error.code === 'AUTH_BINDING_EXPIRED' || error.code === 'PASSWORD_CHANGED_LOGIN_REQUIRED') return 'restart'
  if (error.code === 'INVALID_CREDENTIALS') return 'retype-password'
  if (error.code === 'UNAUTHENTICATED' || (error.code === null && error.status === 401)) return 'reauthenticate'
  return 'show'
}

export function isAbort(error: unknown): boolean {
  return isRequestAborted(error)
}

export function inspectAuthError(error: unknown): AuthChannelErrorInfo {
  const apiError = isAuthApiError(error)
  return {
    isApiError: apiError,
    isAbort: isAbort(error),
    status: apiError ? error.status : null,
    code: apiError ? error.code : null,
    retryAfterSeconds: apiError ? (error.retryAfterSeconds ?? null) : null,
    shouldClearPassword: errorAction(error) === 'retype-password' || (apiError && error.status < 500),
  }
}
