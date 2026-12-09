import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { CircleAlert, KeyRound } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthCodeChallenge, AuthCompactProps } from '@jx/platform/contracts'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { digits, extractEmailDomain, isEmailDomainDisallowed, useSeconds } from './CodeLogin.tsx'

/**
 * 紧凑排版的手机号、邮箱验证码登录：一页里填账号、点「获取验证码」、填六位码、登录。
 *
 * 发码、倒计时、核验和网页登录页的验证码登录是同一套：发码回来的重发等待与有效期照服务端给的，限流时照 Retry-After 等；
 * 改了账号就丢掉已经发的码。配了协议时，登录按钮要勾上协议、码也填齐才能点；「获取验证码」不看协议。
 */
export function CompactCodeLogin({
  mode,
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  notice,
  onAuthenticated,
  compact,
  emailPolicy,
  ssoEmailDomains,
  onSwitchToSso,
}: Pick<
  AuthChannelViewProps,
  't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'notice' | 'onAuthenticated' | 'emailPolicy' | 'ssoEmailDomains' | 'onSwitchToSso'
> & {
  mode: 'sms' | 'email'
  compact: AuthCompactProps
}) {
  const id = useId()
  const phone = mode === 'sms'
  const channel = phone ? 'sms' : 'email'
  const [identifier, setIdentifier] = useState('')
  const [challenge, setChallenge] = useState<AuthCodeChallenge | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'send' | 'login' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [domainRejected, setDomainRejected] = useState(false)
  const [expiresAt, setExpiresAt] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  const remaining = useSeconds(expiresAt)
  const wait = useSeconds(resendAt)
  const request = useRef<AbortController | null>(null)
  const codeField = useRef<HTMLInputElement>(null)
  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    setDocumentTitle(phone ? 'compact.sms.title' : 'compact.email.title')
  }, [setDocumentTitle, phone])

  const run = async (kind: 'send' | 'login', work: (signal: AbortSignal) => Promise<void>) => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(kind)
    setError(null)
    try {
      await work(controller.signal)
    } catch (cause) {
      const info = inspectError(cause)
      if (!controller.signal.aborted && !info.isAbort) {
        setError(cause)
        if (info.isApiError && info.status === 429 && info.retryAfterSeconds) {
          setResendAt(Date.now() + info.retryAfterSeconds * 1000)
        }
      }
    } finally {
      if (request.current === controller && !controller.signal.aborted) {
        request.current = null
        setBusy(null)
      }
    }
  }

  const typedDomain = !phone ? extractEmailDomain(identifier) : null
  const matchedSsoDomain = !phone && typedDomain && onSwitchToSso && (ssoEmailDomains ?? []).includes(typedDomain)
    ? typedDomain
    : null
  const allowedDomainsLabel = !phone && emailPolicy?.enterpriseOnly && emailPolicy.allowedDomains.length > 0
    ? emailPolicy.allowedDomains.map(d => '@' + d).join('、')
    : null

  const send = () => {
    if (identifier.trim() === '' || wait > 0) return
    if (!phone && isEmailDomainDisallowed(identifier, emailPolicy)) {
      setDomainRejected(true)
      return
    }
    setDomainRejected(false)
    void run('send', async (signal) => {
      // 清掉上一轮的码。请求在途时，用户已经粘贴的新码应当保留。
      setCode('')
      const next = await api.requestCode({ identifier: identifier.trim(), channel, purpose: 'login' }, signal)
      if (signal.aborted) return
      const now = Date.now()
      setExpiresAt(now + next.expiresIn * 1000)
      setResendAt(now + next.retryAfter * 1000)
      setChallenge(next)
      codeField.current?.focus()
    })
  }

  const ready = challenge !== null && remaining > 0 && code.length === 6 && compact.accepted && busy === null

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!ready || challenge === null) return
    void run('login', async (signal) => {
      const outcome = await api.loginWithCode({ channel, identifier: identifier.trim(), challengeId: challenge.id, code }, signal)
      if (!signal.aborted) onAuthenticated(outcome)
    })
  }

  const info = error ? inspectError(error) : null
  const codeError = info?.isApiError && ['INVALID_CREDENTIALS', 'LOGIN_TICKET_INVALID'].includes(info.code ?? '')
  const serverDomainError = !phone && allowedDomainsLabel !== null && info?.isApiError && info.status === 400 && info.code === 'INPUT_INVALID'
  const problem = domainRejected || serverDomainError
    ? t('code.domainNotAllowed', { domains: allowedDomainsLabel ?? '' })
    : error
      ? (codeError ? t('code.invalid') : describeError(error))
      : notice
        ? describeError(notice)
        : null
  const expired = challenge !== null && remaining === 0

  return (
    <section className="jx-cc-view">
      {compact.header(t(phone ? 'compact.sms.title' : 'compact.email.title'))}
      <p className="jx-cc-lead">
        {allowedDomainsLabel ? t('code.enterpriseDomainsHint', { domains: allowedDomainsLabel }) : t(phone ? 'compact.sms.lead' : 'compact.email.lead')}
      </p>
      <form onSubmit={submit} aria-busy={busy !== null} className="jx-cc-form" noValidate>
        <label className="jx-cc-field">
          {phone && <span className="jx-cc-prefix" aria-hidden="true">+86</span>}
          <input
            id={`${id}-identifier`}
            name={phone ? 'tel' : 'email'}
            type={phone ? 'tel' : 'email'}
            inputMode={phone ? 'tel' : 'email'}
            autoComplete={phone ? 'tel-national' : 'email'}
            dir="auto"
            maxLength={phone ? 32 : 254}
            value={identifier}
            placeholder={t(phone ? 'compact.sms.placeholder' : 'compact.email.placeholder')}
            aria-label={t(phone ? 'code.phone' : 'code.email')}
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy !== null}
            onChange={(event) => {
              setIdentifier(event.currentTarget.value)
              setChallenge(null)
              setCode('')
              setResendAt(0)
              setExpiresAt(0)
              setError(null)
              setDomainRejected(false)
            }}
          />
        </label>
        {matchedSsoDomain && onSwitchToSso && (
          <Notice tone="neutral" role="status" className="jx-cc-notice">
            <KeyRound size={15} aria-hidden="true" />
            <NoticeDescription>
              {t('code.ssoMatched', { domain: matchedSsoDomain })}{' '}
              <Button type="button" size="sm" variant="outline" onClick={onSwitchToSso}>
                {t('code.goToSso')}
              </Button>
            </NoticeDescription>
          </Notice>
        )}
        <div className="jx-cc-field">
          <input
            ref={codeField}
            id={`${id}-code`}
            name="code"
            type="text"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            placeholder={t('compact.code.placeholder')}
            aria-label={t('code.label')}
            disabled={busy === 'login'}
            onChange={(event) => setCode(digits(event.currentTarget.value))}
          />
          <button type="button" className="jx-cc-action" disabled={identifier.trim() === '' || wait > 0 || busy !== null} onClick={send}>
            {busy === 'send' ? <Spinner /> : null}
            {wait > 0 ? t('compact.code.resendIn', { n: wait }) : t('compact.code.get')}
          </button>
        </div>
        <span role="status" className="jx-sr-only">
          {challenge && !expired ? t('compact.code.sent') : ''}
        </span>
        {expired && !problem && <p className="jx-cc-tip" role="status">{t('code.expired')}</p>}
        {problem && (
          <Notice tone="danger" role="alert" className="jx-cc-notice">
            <CircleAlert aria-hidden="true" />
            <NoticeDescription>{problem}</NoticeDescription>
          </Notice>
        )}
        <Button type="submit" variant="primary" className="jx-cc-primary" disabled={!ready}>
          {busy === 'login' && <Spinner />}
          {t('login.submit')}
        </Button>
      </form>
      {compact.agreement}
      {compact.otherMethods({ size: 'small', note: t('compact.noAccount') })}
    </section>
  )
}
