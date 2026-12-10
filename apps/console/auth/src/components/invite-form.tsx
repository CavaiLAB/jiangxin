import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { useI18n } from '../i18n/i18n.tsx'
import { IdentityApiError, type CodeChallenge, type InvitationApplicationInput, type SubmittedInvitation } from '../lib/api.ts'
import { describeError, isAbort } from '../lib/errors.ts'
import { ErrorAlert } from './feedback.tsx'

export function InviteForm({ lockedEmail, sendCode, apply, onSubmitted }: {
  lockedEmail: string | null
  sendCode: (email: string, signal: AbortSignal) => Promise<CodeChallenge>
  apply: (input: InvitationApplicationInput, signal: AbortSignal) => Promise<SubmittedInvitation>
  onSubmitted: (result: SubmittedInvitation) => void
}) {
  const { t } = useI18n()
  const [email, setEmail] = useState(lockedEmail ?? '')
  const [code, setCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [remark, setRemark] = useState('')
  const [challenge, setChallenge] = useState<{ id: string; expiresAt: number } | null>(null)
  const [retryAt, setRetryAt] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [busy, setBusy] = useState<'send' | 'apply' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [invalidFields, setInvalidFields] = useState(false)
  const inflight = useRef<AbortController | null>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const codeInput = useRef<HTMLInputElement>(null)

  useEffect(() => () => inflight.current?.abort(), [])
  const retryIn = Math.max(0, Math.ceil((retryAt - now) / 1000))
  const expiresAt = challenge?.expiresAt ?? 0
  const ticking = retryIn > 0 || expiresAt > now
  useEffect(() => {
    if (!ticking) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [ticking])

  const send = async () => {
    const input = emailInput.current
    if (inflight.current || Date.now() < retryAt || !input?.reportValidity()) return
    const controller = new AbortController()
    inflight.current = controller
    setBusy('send')
    setError(null)
    setInvalidFields(false)
    try {
      const next = await sendCode(email.trim(), controller.signal)
      if (controller.signal.aborted) return
      const sentAt = Date.now()
      setNow(sentAt)
      setRetryAt(sentAt + Math.max(60, next.retryAfter) * 1000)
      setChallenge({ id: next.id, expiresAt: sentAt + next.expiresIn * 1000 })
      setCode('')
      codeInput.current?.focus()
    } catch (error) {
      if (controller.signal.aborted || isAbort(error)) return
      setError(error)
      if (error instanceof IdentityApiError && error.status === 429 && error.retryAfterSeconds) {
        const failedAt = Date.now()
        setNow(failedAt)
        setRetryAt(failedAt + error.retryAfterSeconds * 1000)
      }
    } finally {
      inflight.current = null
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inflight.current || !challenge || challenge.expiresAt <= Date.now()) return
    if (!displayName.trim()) {
      setInvalidFields(true)
      return
    }
    const controller = new AbortController()
    inflight.current = controller
    setBusy('apply')
    setError(null)
    setInvalidFields(false)
    try {
      const result = await apply({ email: email.trim(), challengeId: challenge.id, code, displayName: displayName.trim(), password, remark: remark.trim() || undefined }, controller.signal)
      if (!controller.signal.aborted) onSubmitted(result)
    } catch (error) {
      if (!controller.signal.aborted && !isAbort(error)) setError(error)
    } finally {
      inflight.current = null
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  return (
    <form className="jx-invite-form" onSubmit={event => void submit(event)}>
      <div className="jx-invite-field" data-locked={lockedEmail !== null}>
        <input ref={emailInput} type="email" required autoComplete="email" aria-label={t('invite.email')} placeholder={t('invite.email')} value={email} readOnly={lockedEmail !== null || busy !== null} onChange={event => {
          setEmail(event.currentTarget.value)
          setChallenge(null)
          setCode('')
          setError(null)
        }} />
        {lockedEmail && <span className="jx-org-pill jx-org-pill-blue">{t('invite.lockedEmail')}</span>}
      </div>
      <div className="jx-invite-field">
        <input ref={codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} aria-label={t('invite.code')} placeholder={t('invite.code')} value={code} readOnly={busy === 'apply'} onChange={event => setCode(event.currentTarget.value.replace(/\D/g, ''))} />
        <button type="button" className="jx-cc-action" disabled={busy !== null || retryIn > 0} onClick={() => void send()}>{t(busy === 'send' ? 'invite.sending' : retryIn > 0 ? 'invite.resendIn' : 'invite.sendCode', { n: retryIn })}</button>
      </div>
      {challenge && <p role="status" className="jx-invite-field-hint">{t(expiresAt <= now ? 'invite.codeExpired' : 'invite.codeSent')}</p>}
      <div className="jx-invite-field">
        <input required autoComplete="name" maxLength={200} aria-label={t('invite.name')} placeholder={t('invite.name')} value={displayName} onChange={event => { setDisplayName(event.currentTarget.value); setInvalidFields(false) }} />
      </div>
      <div className="jx-invite-field">
        <input type="password" required autoComplete="new-password" aria-label={t('invite.password')} placeholder={t('invite.password')} value={password} onChange={event => setPassword(event.currentTarget.value)} />
      </div>
      <div className="jx-invite-field">
        <input aria-label={t('invite.remark')} placeholder={t('invite.remark')} value={remark} onChange={event => setRemark(event.currentTarget.value)} />
      </div>
      {invalidFields && <ErrorAlert message={t('invite.nameRequired')} />}
      {error !== null && <ErrorAlert message={describeError(error, t)} />}
      <Button type="submit" variant="primary" className="jx-cc-primary" disabled={busy !== null || !challenge || expiresAt <= now}>{t(busy === 'apply' ? 'invite.submitting' : 'invite.submit')}</Button>
    </form>
  )
}
