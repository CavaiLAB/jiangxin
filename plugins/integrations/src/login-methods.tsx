import { useEffect, useId, useState, type ChangeEvent } from 'react'
import { ArrowDown, ArrowUp, Boxes, CheckCircle2, CircleAlert, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button, Input, Modal, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { defaultWebLoginMethod, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import {
  loginMethodNames, sceneNames, surfaceNames,
  type DefaultDomainStatus, type IntegrationsApi, type LoginMethodId, type LoginMethodReason, type LoginMethodSettings,
  type LoginMethodSettingsInput, type LoginMethodState, type LoginSurface,
} from './integration-types.ts'

/** 页面上正在改的那一份设置：输入框里的字照原样留着，保存时才规整。 */
interface Draft {
  methods: { id: LoginMethodId; web: boolean; desktop: boolean }[]
  defaultDomain: string; domainSuffix: string; searchEnabled: boolean
  serviceUrl: string; privacyUrl: string
}
type TextKey = 'defaultDomain' | 'domainSuffix' | 'serviceUrl' | 'privacyUrl'

const surfaces: readonly LoginSurface[] = ['web', 'desktop']
const tenantCode = /^[a-z0-9]{1,64}$/
const domainLabel = /^[a-z0-9-]{1,63}$/

export const toDraft = (data: LoginMethodSettings): Draft => ({
  methods: data.methods.map(({ id, web, desktop }) => ({ id, web, desktop })),
  defaultDomain: data.sso.defaultDomain ?? '', domainSuffix: data.sso.domainSuffix ?? '', searchEnabled: data.sso.searchEnabled,
  serviceUrl: data.terms.serviceUrl ?? '', privacyUrl: data.terms.privacyUrl ?? '',
})

const blank = (value: string) => value.trim() || null

/** 整份写回去的请求体：去掉首尾空白，空的写成 null，企业域名与后缀转成小写（服务端也这样规整）。 */
export function toInput(draft: Draft, revision: number): LoginMethodSettingsInput {
  return {
    revision,
    methods: draft.methods.map(({ id, web, desktop }) => ({ id, web, desktop })),
    sso: { defaultDomain: blank(draft.defaultDomain.toLowerCase()), domainSuffix: blank(draft.domainSuffix.toLowerCase()), searchEnabled: draft.searchEnabled },
    terms: { serviceUrl: blank(draft.serviceUrl), privacyUrl: blank(draft.privacyUrl) },
  }
}

const hasControl = (text: string) => [...text].some((ch) => { const code = ch.codePointAt(0) ?? 0; return code < 0x20 || code === 0x7f })

/**
 * 协议链接：要以 https:// 开头（与 Kun 和登录页同一口径，URL 也能解析的 https:example.com 这类写法不收），再用 URL 解析看协议与主机；
 * 不许带账号口令、空白和控制字符。空的算合规（表示不填）。Kun 存规范化后的写法，保存以后页面上显示的就是它。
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
    case 'wechat_not_configured': return '部署配置里还没有配微信小程序的参数，要在部署时配。'
    case 'delivery_not_bound': return '集成中心里还没给「' + sceneNames[id === 'sms' ? 'sms-login' : 'email-login'] + '」绑模板。'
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
  const enabled = draft.methods.filter(m => m[surface] && data.methods.some(s => s.id === m.id && s.available)).map(m => m.id)
  return surface === 'web' ? defaultWebLoginMethod(enabled) : enabled[0]
}

function MethodState({ state, id }: { state: LoginMethodState | undefined; id: LoginMethodId }) {
  if (state?.available) return <div className="login-method-state"><Tag tone="success">可用</Tag></div>
  const reason = state?.reason ?? null
  return <div className="login-method-state"><Tag tone="warning">{reason === 'cache_unavailable' ? '暂不可用' : '未配置'}</Tag>
    <small>{reasonText(id, reason)}</small></div>
}

function SettingField({ label, hint, error, value, change, ...props }: {
  label: string; hint?: string; error?: string; value: string; change(value: string): void
  placeholder?: string; type?: string; maxLength?: number; disabled?: boolean; autoComplete?: string
}) {
  const id = useId()
  return <Field data-invalid={error ? true : undefined}><FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Input id={id} value={value} aria-invalid={error ? true : undefined} onChange={(e: ChangeEvent<HTMLInputElement>) => change(e.target.value)} {...props} />
    {hint && <FieldDescription>{hint}</FieldDescription>}<FieldError>{error}</FieldError></Field>
}

export function LoginMethodsSettings({ api, data, onChange, onAccessError }: {
  api: IntegrationsApi; data: LoginMethodSettings; onChange(v: LoginMethodSettings): void; onAccessError(e: unknown): void
}) {
  const [draft, setDraft] = useState(() => toDraft(data))
  const [revision, setRevision] = useState(data.revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState<Partial<Record<TextKey, string>>>({})
  const [confirm, setConfirm] = useState<LoginSurface[] | null>(null)
  // 读到新的修订（保存成功、刷新时别人改过）就换成服务端的那一份；同一修订再读一遍只更新状态，不丢正在改的。
  if (revision !== data.revision) { setRevision(data.revision); setDraft(toDraft(data)); setInvalid({}) }

  const saved = JSON.stringify(toInput(toDraft(data), 0))
  const dirty = JSON.stringify(toInput(draft, 0)) !== saved
  const first: Record<LoginSurface, LoginMethodId | undefined> = { web: preferred(draft, data, 'web'), desktop: preferred(draft, data, 'desktop') }
  const empty = surfaces.filter((s) => !first[s])
  const domainStatus = data.sso.defaultDomainStatus !== 'none' && draft.defaultDomain.trim().toLowerCase() === (data.sso.defaultDomain ?? '')
    ? domainStatusText[data.sso.defaultDomainStatus] : undefined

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
  return <section className="model-page integration-page login-methods-page"><header className="model-heading"><div>
    <h1>登录方式</h1><p>设置网页登录页和客户端上显示哪些登录方式、排什么顺序，以及企业 SSO 与协议链接。</p></div>
    <Button variant="outline" disabled={busy} onClick={() => void reload()} icon={<RefreshCw size={14} />}>刷新</Button></header>
    {error && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{error}{conflict && <> <Button size="sm" variant="outline" disabled={busy} onClick={() => void reload()}>刷新设置</Button></>}</NoticeDescription></Notice>}
    {notice && <Notice tone="neutral" role="status"><CheckCircle2 aria-hidden="true" /><NoticeDescription>{notice}</NoticeDescription></Notice>}

    <section className="integration-panel"><div className="section-heading"><div><h2>方式与顺序</h2>
      <p>网页优先显示已开放的微信扫码，其他方式按此顺序排列。客户端首次使用排在最前的可用方式，以后优先使用上次登录方式。</p></div></div>
      {empty.length > 0 && <div className="panel-notice"><Notice tone="warning" role="status"><TriangleAlert aria-hidden="true" />
        <NoticeDescription>{fallback(empty)}现在没有可用且打开的方式，登录页会回退成账号密码。</NoticeDescription></Notice></div>}
      <div className="console-table-wrap"><table className="console-table login-methods-table"><thead><tr>
        {['方式', '状态', surfaceNames.web, surfaceNames.desktop, '顺序'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{draft.methods.map((m, i) => {
          const name = loginMethodNames[m.id]
          return <tr key={m.id}><td><strong>{name}</strong></td>
            <td><MethodState id={m.id} state={data.methods.find((s) => s.id === m.id)} /></td>
            {surfaces.map((s) => <td key={s}><span className="surface-cell">
              <Switch checked={m[s]} disabled={busy} onChange={(on) => toggle(i, s, on)} label={'在' + surfaceNames[s] + '显示' + name} />
              {first[s] === m.id && <Tag tone="info">首选</Tag>}</span></td>)}
            <td><div className="row-actions order-actions">
              <Button size="sm" variant="ghost" aria-label={'上移 ' + name} disabled={busy || i === 0} onClick={() => move(i, -1)} icon={<ArrowUp size={14} />} />
              <Button size="sm" variant="ghost" aria-label={'下移 ' + name} disabled={busy || i === draft.methods.length - 1} onClick={() => move(i, 1)} icon={<ArrowDown size={14} />} />
            </div></td></tr>
        })}</tbody></table></div></section>

    <section className="integration-panel"><div className="section-heading"><div><h2>企业 SSO</h2>
      <p>登录页上企业 SSO 的默认企业域名，以及能不能按企业名称搜索。</p></div></div>
      <div className="settings-body">
        <div className="integration-grid">
          <SettingField label="默认企业域名" value={draft.defaultDomain} change={(v) => edit('defaultDomain', v)} disabled={busy} maxLength={64} autoComplete="off"
            placeholder="例如：demo" hint={domainStatus ?? '填企业的租户号，登录页的企业 SSO 会预先填好它。'} error={invalid.defaultDomain} />
          <SettingField label="域名后缀" value={draft.domainSuffix} change={(v) => edit('domainSuffix', v)} disabled={busy} maxLength={253} autoComplete="off"
            placeholder="例如：.example.com" hint="只用于在登录页上显示，不参与登录。" error={invalid.domainSuffix} />
        </div>
        <div className="settings-switch"><Switch checked={draft.searchEnabled} disabled={busy} onChange={(on) => edit('searchEnabled', on)} label="允许按企业名称搜索" />
          <div><strong>允许按企业名称搜索</strong><p>缺省关闭。打开后，任何打开登录页的人都能按名称搜到自己配了企业 SSO 连接器的企业；平台统一配的连接器不算在内。</p></div></div>
      </div></section>

    <section className="integration-panel"><div className="section-heading"><div><h2>协议</h2>
      <p>登录页上的用户服务协议与隐私政策。只收以 https:// 开头的链接；两个都不填时，登录页不显示协议。</p></div></div>
      <div className="settings-body">
        <SettingField label="用户服务协议" type="url" value={draft.serviceUrl} change={(v) => edit('serviceUrl', v)} disabled={busy} maxLength={2048}
          placeholder="https://" error={invalid.serviceUrl} />
        <SettingField label="隐私政策" type="url" value={draft.privacyUrl} change={(v) => edit('privacyUrl', v)} disabled={busy} maxLength={2048}
          placeholder="https://" error={invalid.privacyUrl} />
      </div></section>

    <footer className="settings-footer">{dirty && <span className="muted-copy">有未保存的修改</span>}
      <Button variant="outline" disabled={busy || !dirty} onClick={discard}>放弃修改</Button>
      <Button variant="primary" disabled={busy || !dirty} onClick={requestSave}>{busy ? '正在保存…' : '保存'}</Button></footer>

    <Modal open={confirm !== null} onClose={() => setConfirm(null)} title="保存后会回退成账号密码" closeLabel="关闭" className="provider-dialog"
      description={confirm ? fallback(confirm) + '上没有可用且打开的登录方式，保存后登录页只显示账号密码。' : ''}
      footer={<div className="editor-footer"><Button variant="outline" onClick={() => setConfirm(null)}>返回修改</Button>
        <Button variant="primary" onClick={() => void save()}>仍然保存</Button></div>} />
  </section>
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; data: LoginMethodSettings }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createLoginMethodsRoute(api: IntegrationsApi) {
  return function LoginMethodsRoute({ onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void api.loginMethods(abort.signal).then(
        (data) => { if (!abort.signal.aborted) setState({ mode: 'ready', data }) },
        (error) => {
          if (abort.signal.aborted) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: loginMethodsError(error) })
        },
      )
      return () => { abort.abort() }
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return <LoginMethodsSettings api={api} data={state.data} onChange={(data) => setState({ mode: 'ready', data })}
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
