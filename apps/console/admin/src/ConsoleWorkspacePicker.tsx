import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AuthLayout,
  BusyLine,
  ConsoleWorkspacePicker,
  ErrorAlert,
  I18nProvider,
  LOCALE_STORAGE_KEY,
  rememberRecentWorkspace,
  useI18n,
  ViewHeading,
  type Locale,
} from '@jx/auth-login/shell'
import type { EnterpriseProfile } from '@jx/integrations'
import {
  IdentityApiError,
  type EnterpriseBranding,
  type IdentityApi,
  type LoginTicket,
  type TermsLinks,
  type WorkspaceChoice,
} from '../../auth/src/lib/api'
import { describeError, isAbort } from '../../auth/src/lib/errors'
import type { Session } from './api'

export { ConsoleWorkspacePicker, rememberRecentWorkspace }

const DEFAULT_GATEWAY_CLIENT_ID = 'jiangxin-gateway'

function resolveConsoleLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    if (stored === 'zh-CN' || stored === 'en-US') return stored
  } catch {
    // 忽略
  }
  return 'zh-CN'
}

function toBranding(profile: EnterpriseProfile | null | undefined): EnterpriseBranding | null {
  if (!profile?.configured) return null
  return {
    name: profile.name,
    shortName: profile.shortName,
    code: profile.code,
    logoDataUrl: profile.logoDataUrl,
    portalTitle: profile.portalTitle,
    welcomeMessage: profile.welcomeMessage,
  }
}

type SwitchState =
  | { mode: 'loading' }
  | { mode: 'ready'; ticket: LoginTicket; choices: readonly WorkspaceChoice[] }
  | { mode: 'failed'; message: string }

export function ConsoleWorkspaceSwitchGate({
  identityApi,
  session,
  enterprise,
  onSwitched,
  onCancel,
  onSwitchAccount,
  onSessionExpired,
}: {
  identityApi: IdentityApi
  session: Session
  enterprise: EnterpriseProfile | null
  onSwitched(): void
  onCancel(): void
  onSwitchAccount(): void
  onSessionExpired(): void
}) {
  return (
    <I18nProvider initial={resolveConsoleLocale()}>
      <WorkspaceSwitchInner
        identityApi={identityApi}
        session={session}
        enterprise={enterprise}
        onSwitched={onSwitched}
        onCancel={onCancel}
        onSwitchAccount={onSwitchAccount}
        onSessionExpired={onSessionExpired}
      />
    </I18nProvider>
  )
}

function WorkspaceSwitchInner({
  identityApi,
  session,
  enterprise,
  onSwitched,
  onCancel,
  onSwitchAccount,
  onSessionExpired,
}: {
  identityApi: IdentityApi
  session: Session
  enterprise: EnterpriseProfile | null
  onSwitched(): void
  onCancel(): void
  onSwitchAccount(): void
  onSessionExpired(): void
}) {
  const { t } = useI18n()
  const [state, setState] = useState<SwitchState>({ mode: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [stepError, setStepError] = useState<string | null>(null)
  const [terms, setTerms] = useState<TermsLinks | null>(null)
  const [publicBrand, setPublicBrand] = useState<EnterpriseBranding | null>(null)
  const inflight = useRef<AbortController | null>(null)

  useEffect(() => {
    document.title = '切换工作空间 · 匠心管理端'
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void identityApi.loginDirectory(DEFAULT_GATEWAY_CLIENT_ID, controller.signal).then(
      dir => {
        if (controller.signal.aborted) return
        setTerms(dir.terms)
        setPublicBrand(dir.enterprise ?? null)
      },
      () => { /* 目录读取失败时回落默认协议与品牌 */ },
    )
    return () => controller.abort()
  }, [identityApi])

  const loadChoices = useCallback(async (signal: AbortSignal, expiredNotice?: string) => {
    try {
      const outcome = await identityApi.beginSwitch(signal)
      if (signal.aborted) return
      if (outcome.kind === 'select') {
        setState({ mode: 'ready', ticket: outcome.ticket, choices: outcome.choices })
        if (expiredNotice) setStepError(expiredNotice)
      } else if (outcome.kind === 'authenticated') {
        onSwitched()
      }
    } catch (error) {
      if (signal.aborted || isAbort(error)) return
      if (error instanceof IdentityApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      setState({ mode: 'failed', message: '暂时无法读取可切换的工作空间，当前登录会话保持不变。' })
    }
  }, [identityApi, onSessionExpired, onSwitched])

  useEffect(() => {
    const controller = new AbortController()
    setState({ mode: 'loading' })
    setStepError(null)
    void loadChoices(controller.signal)
    return () => controller.abort()
  }, [attempt, loadChoices])

  useEffect(() => () => inflight.current?.abort(), [])

  const currentChoiceKey = session.tenantId && session.membershipId ? session.membershipId : 'platform'

  async function confirmSwitch(ticket: LoginTicket, choice: WorkspaceChoice) {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setBusy(true)
    setStepError(null)
    try {
      const outcome = await identityApi.select({ ticket, membershipId: choice.membershipId }, controller.signal)
      if (controller.signal.aborted) return
      if (outcome.kind === 'authenticated') {
        onSwitched()
        return
      }
      if (outcome.kind === 'select') {
        setState({ mode: 'ready', ticket: outcome.ticket, choices: outcome.choices })
      }
    } catch (error) {
      if (controller.signal.aborted || isAbort(error)) return
      if (error instanceof IdentityApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      if (error instanceof IdentityApiError && error.code === 'LOGIN_TICKET_INVALID') {
        await loadChoices(controller.signal, '选择票据已过期，已为你刷新空间列表，请再次点击登录。')
        return
      }
      setStepError(describeError(error, t))
    } finally {
      if (inflight.current === controller) {
        inflight.current = null
        setBusy(false)
      }
    }
  }

  const brand = toBranding(enterprise) ?? publicBrand

  return (
    <AuthLayout width="wide" brand={brand}>
      {state.mode === 'loading' && <BusyLine message="正在读取关联的工作空间…" />}
      {state.mode === 'failed' && (
        <section className="jx-stack-lg">
          <ViewHeading>切换工作空间</ViewHeading>
          <ErrorAlert message={state.message} />
          <div className="workspace-picker-secondary">
            <Button variant="primary" onClick={() => setAttempt(n => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>
            <Button variant="outline" onClick={onCancel}>取消，返回当前控制台</Button>
          </div>
        </section>
      )}
      {state.mode === 'ready' && (
        <ConsoleWorkspacePicker
          choices={state.choices}
          currentChoiceKey={currentChoiceKey}
          busy={busy}
          error={stepError}
          terms={terms}
          submitLabel="登录"
          onConfirm={choice => void confirmSwitch(state.ticket, choice)}
          secondaryAction={
            <>
              <Button variant="outline" disabled={busy} onClick={onCancel}>取消，返回当前控制台</Button>
              <Button variant="ghost" disabled={busy} onClick={onSwitchAccount}>切换其他账号登录</Button>
            </>
          }
        />
      )}
    </AuthLayout>
  )
}
