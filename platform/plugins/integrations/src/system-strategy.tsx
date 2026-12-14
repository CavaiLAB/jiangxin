import { useEffect, useId, useState, type ChangeEvent, type CSSProperties } from 'react'
import {
  AlignJustify, Boxes, CheckCircle2, CircleAlert, KeyRound, Lock, LogIn,
  PanelLeftOpen, RefreshCw, Search, ShieldAlert, ShieldCheck, SlidersHorizontal,
} from 'lucide-react'
import { Button, SegmentedTabs, Switch, Tag, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRequestAborted, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, PasswordInput, Spinner } from '@jx/ui-kit'
import {
  defaultSystemSettings,
  type EnterpriseProfile, type IntegrationsApi, type IntegrationTab,
  type LoginMethodSettings, type SystemLoginPolicy, type SystemPasswordPolicy, type SystemSettings,
} from './integration-types.ts'
import { LoginMethodsSettings, loginMethodsError } from './login-methods.tsx'
import { systemSettingsError } from './system-params.tsx'

export type SystemStrategyTabId = 'system-strategy' | 'password-policy' | 'login-methods'

const IPV4_PART = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)'
const IPV4_REGEX = new RegExp(`^${IPV4_PART}(?:\\.${IPV4_PART}){3}(?:\\/(?:3[0-2]|[12]?\\d))?$`)

export function parseIpList(raw: string): string[] {
  const seen = new Set<string>()
  for (const part of raw.split(/[\s,，;；]+/)) {
    const trimmed = part.trim()
    if (trimmed && !seen.has(trimmed)) seen.add(trimmed)
  }
  return [...seen]
}

export function isValidIpOrCidr(entry: string): boolean {
  const value = entry.trim()
  if (!value || value.length > 64) return false
  if (IPV4_REGEX.test(value)) return true
  // IPv6 地址或 IPv6 CIDR（如 ::1、2001:db8::/32）
  if (!value.includes(':')) return false
  const slash = value.indexOf('/')
  const addr = slash >= 0 ? value.slice(0, slash) : value
  if (slash >= 0) {
    const prefix = value.slice(slash + 1)
    if (!/^\d{1,3}$/.test(prefix)) return false
    const num = Number(prefix)
    if (num < 0 || num > 128) return false
  }
  return /^[0-9a-fA-F:]+$/.test(addr) && addr.split(':').length >= 3
}

export function checkPasswordAgainstPolicy(password: string, policy: SystemPasswordPolicy): string | null {
  const minLen = policy.strengthLimitEnabled && policy.minLengthEnabled ? Math.max(8, policy.minLength) : 8
  if (!password || password.length < minLen) return `新用户默认密码长度不能少于 ${minLen} 位。`
  if (password.length > 128) return '新用户默认密码长度不能超过 128 位。'
  if (/^\s|\s$/.test(password)) return '新用户默认密码首尾不能包含空白字符。'
  if (!policy.strengthLimitEnabled) return null
  if (policy.requireDigit && !/[0-9]/.test(password)) return '当前开启了「包含数字」，新用户默认密码须包含数字。'
  if (policy.requireLowercase && !/[a-z]/.test(password)) return '当前开启了「包含小写字母」，新用户默认密码须包含小写字母。'
  if (policy.requireUppercase && !/[A-Z]/.test(password)) return '当前开启了「包含大写字母」，新用户默认密码须包含大写字母。'
  if (policy.requireSymbol && !/[^A-Za-z0-9\s]/.test(password)) return '当前开启了「包含特殊字符」，新用户默认密码须包含特殊字符。'
  return null
}

