import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, KeyRound } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelApi, AuthChannelDescriptor, AuthChannelViewProps, AuthSignInOutcome } from '@jx/platform/contracts'
import type { StandaloneHost } from '@jx/platform/standalone'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSeparator, Notice, NoticeDescription, PasswordInput, Spinner } from '@jx/ui-kit'
import { AuthLayout, ViewHeading } from '../../auth/src/components/auth-layout'
import { ChangePasswordForm } from '../../auth/src/components/change-password-form'
import { BusyLine, ErrorAlert } from '../../auth/src/components/feedback'
import { hasTerms, resolveTerms, TermsLinksText } from '../../auth/src/components/terms'
import { ConsoleWorkspacePicker } from './ConsoleWorkspacePicker'
import { I18nProvider, LOCALE_STORAGE_KEY, useDocumentTitle, useI18n, type Locale } from '../../auth/src/i18n/i18n'
import type { MessageKey } from '../../auth/src/i18n/messages'
import {
  createIdentityApi,
  IdentityApiError,
  type FirstRunState,
  type IdentityApi,
  type LoginDirectory,
  type LoginMethodId,
  type LoginTicket,
  type SignInOutcome,
  type WorkspaceChoice,
} from '../../auth/src/lib/api'
import { describeError, errorAction, inspectAuthError, isAbort } from '../../auth/src/lib/errors'
import { signInPath } from './console-route'

export const defaultConsoleIdentityApi = createIdentityApi({ baseUrl: '/auth/identity' })

const DEFAULT_GATEWAY_CLIENT_ID = 'jiangxin-gateway'
const RESTART_AFTER_PASSWORD = new Set(['NO_AVAILABLE_TENANT', 'TENANT_NOT_ACTIVE', 'ACCOUNT_DISABLED', 'MFA_UNAVAILABLE'])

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
  const [setupState, setSetupState] = useState<FirstRunState | null>(null)
  const [setupError, setSetupError] = useState<unknown>(null)
  const [probeAttempt, setProbeAttempt] = useState(0)
  const [justInitialized, setJustInitialized] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setSetupError(null)
    void api.firstRun(controller.signal).then(
      next => {
        if (!controller.signal.aborted) setSetupState(next)
      },
      cause => {
        if (!controller.signal.aborted) setSetupError(cause)
      },
    )
    return () => controller.abort()
  }, [api, probeAttempt])

  if (setupState === null) {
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

  if (setupState !== 'complete') {
    return (
      <ConsoleFirstRun
        api={api}
        initialState={setupState}
        onCompleted={() => {
          setJustInitialized(true)
          setSetupState('complete')
        }}
      />
    )
  }

  return (
    <ConsoleSignIn
      host={host}
      api={api}
      justInitialized={justInitialized}
      onDismissInitialized={() => setJustInitialized(false)}
      onAuthenticated={onAuthenticated}
    />
  )
}

