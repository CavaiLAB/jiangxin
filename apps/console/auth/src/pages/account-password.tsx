import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Field, FieldGroup, FieldLabel, FormInput, PasswordInput, Spinner } from '@jx/ui-kit'
import { accountHint } from '../../../shared/account-password'
import { AuthLayout, ViewHeading } from '../components/auth-layout'
import { ErrorAlert } from '../components/feedback'
import { useDocumentTitle, useI18n } from '../i18n/i18n'
import { IdentityApiError } from '../lib/api'
import { useApi } from '../lib/api-context'
import { describeError, isAbort } from '../lib/errors'
import { InvalidEntry } from './invalid-entry'

export function AccountPasswordPage() {
  const { t } = useI18n()
  const api = useApi()
  const [hint] = useState(() => location.search ? null : accountHint(location.hash))
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)
  useDocumentTitle(changed ? 'accountPassword.done' : 'accountPassword.title')
  useEffect(() => {
    if (hint) history.replaceState(null, '', location.pathname)
    return () => active.current?.abort()
  }, [hint])
  if (!hint || !api.changeOwnPassword) return <InvalidEntry />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (active.current || !hint || !api.changeOwnPassword) return
    const form = event.currentTarget
    const data = new FormData(form)
    const identifier = String(data.get('identifier') ?? '').trim()
    const current = String(data.get('current') ?? '')
    const next = String(data.get('next') ?? '')
    if (!identifier) return setError(t('login.identifierRequired'))
    if (next !== data.get('confirm')) return setError(t('password.mismatch'))
    if (next === current) return setError(t('accountPassword.same'))
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      await api.changeOwnPassword({ ...hint, identifier, current, next }, controller.signal)
      if (!controller.signal.aborted) { form.reset(); setChanged(true) }
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) return
      const code = err instanceof IdentityApiError ? err.code : null
      setError(code === 'ACCOUNT_CHANGED' ? t('accountPassword.mismatch')
        : code === 'LOGIN_REQUIRED' ? t('accountPassword.initial') : describeError(err, t))
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <AuthLayout>
    <section aria-labelledby="account-title" className="jx-stack-lg">
      <div className="jx-stack-sm">
        <ViewHeading id="account-title">{t(changed ? 'accountPassword.done' : 'accountPassword.title')}</ViewHeading>
        <p className="jx-muted-copy jx-small-copy" role={changed ? 'status' : undefined}>
          {t(changed ? 'accountPassword.return' : 'accountPassword.hint')}
        </p>
      </div>
      {error && <ErrorAlert message={error} />}
      {!changed && <form className="jx-auth-form" onSubmit={submit} aria-busy={busy}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="identifier">{t('accountPassword.account')}</FieldLabel>
            <FormInput id="identifier" name="identifier" autoComplete="username" className="jx-auth-input"
              placeholder={t('login.identifier')} required disabled={busy} />
          </Field>
          {([['current', 'accountPassword.current'], ['next', 'password.new'], ['confirm', 'password.confirm']] as const)
            .map(([name, label]) => <Field key={name}>
              <FieldLabel htmlFor={name}>{t(label)}</FieldLabel>
              <PasswordInput id={name} name={name} autoComplete={name === 'current' ? 'current-password' : 'new-password'}
                className="jx-auth-input" showLabel={t('password.show')} capsLockLabel={t('login.capsLock')} required disabled={busy} />
            </Field>)}
        </FieldGroup>
        <Button type="submit" variant="primary" className="jx-auth-submit" disabled={busy}>
          {busy && <Spinner />}{t(busy ? 'password.submitting' : 'accountPassword.submit')}
        </Button>
      </form>}
    </section>
  </AuthLayout>
}
