import { useEffect, useRef } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { CircleAlert } from 'lucide-react'
import type { AuthChannelViewProps } from '@jx/platform/contracts'
import { Notice, NoticeDescription } from '@jx/ui-kit'
import { PasswordForm, type Credentials, type SubmitResult } from './PasswordForm.tsx'

export { PasswordForm, type Credentials, type SubmitResult } from './PasswordForm.tsx'

function AccountLoginChannel({
  t,
  setDocumentTitle,
  describeError,
  inspectError,
  api,
  notice,
  returned,
  onAuthenticated,
  onNotice,
  onClearNotice,
}: AuthChannelViewProps) {
  const inflight = useRef<AbortController | null>(null)
  useEffect(() => {
    setDocumentTitle('login.heading')
  }, [setDocumentTitle])
  useEffect(() => () => inflight.current?.abort(), [])

  const submit = async (credentials: Credentials): Promise<SubmitResult> => {
    onClearNotice()
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    try {
      const outcome = await api.loginWithPassword(credentials, controller.signal)
      if (!controller.signal.aborted) onAuthenticated(outcome)
      return { clearPassword: false }
    } catch (error) {
      const info = inspectError(error)
      if (controller.signal.aborted || info.isAbort) return { clearPassword: false }
      onNotice(error)
      return { clearPassword: info.shouldClearPassword }
    }
  }

  return (
    <div className="jx-account-panel">
      {notice ? (
        <Notice tone="danger" role="alert" data-testid="identity-login-error">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>{describeError(notice)}</NoticeDescription>
        </Notice>
      ) : null}
      <PasswordForm t={t} onSubmit={submit} autoFocus={!returned} testId="identity-login-form" />
    </div>
  )
}

export const authPasswordPlugin = {
  name: 'jx.auth-password',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.channels'].register({
      id: 'account',
      placement: 'tab',
      order: 10,
      label: t => t('method.account'),
      available: () => true,
      View: AccountLoginChannel,
    }), 'jx.auth-password: channel')
  },
}
