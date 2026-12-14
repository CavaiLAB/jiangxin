import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CircleHelp } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AuthTermsLinks, AuthWorkspaceChoice } from '@jx/platform/contracts'
import { Spinner } from '@jx/ui-kit'
import { ViewHeading } from './auth-layout.tsx'
import { ErrorAlert } from './feedback.tsx'
import { hasTerms, resolveTerms, TermsLinksText } from './terms.tsx'

const LAST_WORKSPACE_KEY = 'jx:console:last-workspace'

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

function choiceLabel(choice: AuthWorkspaceChoice): string {
  if (choice.platform) {
    const name = choice.displayName?.trim() || '平台超级管理员'
    return `${name} (ID:platform)`
  }
  const org = choice.tenantName?.trim() || choice.tenantCode?.trim() || '企业工作空间'
  const suffix = choice.tenantCode ? `编码:${choice.tenantCode}` : choice.tenantId ? `ID:${choice.tenantId.slice(0, 8)}` : ''
  return suffix ? `${org} (${suffix})` : org
}

function choiceRoleTag(choice: AuthWorkspaceChoice): string {
  if (choice.platform) return '平台超级管理员'
  return choice.tenantAdmin ? '企业管理员' : '企业成员'
}

export function ConsoleWorkspacePicker<Choice extends AuthWorkspaceChoice = AuthWorkspaceChoice>({
  choices,
  currentChoiceKey = null,
  busy,
  error,
  terms,
  submitLabel = '登录',
  onConfirm,
  secondaryAction,
}: {
  choices: readonly Choice[]
  currentChoiceKey?: string | null
  busy: boolean
  error: string | null
  terms?: AuthTermsLinks | null
  submitLabel?: string
  onConfirm(choice: Choice): void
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

  function handleConfirm(target: Choice | null) {
    if (!target || busy) return
    rememberRecentWorkspace(target.key)
    onConfirm(target)
  }

  function renderCard(choice: Choice) {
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
