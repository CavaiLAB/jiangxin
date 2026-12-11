import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CircleHelp, RefreshCw } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { EnterpriseProfile } from '@jx/integrations'
import { Spinner } from '@jx/ui-kit'
import { AuthLayout, ViewHeading } from '../../auth/src/components/auth-layout'
import { BusyLine, ErrorAlert } from '../../auth/src/components/feedback'
import { hasTerms, resolveTerms, TermsLinksText } from '../../auth/src/components/terms'
import { I18nProvider, LOCALE_STORAGE_KEY, useI18n, type Locale } from '../../auth/src/i18n/i18n'
import {
  IdentityApiError,
  type EnterpriseBranding,
  type IdentityApi,
  type LoginTicket,
  type TermsLinks,
  type WorkspaceChoice,
} from '../../auth/src/lib/api'
import { describeError, isAbort } from '../../auth/src/lib/errors'
import type { Session } from './api'

const LAST_WORKSPACE_KEY = 'jx:console:last-workspace'
const DEFAULT_GATEWAY_CLIENT_ID = 'jiangxin-gateway'

function readRecentWorkspace(): string | null {
  try {
    return window.localStorage.getItem(LAST_WORKSPACE_KEY)
  } catch {
    return null
  }
}

export function rememberRecentWorkspace(key: string): void {
  try {
    window.localStorage.setItem(LAST_WORKSPACE_KEY, key)
  } catch {
    // 存储不可用时忽略。
  }
}

function resolveConsoleLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    if (stored === 'zh-CN' || stored === 'en-US') return stored
  } catch {
    // 忽略
  }
  return 'zh-CN'
}

function toBranding(profile: EnterpriseProfile | null | undefined): EnterpriseBranding | null {
  if (!profile?.configured) return null
  return {
    name: profile.name,
    shortName: profile.shortName,
    code: profile.code,
    logoDataUrl: profile.logoDataUrl,
    portalTitle: profile.portalTitle,
    welcomeMessage: profile.welcomeMessage,
  }
}

function choiceLabel(choice: WorkspaceChoice): string {
  if (choice.platform) {
    const name = choice.displayName?.trim() || '平台超级管理员'
    return `${name} (ID:platform)`
  }
  const org = choice.tenantName?.trim() || choice.tenantCode?.trim() || '企业工作空间'
  const suffix = choice.tenantCode ? `编码:${choice.tenantCode}` : choice.tenantId ? `ID:${choice.tenantId.slice(0, 8)}` : ''
  return suffix ? `${org} (${suffix})` : org
}

function choiceRoleTag(choice: WorkspaceChoice): string {
  if (choice.platform) return '平台超级管理员'
  return choice.tenantAdmin ? '企业管理员' : '企业成员'
}