function StrategyNumberField({
  label, unit, hint, error, value, min, max, disabled, onChange,
}: {
  label: string
  unit?: string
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
        inputMode="numeric"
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

interface LoginPolicyDraft extends Omit<SystemLoginPolicy, 'ipWhitelist'> {
  ipWhitelistText: string
}

function toLoginDraft(policy: SystemLoginPolicy): LoginPolicyDraft {
  const { ipWhitelist, ...rest } = policy
  return {
    ...rest,
    ipWhitelistText: ipWhitelist.join(', '),
  }
}

function toLoginPolicyInput(draft: LoginPolicyDraft): SystemLoginPolicy {
  const { ipWhitelistText, ...rest } = draft
  return {
    ...rest,
    ipWhitelist: parseIpList(ipWhitelistText),
  }
}

type LoginErrorKey =
  | 'maxConcurrentSessions'
  | 'sessionTimeoutMinutes'
  | 'maxFailedAttempts'
  | 'lockoutMinutes'
  | 'captchaLength'
  | 'ipWhitelistText'

type PasswordErrorKey =
  | 'updateCycleDays'
  | 'remindAdvanceDays'
  | 'minLength'
  | 'oldPasswordCount'
  | 'newUserDefaultPassword'

export function SystemStrategyPage({
  api,
  tab,
  systemSettings,
  loginMethods,
  enterprise = null,
  onTabChange,
  onSystemSettingsChange,
  onLoginMethodsChange,
  onNavigateParams,
  onNavigateDelivery,
  onNavigateApps,
  onAccessError,
}: {
  api: IntegrationsApi
  tab: SystemStrategyTabId
  systemSettings: SystemSettings
  loginMethods: LoginMethodSettings
  enterprise?: EnterpriseProfile | null
  onTabChange(next: SystemStrategyTabId): void
  onSystemSettingsChange(next: SystemSettings): void
  onLoginMethodsChange(next: LoginMethodSettings): void
  onNavigateParams?(): void
  onNavigateDelivery?(tab: IntegrationTab): void
  onNavigateApps?(): void
  onAccessError(e: unknown): void
}) {
  const [loginDraft, setLoginDraft] = useState<LoginPolicyDraft>(() => toLoginDraft(systemSettings.loginPolicy))
  const [pwdDraft, setPwdDraft] = useState<SystemPasswordPolicy>(() => ({ ...systemSettings.passwordPolicy }))
  const [sysRevision, setSysRevision] = useState(systemSettings.revision)

  const [busy, setBusy] = useState(false)
  const [leftHidden, setLeftHidden] = useState(false)
  const [treeQuery, setTreeQuery] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [minLenRaw, setMinLenRaw] = useState(() => String(systemSettings.passwordPolicy.minLength))
  const [defaultPwdVisible, setDefaultPwdVisible] = useState(false)
  const [loginInvalid, setLoginInvalid] = useState<Partial<Record<LoginErrorKey, string>>>({})
  const [pwdInvalid, setPwdInvalid] = useState<Partial<Record<PasswordErrorKey, string>>>({})

  const whitelistId = useId()
  const defaultPwdId = useId()
  const minLenInputId = useId()

  if (sysRevision !== systemSettings.revision) {
    setSysRevision(systemSettings.revision)
    setLoginDraft(toLoginDraft(systemSettings.loginPolicy))
    setPwdDraft({ ...systemSettings.passwordPolicy })
    setMinLenRaw(String(systemSettings.passwordPolicy.minLength))
    setLoginInvalid({})
    setPwdInvalid({})
  }

  useEffect(() => {
    setError('')
    setNotice('')
  }, [tab])

  const loginSaved = JSON.stringify(toLoginPolicyInput(toLoginDraft(systemSettings.loginPolicy)))
  const loginDirty = JSON.stringify(toLoginPolicyInput(loginDraft)) !== loginSaved

  const pwdSaved = JSON.stringify(systemSettings.passwordPolicy)
  const pwdDirty = JSON.stringify(pwdDraft) !== pwdSaved

  const parsedIps = parseIpList(loginDraft.ipWhitelistText)

  function updateLogin<K extends keyof LoginPolicyDraft>(key: K, value: LoginPolicyDraft[K]) {
    setLoginDraft(prev => ({ ...prev, [key]: value }))
    if (key in loginInvalid) setLoginInvalid(prev => ({ ...prev, [key]: undefined }))
  }

  function updatePwd<K extends keyof SystemPasswordPolicy>(key: K, value: SystemPasswordPolicy[K]) {
    setPwdDraft(prev => ({ ...prev, [key]: value }))
    if (key in pwdInvalid) setPwdInvalid(prev => ({ ...prev, [key]: undefined }))
  }

  function validateLoginPolicy(): boolean {
    const next: Partial<Record<LoginErrorKey, string>> = {}
    if (!Number.isInteger(loginDraft.sessionTimeoutMinutes) || loginDraft.sessionTimeoutMinutes < 5 || loginDraft.sessionTimeoutMinutes > 43200) {
      next.sessionTimeoutMinutes = '超时登出时长需在 5–43200 分钟之间。'
    }
    if (!Number.isInteger(loginDraft.maxConcurrentSessions) || loginDraft.maxConcurrentSessions < 1 || loginDraft.maxConcurrentSessions > 100) {
      next.maxConcurrentSessions = '最大并发会话数需在 1–100 之间。'
    }
    if (!Number.isInteger(loginDraft.maxFailedAttempts) || (loginDraft.maxFailedAttempts !== 0 && (loginDraft.maxFailedAttempts < 3 || loginDraft.maxFailedAttempts > 100))) {
      next.maxFailedAttempts = '请填写 0（不启用锁定）或 3–100 次错误阈值。'
    }
    if (!Number.isInteger(loginDraft.lockoutMinutes) || loginDraft.lockoutMinutes < 1 || loginDraft.lockoutMinutes > 1440) {
      next.lockoutMinutes = '锁定时长或延迟时间需在 1–1440 分钟之间。'
    }
    if (loginDraft.enableCaptcha && (!Number.isInteger(loginDraft.captchaLength) || loginDraft.captchaLength < 3 || loginDraft.captchaLength > 6)) {
      next.captchaLength = '验证码位数需在 3–6 位之间。'
    }
    if (loginDraft.ipWhitelistEnabled) {
      if (parsedIps.length === 0) {
        next.ipWhitelistText = '开启白名单验证时，请至少填写一个允许访问的 IP 或网段。'
      } else if (parsedIps.length > 64 || !parsedIps.every(isValidIpOrCidr)) {
        next.ipWhitelistText = '包含格式无效的 IP 或 CIDR 网段（示例：192.168.1.10, 10.0.0.0/8），最多 64 条。'
      }
    } else if (parsedIps.length > 0 && (parsedIps.length > 64 || !parsedIps.every(isValidIpOrCidr))) {
      next.ipWhitelistText = '白名单中包含格式无效的 IP 或 CIDR 网段。'
    }
    setLoginInvalid(next)
    return Object.keys(next).length === 0
  }

  function validatePasswordPolicy(): boolean {
    const next: Partial<Record<PasswordErrorKey, string>> = {}
    if (pwdDraft.periodicUpdateEnabled) {
      if (!Number.isInteger(pwdDraft.updateCycleDays) || pwdDraft.updateCycleDays < 1 || pwdDraft.updateCycleDays > 365) {
        next.updateCycleDays = '密码更新周期需在 1–365 天之间。'
      }
      if (!Number.isInteger(pwdDraft.remindAdvanceDays) || pwdDraft.remindAdvanceDays < 1 || pwdDraft.remindAdvanceDays > 90) {
        next.remindAdvanceDays = '提前提醒天数需在 1–90 天之间。'
      } else if (pwdDraft.remindAdvanceDays > pwdDraft.updateCycleDays) {
        next.remindAdvanceDays = '提前提醒天数不能大于密码更新周期。'
      }
    }
    if (pwdDraft.strengthLimitEnabled && pwdDraft.minLengthEnabled) {
      if (!Number.isInteger(pwdDraft.minLength) || pwdDraft.minLength < 8 || pwdDraft.minLength > 128) {
        next.minLength = '平台安全基线要求密码最小长度在 8–128 位之间。'
      }
    }
    if (pwdDraft.disallowOldPasswords) {
      if (!Number.isInteger(pwdDraft.oldPasswordCount) || pwdDraft.oldPasswordCount < 1 || pwdDraft.oldPasswordCount > 24) {
        next.oldPasswordCount = '禁用旧密码个数需在 1–24 个之间。'
      }
    }
    const defaultPwdError = checkPasswordAgainstPolicy(pwdDraft.newUserDefaultPassword, pwdDraft)
    if (defaultPwdError) {
      next.newUserDefaultPassword = defaultPwdError
    }
    setPwdInvalid(next)
    return Object.keys(next).length === 0
  }

  async function reloadAll() {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      const [freshSys, freshMethods] = await Promise.all([
        api.systemSettings ? api.systemSettings() : Promise.resolve(systemSettings),
        api.loginMethods(),
      ])
      onSystemSettingsChange(freshSys)
      onLoginMethodsChange(freshMethods)
    } catch (e) {
      onAccessError(e)
      setError(systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveLoginPolicy() {
    if (busy || !api.saveSystemSettings || !api.systemSettings) return
    setError(''); setNotice('')
    if (!validateLoginPolicy()) return
    setBusy(true)
    try {
      await api.saveSystemSettings({
        revision: systemSettings.revision,
        basic: systemSettings.basic,
        schedule: systemSettings.schedule,
        log: systemSettings.log,
        loginPolicy: toLoginPolicyInput(loginDraft),
        passwordPolicy: systemSettings.passwordPolicy,
      })
      onSystemSettingsChange(await api.systemSettings())
      setNotice('登录策略已保存并生效。')
    } catch (e) {
      onAccessError(e)
      setError(systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  async function savePasswordPolicy() {
    if (busy || !api.saveSystemSettings || !api.systemSettings) return
    setError(''); setNotice('')
    if (!validatePasswordPolicy()) return
    setBusy(true)
    try {
      await api.saveSystemSettings({
        revision: systemSettings.revision,
        basic: systemSettings.basic,
        schedule: systemSettings.schedule,
        log: systemSettings.log,
        loginPolicy: systemSettings.loginPolicy,
        passwordPolicy: pwdDraft,
      })
      onSystemSettingsChange(await api.systemSettings())
      setNotice('密码策略已保存并生效。')
    } catch (e) {
      onAccessError(e)
      setError(systemSettingsError(e))
    } finally {
      setBusy(false)
    }
  }

  const tabItems: readonly [SegmentedTab<SystemStrategyTabId>, ...SegmentedTab<SystemStrategyTabId>[]] = [
    {
      value: 'system-strategy',
      label: <span className="tab-inline"><ShieldCheck size={15} aria-hidden="true" />登录策略</span>,
      id: 'sys-strat-tab-login',
      panelId: 'sys-strat-panel',
    },
    {
      value: 'password-policy',
      label: <span className="tab-inline"><KeyRound size={15} aria-hidden="true" />密码策略</span>,
      id: 'sys-strat-tab-pwd',
      panelId: 'sys-strat-panel',
    },
    {
      value: 'login-methods',
      label: <span className="tab-inline"><LogIn size={15} aria-hidden="true" />登录方式</span>,
      id: 'sys-strat-tab-methods',
      panelId: 'sys-strat-panel',
    },
  ]

  const strengthSummaryParts: string[] = []
  const effectiveMinLen = pwdDraft.strengthLimitEnabled && pwdDraft.minLengthEnabled ? Math.max(8, pwdDraft.minLength) : 8
  strengthSummaryParts.push(`至少 ${effectiveMinLen} 位`)
  if (pwdDraft.strengthLimitEnabled) {
    if (pwdDraft.requireDigit) strengthSummaryParts.push('数字')
    if (pwdDraft.requireLowercase) strengthSummaryParts.push('小写字母')
    if (pwdDraft.requireUppercase) strengthSummaryParts.push('大写字母')
    if (pwdDraft.requireSymbol) strengthSummaryParts.push('特殊字符')
  }

  const navEntries: ReadonlyArray<{ value: SystemStrategyTabId; text: string; Icon: typeof ShieldCheck }> = [
    { value: 'system-strategy', text: '登录策略', Icon: ShieldCheck },
    { value: 'password-policy', text: '密码策略', Icon: KeyRound },
    { value: 'login-methods', text: '登录方式', Icon: LogIn },
  ]
  const treeKw = treeQuery.trim().toLocaleLowerCase()
  const visibleEntries = navEntries.filter(item => !treeKw || item.text.toLocaleLowerCase().includes(treeKw))
  const activeEntry = navEntries.find(item => item.value === tab) ?? navEntries[0]!

  const conflict = error.includes('已被其他管理员修改')

  return (
    <section className="jx-content-wrapper vertical integration-page system-strategy-page" id="sys-strat-panel">
      <h1 className="jx-visually-hidden">系统策略</h1>
      <div className="jx-directory-split jx-plugin-jnpf-split">
        {!leftHidden && (
          <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="系统策略分类">
            <header className="jx-tree-header">
              <strong>策略分类</strong>
              <button
                type="button"
                className="jx-tree-header-btn"
                aria-label="隐藏左侧分类"
                title="隐藏左侧策略分类"
                onClick={() => setLeftHidden(true)}
              >
                <AlignJustify size={15} />
              </button>
            </header>
            <div className="jx-plugin-tree-search">
              <input
                type="search"
                aria-label="搜索策略分类"
                placeholder="请输入关键词"
                value={treeQuery}
                onChange={e => setTreeQuery(e.target.value)}
              />
              <Search size={14} aria-hidden />
            </div>
            <div role="tablist" aria-label="系统策略分组" className="jx-group-items jx-plugin-tree-list">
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
                    title="展开左侧策略分类"
                    onClick={() => setLeftHidden(false)}
                  >
                    <PanelLeftOpen size={15} />
                    <span>分类</span>
                  </button>
                  <SegmentedTabs size="sm" label="系统策略分组" items={tabItems} value={tab} onChange={onTabChange} />
                </>
              )}
              {!leftHidden && <strong className="jx-inline-entity-heading">{activeEntry.text}</strong>}
              <Tag tone="info">
                {tab === 'password-policy'
                  ? `密码至少 ${pwdDraft.strengthLimitEnabled && pwdDraft.minLengthEnabled && Number.isFinite(pwdDraft.minLength) ? Math.max(8, pwdDraft.minLength) : 8} 位`
                  : tab === 'login-methods'
                    ? `可用方式 · 管理端 ${loginMethods.methods.filter(m => m.web && m.available).length} 种 · 客户端 ${loginMethods.methods.filter(m => m.desktop && m.available).length} 种`
                    : loginDraft.singleLoginMode === 'single' ? '单一登录互踢' : `多端同时在线（上限 ${loginDraft.maxConcurrentSessions}）`}
              </Tag>
            </div>
            <div className="jx-tools">
              {onNavigateParams && (
                <Button size="sm" variant="outline" disabled={busy} onClick={onNavigateParams} icon={<SlidersHorizontal size={14} />}>
                  前往系统参数
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void reloadAll()} icon={<RefreshCw size={14} />}>
                刷新
              </Button>
            </div>
          </div>

          <div className="jx-plugin-catalog-scroll jx-settings-scroll">
            {tab !== 'login-methods' && error && (
              <Notice tone="danger" role="alert">
                <CircleAlert aria-hidden="true" />
                <NoticeDescription>
                  {error}
                  {conflict && <> <Button size="sm" variant="outline" disabled={busy} onClick={() => void reloadAll()}>刷新最新策略</Button></>}
                </NoticeDescription>
              </Notice>
            )}
            {tab !== 'login-methods' && notice && (
              <Notice tone="neutral" role="status">
                <CheckCircle2 aria-hidden="true" />
                <NoticeDescription>{notice}</NoticeDescription>
              </Notice>
            )}

      {tab === 'system-strategy' && (
        <>
          <div className="enterprise-forms">
            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>会话并发与超时登出</h2>
                  <p>控制同一账号在多设备登录时的会话保留方式，以及登录会话的有效存活时长。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="sys-field-block">
                  <span className="sys-field-title">登录并发方式</span>
                  <div className="sys-choice-cards is-two" role="radiogroup" aria-label="登录并发方式">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={loginDraft.singleLoginMode === 'single'}
                      disabled={busy}
                      className={'sys-choice-card' + (loginDraft.singleLoginMode === 'single' ? ' is-selected' : '')}
                      onClick={() => updateLogin('singleLoginMode', 'single')}
                    >
                      <strong>单一登录</strong>
                      <small>同一终端类型上后登录的账号自动将先登录会话踢出下线，适合高密级合规场景。</small>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={loginDraft.singleLoginMode === 'concurrent'}
                      disabled={busy}
                      className={'sys-choice-card' + (loginDraft.singleLoginMode === 'concurrent' ? ' is-selected' : '')}
                      onClick={() => updateLogin('singleLoginMode', 'concurrent')}
                    >
                      <strong>同时登录</strong>
                      <small>允许同一账号在多台设备或多个浏览器同时在线，超出并发上限时淘汰最早会话。</small>
                    </button>
                  </div>
                </div>

                <div className="field-grid">
                  <StrategyNumberField
                    label="超时登出"
                    unit="分钟"
                    min={5}
                    max={43200}
                    disabled={busy}
                    value={loginDraft.sessionTimeoutMinutes}
                    onChange={v => updateLogin('sessionTimeoutMinutes', v)}
                    hint="会话超过该有效时长后自动退出登录（例如 480 分钟即 8 小时）。"
                    error={loginInvalid.sessionTimeoutMinutes}
                  />
                  <StrategyNumberField
                    label="最大并发在线会话数"
                    unit="个"
                    min={1}
                    max={100}
                    disabled={busy}
                    value={loginDraft.maxConcurrentSessions}
                    onChange={v => updateLogin('maxConcurrentSessions', v)}
                    hint={loginDraft.singleLoginMode === 'single'
                      ? '跨终端类型（如网页端 + 桌面端）合计可保留的会话上限。'
                      : '同一账号跨设备允许同时在线的会话总数上限。'}
                    error={loginInvalid.maxConcurrentSessions}
                  />
                </div>
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2 className="panel-title-inline"><ShieldAlert size={18} aria-hidden="true" />防暴力破解与登录验证码</h2>
                  <p>限制连续输错密码次数，配置账号锁定或退避延时冷却策略，并按需开启图形验证码。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="field-grid">
                  <StrategyNumberField
                    label="密码错误次数"
                    unit="次"
                    min={0}
                    max={100}
                    disabled={busy}
                    value={loginDraft.maxFailedAttempts}
                    onChange={v => updateLogin('maxFailedAttempts', v)}
                    hint="连续输错密码达到该次数后触发保护；设为 0 表示不启用错误锁定（启用时至少 3 次）。"
                    error={loginInvalid.maxFailedAttempts}
                  />
                  {loginDraft.maxFailedAttempts >= 3 && (
                    <StrategyNumberField
                      label={loginDraft.lockoutMode === 'delay' ? '延迟时间' : '锁定时长'}
                      unit="分钟"
                      min={1}
                      max={1440}
                      disabled={busy}
                      value={loginDraft.lockoutMinutes}
                      onChange={v => updateLogin('lockoutMinutes', v)}
                      hint={loginDraft.lockoutMode === 'delay'
                        ? '达到错误阈值后的起始冷却等待时间，继续输错将按倍数递增。'
                        : '账号触发锁定后的自动解锁等待时长。'}
                      error={loginInvalid.lockoutMinutes}
                    />
                  )}
                </div>

                {loginDraft.maxFailedAttempts >= 3 && (
                  <div className="sys-field-block">
                    <span className="sys-field-title">密码超限处置方式</span>
                    <div className="sys-choice-cards is-two" role="radiogroup" aria-label="密码超限处置方式">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={loginDraft.lockoutMode === 'lock'}
                        disabled={busy}
                        className={'sys-choice-card' + (loginDraft.lockoutMode === 'lock' ? ' is-selected' : '')}
                        onClick={() => updateLogin('lockoutMode', 'lock')}
                      >
                        <strong>账号锁定</strong>
                        <small>在锁定时长内暂停该账号的密码核验，到期自动恢复。</small>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={loginDraft.lockoutMode === 'delay'}
                        disabled={busy}
                        className={'sys-choice-card' + (loginDraft.lockoutMode === 'delay' ? ' is-selected' : '')}
                        onClick={() => updateLogin('lockoutMode', 'delay')}
                      >
                        <strong>延时登录</strong>
                        <small>达到阈值后按延迟时间退避冷却，冷却期结束后方可再次尝试。</small>
                      </button>
                    </div>
                  </div>
                )}

                <div className="settings-switch">
                  <Switch
                    checked={loginDraft.enableCaptcha}
                    disabled={busy}
                    onChange={on => updateLogin('enableCaptcha', on)}
                    label="启用登录验证码"
                  />
                  <div>
                    <strong>登录图形验证码</strong>
                    <p>开启后，密码登录流程将校验图形验证码，拦截自动化撞库与批量口令爆破请求。</p>
                  </div>
                </div>

                {loginDraft.enableCaptcha && (
                  <div className="field-grid">
                    <div className="sys-field-block">
                      <span className="sys-field-title">验证码触发时机</span>
                      <div className="sys-pill-group" role="radiogroup" aria-label="验证码触发时机">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={loginDraft.captchaTrigger === 'after_failures'}
                          disabled={busy}
                          className={'sys-option-pill' + (loginDraft.captchaTrigger === 'after_failures' ? ' is-selected' : '')}
                          onClick={() => updateLogin('captchaTrigger', 'after_failures')}
                        >
                          连续输错后触发
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={loginDraft.captchaTrigger === 'always'}
                          disabled={busy}
                          className={'sys-option-pill' + (loginDraft.captchaTrigger === 'always' ? ' is-selected' : '')}
                          onClick={() => updateLogin('captchaTrigger', 'always')}
                        >
                          每次登录均要求
                        </button>
                      </div>
                    </div>
                    <StrategyNumberField
                      label="验证码位数"
                      unit="位"
                      min={3}
                      max={6}
                      disabled={busy}
                      value={loginDraft.captchaLength}
                      onChange={v => updateLogin('captchaLength', v)}
                      hint="图形验证码字符长度（3–6 位）。"
                      error={loginInvalid.captchaLength}
                    />
                  </div>
                )}
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>登录安全提示与 IP 白名单验证</h2>
                  <p>配置登录成功后的上次访问提醒，以及限制允许登录平台的来源 IP 与内网网段。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="settings-switch">
                  <Switch
                    checked={loginDraft.lastLoginPromptEnabled}
                    disabled={busy}
                    onChange={on => updateLogin('lastLoginPromptEnabled', on)}
                    label="开启登录提示语"
                  />
                  <div>
                    <strong>登录提示语（上次登录信息提示）</strong>
                    <p>开启后，用户登录进入系统时展示上一次登录的时间、访问终端与来源 IP，便于及时察觉异常登录。</p>
                  </div>
                </div>

                {loginDraft.lastLoginPromptEnabled && (
                  <div className="sys-last-login-card" role="region" aria-label="上次登录信息提示预览">
                    <div className="sys-last-login-head">
                      <strong>上次登录信息提示</strong>
                      <Tag tone="info">提示卡片示意</Tag>
                    </div>
                    <dl className="sys-last-login-grid">
                      <div><dt>时间</dt><dd>2026-12-09 18:30</dd></div>
                      <div><dt>入口</dt><dd>企业内网 · 管理控制台</dd></div>
                      <div><dt>IP</dt><dd>192.168.10.24</dd></div>
                    </dl>
                  </div>
                )}

                <div className="settings-switch">
                  <Switch
                    checked={loginDraft.ipWhitelistEnabled}
                    disabled={busy}
                    onChange={on => updateLogin('ipWhitelistEnabled', on)}
                    label="启用白名单验证"
                  />
                  <div>
                    <strong>白名单验证（来源 IP 限制）</strong>
                    <p>开启后仅允许下方白名单中的 IPv4 / IPv6 地址或 CIDR 网段发起账号登录（本机回环地址默认放行）。</p>
                  </div>
                </div>

                {loginDraft.ipWhitelistEnabled && (
                  <Field data-invalid={loginInvalid.ipWhitelistText ? true : undefined}>
                    <FieldLabel htmlFor={whitelistId}>白名单设置（允许访问的 IP / 网段） *</FieldLabel>
                    <textarea
                      id={whitelistId}
                      className="enterprise-textarea"
                      rows={3}
                      disabled={busy}
                      value={loginDraft.ipWhitelistText}
                      placeholder="多个 IP 或 CIDR 网段用英文逗号或换行分隔，例如：192.168.1.10, 10.0.0.0/8"
                      aria-invalid={loginInvalid.ipWhitelistText ? true : undefined}
                      onChange={e => updateLogin('ipWhitelistText', e.target.value)}
                    />
                    <FieldDescription>支持单个 IP（如 192.168.0.1）与子网掩码段（如 192.168.0.0/24）。</FieldDescription>
                    <FieldError>{loginInvalid.ipWhitelistText}</FieldError>
                    {parsedIps.length > 0 && (
                      <div className="domain-chip-list" aria-label="已识别的 IP 白名单">
                        {parsedIps.map(ip => (
                          <Tag key={ip} tone={isValidIpOrCidr(ip) ? 'info' : 'danger'}>{ip}</Tag>
                        ))}
                      </div>
                    )}
                  </Field>
                )}
              </div>
            </section>
          </div>

          <footer className="settings-footer" aria-label="页面保存操作栏">
            <span className="settings-footer-status" data-dirty={loginDirty || undefined}>
              {loginDirty ? '有未保存的修改' : '修改上方任意登录策略后可直接在此保存'}
            </span>
            <Button
              variant="outline"
              disabled={busy || !loginDirty}
              onClick={() => { setLoginDraft(toLoginDraft(systemSettings.loginPolicy)); setLoginInvalid({}); setError(''); setNotice('') }}
            >
              放弃修改
            </Button>
            <Button variant="primary" disabled={busy || !loginDirty} onClick={() => void saveLoginPolicy()}>
              {busy ? '正在保存…' : '保存登录策略'}
            </Button>
          </footer>
        </>
      )}

      {tab === 'password-policy' && (
        <>
          <div className="enterprise-forms">
            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2 className="panel-title-inline"><Lock size={18} aria-hidden="true" />密码复杂度与强度限制</h2>
                  <p>定义员工与管理员设置或修改密码时的长度与字符组合要求，服务端在注册、改密与重置时强制核验。</p>
                </div>
                <Tag tone={pwdDraft.strengthLimitEnabled ? 'success' : 'neutral'}>
                  {strengthSummaryParts.join(' + ')}
                </Tag>
              </div>
              <div className="settings-body">
                <div className="settings-switch">
                  <Switch
                    checked={pwdDraft.strengthLimitEnabled}
                    disabled={busy}
                    onChange={on => updatePwd('strengthLimitEnabled', on)}
                    label="启用密码强度限制"
                  />
                  <div>
                    <strong>密码强度限制</strong>
                    <p>开启后可自定义最小长度与必须包含的字符种类；关闭时仅保留平台最低 8 位长度安全基线。</p>
                  </div>
                </div>

                {pwdDraft.strengthLimitEnabled && (
                  <div className="sys-strength-box" role="group" aria-label="密码强度规则项">
                    <div className="sys-strength-min-row">
                      <label className="sys-check-item">
                        <input
                          type="checkbox"
                          checked={pwdDraft.minLengthEnabled}
                          disabled={busy}
                          onChange={e => updatePwd('minLengthEnabled', e.target.checked)}
                        />
                        <span>最小长度限制</span>
                      </label>
                      <div className="sys-inline-number">
                        <FormInput
                          id={minLenInputId}
                          aria-label="密码最小长度位数"
                          type="number"
                          min={8}
                          max={128}
                          disabled={busy || !pwdDraft.minLengthEnabled}
                          value={minLenRaw}
                          addonAfter="位（最低 8 位）"
                          onChange={(e: ChangeEvent<HTMLInputElement>) => {
                            const nextText = e.target.value
                            setMinLenRaw(nextText)
                            const trimmed = nextText.trim()
                            const parsed = trimmed ? Number(trimmed) : Number.NaN
                            updatePwd('minLength', Number.isFinite(parsed) ? parsed : Number.NaN)
                          }}
                        />
                      </div>
                    </div>
                    {pwdInvalid.minLength && <p className="enterprise-inline-error" role="alert">{pwdInvalid.minLength}</p>}

                    <div className="sys-check-grid">
                      <label className="sys-check-item">
                        <input
                          type="checkbox"
                          checked={pwdDraft.requireDigit}
                          disabled={busy}
                          onChange={e => updatePwd('requireDigit', e.target.checked)}
                        />
                        <span>包含数字（0–9）</span>
                      </label>
                      <label className="sys-check-item">
                        <input
                          type="checkbox"
                          checked={pwdDraft.requireLowercase}
                          disabled={busy}
                          onChange={e => updatePwd('requireLowercase', e.target.checked)}
                        />
                        <span>包含小写字母（a–z）</span>
                      </label>
                      <label className="sys-check-item">
                        <input
                          type="checkbox"
                          checked={pwdDraft.requireUppercase}
                          disabled={busy}
                          onChange={e => updatePwd('requireUppercase', e.target.checked)}
                        />
                        <span>包含大写字母（A–Z）</span>
                      </label>
                      <label className="sys-check-item">
                        <input
                          type="checkbox"
                          checked={pwdDraft.requireSymbol}
                          disabled={busy}
                          onChange={e => updatePwd('requireSymbol', e.target.checked)}
                        />
                        <span>包含特殊字符（如 !@#$%_-）</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>密码定期更新与历史密码防复用</h2>
                  <p>控制密码过期更换周期、到期前提醒天数以及禁止重复使用近期旧密码的个数。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="settings-switch">
                  <Switch
                    checked={pwdDraft.periodicUpdateEnabled}
                    disabled={busy}
                    onChange={on => updatePwd('periodicUpdateEnabled', on)}
                    label="启用密码定期更新"
                  />
                  <div>
                    <strong>密码定期更新</strong>
                    <p>开启后，密码使用时间超过更新周期的账号在下次密码登录时须先更换新密码。</p>
                  </div>
                </div>

                {pwdDraft.periodicUpdateEnabled && (
                  <div className="field-grid">
                    <StrategyNumberField
                      label="更新周期"
                      unit="天"
                      min={1}
                      max={365}
                      disabled={busy}
                      value={pwdDraft.updateCycleDays}
                      onChange={v => updatePwd('updateCycleDays', v)}
                      hint="密码有效期天数（例如 90 天）。"
                      error={pwdInvalid.updateCycleDays}
                    />
                    <StrategyNumberField
                      label="提前提醒"
                      unit="天提醒更新"
                      min={1}
                      max={90}
                      disabled={busy}
                      value={pwdDraft.remindAdvanceDays}
                      onChange={v => updatePwd('remindAdvanceDays', v)}
                      hint="在密码到期前提前发送更新提醒的天数。"
                      error={pwdInvalid.remindAdvanceDays}
                    />
                  </div>
                )}

                <div className="settings-switch">
                  <Switch
                    checked={pwdDraft.disallowOldPasswords}
                    disabled={busy}
                    onChange={on => updatePwd('disallowOldPasswords', on)}
                    label="禁用旧密码"
                  />
                  <div>
                    <strong>禁用旧密码</strong>
                    <p>防止用户反复修改回相同的历史密码；服务端基于 Argon2id 历史摘要逐条比对，不保存明文。</p>
                  </div>
                </div>

                {pwdDraft.disallowOldPasswords && (
                  <div className="sys-narrow-field">
                    <StrategyNumberField
                      label="禁用个数"
                      min={1}
                      max={24}
                      disabled={busy}
                      value={pwdDraft.oldPasswordCount}
                      onChange={v => updatePwd('oldPasswordCount', v)}
                      hint="禁止重复使用最近设置过的密码。"
                      error={pwdInvalid.oldPasswordCount}
                    />
                  </div>
                )}
              </div>
            </section>

            <section className="integration-panel">
              <div className="section-heading">
                <div>
                  <h2>初始密码与新用户默认密码</h2>
                  <p>设置管理员新建或批量导入成员时的初始默认密码，以及首次使用初始密码登录时的改密引导规则。</p>
                </div>
              </div>
              <div className="settings-body">
                <div className="settings-switch">
                  <Switch
                    checked={pwdDraft.forceChangeInitialPassword}
                    disabled={busy}
                    onChange={on => updatePwd('forceChangeInitialPassword', on)}
                    label="修改初始密码提醒"
                  />
                  <div>
                    <strong>修改初始密码提醒（首次登录强制改密）</strong>
                    <p>开启后，使用初始密码首次登录的新成员必须立即设置个人新密码后方可进入工作空间。</p>
                  </div>
                </div>

                <div className="sys-narrow-field">
                  <Field data-invalid={pwdInvalid.newUserDefaultPassword ? true : undefined}>
                    <FieldLabel htmlFor={defaultPwdId}>新用户默认密码 *</FieldLabel>
                    <PasswordInput
                      id={defaultPwdId}
                      value={pwdDraft.newUserDefaultPassword}
                      disabled={busy}
                      autoComplete="new-password"
                      visible={defaultPwdVisible}
                      onVisibleChange={setDefaultPwdVisible}
                      showLabel="显示新用户默认密码"
                      capsLockLabel="大写锁定已打开"
                      placeholder="请输入符合强度规则的默认密码"
                      aria-invalid={pwdInvalid.newUserDefaultPassword ? true : undefined}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => updatePwd('newUserDefaultPassword', e.target.value)}
                    />
                    <FieldDescription>修改后，新的默认密码仅对后续新建的用户有效，且须符合上方已开启的密码强度规则。</FieldDescription>
                    <FieldError>{pwdInvalid.newUserDefaultPassword}</FieldError>
                  </Field>
                </div>
              </div>
            </section>
          </div>

          <footer className="settings-footer" aria-label="页面保存操作栏">
            <span className="settings-footer-status" data-dirty={pwdDirty || undefined}>
              {pwdDirty ? '有未保存的修改' : '修改上方任意密码策略后可直接在此保存'}
            </span>
            <Button
              variant="outline"
              disabled={busy || !pwdDirty}
              onClick={() => {
                setPwdDraft({ ...systemSettings.passwordPolicy })
                setMinLenRaw(String(systemSettings.passwordPolicy.minLength))
                setPwdInvalid({})
                setError('')
                setNotice('')
              }}
            >
              放弃修改
            </Button>
            <Button variant="primary" disabled={busy || !pwdDirty} onClick={() => void savePasswordPolicy()}>
              {busy ? '正在保存…' : '保存密码策略'}
            </Button>
          </footer>
        </>
      )}

      {tab === 'login-methods' && (
        <LoginMethodsSettings
          embedded
          api={api}
          data={loginMethods}
          enterprise={enterprise}
          onChange={onLoginMethodsChange}
          onAccessError={onAccessError}
          onNavigateDelivery={onNavigateDelivery}
          onNavigateApps={onNavigateApps}
        />
      )}
          </div>
        </div>
      </div>
    </section>
  )
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; systemSettings: SystemSettings; loginMethods: LoginMethodSettings; enterprise: EnterpriseProfile | null }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createSystemStrategyRoute(api: IntegrationsApi) {
  return function SystemStrategyRoute({ route, navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    const tab: SystemStrategyTabId =
      route === 'password-policy' ? 'password-policy'
        : route === 'login-methods' ? 'login-methods'
          : 'system-strategy'

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void Promise.all([
        api.loginMethods(abort.signal),
        api.systemSettings
          ? api.systemSettings(abort.signal).catch(err => (err instanceof RequestError || isRequestAborted(err) ? Promise.reject(err) : defaultSystemSettings))
          : Promise.resolve(defaultSystemSettings),
        api.enterprise ? api.enterprise(abort.signal).catch(() => null) : Promise.resolve(null),
      ]).then(
        ([loginMethods, systemSettings, enterprise]) => {
          if (!abort.signal.aborted) {
            setState({ mode: 'ready', systemSettings, loginMethods, enterprise })
          }
        },
        error => {
          if (isRequestAborted(error, abort.signal)) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: loginMethodsError(error) })
        },
      )
      return () => abort.abort()
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return (
        <SystemStrategyPage
          api={api}
          tab={tab}
          systemSettings={state.systemSettings}
          loginMethods={state.loginMethods}
          enterprise={state.enterprise}
          onTabChange={next => navigate(next)}
          onNavigateParams={() => navigate('system-params')}
          onNavigateDelivery={deliveryTab => navigate(deliveryTab)}
          onNavigateApps={() => navigate('auth-apps')}
          onSystemSettingsChange={systemSettings => setState(prev => (prev.mode === 'ready' ? { ...prev, systemSettings } : prev))}
          onLoginMethodsChange={loginMethods => setState(prev => (prev.mode === 'ready' ? { ...prev, loginMethods } : prev))}
          onAccessError={error => {
            onAccessError(error)
            if (error instanceof RequestError && error.status === 403) {
              setState({ mode: 'forbidden', error: loginMethodsError(error) })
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
