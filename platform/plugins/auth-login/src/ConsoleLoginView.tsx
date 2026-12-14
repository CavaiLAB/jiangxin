import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  AuthChannelApi,
  AuthChannelDescriptor,
  AuthChannelViewProps,
  AuthConsoleLoginProps,
  AuthLoginDirectory,
  AuthLoginHostApi,
  AuthMethodId,
  AuthSignInOutcome,
  AuthWorkspaceChoice,
  JxAuthChannelsService,
} from '@jx/platform/contracts'
import { FieldSeparator, Notice, NoticeDescription } from '@jx/ui-kit'
import { AuthLayout, ViewHeading } from './shell/auth-layout.tsx'
import { ChangePasswordForm } from './shell/change-password-form.tsx'
import { describeAuthError, errorAction, inspectAuthError, isAbort, isAuthApiError } from './shell/errors.ts'
import { BusyLine } from './shell/feedback.tsx'
import { I18nProvider, readStoredLocale, useDocumentTitle, useI18n, useOptionalI18n } from './shell/i18n.tsx'
import type { MessageKey } from './shell/messages.ts'
import { hasTerms, resolveTerms, TermsLinksText } from './shell/terms.tsx'
import { ConsoleWorkspacePicker } from './shell/workspace-picker.tsx'

const DEFAULT_GATEWAY_CLIENT_ID = 'jiangxin-gateway'
const RESTART_AFTER_PASSWORD = new Set(['NO_AVAILABLE_TENANT', 'TENANT_NOT_ACTIVE', 'ACCOUNT_DISABLED', 'MFA_UNAVAILABLE'])

export function ConsoleLoginView(props: AuthConsoleLoginProps & { readonly channelsService: JxAuthChannelsService }) {
  const existing = useOptionalI18n()
  if (existing) return <ConsoleSignInFlow {...props} />
  return (
    <I18nProvider initial={props.locale ?? readStoredLocale()}>
      <ConsoleSignInFlow {...props} />
    </I18nProvider>
  )
}

type SignInView =
  | { name: 'login' }
  | { name: 'select'; ticket: unknown; choices: readonly AuthWorkspaceChoice[] }
  | { name: 'change-password'; ticket: unknown }
  | { name: 'redirecting' }

function DocumentTitle({ titleKey }: { titleKey: MessageKey }) {
  useDocumentTitle(titleKey)
  return null
}

function ConsoleSignInFlow({
  channelsService,
  api,
  clientId = DEFAULT_GATEWAY_CLIENT_ID,
  justInitialized = false,
  onDismissInitialized,
  onAuthenticated,
  onBeginSsoRedirect,
}: AuthConsoleLoginProps & { readonly channelsService: JxAuthChannelsService }) {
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

  const proceed = useCallback((outcome: AuthSignInOutcome) => {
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
    onDismissInitialized?.()
  }, [onDismissInitialized])

  const restart = (reason: unknown) => {
    inflight.current?.abort()
    setNotice(reason)
    setStepError(null)
    setBusyKey(null)
    setReturned(true)
    setView({ name: 'login' })
  }

  const choose = async (ticket: unknown, choice: AuthWorkspaceChoice) => {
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

  const changePassword = async (ticket: unknown, newPassword: string) => {
    setStepError(null)
    try {
      proceed(await api.changePassword({ ticket, newPassword }, start()))
    } catch (error) {
      if (isAbort(error)) return
      if (errorAction(error) === 'restart' || (isAuthApiError(error) && error.code !== null && RESTART_AFTER_PASSWORD.has(error.code))) {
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
          error={stepError ? describeAuthError(stepError, t) : null}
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
          error={stepError ? describeAuthError(stepError, t) : null}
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
      channelsService={channelsService}
      api={api}
      clientId={clientId}
      justInitialized={justInitialized}
      returned={returned}
      notice={notice}
      onAuthenticated={proceed}
      onNotice={setNotice}
      onClearNotice={clearNotice}
      onBeginSsoRedirect={onBeginSsoRedirect}
    />
  )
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

function isChannelReady(channel: AuthChannelDescriptor, directory: AuthLoginDirectory | null): boolean {
  if (!directory) return false
  if (channel.method !== undefined && directory.methods !== null && !directory.methods.includes(channel.method as AuthMethodId)) {
    return false
  }
  return channel.available(directory.flags)
}

function ConsoleSplitLoginForm({
  channelsService,
  api,
  clientId,
  justInitialized,
  returned,
  notice,
  onAuthenticated,
  onNotice,
  onClearNotice,
  onBeginSsoRedirect,
}: {
  channelsService: JxAuthChannelsService
  api: AuthLoginHostApi
  clientId: string
  justInitialized: boolean
  returned: boolean
  notice: unknown
  onAuthenticated: (result: AuthSignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
  onBeginSsoRedirect?: () => void
}) {
  const { t } = useI18n()
  const [channels, setChannels] = useState(() => channelsService.list())
  useEffect(() => channelsService.subscribe(() => setChannels(channelsService.list())), [channelsService])

  const [directory, setDirectory] = useState<AuthLoginDirectory | null>(null)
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
      if (onBeginSsoRedirect) onBeginSsoRedirect()
      else location.assign('/auth/login?returnUrl=/admin/')
    },
    searchEnterprises: (query, signal) => api.searchEnterprises(query, signal),
  }), [api, clientId, onBeginSsoRedirect])

  const methods = directory?.flags ?? null
  const loading = directory === null && !discoveryFailed
  const terms = resolveTerms(directory?.terms)

  const tabChannels = useMemo(
    () => channels.filter(c => c.placement === 'tab' && (discoveryFailed ? c.method === 'password' : isChannelReady(c, directory))),
    [channels, directory, discoveryFailed],
  )
  const inlineChannels = useMemo(() => channels.filter(c => c.placement === 'inline'), [channels])
  const secondaryChannels = useMemo(
    () => channels.filter(c => c.placement === 'secondary' && isChannelReady(c, directory)),
    [channels, directory],
  )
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

  const describe = useCallback((error: unknown) => describeAuthError(error, t), [t])

  const ssoChannelMounted = inlineChannels.some(c => c.method === 'sso')
  const ssoEnabled = ssoChannelMounted && (directory?.methods === null || directory?.methods?.includes('sso') === true)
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
    onAuthenticated,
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
    translate, setDocumentTitle, describe, channelApi, onAuthenticated, onNotice, back, onClearNotice,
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
            {inlineChannels
              .filter(channel => discoveryFailed || isChannelReady(channel, directory))
              .map(channel => {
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
