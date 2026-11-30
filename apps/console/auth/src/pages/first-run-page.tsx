import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, CircleCheck, KeyRound } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import { Field, FieldDescription, FieldGroup, FieldLabel, PasswordInput, Spinner } from '@jx/ui-kit'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { IdentityApiError, type FirstRunState } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { loginPageUrl, parseAuthorizeEntry } from '../lib/entry.ts'
import { describeError, isAbort } from '../lib/errors.ts'
import { navigation } from '../lib/navigation.ts'

export function FirstRunPage() {
  const { t } = useI18n()
  const api = useApi()
  const entry = useMemo(() => parseAuthorizeEntry(window.location.search, window.location.origin), [])
  const [state, setState] = useState<FirstRunState | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const request = useRef<AbortController | null>(null)
  const complete = state === 'complete'
  useDocumentTitle(complete ? 'setup.ready' : 'setup.title')

  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    void api.firstRun(controller.signal).then(next => {
      if (controller.signal.aborted) return
      if (next === 'complete' && entry) navigation.replace(loginPageUrl(entry.returnUrl))
      else setState(next)
    }).catch(cause => { if (!controller.signal.aborted) setError(cause) })
    return () => { controller.abort(); request.current?.abort() }
  }, [api, entry, attempt])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (request.current || (state !== 'local' && state !== 'key')) return
    const form = event.currentTarget
    const data = new FormData(form)
    const username = String(data.get('username') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const confirm = form.elements.namedItem('confirm') as HTMLInputElement
    if (confirm.value !== password) {
      confirm.setCustomValidity(t('password.mismatch'))
      confirm.reportValidity()
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setVisible(false)
    setError(null)
    try {
      await api.createFirstOperator({ username, password, ...(state === 'key' ? { setupKey: String(data.get('setupKey') ?? '') } : {}) }, controller.signal)
      if (!controller.signal.aborted) { form.reset(); setState('complete') }
    } catch (cause) {
      if (controller.signal.aborted || isAbort(cause)) return
      if (cause instanceof IdentityApiError && cause.status === 409 && cause.code === 'CONFLICT') {
        form.reset()
        setState('complete')
      } else setError(cause)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      request.current = null
    }
  }

  const message = error instanceof IdentityApiError && error.code === 'IDENTIFIER_IN_USE' ? t('setup.taken')
    : error instanceof IdentityApiError && error.code === 'INVALID_CREDENTIALS' ? t('setup.resume')
    : error instanceof IdentityApiError && error.status === 403 ? t('setup.wrongKey')
    : error ? describeError(error, t) : null

  return <AuthLayout><section className="jx-step jx-setup">
    <ol className="jx-setup-progress" aria-label={t('setup.progress')}>
      <li aria-current={complete ? undefined : 'step'}><span>{complete ? <Check size={14} /> : '1'}</span>{t('setup.accountStep')}</li>
      <li aria-current={complete ? 'step' : undefined}><span>2</span>{t('setup.doneStep')}</li>
    </ol>
    {complete ? <>
      <CircleCheck className="jx-setup-icon" aria-hidden="true" />
      <ViewHeading>{t('setup.ready')}</ViewHeading><p>{t('setup.next')}</p>
      {entry ? <Button variant="primary" className="jx-auth-submit" onClick={() => navigation.replace(loginPageUrl(entry.returnUrl))}>{t('setup.open')}</Button> : <p>{t('setup.fromConsole')}</p>}
    </> : state === 'installer' ? <>
      <KeyRound className="jx-setup-icon" aria-hidden="true" />
      <ViewHeading>{t('setup.installer')}</ViewHeading><p>{t('setup.installerDetail')}</p>
      {message && <ErrorAlert message={message} />}
      <Button variant="outline" onClick={() => setAttempt(n => n + 1)}>{t('select.retry')}</Button>
    </> : <>
      <ViewHeading>{t('setup.title')}</ViewHeading><p>{t('setup.intro')}</p>
      {message && <ErrorAlert message={message} />}
      {!state ? (message ? <Button variant="outline" onClick={() => setAttempt(n => n + 1)}>{t('select.retry')}</Button>
        : <BusyLine message={t('setup.loading')} />) :
        <form onSubmit={event => void submit(event)} aria-busy={busy}>
          <FieldGroup>
            <Field><FieldLabel htmlFor="setup-name">{t('registration.username')}</FieldLabel>
              <Input id="setup-name" name="username" className="jx-auth-input" required autoComplete="username" autoCapitalize="none" spellCheck={false}
                minLength={3} maxLength={32} pattern={'[a-zA-Z][a-zA-Z0-9_.\\-]{2,31}'} title={t('registration.usernameHint')} aria-describedby="setup-name-hint" />
              <FieldDescription id="setup-name-hint">{t('registration.usernameHint')}</FieldDescription>
            </Field>
            <Field><FieldLabel htmlFor="setup-password">{t('registration.password')}</FieldLabel>
              <PasswordInput id="setup-password" name="password" className="jx-auth-input" autoComplete="new-password" required visible={visible} onVisibleChange={setVisible}
                showLabel={t('password.show')} capsLockLabel={t('login.capsLock')} onChange={e => {
                  const confirm = e.currentTarget.form?.elements.namedItem('confirm') as HTMLInputElement | null
                  confirm?.setCustomValidity('')
                }} />
            </Field>
            <Field><FieldLabel htmlFor="setup-confirm">{t('setup.confirm')}</FieldLabel>
              <Input id="setup-confirm" name="confirm" type="password" className="jx-auth-input" autoComplete="new-password" required onInput={e => e.currentTarget.setCustomValidity('')} />
            </Field>
            {state === 'key' && <Field><FieldLabel htmlFor="setup-key">{t('setup.key')}</FieldLabel>
              <Input id="setup-key" name="setupKey" type="password" className="jx-auth-input" autoComplete="off" required aria-describedby="setup-key-hint" />
              <FieldDescription id="setup-key-hint">{t('setup.keyHint')}</FieldDescription></Field>}
          </FieldGroup>
          <Button variant="primary" className="jx-auth-submit" type="submit" disabled={busy}>{busy && <Spinner />}{t('setup.create')}</Button>
        </form>}
    </>}
  </section></AuthLayout>
}
