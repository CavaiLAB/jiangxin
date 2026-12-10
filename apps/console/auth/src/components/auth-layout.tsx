import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Boxes, Building2, Fingerprint, Globe, Workflow } from 'lucide-react'
import logoUrl from '../../../../../plugins/brand-theme/src/client/assets/mark-192.png'
import workcellUrl from '../assets/workcell.webp'
import type { EnterpriseBranding } from '../lib/api.ts'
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
export function AuthLayout({
  children, width = 'form', compact = false, brand = null, appName = null,
}: {
  children: ReactNode
  width?: LayoutWidth
  compact?: CardLayout | false
  brand?: EnterpriseBranding | null
  appName?: string | null
}) {
  return compact ? <CompactShell width={width} layout={compact} brand={brand} appName={appName}>{children}</CompactShell> : <PageShell width={width} brand={brand}>{children}</PageShell>
}

/** 在 img-src 'self' 的严格 CSP 下将服务端已核验的企业位图解码绘制到 Canvas；已配置企业但未上传位图时使用企业简称首字徽标，未配置企业时回退默认标志。 */
function BrandMark({ dataUrl, fallbackText, size }: { dataUrl: string | null | undefined; fallbackText?: string | null; size: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)

  useEffect(() => {
    const match = dataUrl ? /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl) : null
    if (!match || typeof createImageBitmap !== 'function') {
      setBitmap(null)
      return
    }
    let cancelled = false
    let active: ImageBitmap | null = null
    try {
      const bytes = Uint8Array.from(atob(match[2]!), c => c.charCodeAt(0))
      const blob = new Blob([bytes], { type: match[1] })
      void createImageBitmap(blob).then(
        decoded => {
          if (cancelled) { decoded.close(); return }
          active = decoded
          setBitmap(decoded)
        },
        () => { if (!cancelled) setBitmap(null) },
      )
    } catch {
      setBitmap(null)
    }
    return () => {
      cancelled = true
      active?.close()
    }
  }, [dataUrl])

  useEffect(() => {
    if (!bitmap || !canvasRef.current) return
    const node = canvasRef.current
    node.width = bitmap.width
    node.height = bitmap.height
    const ctx = node.getContext('2d')
    ctx?.clearRect(0, 0, node.width, node.height)
    ctx?.drawImage(bitmap, 0, 0)
  }, [bitmap])

  if (bitmap) {
    return <canvas ref={canvasRef} width={size} height={size} className="jx-brand-canvas" aria-hidden="true" />
  }
  const initial = Array.from((fallbackText ?? '').trim())[0]?.toUpperCase()
  if (initial) {
    return <span className={size >= 40 ? 'jx-brand-initial jx-brand-initial-lg' : 'jx-brand-initial'} aria-hidden="true">{initial}</span>
  }
  return <img src={logoUrl} alt="" width={size} height={size} />
}

/** 品牌行：标志加产品名（已配置当前企业品牌时优先展示企业标志/简称首字徽标与门户名称）。 */
export function BrandRow({ brand = null }: { brand?: EnterpriseBranding | null } = {}) {
  const { t } = useI18n()
  return (
    <div className="jx-cc-brand">
      <BrandMark dataUrl={brand?.logoDataUrl} fallbackText={brand?.shortName || brand?.name} size={34} />
      <span>{brand?.portalTitle || t('product.name')}</span>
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

function CompactShell({ children, width, layout, brand, appName }: { children: ReactNode; width: LayoutWidth; layout: CardLayout; brand?: EnterpriseBranding | null; appName?: string | null }) {
  const { t } = useI18n()
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.add('jx-compact')
    return () => root.classList.remove('jx-compact')
  }, [])
  const appLead = appName ? t('compact.app.signInTo', { app: appName }) : null
  const desktopContext = appLead
    ?? (brand
      ? (brand.welcomeMessage || `${brand.name || brand.shortName}${brand.code ? `（${brand.code}）` : ''} · ${t('desktop.browserSignIn')}`)
      : t('desktop.browserSignIn'))
  return (
    <div className="jx-compact-shell" data-layout={layout}>
      {layout !== 'popup' && <LanguageSwitch />}
      <main className={'jx-compact-card' + (width === 'form' ? ' jx-compact-login' : '')}>
        {layout !== 'popup' && <BrandRow brand={brand} />}
        {(layout === 'desktop' || appLead) && layout !== 'popup' && <p className="jx-desktop-context">{desktopContext}</p>}
        {layout === 'popup' && (appLead || brand?.welcomeMessage) && <p className="jx-desktop-context">{appLead ?? brand?.welcomeMessage}</p>}
        {children}
        {layout === 'desktop' && !appLead && <p className="jx-desktop-return">{t('desktop.returnHint')}</p>}
      </main>
    </div>
  )
}

function PageShell({ children, width, brand }: { children: ReactNode; width: LayoutWidth; brand?: EnterpriseBranding | null }) {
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
          <BrandMark dataUrl={brand?.logoDataUrl} fallbackText={brand?.shortName || brand?.name} size={42} />
          <span>{brand?.portalTitle || t('product.name')}</span>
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
