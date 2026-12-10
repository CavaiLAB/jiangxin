import { useEffect, useLayoutEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { applyThemeScheme } from '@jx/platform/standalone'

export const schemes = [
  { value: 'system', name: '跟随系统', Icon: Monitor },
  { value: 'light', name: '浅色', Icon: Sun },
  { value: 'dark', name: '深色', Icon: Moon },
] as const
export const backgrounds = [
  { id: 'default', label: '经典主题' }, { id: 'blue', label: '蔚蓝星辰' },
  { id: 'purple', label: '紫藤萝兰' }, { id: 'green', label: '碧绿翠风' },
] as const
export const layouts = [
  { id: 'mixed-nav', label: '混合垂直' }, { id: 'sidebar-nav', label: '侧边垂直' },
  { id: 'sidebar-mixed-nav', label: '双列菜单' }, { id: 'header-nav', label: '顶部水平' }, { id: 'full-content', label: '内容全屏' },
] as const
export const tabStyles = [
  { id: 'card', label: '卡片' }, { id: 'chrome', label: '谷歌' }, { id: 'plain', label: '朴素' }, { id: 'brisk', label: '轻快' },
] as const
export const colors = [
  ['匠心蓝', '#1664ff'], ['默认蓝', '#1a90ff'], ['紫罗兰', '#7166f0'], ['樱花粉', '#e84a6c'],
  ['柠檬黄', '#efbd48'], ['天蓝色', '#4e69fd'], ['浅绿色', '#0bd092'],
] as const
export const defaults = {
  scheme: 'system' as typeof schemes[number]['value'],
  color: '#1664ff',
  background: 'green' as typeof backgrounds[number]['id'],
  layout: 'mixed-nav' as typeof layouts[number]['id'],
  tabStyle: 'card' as typeof tabStyles[number]['id'],
  radius: '0.5' as '0' | '0.25' | '0.5' | '0.75' | '1',
  animation: 'fade-slide' as 'fade' | 'fade-slide' | 'fade-up' | 'fade-down',
  prefPosition: 'auto' as 'auto' | 'header' | 'fixed',
  headerAlign: 'start' as 'start' | 'center' | 'end',
  contentWidth: 'wide' as 'wide' | 'compact',
  navStyle: 'rounded' as 'rounded' | 'plain',
  locale: 'zh-CN' as 'zh-CN' | 'en',
  sidebarWidth: 224, maxTabs: 0,
  semiDarkSidebar: false, semiDarkHeader: false, colorWeak: false, colorGray: false,
  collapsed: false, hoverExpand: false, collapsedTitle: false, accordion: true,
  sidebarVisible: true, headerVisible: true, breadcrumb: false, breadcrumbBg: false, footer: false,
  tabsVisible: true, tabsIcon: true, tabsMore: true, tabsMaximize: true,
  tabsPersist: true, tabsDraggable: true, tabsWheel: true, tabsMiddleClick: true, keepAlive: true,
  progress: true, transitionLoading: true, animationEnabled: true, dynamicTitle: true, watermark: false,
  widgetSearch: true, widgetTheme: true, widgetLanguage: true, widgetFullscreen: true,
  widgetBell: true, widgetLock: true, widgetSidebar: true, widgetRefresh: true,
}
export type Appearance = typeof defaults
export type BooleanPreference = { [K in keyof Appearance]: Appearance[K] extends boolean ? K : never }[keyof Appearance]
export const APPEARANCE_STORAGE_KEY = 'jx.console.appearance.v2'

const ACCENT_TOKENS = [
  '--dsw-alias-brand-primary',
  '--dsw-alias-button-primary-fill',
  '--dsw-alias-button-primary-hover',
  '--dsw-alias-state-business-primary',
  '--dsw-alias-link',
  '--dsw-alias-brand-primary-new-colorprimary-new-color',
  '--dsw-alias-state-business-tertiary',
  '--dsw-alias-border-selected',
] as const

const options = {
  scheme: schemes.map(option => option.value), background: backgrounds.map(option => option.id), layout: layouts.map(option => option.id),
  tabStyle: tabStyles.map(option => option.id), radius: ['0', '0.25', '0.5', '0.75', '1'],
  animation: ['fade', 'fade-slide', 'fade-up', 'fade-down'], prefPosition: ['auto', 'header', 'fixed'],
  headerAlign: ['start', 'center', 'end'], contentWidth: ['wide', 'compact'], navStyle: ['rounded', 'plain'], locale: ['zh-CN', 'en'],
}

function readAppearance(): Appearance {
  try {
    const stored = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}') ?? {}
    const validated = Object.fromEntries(Object.entries(defaults).filter(([key, value]) => {
      const input: unknown = stored[key]
      if (typeof value === 'boolean') return typeof input === 'boolean'
      if (key === 'color') return typeof input === 'string' && /^#[\da-f]{6}$/i.test(input)
      if (key === 'sidebarWidth') return typeof input === 'number' && input >= 160 && input <= 320
      if (key === 'maxTabs') return typeof input === 'number' && Number.isInteger(input) && input >= 0 && input <= 30
      return (options[key as keyof typeof options] as readonly unknown[]).includes(input)
    }).map(([key]) => [key, stored[key]]))
    return { ...defaults, ...validated }
  } catch { return defaults }
}

