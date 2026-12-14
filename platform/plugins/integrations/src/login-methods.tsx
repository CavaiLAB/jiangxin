import { useEffect, useId, useState, type ChangeEvent } from 'react'
import { ArrowDown, ArrowUp, Boxes, CheckCircle2, CircleAlert, ExternalLink, KeyRound, Laptop, Mail, QrCode, RefreshCw, RotateCcw, ShieldCheck, TriangleAlert, UserPlus } from 'lucide-react'
import { Button, Modal, SegmentedTabs, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRequestAborted, defaultWebLoginMethod, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, PasswordInput, Spinner } from '@jx/ui-kit'
import { AuthCardPreviewCanvas } from './auth-preview-card.tsx'
import {
  loginMethodNames, sceneNames, surfaceNames,
  type DefaultDomainStatus, type EnterpriseProfile, type IntegrationsApi, type IntegrationTab, type LoginMethodId, type LoginMethodReason, type LoginMethodSettings,
  type LoginMethodSettingsInput, type LoginMethodState, type LoginSurface, type WechatEnvVersion,
} from './integration-types.ts'

/** 页面上正在改的那一份设置：输入框里的字照原样留着，保存时才规整。 */
export interface Draft {
  methods: { id: LoginMethodId; web: boolean; desktop: boolean }[]
  defaultDomain: string
  domainSuffix: string
  searchEnabled: boolean
  ssoEmailDomains: string
  emailEnterpriseOnly: boolean
  emailAllowedDomains: string
  wechatEnabled: boolean
  wechatAppId: string
  wechatAppSecret: string
  wechatEnvironmentVersion: WechatEnvVersion
  wechatQuickLoginEnabled: boolean
  registrationEnabled: boolean
  includeRegistration: boolean
  serviceUrl: string
  privacyUrl: string
}

type TextKey =
  | 'defaultDomain'
  | 'domainSuffix'
  | 'ssoEmailDomains'
  | 'emailAllowedDomains'
  | 'wechatAppId'
  | 'wechatAppSecret'
  | 'serviceUrl'
  | 'privacyUrl'

const surfaces: readonly LoginSurface[] = ['web', 'desktop']
const tenantCode = /^[a-z0-9]{1,64}$/
const domainLabel = /^[a-z0-9-]{1,63}$/
const wechatAppIdRule = /^[A-Za-z0-9]{1,64}$/

export function parseDomainList(raw: string): string[] {
  const seen = new Set<string>()
  for (const token of raw.split(/[\s,，;；]+/)) {
    const cleaned = token.trim().toLowerCase().replace(/^@/, '')
    if (cleaned && !seen.has(cleaned)) seen.add(cleaned)
  }
  return [...seen]
}

export function emailDomainValid(domain: string): boolean {
  const clean = domain.trim().toLowerCase().replace(/^@/, '')
  if (!clean || clean.length > 253 || !clean.includes('.')) return false
  const labels = clean.split('.')
  if (labels.length < 2 || /^\d+$/.test(labels[labels.length - 1]!)) return false
  return labels.every(label => domainLabel.test(label) && !label.startsWith('-') && !label.endsWith('-'))
}

export const DEFAULT_SERVICE_URL = 'https://legal.deepsingularity.cn/legal/user-privacy-policy.html'
export const DEFAULT_PRIVACY_URL = 'https://legal.deepsingularity.cn/legal/privacy-policy.html'

export const toDraft = (data: LoginMethodSettings): Draft => {
  const useDefaultTerms = data.terms.serviceUrl === null && data.terms.privacyUrl === null
  return {
    methods: data.methods.map(({ id, web, desktop }) => ({ id, web, desktop })),
    defaultDomain: data.sso.defaultDomain ?? '',
    domainSuffix: data.sso.domainSuffix ?? '',
    searchEnabled: data.sso.searchEnabled,
    ssoEmailDomains: (data.sso.emailDomains ?? []).join(', '),
    emailEnterpriseOnly: data.email?.enterpriseOnly ?? false,
    emailAllowedDomains: (data.email?.allowedDomains ?? []).join(', '),
    wechatEnabled: data.wechat?.enabled ?? false,
    wechatAppId: data.wechat?.appId ?? '',
    wechatAppSecret: '',
    wechatEnvironmentVersion: data.wechat?.environmentVersion ?? 'release',
    wechatQuickLoginEnabled: data.wechat?.quickLoginEnabled ?? true,
    registrationEnabled: data.registration?.enabled ?? false,
    includeRegistration: data.registration !== undefined,
    serviceUrl: data.terms.serviceUrl ?? (useDefaultTerms ? DEFAULT_SERVICE_URL : ''),
    privacyUrl: data.terms.privacyUrl ?? (useDefaultTerms ? DEFAULT_PRIVACY_URL : ''),
  }
}

const blank = (value: string) => value.trim() || null

