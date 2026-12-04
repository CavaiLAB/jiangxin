import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, QrCode, RefreshCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { defaultWebLoginMethod, type AuthChannelApi, type AuthChannelDescriptor, type AuthChannelViewProps, type AuthCompactProps, type AuthSignInOutcome } from '@jx/platform/contracts'
import { useAuthHost } from '../host.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import type { MessageKey } from '../i18n/messages.ts'
import { useApi } from '../lib/api-context.tsx'
import type { LoginDirectory, LoginMethodId, SignInOutcome, TermsLinks } from '../lib/api.ts'
import { LOGIN_METHOD_IDS } from '../lib/api.ts'
import { defaultMethod, orderedMethods, recallMethod, rememberMethod } from '../lib/compact.ts'
import { browserLoginUrl, type AuthorizeEntry } from '../lib/entry.ts'
import { describeError, inspectAuthError } from '../lib/errors.ts'
import { AuthLayout, BrandRow, type CardLayout } from './auth-layout.tsx'
import { SignupLinks } from './signup-links.tsx'
import { BusyLine, ErrorAlert } from './feedback.tsx'
import { hasTerms, resolveTerms, TermsLinksText } from './terms.tsx'

/** 登记了紧凑排版、也说了是哪种登录方式的渠道。 */
type CompactChannel = AuthChannelDescriptor & {
  readonly compact: NonNullable<AuthChannelDescriptor['compact']>
  readonly method: NonNullable<AuthChannelDescriptor['method']>
}

function hasCompact(channel: AuthChannelDescriptor): channel is CompactChannel {
  return channel.compact !== undefined && channel.method !== undefined
}

/** 扫码页底部的一行：登录即表示已阅读并同意……。 */
function TermsLine({ terms }: { terms: TermsLinks }) {
  const { t } = useI18n()
  return (
    <p className="jx-cc-terms">
      {t('terms.lead')} <TermsLinksText terms={terms} linkClassName="jx-cc-terms-link" />
    </p>
  )
}

/** 表单页的协议勾选框。勾选框的名字是整行字（含两个链接的名字），点前半句的字也能勾上。 */
function Agreement({ terms, checked, onChange }: { terms: TermsLinks; checked: boolean; onChange: (next: boolean) => void }) {
  const { t } = useI18n()
  const id = useId()
  return (
    <div className="jx-cc-agree">
      <input id={`${id}-box`} type="checkbox" checked={checked} aria-labelledby={`${id}-text`} onChange={event => onChange(event.currentTarget.checked)} />
      <span id={`${id}-text`}>
        <label htmlFor={`${id}-box`}>{t('terms.agreeLead')}</label> <TermsLinksText terms={terms} linkClassName="jx-cc-terms-link" />
      </span>
    </div>
  )
}

