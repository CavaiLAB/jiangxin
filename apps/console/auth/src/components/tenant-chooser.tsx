import { useId, type ReactNode } from 'react'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import { cn, Spinner } from '@jx/ui-kit/standalone'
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
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <ViewHeading id={`${id}-heading`} focusOnMount={focusHeading}>{t('select.heading')}</ViewHeading>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {error && <ErrorAlert message={error} />}
      <ul className="flex flex-col gap-2">
        {choices.map((choice, index) => {
          const name = nameOf(choice)
          const metaId = `${id}-meta-${index}`
          const busy = choice.key === busyKey
          return (
            <li
              key={choice.key}
              className={cn(
                'relative flex items-center gap-3.5 rounded-lg border border-border bg-surface px-4 py-3.5 transition-colors duration-150 ease-standard',
                'hover:border-input has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-offset-2 has-[button:focus-visible]:outline-ring'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-md text-base font-semibold',
                  choice.platform ? 'bg-panel text-panel-foreground' : 'border border-border bg-muted text-foreground'
                )}
              >
                {choice.platform ? <ShieldCheck className="size-5" /> : Array.from(name.trim())[0] ?? '?'}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <button
                  type="button"
                  aria-describedby={metaId}
                  aria-disabled={busyKey !== null || undefined}
                  onClick={() => {
                    if (busyKey === null) onChoose(choice)
                  }}
                  className="truncate text-left text-base font-semibold text-foreground outline-none after:absolute after:inset-0 after:cursor-pointer after:rounded-lg after:content-[''] aria-disabled:after:cursor-not-allowed"
                >
                  {name}
                </button>
                <span id={metaId} className="truncate text-sm text-muted-foreground">
                  {choice.platform ? t('select.platformMeta') : (
                    <>
                      {choice.tenantCode && <><span className="font-mono">{choice.tenantCode}</span><span aria-hidden="true"> · </span></>}
                      {t(choice.tenantAdmin ? 'select.roleAdmin' : 'select.roleMember')}
                    </>
                  )}
                </span>
              </span>
              {busy ? <Spinner className="size-5 text-muted-foreground" /> : <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />}
            </li>
          )
        })}
      </ul>
      <span role="status" className="sr-only">{busyChoice ? t('select.entering', { name: nameOf(busyChoice) }) : ''}</span>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </section>
  )
}
