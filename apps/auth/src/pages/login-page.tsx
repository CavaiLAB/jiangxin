import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, FieldSeparator } from '@jx/ui-kit/standalone'
import { AuthLayout, ViewHeading } from '../components/auth-layout.tsx'
import { ChangePasswordForm } from '../components/change-password-form.tsx'
import { Connectors } from '../components/connectors.tsx'
import { BusyLine, ErrorAlert } from '../components/feedback.tsx'
import { PasswordForm, type Credentials, type SubmitResult } from '../components/password-form.tsx'
import { SignupLinks } from '../components/signup-links.tsx'
import { TenantChooser } from '../components/tenant-chooser.tsx'
import { IdentityApiError, type LoginTicket, type SignInOutcome, type WorkspaceChoice } from '../lib/api.ts'
import { useApi } from '../lib/api-context.tsx'
import { parseAuthorizeEntry, type AuthorizeEntry } from '../lib/entry.ts'
import { describeError, errorAction, isAbort } from '../lib/errors.ts'
import { navigation } from '../lib/navigation.ts'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import { InvalidEntry } from './invalid-entry.tsx'

/**
 * /login?ReturnUrl=：身份服务的账号 Cookie 挑战把未登录的授权请求带到这里。
 *
 * 一页里切换四个视图，地址不变：登录 → （要选工作空间时）选择 → （要强制改密时）设新密码 → 回到应用。
 * 身份服务回的三种结果对应：authenticated 回到授权请求签发授权码；selection_required 显示选择；
 * password_change_required 显示设新密码，改完可能还要选择。票据只在这个组件的状态里。
 */
export function LoginPage() {
  const entry = useMemo(() => parseAuthorizeEntry(window.location.search, window.location.origin), [])
  if (!entry) return <InvalidEntry />
  return <LoginFlow entry={entry} />
}

type View =
  | { name: 'login' }
  | { name: 'select'; ticket: LoginTicket; choices: readonly WorkspaceChoice[] }
  | { name: 'change-password'; ticket: LoginTicket }
  | { name: 'redirecting' }

/** 改密以后还可能出现的、要从头登录的错误：票据已经用掉了。 */
const RESTART_AFTER_PASSWORD = new Set(['NO_AVAILABLE_TENANT', 'TENANT_NOT_ACTIVE', 'ACCOUNT_DISABLED', 'MFA_UNAVAILABLE'])

export function LoginFlow({ entry }: { entry: AuthorizeEntry }) {
  const { t } = useI18n()
  const api = useApi()
  const [view, setView] = useState<View>({ name: 'login' })
  // 登录视图上方的提示：登录失败的原因，或者从后面的视图退回来的原因。存错误本身，渲染时按当前语言出文案。
  const [notice, setNotice] = useState<unknown>(null)
  const [stepError, setStepError] = useState<unknown>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [returned, setReturned] = useState(false)
  // 当前在途的请求：离开视图或卸载时取消。
  const inflight = useRef<AbortController | null>(null)
  useEffect(() => () => inflight.current?.abort(), [])

  const start = () => {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    return controller.signal
  }

  const proceed = useCallback((outcome: SignInOutcome) => {
    setStepError(null)
    setBusyKey(null)
    if (outcome.kind === 'authenticated') {
      setView({ name: 'redirecting' })
      navigation.assign(entry.returnUrl)
    } else if (outcome.kind === 'select') {
      setView({ name: 'select', ticket: outcome.ticket, choices: outcome.choices })
    } else {
      setView({ name: 'change-password', ticket: outcome.ticket })
    }
  }, [entry.returnUrl])

  /** 退回登录视图，从头来（票据作废、选择和新密码都丢掉）。 */
  const restart = (reason: unknown) => {
    inflight.current?.abort()
    setNotice(reason)
    setStepError(null)
    setBusyKey(null)
    setReturned(true)
    setView({ name: 'login' })
  }

  const login = async (credentials: Credentials): Promise<SubmitResult> => {
    setNotice(null)
    try {
      proceed(await api.login({ clientId: entry.clientId, ...credentials }, start()))
      return { clearPassword: false }
    } catch (error) {
      if (isAbort(error)) return { clearPassword: false }
      setNotice(error)
      // 账号这一侧的拒绝（密码错、锁定、停用等）清掉密码；连不上、服务不可用时留着，方便重试。
      return { clearPassword: errorAction(error) === 'retype-password' || (error instanceof IdentityApiError && error.status < 500) }
    }
  }

  const choose = async (ticket: LoginTicket, choice: WorkspaceChoice) => {
    setBusyKey(choice.key)
    setStepError(null)
    try {
      proceed(await api.select({ ticket, membershipId: choice.membershipId }, start()))
    } catch (error) {
      if (isAbort(error)) return
      if (errorAction(error) === 'restart') return restart(error)
      setBusyKey(null)
      setStepError(error)
    }
  }

  const changePassword = async (ticket: LoginTicket, newPassword: string) => {
    setStepError(null)
    try {
      proceed(await api.changePassword({ ticket, newPassword }, start()))
    } catch (error) {
      if (isAbort(error)) return
      if (errorAction(error) === 'restart' || (error instanceof IdentityApiError && error.code !== null && RESTART_AFTER_PASSWORD.has(error.code))) {
        return restart(error)
      }
      setStepError(error)
    }
  }

  if (view.name === 'select') {
    return (
      <AuthLayout width="wide">
        <SelectTitle />
        <TenantChooser
          choices={view.choices}
          busyKey={busyKey}
          error={stepError ? describeError(stepError, t) : null}
          onChoose={choice => void choose(view.ticket, choice)}
          actions={<Button variant="ghost" onClick={() => restart(null)}>{t('select.back')}</Button>}
        />
      </AuthLayout>
    )
  }
  if (view.name === 'change-password') {
    return (
      <AuthLayout>
        <PasswordTitle />
        <ChangePasswordForm
          error={stepError ? describeError(stepError, t) : null}
          onSubmit={newPassword => changePassword(view.ticket, newPassword)}
          actions={<Button variant="ghost" onClick={() => restart(null)}>{t('password.back')}</Button>}
        />
      </AuthLayout>
    )
  }
  if (view.name === 'redirecting') {
    return (
      <AuthLayout>
        <LoginTitle />
        <BusyLine message={t('login.redirecting')} />
      </AuthLayout>
    )
  }
  return (
    <AuthLayout>
      <LoginTitle />
      <section aria-labelledby="login-heading" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <ViewHeading id="login-heading" focusOnMount={returned}>{t('login.heading')}</ViewHeading>
          <p className="text-sm text-muted-foreground">{t('login.description')}</p>
        </div>
        {notice ? <ErrorAlert message={describeError(notice, t)} testId="identity-login-error" /> : null}
        <PasswordForm onSubmit={login} autoFocus={!returned} testId="identity-login-form" />
        <FieldSeparator>{t('login.otherMethods')}</FieldSeparator>
        <Connectors entry={entry} />
        <SignupLinks />
      </section>
    </AuthLayout>
  )
}

function LoginTitle() {
  useDocumentTitle('login.heading')
  return null
}
function SelectTitle() {
  useDocumentTitle('select.title')
  return null
}
function PasswordTitle() {
  useDocumentTitle('password.heading')
  return null
}
