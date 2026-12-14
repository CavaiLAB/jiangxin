import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Field, FieldError, FieldGroup, FieldLabel, PasswordInput, Spinner } from '@jx/ui-kit'
import { ViewHeading } from './auth-layout.tsx'
import { ErrorAlert } from './feedback.tsx'
import { useI18n } from './i18n.tsx'

export function ChangePasswordForm({ onSubmit, error, actions }: {
  onSubmit: (newPassword: string) => Promise<void>
  error: string | null
  actions: ReactNode
}) {
  const { t } = useI18n()
  const id = useId()
  const newRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)
  const [visible, setVisible] = useState(false)
  const [problem, setProblem] = useState<{ field: 'new' | 'confirm'; message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const ids = { new: `${id}-new`, confirm: `${id}-confirm`, error: `${id}-error` }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const next = newRef.current?.value ?? ''
    const confirm = confirmRef.current?.value ?? ''
    if (next === '') {
      setProblem({ field: 'new', message: t('password.newRequired') })
      return newRef.current?.focus()
    }
    if (confirm === '') {
      setProblem({ field: 'confirm', message: t('password.confirmRequired') })
      return confirmRef.current?.focus()
    }
    if (next !== confirm) {
      setProblem({ field: 'confirm', message: t('password.mismatch') })
      clear(confirmRef)
      return confirmRef.current?.focus()
    }
    setProblem(null)
    setBusy(true)
    setVisible(false)
    try {
      await onSubmit(next)
    } finally {
      setBusy(false)
      clear(newRef, confirmRef)
    }
  }

  const fieldError = (field: 'new' | 'confirm') => (problem?.field === field ? <FieldError id={ids.error}>{problem.message}</FieldError> : null)
  return (
    <section aria-labelledby={`${id}-heading`} className="jx-stack-lg">
      <div className="jx-stack-sm">
        <ViewHeading id={`${id}-heading`}>{t('password.heading')}</ViewHeading>
        <p className="jx-muted-copy jx-small-copy">{t('password.description')}</p>
      </div>
      {error && <ErrorAlert message={error} />}
      <form noValidate onSubmit={event => void submit(event)} aria-busy={busy} className="jx-auth-form">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={ids.new}>{t('password.new')}</FieldLabel>
            <PasswordInput
              ref={newRef}
              id={ids.new}
              name="new-password"
              autoComplete="new-password"
              className="jx-auth-input"
              visible={visible}
              onVisibleChange={setVisible}
              showLabel={t('password.show')}
              capsLockLabel={t('login.capsLock')}
              aria-invalid={problem?.field === 'new' || undefined}
              aria-describedby={problem?.field === 'new' ? ids.error : undefined}
            />
            {fieldError('new')}
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.confirm}>{t('password.confirm')}</FieldLabel>
            <PasswordInput
              ref={confirmRef}
              id={ids.confirm}
              name="confirm-password"
              autoComplete="new-password"
              className="jx-auth-input"
              visible={visible}
              onVisibleChange={setVisible}
              showLabel={t('password.show')}
              aria-invalid={problem?.field === 'confirm' || undefined}
              aria-describedby={problem?.field === 'confirm' ? ids.error : undefined}
            />
            {fieldError('confirm')}
          </Field>
        </FieldGroup>
        <Button type="submit" variant="primary" className="jx-auth-submit" disabled={busy}>
          {busy && <Spinner />}
          {t('password.submit')}
        </Button>
        <span role="status" className="jx-sr-only">{busy ? t('password.submitting') : ''}</span>
      </form>
      <div className="jx-actions-row">{actions}</div>
    </section>
  )
}

function clear(...fields: RefObject<HTMLInputElement>[]) {
  for (const field of fields) if (field.current) field.current.value = ''
}
