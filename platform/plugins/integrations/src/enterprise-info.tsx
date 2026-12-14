import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { ArrowRight, Boxes, Check, CheckCircle2, ChevronDown, CircleAlert, ImagePlus, Palette, RefreshCw, Trash2 } from 'lucide-react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRequestAborted, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import type { EnterpriseProfile, EnterpriseProfileInput, IntegrationsApi } from './integration-types.ts'

export const ENTERPRISE_UPDATED_EVENT = 'jx:enterprise-updated'
export const MAX_LOGO_BYTES = 256 * 1024
const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/

function isValidEmail(value: string): boolean {
  if (value.length > 254 || /\s/.test(value)) return false
  const at = value.indexOf('@')
  if (at <= 0 || at !== value.lastIndexOf('@')) return false
  const labels = value.slice(at + 1).split('.')
  return labels.length >= 2 && labels.every(label => label.length > 0)
}

export const PRESET_INDUSTRIES = [
  '高端装备制造',
  '汽车与零部件',
  '电子与半导体',
  '机械与机器人自动化',
  '能源与电力装备',
  '石油化工与新材料',
  '航空航天与轨道交通',
  '生物医药与医疗器械',
  '冶金与矿山机械',
  '消费品与轻工制造',
  '建筑工程与建材',
  '软件与信息技术服务',
  '科研院所与高等院校',
  '综合集团与其他',
] as const

function decodeBitmapDataUrl(value: string | null | undefined): Blob | null {
  if (!value || value.length > 400_000) return null
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) return null
  try {
    const bytes = Uint8Array.from(atob(match[2]!), c => c.charCodeAt(0))
    return bytes.length > 0 && bytes.length <= MAX_LOGO_BYTES ? new Blob([bytes], { type: match[1] }) : null
  } catch {
    return null
  }
}

/**
 * 在严格 img-src 'self' 的 CSP 下通过内存位图解码绘制企业标志到 Canvas，不触犯 data: 图片拦截。
 */
export function EnterpriseLogoCanvas({
  dataUrl,
  fallbackSrc,
  fallbackText,
  className,
}: {
  dataUrl: string | null | undefined
  fallbackSrc?: string
  fallbackText?: string
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)

  useEffect(() => {
    const blob = decodeBitmapDataUrl(dataUrl)
    if (!blob || typeof createImageBitmap !== 'function') {
      setBitmap(null)
      return
    }
    let cancelled = false
    let active: ImageBitmap | null = null
    void createImageBitmap(blob).then(
      decoded => {
        if (cancelled) {
          decoded.close()
          return
        }
        active = decoded
        setBitmap(decoded)
      },
      () => {
        if (!cancelled) setBitmap(null)
      },
    )
    return () => {
      cancelled = true
      active?.close()
    }
  }, [dataUrl])

  useEffect(() => {
    if (!bitmap || !canvasRef.current) return
    const node = canvasRef.current
    node.width = bitmap.width
    node.height = bitmap.height
    const ctx = node.getContext('2d')
    ctx?.clearRect(0, 0, node.width, node.height)
    ctx?.drawImage(bitmap, 0, 0)
  }, [bitmap])

  if (bitmap) {
    return <canvas ref={canvasRef} className={className} aria-hidden="true" />
  }
  if (fallbackSrc) {
    return <img src={fallbackSrc} alt="" className={className} />
  }
  return <span className={className}>{fallbackText ?? ''}</span>
}

export interface EnterpriseDraft {
  name: string
  shortName: string
  code: string
  industry: string
  logoDataUrl: string | null
  contactName: string
  contactPhone: string
  contactEmail: string
  portalTitle: string
  welcomeMessage: string
}

type FieldKey = keyof Omit<EnterpriseDraft, 'logoDataUrl'> | 'logoDataUrl'

export const emptyEnterpriseProfile: EnterpriseProfile = {
  revision: 0,
  configured: false,
  name: '',
  shortName: '',
  code: null,
  industry: null,
  logoDataUrl: null,
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  portalTitle: '',
  welcomeMessage: null,
  updatedAt: null,
}

export function toEnterpriseDraft(data: EnterpriseProfile): EnterpriseDraft {
  return {
    name: data.name ?? '',
    shortName: data.shortName ?? '',
    code: data.code ?? '',
    industry: data.industry ?? '',
    logoDataUrl: data.logoDataUrl ?? null,
    contactName: data.contactName ?? '',
    contactPhone: data.contactPhone ?? '',
    contactEmail: data.contactEmail ?? '',
    portalTitle: data.portalTitle ?? '',
    welcomeMessage: data.welcomeMessage ?? '',
  }
}

