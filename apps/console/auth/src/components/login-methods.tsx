import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Button, SegmentedTabs, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelApi, AuthChannelViewProps, AuthSignInOutcome } from '@jx/platform/contracts'
import { FieldSeparator } from '@jx/ui-kit'
import { useAuthHost } from '../host.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import type { MessageKey } from '../i18n/messages.ts'
import { useApi } from '../lib/api-context.tsx'
import type { LoginMethods, SignInOutcome } from '../lib/api.ts'
import { markCompactSso } from '../lib/compact.ts'
import type { AuthorizeEntry } from '../lib/entry.ts'
import { describeError, inspectAuthError } from '../lib/errors.ts'
import { navigation } from '../lib/navigation.ts'
import { AuthLayout, ViewHeading } from './auth-layout.tsx'
import { CompactLogin } from './compact-login.tsx'
import { SignupLinks } from './signup-links.tsx'

function AccountTitle() {
  useDocumentTitle('login.heading')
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

/**
 * 认证流程内核授予渠道插件的接口：绑定 clientId、returnUrl 与上游地址校验，渠道插件不接触 returnUrl 或 window.location。
 * 发起单点登录时，发起方取消了（组件卸载、页面换了视图）就不跳：请求在途时取消由 fetch 拒绝；已经返回、还没跳时
 * 在跳之前再看一次。跳之前记下用不用紧凑排版，单点登录的落点地址里没有授权请求，靠它接着用同一种排版。
 */
function useChannelApi(entry: AuthorizeEntry): AuthChannelApi {
  const api = useApi()
  return useMemo<AuthChannelApi>(() => ({
    loginWithPassword: ({ identifier, password }, signal) =>
      api.login({ clientId: entry.clientId, identifier, password }, signal),
    requestCode: ({ identifier, channel, purpose }, signal) =>
      api.requestCode({ clientId: entry.clientId, identifier, channel, purpose }, signal),
    loginWithCode: ({ identifier, channel, challengeId, code }, signal) =>
      api.loginWithCode({ clientId: entry.clientId, identifier, channel, challengeId, code }, signal),
    registerWithCode: ({ email, username, password, challengeId, code }, signal) =>
      api.register({ clientId: entry.clientId, email, username, password, challengeId, code }, signal),
    startWechat: (signal) => api.startWechat(entry.clientId, signal),
    pollWechat: ({ challengeId }, signal) => api.pollWechat({ clientId: entry.clientId, challengeId }, signal),
    listConnectors: (tenant, signal) => api.listConnectors(tenant, signal),
    async beginConnector({ connectorId, tenant }, signal) {
      const input = { connectorId, clientId: entry.clientId, tenant, returnUrl: entry.returnUrl }
      const upstream = await (signal ? api.beginConnector(input, signal) : api.beginConnector(input))
      if (signal?.aborted) throw new DOMException('发起单点登录已取消', 'AbortError')
      markCompactSso(entry.compact)
      navigation.assign(upstream)
    },
    searchEnterprises: (query, signal) => api.searchEnterprises(query, signal),
  }), [api, entry.clientId, entry.returnUrl, entry.compact])
}

/** 登录视图：授权请求带 display=popup 时是紧凑排版的卡片，否则是网页登录页。 */
export function LoginMethodsForm(props: {
  entry: AuthorizeEntry
  onAuthenticated: (result: SignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
  returned: boolean
  notice: unknown
}) {
  const channelApi = useChannelApi(props.entry)
  return props.entry.compact ? <CompactLogin {...props} channelApi={channelApi} /> : <PageLoginForm {...props} channelApi={channelApi} />
}

function PageLoginForm({
  entry,
  channelApi,
  onAuthenticated,
  onNotice,
  onClearNotice,
  returned,
  notice,
}: {
  entry: AuthorizeEntry
  channelApi: AuthChannelApi
  onAuthenticated: (result: SignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
  returned: boolean
  notice: unknown
}) {
  const host = useAuthHost()
  const { t } = useI18n()
  const api = useApi()
  const [channels, setChannels] = useState(() => host.authChannels.list())
  useEffect(() => host.authChannels.subscribe(() => setChannels(host.authChannels.list())), [host.authChannels])

  const tabChannels = useMemo(() => channels.filter(c => c.placement === 'tab'), [channels])
  const inlineChannels = useMemo(() => channels.filter(c => c.placement === 'inline'), [channels])
  const secondaryChannels = useMemo(() => channels.filter(c => c.placement === 'secondary'), [channels])
  const actionChannels = useMemo(() => channels.filter(c => c.placement === 'action'), [channels])
  const defaultTabId = tabChannels[0]?.id ?? 'account'

  const [activeId, setActiveId] = useState<string>(defaultTabId)
  const [methods, setMethods] = useState<LoginMethods | null>(null)
  const [discoveryFailed, setDiscoveryFailed] = useState(false)
  const [lookup, setLookup] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setDiscoveryFailed(false)
    void api.loginMethods(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setMethods(value)
      },
      () => {
        if (!controller.signal.aborted) setDiscoveryFailed(true)
      },
    )
    return () => controller.abort()
  }, [api, lookup])

  const change = useCallback((nextId: string) => {
    onClearNotice()
    setActiveId(nextId)
  }, [onClearNotice])

  const back = useCallback(() => {
    change(defaultTabId)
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

  const channelProps = useMemo<AuthChannelViewProps>(() => ({
    clientId: entry.clientId,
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
  }), [
    entry.clientId, methods, discoveryFailed, notice, returned,
    translate, setDocumentTitle, describe, channelApi, handleAuthenticated, onNotice, back, onClearNotice,
  ])

  const activeChannel = channels.find(c => c.id === activeId)

  // 次级渠道（微信、邮箱）与独立动作渠道（注册）占据整块认证卡片。
  if (activeChannel && (activeChannel.placement === 'secondary' || activeChannel.placement === 'action')) {
    const ChannelView = activeChannel.View
    const titleKey = (activeChannel.titleKey ?? 'login.heading') as MessageKey
    const unavailableKey = (activeChannel.unavailableKey ?? 'method.discoveryFailed') as MessageKey
    return (
      <AuthLayout width={activeChannel.layoutWidth ?? 'form'}>
        {activeChannel.available(methods) ? (
          <ChannelView key={activeChannel.id} {...channelProps} />
        ) : (
          <MethodUnavailable heading={titleKey} onBack={back}>
            {t(discoveryFailed ? 'method.discoveryFailed' : unavailableKey)}
          </MethodUnavailable>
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
  })) as [SegmentedTab<string>, ...SegmentedTab<string>[]]
  const ActiveTabView = activeTab?.View

  return (
    <AuthLayout>
      <section aria-labelledby="login-heading" className="jx-landing">
        {(!activeTab || !activeTab.available(methods)) && <AccountTitle />}
        <div className="jx-welcome">
          <ViewHeading id="login-heading" focusOnMount={returned}>
            {t('welcome.heading')}
          </ViewHeading>
          <p className="jx-muted-copy jx-small-copy">{t('login.description')}</p>
        </div>
        {tabItems.length > 0 && activeTab && (
          <div className="jx-tabs-wrap">
            <SegmentedTabs
              label={t('method.label')}
              items={tabItems}
              value={activeTab.id}
              onChange={change}
              className="jx-tabs"
            />
            <div
              role="tabpanel"
              id={`auth-panel-${activeTab.id}`}
              aria-labelledby={`auth-tab-${activeTab.id}`}
              className="jx-tab-panel"
            >
              {activeTab.available(methods) && ActiveTabView ? (
                <ActiveTabView key={activeTab.id} {...channelProps} />
              ) : (
                <p className="jx-muted-copy">
                  {t(
                    discoveryFailed
                      ? 'method.discoveryFailed'
                      : !methods
                        ? 'method.loading'
                        : ((activeTab.unavailableKey ?? 'method.discoveryFailed') as MessageKey),
                  )}
                </p>
              )}
            </div>
          </div>
        )}
        {inlineChannels.map(channel => {
          const InlineView = channel.View
          return <InlineView key={channel.id} {...channelProps} />
        })}
        {secondaryChannels.length > 0 && (
          <>
            <FieldSeparator>{t('login.otherMethods')}</FieldSeparator>
            <div className="jx-social">
              {secondaryChannels.map(channel => (
                <Button
                  key={channel.id}
                  variant="outline"
                  className="jx-social-btn"
                  onClick={() => change(channel.id)}
                  disabled={!methods && !discoveryFailed}
                >
                  {channel.icon?.()}
                  {channel.label(translate)}
                </Button>
              ))}
            </div>
          </>
        )}
        {actionChannels
          .filter(channel => channel.available(methods))
          .map(channel => (
            <p key={channel.id} className="jx-action-row">
              {channel.prompt?.(translate)}{' '}
              <Button variant="ghost" size="sm" className="jx-auth-link-btn" onClick={() => change(channel.id)}>
                {channel.label(translate)}
              </Button>
            </p>
          ))}
        {discoveryFailed && (
          <Button variant="ghost" size="sm" className="jx-auth-link-btn jx-reload-btn" onClick={() => setLookup((n) => n + 1)}>
            {t('method.reload')}
          </Button>
        )}
        <SignupLinks />
      </section>
    </AuthLayout>
  )
}
