import { useEffect, useRef } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { CircleAlert, KeyRound } from 'lucide-react'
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
  compact,
}: AuthChannelViewProps) {
  const inflight = useRef<AbortController | null>(null)
  useEffect(() => {
    setDocumentTitle(compact ? 'compact.password.title' : 'login.heading')
  }, [setDocumentTitle, compact])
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

  const error = notice ? (
    <Notice tone="danger" role="alert" data-testid="identity-login-error" className={compact ? 'jx-cc-notice' : undefined}>
      <CircleAlert aria-hidden="true" />
      <NoticeDescription>{describeError(notice)}</NoticeDescription>
    </Notice>
  ) : null

  // 紧凑排版：卡片的头、说明、两个填充式的框、登录按钮与协议勾选框，底部是「其他登录方式」。
  if (compact) {
    return (
      <section className="jx-cc-view">
        {compact.header(t('compact.password.title'))}
        <p className="jx-cc-lead">{t('compact.password.lead')}</p>
        {error}
        <PasswordForm t={t} onSubmit={submit} testId="identity-login-form" compact={{ accepted: compact.accepted, after: compact.agreement }} />
        {compact.otherMethods({ size: 'small', note: t('compact.noAccount') })}
      </section>
    )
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
  kunPluginId: 'kun.identity.auth.password',
  inject: ['jx.auth.channels'] as const,
  apply(ctx: Context) {
    ctx.effect(() => ctx['jx.auth.channels'].register({
      id: 'account',
      kunPluginId: 'kun.identity.auth.password',
      placement: 'tab',
      order: 10,
      label: t => t('method.account'),
      available: methods => methods?.password !== false,
      View: AccountLoginChannel,
      method: 'password',
      compact: { label: t => t('compact.method.password'), icon: () => <KeyRound aria-hidden="true" /> },
    }), 'jx.auth-password: channel')
  },
}
