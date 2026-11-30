import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { enUS, zhCN, type MessageKey, type Messages } from './messages.ts'

/** 两种语言。繁体中文和别的语言先落到简体中文，见设计规范第 7 节。 */
export type Locale = 'zh-CN' | 'en-US'

const CATALOG: Record<Locale, Messages> = { 'zh-CN': zhCN, 'en-US': enUS }

/** 记住的语言放在本机存储里，只存这一项，不存账号；存储不可用时照浏览器的语言走。 */
export const LOCALE_STORAGE_KEY = 'jx.auth.locale'

export type Values = Record<string, string | number>
export type Translate = (key: MessageKey, values?: Values) => string

export function format(template: string, values?: Values): string {
  if (!values) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole))
}

export function translator(locale: Locale): Translate {
  const messages = CATALOG[locale]
  return (key, values) => format(messages[key], values)
}

/** 记住的语言优先，其次是浏览器给的首选语言（英文开头的用英文），都没有就用简体中文。 */
export function detectLocale(stored: string | null, languages: readonly string[]): Locale {
  if (stored === 'zh-CN' || stored === 'en-US') return stored
  for (const language of languages) {
    if (/^zh\b/i.test(language)) return 'zh-CN'
    if (/^en\b/i.test(language)) return 'en-US'
  }
  return 'zh-CN'
}

function readStored(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStored(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // 存储被禁用时只在这一页里生效。
  }
}

interface I18n {
  locale: Locale
  t: Translate
  setLocale: (locale: Locale) => void
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Locale }) {
  const [locale, setLocaleState] = useState<Locale>(() => initial ?? detectLocale(readStored(), typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]))
  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    writeStored(next)
  }, [])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  const value = useMemo<I18n>(() => ({ locale, t: translator(locale), setLocale }), [locale, setLocale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18n {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n 要在 I18nProvider 里用')
  return value
}

/** 页面标题：「登录 · 匠心工业智能体平台」。 */
export function useDocumentTitle(page: MessageKey): void {
  const { t } = useI18n()
  useEffect(() => {
    document.title = t('document.title', { page: t(page) })
  }, [t, page])
}
