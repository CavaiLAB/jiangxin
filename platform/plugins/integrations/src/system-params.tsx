import { useEffect, useId, useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import {
  AlignJustify, Boxes, Building2, CalendarDays, CheckCircle2, CircleAlert,
  FileClock, ImagePlus, Network, Palette, PanelLeftOpen, RefreshCw, Search, ShieldCheck, Trash2,
} from 'lucide-react'
import { Button, SegmentedTabs, Switch, Tag, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRequestAborted, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import {
  emptyEnterpriseProfile, ENTERPRISE_UPDATED_EVENT, enterpriseError, EnterpriseLogoCanvas,
  IndustryComboboxField, MAX_LOGO_BYTES, toEnterpriseDraft, toEnterpriseInput, type EnterpriseDraft,
} from './enterprise-info.tsx'
import {
  defaultSystemSettings,
  type EnterpriseProfile, type IntegrationsApi, type LoginMethodSettings,
  type ScheduleDefaultView, type SystemBasicParams, type SystemLogSettings,
  type SystemScheduleSettings, type SystemSettings,
} from './integration-types.ts'
import { PortalBrandingSettings } from './portal-branding.tsx'

export type SystemParamsTabId = 'system-params' | 'portal-branding' | 'schedule-settings' | 'log-settings'
export const SYSTEM_SETTINGS_UPDATED_EVENT = 'jx:system-settings-updated'

const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/

function isValidEmail(value: string): boolean {
  if (value.length > 254 || /\s/.test(value)) return false
  const at = value.indexOf('@')
  if (at <= 0 || at !== value.lastIndexOf('@')) return false
  const labels = value.slice(at + 1).split('.')
  return labels.length >= 2 && labels.every(label => label.length > 0)
}

export function systemSettingsError(e: unknown): string {
  if (!(e instanceof RequestError)) return '连接失败，请检查网络后重试。'
  const fields: Record<string, string> = {
    revision: '系统设置已被其他管理员修改，请刷新后再保存。',
    'basic/systemName': '系统名称需为 1–80 个字符。',
    'basic/systemVersion': '系统版本需为 1–40 个字符。',
    'basic/copyright': '版权信息最多 160 个字符。',
    'basic/companyAddress': '企业地址最多 200 个字符。',
    'basic/systemDescription': '系统描述最多 500 个字符。',
    'basic/orgLevel': '组织默认最大层级取值范围为 1–9 级。',
    'basic/positionLevel': '岗位默认最大层级取值范围为 1–9 级。',
    'basic/defaultPositionName': '请填写系统默认岗位名称（1–64 个字符）。',
    'schedule/defaultView': '请选择有效的默认日程视图。',
    'schedule/firstDay': '请选择有效的每周起始日。',
    'schedule/defaultDurationMinutes': '请选择有效的默认日程时长。',
    'log/cleanPeriodDays': '请选择有效的日志清理周期。',
    'loginPolicy/maxConcurrentSessions': '最大并发在线会话数需在 1–100 之间。',
    'loginPolicy/sessionTimeoutMinutes': '超时自动登出时长需在 5–43200 分钟之间。',
    'loginPolicy/maxFailedAttempts': '密码错误锁定阈值需设为 0（关闭）或 3–100 次。',
    'loginPolicy/lockoutMinutes': '锁定或延迟时长需在 1–1440 分钟之间。',
    'loginPolicy/captchaLength': '图形验证码位数需在 3–6 位之间。',
    'loginPolicy/ipWhitelist': '开启 IP 白名单时请至少填写一个合法的 IPv4 / IPv6 地址或 CIDR 网段。',
    'passwordPolicy/updateCycleDays': '密码更新周期需在 1–365 天之间。',
    'passwordPolicy/remindAdvanceDays': '提前提醒天数需在 1–90 天之间，且不能大于更新周期。',
    'passwordPolicy/minLength': '密码最小长度需在 8–128 位之间。',
    'passwordPolicy/oldPasswordCount': '禁用旧密码个数需在 1–24 个之间。',
    'passwordPolicy/newUserDefaultPassword': '新用户默认密码需为 8–128 位，且须满足当前开启的密码强度要求。',
  }
  const hint = fields[e.pointer.slice(2)]
  if (hint) return hint
  if (e.status === 401) return '会话已过期，请重新登录。'
  if (e.status === 403) return '此账号没有平台管理权限。'
  return e.status === 400 ? '请核对填写的系统设置项。' : '系统设置服务暂时不可用，请稍后重试。'
}

function ParamTextField({
  label, hint, error, value, onChange, required, readOnly, ...props
}: {
  label: string
  hint?: string
  error?: string
  value: string
  onChange?(v: string): void
  required?: boolean
  readOnly?: boolean
  placeholder?: string
  maxLength?: number
  disabled?: boolean
  type?: string
  autoComplete?: string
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
        readOnly={readOnly}
        aria-invalid={error ? true : undefined}
        onChange={onChange ? (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value) : undefined}
        {...props}
      />
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

function NumberUnitField({
  label, unit, hint, error, value, min, max, disabled, onChange,
}: {
  label: string
  unit: string
  hint?: string
  error?: string
  value: number
  min: number
  max: number
  disabled?: boolean
  onChange(v: number): void
}) {
  const id = useId()
  const [raw, setRaw] = useState(() => (Number.isFinite(value) ? String(value) : ''))
  const [prevValue, setPrevValue] = useState(value)
  if (!Object.is(value, prevValue)) {
    setPrevValue(value)
    if (Number.isFinite(value) && Number(raw) !== value) setRaw(String(value))
  }
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <FormInput
        id={id}
        type="number"
        min={min}
        max={max}
        disabled={disabled}
        value={raw}
        addonAfter={unit}
        aria-invalid={error ? true : undefined}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const nextText = e.target.value
          setRaw(nextText)
          const trimmed = nextText.trim()
          if (!trimmed) {
            onChange(Number.NaN)
            return
          }
          const parsed = Number(trimmed)
          onChange(Number.isFinite(parsed) ? parsed : Number.NaN)
        }}
      />
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

interface BasicDraft {
  systemName: string
  systemVersion: string
  copyright: string
  companyAddress: string
  systemDescription: string
  standingSwitch: boolean
  orgLevel: number
  positionLevel: number
  defaultPositionName: string
}

function toBasicDraft(basic: SystemBasicParams): BasicDraft {
  return {
    systemName: basic.systemName,
    systemVersion: basic.systemVersion,
    copyright: basic.copyright,
    companyAddress: basic.companyAddress ?? '',
    systemDescription: basic.systemDescription ?? '',
    standingSwitch: basic.standingSwitch,
    orgLevel: basic.orgLevel,
    positionLevel: basic.positionLevel,
    defaultPositionName: basic.defaultPositionName,
  }
}

function toBasicInput(draft: BasicDraft): SystemBasicParams {
  return {
    systemName: draft.systemName.trim(),
    systemVersion: draft.systemVersion.trim() || 'v1.0.0',
    copyright: draft.copyright.trim(),
    companyAddress: draft.companyAddress.trim() || null,
    systemDescription: draft.systemDescription.trim() || null,
    standingSwitch: draft.standingSwitch,
    orgLevel: draft.orgLevel,
    positionLevel: draft.positionLevel,
    defaultPositionName: draft.defaultPositionName.trim(),
  }
}

type BasicErrorKey =
  | keyof EnterpriseDraft
  | 'systemName'
  | 'copyright'
  | 'companyAddress'
  | 'systemDescription'
  | 'orgLevel'
  | 'positionLevel'
  | 'defaultPositionName'

const SCHEDULE_VIEW_OPTIONS: ReadonlyArray<{ value: ScheduleDefaultView; label: string; desc: string }> = [
  { value: 'dayGridMonth', label: '月视图', desc: '按自然月网格总览全月排程与里程碑' },
  { value: 'timeGridWeek', label: '周视图', desc: '按周时间轴查看每日工作时段安排' },
  { value: 'timeGridDay', label: '日视图', desc: '聚焦单日小时级任务与会议时间线' },
]

const FIRST_DAY_OPTIONS: ReadonlyArray<{ value: SystemScheduleSettings['firstDay']; label: string }> = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 0, label: '周日' },
]

const DURATION_OPTIONS: ReadonlyArray<{ value: SystemScheduleSettings['defaultDurationMinutes']; label: string }> = [
  { value: 30, label: '30 分钟' },
  { value: 60, label: '1 小时' },
  { value: 90, label: '1 小时 30 分钟' },
  { value: 120, label: '2 小时' },
  { value: 180, label: '3 小时' },
]

const CLEAN_PERIOD_OPTIONS: ReadonlyArray<{ value: SystemLogSettings['cleanPeriodDays']; label: string }> = [
  { value: 7, label: '7 天' },
  { value: 15, label: '15 天' },
  { value: 30, label: '30 天' },
  { value: 90, label: '90 天' },
  { value: 180, label: '180 天' },
]

export function SystemParamsPage({
  api,
  tab,
  enterprise,
  systemSettings,
  loginMethods = null,
  onTabChange,
  onEnterpriseChange,
  onSystemSettingsChange,
  onNavigateStrategy,
  onNavigateLoginMethods,
  onAccessError,
}: {
  api: IntegrationsApi
  tab: SystemParamsTabId
  enterprise: EnterpriseProfile
  systemSettings: SystemSettings
  loginMethods?: LoginMethodSettings | null
  onTabChange(next: SystemParamsTabId): void
  onEnterpriseChange(next: EnterpriseProfile): void
  onSystemSettingsChange(next: SystemSettings): void
  onNavigateStrategy?(): void
  onNavigateLoginMethods?(): void
  onAccessError(e: unknown): void
}) {
  const [entDraft, setEntDraft] = useState<EnterpriseDraft>(() => toEnterpriseDraft(enterprise))
  const [portalTitleEdited] = useState(() => Boolean(enterprise.portalTitle?.trim()))
  const [entRevision, setEntRevision] = useState(enterprise.revision)

  const [basicDraft, setBasicDraft] = useState<BasicDraft>(() => toBasicDraft(systemSettings.basic))
  const [scheduleDraft, setScheduleDraft] = useState<SystemScheduleSettings>(() => ({ ...systemSettings.schedule }))
  const [logDraft, setLogDraft] = useState<SystemLogSettings>(() => ({ ...systemSettings.log }))
  const [sysRevision, setSysRevision] = useState(systemSettings.revision)

  const [busy, setBusy] = useState(false)
  const [leftHidden, setLeftHidden] = useState(false)
  const [treeQuery, setTreeQuery] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState<Partial<Record<BasicErrorKey, string>>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  const descId = useId()

  if (entRevision !== enterprise.revision) {
    setEntRevision(enterprise.revision)
    setEntDraft(toEnterpriseDraft(enterprise))
  }
  if (sysRevision !== systemSettings.revision) {
    setSysRevision(systemSettings.revision)
    setBasicDraft(toBasicDraft(systemSettings.basic))
    setScheduleDraft({ ...systemSettings.schedule })
    setLogDraft({ ...systemSettings.log })
  }

  useEffect(() => {
    setError('')
    setNotice('')
  }, [tab])

  const entSaved = JSON.stringify(toEnterpriseInput(toEnterpriseDraft(enterprise), 0))
  const entDirty = JSON.stringify(toEnterpriseInput(entDraft, 0)) !== entSaved

  const basicSaved = JSON.stringify(toBasicInput(toBasicDraft(systemSettings.basic)))
  const basicDirty = JSON.stringify(toBasicInput(basicDraft)) !== basicSaved
  const basicTabDirty = entDirty || basicDirty

  const scheduleDirty = JSON.stringify(scheduleDraft) !== JSON.stringify(systemSettings.schedule)
  const logDirty = JSON.stringify(logDraft) !== JSON.stringify(systemSettings.log)

  function updateEnt<K extends keyof EnterpriseDraft>(key: K, value: EnterpriseDraft[K]) {
    setEntDraft(prev => {
      const next = { ...prev, [key]: value }
      if (key === 'shortName' && typeof value === 'string' && !portalTitleEdited && !enterprise.portalTitle?.trim()) {
        next.portalTitle = value.trim() ? `${value.trim()} · 匠心工作区` : ''
      }
      return next
    })
    if (key in invalid) setInvalid(prev => ({ ...prev, [key]: undefined }))
  }

  function updateBasic<K extends keyof BasicDraft>(key: K, value: BasicDraft[K]) {
    setBasicDraft(prev => ({ ...prev, [key]: value }))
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
      if (typeof reader.result === 'string') updateEnt('logoDataUrl', reader.result)
    }
    reader.readAsDataURL(file)
  }

  function validateBasic(requireEnterprise: boolean): boolean {
    const next: Partial<Record<BasicErrorKey, string>> = {}
    const sysName = basicDraft.systemName.trim()
    if (!sysName || sysName.length > 80) next.systemName = '请填写 1–80 个字符的系统名称。'
    if (basicDraft.copyright.trim().length > 160) next.copyright = '版权信息最多 160 个字符。'
    if (basicDraft.companyAddress.trim().length > 200) next.companyAddress = '企业地址最多 200 个字符。'
    if (basicDraft.systemDescription.trim().length > 500) next.systemDescription = '系统描述最多 500 个字符。'
    if (!Number.isInteger(basicDraft.orgLevel) || basicDraft.orgLevel < 1 || basicDraft.orgLevel > 9) {
      next.orgLevel = '组织默认最大层级需在 1–9 级之间。'
    }
    if (!Number.isInteger(basicDraft.positionLevel) || basicDraft.positionLevel < 1 || basicDraft.positionLevel > 9) {
      next.positionLevel = '岗位默认最大层级需在 1–9 级之间。'
    }
    if (!basicDraft.defaultPositionName.trim() || basicDraft.defaultPositionName.trim().length > 64) {
      next.defaultPositionName = '请填写 1–64 个字符的系统默认岗位名称。'
    }

    if (requireEnterprise) {
      const name = entDraft.name.trim()
      if (name.length < 2 || name.length > 120) next.name = '请填写 2–120 个字符的企业全称。'
      const shortName = entDraft.shortName.trim()
      if (!shortName || shortName.length > 40) next.shortName = '请填写 1–40 个字符的企业简称。'
      const code = entDraft.code.trim().toLowerCase()
      if (code && !CODE_PATTERN.test(code)) next.code = '请使用 2–64 个小写字母、数字或短横线，首尾不能为短横线。'
      if (entDraft.industry.trim().length > 64) next.industry = '所属行业最多 64 个字符。'
      if (!entDraft.contactName.trim() || entDraft.contactName.trim().length > 80) next.contactName = '请填写企业管理员联系人。'
      const phone = entDraft.contactPhone.trim()
      const digitCount = phone.replace(/\D/g, '').length
      if (!phone || !/^[0-9+\- ()]{4,32}$/.test(phone) || digitCount < 4 || digitCount > 20) {
        next.contactPhone = '请填写有效的联系电话（4–20 位数字）。'
      }
      const email = entDraft.contactEmail.trim()
      if (!email || !isValidEmail(email)) next.contactEmail = '请填写有效的企业通知邮箱。'
    }

    setInvalid(next)
    return Object.keys(next).length === 0
  }

  async function reloadAll() {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      const [freshEnt, freshSys] = await Promise.all([
        api.enterprise ? api.enterprise() : Promise.resolve(enterprise),
        api.systemSettings ? api.systemSettings() : Promise.resolve(systemSettings),
      ])
      onEnterpriseChange(freshEnt)
      onSystemSettingsChange(freshSys)
      window.dispatchEvent(new CustomEvent(ENTERPRISE_UPDATED_EVENT, { detail: freshEnt }))
      window.dispatchEvent(new CustomEvent(SYSTEM_SETTINGS_UPDATED_EVENT, { detail: freshSys }))
    } catch (e) {
      onAccessError(e)
      setError(systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveBasicTab() {
    if (busy) return
    setError(''); setNotice('')
    const shouldSaveEnterprise = entDirty || (!basicDirty && !enterprise.configured)
    if (!validateBasic(shouldSaveEnterprise || enterprise.configured)) return
    setBusy(true)
    try {
      if ((shouldSaveEnterprise || entDirty) && api.saveEnterprise && api.enterprise) {
        await api.saveEnterprise(toEnterpriseInput(entDraft, enterprise.revision))
        const freshEnt = await api.enterprise()
        onEnterpriseChange(freshEnt)
        window.dispatchEvent(new CustomEvent(ENTERPRISE_UPDATED_EVENT, { detail: freshEnt }))
      }
      if (basicDirty && api.saveSystemSettings && api.systemSettings) {
        await api.saveSystemSettings({
          revision: systemSettings.revision,
          basic: toBasicInput(basicDraft),
          schedule: systemSettings.schedule,
          log: systemSettings.log,
          loginPolicy: systemSettings.loginPolicy,
          passwordPolicy: systemSettings.passwordPolicy,
        })
        const freshSys = await api.systemSettings()
        onSystemSettingsChange(freshSys)
        window.dispatchEvent(new CustomEvent(SYSTEM_SETTINGS_UPDATED_EVENT, { detail: freshSys }))
      }
      setNotice('基础参数与企业信息已保存。')
    } catch (e) {
      onAccessError(e)
      setError(entDirty && !basicDirty ? enterpriseError(e) : systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveScheduleTab() {
    if (busy || !api.saveSystemSettings || !api.systemSettings) return
    setBusy(true); setError(''); setNotice('')
    try {
      await api.saveSystemSettings({
        revision: systemSettings.revision,
        basic: systemSettings.basic,
        schedule: scheduleDraft,
        log: systemSettings.log,
        loginPolicy: systemSettings.loginPolicy,
        passwordPolicy: systemSettings.passwordPolicy,
      })
      onSystemSettingsChange(await api.systemSettings())
      setNotice('日程设置已保存。')
    } catch (e) {
      onAccessError(e)
      setError(systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveLogTab() {
    if (busy || !api.saveSystemSettings || !api.systemSettings) return
    setBusy(true); setError(''); setNotice('')
    try {
      await api.saveSystemSettings({
        revision: systemSettings.revision,
        basic: systemSettings.basic,
        schedule: systemSettings.schedule,
        log: logDraft,
        loginPolicy: systemSettings.loginPolicy,
        passwordPolicy: systemSettings.passwordPolicy,
      })
      onSystemSettingsChange(await api.systemSettings())
      setNotice('日志设置已保存。')
    } catch (e) {
      onAccessError(e)
      setError(systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  function discardBasic() {
    setEntDraft(toEnterpriseDraft(enterprise))
    setBasicDraft(toBasicDraft(systemSettings.basic))
    setInvalid({})
    setError('')
    setNotice('')
  }

  const tabItems: readonly [SegmentedTab<SystemParamsTabId>, ...SegmentedTab<SystemParamsTabId>[]] = [
    {
      value: 'system-params',
      label: <span className="tab-inline"><Building2 size={15} aria-hidden="true" />基础参数</span>,
      id: 'sys-param-tab-basic',
      panelId: 'sys-param-panel',
    },
    {
      value: 'portal-branding',
      label: <span className="tab-inline"><Palette size={15} aria-hidden="true" />门户与品牌</span>,
      id: 'sys-param-tab-branding',
      panelId: 'sys-param-panel',
    },
    {
      value: 'schedule-settings',
      label: <span className="tab-inline"><CalendarDays size={15} aria-hidden="true" />日程设置</span>,
      id: 'sys-param-tab-schedule',
      panelId: 'sys-param-panel',
    },
    {
      value: 'log-settings',
      label: <span className="tab-inline"><FileClock size={15} aria-hidden="true" />日志设置</span>,
      id: 'sys-param-tab-log',
      panelId: 'sys-param-panel',
    },
  ]

  const navEntries: ReadonlyArray<{ value: SystemParamsTabId; text: string; Icon: typeof Building2 }> = [
    { value: 'system-params', text: '基础参数', Icon: Building2 },
    { value: 'portal-branding', text: '门户与品牌', Icon: Palette },
    { value: 'schedule-settings', text: '日程设置', Icon: CalendarDays },
    { value: 'log-settings', text: '日志设置', Icon: FileClock },
  ]
  const treeKw = treeQuery.trim().toLocaleLowerCase()
  const visibleEntries = navEntries.filter(item => !treeKw || item.text.toLocaleLowerCase().includes(treeKw))
  const activeEntry = navEntries.find(item => item.value === tab) ?? navEntries[0]!

  const previewShort = entDraft.shortName.trim() || '本企业'
  const previewInitial = Array.from(previewShort)[0]?.toUpperCase() ?? '企'
  const conflict = error.includes('已被其他管理员修改')

  return (
    <section className="jx-content-wrapper vertical integration-page system-params-page" id="sys-param-panel">
      <h1 className="jx-visually-hidden">系统参数</h1>
      <div className="jx-directory-split jx-plugin-jnpf-split">
        {!leftHidden && (
          <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="系统参数分类">
            <header className="jx-tree-header">
              <strong>参数分类</strong>
              <button
                type="button"
                className="jx-tree-header-btn"
                aria-label="隐藏左侧分类"
                title="隐藏左侧参数分类"
                onClick={() => setLeftHidden(true)}
              >
                <AlignJustify size={15} />
              </button>
            </header>
            <div className="jx-plugin-tree-search">
              <input
                type="search"
                aria-label="搜索参数分类"
                placeholder="请输入关键词"
                value={treeQuery}
                onChange={e => setTreeQuery(e.target.value)}
              />
              <Search size={14} aria-hidden />
            </div>
            <div role="tablist" aria-label="系统参数分组" className="jx-group-items jx-plugin-tree-list">
              {visibleEntries.map(item => {
                const active = tab === item.value
                const Icon = item.Icon
                return (
                  <div key={item.value} className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                    <span className="jx-tree-expander" aria-hidden />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className="jx-tree-item"
                      onClick={() => onTabChange(item.value)}
                    >
                      <span className="jx-tree-node-icon" aria-hidden><Icon size={14} /></span>
                      <span className="jx-tree-node-name">{item.text}</span>
                    </button>
                  </div>
                )
              })}
            </div>
          </aside>
        )}

        <div className="jx-work-center">
          <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
            <div className="jx-tools">
              {leftHidden && (
                <>
                  <button
                    type="button"
                    className="jx-plugin-expand-tree-btn"
                    aria-label="展开左侧分类"
                    title="展开左侧参数分类"
                    onClick={() => setLeftHidden(false)}
                  >
                    <PanelLeftOpen size={15} />
                    <span>分类</span>
                  </button>
                  <SegmentedTabs size="sm" label="系统参数分组" items={tabItems} value={tab} onChange={onTabChange} />
                </>
              )}
              {!leftHidden && <strong className="jx-inline-entity-heading">{activeEntry.text}</strong>}
              <Tag tone={enterprise.configured ? 'success' : 'warning'}>{enterprise.configured ? '企业资料已配置' : '待完善企业资料'}</Tag>
            </div>
            <div className="jx-tools">
              {onNavigateStrategy && (
                <Button size="sm" variant="outline" disabled={busy} onClick={onNavigateStrategy} icon={<ShieldCheck size={14} />}>
                  前往系统策略
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void reloadAll()} icon={<RefreshCw size={14} />}>
                刷新
              </Button>
            </div>
          </div>

          <div className="jx-plugin-catalog-scroll jx-settings-scroll">
            {tab !== 'portal-branding' && error && (
              <Notice tone="danger" role="alert">
                <CircleAlert aria-hidden="true" />
                <NoticeDescription>
                  {error}
                  {conflict && <> <Button size="sm" variant="outline" disabled={busy} onClick={() => void reloadAll()}>刷新最新设置</Button></>}
                </NoticeDescription>
              </Notice>
            )}
            {tab !== 'portal-branding' && notice && (
              <Notice tone="neutral" role="status">
                <CheckCircle2 aria-hidden="true" />
                <NoticeDescription>{notice}</NoticeDescription>
              </Notice>
            )}

      {tab === 'system-params' && (
        <>
          <div className="enterprise-forms">
            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>平台与企业基础参数</h2>
                  <p>维护系统名称、版本、版权说明以及当前企业全称、简称、标志与组织代码。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="enterprise-logo-row">
                  <div className="enterprise-logo-box" aria-hidden="true">
                    <EnterpriseLogoCanvas dataUrl={entDraft.logoDataUrl} fallbackText={previewInitial} />
                  </div>
                  <div className="enterprise-logo-meta">
                    <strong>企业与系统标志（Logo）</strong>
                    <p>推荐正方形透明底 PNG、JPEG 或 WEBP 位图，不超过 256 KB；同步应用于控制台左上角、管理端登录页与客户端登录窗。</p>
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
                      {entDraft.logoDataUrl && (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => updateEnt('logoDataUrl', null)} icon={<Trash2 size={14} />}>
                          移除标志
                        </Button>
                      )}
                    </div>
                    {invalid.logoDataUrl && <p className="enterprise-inline-error" role="alert">{invalid.logoDataUrl}</p>}
                  </div>
                </div>

                <div className="field-grid">
                  <ParamTextField
                    label="系统名称"
                    required
                    value={basicDraft.systemName}
                    onChange={v => updateBasic('systemName', v)}
                    disabled={busy}
                    maxLength={80}
                    placeholder="例如：匠心工业平台"
                    error={invalid.systemName}
                  />
                  <ParamTextField
                    label="系统版本"
                    value={basicDraft.systemVersion}
                    readOnly
                    disabled={busy}
                    hint="当前平台运行基线版本号。"
                  />
                </div>

                <div className="field-grid">
                  <ParamTextField
                    label="企业全称"
                    required
                    value={entDraft.name}
                    onChange={v => updateEnt('name', v)}
                    disabled={busy}
                    maxLength={120}
                    placeholder="例如：华辰精密制造股份有限公司"
                    error={invalid.name}
                  />
                  <ParamTextField
                    label="企业简称"
                    required
                    value={entDraft.shortName}
                    onChange={v => updateEnt('shortName', v)}
                    disabled={busy}
                    maxLength={40}
                    placeholder="例如：华辰智造"
                    hint="显示在控制台左上角与工作空间身份卡片中。"
                    error={invalid.shortName}
                  />
                </div>

                <div className="field-grid">
                  <ParamTextField
                    label="组织代码 / 企业标识"
                    value={entDraft.code}
                    onChange={v => updateEnt('code', v)}
                    disabled={busy}
                    maxLength={64}
                    autoComplete="off"
                    placeholder="例如：huachen"
                    hint="小写字母、数字或短横线，可与企业 SSO 默认企业标识保持一致。"
                    error={invalid.code}
                  />
                  <IndustryComboboxField
                    value={entDraft.industry}
                    onChange={v => updateEnt('industry', v)}
                    disabled={busy}
                    error={invalid.industry}
                  />
                </div>

                <div className="field-grid">
                  <ParamTextField
                    label="企业地址"
                    value={basicDraft.companyAddress}
                    onChange={v => updateBasic('companyAddress', v)}
                    disabled={busy}
                    maxLength={200}
                    placeholder="例如：江苏省苏州市工业园区星湖街 328 号"
                    error={invalid.companyAddress}
                  />
                  <ParamTextField
                    label="版权信息"
                    value={basicDraft.copyright}
                    onChange={v => updateBasic('copyright', v)}
                    disabled={busy}
                    maxLength={160}
                    placeholder="例如：© 2026 华辰精密制造股份有限公司"
                    error={invalid.copyright}
                  />
                </div>

                <Field data-invalid={invalid.systemDescription ? true : undefined}>
                  <FieldLabel htmlFor={descId}>系统描述</FieldLabel>
                  <textarea
                    id={descId}
                    className="enterprise-textarea"
                    rows={3}
                    maxLength={500}
                    disabled={busy}
                    value={basicDraft.systemDescription}
                    placeholder="填写面向企业内部管理员与员工的平台定位或用途说明（选填）。"
                    onChange={e => updateBasic('systemDescription', e.target.value)}
                  />
                  <FieldError>{invalid.systemDescription}</FieldError>
                </Field>
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2 className="panel-title-inline"><Network size={18} aria-hidden="true" />企业与身份组织参数</h2>
                  <p>配置多身份空间切换开关、组织机构树与岗位体系的默认层级上限及内置岗位名称。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="settings-switch">
                  <Switch
                    checked={basicDraft.standingSwitch}
                    disabled={busy}
                    onChange={on => updateBasic('standingSwitch', on)}
                    label="启用多身份与组织切换"
                  />
                  <div>
                    <strong>启用多身份与组织切换</strong>
                    <p>开启后，拥有多个企业空间或平台角色的成员可在顶栏账号菜单中无缝切换工作空间与职能身份。</p>
                  </div>
                </div>

                <div className="field-grid three">
                  <NumberUnitField
                    label="组织默认最大层级"
                    unit="级"
                    min={1}
                    max={9}
                    disabled={busy}
                    value={basicDraft.orgLevel}
                    onChange={v => updateBasic('orgLevel', v)}
                    hint="系统默认 9 级，控制部门树最大嵌套深度。"
                    error={invalid.orgLevel}
                  />
                  <NumberUnitField
                    label="岗位默认最大层级"
                    unit="级"
                    min={1}
                    max={9}
                    disabled={busy}
                    value={basicDraft.positionLevel}
                    onChange={v => updateBasic('positionLevel', v)}
                    hint="系统默认 9 级，控制岗位层级最大深度。"
                    error={invalid.positionLevel}
                  />
                  <ParamTextField
                    label="系统默认岗位名称"
                    required
                    value={basicDraft.defaultPositionName}
                    onChange={v => updateBasic('defaultPositionName', v)}
                    disabled={busy}
                    maxLength={64}
                    placeholder="例如：员工"
                    hint="新成员未指定岗位时分配的内置默认岗位。"
                    error={invalid.defaultPositionName}
                  />
                </div>
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>管理员联系人与通知信息</h2>
                  <p>仅对平台超级管理员可见，用于系统告警通知、安全审计与内部运维联络，不在公开登录页展示。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="field-grid">
                  <ParamTextField
                    label="企业管理员联系人"
                    required
                    value={entDraft.contactName}
                    onChange={v => updateEnt('contactName', v)}
                    disabled={busy}
                    maxLength={80}
                    placeholder="例如：李工 / 信息技术部"
                    error={invalid.contactName}
                  />
                  <ParamTextField
                    label="联系电话"
                    required
                    type="tel"
                    value={entDraft.contactPhone}
                    onChange={v => updateEnt('contactPhone', v)}
                    disabled={busy}
                    maxLength={32}
                    placeholder="例如：+86 13800138000"
                    error={invalid.contactPhone}
                  />
                </div>
                <ParamTextField
                  label="企业通知邮箱"
                  required
                  type="email"
                  value={entDraft.contactEmail}
                  onChange={v => updateEnt('contactEmail', v)}
                  disabled={busy}
                  maxLength={320}
                  placeholder="例如：it-admin@company.com"
                  hint="用于接收安全审计、证书到期与系统服务状态通知。"
                  error={invalid.contactEmail}
                />
              </div>
            </section>
          </div>

          <footer className="settings-footer" aria-label="页面保存操作栏">
            <span className="settings-footer-status" data-dirty={basicTabDirty || undefined}>
              {basicTabDirty ? '有未保存的修改' : '修改上方任意基础参数或企业资料后可直接在此保存'}
            </span>
            <Button variant="outline" disabled={busy || !basicTabDirty} onClick={discardBasic}>放弃修改</Button>
            <Button variant="primary" disabled={busy || !basicTabDirty} onClick={() => void saveBasicTab()}>
              {busy ? '正在保存…' : '保存基础参数'}
            </Button>
          </footer>
        </>
      )}

      {tab === 'portal-branding' && (
        <PortalBrandingSettings
          embedded
          api={api}
          data={enterprise}
          loginMethods={loginMethods}
          onChange={onEnterpriseChange}
          onAccessError={onAccessError}
          onNavigateEnterprise={() => onTabChange('system-params')}
          onNavigateLoginMethods={onNavigateLoginMethods}
        />
      )}

      {tab === 'schedule-settings' && (
        <>
          <div className="enterprise-forms">
            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>协同日程默认规则</h2>
                  <p>定义工作区日历与日程安排的默认展示视图、农历显示、每周起始日以及新建日程默认持续时长。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="sys-field-block">
                  <span className="sys-field-title">默认视图</span>
                  <div className="sys-choice-cards" role="radiogroup" aria-label="默认日程视图">
                    {SCHEDULE_VIEW_OPTIONS.map(opt => {
                      const active = scheduleDraft.defaultView === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={busy}
                          className={'sys-choice-card' + (active ? ' is-selected' : '')}
                          onClick={() => setScheduleDraft(prev => ({ ...prev, defaultView: opt.value }))}
                        >
                          <strong>{opt.label}</strong>
                          <small>{opt.desc}</small>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="settings-switch">
                  <Switch
                    checked={scheduleDraft.showLunarCalendar}
                    disabled={busy}
                    onChange={on => setScheduleDraft(prev => ({ ...prev, showLunarCalendar: on }))}
                    label="显示农历"
                  />
                  <div>
                    <strong>显示农历与节气</strong>
                    <p>开启后，月视图与周视图日期栏同步展示农历日期、传统节气及法定节假日休假标记。</p>
                  </div>
                </div>

                <div className="sys-field-block">
                  <span className="sys-field-title">周第一天（每周起始日）</span>
                  <div className="sys-pill-group" role="radiogroup" aria-label="周第一天">
                    {FIRST_DAY_OPTIONS.map(opt => {
                      const active = scheduleDraft.firstDay === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={busy}
                          className={'sys-option-pill' + (active ? ' is-selected' : '')}
                          onClick={() => setScheduleDraft(prev => ({ ...prev, firstDay: opt.value }))}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="sys-field-block">
                  <span className="sys-field-title">新建日程默认时长</span>
                  <div className="sys-pill-group" role="radiogroup" aria-label="默认时长">
                    {DURATION_OPTIONS.map(opt => {
                      const active = scheduleDraft.defaultDurationMinutes === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={busy}
                          className={'sys-option-pill' + (active ? ' is-selected' : '')}
                          onClick={() => setScheduleDraft(prev => ({ ...prev, defaultDurationMinutes: opt.value }))}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                  <p className="muted-copy">员工点击日历空白时段快速创建会议或待办日程时自动带入的结束时间跨度。</p>
                </div>
              </div>
            </section>
          </div>

          <footer className="settings-footer" aria-label="页面保存操作栏">
            <span className="settings-footer-status" data-dirty={scheduleDirty || undefined}>
              {scheduleDirty ? '有未保存的修改' : '修改上方日程默认参数后可直接在此保存'}
            </span>
            <Button
              variant="outline"
              disabled={busy || !scheduleDirty}
              onClick={() => { setScheduleDraft({ ...systemSettings.schedule }); setError(''); setNotice('') }}
            >
              放弃修改
            </Button>
            <Button variant="primary" disabled={busy || !scheduleDirty} onClick={() => void saveScheduleTab()}>
              {busy ? '正在保存…' : '保存日程设置'}
            </Button>
          </footer>
        </>
      )}

      {tab === 'log-settings' && (
        <>
          <div className="enterprise-forms">
            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>日志记录与审计采集范围</h2>
                  <p>管理系统的登录安全日志、后台操作日志与服务异常日志采集开关，满足企业合规追溯要求。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="wizard-switch-list">
                  <div className="wizard-switch-row">
                    <div className="wizard-switch-text">
                      <strong>登录审计日志 <Tag tone="success">默认必开</Tag></strong>
                      <small>完整记录每次登录认证的时间、终端入口、认证渠道、来源 IP 与成功/失败原因。</small>
                    </div>
                    <Switch checked disabled onChange={() => {}} label="记录登录审计日志" />
                  </div>
                  <div className="wizard-switch-row">
                    <div className="wizard-switch-text">
                      <strong>管理操作日志</strong>
                      <small>记录管理员对系统设置、模型服务、应用接入与权限策略的关键变更操作轨迹。</small>
                    </div>
                    <Switch
                      checked={logDraft.recordOperateLog}
                      disabled={busy}
                      onChange={on => setLogDraft(prev => ({ ...prev, recordOperateLog: on }))}
                      label="记录管理操作日志"
                    />
                  </div>
                  <div className="wizard-switch-row">
                    <div className="wizard-switch-text">
                      <strong>异常与请求诊断日志</strong>
                      <small>记录网关及上游服务接口异常状态码与故障排查摘要（自动脱敏凭据与令牌）。</small>
                    </div>
                    <Switch
                      checked={logDraft.recordErrorLog}
                      disabled={busy}
                      onChange={on => setLogDraft(prev => ({ ...prev, recordErrorLog: on }))}
                      label="记录异常与请求诊断日志"
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>历史日志定期清理</h2>
                  <p>按保留周期自动清理过期的常规运行与请求诊断日志，防止长期积累占满数据库存储空间。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="settings-switch log-auto-clean">
                  <Switch
                    checked={logDraft.autoCleanEnabled}
                    disabled={busy}
                    onChange={on => setLogDraft(prev => ({ ...prev, autoCleanEnabled: on }))}
                    label="是否定期清理"
                  />
                  <div>
                    <strong>开启定期自动清理</strong>
                    <p>关闭时长期保留历史运行日志；开启后将按下方所选清理周期定时归档并清理超期日志。</p>
                  </div>
                </div>

                {logDraft.autoCleanEnabled && (
                  <div className="sys-field-block">
                    <span className="sys-field-title">清理周期（日志保留天数）</span>
                    <div className="sys-pill-group" role="radiogroup" aria-label="清理周期">
                      {CLEAN_PERIOD_OPTIONS.map(opt => {
                        const active = logDraft.cleanPeriodDays === opt.value
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={busy}
                            className={'sys-option-pill' + (active ? ' is-selected' : '')}
                            onClick={() => setLogDraft(prev => ({ ...prev, cleanPeriodDays: opt.value }))}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                    <p className="muted-copy">超过保留天数的常规请求与异常日志将在每日低峰窗口自动清理。</p>
                  </div>
                )}
              </div>
            </section>
          </div>

          <footer className="settings-footer" aria-label="页面保存操作栏">
            <span className="settings-footer-status" data-dirty={logDirty || undefined}>
              {logDirty ? '有未保存的修改' : '修改上方日志采集或清理周期后可直接在此保存'}
            </span>
            <Button
              variant="outline"
              disabled={busy || !logDirty}
              onClick={() => { setLogDraft({ ...systemSettings.log }); setError(''); setNotice('') }}
            >
              放弃修改
            </Button>
            <Button variant="primary" disabled={busy || !logDirty} onClick={() => void saveLogTab()}>
              {busy ? '正在保存…' : '保存日志设置'}
            </Button>
          </footer>
        </>
      )}
          </div>
        </div>
      </div>
    </section>
  )
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; enterprise: EnterpriseProfile; systemSettings: SystemSettings; loginMethods: LoginMethodSettings | null }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createSystemParamsRoute(api: IntegrationsApi) {
  return function SystemParamsRoute({ route, navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    const tab: SystemParamsTabId =
      route === 'portal-branding' ? 'portal-branding'
        : route === 'schedule-settings' ? 'schedule-settings'
          : route === 'log-settings' ? 'log-settings'
            : 'system-params'

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void Promise.all([
        api.enterprise ? api.enterprise(abort.signal) : Promise.resolve(emptyEnterpriseProfile),
        api.systemSettings
          ? api.systemSettings(abort.signal).catch(err => (err instanceof RequestError || isRequestAborted(err) ? Promise.reject(err) : defaultSystemSettings))
          : Promise.resolve(defaultSystemSettings),
        api.loginMethods(abort.signal).catch(() => null),
      ]).then(
        ([enterprise, systemSettings, loginMethods]) => {
          if (!abort.signal.aborted) {
            setState({ mode: 'ready', enterprise, systemSettings, loginMethods })
          }
        },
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
        <SystemParamsPage
          api={api}
          tab={tab}
          enterprise={state.enterprise}
          systemSettings={state.systemSettings}
          loginMethods={state.loginMethods}
          onTabChange={next => navigate(next)}
          onNavigateStrategy={() => navigate('system-strategy')}
          onNavigateLoginMethods={() => navigate('login-methods')}
          onEnterpriseChange={enterprise => setState(prev => (prev.mode === 'ready' ? { ...prev, enterprise } : prev))}
          onSystemSettingsChange={systemSettings => setState(prev => (prev.mode === 'ready' ? { ...prev, systemSettings } : prev))}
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