function ConsoleFirstRun({
  api,
  initialState,
  onCompleted,
}: {
  api: IdentityApi
  initialState: Exclude<FirstRunState, 'complete'>
  onCompleted(): void
}) {
  const { t } = useI18n()
  useDocumentTitle('setup.title')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (request.current || (initialState !== 'local' && initialState !== 'key')) return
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
      await api.createFirstOperator(
        { username, password, ...(initialState === 'key' ? { setupKey: String(data.get('setupKey') ?? '') } : {}) },
        controller.signal,
      )
      if (!controller.signal.aborted) {
        form.reset()
        onCompleted()
      }
    } catch (cause) {
      if (controller.signal.aborted || isAbort(cause)) return
      if (cause instanceof IdentityApiError && cause.status === 409 && cause.code === 'CONFLICT') {
        form.reset()
        onCompleted()
      } else {
        setError(cause)
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  const message = !error ? null
    : error instanceof IdentityApiError && error.code === 'IDENTIFIER_IN_USE' ? t('setup.taken')
    : error instanceof IdentityApiError && error.code === 'INVALID_CREDENTIALS' ? t('setup.resume')
    : error instanceof IdentityApiError && error.status === 403 ? t('setup.wrongKey')
    : describeError(error, t)

  return (
    <AuthLayout>
      <section className="jx-step jx-setup">
        <ol className="jx-setup-progress" aria-label={t('setup.progress')}>
          <li aria-current="step"><span>1</span>{t('setup.accountStep')}</li>
          <li><span>2</span>{t('setup.doneStep')}</li>
        </ol>
        {initialState === 'installer' ? (
          <>
            <span className="jx-setup-icon" aria-hidden="true"><KeyRound size={24} /></span>
            <ViewHeading>{t('setup.installer')}</ViewHeading>
            <p>{t('setup.installerDetail')}</p>
          </>
        ) : (
          <>
            <ViewHeading>{t('setup.title')}</ViewHeading>
            <p>{t('setup.intro')}</p>
            <form className="jx-form" onSubmit={e => void submit(e)} aria-busy={busy}>
              {message && <ErrorAlert message={message} />}
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="setup-username">{t('registration.username')}</FieldLabel>
                  <Input
                    id="setup-username"
                    name="username"
                    className="jx-auth-input"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    minLength={3}
                    maxLength={32}
                    pattern={'[a-zA-Z][a-zA-Z0-9_.\\-]{2,31}'}
                    title={t('registration.usernameHint')}
                    aria-describedby="setup-name-hint"
                    required
                    disabled={busy}
                  />
                  <FieldDescription id="setup-name-hint">{t('registration.usernameHint')}</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="setup-password">{t('registration.password')}</FieldLabel>
                  <PasswordInput
                    id="setup-password"
                    name="password"
                    className="jx-auth-input"
                    autoComplete="new-password"
                    required
                    disabled={busy}
                    visible={visible}
                    onVisibleChange={setVisible}
                    showLabel={t('password.show')}
                    capsLockLabel={t('login.capsLock')}
                    onChange={e => {
                      const confirm = e.currentTarget.form?.elements.namedItem('confirm') as HTMLInputElement | null
                      confirm?.setCustomValidity('')
                    }}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="setup-confirm">{t('setup.confirm')}</FieldLabel>
                  <Input
                    id="setup-confirm"
                    name="confirm"
                    className="jx-auth-input"
                    type="password"
                    autoComplete="new-password"
                    required
                    disabled={busy}
                    onInput={e => e.currentTarget.setCustomValidity('')}
                  />
                </Field>
                {initialState === 'key' && (
                  <Field>
                    <FieldLabel htmlFor="setup-key">{t('setup.key')}</FieldLabel>
                    <Input id="setup-key" name="setupKey" className="jx-auth-input" type="password" autoComplete="off" maxLength={256} required disabled={busy} aria-describedby="setup-key-hint" />
                    <FieldDescription id="setup-key-hint">{t('setup.keyHint')}</FieldDescription>
                  </Field>
                )}
              </FieldGroup>
              <Button variant="primary" className="jx-auth-submit" type="submit" disabled={busy}>
                {busy && <Spinner />}
                {t('setup.create')}
              </Button>
            </form>
          </>
        )}
      </section>
    </AuthLayout>
  )
}

type SignInView =
  | { name: 'login' }
  | { name: 'select'; ticket: LoginTicket; choices: readonly WorkspaceChoice[] }
  | { name: 'change-password'; ticket: LoginTicket }
  | { name: 'redirecting' }

function ConsoleSignIn({
  host,
  api,
  justInitialized,
  onDismissInitialized,
  onAuthenticated,
}: {
  host: StandaloneHost
  api: IdentityApi
  justInitialized: boolean
  onDismissInitialized(): void
  onAuthenticated(): void
}) {
  const { t } = useI18n()
  const [view, setView] = useState<SignInView>({ name: 'login' })
  const [notice, setNotice] = useState<unknown>(null)
  const [stepError, setStepError] = useState<unknown>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [returned, setReturned] = useState(false)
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
      onAuthenticated()
    } else if (outcome.kind === 'select') {
      setView({ name: 'select', ticket: outcome.ticket, choices: outcome.choices })
    } else {
      setView({ name: 'change-password', ticket: outcome.ticket })
    }
  }, [onAuthenticated])

  const clearNotice = useCallback(() => {
    inflight.current?.abort()
    setNotice(null)
    onDismissInitialized()
  }, [onDismissInitialized])

  const restart = (reason: unknown) => {
    inflight.current?.abort()
    setNotice(reason)
    setStepError(null)
    setBusyKey(null)
    setReturned(true)
    setView({ name: 'login' })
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
        <DocumentTitle titleKey="select.title" />
        <ConsoleWorkspacePicker
          choices={view.choices}
          busy={busyKey !== null}
          error={stepError ? describeError(stepError, t) : null}
          submitLabel="登录"
          onConfirm={choice => void choose(view.ticket, choice)}
          secondaryAction={<Button variant="ghost" disabled={busyKey !== null} onClick={() => restart(null)}>{t('select.back')}</Button>}
        />
      </AuthLayout>
    )
  }

  if (view.name === 'change-password') {
    return (
      <AuthLayout>
        <DocumentTitle titleKey="password.heading" />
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
        <DocumentTitle titleKey="login.heading" />
        <BusyLine message={t('login.redirecting')} />
      </AuthLayout>
    )
  }

  return (
    <ConsoleSplitLoginForm
      host={host}
      api={api}
      clientId={DEFAULT_GATEWAY_CLIENT_ID}
      justInitialized={justInitialized}
      returned={returned}
      notice={notice}
      onAuthenticated={proceed}
      onNotice={setNotice}
      onClearNotice={clearNotice}
    />
  )
}