export function toEnterpriseInput(draft: EnterpriseDraft, revision: number): EnterpriseProfileInput {
  const clean = (v: string) => v.trim() || null
  const shortTrimmed = draft.shortName.trim()
  const portalTrimmed = draft.portalTitle.trim() || (shortTrimmed ? `${shortTrimmed} · 匠心工作区` : '')
  return {
    revision,
    name: draft.name.trim(),
    shortName: shortTrimmed,
    code: clean(draft.code.toLowerCase()),
    industry: clean(draft.industry),
    logoDataUrl: draft.logoDataUrl,
    contactName: draft.contactName.trim(),
    contactPhone: draft.contactPhone.trim(),
    contactEmail: draft.contactEmail.trim().toLowerCase(),
    portalTitle: portalTrimmed,
    welcomeMessage: clean(draft.welcomeMessage),
  }
}

export function enterpriseError(e: unknown): string {
  if (!(e instanceof RequestError)) return '连接失败，请检查网络后重试。'
  const fields: Record<string, string> = {
    revision: '企业信息已被其他管理员修改，请刷新后再保存。',
    name: '企业全称需为 2–120 个字符。',
    shortName: '企业简称需为 1–40 个字符。',
    code: '企业标识需为 2–64 个小写字母、数字或短横线，且首尾不能为短横线。',
    industry: '所属行业最多 64 个字符。',
    logoDataUrl: '企业标志仅支持 256 KB 以内的 PNG、JPEG 或 WEBP 位图。',
    contactName: '请填写企业管理员联系人。',
    contactPhone: '请填写有效的联系电话（4–20 位数字，可含 +、空格或短横线）。',
    contactEmail: '请填写有效的企业通知邮箱。',
    portalTitle: '请填写客户端与门户展示名称（1–80 个字符）。',
    welcomeMessage: '欢迎语最多 200 个字符。',
  }
  const hint = fields[e.pointer.slice(2)]
  if (hint) return hint
  if (e.status === 401) return '会话已过期，请重新登录。'
  if (e.status === 403) return '此账号没有平台管理权限。'
  if (e.status === 404) return '当前平台尚未启用企业信息设置。'
  return e.status === 400 ? '请核对填写的企业信息。' : '企业信息服务暂时不可用，请稍后重试。'
}

