import { isRequestAborted } from '@jx/platform/contracts'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AuthLayout,
  BusyLine,
  ErrorAlert,
  I18nProvider,
  LOCALE_STORAGE_KEY,
  useI18n,
  ViewHeading,
  type Locale,
} from '@jx/auth-login/shell'
import type { AuthLoginHostApi, AuthSetupApi, AuthSetupStatus } from '@jx/platform/contracts'
import type { StandaloneHost } from '@jx/platform/standalone'
import { createIdentityApi, type IdentityApi } from '../../auth/src/lib/api'
import { describeError } from '../../auth/src/lib/errors'
import { signInPath } from './console-route'

export const defaultConsoleIdentityApi = createIdentityApi({ baseUrl: '/auth/identity' })

function resolveInitialConsoleLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    if (stored === 'zh-CN' || stored === 'en-US') return stored
  } catch {
    // 存储被禁用时回落简体中文。
  }
  return 'zh-CN'
}

export function ConsoleAuthGate({
  host,
  identityApi = defaultConsoleIdentityApi,
  onAuthenticated,
}: {
  host: StandaloneHost
  identityApi?: IdentityApi
  onAuthenticated(): void
}) {
  return (
    <I18nProvider initial={resolveInitialConsoleLocale()}>
      <ConsoleAuthFlow host={host} api={identityApi} onAuthenticated={onAuthenticated} />
    </I18nProvider>
  )
}

function ConsoleAuthFlow({
  host,
  api,
  onAuthenticated,
}: {
  host: StandaloneHost
  api: IdentityApi
  onAuthenticated(): void
}) {
  const { t } = useI18n()
  const [loginSurface, setLoginSurface] = useState(() => host.authLogin.current())
  const [setupSurface, setSetupSurface] = useState(() => host.authSetup.current())
  useEffect(() => host.authLogin.subscribe(() => setLoginSurface(host.authLogin.current())), [host.authLogin])
  useEffect(() => host.authSetup.subscribe(() => setSetupSurface(host.authSetup.current())), [host.authSetup])

  const [setupStatus, setSetupStatus] = useState<AuthSetupStatus | null>(null)
  const [setupError, setSetupError] = useState<unknown>(null)
  const [probeAttempt, setProbeAttempt] = useState(0)
  const [justInitialized, setJustInitialized] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setSetupError(null)
    const read = api.readSetupStatus
      ? api.readSetupStatus(controller.signal)
      : api.firstRun(controller.signal).then(state => ({ state }))
    void read.then(
      next => {
        if (!controller.signal.aborted) setSetupStatus(next)
      },
      cause => {
        if (!isRequestAborted(cause, controller.signal)) setSetupError(cause)
      },
    )
    return () => controller.abort()
  }, [api, probeAttempt])

  const setupApi = useMemo<AuthSetupApi>(() => ({
    readStatus: async signal => setupStatus ?? (api.readSetupStatus ? api.readSetupStatus(signal) : { state: await api.firstRun(signal) }),
    probeConnection: api.probeSetupConnection ? (input, signal) => api.probeSetupConnection!(input, signal) : undefined,
    browseDirectories: api.browseSetupDirectories ? (input, signal) => api.browseSetupDirectories!(input, signal) : undefined,
    initialize: (input, signal) => api.createFirstOperator(input, signal),
  }), [api, setupStatus])

  if (setupStatus === null) {
    return (
      <AuthLayout>
        <section className="jx-step jx-setup">
          <ViewHeading>{t('welcome.heading')}</ViewHeading>
          {setupError ? (
            <>
              <ErrorAlert message={describeError(setupError, t)} />
              <Button variant="primary" className="jx-auth-submit" onClick={() => setProbeAttempt(n => n + 1)}>
                {t('select.retry')}
              </Button>
            </>
          ) : (
            <BusyLine message={t('setup.loading')} />
          )}
        </section>
      </AuthLayout>
    )
  }

  if (setupStatus.state !== 'complete') {
    if (!setupSurface) return null
    const SetupView = setupSurface.View
    return (
      <SetupView
        api={setupApi}
        onCompleted={() => {
          setJustInitialized(true)
          setSetupStatus({ ...setupStatus, state: 'complete' })
        }}
      />
    )
  }

  if (!loginSurface) return null
  const ConsoleView = loginSurface.ConsoleView
  return (
    <ConsoleView
      api={api as unknown as AuthLoginHostApi}
      justInitialized={justInitialized}
      onDismissInitialized={() => setJustInitialized(false)}
      onAuthenticated={onAuthenticated}
      onBeginSsoRedirect={() => location.assign(signInPath())}
    />
  )
}
