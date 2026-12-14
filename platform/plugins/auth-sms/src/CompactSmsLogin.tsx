import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelViewProps, AuthCodeChallenge, AuthCompactProps } from '@jx/platform/contracts'
import { Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import { digits, useSeconds } from './SmsLogin.tsx'

/**
 * 紧凑排版的手机号验证码登录：一页里填手机号、点「获取验证码」、填六位码、登录。
 */
export function CompactSmsLogin({
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  notice,
  onAuthenticated,
  compact,
}: Pick<
  AuthChannelViewProps,
  't' | 'setDocumentTitle' | 'describeError' | 'inspectError' | 'api' | 'notice' | 'onAuthenticated'
> & {
  compact: AuthCompactProps
}) {
  const id = useId()
  const [identifier, setIdentifier] = useState('')
  const [challenge, setChallenge] = useState<AuthCodeChallenge | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'send' | 'login' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [expiresAt, setExpiresAt] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  const remaining = useSeconds(expiresAt)
  const wait = useSeconds(resendAt)
  const request = useRef<AbortController | null>(null)
  const codeField = useRef<HTMLInputElement>(null)
  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    setDocumentTitle('compact.sms.title')
  }, [setDocumentTitle])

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

  const send = () => {
    if (identifier.trim() === '' || wait > 0) return
    void run('send', async (signal) => {
      setCode('')
      const next = await api.requestCode({ identifier: identifier.trim(), channel: 'sms', purpose: 'login' }, signal)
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
      const outcome = await api.loginWithCode({ channel: 'sms', identifier: identifier.trim(), challengeId: challenge.id, code }, signal)
      if (!signal.aborted) onAuthenticated(outcome)
    })
  }

  const info = error ? inspectError(error) : null
  const codeError = info?.isApiError && ['INVALID_CREDENTIALS', 'LOGIN_TICKET_INVALID'].includes(info.code ?? '')
  const problem = error
    ? (codeError ? t('code.invalid') : describeError(error))
    : notice
      ? describeError(notice)
      : null
  const expired = challenge !== null && remaining === 0

  return (
    <section className="jx-cc-view">
      {compact.header(t('compact.sms.title'))}
      <p className="jx-cc-lead">{t('compact.sms.lead')}</p>
      <form onSubmit={submit} aria-busy={busy !== null} className="jx-cc-form" noValidate>
        <label className="jx-cc-field">
          <span className="jx-cc-prefix" aria-hidden="true">+86</span>
          <input
            id={`${id}-identifier`}
            name="tel"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            dir="auto"
            maxLength={32}
            value={identifier}
            placeholder={t('compact.sms.placeholder')}
            aria-label={t('code.phone')}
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
            }}
          />
        </label>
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
