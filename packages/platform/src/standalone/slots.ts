import type { ComponentType } from 'react'
import type { StandaloneLocaleService, TranslateFn } from './locale.ts'

export type Disposer = () => void

/** 插件向插槽注册时传入的通用描述符（兼容 DSH main / sidebar.panellist 等插槽）。 */
export interface StandaloneSlotDescriptor {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly priority?: number
  readonly locale?: string
  readonly label?: () => string
  readonly inject?: () => Record<string, unknown>
  readonly [extra: string]: unknown
}

export interface RegisteredSlotEntry {
  readonly descriptor: StandaloneSlotDescriptor
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 插槽组件由各插件定义，props 形状因槽位而异
  readonly Component: ComponentType<any>
}

type InjectBody = () => void | Disposer | Generator<void | Disposer, void, unknown>

function runDisposers(disposers: readonly Disposer[]): Disposer {
  let done = false
  return () => {
    if (done) return
    done = true
    for (let i = disposers.length - 1; i >= 0; i -= 1) {
      disposers[i]?.()
    }
  }
}

/**
 * 独立宿主里的 DSH 兼容插槽注册表（ctx.slots）。
 *
 * 支持 DSH 插件的两种写法：
 *   - ctx.slots.inject(slotName, () => disposer)
 *   - ctx.slots.inject(slotName, function* () { yield ctx.slots.register(...); ... })
 * 让原本为 DSH 写的浏览器一半插件（如 enterprise-workbench）不改一行即可装载。
 */
export class StandaloneSlotsService {
  private readonly entries = new Map<string, RegisteredSlotEntry[]>()
  private readonly listeners = new Set<() => void>()
  private revision = 0
  private readonly locale: StandaloneLocaleService

  constructor(locale: StandaloneLocaleService) {
    this.locale = locale
  }

  getRevision(): number {
    return this.revision
  }

  subscribe(listener: () => void): Disposer {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  inject(_slotName: string, body: InjectBody): Disposer {
    const result = body()
    if (typeof result === 'function') return result
    if (result && typeof (result as Generator).next === 'function') {
      const collected: Disposer[] = []
      const gen = result as Generator<void | Disposer, void, unknown>
      for (const item of gen) {
        if (typeof item === 'function') collected.push(item)
      }
      return runDisposers(collected)
    }
    return () => {}
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 与 DSH SlotRegistry 兼容
  register(descriptor: StandaloneSlotDescriptor, Component: ComponentType<any>): Disposer {
    const entry: RegisteredSlotEntry = { descriptor, Component }
    const list = this.entries.get(descriptor.name) ?? []
    list.push(entry)
    list.sort((a, b) => {
      const pa = a.descriptor.priority ?? 0
      const pb = b.descriptor.priority ?? 0
      if (pa !== pb) return pa - pb
      return (a.descriptor.order ?? 0) - (b.descriptor.order ?? 0)
    })
    this.entries.set(descriptor.name, list)
    this.publish()
    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      const current = this.entries.get(descriptor.name)
      if (!current) return
      const idx = current.indexOf(entry)
      if (idx !== -1) current.splice(idx, 1)
      this.publish()
    }
  }

  list(slotName: string): readonly RegisteredSlotEntry[] {
    return [...(this.entries.get(slotName) ?? [])]
  }

  find(slotName: string, keyOrId: string): RegisteredSlotEntry | undefined {
    const list = this.entries.get(slotName)
    if (!list) return undefined
    return list.find(e => e.descriptor.key === keyOrId || e.descriptor.id === keyOrId)
  }

  /** 为一个插槽条目构造传给组件的 props（包含语言翻译函数 t 与 inject() 返回值）。 */
  resolveProps(entry: RegisteredSlotEntry, runtimeProps: Record<string, unknown> = {}): Record<string, unknown> {
    const injected = entry.descriptor.inject ? entry.descriptor.inject() : {}
    const t: TranslateFn = entry.descriptor.locale ? this.locale.bind(entry.descriptor.locale) : (k => k)
    return { ...runtimeProps, t, ...injected }
  }

  private publish(): void {
    this.revision += 1
    for (const listener of this.listeners) listener()
  }
}
