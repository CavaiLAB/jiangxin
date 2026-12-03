import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Boxes, Building2, Fingerprint, Globe, Workflow } from 'lucide-react'
import logoUrl from '../../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import workcellUrl from '../assets/workcell.webp'
import { useI18n } from '../i18n/i18n.tsx'

const features = [
  { name: 'brand.models', detail: 'brand.modelsDetail', icon: Boxes },
  { name: 'brand.workspace', detail: 'brand.workspaceDetail', icon: Workflow },
  { name: 'brand.tenants', detail: 'brand.tenantsDetail', icon: Building2 },
  { name: 'brand.identity', detail: 'brand.identityDetail', icon: Fingerprint },
] as const

type LayoutWidth = 'form' | 'wide' | 'focused'

/**
 * 认证页的外壳。compact 是紧凑排版（授权请求带 display=popup，客户端登录窗口里用）：整页透明、没有页头、品牌栏和
 * 语言切换，只有一张居中的卡片；卡片里不放关闭按钮，关闭由客户端在窗口顶部提供。
 */
export function AuthLayout({ children, width = 'form', compact = false }: { children: ReactNode; width?: LayoutWidth; compact?: boolean }) {
  return compact ? <CompactShell width={width}>{children}</CompactShell> : <PageShell width={width}>{children}</PageShell>
}

/**
 * 紧凑排版：html 上挂 jx-compact，html 与 body 透明，客户端在底下画背景。卡片 400 宽，在视口里水平垂直居中；
 * 视口比卡片矮时整页滚动。登录用的卡片有最小高度，换登录方式时卡片不跳；选择工作空间、确认登录的卡片随内容高矮。
 */
function CompactShell({ children, width }: { children: ReactNode; width: LayoutWidth }) {
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.add('jx-compact')
    return () => root.classList.remove('jx-compact')
  }, [])
  return (
    <div className="jx-compact-shell">
      <main className={'jx-compact-card' + (width === 'form' ? ' jx-compact-login' : '')}>{children}</main>
    </div>
  )
}

function PageShell({ children, width }: { children: ReactNode; width: LayoutWidth }) {
  const { t, locale, setLocale } = useI18n()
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
    <h1 ref={ref} id={id} tabIndex={-1} className="jx-view-heading">
      {children}
    </h1>
  )
}
