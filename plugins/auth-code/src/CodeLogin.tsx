import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, CircleAlert, CircleCheck, KeyRound } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthCodeChallenge, AuthEmailPolicy } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldLabel, Notice, NoticeDescription, PasswordInput, Spinner } from '@jx/ui-kit'

export type CodeMode = 'email' | 'sms' | 'register'

/** 提取邮箱里的域名部分（小写，不含 @）；还没有合法的 @域名 时返回 null。 */
export function extractEmailDomain(value: string): string | null {
  const trimmed = value.trim().toLowerCase()
  const at = trimmed.lastIndexOf('@')
  if (at <= 0 || at === trimmed.length - 1) return null
  const domain = trimmed.slice(at + 1)
  return domain.includes('.') && !/\s/.test(domain) ? domain : null
}

export function isEmailDomainDisallowed(value: string, policy?: AuthEmailPolicy | null): boolean {
  if (!policy?.enterpriseOnly || policy.allowedDomains.length === 0) return false
  const domain = extractEmailDomain(value)
  if (!domain) return false
  return !policy.allowedDomains.includes(domain)
}

/** 只留数字（全角数字先换成半角），最多六位。 */
export function digits(value: string) {
  return value.normalize('NFKC').replace(/\D/g, '').slice(0, 6)
}

/** 一个真实输入框接收键盘、剪贴板和系统自动填充，六格仅呈现同一个值。 */
function CodeDigits({
  value,
  onChange,
  disabled,
  label,
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
  label: string
}) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const needsFocus = useRef(true)
  useEffect(() => {
    if (!disabled && needsFocus.current) {
      inputRef.current?.focus({ preventScroll: true })
      needsFocus.current = false
    }
  }, [disabled])
  const [cursor, setCursor] = useState(0)
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="jx-code-grid">
        <input
          id={id}
          ref={inputRef}
          type="text"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          name="code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={value}
          disabled={disabled}
          required
          onChange={(event) => onChange(digits(event.currentTarget.value))}
          onSelect={(event) => setCursor(Math.min(event.currentTarget.selectionStart ?? value.length, 5))}
          onPaste={(event) => {
            event.preventDefault()
            const input = event.currentTarget
            const start = input.selectionStart ?? value.length
            const end = input.selectionEnd ?? start
            const pasted = digits(event.clipboardData.getData('text'))
            onChange(pasted.length === 6 ? pasted : digits(value.slice(0, start) + pasted + value.slice(end)))
          }}
        />
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} aria-hidden="true" data-cursor={index === cursor}>
            {value[index] || '\u00a0'}
          </span>
        ))}
      </div>
    </Field>
  )
}

/** 离截止时刻还有几秒，每半秒更新一次；截止时刻是 0 表示没有。 */
export function useSeconds(deadline: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!deadline) return
    setNow(Date.now())
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= deadline) window.clearInterval(timer)
    }, 500)
    return () => window.clearInterval(timer)
  }, [deadline])
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

function StepHeading({ id, children }: { id?: string; children: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <h1 ref={ref} id={id} tabIndex={-1} className="jx-view-heading">
      {children}
    </h1>
  )
}