/** 整份写回去的请求体：去掉首尾空白，空的写成 null，企业域名与后缀转成小写。 */
export function toInput(draft: Draft, revision: number): LoginMethodSettingsInput {
  return {
    revision,
    methods: draft.methods.map(({ id, web, desktop }) => ({ id, web, desktop })),
    sso: {
      defaultDomain: blank(draft.defaultDomain.toLowerCase()),
      domainSuffix: blank(draft.domainSuffix.toLowerCase()),
      searchEnabled: draft.searchEnabled,
      emailDomains: parseDomainList(draft.ssoEmailDomains),
    },
    email: {
      enterpriseOnly: draft.emailEnterpriseOnly,
      allowedDomains: parseDomainList(draft.emailAllowedDomains),
    },
    wechat: {
      enabled: draft.wechatEnabled,
      appId: blank(draft.wechatAppId),
      appSecret: blank(draft.wechatAppSecret),
      clearAppSecret: false,
      environmentVersion: draft.wechatEnvironmentVersion,
      quickLoginEnabled: draft.wechatQuickLoginEnabled,
    },
    terms: { serviceUrl: blank(draft.serviceUrl), privacyUrl: blank(draft.privacyUrl) },
    ...(draft.includeRegistration ? { registrationEnabled: draft.registrationEnabled } : {}),
  }
}

const hasControl = (text: string) => [...text].some((ch) => { const code = ch.codePointAt(0) ?? 0; return code < 0x20 || code === 0x7f })

/**
 * 协议链接：要以 https:// 开头，再用 URL 解析看协议与主机；不许带账号口令、空白和控制字符。空的算合规（表示不填）。
 */