function TextInputField({
  label, hint, error, value, onChange, required, ...props
}: {
  label: string; hint?: string; error?: string; value: string; onChange(v: string): void; required?: boolean
  placeholder?: string; maxLength?: number; disabled?: boolean; type?: string; autoComplete?: string
}) {
  const id = useId()
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        {label}
        {required ? <span className="jx-req-star"> *</span> : null}
      </FieldLabel>
      <FormInput
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        {...props}
      />
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

export function IndustryComboboxField({
  value,
  onChange,
  disabled,
  error,
}: {
  value: string
  onChange(v: string): void
  disabled?: boolean
  error?: string
}) {
  const id = useId()
  const listboxId = `${id}-listbox`
  const wrapRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [filterMode, setFilterMode] = useState(false)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
        setFilterMode(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const trimmed = value.trim()
  const options = useMemo(() => {
    if (!filterMode || !trimmed) return [...PRESET_INDUSTRIES]
    const matched = PRESET_INDUSTRIES.filter(item => item.toLowerCase().includes(trimmed.toLowerCase()))
    return matched.length > 0 ? matched : [...PRESET_INDUSTRIES]
  }, [filterMode, trimmed])

  const isCustom = Boolean(trimmed) && !PRESET_INDUSTRIES.some(item => item === trimmed)

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      setFilterMode(false)
    } else if (event.key === 'ArrowDown' && !open) {
      setOpen(true)
      setFilterMode(false)
    }
  }

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>所属行业</FieldLabel>
      <div ref={wrapRef} className="industry-combobox">
        <FormInput
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          maxLength={64}
          disabled={disabled}
          value={value}
          placeholder="选择预设行业或直接手动输入"
          onFocus={() => {
            setOpen(true)
            setFilterMode(false)
          }}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            onChange(e.target.value)
            setOpen(true)
            setFilterMode(true)
          }}
          onKeyDown={handleKeyDown}
          trailingAction={
            <button
              type="button"
              className="industry-combobox-toggle"
              aria-label="展开预设行业列表"
              aria-expanded={open}
              disabled={disabled}
              onClick={() => {
                setOpen(prev => !prev)
                setFilterMode(false)
              }}
            >
              <ChevronDown size={15} aria-hidden="true" />
            </button>
          }
        />
        {open && !disabled && (
          <ul id={listboxId} role="listbox" aria-label="预设行业列表" className="industry-combobox-menu">
            {isCustom && (
              <li
                role="option"
                aria-selected={true}
                className="industry-combobox-option is-custom"
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  onChange(trimmed)
                  setOpen(false)
                  setFilterMode(false)
                }}
              >
                <span>使用自定义行业：「{trimmed}」</span>
                <Check size={14} aria-hidden="true" />
              </li>
            )}
            {options.map(item => {
              const selected = trimmed === item
              return (
                <li
                  key={item}
                  role="option"
                  aria-selected={selected}
                  className="industry-combobox-option"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => {
                    onChange(item)
                    setOpen(false)
                    setFilterMode(false)
                  }}
                >
                  <span>{item}</span>
                  {selected && <Check size={14} aria-hidden="true" />}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <FieldDescription>可从下拉列表选择常见行业，也可直接在输入框手动输入自定义行业。</FieldDescription>
      <FieldError>{error}</FieldError>
    </Field>
  )
}

export function EnterpriseInfoSettings({
  api, data, onChange, onAccessError, onNavigatePortalBranding, onNavigateLoginMethods,
}: {
  api: IntegrationsApi
  data: EnterpriseProfile
  onChange(next: EnterpriseProfile): void
  onAccessError(e: unknown): void
  onNavigatePortalBranding?(): void
  onNavigateLoginMethods?(): void
}) {
  const [draft, setDraft] = useState(() => toEnterpriseDraft(data))
  const [portalTitleEdited] = useState(() => Boolean(data.portalTitle?.trim()))
  const [revision, setRevision] = useState(data.revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState<Partial<Record<FieldKey, string>>>({})
  const fileRef = useRef<HTMLInputElement>(null)

  if (revision !== data.revision) {
    setRevision(data.revision)
    setDraft(toEnterpriseDraft(data))
    setInvalid({})
  }

  const saved = JSON.stringify(toEnterpriseInput(toEnterpriseDraft(data), 0))
  const dirty = JSON.stringify(toEnterpriseInput(draft, 0)) !== saved

  function updateField<K extends keyof EnterpriseDraft>(key: K, value: EnterpriseDraft[K]) {
    setDraft(prev => {
      const next = { ...prev, [key]: value }
      if (key === 'shortName' && typeof value === 'string' && !portalTitleEdited && !data.portalTitle?.trim()) {
        next.portalTitle = value.trim() ? `${value.trim()} · 匠心工作区` : ''
      }
      return next
    })
    if (key in invalid) setInvalid(prev => ({ ...prev, [key]: undefined }))
  }

  function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setInvalid(prev => ({ ...prev, logoDataUrl: '仅支持 PNG、JPEG 或 WEBP 格式图片。' }))
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setInvalid(prev => ({ ...prev, logoDataUrl: '图片大小不能超过 256 KB。' }))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateField('logoDataUrl', reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  function validate(): boolean {
    const next: Partial<Record<FieldKey, string>> = {}
    const name = draft.name.trim()
    if (name.length < 2 || name.length > 120) next.name = '请填写 2–120 个字符的企业全称。'
    const shortName = draft.shortName.trim()
    if (!shortName || shortName.length > 40) next.shortName = '请填写 1–40 个字符的企业简称。'
    const code = draft.code.trim().toLowerCase()
    if (code && !CODE_PATTERN.test(code)) next.code = '请使用 2–64 个小写字母、数字或短横线，首尾不能为短横线。'
    if (draft.industry.trim().length > 64) next.industry = '所属行业最多 64 个字符。'
    if (!draft.contactName.trim() || draft.contactName.trim().length > 80) next.contactName = '请填写企业管理员联系人。'
    const phone = draft.contactPhone.trim()
    const digitCount = phone.replace(/\D/g, '').length
    if (!phone || !/^[0-9+\- ()]{4,32}$/.test(phone) || digitCount < 4 || digitCount > 20) {
      next.contactPhone = '请填写有效的联系电话（4–20 位数字）。'
    }
    const email = draft.contactEmail.trim()
    if (!email || !isValidEmail(email)) next.contactEmail = '请填写有效的企业通知邮箱。'
    setInvalid(next)
    return Object.keys(next).length === 0
  }

  async function reload() {
    if (busy || !api.enterprise) return
    setBusy(true); setError(''); setNotice('')
    try {
      const fresh = await api.enterprise()
      onChange(fresh)
      window.dispatchEvent(new CustomEvent(ENTERPRISE_UPDATED_EVENT, { detail: fresh }))
    } catch (e) {
      onAccessError(e)
      setError(enterpriseError(e))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (busy || !api.saveEnterprise || !api.enterprise) return
    setError(''); setNotice('')
    if (!validate()) return
    setBusy(true)
    try {
      await api.saveEnterprise(toEnterpriseInput(draft, data.revision))
      const fresh = await api.enterprise()
      setNotice('企业信息已保存。')
      onChange(fresh)
      window.dispatchEvent(new CustomEvent(ENTERPRISE_UPDATED_EVENT, { detail: fresh }))
    } catch (e) {
      onAccessError(e)
      setError(enterpriseError(e))
    } finally {
      setBusy(false)
    }
  }

  function discard() {
    setDraft(toEnterpriseDraft(data))
    setInvalid({})
    setError('')
    setNotice('')
  }

  const conflict = error === enterpriseError(new RequestError(409, '#/revision'))
  const previewShort = draft.shortName.trim() || '本企业'
  const previewInitial = Array.from(previewShort)[0]?.toUpperCase() ?? '企'

  return (
    <section className="model-page integration-page enterprise-page">
      <header className="model-heading">
        <div>
          <div className="heading-with-tag">
            <h1>企业信息</h1>
            <Tag tone={data.configured ? 'success' : 'warning'}>{data.configured ? '已配置' : '待完善'}</Tag>
          </div>
          <p>设置当前公司的组织基础资料与内部运维联系人。客户端与登录页品牌文案、展示效果图请在独立「门户与品牌」功能中配置。</p>
        </div>
        <div className="row-actions">
          {onNavigatePortalBranding && (
            <Button variant="outline" disabled={busy} onClick={onNavigatePortalBranding} icon={<Palette size={14} />}>
              门户与品牌展示
            </Button>
          )}
          {onNavigateLoginMethods && (
            <Button variant="outline" disabled={busy} onClick={onNavigateLoginMethods} icon={<ArrowRight size={14} />}>
              配置登录方式
            </Button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => void reload()} icon={<RefreshCw size={14} />}>刷新</Button>
        </div>
      </header>

      {error && (
        <Notice tone="danger" role="alert">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>
            {error}
            {conflict && <> <Button size="sm" variant="outline" disabled={busy} onClick={() => void reload()}>刷新最新信息</Button></>}
          </NoticeDescription>
        </Notice>
      )}
      {notice && (
        <Notice tone="neutral" role="status">
          <CheckCircle2 aria-hidden="true" />
          <NoticeDescription>{notice}</NoticeDescription>
        </Notice>
      )}

      <div className="enterprise-forms">
        <section className="integration-panel">
          <div className="section-heading">
            <div>
              <h2>企业基础资料</h2>
              <p>用于管理端侧栏、工作空间识别与企业单点登录默认标识。</p>
            </div>
          </div>
          <div className="settings-body">
            <div className="enterprise-logo-row">
              <div className="enterprise-logo-box" aria-hidden="true">
                <EnterpriseLogoCanvas dataUrl={draft.logoDataUrl} fallbackText={previewInitial} />
              </div>
              <div className="enterprise-logo-meta">
                <strong>企业标志（Logo）</strong>
                <p>推荐正方形透明底 PNG、JPEG 或 WEBP 位图，不超过 256 KB；未上传时自动使用企业简称首字徽标。</p>
                <div className="row-actions enterprise-logo-actions">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="jx-sr-only"
                    aria-label="上传企业标志图片"
                    onChange={handleLogoChange}
                    disabled={busy}
                  />
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()} icon={<ImagePlus size={14} />}>
                    上传标志
                  </Button>
                  {draft.logoDataUrl && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => updateField('logoDataUrl', null)} icon={<Trash2 size={14} />}>
                      移除标志
                    </Button>
                  )}
                </div>
                {invalid.logoDataUrl && <p className="enterprise-inline-error" role="alert">{invalid.logoDataUrl}</p>}
              </div>
            </div>

            <div className="field-grid">
              <TextInputField
                label="企业全称"
                required
                value={draft.name}
                onChange={v => updateField('name', v)}
                disabled={busy}
                maxLength={120}
                placeholder="例如：华辰精密制造股份有限公司"
                error={invalid.name}
              />
              <TextInputField
                label="企业简称"
                required
                value={draft.shortName}
                onChange={v => updateField('shortName', v)}
                disabled={busy}
                maxLength={40}
                placeholder="例如：华辰智造"
                hint="显示在控制台左上角与账号卡片中。"
                error={invalid.shortName}
              />
            </div>

            <div className="field-grid">
              <TextInputField
                label="组织代码 / 企业标识"
                value={draft.code}
                onChange={v => updateField('code', v)}
                disabled={busy}
                maxLength={64}
                autoComplete="off"
                placeholder="例如：huachen"
                hint="小写字母、数字或短横线，可与企业 SSO 默认企业标识保持一致。"
                error={invalid.code}
              />
              <IndustryComboboxField
                value={draft.industry}
                onChange={v => updateField('industry', v)}
                disabled={busy}
                error={invalid.industry}
              />
            </div>
          </div>
        </section>

        <section className="integration-panel">
          <div className="section-heading">
            <div>
              <h2>管理员联系人与通知信息</h2>
              <p>仅对平台超级管理员可见，用于系统告警通知与企业内部运维联络，不会在匿名登录页公开。</p>
            </div>
          </div>
          <div className="settings-body">
            <div className="field-grid">
              <TextInputField
                label="企业管理员联系人"
                required
                value={draft.contactName}
                onChange={v => updateField('contactName', v)}
                disabled={busy}
                maxLength={80}
                placeholder="例如：李工 / 信息技术部"
                error={invalid.contactName}
              />
              <TextInputField
                label="联系电话"
                required
                type="tel"
                value={draft.contactPhone}
                onChange={v => updateField('contactPhone', v)}
                disabled={busy}
                maxLength={32}
                placeholder="例如：+86 13800138000"
                error={invalid.contactPhone}
              />
            </div>
            <TextInputField
              label="企业通知邮箱"
              required
              type="email"
              value={draft.contactEmail}
              onChange={v => updateField('contactEmail', v)}
              disabled={busy}
              maxLength={320}
              placeholder="例如：it-admin@company.com"
              hint="用于接收安全审计、证书及系统服务状态通知。"
              error={invalid.contactEmail}
            />
          </div>
        </section>
      </div>

      <footer className="settings-footer" aria-label="页面保存操作栏">
        <span className="settings-footer-status" data-dirty={dirty || undefined}>
          {dirty ? '有未保存的修改' : '修改上方任意企业资料后可直接在此保存'}
        </span>
        <Button variant="outline" disabled={busy || !dirty} onClick={discard}>放弃修改</Button>
        <Button variant="primary" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? '正在保存…' : '保存企业信息'}
        </Button>
      </footer>
    </section>
  )
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; data: EnterpriseProfile }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createEnterpriseRoute(api: IntegrationsApi) {
  return function EnterpriseRoute({ navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      if (!api.enterprise) {
        setState({ mode: 'ready', data: emptyEnterpriseProfile })
        return
      }
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void api.enterprise(abort.signal).then(
        data => { if (!abort.signal.aborted) setState({ mode: 'ready', data }) },
        error => {
          if (isRequestAborted(error, abort.signal)) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: enterpriseError(error) })
        },
      )
      return () => abort.abort()
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return (
        <EnterpriseInfoSettings
          api={api}
          data={state.data}
          onChange={data => setState({ mode: 'ready', data })}
          onNavigatePortalBranding={() => navigate('portal-branding')}
          onNavigateLoginMethods={() => navigate('login-methods')}
          onAccessError={error => {
            onAccessError(error)
            if (error instanceof RequestError && error.status === 403) {
              setState({ mode: 'forbidden', error: enterpriseError(error) })
            }
          }}
        />
      )
    }

    return (
      <section className="console-status" aria-busy={state.mode === 'loading'}>
        {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
        <h1>{state.mode === 'loading' ? '正在加载' : state.mode === 'forbidden' ? '需要平台管理权限' : '暂时无法加载'}</h1>
        {state.mode !== 'loading' && <p role="alert">{state.error}</p>}
        {state.mode === 'failed' && <Button variant="outline" onClick={() => retry(n => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>}
      </section>
    )
  }
}
