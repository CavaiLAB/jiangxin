import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthChannelApi, AuthChannelDescriptor, AuthChannelViewProps, AuthCompactProps, AuthSignInOutcome } from '@jx/platform/contracts'
import logoUrl from '../../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import { useAuthHost } from '../host.tsx'
import { useDocumentTitle, useI18n } from '../i18n/i18n.tsx'
import type { MessageKey } from '../i18n/messages.ts'
import { useApi } from '../lib/api-context.tsx'
import type { LoginDirectory, LoginMethodId, SignInOutcome, TermsLinks } from '../lib/api.ts'
import { defaultMethod, orderedMethods, recallMethod, rememberMethod } from '../lib/compact.ts'
import { browserLoginUrl, type AuthorizeEntry } from '../lib/entry.ts'
import { describeError, inspectAuthError } from '../lib/errors.ts'
import { AuthLayout } from './auth-layout.tsx'
import { BusyLine, ErrorAlert } from './feedback.tsx'

/** 登记了紧凑排版的渠道。 */
type CompactChannel = AuthChannelDescriptor & { readonly compact: NonNullable<AuthChannelDescriptor['compact']> }

function hasCompact(channel: AuthChannelDescriptor): channel is CompactChannel {
  return channel.compact !== undefined
}

/** 品牌行：标志加产品名。 */
function BrandRow() {
  const { t } = useI18n()
  return (
    <div className="jx-cc-brand">
      <img src={logoUrl} alt="" width={34} height={34} />
      <span>{t('product.name')}</span>
    </div>
  )
}

/** 协议的两个链接：在新窗口打开（客户端里交给系统浏览器），不离开登录卡片。 */
function TermsLinksText({ terms }: { terms: TermsLinks }) {
  const { t } = useI18n()
  const service = terms.serviceUrl && (
    <a className="jx-cc-terms-link" href={terms.serviceUrl} target="_blank" rel="noopener noreferrer">{t('compact.termsService')}</a>
  )
  const privacy = terms.privacyUrl && (
    <a className="jx-cc-terms-link" href={terms.privacyUrl} target="_blank" rel="noopener noreferrer">{t('compact.termsPrivacy')}</a>
  )
  return (
    <>
      {service}
      {service && privacy && <> {t('compact.termsAnd')} </>}
      {privacy}
    </>
  )
}