export function CodeLogin({
  mode,
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  onBack,
  onAuthenticated,
  emailPolicy,
  ssoEmailDomains,
  onSwitchToSso,
}: Pick<
  AuthChannelViewProps,
  't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'onBack' | 'onAuthenticated' | 'emailPolicy' | 'ssoEmailDomains' | 'onSwitchToSso'
> & {
  mode: CodeMode
}) {
  const id = useId()
  const registration = mode === 'register'
  const phone = mode === 'sms'
  const [identifier, setIdentifier] = useState('')
  const [username, setUsername] = useState('')
  // 注册时设的密码。输入框不受控：受控的输入框会被 React 把值同步成 DOM 上的 value 属性，密码就以明文出现在
  // 页面结构里。提交第一步时从输入框读进这里；进到验证码那一步输入框卸载，注册时从这里取；回来修改时写回输入框。
  const password = useRef('')
  const passwordField = useRef<HTMLInputElement | null>(null)
  const attachPassword = useCallback((node: HTMLInputElement | null) => {
    passwordField.current = node
    if (node && node.value === '' && password.current) node.value = password.current
  }, [])
  const [visible, setVisible] = useState(false)
  const [challenge, setChallenge] = useState<AuthCodeChallenge | null>(null)
  const [editing, setEditing] = useState(false)
  const [code, setCode] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [domainRejected, setDomainRejected] = useState(false)
  const [expiresAt, setExpiresAt] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  const remaining = useSeconds(expiresAt)
  const wait = useSeconds(resendAt)
  const verifying = challenge !== null && !editing
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const channel = phone ? 'sms' : 'email'
  const title = done
    ? 'registration.done'
    : verifying
      ? phone
        ? 'code.verifyPhone'
        : 'code.verifyEmail'
      : registration
        ? 'registration.title'
        : phone
          ? 'code.phoneTitle'
          : 'code.emailTitle'

  useEffect(() => {
    setDocumentTitle(title)
  }, [setDocumentTitle, title])

  const back = () => {
    if (!verifying || done) return onBack()
    request.current?.abort()
    request.current = null
    setEditing(true)
    setCode('')
    setError(null)
    setBusy(false)
  }

  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(null)
    try {
      await work(controller.signal)
    } catch (cause) {
      const info = inspectError(cause)
      if (!controller.signal.aborted && !info.isAbort) {
        setError(cause)
        // 存储层在验证邮箱后才查重。冲突会消耗旧码，返回表单后需重新验证。
        if (registration && info.isApiError && info.code === 'IDENTIFIER_IN_USE') {
          setChallenge(null)
          setExpiresAt(0)
          setEditing(true)
          setCode('')
        }
        if (info.isApiError && info.status === 429 && info.retryAfterSeconds) {
          setResendAt(Date.now() + info.retryAfterSeconds * 1000)
        }
      }
    } finally {
      if (request.current === controller && !controller.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  const typedDomain = !phone ? extractEmailDomain(identifier) : null
  const matchedSsoDomain = mode === 'email' && typedDomain && onSwitchToSso && (ssoEmailDomains ?? []).includes(typedDomain)
    ? typedDomain
    : null
  const allowedDomainsLabel = emailPolicy?.enterpriseOnly && emailPolicy.allowedDomains.length > 0
    ? emailPolicy.allowedDomains.map(d => '@' + d).join('、')
    : null

  const send = () => {
    if (!phone && isEmailDomainDisallowed(identifier, emailPolicy)) {
      setDomainRejected(true)
      return Promise.resolve()
    }
    setDomainRejected(false)
    return run(async (signal) => {
      const next = await api.requestCode(
        { identifier: identifier.trim(), channel, purpose: registration ? 'register' : 'login' },
        signal,
      )
      if (signal.aborted) return
      const now = Date.now()
      setExpiresAt(now + next.expiresIn * 1000)
      setResendAt(now + next.retryAfter * 1000)
      setCode('')
      setVisible(false)
      setEditing(false)
      setChallenge(next)
    })
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!verifying) {
      if (registration) password.current = passwordField.current?.value ?? ''
      if (challenge && remaining) {
        setEditing(false)
        setVisible(false)
        setError(null)
      } else if (!wait) void send()
      return
    }
    if (code.length !== 6 || !remaining) return
    void run(async (signal) => {
      if (registration) {
        await api.registerWithCode(
          { email: identifier.trim(), username: username.trim(), password: password.current, challengeId: challenge.id, code },
          signal,
        )
        if (!signal.aborted) {
          setDone(true)
          password.current = ''
          setCode('')
          setChallenge(null)
          setExpiresAt(0)
          setResendAt(0)
        }
      } else {
        const outcome = await api.loginWithCode(
          { channel, identifier: identifier.trim(), challengeId: challenge.id, code },
          signal,
        )
        if (!signal.aborted) onAuthenticated(outcome)
      }
    })
  }

  if (done) {
    return (
      <section className="jx-step">
        <CircleCheck className="jx-success-mark" aria-hidden="true" />
        <StepHeading>{t('registration.done')}</StepHeading>
        <p className="jx-muted-copy">{t('registration.success')}</p>
        <Button variant="primary" className="jx-auth-submit" onClick={onBack}>
          {t('registration.toLogin')}
        </Button>
      </section>
    )
  }

  const errorInfo = error ? inspectError(error) : null
  const codeError =
    verifying &&
    errorInfo?.isApiError &&
    ['INVALID_CREDENTIALS', 'LOGIN_TICKET_INVALID'].includes(errorInfo.code ?? '')
  const registrationConflict = registration && errorInfo?.isApiError && errorInfo.code === 'IDENTIFIER_IN_USE'
  const serverDomainError =
    !phone &&
    allowedDomainsLabel !== null &&
    errorInfo?.isApiError &&
    errorInfo.status === 400 &&
    errorInfo.code === 'INPUT_INVALID'
  const feedback = domainRejected || serverDomainError
    ? t('code.domainNotAllowed', { domains: allowedDomainsLabel ?? '' })
    : codeError
      ? t('code.invalid')
      : registrationConflict
        ? t('registration.conflict')
        : describeError(error)

  return (
    <section className="jx-step" aria-labelledby={id + '-heading'}>
      {(mode !== 'sms' || verifying) && (
        <button type="button" className="jx-back" onClick={back}>
          <ArrowLeft aria-hidden="true" />
          {t(verifying ? 'code.edit' : 'select.back')}
        </button>
      )}
      {(mode !== 'sms' || verifying) && <StepHeading id={id + '-heading'}>{t(title)}</StepHeading>}
      {mode === 'sms' && !verifying && (
        <h2 id={id + '-heading'} className="jx-sr-only">
          {t(title)}
        </h2>
      )}
      {verifying ? (
        <p className="jx-muted-copy">
          {t('code.sent')} <bdi className="jx-sent-target">{identifier.trim()}</bdi>
        </p>
      ) : (
        mode !== 'sms' && (
          <p className="jx-muted-copy">
            {t(registration ? 'registration.description' : 'code.emailDescription')}
          </p>
        )
      )}
      {error || domainRejected ? (
        <Notice tone="danger" role="alert">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>{feedback}</NoticeDescription>
        </Notice>
      ) : null}
      <form onSubmit={submit} aria-busy={busy} className="jx-step">
        {verifying ? (
          <>
            <CodeDigits key={challenge.id} label={t('code.label')} value={code} onChange={setCode} disabled={busy} />
            <div className="jx-otp-status">
              <span>{remaining ? t('code.validFor', { n: remaining }) : t('code.expired')}</span>
              <Button type="button" variant="ghost" size="sm" className="jx-auth-link-btn" disabled={busy || wait > 0} onClick={() => void send()}>
                {wait > 0 ? t('code.resendIn', { n: wait }) : t('code.resend')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Field>
              <FieldLabel htmlFor={id + '-identifier'}>{t(phone ? 'code.phone' : 'code.email')}</FieldLabel>
              <Input
                id={id + '-identifier'}
                name={phone ? 'tel' : 'email'}
                type={phone ? 'tel' : 'email'}
                autoComplete={phone ? 'tel' : 'email'}
                dir="auto"
                className="jx-auth-input"
                required
                maxLength={phone ? 32 : 254}
                value={identifier}
                placeholder={t(phone ? 'code.phonePlaceholder' : 'code.emailPlaceholder')}
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy}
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
              {!phone && allowedDomainsLabel && (
                <FieldDescription>{t('code.enterpriseDomainsHint', { domains: allowedDomainsLabel })}</FieldDescription>
              )}
            </Field>
            {matchedSsoDomain && onSwitchToSso && (
              <Notice tone="neutral" role="status">
                <KeyRound size={16} aria-hidden="true" />
                <NoticeDescription>
                  {t('code.ssoMatched', { domain: matchedSsoDomain })}{' '}
                  <Button type="button" size="sm" variant="outline" onClick={onSwitchToSso}>
                    {t('code.goToSso')}
                  </Button>
                </NoticeDescription>
              </Notice>
            )}
            {registration && (
              <>
                <Field>
                  <FieldLabel htmlFor={id + '-username'}>{t('registration.username')}</FieldLabel>
                  <Input
                    id={id + '-username'}
                    name="username"
                    autoComplete="username"
                    className="jx-auth-input"
                    required
                    maxLength={32}
                    pattern={'[a-zA-Z][a-zA-Z0-9_.\\-]{2,31}'}
                    aria-describedby={id + '-username-hint'}
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={busy}
                    value={username}
                    onChange={(event) => setUsername(event.currentTarget.value)}
                  />
                  <FieldDescription id={id + '-username-hint'}>{t('registration.usernameHint')}</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor={id + '-password'}>{t('registration.password')}</FieldLabel>
                  <PasswordInput
                    ref={attachPassword}
                    id={id + '-password'}
                    name="password"
                    autoComplete="new-password"
                    className="jx-auth-input"
                    required
                    minLength={8}
                    disabled={busy}
                    visible={visible}
                    onVisibleChange={setVisible}
                    showLabel={t('login.showPassword')}
                    capsLockLabel={t('login.capsLock')}
                  />
                </Field>
              </>
            )}
          </>
        )}
        <Button
          type="submit"
          variant="primary"
          className="jx-auth-submit"
          disabled={busy || (verifying ? !remaining || code.length !== 6 : (!challenge || !remaining) && wait > 0)}
        >
          {busy && <Spinner />}
          {t(
            verifying
              ? registration
                ? 'registration.verify'
                : 'code.signIn'
              : registration || (challenge && remaining)
                ? 'registration.continue'
                : 'code.send',
          )}
        </Button>
        {!verifying && (!challenge || !remaining) && wait > 0 && (
          <p className="jx-muted-copy jx-small-copy">{t('code.resendIn', { n: wait })}</p>
        )}
      </form>
    </section>
  )
}