// 保持浅/深底色上的强调文字与主按钮文字都有足够对比度。
function accentTone(color: string, dark: boolean) {
  const channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16))
  for (let step = 0; step <= 10; step++) {
    const toned = channels.map(c => Math.round(c + ((dark ? 255 : 0) - c) * step / 10))
    const linear = toned.map(c => c <= 10 ? c / 3294.6 : ((c / 255 + .055) / 1.055) ** 2.4)
    const luminance = .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!
    if (dark ? luminance >= .33 : luminance <= .17) return 'rgb(' + toned.join(' ') + ')'
  }
  return color
}

function syncAccent(color: string) {
  const body = document.body
  body.style.setProperty('--brand', color)
  if (color.toLowerCase() === defaults.color) {
    for (const token of ACCENT_TOKENS) body.style.removeProperty(token)
    return
  }
  const dark = body.hasAttribute('data-ds-dark-theme')
  const tone = accentTone(color, dark)
  const hover = `color-mix(in srgb, ${tone} 88%, ${dark ? 'white' : 'black'})`
  body.style.setProperty('--dsw-alias-brand-primary', tone)
  body.style.setProperty('--dsw-alias-button-primary-fill', tone)
  body.style.setProperty('--dsw-alias-button-primary-hover', hover)
  body.style.setProperty('--dsw-alias-state-business-primary', tone)
  body.style.setProperty('--dsw-alias-link', tone)
  body.style.setProperty('--dsw-alias-brand-primary-new-colorprimary-new-color', tone)
  body.style.setProperty('--dsw-alias-border-selected', tone)
  // 选中行、选中项的淡底跟着主题色走，配比同 palette.ts 的强调色淡底（浅色与白相混 5%，深色与浮层相混 16%）。
  body.style.setProperty('--dsw-alias-state-business-tertiary', dark
    ? `color-mix(in srgb, ${tone} 16%, var(--dsw-alias-bg-layer-1))`
    : `color-mix(in srgb, ${tone} 5%, white)`)
}

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance)
  useLayoutEffect(() => {
    const stopTheme = applyThemeScheme(appearance.scheme)
    syncAccent(appearance.color)
    const media = appearance.scheme === 'system' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null
    const onMediaChange = () => syncAccent(appearance.color)
    media?.addEventListener('change', onMediaChange)
    return () => {
      stopTheme()
      for (const token of ACCENT_TOKENS) document.body.style.removeProperty(token)
      document.body.style.removeProperty('--brand')
      media?.removeEventListener('change', onMediaChange)
    }
  }, [appearance.scheme, appearance.color])
  useEffect(() => {
    try { localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance)) } catch { /* 本标签页仍保持当前外观设置。 */ }
  }, [appearance])
  useLayoutEffect(() => {
    const root = document.documentElement
    const previousLang = root.lang
    root.lang = appearance.locale
    document.body.dataset.consoleVisual = [appearance.colorWeak && 'weak', appearance.colorGray && 'gray'].filter(Boolean).join(' ')
    document.body.dataset.consoleBackground = appearance.background
    document.body.style.setProperty('--jx-radius', appearance.radius + 'rem')
    return () => {
      root.lang = previousLang
      delete document.body.dataset.consoleVisual
      delete document.body.dataset.consoleBackground
      document.body.style.removeProperty('--jx-radius')
    }
  }, [appearance.locale, appearance.colorGray, appearance.colorWeak, appearance.background, appearance.radius])
  return { appearance, change: (patch: Partial<Appearance>) => setAppearance(previous => ({ ...previous, ...patch })) }
}