/** 扫码页底部的一行：登录即表示已阅读并同意……。 */
function TermsLine({ terms }: { terms: TermsLinks }) {
  const { t } = useI18n()
  return (
    <p className="jx-cc-terms">
      {t('compact.termsLead')} <TermsLinksText terms={terms} />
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
        <label htmlFor={`${id}-box`}>{t('compact.agreeLead')}</label> <TermsLinksText terms={terms} />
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
                <button type="button" className="jx-cc-method" onClick={() => onSelect(channel.compact.method)}>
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
function CompactStatus({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  useDocumentTitle('login.heading')
  return (
    <AuthLayout compact>
      <section className="jx-cc-status" aria-labelledby="compact-status-heading">
        <BrandRow />
        <h1 id="compact-status-heading" className="jx-cc-title">{t('welcome.heading')}</h1>
        {children}
      </section>
    </AuthLayout>
  )
}

type Translate = (key: string, values?: Record<string, string | number>) => string

/** 一种登录方式的卡片：内核把卡片里共用的部分画好交给渠道视图。 */
function CompactMethod({
  channel, others, defaultChannel, lastUsed, directory, entry, channelApi, accepted, onAccept, onSelect, onBack,
  translate, onAuthenticated, onNotice, onClearNotice, returned, notice,
}: {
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
  const method = channel.compact.method
  const termsShown = directory.terms.serviceUrl !== null || directory.terms.privacyUrl !== null
  const backLabel = channel === defaultChannel ? null : t('compact.back', { method: defaultChannel.compact.label(translate) })

  const setDocumentTitle = useCallback((key: string) => {
    document.title = t('document.title', { page: t(key as MessageKey) })
  }, [t])
  const describe = useCallback((error: unknown) => describeError(error, t), [t])

  // 渠道报告登录成功（回到应用、要选工作空间、要设新密码）时记下这一次用的方式，再交给认证流程内核。
  const handleAuthenticated = useCallback((outcome: AuthSignInOutcome) => {
    rememberMethod(method)
    onAuthenticated(outcome as SignInOutcome)
  }, [method, onAuthenticated])

  const compact = useMemo<AuthCompactProps>(() => ({
    lastUsed,
    brand: <BrandRow />,
    header: (title: string) => <CompactHeader title={title} backLabel={backLabel} onBack={onBack} lastUsed={lastUsed} />,
    otherMethods: ({ size, note }) => <OtherMethods channels={others} size={size} note={note} onSelect={onSelect} />,
    terms: termsShown ? <TermsLine terms={directory.terms} /> : null,
    agreement: termsShown ? <Agreement terms={directory.terms} checked={accepted} onChange={onAccept} /> : null,
    accepted: !termsShown || accepted,
    sso: directory.sso,
    browserLink: (
      <a className="jx-cc-link" href={browserLoginUrl(entry.returnUrl, window.location.origin)} target="_blank" rel="noopener noreferrer">
        {t('compact.openInBrowser')}
      </a>
    ),
  }), [lastUsed, backLabel, onBack, others, onSelect, termsShown, directory, accepted, onAccept, entry.returnUrl, t])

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
    compact,
  }
  const View = channel.View
  return (
    <AuthLayout compact>
      <View {...props} />
    </AuthLayout>
  )
}

/**
 * 紧凑排版的登录：客户端登录窗口里的一张卡片，授权请求带 display=popup 时用。
 *
 *   - 显示哪些方式、排什么顺序照登录方式目录（带 client_id 读，身份服务按这个客户端的形态回）；目录还没有新字段时按四个开关推；
 *   - 缺省显示本机记住的上次登录成功用的方式，它不可用时显示排在第一的；记住的那一种标「上次登录」；
 *   - 别的方式在「其他登录方式」一排里换，左上角返回缺省那一种；
 *   - 配了协议时，扫码页底部是一行说明，表单页要勾选协议才能点主按钮；
 *   - 渠道报告登录成功（回到授权请求、要选工作空间、要设新密码都算）时记下这一次用的方式；单点登录在落点完成时记。
 */
export function CompactLogin({ entry, channelApi, onAuthenticated, onNotice, onClearNotice, returned, notice }: {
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

  const [directory, setDirectory] = useState<LoginDirectory | null>(null)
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
  const [remembered] = useState(recallMethod)
  const [selected, setSelected] = useState<LoginMethodId | null>(null)
  const [accepted, setAccepted] = useState(false)

  const shown = useMemo<readonly CompactChannel[]>(() => {
    if (!directory) return []
    const compactChannels = channels.filter(hasCompact)
    return orderedMethods(directory).flatMap(method => {
      const channel = compactChannels.find(c => c.compact.method === method)
      return channel && channel.available(directory.flags) ? [channel] : []
    })
  }, [channels, directory])

  const translate = useCallback<Translate>((key, values) => t(key as MessageKey, values), [t])
  const select = useCallback((method: LoginMethodId) => {
    onClearNotice()
    setSelected(method)
  }, [onClearNotice])
  const back = useCallback(() => {
    onClearNotice()
    setSelected(null)
  }, [onClearNotice])

  if (failed) {
    return (
      <CompactStatus>
        <ErrorAlert message={t('compact.discoveryFailed')} />
        <Button variant="primary" className="jx-cc-primary" onClick={() => setLookup(n => n + 1)}>{t('method.reload')}</Button>
      </CompactStatus>
    )
  }
  if (!directory) {
    return (
      <CompactStatus>
        <BusyLine message={t('method.loading')} />
      </CompactStatus>
    )
  }
  const defaultId = defaultMethod(shown.map(c => c.compact.method), remembered)
  const defaultChannel = shown.find(c => c.compact.method === defaultId)
  const active = shown.find(c => c.compact.method === (selected ?? defaultId)) ?? defaultChannel
  if (!active || !defaultChannel) {
    return (
      <CompactStatus>
        <p className="jx-cc-hint">{t('compact.noMethods')}</p>
      </CompactStatus>
    )
  }
  return (
    <CompactMethod
      key={active.id}
      channel={active}
      others={shown.filter(c => c !== active)}
      defaultChannel={defaultChannel}
      lastUsed={remembered === active.compact.method}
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
    />
  )
}
