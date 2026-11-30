import { useEffect, useRef, type ReactNode } from 'react'
import { Boxes, Building2, Fingerprint, Globe, Workflow } from 'lucide-react'
import logoUrl from '../../../../../packages/brand-theme/src/client/assets/mark-192.png'
import workcellUrl from '../assets/workcell.webp'
import { useI18n } from '../i18n/i18n.tsx'

const features = [
  { name: 'brand.models', detail: 'brand.modelsDetail', icon: Boxes },
  { name: 'brand.workspace', detail: 'brand.workspaceDetail', icon: Workflow },
  { name: 'brand.tenants', detail: 'brand.tenantsDetail', icon: Building2 },
  { name: 'brand.identity', detail: 'brand.identityDetail', icon: Fingerprint },
] as const

export function AuthLayout({ children, width = 'form' }: { children: ReactNode; width?: 'form' | 'wide' | 'focused' }) {
  const { t, locale, setLocale } = useI18n()
  const tagline = t('product.taglineLead')
  const emphasis = tagline.indexOf('AI')
  return (
    <div className={'jx-auth-shell' + (width === 'form' ? '' : ' jx-focused')}>
      <header className="jx-auth-header">
        <div className="jx-lockup">
          <img src={logoUrl} alt="" width={42} height={42} />
          <span>{t('product.name')}</span>
        </div>
        <button
          type="button"
          className="jx-language"
          lang={t('language.switchToLang')}
          onClick={() => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
        >
          <Globe aria-hidden="true" size={16} />
          {t('language.switchTo')}
        </button>
      </header>
      {width === 'form' && (
        <aside className="jx-brand-panel" aria-label={t('product.name')}>
          <div className="jx-brand-inner">
            <div className="jx-hero">
              <h2>
                {tagline.slice(0, emphasis)}
                <strong>{tagline.slice(emphasis)}</strong>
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
