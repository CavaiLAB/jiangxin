import { describe, expect, it } from 'vitest'
import { IdentityApiError, IdentityNetworkError } from '../src/lib/api.ts'
import { describeError, errorAction, formatWait } from '../src/lib/errors.ts'
import { translator } from '../src/i18n/i18n.tsx'

const zh = translator('zh-CN')
const en = translator('en-US')
const error = (status: number, code: string | null, extra: ConstructorParameters<typeof IdentityApiError>[2] = {}) => new IdentityApiError(status, code, extra)

describe('错误码到文案', () => {
  it('账号不存在和密码错是同一句，不说还剩几次', () => {
    expect(describeError(error(401, 'INVALID_CREDENTIALS'), zh)).toBe('账号或密码不正确。')
    expect(describeError(error(401, 'INVALID_CREDENTIALS'), en)).toBe('The account or password is incorrect.')
  })

  it('锁定读 Retry-After，换成分钟或秒', () => {
    expect(describeError(error(423, 'ACCOUNT_LOCKED', { retryAfterSeconds: 900 }), zh)).toBe('尝试次数过多，账号已暂时锁定。请 15 分钟后再试，或联系管理员。')
    expect(describeError(error(423, 'ACCOUNT_LOCKED', { retryAfterSeconds: 42 }), en)).toBe('Too many attempts. The account is temporarily locked. Try again in 42 seconds, or contact your administrator.')
    expect(describeError(error(423, 'ACCOUNT_LOCKED'), zh)).toBe('尝试次数过多，账号已暂时锁定。请稍后再试，或联系管理员。')
  })

  it('限流：带码或只有 429 都读 Retry-After', () => {
    expect(describeError(error(429, 'RATE_LIMITED', { retryAfterSeconds: 61 }), zh)).toBe('操作太频繁，请 2 分钟后再试。')
    expect(describeError(error(429, null, { retryAfterSeconds: 5 }), zh)).toBe('操作太频繁，请 5 秒后再试。')
    expect(describeError(error(429, null), zh)).toBe('操作太频繁，请稍后再试。')
  })

  it('密码策略照规则说', () => {
    expect(describeError(error(422, 'PASSWORD_POLICY_VIOLATION', { passwordRule: { kind: 'min-length', value: 12 } }), zh)).toBe('新密码至少要 12 个字符。')
    expect(describeError(error(422, 'PASSWORD_POLICY_VIOLATION', { passwordRule: { kind: 'max-length', value: 128 } }), en)).toBe('The new password must be at most 128 characters.')
    expect(describeError(error(422, 'PASSWORD_POLICY_VIOLATION', { passwordRule: { kind: 'edge-whitespace' } }), zh)).toBe('新密码的开头和结尾不能是空格。')
    expect(describeError(error(422, 'PASSWORD_POLICY_VIOLATION'), zh)).toBe('新密码不符合密码策略，请换一个。')
    expect(describeError(error(409, 'PASSWORD_CHANGED_LOGIN_REQUIRED'), en)).toBe('Your new password has been saved. Sign in again with your new password.')
    expect(describeError(error(422, 'PASSWORD_REUSED'), zh)).toBe('新密码不能和最近用过的密码相同。')
  })

  it('INPUT_INVALID：client_id 不对是应用的问题，别的请刷新', () => {
    expect(describeError(error(400, 'INPUT_INVALID', { pointer: '#/client_id' }), zh)).toBe('应用发来的登录请求无效，请回到应用重新登录。')
    expect(describeError(error(400, 'INPUT_INVALID'), zh)).toBe('请求没有通过校验，请刷新页面后重试。')
  })

  it.each([
    ['ACCOUNT_DISABLED', 403, '这个账号已停用，请联系管理员。'],
    ['TENANT_NOT_ACTIVE', 403, '所属企业现在不能登录，请联系企业管理员或平台运营。'],
    ['NO_AVAILABLE_TENANT', 403, '这个账号还没有加入任何企业，请联系企业管理员。'],
    ['CAPTCHA_REQUIRED', 400, '当前的登录策略要求图形验证码，这个页面还不支持，请联系管理员。'],
    ['MFA_UNAVAILABLE', 503, '这个账号需要二次验证，二次验证现在不可用，请稍后再试。'],
    ['LOGIN_TICKET_INVALID', 400, '登录已失效：停留得太久，或者已经在别处完成。请重新登录。'],
    ['BAD_GATEWAY', 502, '身份服务暂时不可用，请稍后再试。'],
  ])('%s', (code, status, text) => {
    expect(describeError(error(status, code), zh)).toBe(text)
  })

  it('认不出的码按状态归类；网络错误单独一句', () => {
    expect(describeError(error(503, 'SOMETHING_NEW'), zh)).toBe('身份服务暂时不可用，请稍后再试。')
    expect(describeError(error(409, 'SOMETHING_NEW'), zh)).toBe('这一步没有完成，请稍后再试。')
    expect(describeError(new IdentityNetworkError('x'), en)).toBe('Network error. Check your connection and try again.')
    expect(describeError(new Error('x'), zh)).toBe('这一步没有完成，请稍后再试。')
  })

  it('等待时间', () => {
    expect(formatWait(0.4, zh)).toBe('1 秒')
    expect(formatWait(59, zh)).toBe('59 秒')
    expect(formatWait(60, zh)).toBe('1 分钟')
    expect(formatWait(61, en)).toBe('2 minutes')
  })
})

describe('错误以后页面怎么办', () => {
  it.each([
    [error(400, 'LOGIN_TICKET_INVALID'), 'restart'],
    [error(410, 'AUTH_BINDING_EXPIRED'), 'restart'],
    [error(401, 'INVALID_CREDENTIALS'), 'retype-password'],
    [error(401, 'UNAUTHENTICATED'), 'reauthenticate'],
    [error(401, null), 'reauthenticate'],
    [error(423, 'ACCOUNT_LOCKED'), 'show'],
    [new IdentityNetworkError('x'), 'show'],
  ])('%s → %s', (value, action) => {
    expect(errorAction(value)).toBe(action)
  })
})
