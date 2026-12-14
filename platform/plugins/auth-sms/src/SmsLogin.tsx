import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, CircleAlert } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthCodeChallenge } from '@jx/platform/contracts'
import { Field, FieldLabel, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'

/** 只留数字（全角数字先换成半角），最多六位。 */
export function digits(value: string) {
  return value.normalize('NFKC').replace(/\D/g, '').slice(0, 6)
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

export function SmsLogin({
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  onAuthenticated,
}: Pick<
  AuthChannelViewProps,
  't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'onAuthenticated'
>) {
  const id = useId()
  const [identifier, setIdentifier] = useState('')
  const [challenge, setChallenge] = useState<AuthCodeChallenge | null>(null)
  const [editing, setEditing] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [expiresAt, setExpiresAt] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  const remaining = useSeconds(expiresAt)
  const wait = useSeconds(resendAt)
  const verifying = challenge !== null && !editing
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const title = verifying ? 'code.verifyPhone' : 'code.phoneTitle'

  useEffect(() => {
    setDocumentTitle(title)
  }, [setDocumentTitle, title])

  const back = () => {
    if (!verifying) return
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

  const send = () =>
    run(async (signal) => {
      const next = await api.requestCode(
        { identifier: identifier.trim(), channel: 'sms', purpose: 'login' },
        signal,
      )
      if (signal.aborted) return
      const now = Date.now()
      setExpiresAt(now + next.expiresIn * 1000)
      setResendAt(now + next.retryAfter * 1000)
      setCode('')
      setEditing(false)
      setChallenge(next)
    })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!verifying) {
      if (challenge && remaining) {
        setEditing(false)
        setError(null)
      } else if (!wait) void send()
      return
    }
    if (code.length !== 6 || !remaining) return
    void run(async (signal) => {
      const outcome = await api.loginWithCode(
        { channel: 'sms', identifier: identifier.trim(), challengeId: challenge.id, code },
        signal,
      )
      if (!signal.aborted) onAuthenticated(outcome)
    })
  }

  const errorInfo = error ? inspectError(error) : null
  const codeError =
    verifying &&
    errorInfo?.isApiError &&
    ['INVALID_CREDENTIALS', 'LOGIN_TICKET_INVALID'].includes(errorInfo.code ?? '')
  const feedback = codeError ? t('code.invalid') : describeError(error)

  return (
    <section className="jx-step" aria-labelledby={id + '-heading'}>
      {verifying && (
        <button type="button" className="jx-back" onClick={back}>
          <ArrowLeft aria-hidden="true" />
          {t('code.edit')}
        </button>
      )}
      {verifying ? (
        <StepHeading id={id + '-heading'}>{t(title)}</StepHeading>
      ) : (
        <h2 id={id + '-heading'} className="jx-sr-only">
          {t(title)}
        </h2>
      )}
      {verifying && (
        <p className="jx-muted-copy">
          {t('code.sent')} <bdi className="jx-sent-target">{identifier.trim()}</bdi>
        </p>
      )}
      {error ? (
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
          <Field>
            <FieldLabel htmlFor={id + '-identifier'}>{t('code.phone')}</FieldLabel>
            <Input
              id={id + '-identifier'}
              name="tel"
              type="tel"
              autoComplete="tel"
              dir="auto"
              className="jx-auth-input"
              required
              maxLength={32}
              value={identifier}
              placeholder={t('code.phonePlaceholder')}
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
              }}
            />
          </Field>
        )}
        <Button
          type="submit"
          variant="primary"
          className="jx-auth-submit"
          disabled={busy || (verifying ? !remaining || code.length !== 6 : (!challenge || !remaining) && wait > 0)}
        >
          {busy && <Spinner />}
          {t(verifying ? 'code.signIn' : challenge && remaining ? 'registration.continue' : 'code.send')}
        </Button>
        {!verifying && (!challenge || !remaining) && wait > 0 && (
          <p className="jx-muted-copy jx-small-copy">{t('code.resendIn', { n: wait })}</p>
        )}
      </form>
    </section>
  )
}
