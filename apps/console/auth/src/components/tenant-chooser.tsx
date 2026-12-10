import { useId, type ReactNode } from 'react'
import clsx from 'clsx'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Spinner } from '@jx/ui-kit'
import { onlyPendingWorkspaces, type WorkspaceChoice } from '../lib/api.ts'
import { useI18n } from '../i18n/i18n.tsx'
import { ViewHeading } from './auth-layout.tsx'
import { ErrorAlert } from './feedback.tsx'

/**
 * 选择工作空间：一家企业（或平台身份）一张卡片，整张卡片都能点。
 *
 *   - 卡片里的按钮只包企业名，按钮的可访问名称就是企业名；租户代码和角色在按钮外面，经 aria-describedby 念出来；
 *     按钮的 ::after 铺满卡片承接点击；
 *   - 点了一张以后，这张卡片右边换成转圈，别的卡片不能再点（不把它们调淡，调淡了字的对比度不够），读屏念「正在进入 某某」；
 *   - 列表的顺序照身份服务给的。
 */
export function TenantChooser({ choices, busyKey, error, onChoose, actions, onRecheck, onSwitchAccount, focusHeading = true }: {
  choices: readonly WorkspaceChoice[]
  busyKey: string | null
  error: string | null
  onChoose: (choice: WorkspaceChoice) => void
  actions: ReactNode
  onRecheck: () => void
  onSwitchAccount: () => void
  focusHeading?: boolean
}) {
  const { t, locale } = useI18n()
  const id = useId()
  const pending = choices.filter(choice => choice.pending).length
  const onlyPending = onlyPendingWorkspaces(choices)
  const companies = choices.filter(choice => !choice.platform && !choice.pending).length
  const description = onlyPending ? t('select.pendingDescription')
    : pending > 0 ? t('select.descriptionWithPending', { active: companies, pending })
    : choices.some(choice => choice.platform) ? t('select.descriptionWithPlatform', { count: companies }) : t('select.description')
  const busyChoice = choices.find(choice => choice.key === busyKey)
  const nameOf = (choice: WorkspaceChoice) => (choice.platform ? t('select.platformName') : choice.tenantName ?? choice.tenantCode ?? choice.tenantId ?? t('organization.tenant'))
  return (
    <section aria-labelledby={`${id}-heading`} className={clsx('jx-stack-lg', onlyPending && 'jx-pending-workspaces')}>
      <div className="jx-stack-sm">
        <ViewHeading id={`${id}-heading`} focusOnMount={focusHeading}>{t(onlyPending ? 'select.pendingHeading' : 'select.heading')}</ViewHeading>
        <p className="jx-muted-copy jx-small-copy">{description}</p>
      </div>
      {error && <ErrorAlert message={error} />}
      <ul className="jx-tenant-list">
        {choices.map((choice, index) => {
          const name = nameOf(choice)
          if (choice.pending) {
            const submittedAt = choice.submittedAt ? Date.parse(choice.submittedAt) : NaN
            return (
              <li key={choice.key} className="jx-tenant-card jx-tenant-card-pending" aria-disabled="true">
                <span className="jx-tenant-avatar" aria-hidden="true">{Array.from(name.trim())[0] ?? '?'}</span>
                <div className="jx-tenant-body">
                  <div className="jx-tenant-title">
                    <strong>{name}</strong>
                    <span className="jx-org-pill jx-org-pill-warning">{t(onlyPending ? 'select.awaitingAdmin' : 'select.pendingBadge')}</span>
                  </div>
                  {choice.organizationName && <div className="jx-tenant-meta">{t(onlyPending ? 'select.pendingDepartment' : 'select.lockedDepartment', { name: choice.organizationName })}</div>}
                  {onlyPending && choice.positionName && <div className="jx-tenant-meta">{t('select.pendingPosition', { name: choice.positionName })}</div>}
                  {onlyPending && Number.isFinite(submittedAt) && (
                    <div className="jx-tenant-meta"><time dateTime={choice.submittedAt!}>{t('select.submittedAt', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(submittedAt) })}</time></div>
                  )}
                </div>
              </li>
            )
          }
          const metaId = `${id}-meta-${index}`
          const busy = choice.key === busyKey
          const assignment = [choice.organizationName, choice.positionName].filter(Boolean).join(' · ')
          return (
            <li key={choice.key} className="jx-tenant-card">
              <span
                aria-hidden="true"
                className={clsx('jx-tenant-avatar', choice.platform && 'jx-tenant-avatar-platform')}
              >
                {choice.platform ? <ShieldCheck size={20} /> : Array.from(name.trim())[0] ?? '?'}
              </span>
              <span className="jx-tenant-body">
                <span className="jx-tenant-title">
                  <button
                    type="button"
                    aria-describedby={metaId}
                    aria-disabled={busyKey !== null || undefined}
                    onClick={() => {
                      if (busyKey === null) onChoose(choice)
                    }}
                    className="jx-tenant-btn"
                  >
                    {name}
                  </button>
                  {!choice.platform && <span className="jx-org-pill jx-org-pill-success">{t('select.activeBadge')}</span>}
                </span>
                <span id={metaId} className="jx-tenant-meta">
                  {choice.platform ? t('select.platformMeta') : assignment || (
                    <>
                      {choice.tenantCode && <><span className="jx-mono">{choice.tenantCode}</span><span aria-hidden="true"> · </span></>}
                      {t(choice.tenantAdmin ? 'select.roleAdmin' : 'select.roleMember')}
                    </>
                  )}
                </span>
              </span>
              {busy ? <Spinner className="jx-busy-spinner" /> : <ChevronRight aria-hidden="true" size={20} className="jx-tenant-chevron" />}
            </li>
          )
        })}
      </ul>
      <span role="status" className="jx-sr-only">{busyChoice ? t('select.entering', { name: nameOf(busyChoice) }) : ''}</span>
      {onlyPending ? (
        <>
          <p role="status" className="jx-approval-status jx-approval-status-positive"><span aria-hidden="true" />{t('select.pendingStatus')}</p>
          <div className="jx-org-actions">
            <Button variant="primary" onClick={onRecheck}>{t('select.recheck')}</Button>
            <Button variant="outline" onClick={onSwitchAccount}>{t('select.switchAccount')}</Button>
          </div>
        </>
      ) : <div className="jx-actions-row">{actions}</div>}
    </section>
  )
}