export function httpsLink(value: string): boolean {
  const text = value.trim()
  if (!text) return true
  if (/\s/.test(text) || hasControl(text) || text.length > 2048 || !/^https:\/\//i.test(text)) return false
  let url: URL
  try { url = new URL(text) } catch { return false }
  return url.protocol === 'https:' && url.hostname !== '' && url.username === '' && url.password === ''
}

/** 域名后缀：可以以点开头，逐段检查（每段 1 到 63 个小写字母、数字或连字符，不以连字符开头或结尾）。空的算合规。 */
export function domainSuffixValid(value: string): boolean {
  const text = value.trim().toLowerCase()
  if (!text) return true
  const body = text.startsWith('.') ? text.slice(1) : text
  if (!body || text.length > 253) return false
  return body.split('.').every((label) => domainLabel.test(label) && !label.startsWith('-') && !label.endsWith('-'))
}

/** 每种方式用不了时，说清缺什么、去哪配。 */
export function reasonText(id: LoginMethodId, reason: LoginMethodReason | null): string {
  switch (reason) {
    case 'wechat_not_configured': return '尚未配置微信小程序参数，可在下方「微信登录设置」中开启并填写，或由部署配置提供。'
    case 'delivery_not_bound': return '「消息与验证码」里还没给「' + sceneNames[id === 'sms' ? 'sms-login' : 'email-login'] + '」绑模板。'
    case 'cache_unavailable': return '平台的共享缓存连不上，' + (id === 'wechat' ? '扫码' : '验证码') + '暂时用不了。'
    case 'no_connector': return '还没有启用的企业 SSO 连接器。'
    default: return '暂时用不了。'
  }
}

const domainStatusText: Record<Exclude<DefaultDomainStatus, 'none'>, string> = {
  ready: '这个企业能用企业 SSO 登录，登录页会预先填好它。',
  unavailable: '查不到这个企业，或它现在不能登录；登录页不会预先填它。',
  no_connector: '这个企业还没有启用的连接器；登录页不会预先填它。',
}

export function loginMethodsError(e: unknown): string {
  if (!(e instanceof RequestError)) return '连接失败，请检查网络后重试。'
  const fields: Record<string, string> = {
    revision: '设置已被其他管理员修改，请刷新后再改。',
    methods: '登录方式的列表不完整，请刷新后再改。',
    'sso/defaultDomain': '默认企业域名只能用小写字母和数字，最多 64 个字。',
    'sso/domainSuffix': '域名后缀的格式不对，例如 .example.com。',
    'sso/emailDomains': 'SSO 关联企业邮箱后缀格式不对，请填写如 company.com 的域名。',
    'email/allowedDomains': '企业邮箱后缀白名单不能为空且格式需如 company.com。',
    'wechat/appId': '微信小程序 AppID 仅支持字母与数字，最多 64 位。',
    'wechat/appSecret': '启用微信小程序登录时请填写有效的小程序 AppSecret。',
    'wechat/environmentVersion': '小程序环境版本仅支持正式版、体验版或开发版。',
    'terms/serviceUrl': '用户服务协议要填以 https:// 开头的完整链接。',
    'terms/privacyUrl': '隐私政策要填以 https:// 开头的完整链接。',
  }
  const hint = fields[e.pointer.slice(2)]
  if (hint) return hint
  if (e.status === 401) return '会话已过期，请重新登录。'
  if (e.status === 403) return '此账号没有平台管理权限。'
  if (e.status === 404) return '当前平台尚未启用登录方式设置。'
  return e.status === 400 ? '请核对填写的设置。' : '登录方式设置暂时不可用，请稍后重试。'
}

/** 按登录卡片的规则预览这个入口首次打开时显示的方式。 */
export function preferred(draft: Draft, data: LoginMethodSettings, surface: LoginSurface): LoginMethodId | undefined {
  const wechatReadyLocally = draft.wechatEnabled && draft.wechatAppId.trim().length > 0 && (Boolean(draft.wechatAppSecret.trim()) || Boolean(data.wechat?.hasAppSecret))
  const enabled = draft.methods
    .filter(m => m[surface] && data.methods.some(s => s.id === m.id && (s.available || (m.id === 'wechat' && wechatReadyLocally && s.reason === 'wechat_not_configured'))))
    .map(m => m.id)
  return surface === 'web' ? defaultWebLoginMethod(enabled) : enabled[0]
}

function MethodState({
  state, id, onNavigateDelivery,
}: {
  state: LoginMethodState | undefined
  id: LoginMethodId
  onNavigateDelivery?(tab: IntegrationTab): void
}) {
  const deliveryTab: IntegrationTab | null = id === 'sms' ? 'sms' : id === 'email' ? 'email' : null
  if (state?.available) {
    return (
      <div className="login-method-state">
        <div className="login-method-state-line">
          <Tag tone="success">可用</Tag>
          {deliveryTab && onNavigateDelivery && (
            <button type="button" className="method-delivery-link" onClick={() => onNavigateDelivery(deliveryTab)}>
              {id === 'sms' ? '管理短信通道 →' : '管理邮件通道 →'}
            </button>
          )}
        </div>
      </div>
    )
  }
  const reason = state?.reason ?? null
  return (
    <div className="login-method-state">
      <div className="login-method-state-line">
        <Tag tone="warning">{reason === 'cache_unavailable' ? '暂不可用' : '未配置'}</Tag>
        {deliveryTab && reason !== 'cache_unavailable' && onNavigateDelivery && (
          <button type="button" className="method-delivery-link" onClick={() => onNavigateDelivery(deliveryTab)}>
            {id === 'sms' ? '去配置短信通道 →' : '去配置发件邮箱 →'}
          </button>
        )}
      </div>
      <small>{reasonText(id, reason)}</small>
    </div>
  )
}

function SettingField({ label, hint, error, value, change, ...props }: {
  label: string; hint?: string; error?: string; value: string; change(value: string): void
  placeholder?: string; type?: string; maxLength?: number; disabled?: boolean; autoComplete?: string
}) {
  const id = useId()
  return <Field data-invalid={error ? true : undefined}><FieldLabel htmlFor={id}>{label}</FieldLabel>
    <FormInput id={id} value={value} aria-invalid={error ? true : undefined} onChange={(e: ChangeEvent<HTMLInputElement>) => change(e.target.value)} {...props} />
    {hint && <FieldDescription>{hint}</FieldDescription>}<FieldError>{error}</FieldError></Field>
}

export function LoginMethodsSettings({ api, data, enterprise = null, embedded = false, onChange, onAccessError, onNavigateDelivery, onNavigateApps }: {
  api: IntegrationsApi; data: LoginMethodSettings; enterprise?: EnterpriseProfile | null; embedded?: boolean
  onChange(v: LoginMethodSettings): void; onAccessError(e: unknown): void
  onNavigateDelivery?(tab: IntegrationTab): void
  onNavigateApps?(): void
}) {
  const [draft, setDraft] = useState(() => toDraft(data))
  const [revision, setRevision] = useState(data.revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [secretVisible, setSecretVisible] = useState(false)
  const [invalid, setInvalid] = useState<Partial<Record<TextKey, string>>>({})
  const [confirm, setConfirm] = useState<LoginSurface[] | null>(null)
  const [previewTab, setPreviewTab] = useState<'desktop' | 'web' | 'org'>('desktop')
  const [previewShowPending, setPreviewShowPending] = useState(false)
  const secretFieldId = useId()
  // 读到新的修订（保存成功、刷新时别人改过）就换成服务端的那一份；同一修订再读一遍只更新状态，不丢正在改的。
  if (revision !== data.revision) { setRevision(data.revision); setDraft(toDraft(data)); setInvalid({}) }

  const saved = JSON.stringify(toInput(toDraft(data), 0))
  const dirty = JSON.stringify(toInput(draft, 0)) !== saved
  const first: Record<LoginSurface, LoginMethodId | undefined> = { web: preferred(draft, data, 'web'), desktop: preferred(draft, data, 'desktop') }
  const empty = surfaces.filter((s) => !first[s])
  const domainStatus = data.sso.defaultDomainStatus !== 'none' && draft.defaultDomain.trim().toLowerCase() === (data.sso.defaultDomain ?? '')
    ? domainStatusText[data.sso.defaultDomainStatus] : undefined

  const parsedEmailDomains = parseDomainList(draft.emailAllowedDomains)
  const parsedSsoDomains = parseDomainList(draft.ssoEmailDomains)
  const wechatFromDeployment = data.wechat?.fromDeployment === true
  const wechatHasSecret = data.wechat?.hasAppSecret === true

  function edit<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }))
    if (key in invalid) setInvalid((v) => ({ ...v, [key]: undefined }))
  }
  function toggle(index: number, surface: LoginSurface, on: boolean) {
    setDraft((d) => ({ ...d, methods: d.methods.map((m, i) => i === index ? { ...m, [surface]: on } : m) }))
  }
  function move(index: number, step: -1 | 1) {
    setDraft((d) => {
      const methods = [...d.methods]
      const [item] = methods.splice(index, 1)
      methods.splice(index + step, 0, item!)
      return { ...d, methods }
    })
  }
  async function reload() {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { onChange(await api.loginMethods()) } catch (e) { onAccessError(e); setError(loginMethodsError(e)) } finally { setBusy(false) }
  }
  function check() {
    const next: Partial<Record<TextKey, string>> = {}
    const domain = draft.defaultDomain.trim().toLowerCase()
    if (domain && !tenantCode.test(domain)) next.defaultDomain = '只能用小写字母和数字，最多 64 个字。'
    if (!domainSuffixValid(draft.domainSuffix)) next.domainSuffix = '格式不对，例如 .example.com。'
    if (parsedSsoDomains.length > 32 || !parsedSsoDomains.every(emailDomainValid)) {
      next.ssoEmailDomains = '请填写合法的企业邮箱后缀（如 company.com），多个后缀用逗号分隔，最多 32 个。'
    }
    if (draft.emailEnterpriseOnly && parsedEmailDomains.length === 0) {
      next.emailAllowedDomains = '开启「仅允许本企业邮箱后缀」时，请至少填写一个企业邮箱域名。'
    } else if (parsedEmailDomains.length > 32 || !parsedEmailDomains.every(emailDomainValid)) {
      next.emailAllowedDomains = '请填写合法的企业邮箱后缀（如 company.com），多个后缀用逗号分隔，最多 32 个。'
    }
    const appId = draft.wechatAppId.trim()
    if (appId && !wechatAppIdRule.test(appId)) {
      next.wechatAppId = '小程序 AppID 只能用字母与数字，最多 64 位。'
    }
    if (draft.wechatEnabled && !wechatFromDeployment) {
      if (!appId) next.wechatAppId = '启用微信小程序登录时，请填写小程序 AppID。'
      if (!draft.wechatAppSecret.trim() && !wechatHasSecret) next.wechatAppSecret = '首次启用微信小程序登录时，请填写小程序 AppSecret。'
    }
    if (!httpsLink(draft.serviceUrl)) next.serviceUrl = '要填以 https:// 开头的完整链接。'
    if (!httpsLink(draft.privacyUrl)) next.privacyUrl = '要填以 https:// 开头的完整链接。'
    setInvalid(next)
    return Object.keys(next).length === 0
  }
  function requestSave() {
    if (busy) return
    setError(''); setNotice('')
    if (!check()) return
    if (empty.length) { setConfirm(empty); return }
    void save()
  }
  async function save() {
    setConfirm(null); setBusy(true); setError(''); setNotice('')
    try {
      await api.saveLoginMethods(toInput(draft, data.revision))
      setNotice('设置已保存。')
      onChange(await api.loginMethods())
    } catch (e) { onAccessError(e); setError(loginMethodsError(e)) } finally { setBusy(false) }
  }
  function discard() { setDraft(toDraft(data)); setInvalid({}); setError(''); setNotice('') }

  const conflict = error === loginMethodsError(new RequestError(409, '#/revision'))
  const fallback = (list: readonly LoginSurface[]) => list.map((s) => surfaceNames[s]).join('和')
  const previewSurface: LoginSurface = previewTab === 'web' ? 'web' : 'desktop'
  const wechatReadyLocally = draft.wechatEnabled
    && draft.wechatAppId.trim().length > 0
    && (Boolean(draft.wechatAppSecret.trim()) || wechatHasSecret)
  const isMethodReady = (id: LoginMethodId) =>
    data.methods.some(s => s.id === id && (s.available || (id === 'wechat' && wechatReadyLocally && s.reason === 'wechat_not_configured')))

  const previewCheckedMethods = draft.methods.filter(m => m[previewSurface]).map(m => m.id)
  const previewReadyMethods = previewCheckedMethods.filter(isMethodReady)
  const previewPendingMethods = previewCheckedMethods.filter(id => !isMethodReady(id))
  const previewEffectiveMethods: LoginMethodId[] = (() => {
    const base: LoginMethodId[] = previewReadyMethods.length > 0 ? previewReadyMethods : ['password']
    if (previewSurface === 'web') {
      const lead = defaultWebLoginMethod(base)
      return lead ? [lead, ...base.filter(id => id !== lead)] : base
    }
    return base
  })()
  const previewDisplayedMethods: LoginMethodId[] = previewShowPending && previewCheckedMethods.length > 0
    ? previewCheckedMethods
    : previewEffectiveMethods
  const previewFallbackToPassword = previewReadyMethods.length === 0 && !previewShowPending
  const previewAppName = enterprise?.configured && enterprise.portalTitle.trim()
    ? enterprise.portalTitle.trim()
    : '匠心工业平台'
  const previewBrandName = enterprise?.configured && enterprise.shortName.trim()
    ? enterprise.shortName.trim()
    : previewAppName
  const registrationReady = data.registration?.available ?? false

  const content = <>
    {!embedded && <header className="model-heading"><div>
      <h1>登录方式</h1>
      <p>左侧自定义管理端与客户端开放的登录渠道、自助注册、邮箱白名单与微信/SSO，右侧实时预览真实登录卡片与多组织空间切换效果。</p></div>
      <div className="row-actions">
        {onNavigateApps && (
          <Button variant="outline" disabled={busy} onClick={onNavigateApps}>
            快速接入其他应用 →
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => void reload()} icon={<RefreshCw size={14} />}>刷新</Button>
      </div></header>}
    {error && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{error}{conflict && <> <Button size="sm" variant="outline" disabled={busy} onClick={() => void reload()}>刷新设置</Button></>}</NoticeDescription></Notice>}
    {notice && <Notice tone="neutral" role="status"><CheckCircle2 aria-hidden="true" /><NoticeDescription>{notice}</NoticeDescription></Notice>}

    <div className="login-builder-workspace">
      <div className="login-builder-left">
        <div className="surface-overview-grid" aria-label="管理端与客户端登录入口对比">
          <div className="surface-summary-card">
            <div className="surface-summary-head">
              <span className="surface-summary-icon"><ShieldCheck size={16} aria-hidden="true" /></span>
              <div>
                <strong>{surfaceNames.web}</strong>
                <small>管理控制台登录页</small>
              </div>
              <Tag tone={first.web ? 'info' : 'warning'}>
                {first.web ? '首选：' + loginMethodNames[first.web] : '回退账号密码'}
              </Tag>
            </div>
            <p>面向平台超级管理员与企业管理员，建议保留账号密码或企业单点登录以便运维应急访问。</p>
          </div>
          <div className="surface-summary-card">
            <div className="surface-summary-head">
              <span className="surface-summary-icon"><Laptop size={16} aria-hidden="true" /></span>
              <div>
                <strong>{surfaceNames.desktop}</strong>
                <small>员工桌面端与工作区紧凑登录窗口</small>
              </div>
              <Tag tone={first.desktop ? 'info' : 'warning'}>
                {first.desktop ? '首选：' + loginMethodNames[first.desktop] : '回退账号密码'}
              </Tag>
            </div>
            <p>面向日常办公员工与接入应用，可优先开放微信扫码快速登录、企业邮箱验证码、手机号验证码或企业 SSO。</p>
          </div>
        </div>

        <section className="integration-panel">
          <div className="section-heading">
            <div>
              <h2 className="panel-title-inline"><UserPlus size={18} aria-hidden="true" />新用户自助注册</h2>
              <p>开启后，登录卡片底部自动展示「还没有账号？注册账号」，支持新用户通过邮箱验证码自助完成注册。</p>
            </div>
            <Tag tone={registrationReady ? 'success' : 'warning'}>
              {registrationReady ? '注册邮件通道就绪' : '待绑定注册邮件模板'}
            </Tag>
          </div>
          <div className="settings-body">
            <div className="settings-switch">
              <Switch
                checked={draft.registrationEnabled}
                disabled={busy}
                onChange={(on) => setDraft(d => ({ ...d, registrationEnabled: on, includeRegistration: true }))}
                label="允许新用户自助注册账号"
              />
              <div>
                <strong>允许新用户自助注册账号</strong>
                <p>
                  新用户须验证真实邮箱（自动遵守下方「邮箱验证码登录规则」中的企业邮箱后缀限制）。
                  {!registrationReady && onNavigateDelivery && (
                    <>
                      {' '}当前尚未为「注册邮箱验证」绑定发件模板，
                      <button type="button" className="method-delivery-link" onClick={() => onNavigateDelivery('email')}>
                        去配置注册邮件模板 →
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>

    <section className="integration-panel"><div className="section-heading"><div><h2>入口开关与排列顺序</h2>
      <p>管理端优先显示已开放的微信扫码，其他方式按此顺序排列；客户端首次使用排在最前的可用方式，后续记住员工上次登录方式。</p></div></div>
      {empty.length > 0 && <div className="panel-notice"><Notice tone="warning" role="status"><TriangleAlert aria-hidden="true" />
        <NoticeDescription>{fallback(empty)}现在没有可用且打开的方式，登录页会回退成账号密码。</NoticeDescription></Notice></div>}
      <div className="console-table-wrap"><table className="console-table login-methods-table"><thead><tr>
        {['方式', '状态', surfaceNames.web, surfaceNames.desktop, '顺序'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{draft.methods.map((m, i) => {
          const name = loginMethodNames[m.id]
          return <tr key={m.id}><td><strong>{name}</strong></td>
            <td><MethodState id={m.id} state={data.methods.find((s) => s.id === m.id)} onNavigateDelivery={onNavigateDelivery} /></td>
            {surfaces.map((s) => <td key={s}><span className="surface-cell">
              <Switch checked={m[s]} disabled={busy} onChange={(on) => toggle(i, s, on)} label={'在' + surfaceNames[s] + '显示' + name} />
              {first[s] === m.id && <Tag tone="info">首选</Tag>}</span></td>)}
            <td><div className="row-actions order-actions">
              <Button size="sm" variant="ghost" aria-label={'上移 ' + name} disabled={busy || i === 0} onClick={() => move(i, -1)} icon={<ArrowUp size={14} />} />
              <Button size="sm" variant="ghost" aria-label={'下移 ' + name} disabled={busy || i === draft.methods.length - 1} onClick={() => move(i, 1)} icon={<ArrowDown size={14} />} />
            </div></td></tr>
        })}</tbody></table></div></section>

    <section className="integration-panel">
      <div className="section-heading">
        <div>
          <h2 className="panel-title-inline"><Mail size={18} aria-hidden="true" />邮箱验证码登录规则</h2>
          <p>控制邮箱验证码登录与注册是否仅限本企业邮箱域名；开启限制后，非白名单后缀将由服务端直接拦截发码与核验。</p>
        </div>
        {onNavigateDelivery && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onNavigateDelivery('email')}>
            配置发件邮箱与模板
          </Button>
        )}
      </div>
      <div className="settings-body">
        <SegmentedTabs
          size="sm"
          label="邮箱后缀范围"
          value={draft.emailEnterpriseOnly ? 'enterprise' : 'all'}
          onChange={(v) => edit('emailEnterpriseOnly', v === 'enterprise')}
          items={[
            { value: 'all', label: '不限制邮箱后缀', id: 'email-mode-all', panelId: 'email-policy-panel' },
            { value: 'enterprise', label: '仅允许本企业邮箱后缀', id: 'email-mode-ent', panelId: 'email-policy-panel' },
          ]}
        />
        <div id="email-policy-panel">
          {draft.emailEnterpriseOnly ? (
            <>
              <SettingField
                label="允许的企业邮箱后缀"
                value={draft.emailAllowedDomains}
                change={(v) => edit('emailAllowedDomains', v)}
                disabled={busy}
                autoComplete="off"
                placeholder="例如：huachen.com, huachen.cn"
                hint="无需填写 @，多个域名用逗号或空格分隔。仅这些域名的企业邮箱可以获取验证码并登录。"
                error={invalid.emailAllowedDomains}
              />
              {parsedEmailDomains.length > 0 && (
                <div className="domain-chip-list" aria-label="已识别的企业邮箱后缀">
                  {parsedEmailDomains.map(d => <Tag key={d} tone={emailDomainValid(d) ? 'info' : 'danger'}>@{d}</Tag>)}
                </div>
              )}
            </>
          ) : (
            <p className="muted-copy">当前允许任意已绑定且已验证的邮箱地址通过 6 位邮件验证码登录（发件连接与模板在「系统设置 → 消息与验证码」配置）。</p>
          )}
        </div>
      </div>
    </section>

    <section className="integration-panel">
      <div className="section-heading">
        <div>
          <h2 className="panel-title-inline"><QrCode size={18} aria-hidden="true" />微信登录设置（小程序扫码与快速登录）</h2>
          <p>配置企业微信小程序扫码凭据，并选择是否允许已绑定员工免重复授权手机号一键快速登录。</p>
        </div>
        {wechatFromDeployment && <Tag tone="info">部署配置已托管凭据</Tag>}
      </div>
      <div className="settings-body">
        {!wechatFromDeployment && (
          <>
            <div className="settings-switch">
              <Switch checked={draft.wechatEnabled} disabled={busy} onChange={(on) => edit('wechatEnabled', on)} label="在后台启用微信小程序扫码登录" />
              <div>
                <strong>在后台启用微信小程序扫码登录</strong>
                <p>开启并填写小程序 AppID 与 AppSecret 后即可生成扫码小程序码，无需修改服务器部署文件。</p>
              </div>
            </div>
            {draft.wechatEnabled && (
              <div className="field-grid">
                <SettingField
                  label="小程序 AppID"
                  value={draft.wechatAppId}
                  change={(v) => edit('wechatAppId', v)}
                  disabled={busy}
                  maxLength={64}
                  autoComplete="off"
                  placeholder="例如：wx0000000000000000"
                  error={invalid.wechatAppId}
                />
                <Field data-invalid={invalid.wechatAppSecret ? true : undefined}>
                  <FieldLabel htmlFor={secretFieldId}>小程序 AppSecret</FieldLabel>
                  <PasswordInput
                    id={secretFieldId}
                    value={draft.wechatAppSecret}
                    disabled={busy}
                    autoComplete="new-password"
                    visible={secretVisible}
                    onVisibleChange={setSecretVisible}
                    showLabel="显示小程序密钥"
                    capsLockLabel="大写锁定已打开"
                    placeholder={wechatHasSecret ? '已加密保存密钥，留空保持不变' : '填写微信小程序 AppSecret'}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => edit('wechatAppSecret', e.target.value)}
                  />
                  <FieldDescription>密钥经服务端加密存储，保存后不会回显明文。</FieldDescription>
                  <FieldError>{invalid.wechatAppSecret}</FieldError>
                </Field>
              </div>
            )}
          </>
        )}
        <div className="settings-switch">
          <Switch
            checked={draft.wechatQuickLoginEnabled}
            disabled={busy}
            onChange={(on) => edit('wechatQuickLoginEnabled', on)}
            label="允许已绑定微信一键快速登录"
          />
          <div>
            <strong>允许已绑定微信一键快速登录</strong>
            <p>
              开启后同时支持两种小程序登录模式：<strong>首次扫码</strong>通过微信小程序手机号验证完成企业账号匹配与单向加密绑定；
              <strong>后续再次扫码</strong>在小程序内无需重复弹窗授权手机号，点一次「一键确认登录」即可直接进入。关闭后每次扫码均需重新授权验证手机号。
            </p>
          </div>
        </div>
      </div>
    </section>

    <section className="integration-panel">
      <div className="section-heading">
        <div>
          <h2 className="panel-title-inline"><KeyRound size={18} aria-hidden="true" />企业 SSO 与邮箱登录区分</h2>
          <p>配置企业单点登录（OIDC 统一身份源）的默认企业标识、搜索开关，以及面向邮箱登录入口的智能分流域名。</p>
        </div>
      </div>
      <div className="settings-body">
        <div className="sso-email-comparison" role="note" aria-label="企业 SSO 与邮箱登录的区别说明">
          <div>
            <strong>邮箱验证码登录（平台发码核验）</strong>
            <p>员工输入邮箱后由本平台通过 SMTP 发送 6 位一次性验证码，适合未搭建独立 IdP 的企业或外部协作者。</p>
          </div>
          <div>
            <strong>企业单点登录 SSO（统一身份源跳转）</strong>
            <p>跳转至企业自有身份源（如统一门户、飞书、钉钉、AD / OIDC）完成认证，本平台不经手密码或邮件验证码。</p>
          </div>
        </div>

        <SettingField
          label="SSO 关联企业邮箱后缀（智能分流引导）"
          value={draft.ssoEmailDomains}
          change={(v) => edit('ssoEmailDomains', v)}
          disabled={busy}
          autoComplete="off"
          placeholder="例如：huachen.com"
          hint="当员工误入「邮箱登录」并输入属于此后缀的工作邮箱时，登录页自动提示并提供一键跳转「企业单点登录（SSO）」按钮，清晰区分两条路径。"
          error={invalid.ssoEmailDomains}
        />
        {parsedSsoDomains.length > 0 && (
          <div className="domain-chip-list" aria-label="SSO 关联邮箱后缀">
            {parsedSsoDomains.map(d => <Tag key={d} tone={emailDomainValid(d) ? 'info' : 'danger'}>@{d} → 企业 SSO</Tag>)}
          </div>
        )}

        <div className="integration-grid">
          <SettingField label="默认企业域名" value={draft.defaultDomain} change={(v) => edit('defaultDomain', v)} disabled={busy} maxLength={64} autoComplete="off"
            placeholder="例如：demo" hint={domainStatus ?? '填企业的租户号，登录页的企业 SSO 会预先填好它。'} error={invalid.defaultDomain} />
          <SettingField label="域名后缀" value={draft.domainSuffix} change={(v) => edit('domainSuffix', v)} disabled={busy} maxLength={253} autoComplete="off"
            placeholder="例如：.example.com" hint="只用于在登录页上显示，不参与登录。" error={invalid.domainSuffix} />
        </div>
        <div className="settings-switch"><Switch checked={draft.searchEnabled} disabled={busy} onChange={(on) => edit('searchEnabled', on)} label="允许按企业名称搜索" />
          <div><strong>允许按企业名称搜索</strong><p>缺省关闭。打开后，任何打开登录页的人都能按名称搜到自己配了企业 SSO 连接器的企业；平台统一配的连接器不算在内。</p></div></div>
      </div>
    </section>

    <section className="integration-panel"><div className="section-heading"><div><h2>协议</h2>
      <p>登录页展示的用户服务协议与隐私政策，已默认提供现有协议地址；可修改为自定义 https:// 链接。</p></div>
      <Button
        size="sm"
        variant="outline"
        disabled={busy || (draft.serviceUrl.trim() === DEFAULT_SERVICE_URL && draft.privacyUrl.trim() === DEFAULT_PRIVACY_URL)}
        onClick={() => {
          setDraft(d => ({ ...d, serviceUrl: DEFAULT_SERVICE_URL, privacyUrl: DEFAULT_PRIVACY_URL }))
          setInvalid(prev => ({ ...prev, serviceUrl: undefined, privacyUrl: undefined }))
        }}
        icon={<RotateCcw size={14} />}
      >
        恢复默认协议地址
      </Button></div>
      <div className="settings-body">
        <div className="legal-field-block">
          <SettingField label="用户服务协议" type="url" value={draft.serviceUrl} change={(v) => edit('serviceUrl', v)} disabled={busy} maxLength={2048}
            placeholder={DEFAULT_SERVICE_URL} error={invalid.serviceUrl} />
          {draft.serviceUrl.trim() && httpsLink(draft.serviceUrl) && (
            <a className="legal-preview-link" href={draft.serviceUrl.trim()} target="_blank" rel="noopener noreferrer">
              打开用户服务协议预览 <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
        </div>
        <div className="legal-field-block">
          <SettingField label="隐私政策" type="url" value={draft.privacyUrl} change={(v) => edit('privacyUrl', v)} disabled={busy} maxLength={2048}
            placeholder={DEFAULT_PRIVACY_URL} error={invalid.privacyUrl} />
          {draft.privacyUrl.trim() && httpsLink(draft.privacyUrl) && (
            <a className="legal-preview-link" href={draft.privacyUrl.trim()} target="_blank" rel="noopener noreferrer">
              打开隐私政策预览 <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
        </div>
      </div></section>
      </div>

      <aside className="login-builder-right" aria-label="登录界面实时预览">
        <section className="integration-panel portal-stage-panel">
          <div className="portal-stage-header">
            <div>
              <h2>页面真实效果图预览</h2>
              <p>切换查看客户端紧凑卡片、管理端双栏分屏与多组织身份选择界面的实时排版效果。</p>
            </div>
            <SegmentedTabs
              size="sm"
              label="预览视角切换"
              value={previewTab}
              onChange={setPreviewTab}
              items={[
                { value: 'desktop', label: '客户端登录', id: 'lm-prev-desktop', panelId: 'lm-prev-stage' },
                { value: 'web', label: '管理端登录', id: 'lm-prev-web', panelId: 'lm-prev-stage' },
                { value: 'org', label: '多组织空间', id: 'lm-prev-org', panelId: 'lm-prev-stage' },
              ]}
            />
          </div>
          <div id="lm-prev-stage" className="portal-stage-canvas">
            {previewTab !== 'org' && (previewPendingMethods.length > 0 || previewFallbackToPassword) && (
              <div className="preview-availability-banner" role="status" data-testid="preview-availability-banner">
                <div className="preview-availability-text">
                  <TriangleAlert size={15} aria-hidden="true" />
                  <div>
                    {previewPendingMethods.length > 0 ? (
                      <>
                        <strong>
                          已开启但尚未配置：{previewPendingMethods.map(id => loginMethodNames[id]).join('、')}
                        </strong>
                        <p>
                          未配置凭据或消息模板的渠道不会在真实登录页显示（避免员工点击报错）；
                          {previewFallbackToPassword
                            ? '当前无就绪渠道，真实登录页将自动回退显示「账号密码」。'
                            : `当前真实登录页实际生效：${previewEffectiveMethods.map(id => loginMethodNames[id]).join('、')}。`}
                        </p>
                      </>
                    ) : (
                      <>
                        <strong>当前未开启任何可用登录方式</strong>
                        <p>真实登录页将自动回退显示「账号密码」，以保证仍可正常登录。</p>
                      </>
                    )}
                  </div>
                </div>
                {previewPendingMethods.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPreviewShowPending(v => !v)}
                  >
                    {previewShowPending ? '查看实际生效界面' : '预览全部已勾选布局'}
                  </Button>
                )}
              </div>
            )}
            <AuthCardPreviewCanvas
              mode={previewTab === 'org' ? 'organization' : 'signin'}
              surface={previewSurface}
              appName={previewAppName}
              brandName={previewBrandName}
              logoDataUrl={enterprise?.configured ? enterprise.logoDataUrl : null}
              welcomeMessage={enterprise?.configured ? enterprise.welcomeMessage : null}
              enabledMethods={previewDisplayedMethods}
              registrationEnabled={draft.registrationEnabled}
              audienceMode="b2b"
              enterpriseOnlyEmail={draft.emailEnterpriseOnly}
              allowedEmailDomains={parsedEmailDomains}
              hasServiceTerms={Boolean(draft.serviceUrl.trim())}
              hasPrivacyTerms={Boolean(draft.privacyUrl.trim())}
              caption={
                previewTab === 'org'
                  ? '多组织登录身份选择界面实时预览'
                  : previewShowPending && previewPendingMethods.length > 0
                    ? `${previewTab === 'web' ? '管理端' : '客户端'}全部已勾选渠道预期布局（含待配置项）`
                    : `${previewTab === 'web' ? '管理端双栏分屏' : '客户端紧凑卡片'}真实生效界面预览`
              }
            />
          </div>
        </section>
      </aside>
    </div>

    <footer className="settings-footer" aria-label="页面保存操作栏">
      <span className="settings-footer-status" data-dirty={dirty || undefined}>
        {dirty ? '有未保存的修改' : '修改上方任意配置项后可直接在此保存'}
      </span>
      <Button variant="outline" disabled={busy || !dirty} onClick={discard}>放弃修改</Button>
      <Button variant="primary" disabled={busy || !dirty} onClick={requestSave}>{busy ? '正在保存…' : '保存'}</Button>
    </footer>

    <Modal open={confirm !== null} onClose={() => setConfirm(null)} title="保存后会回退成账号密码" closeLabel="关闭" className="provider-dialog"
      description={confirm ? fallback(confirm) + '上没有可用且打开的登录方式，保存后登录页只显示账号密码。' : ''}
      footer={<div className="editor-footer"><Button variant="outline" onClick={() => setConfirm(null)}>返回修改</Button>
        <Button variant="primary" onClick={() => void save()}>仍然保存</Button></div>} />
  </>

  return embedded ? content : <section className="model-page integration-page login-methods-page">{content}</section>
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; data: LoginMethodSettings; enterprise: EnterpriseProfile | null }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createLoginMethodsRoute(api: IntegrationsApi) {
  return function LoginMethodsRoute({ navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void Promise.all([
        api.loginMethods(abort.signal),
        api.enterprise ? api.enterprise(abort.signal).catch(() => null) : Promise.resolve(null),
      ]).then(
        ([data, enterprise]) => { if (!abort.signal.aborted) setState({ mode: 'ready', data, enterprise }) },
        (error) => {
          if (isRequestAborted(error, abort.signal)) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: loginMethodsError(error) })
        },
      )
      return () => { abort.abort() }
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return <LoginMethodsSettings api={api} data={state.data} enterprise={state.enterprise}
        onChange={(data) => setState(prev => ({ mode: 'ready', data, enterprise: prev.mode === 'ready' ? prev.enterprise : null }))}
        onNavigateDelivery={(tab) => navigate(tab)}
        onNavigateApps={() => navigate('auth-apps')}
        onAccessError={(error) => {
          onAccessError(error)
          if (error instanceof RequestError && error.status === 403) setState({ mode: 'forbidden', error: loginMethodsError(error) })
        }} />
    }
    return (
      <section className="console-status" aria-busy={state.mode === 'loading'}>
        {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
        <h1>{state.mode === 'loading' ? '正在加载' : state.mode === 'forbidden' ? '需要平台管理权限' : '暂时无法加载'}</h1>
        {state.mode !== 'loading' && <p role="alert">{state.error}</p>}
        {state.mode === 'failed' && <Button variant="outline" onClick={() => retry((n) => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>}
      </section>
    )
  }
}
