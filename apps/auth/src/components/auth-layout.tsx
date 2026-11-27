import { useEffect, useRef, type ReactNode } from 'react'
import { Globe } from 'lucide-react'
import { cn } from '@jx/ui-kit/standalone'
import logoUrl from '../../../../brand/source/icon-192.png'
import { useI18n } from '../i18n/i18n.tsx'

/**
 * 认证页的版式（设计规范第 5 节「登录」模板，第一版）：
 *
 *   - 宽屏（1024px 起）左右两栏：左边是品牌栏，反色面（深底浅字，深浅两种模式下都是），放 logo、产品名、平台的定位句，
 *     底部是语言切换；右边是表单，一栏宽 400px（选择工作空间 480px），上下居中。
 *   - 窄屏收成顶部一行：logo、产品名，右边是语言切换；定位句不显示；表单占满宽度，两边各留 16px。
 *   - 不放插画、公告和营销文字；品牌栏里唯一的颜色点缀是定位句上方那一小段安全帽黄。
 */
export function AuthLayout({ children, width = 'form' }: { children: ReactNode; width?: 'form' | 'wide' }) {
  const { t } = useI18n()
  return (
    <div className="min-h-dvh bg-background text-foreground lg:grid lg:grid-cols-[minmax(22rem,5fr)_7fr]">
      <header
        className={cn(
          'flex items-center gap-3 border-b border-border px-4 py-3 sm:px-6',
          'lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:justify-between lg:gap-10 lg:border-r lg:border-b-0 lg:border-panel-border lg:bg-panel lg:px-12 lg:py-10 lg:text-panel-foreground',
          // 反色面上的焦点框换成浅色。
          'lg:[--jx-color-focus:var(--jx-color-panel-focus)]'
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none">
          <img src={logoUrl} alt="" width={40} height={40} className="size-8 shrink-0 rounded-md lg:size-10" />
          <span className="truncate text-base font-semibold lg:text-lg">{t('product.name')}</span>
        </div>
        <div className="hidden max-w-md lg:block">
          <div aria-hidden="true" className="mb-6 h-1 w-12 rounded-full bg-signal" />
          <p>
            <span className="block text-3xl font-semibold text-panel-foreground">{t('product.taglineLead')}</span>
            <span className="mt-4 block text-base text-panel-muted">{t('product.taglineRest')}</span>
          </p>
        </div>
        <LanguageSwitch />
      </header>
      <main className="flex px-4 pt-8 pb-12 sm:px-6 lg:min-h-dvh lg:items-center lg:justify-center lg:px-12 lg:py-12">
        <div className={cn('mx-auto w-full', width === 'wide' ? 'max-w-[30rem]' : 'max-w-[25rem]')}>{children}</div>
      </main>
    </div>
  )
}

/** 语言切换：按钮上写另一种语言的名字，用那种语言标注读音。 */
function LanguageSwitch() {
  const { t, locale, setLocale } = useI18n()
  return (
    <button
      type="button"
      lang={t('language.switchToLang')}
      onClick={() => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
      className={cn(
        'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors duration-150 ease-standard hover:bg-accent hover:text-foreground',
        'lg:-ml-2 lg:self-start lg:text-panel-muted lg:hover:bg-transparent lg:hover:text-panel-foreground'
      )}
    >
      <Globe aria-hidden="true" className="size-4" />
      {t('language.switchTo')}
    </button>
  )
}

/** 每个视图的标题：换视图时把焦点移过来，读屏从这里念起。 */
export function ViewHeading({ children, focusOnMount = true, id }: { children: ReactNode; focusOnMount?: boolean; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  // 只在出现时移一次焦点；之后重新渲染不动焦点，免得抢走输入框的焦点。
  useEffect(() => {
    if (focusOnMount) ref.current?.focus({ preventScroll: true })
  }, [focusOnMount])
  return (
    <h1
      ref={ref}
      id={id}
      tabIndex={-1}
      className="text-2xl font-semibold tracking-tight text-foreground outline-none sm:text-3xl"
    >
      {children}
    </h1>
  )
}
