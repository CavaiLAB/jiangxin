/**
 * 独立宿主里的 DSH 主题与图标精灵引导。
 *
 * 注意 CSP 约束：认证页的 CSP 只放行 style-src 'self'，因此本模块不在运行时写入任何
 * <style> 或内联 style 属性；图标精灵的隐藏规则写在静态样式表 theme.css 里。
 */
import { ICON_SYMBOLS, type IconSymbolId } from './dsh-primitives.ts'

export type ThemeScheme = 'system' | 'light' | 'dark'

const SVG_NS = 'http://www.w3.org/2000/svg'
const DROPPED_ATTRIBUTES = new Set(['width', 'height', 'xmlns', 'class', 'aria-hidden'])

/** 解析深浅色并同步到 body[data-ds-dark-theme]（DSH 主题样式表的深色开关）。 */
export function applyThemeScheme(scheme: ThemeScheme): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {}
  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null

  const sync = () => {
    const dark = scheme === 'dark' || (scheme === 'system' && !!media?.matches)
    if (dark) {
      document.body.dataset.dsDarkTheme = ''
      document.documentElement.dataset.theme = 'dark'
    } else {
      delete document.body.dataset.dsDarkTheme
      document.documentElement.dataset.theme = 'light'
    }
  }

  sync()
  if (scheme === 'system' && media) {
    media.addEventListener('change', sync)
    return () => { media.removeEventListener('change', sync) }
  }
  return () => {}
}

/** 挂载一次 DSH 图标精灵到 document.body，使所有 DSH 控件内的 <use href="#dsw-icon-..."> 正常显示。 */
export function mountIconSprite(): () => void {
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined') return () => {}
  if (document.querySelector('svg[data-dsh-icon-sprite]')) return () => {}
  const sprite = document.createElementNS(SVG_NS, 'svg')
  sprite.setAttribute('aria-hidden', 'true')
  sprite.setAttribute('data-dsh-icon-sprite', '')
  const parser = new DOMParser()
  for (const [id, markup] of Object.entries(ICON_SYMBOLS) as [IconSymbolId, string][]) {
    const doc = parser.parseFromString(markup, 'image/svg+xml')
    const root = doc.documentElement
    const symbol = document.createElementNS(SVG_NS, 'symbol')
    for (const { name, value } of [...root.attributes]) {
      if (!DROPPED_ATTRIBUTES.has(name)) symbol.setAttribute(name, value)
    }
    symbol.id = id
    for (const child of [...root.childNodes]) {
      symbol.append(document.importNode(child, true))
    }
    sprite.append(symbol)
  }
  document.body.prepend(sprite)
  return () => { sprite.remove() }
}
