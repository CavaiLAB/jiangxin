/**
 * 独立宿主里的 DSH 兼容语言服务（ctx.locale）。
 *
 * 与 @deepseek-ai/dsh-client-locale 的插件调用面保持一致：
 *   - register(ns, { zh, en }) 或 register(ns, localeTag, dict)
 *   - bind(ns) 返回按当前语言查表的稳定翻译函数（支持 {name} 占位符替换）
 */
export type LocaleDict = Readonly<Record<string, string>>
export type TranslateFn = (key: string, params?: Readonly<Record<string, string | number>>) => string

function formatTemplate(template: string, params?: Readonly<Record<string, string | number>>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (raw, name: string) => {
    const value = params[name]
    return value === undefined ? raw : String(value)
  })
}

export class StandaloneLocaleService {
  private locale: string
  private revision = 0
  private readonly dicts = new Map<string, Map<string, LocaleDict>>()
  private readonly bound = new Map<string, TranslateFn>()
  private readonly listeners = new Set<() => void>()

  constructor(initialLocale = 'zh') {
    this.locale = initialLocale
  }

  getLocale(): string {
    return this.locale
  }

  getRevision(): number {
    return this.revision
  }

  setLocale(next: string): void {
    if (next === this.locale) return
    this.locale = next
    this.publish()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  register(ns: string, dictByLocale: Readonly<Record<string, LocaleDict>>): () => void
  register(ns: string, locale: string, dict: LocaleDict): () => void
  register(ns: string, second: string | Readonly<Record<string, LocaleDict>>, third?: LocaleDict): () => void {
    const entries: [string, LocaleDict][] = typeof second === 'string'
      ? (third ? [[second, third]] : [])
      : Object.entries(second)
    let byLocale = this.dicts.get(ns)
    if (!byLocale) {
      byLocale = new Map()
      this.dicts.set(ns, byLocale)
    }
    for (const [tag, dict] of entries) {
      const merged = { ...(byLocale.get(tag) ?? {}), ...dict }
      byLocale.set(tag, merged)
    }
    this.publish()
    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      const current = this.dicts.get(ns)
      if (!current) return
      for (const [tag] of entries) current.delete(tag)
      if (current.size === 0) this.dicts.delete(ns)
      this.publish()
    }
  }

  bind(ns: string): TranslateFn {
    const cached = this.bound.get(ns)
    if (cached) return cached
    const fn: TranslateFn = (key, params) => {
      const byLocale = this.dicts.get(ns)
      if (!byLocale) return key
      const base = this.locale.split('-')[0] ?? this.locale
      const dict = byLocale.get(this.locale) ?? byLocale.get(base) ?? byLocale.get('zh') ?? byLocale.get('en')
      const template = dict?.[key] ?? byLocale.get('en')?.[key] ?? byLocale.get('zh')?.[key] ?? key
      return formatTemplate(template, params)
    }
    this.bound.set(ns, fn)
    return fn
  }

  private publish(): void {
    this.revision += 1
    for (const listener of this.listeners) listener()
  }
}
