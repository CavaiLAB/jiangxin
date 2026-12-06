import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Boxes, Building2, Fingerprint, Globe, Workflow } from 'lucide-react'
import logoUrl from '../../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import workcellUrl from '../assets/workcell.webp'
import type { CompactLayout } from '../lib/entry.ts'
import { useI18n } from '../i18n/i18n.tsx'

const features = [
  { name: 'brand.models', detail: 'brand.modelsDetail', icon: Boxes },
  { name: 'brand.workspace', detail: 'brand.workspaceDetail', icon: Workflow },
  { name: 'brand.tenants', detail: 'brand.tenantsDetail', icon: Building2 },
  { name: 'brand.identity', detail: 'brand.identityDetail', icon: Fingerprint },
] as const

export type CardLayout = 'web' | Exclude<CompactLayout, false>

type LayoutWidth = 'form' | 'wide' | 'focused'

/** 桌面登录与嵌入式窗口共用卡片，独立浏览器页面自行绘制品牌背景。 */
export function AuthLayout({ children, width = 'form', compact = false }: { children: ReactNode; width?: LayoutWidth; compact?: CardLayout | false }) {
  return compact ? <CompactShell width={width} layout={compact}>{children}</CompactShell> : <PageShell width={width}>{children}</PageShell>
}

/** 品牌行：标志加产品名。 */
export function BrandRow() {
  const { t } = useI18n()
  return (
    <div className="jx-cc-brand">
      <img src={logoUrl} alt="" width={34} height={34} />
      <span>{t('product.name')}</span>
    </div>
  )
}

function LanguageSwitch() {
  const { t, locale, setLocale } = useI18n()
  return (
    <button
      type="button"
      className="jx-language"
      lang={t('language.switchToLang')}
      onClick={() => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
    >
      <Globe aria-hidden="true" size={16} />
      {t('language.switchTo')}
    </button>
  )
}

function CompactShell({ children, width, layout }: { children: ReactNode; width: LayoutWidth; layout: CardLayout }) {
  const { t } = useI18n()
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.add('jx-compact')
    return () => root.classList.remove('jx-compact')
  }, [])
  return (
    <div className="jx-compact-shell" data-layout={layout}>
      {layout !== 'popup' && <LanguageSwitch />}
      <main className={'jx-compact-card' + (width === 'form' ? ' jx-compact-login' : '')}>
        {layout !== 'popup' && <BrandRow />}
        {layout === 'desktop' && <p className="jx-desktop-context">{t('desktop.browserSignIn')}</p>}
        {children}
        {layout === 'desktop' && <p className="jx-desktop-return">{t('desktop.returnHint')}</p>}
      </main>
    </div>
  )
}

function PageShell({ children, width }: { children: ReactNode; width: LayoutWidth }) {
  const { t } = useI18n()
  // 打开时按地址猜过紧凑排版（main.tsx），结果是网页的排版（比如入口无效）就摘掉。
  useLayoutEffect(() => {
    document.documentElement.classList.remove('jx-compact')
  }, [])
  const tagline = t('product.taglineLead')
  const emphasis = tagline.indexOf('AI')
  return (
    <div className={'jx-auth-shell' + (width === 'form' ? '' : ' jx-focused')}>
      <header className="jx-auth-header">
        <div className="jx-lockup">
          <img src={logoUrl} alt="" width={42} height={42} />
          <span>{t('product.name')}</span>
        </div>
        <LanguageSwitch />
      </header>
      {width === 'form' && (
        <aside className="jx-brand-panel" aria-label={t('product.name')}>
          <div className="jx-brand-inner">
            <div className="jx-hero">
              <h2 className={emphasis < 0 ? 'jx-product-heading' : undefined}>
                {emphasis < 0 ? tagline : <>
                  {tagline.slice(0, emphasis)}
                  <strong>{tagline.slice(emphasis)}</strong>
                </>}
              </h2>
              <p>{t('product.taglineRest')}</p>
              <img src={workcellUrl} alt="" width={950} height={761} />
            </div>
            <ul className="jx-feature-grid">
              {features.map(({ name, detail, icon: Icon }) => (
                <li key={name}>
                  <Icon aria-hidden="true" />
                  <h3>{t(name)}</h3>
                  <p>{t(detail)}</p>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      )}
      <main className="jx-auth-main">
        <div className={'jx-auth-content' + (width === 'wide' ? ' jx-wide' : '')}>{children}</div>
      </main>
    </div>
  )
}

/** 换视图时，把焦点移到当前标题。切换语言或输入时保留用户的焦点。 */
export function ViewHeading({
  children,
  focusOnMount = true,
  id,
}: {
  children: ReactNode
  focusOnMount?: boolean
  id?: string
}) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusOnMount) ref.current?.focus({ preventScroll: true })
  }, [focusOnMount])
  return (
    <h1 ref={ref} id={id} tabIndex={-1} className="jx-view-heading">
      {children}
    </h1>
  )
}