function DocumentTitle({ titleKey }: { titleKey: MessageKey }) {
  useDocumentTitle(titleKey)
  return null
}

function MethodUnavailable({
  heading,
  children,
  onBack,
}: {
  heading: MessageKey
  children: string
  onBack: () => void
}) {
  const { t } = useI18n()
  useDocumentTitle(heading)
  return (
    <section className="jx-step">
      <button type="button" className="jx-back" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        {t('select.back')}
      </button>
      <ViewHeading>{t(heading)}</ViewHeading>
      <p className="jx-muted-copy">{children}</p>
    </section>
  )
}

function isChannelReady(channel: AuthChannelDescriptor, directory: LoginDirectory | null): boolean {
  if (!directory) return false
  if (channel.method !== undefined && directory.methods !== null && !directory.methods.includes(channel.method as LoginMethodId)) {
    return false
  }
  return channel.available(directory.flags)
}

function ConsoleSplitLoginForm({
  host,
  api,
  clientId,
  justInitialized,
  returned,
  notice,
  onAuthenticated,
  onNotice,
  onClearNotice,
}: {
  host: StandaloneHost
  api: IdentityApi
  clientId: string
  justInitialized: boolean
  returned: boolean
  notice: unknown
  onAuthenticated: (result: SignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
}) {
  const { t } = useI18n()
  const [channels, setChannels] = useState(() => host.authChannels.list())
  useEffect(() => host.authChannels.subscribe(() => setChannels(host.authChannels.list())), [host.authChannels])

  const [directory, setDirectory] = useState<LoginDirectory | null>(null)
  const [discoveryFailed, setDiscoveryFailed] = useState(false)
  const [lookup, setLookup] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setDiscoveryFailed(false)
    void api.loginDirectory(clientId, controller.signal).then(
      value => {
        if (!controller.signal.aborted) setDirectory(value)
      },
      () => {
        if (!controller.signal.aborted) setDiscoveryFailed(true)
      },
    )
    return () => controller.abort()
  }, [api, clientId, lookup])

  useEffect(() => {
    let activeController: AbortController | null = null
    const revalidate = () => {
      if (document.visibilityState === 'hidden') return
      activeController?.abort()
      const controller = new AbortController()
      activeController = controller
      void api.loginDirectory(clientId, controller.signal).then(
        value => {
          if (!controller.signal.aborted) {
            setDiscoveryFailed(false)
            setDirectory(value)
          }
        },
        () => {
          // 切回自动刷新失败时保留现有目录状态。
        },
      )
    }
    window.addEventListener('focus', revalidate)
    document.addEventListener('visibilitychange', revalidate)
    return () => {
      activeController?.abort()
      window.removeEventListener('focus', revalidate)
      document.removeEventListener('visibilitychange', revalidate)
    }
  }, [api, clientId])

  const channelApi = useMemo<AuthChannelApi>(() => ({
    loginWithPassword: ({ identifier, password }, signal) =>
      api.login({ clientId, identifier, password }, signal),
    requestCode: ({ identifier, channel, purpose }, signal) =>
      api.requestCode({ clientId, identifier, channel, purpose }, signal),
    loginWithCode: ({ identifier, channel, challengeId, code }, signal) =>
      api.loginWithCode({ clientId, identifier, channel, challengeId, code }, signal),
    registerWithCode: ({ email, username, password, challengeId, code }, signal) =>
      api.register({ clientId, email, username, password, challengeId, code }, signal),
    startWechat: signal => api.startWechat(clientId, signal),
    pollWechat: ({ challengeId }, signal) => api.pollWechat({ clientId, challengeId }, signal),
    listConnectors: (tenant, signal) => api.listConnectors(tenant, signal),
    async beginConnector(_input, signal) {
      if (signal?.aborted) throw new DOMException('发起单点登录已取消', 'AbortError')
      location.assign(signInPath())
    },
    searchEnterprises: (query, signal) => api.searchEnterprises(query, signal),
  }), [api, clientId])

  const methods = directory?.flags ?? null
  const loading = directory === null && !discoveryFailed
  const terms = resolveTerms(directory?.terms)

  const tabChannels = useMemo(() => channels.filter(c => c.placement === 'tab'), [channels])
  const inlineChannels = useMemo(() => channels.filter(c => c.placement === 'inline'), [channels])
  const secondaryChannels = useMemo(() => channels.filter(c => c.placement === 'secondary'), [channels])
  const actionChannels = useMemo(() => channels.filter(c => c.placement === 'action'), [channels])
  const defaultTabId = tabChannels[0]?.id ?? 'account'

  const [chosen, setChosen] = useState<string | null>(null)
  const [ssoOpenSignal, setSsoOpenSignal] = useState(0)
  const activeId = chosen ?? defaultTabId

  const change = useCallback((nextId: string) => {
    onClearNotice()
    setChosen(nextId)
  }, [onClearNotice])

  const back = useCallback(() => {
    change(defaultTabId)
  }, [change, defaultTabId])

  const switchToSso = useCallback(() => {
    change(defaultTabId)
    setSsoOpenSignal(n => n + 1)
  }, [change, defaultTabId])

  const translate = useCallback((key: string, values?: Record<string, string | number>) => {
    return t(key as MessageKey, values)
  }, [t])

  const setDocumentTitle = useCallback((key: string) => {
    document.title = t('document.title', { page: t(key as MessageKey) })
  }, [t])

  const describe = useCallback((error: unknown) => describeError(error, t), [t])

  const handleAuthenticated = useCallback((outcome: AuthSignInOutcome) => {
    onAuthenticated(outcome as SignInOutcome)
  }, [onAuthenticated])

  const ssoEnabled = directory?.methods === null || directory?.methods?.includes('sso') === true
  const channelProps = useMemo<AuthChannelViewProps>(() => ({
    clientId,
    methods,
    discoveryFailed,
    notice,
    returned,
    t: translate,
    setDocumentTitle,
    describeError: describe,
    inspectError: inspectAuthError,
    api: channelApi,
    onAuthenticated: handleAuthenticated,
    onNotice,
    onBack: back,
    onClearNotice,
    compact: null,
    emailPolicy: directory?.emailPolicy ?? null,
    ssoEmailDomains: directory?.sso.emailDomains ?? [],
    onSwitchToSso: ssoEnabled ? switchToSso : null,
    ssoDefaultDomain: directory?.sso.defaultDomain ?? null,
    ssoOpenSignal,
  }), [
    clientId, methods, discoveryFailed, notice, returned,
    translate, setDocumentTitle, describe, channelApi, handleAuthenticated, onNotice, back, onClearNotice,
    directory?.emailPolicy, directory?.sso.emailDomains, directory?.sso.defaultDomain, ssoEnabled, switchToSso, ssoOpenSignal,
  ])

  const activeChannel = loading ? undefined : channels.find(c => c.id === activeId)

  if (activeChannel && (activeChannel.placement === 'secondary' || activeChannel.placement === 'action')) {
    const ChannelView = activeChannel.View
    const titleKey = (activeChannel.titleKey ?? 'login.heading') as MessageKey
    const unavailableKey = (activeChannel.unavailableKey ?? 'method.discoveryFailed') as MessageKey
    const ready = isChannelReady(activeChannel, directory)
    return (
      <AuthLayout width={activeChannel.layoutWidth ?? 'form'} brand={directory?.enterprise}>
        {ready ? (
          <ChannelView key={activeChannel.id} {...channelProps} />
        ) : (
          <MethodUnavailable heading={titleKey} onBack={back}>
            {t(discoveryFailed ? 'method.discoveryFailed' : unavailableKey)}
          </MethodUnavailable>
        )}
        {activeChannel.placement === 'secondary' && hasTerms(terms) && (
          <p className="jx-terms">{t('terms.lead')} <TermsLinksText terms={terms} linkClassName="jx-terms-link" /></p>
        )}
      </AuthLayout>
    )
  }

  const activeTab = tabChannels.find(c => c.id === activeId) ?? tabChannels[0]
  const tabItems = tabChannels.map(ch => ({
    value: ch.id,
    label: ch.label(translate),
    id: `auth-tab-${ch.id}`,
    panelId: `auth-panel-${ch.id}`,
  }))

  const activeTabReady = activeTab ? (discoveryFailed ? activeTab.method === 'password' : isChannelReady(activeTab, directory)) : false
  const ActiveTabView = activeTab?.View
  const tabPanel = activeTab && (
    activeTabReady && ActiveTabView ? (
      <ActiveTabView key={activeTab.id} {...channelProps} />
    ) : (
      <p className="jx-muted-copy">
        {t(discoveryFailed ? 'method.discoveryFailed' : ((activeTab.unavailableKey ?? 'method.discoveryFailed') as MessageKey))}
      </p>
    )
  )

  return (
    <AuthLayout brand={directory?.enterprise}>
      <section aria-labelledby="login-heading" className="jx-landing">
        {(loading || !activeTab || !activeTabReady) && <DocumentTitle titleKey="login.heading" />}
        <div className="jx-welcome">
          <ViewHeading id="login-heading" focusOnMount={returned || justInitialized}>
            {t('welcome.heading')}
          </ViewHeading>
          <p className="jx-muted-copy jx-small-copy">{directory?.enterprise?.welcomeMessage || t('login.description')}</p>
        </div>
        {justInitialized && (
          <Notice>
            <Check size={16} aria-hidden="true" />
            <NoticeDescription>{t('setup.next')}</NoticeDescription>
          </Notice>
        )}
        {loading ? (
          <p className="jx-muted-copy" role="status">{t('method.loading')}</p>
        ) : (
          <>
            {activeTab && (
              <div className="jx-tabs-wrap">
                {tabItems.length > 1 ? (
                  <>
                    <div
                      role="tablist"
                      aria-label={t('method.label')}
                      className="jx-line-tabs"
                      onKeyDown={event => {
                        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                        event.preventDefault()
                        const idx = tabItems.findIndex(item => item.value === activeTab.id)
                        const nextIdx = (idx + (event.key === 'ArrowRight' ? 1 : -1) + tabItems.length) % tabItems.length
                        const nextTab = tabItems[nextIdx]
                        if (nextTab) {
                          change(nextTab.value)
                          document.getElementById(nextTab.id)?.focus()
                        }
                      }}
                    >
                      {tabItems.map(item => {
                        const selected = item.value === activeTab.id
                        return (
                          <button
                            key={item.value}
                            id={item.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-controls={item.panelId}
                            tabIndex={selected ? 0 : -1}
                            className={'jx-line-tab' + (selected ? ' is-active' : '')}
                            onClick={() => change(item.value)}
                          >
                            {item.label}
                          </button>
                        )
                      })}
                    </div>
                    <div
                      role="tabpanel"
                      id={`auth-panel-${activeTab.id}`}
                      aria-labelledby={`auth-tab-${activeTab.id}`}
                      className="jx-tab-panel"
                    >
                      {tabPanel}
                    </div>
                  </>
                ) : (
                  tabPanel
                )}
              </div>
            )}
            {inlineChannels.map(channel => {
              const InlineView = channel.View
              return <InlineView key={channel.id} {...channelProps} />
            })}
            {secondaryChannels.length > 0 && (
              <>
                <FieldSeparator>{t('login.otherMethods')}</FieldSeparator>
                <div className="jx-social" data-single={secondaryChannels.length === 1 || undefined}>
                  {secondaryChannels.map(channel => (
                    <Button
                      key={channel.id}
                      variant="outline"
                      className="jx-social-btn"
                      onClick={() => change(channel.id)}
                    >
                      {channel.icon?.()}
                      {channel.label(translate)}
                    </Button>
                  ))}
                </div>
              </>
            )}
            {actionChannels
              .filter(channel => isChannelReady(channel, directory))
              .map(channel => (
                <p key={channel.id} className="jx-action-row">
                  {channel.prompt?.(translate)}{' '}
                  <Button variant="ghost" size="sm" className="jx-auth-link-btn" onClick={() => change(channel.id)}>
                    {channel.label(translate)}
                  </Button>
                </p>
              ))}
            {discoveryFailed && (
              <Button variant="ghost" size="sm" className="jx-auth-link-btn jx-reload-btn" onClick={() => setLookup(n => n + 1)}>
                {t('method.reload')}
              </Button>
            )}
          </>
        )}
        {hasTerms(terms) && (
          <p className="jx-terms">{t('terms.lead')} <TermsLinksText terms={terms} linkClassName="jx-terms-link" /></p>
        )}
      </section>
    </AuthLayout>
  )
}