/** 「其他登录方式」一排：圆形图标加名字，点了换到那一种。 */
function OtherMethods({ channels, size, note, onSelect }: {
  channels: readonly CompactChannel[]
  size: 'large' | 'small'
  note?: ReactNode
  onSelect: (method: LoginMethodId) => void
}) {
  const { t } = useI18n()
  const id = useId()
  const translate = useCallback((key: string, values?: Record<string, string | number>) => t(key as MessageKey, values), [t])
  return (
    <div className={size === 'small' ? 'jx-cc-others jx-cc-others-small' : 'jx-cc-others'}>
      {channels.length > 0 && (
        <>
          <p id={`${id}-label`} className="jx-cc-divider">{t('login.otherMethods')}</p>
          <ul className="jx-cc-methods" aria-labelledby={`${id}-label`}>
            {channels.map(channel => (
              <li key={channel.id}>
                <button type="button" className="jx-cc-method" onClick={() => onSelect(channel.method)}>
                  <span className="jx-cc-method-icon" aria-hidden="true">{channel.compact.icon()}</span>
                  <span className="jx-cc-method-label">{channel.compact.label(translate)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {note && <p className="jx-cc-note">{note}</p>}
    </div>
  )
}

/** 表单页的头：返回键、居中的标题、上次登录的标。挂上时焦点移到标题。 */
function CompactHeader({ title, backLabel, onBack, lastUsed }: {
  title: string
  backLabel: string | null
  onBack: () => void
  lastUsed: boolean
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="jx-cc-head">
      {backLabel !== null && (
        <button type="button" className="jx-cc-back" aria-label={backLabel} onClick={onBack}>
          <ChevronLeft aria-hidden="true" />
        </button>
      )}
      <h1 ref={ref} tabIndex={-1} className="jx-cc-heading">{title}</h1>
      {lastUsed && <span className="jx-cc-tag">{t('compact.lastUsed')}</span>}
    </div>
  )
}

/** 目录还没读到、读不到、或者一种方式都没有时的卡片。 */
function CompactStatus({ children, layout }: { children: ReactNode; layout: CardLayout }) {
  const { t } = useI18n()
  useDocumentTitle('login.heading')
  return (
    <AuthLayout compact={layout}>
      <section className="jx-cc-status" aria-labelledby="compact-status-heading">
        {layout === 'popup' && <BrandRow />}
        <h1 id="compact-status-heading" className="jx-cc-title">{t('welcome.heading')}</h1>
        {children}
      </section>
    </AuthLayout>
  )
}

const channelTitles: Record<LoginMethodId, MessageKey> = {
  wechat: 'compact.wechat.title', sms: 'compact.sms.title', email: 'compact.email.title',
  sso: 'compact.sso.title', password: 'compact.password.title',
}

/** 渠道尚未就绪时保留入口与页面；目录允许该渠道后才挂载会发起认证请求的插件。 */
function UnavailableChannel({ channel, others, defaultChannel, directory, onSelect, onBack, onRetry }: {
  channel: CompactChannel
  others: readonly CompactChannel[]
  defaultChannel: CompactChannel
  directory: LoginDirectory
  onSelect: (method: LoginMethodId) => void
  onBack: () => void
  onRetry: () => void
}) {
  const { t } = useI18n()
  useDocumentTitle(channelTitles[channel.method])
  const translate = (key: string, values?: Record<string, string | number>) => t(key as MessageKey, values)
  const label = channel.compact.label(translate)
  const terms = resolveTerms(directory.terms)
  const wechat = channel.method === 'wechat'
  return (
    <section className="jx-cc-view jx-cc-unavailable-view" data-method={channel.method}>
      <CompactHeader
        title={t(channelTitles[channel.method])}
        backLabel={channel === defaultChannel ? null : t('compact.back', { method: defaultChannel.compact.label(translate) })}
        onBack={onBack}
        lastUsed={false}
      />
      <p className="jx-cc-hint">{t(wechat ? 'compact.wechat.hint' : 'compact.unavailable.hint')}</p>
      <div className={wechat ? 'jx-cc-qrbox jx-cc-unavailable-code' : 'jx-cc-unavailable-panel'} role="status">
        <span className="jx-cc-unavailable-icon" aria-hidden="true">{wechat ? <QrCode /> : channel.compact.icon()}</span>
        <strong>{t('compact.unavailable.title', { method: label })}</strong>
        <p>{t('compact.unavailable.detail', { method: label })}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" size={14} />{t('compact.unavailable.retry')}
        </Button>
        {wechat && ['tl', 'tr', 'bl', 'br'].map(corner => <i key={corner} className={`jx-cc-crn jx-cc-crn-${corner}`} aria-hidden="true" />)}
      </div>
      <OtherMethods channels={others} size="large" onSelect={onSelect} />
      {hasTerms(terms) && <TermsLine terms={terms} />}
    </section>
  )
}

type Translate = (key: string, values?: Record<string, string | number>) => string

/** 一种登录方式的卡片：内核把卡片里共用的部分画好交给渠道视图。 */
function ChannelView({
  channel, others, defaultChannel, lastUsed, directory, entry, channelApi, accepted, onAccept, onSelect, onBack,
  translate, onAuthenticated, onNotice, onClearNotice, returned, notice, action,
}: {
  action: AuthChannelDescriptor | undefined
  channel: CompactChannel
  others: readonly CompactChannel[]
  defaultChannel: CompactChannel
  lastUsed: boolean
  directory: LoginDirectory
  entry: AuthorizeEntry
  channelApi: AuthChannelApi
  accepted: boolean
  onAccept: (next: boolean) => void
  onSelect: (method: LoginMethodId) => void
  onBack: () => void
  translate: Translate
  onAuthenticated: (result: SignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
  returned: boolean
  notice: unknown
}) {
  const { t } = useI18n()
  const method = channel.method
  const resolvedTerms = resolveTerms(directory.terms)
  const termsShown = hasTerms(resolvedTerms)
  const backLabel = channel === defaultChannel ? null : t('compact.back', { method: defaultChannel.compact.label(translate) })

  const setDocumentTitle = useCallback((key: string) => {
    document.title = t('document.title', { page: t(key as MessageKey) })
  }, [t])
  const describe = useCallback((error: unknown) => describeError(error, t), [t])

  // 渠道报告登录成功（回到应用、要选工作空间、要设新密码）时记下这一次用的方式，再交给认证流程内核。
  const handleAuthenticated = useCallback((outcome: AuthSignInOutcome) => {
    if (entry.compact) rememberMethod(method)
    onAuthenticated(outcome as SignInOutcome)
  }, [entry.compact, method, onAuthenticated])

  const compact = useMemo<AuthCompactProps>(() => ({
    lastUsed,
    brand: entry.compact === 'popup' ? <BrandRow /> : null,
    header: (title: string) => <CompactHeader title={title} backLabel={backLabel} onBack={onBack} lastUsed={lastUsed} />,
    otherMethods: ({ size, note }) => <OtherMethods channels={others} size={size} note={entry.compact ? note : undefined} onSelect={onSelect} />,
    terms: termsShown ? <TermsLine terms={resolvedTerms} /> : null,
    agreement: termsShown ? <Agreement terms={resolvedTerms} checked={accepted} onChange={onAccept} /> : null,
    accepted: !termsShown || accepted,
    sso: directory.sso,
    browserLink: entry.compact !== 'popup' ? null : (
      <a className="jx-cc-link" href={browserLoginUrl(entry.returnUrl, window.location.origin)} target="_blank" rel="noopener noreferrer">
        {t('compact.openInBrowser')}
      </a>
    ),
  }), [lastUsed, backLabel, onBack, others, onSelect, termsShown, resolvedTerms, directory.sso, accepted, onAccept, entry.returnUrl, entry.compact, t])

  const props: AuthChannelViewProps = {
    clientId: entry.clientId,
    methods: directory.flags,
    discoveryFailed: false,
    notice,
    returned,
    t: translate,
    setDocumentTitle,
    describeError: describe,
    inspectError: inspectAuthError,
    api: channelApi,
    onAuthenticated: handleAuthenticated,
    onNotice,
    onBack,
    onClearNotice,
    compact: action ? null : compact,
  }
  const View = (action ?? channel).View
  return <View {...props} />
}

export interface LoginCardProps {
  entry: AuthorizeEntry
  channelApi: AuthChannelApi
  onAuthenticated: (result: SignInOutcome) => void
  onNotice: (error: unknown) => void
  onClearNotice: () => void
  returned: boolean
  notice: unknown
}

/** 旧服务读目录失败时仍允许网页使用账号与企业登录。实际认证由身份服务决定。 */
const webFallback: LoginDirectory = {
  flags: { wechat: false, sms: false, email: false, registration: false },
  methods: ['password', 'sso'],
  sso: { defaultDomain: null, domainSuffix: null, searchEnabled: false },
  terms: { serviceUrl: null, privacyUrl: null },
}

export function LoginCard({ entry, channelApi, onAuthenticated, onNotice, onClearNotice, returned, notice }: LoginCardProps) {
  const host = useAuthHost()
  const { t } = useI18n()
  const api = useApi()
  const [channels, setChannels] = useState(() => host.authChannels.list())
  useEffect(() => host.authChannels.subscribe(() => setChannels(host.authChannels.list())), [host.authChannels])

  const [response, setDirectory] = useState<LoginDirectory | null>(null)
  const [failed, setFailed] = useState(false)
  const [lookup, setLookup] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    void api.loginDirectory(entry.clientId, controller.signal).then(
      value => {
        if (!controller.signal.aborted) setDirectory(value)
      },
      () => {
        if (!controller.signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
  }, [api, entry.clientId, lookup])

  // 只在打开时读一次：这一次登录里换方式不改记住的那一种，登录成功才改。
  const web = !entry.compact
  const layout = entry.compact || 'web'
  const directory = response ?? (web && failed ? webFallback : null)
  const [remembered] = useState(() => entry.compact ? recallMethod() : null)
  const [selected, setSelected] = useState<string | null>(null)
  const [accepted, setAccepted] = useState(false)

  const available = useMemo<readonly CompactChannel[]>(() => {
    if (!directory) return []
    const compactChannels = channels.filter(hasCompact)
    return orderedMethods(directory).flatMap(method => {
      const channel = compactChannels.find(c => c.method === method)
      return channel && channel.available(directory.flags) ? [channel] : []
    })
  }, [channels, directory])

  const shown = useMemo<readonly CompactChannel[]>(() => {
    if (entry.compact !== 'desktop') return available
    const registered = channels.filter(hasCompact)
    // 保留未就绪渠道的位置；可用渠道之间仍沿用平台目录给的顺序。
    const ready = [...available]
    return LOGIN_METHOD_IDS.flatMap(method => {
      const channel = registered.find(c => c.method === method)
      if (!channel) return []
      if (!available.some(c => c.method === method)) return [channel]
      const next = ready.shift()
      return next ? [next] : []
    })
  }, [available, channels, entry.compact])

  const actions = web ? channels.filter(c => c.placement === 'action' && c.available(directory?.flags ?? null)) : []
  const action = actions.find(c => c.id === selected)
  const translate = useCallback<Translate>((key, values) => t(key as MessageKey, values), [t])
  const select = useCallback((method: string) => {
    onClearNotice()
    setSelected(method)
  }, [onClearNotice])
  const back = useCallback(() => {
    onClearNotice()
    setSelected(null)
  }, [onClearNotice])

  if (failed && !web) {
    return (
      <CompactStatus layout={layout}>
        <ErrorAlert message={t('compact.discoveryFailed')} />
        <Button variant="primary" className="jx-cc-primary" onClick={() => setLookup(n => n + 1)}>{t('method.reload')}</Button>
      </CompactStatus>
    )
  }
  if (!directory) {
    return (
      <CompactStatus layout={layout}>
        <BusyLine message={t('method.loading')} />
      </CompactStatus>
    )
  }
  const order = shown.map(c => c.method)
  const defaultId = entry.compact === 'desktop' && order.includes('wechat') ? 'wechat'
    : web ? defaultWebLoginMethod(order, directory.methods === null) : defaultMethod(order, remembered)
  const defaultChannel = shown.find(c => c.method === defaultId)
  const active = shown.find(c => c.method === (selected ?? defaultId)) ?? defaultChannel
  if (!active || !defaultChannel) {
    return (
      <CompactStatus layout={layout}>
        <p className="jx-cc-hint">{t('compact.noMethods')}</p>
      </CompactStatus>
    )
  }
  return (
    <AuthLayout compact={layout} width={action?.layoutWidth ?? 'form'}>
      {!action && !available.includes(active) ? (
        <UnavailableChannel
          key={active.id}
          channel={active}
          others={shown.filter(c => c !== active)}
          defaultChannel={defaultChannel}
          directory={directory}
          onSelect={select}
          onBack={back}
          onRetry={() => setLookup(n => n + 1)}
        />
      ) : <ChannelView
        key={action?.id ?? active.id}
        action={action}
        channel={active}
        others={shown.filter(c => c !== active)}
        defaultChannel={defaultChannel}
        lastUsed={remembered === active.method}
        directory={directory}
        entry={entry}
        channelApi={channelApi}
        accepted={accepted}
        onAccept={setAccepted}
        onSelect={select}
        onBack={back}
        translate={translate}
        onAuthenticated={onAuthenticated}
        onNotice={onNotice}
        onClearNotice={onClearNotice}
        returned={returned}
        notice={notice}
      />}
      {web && !action && (
        <>
          {actions.map(item => (
            <p className="jx-action-row" key={item.id}>
              {item.prompt?.(translate)}{' '}
              <Button variant="ghost" size="sm" className="jx-auth-link-btn" onClick={() => select(item.id)}>
                {item.label(translate)}
              </Button>
            </p>
          ))}
          <SignupLinks />
          {failed && (
            <p className="jx-cc-note" role="status">
              {t('method.discoveryFailed')}{' '}
              <Button variant="ghost" size="sm" className="jx-auth-link-btn" onClick={() => setLookup(n => n + 1)}>{t('method.reload')}</Button>
            </p>
          )}
        </>
      )}
    </AuthLayout>
  )
}