export function ConsoleWorkspacePicker({
  choices,
  currentChoiceKey = null,
  busy,
  error,
  terms,
  submitLabel = '登录',
  onConfirm,
  secondaryAction,
}: {
  choices: readonly WorkspaceChoice[]
  currentChoiceKey?: string | null
  busy: boolean
  error: string | null
  terms?: TermsLinks | null
  submitLabel?: string
  onConfirm(choice: WorkspaceChoice): void
  secondaryAction?: ReactNode
}) {
  const id = useId()
  const recentKey = useMemo(() => readRecentWorkspace() ?? choices[0]?.key ?? null, [choices])
  const defaultSelectedKey = useMemo(() => {
    if (currentChoiceKey && choices.some(c => c.key === currentChoiceKey)) {
      return currentChoiceKey
    }
    if (recentKey && choices.some(c => c.key === recentKey)) {
      return recentKey
    }
    return choices[0]?.key ?? ''
  }, [choices, currentChoiceKey, recentKey])

  const [selectedKey, setSelectedKey] = useState(defaultSelectedKey)
  const [legendOpen, setLegendOpen] = useState(false)

  useEffect(() => {
    if (!choices.some(c => c.key === selectedKey)) {
      setSelectedKey(defaultSelectedKey)
    }
  }, [choices, defaultSelectedKey, selectedKey])

  const platformChoices = useMemo(() => choices.filter(c => c.platform), [choices])
  const tenantChoices = useMemo(() => choices.filter(c => !c.platform), [choices])
  const selectedChoice = choices.find(c => c.key === selectedKey) ?? choices[0] ?? null
  const resolvedTerms = resolveTerms(terms)

  function handleConfirm(target: WorkspaceChoice | null) {
    if (!target || busy) return
    rememberRecentWorkspace(target.key)
    onConfirm(target)
  }

  function renderCard(choice: WorkspaceChoice) {
    const selected = choice.key === selectedKey
    const isCurrent = currentChoiceKey !== null && choice.key === currentChoiceKey
    const isRecent = !isCurrent && recentKey !== null && choice.key === recentKey
    return (
      <li key={choice.key}>
        <button
          type="button"
          className={clsx('workspace-pick-card', selected && 'is-selected')}
          aria-pressed={selected}
          disabled={busy}
          onClick={() => setSelectedKey(choice.key)}
          onDoubleClick={() => handleConfirm(choice)}
        >
          <span className="workspace-pick-title">{choiceLabel(choice)}</span>
          <span className="workspace-pick-tags">
            {isCurrent && <span className="workspace-pick-tag is-recent">当前登录</span>}
            {isRecent && <span className="workspace-pick-tag is-recent">最近登录</span>}
            <span className="workspace-pick-tag is-role">{choiceRoleTag(choice)}</span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="workspace-picker">
      <div className="workspace-picker-head">
        <div className="workspace-picker-title-row">
          <ViewHeading id={`${id}-heading`}>请选择登录空间</ViewHeading>
          <button
            type="button"
            className="workspace-legend-trigger"
            aria-expanded={legendOpen}
            aria-controls={`${id}-legend`}
            onClick={() => setLegendOpen(v => !v)}
          >
            <span>标签说明</span>
            <CircleHelp size={15} aria-hidden="true" />
          </button>
        </div>
        <p className="workspace-picker-subtitle">
          当前登录账号已关联 <span className="workspace-picker-count">{choices.length}</span> 个工作空间或身份，请选择
        </p>
      </div>

      {legendOpen && (
        <div id={`${id}-legend`} className="workspace-legend-box" role="note">
          <div><span className="workspace-pick-tag is-recent">当前登录 / 最近登录</span><span>标识你当前正在使用或上一次进入的工作空间。</span></div>
          <div><span className="workspace-pick-tag is-role">平台超级管理员 / 企业管理员</span><span>标识当前账号在该空间内拥有的管理或成员权限。</span></div>
        </div>
      )}

      {error && <ErrorAlert message={error} />}

      <div className={clsx('workspace-picker-scroll', choices.length >= 3 && 'is-scrollable')}>
        {platformChoices.length > 0 && (
          <div className="workspace-picker-group">
            <h2 className="workspace-picker-group-title">主账号 / 平台管理</h2>
            <ul className="workspace-picker-list">
              {platformChoices.map(renderCard)}
            </ul>
          </div>
        )}
        {tenantChoices.length > 0 && (
          <div className="workspace-picker-group">
            <h2 className="workspace-picker-group-title">所属企业空间</h2>
            <ul className="workspace-picker-list">
              {tenantChoices.map(renderCard)}
            </ul>
          </div>
        )}
      </div>

      {hasTerms(resolvedTerms) && (
        <p className="workspace-picker-terms">
          登录即表示已阅读并同意 <TermsLinksText terms={resolvedTerms} linkClassName="jx-terms-link" />
        </p>
      )}

      <div className="workspace-picker-actions">
        <Button
          variant="primary"
          className="jx-auth-submit workspace-picker-submit"
          disabled={busy || !selectedChoice}
          onClick={() => handleConfirm(selectedChoice)}
        >
          {busy && <Spinner />}
          {submitLabel}
        </Button>
        {secondaryAction && <div className="workspace-picker-secondary">{secondaryAction}</div>}
      </div>
    </section>
  )
}

type SwitchState =
  | { mode: 'loading' }
  | { mode: 'ready'; ticket: LoginTicket; choices: readonly WorkspaceChoice[] }
  | { mode: 'failed'; message: string }

export function ConsoleWorkspaceSwitchGate({
  identityApi,
  session,
  enterprise,
  onSwitched,
  onCancel,
  onSwitchAccount,
  onSessionExpired,
}: {
  identityApi: IdentityApi
  session: Session
  enterprise: EnterpriseProfile | null
  onSwitched(): void
  onCancel(): void
  onSwitchAccount(): void
  onSessionExpired(): void
}) {
  return (
    <I18nProvider initial={resolveConsoleLocale()}>
      <WorkspaceSwitchInner
        identityApi={identityApi}
        session={session}
        enterprise={enterprise}
        onSwitched={onSwitched}
        onCancel={onCancel}
        onSwitchAccount={onSwitchAccount}
        onSessionExpired={onSessionExpired}
      />
    </I18nProvider>
  )
}

function WorkspaceSwitchInner({
  identityApi,
  session,
  enterprise,
  onSwitched,
  onCancel,
  onSwitchAccount,
  onSessionExpired,
}: {
  identityApi: IdentityApi
  session: Session
  enterprise: EnterpriseProfile | null
  onSwitched(): void
  onCancel(): void
  onSwitchAccount(): void
  onSessionExpired(): void
}) {
  const { t } = useI18n()
  const [state, setState] = useState<SwitchState>({ mode: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [stepError, setStepError] = useState<string | null>(null)
  const [terms, setTerms] = useState<TermsLinks | null>(null)
  const [publicBrand, setPublicBrand] = useState<EnterpriseBranding | null>(null)
  const inflight = useRef<AbortController | null>(null)

  useEffect(() => {
    document.title = '切换工作空间 · 匠心管理端'
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void identityApi.loginDirectory(DEFAULT_GATEWAY_CLIENT_ID, controller.signal).then(
      dir => {
        if (controller.signal.aborted) return
        setTerms(dir.terms)
        setPublicBrand(dir.enterprise ?? null)
      },
      () => { /* 目录读取失败时回落默认协议与品牌 */ },
    )
    return () => controller.abort()
  }, [identityApi])

  const loadChoices = useCallback(async (signal: AbortSignal, expiredNotice?: string) => {
    try {
      const outcome = await identityApi.beginSwitch(signal)
      if (signal.aborted) return
      if (outcome.kind === 'select') {
        setState({ mode: 'ready', ticket: outcome.ticket, choices: outcome.choices })
        if (expiredNotice) setStepError(expiredNotice)
      } else if (outcome.kind === 'authenticated') {
        onSwitched()
      }
    } catch (error) {
      if (signal.aborted || isAbort(error)) return
      if (error instanceof IdentityApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      setState({ mode: 'failed', message: '暂时无法读取可切换的工作空间，当前登录会话保持不变。' })
    }
  }, [identityApi, onSessionExpired, onSwitched])

  useEffect(() => {
    const controller = new AbortController()
    setState({ mode: 'loading' })
    setStepError(null)
    void loadChoices(controller.signal)
    return () => controller.abort()
  }, [attempt, loadChoices])

  useEffect(() => () => inflight.current?.abort(), [])

  const currentChoiceKey = session.tenantId && session.membershipId ? session.membershipId : 'platform'

  async function confirmSwitch(ticket: LoginTicket, choice: WorkspaceChoice) {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setBusy(true)
    setStepError(null)
    try {
      const outcome = await identityApi.select({ ticket, membershipId: choice.membershipId }, controller.signal)
      if (controller.signal.aborted) return
      if (outcome.kind === 'authenticated') {
        onSwitched()
        return
      }
      if (outcome.kind === 'select') {
        setState({ mode: 'ready', ticket: outcome.ticket, choices: outcome.choices })
      }
    } catch (error) {
      if (controller.signal.aborted || isAbort(error)) return
      if (error instanceof IdentityApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      if (error instanceof IdentityApiError && error.code === 'LOGIN_TICKET_INVALID') {
        await loadChoices(controller.signal, '选择票据已过期，已为你刷新空间列表，请再次点击登录。')
        return
      }
      setStepError(describeError(error, t))
    } finally {
      if (inflight.current === controller) {
        inflight.current = null
        setBusy(false)
      }
    }
  }

  const brand = toBranding(enterprise) ?? publicBrand

  return (
    <AuthLayout width="wide" brand={brand}>
      {state.mode === 'loading' && <BusyLine message="正在读取关联的工作空间…" />}
      {state.mode === 'failed' && (
        <section className="jx-stack-lg">
          <ViewHeading>切换工作空间</ViewHeading>
          <ErrorAlert message={state.message} />
          <div className="workspace-picker-secondary">
            <Button variant="primary" onClick={() => setAttempt(n => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>
            <Button variant="outline" onClick={onCancel}>取消，返回当前控制台</Button>
          </div>
        </section>
      )}
      {state.mode === 'ready' && (
        <ConsoleWorkspacePicker
          choices={state.choices}
          currentChoiceKey={currentChoiceKey}
          busy={busy}
          error={stepError}
          terms={terms}
          submitLabel="登录"
          onConfirm={choice => void confirmSwitch(state.ticket, choice)}
          secondaryAction={
            <>
              <Button variant="outline" disabled={busy} onClick={onCancel}>取消，返回当前控制台</Button>
              <Button variant="ghost" disabled={busy} onClick={onSwitchAccount}>切换其他账号登录</Button>
            </>
          }
        />
      )}
    </AuthLayout>
  )
}
