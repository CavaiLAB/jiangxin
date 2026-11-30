import { useId, type ReactNode } from 'react'
import clsx from 'clsx'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import { Spinner } from '@jx/ui-kit'
import type { WorkspaceChoice } from '../lib/api.ts'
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
export function TenantChooser({ choices, busyKey, error, onChoose, actions, focusHeading = true }: {
  choices: readonly WorkspaceChoice[]
  busyKey: string | null
  error: string | null
  onChoose: (choice: WorkspaceChoice) => void
  actions: ReactNode
  focusHeading?: boolean
}) {
  const { t } = useI18n()
  const id = useId()
  const companies = choices.filter(choice => !choice.platform).length
  const description = choices.some(choice => choice.platform) ? t('select.descriptionWithPlatform', { count: companies }) : t('select.description')
  const busyChoice = choices.find(choice => choice.key === busyKey)
  const nameOf = (choice: WorkspaceChoice) => (choice.platform ? t('select.platformName') : choice.tenantName ?? choice.tenantCode ?? choice.tenantId ?? '')
  return (
    <section aria-labelledby={`${id}-heading`} className="jx-stack-lg">
      <div className="jx-stack-sm">
        <ViewHeading id={`${id}-heading`} focusOnMount={focusHeading}>{t('select.heading')}</ViewHeading>
        <p className="jx-muted-copy jx-small-copy">{description}</p>
      </div>
      {error && <ErrorAlert message={error} />}
      <ul className="jx-tenant-list">
        {choices.map((choice, index) => {
          const name = nameOf(choice)
          const metaId = `${id}-meta-${index}`
          const busy = choice.key === busyKey
          return (
            <li key={choice.key} className="jx-tenant-card">
              <span
                aria-hidden="true"
                className={clsx('jx-tenant-avatar', choice.platform && 'jx-tenant-avatar-platform')}
              >
                {choice.platform ? <ShieldCheck size={20} /> : Array.from(name.trim())[0] ?? '?'}
              </span>
              <span className="jx-tenant-body">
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
                <span id={metaId} className="jx-tenant-meta">
                  {choice.platform ? t('select.platformMeta') : (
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
      <div className="jx-actions-row">{actions}</div>
    </section>
  )
}
