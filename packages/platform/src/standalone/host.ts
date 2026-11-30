import { Context } from '@deepseek-ai/cordis'
import type {
  AuthChannelDescriptor,
  AuthChannelPlacement,
  JxApiService,
  JxAuthChannelsService,
  JxPageDescriptor,
  JxPagesService,
  JxRequestOptions,
  JxSessionService,
} from '../contracts/index.ts'
import { JxRequestError } from '../contracts/index.ts'
import { StandaloneLocaleService } from './locale.ts'
import { StandaloneSlotsService } from './slots.ts'
import { applyThemeScheme, mountIconSprite, type ThemeScheme } from './theme.ts'

class PagesRegistry implements JxPagesService {
  private readonly pages: JxPageDescriptor[] = []
  private readonly listeners = new Set<() => void>()
  private readonly slots: StandaloneSlotsService

  constructor(slots: StandaloneSlotsService) {
    this.slots = slots
  }

  register(descriptor: JxPageDescriptor): () => void {
    const existing = this.pages.findIndex(p => p.id === descriptor.id)
    if (existing !== -1) this.pages.splice(existing, 1)
    this.pages.push(descriptor)
    this.pages.sort((a, b) => a.order - b.order)

    // 同步登记到 DSH 兼容插槽，便于管理端壳与未来 DSH 宿主按同一套插槽模型发现页面。
    const disposeMain = this.slots.register({ name: 'main', key: descriptor.id, order: descriptor.order }, descriptor.Component)
    const disposeNav = this.slots.register(
      { name: 'sidebar.panellist', id: descriptor.id, order: descriptor.order, label: () => descriptor.label },
      descriptor.icon,
    )
    this.publish()

    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      const idx = this.pages.findIndex(p => p.id === descriptor.id)
      if (idx !== -1) this.pages.splice(idx, 1)
      disposeMain()
      disposeNav()
      this.publish()
    }
  }

  list(): readonly JxPageDescriptor[] {
    return [...this.pages]
  }

  findByRoute(route: string): JxPageDescriptor | undefined {
    return this.pages.find(p => p.routes.includes(route)) ?? this.pages[0]
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(): void {
    for (const listener of this.listeners) listener()
  }
}

class AuthChannelsRegistry implements JxAuthChannelsService {
  private readonly channels: AuthChannelDescriptor[] = []
  private readonly listeners = new Set<() => void>()

  register(descriptor: AuthChannelDescriptor): () => void {
    const existing = this.channels.findIndex(c => c.id === descriptor.id)
    if (existing !== -1) this.channels.splice(existing, 1)
    this.channels.push(descriptor)
    this.channels.sort((a, b) => a.order - b.order)
    this.publish()

    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      const idx = this.channels.findIndex(c => c.id === descriptor.id)
      if (idx !== -1) this.channels.splice(idx, 1)
      this.publish()
    }
  }

  list(placement?: AuthChannelPlacement): readonly AuthChannelDescriptor[] {
    if (!placement) return [...this.channels]
    return this.channels.filter(c => c.placement === placement)
  }

  get(id: string): AuthChannelDescriptor | undefined {
    return this.channels.find(c => c.id === id)
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(): void {
    for (const listener of this.listeners) listener()
  }
}

/** 创建基于同源 fetch 的默认平台 HTTP 服务。 */
export function createSameOriginApi(options: {
  readonly fetchFn?: typeof fetch
  readonly csrfPath?: string
} = {}): JxApiService {
  const fetchFn = options.fetchFn ?? fetch
  const csrfPath = options.csrfPath ?? '/auth/csrf'
  const listeners = new Set<(error: JxRequestError) => void>()

  const notifyAccessError = (error: unknown): void => {
    if (error instanceof JxRequestError && (error.status === 401 || error.status === 403)) {
      for (const listener of listeners) listener(error)
    }
  }

  async function readCsrf(signal?: AbortSignal): Promise<Record<string, string>> {
    const res = await fetchFn(csrfPath, { credentials: 'same-origin', cache: 'no-store', signal })
    if (!res.ok) throw new JxRequestError(res.status, 'csrf_failed', '无法获取防伪令牌')
    const data = await res.json() as { headerName?: string; header?: string; token?: string }
    const header = data.headerName ?? data.header ?? 'X-CSRF-TOKEN'
    if (!data.token) throw new JxRequestError(500, 'csrf_missing', '防伪令牌为空')
    return { [header]: data.token }
  }

  return {
    async request<T>(path: string, req: JxRequestOptions = {}): Promise<T> {
      const method = req.method ?? 'GET'
      const headers: Record<string, string> = { ...(req.headers ?? {}) }
      if (req.body !== undefined) headers['content-type'] = 'application/json'
      if (req.csrf ?? (method !== 'GET' && method !== 'HEAD')) {
        Object.assign(headers, await readCsrf(req.signal))
      }
      const res = await fetchFn(path, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        signal: req.signal,
      })
      const text = await res.text()
      let data: unknown = undefined
      if (text) {
        try { data = JSON.parse(text) } catch { data = text }
      }
      if (!res.ok) {
        const errBody = data as { code?: string; message?: string; error?: { code?: string; message?: string } } | undefined
        const code = errBody?.error?.code ?? errBody?.code ?? `HTTP_${res.status}`
        const msg = errBody?.error?.message ?? errBody?.message ?? `HTTP ${res.status}`
        const error = new JxRequestError(res.status, code, msg)
        notifyAccessError(error)
        throw error
      }
      return data as T
    },
    onAccessError(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    notifyAccessError,
  }
}

export interface StandaloneHostOptions {
  readonly locale?: string
  readonly theme?: ThemeScheme
  readonly mountSprite?: boolean
  readonly api?: JxApiService
  readonly session?: JxSessionService
}

export interface StandaloneHost {
  readonly ctx: Context
  readonly locale: StandaloneLocaleService
  readonly slots: StandaloneSlotsService
  readonly pages: JxPagesService
  readonly authChannels: JxAuthChannelsService
  readonly dispose: () => void
}

/**
 * 构造一个独立浏览器 Cordis 宿主（不依赖 DSH 进程）：
 * 提供与 DSH 同名同形的 slots、locale 服务，以及平台契约服务 jx.pages、jx.auth.channels（可选 jx.api / jx.session）。
 */
export function createStandaloneHost(options: StandaloneHostOptions = {}): StandaloneHost {
  const ctx = new Context()
  const locale = new StandaloneLocaleService(options.locale ?? 'zh')
  const slots = new StandaloneSlotsService(locale)
  const pages = new PagesRegistry(slots)
  const authChannels = new AuthChannelsRegistry()

  ctx.provide('locale', locale)
  ctx.provide('slots', slots)
  ctx.provide('jx.pages', pages)
  ctx.provide('jx.auth.channels', authChannels)
  if (options.api) ctx.provide('jx.api', options.api)
  if (options.session) ctx.provide('jx.session', options.session)

  const disposers: (() => void)[] = []
  if (options.theme) disposers.push(applyThemeScheme(options.theme))
  if (options.mountSprite !== false) disposers.push(mountIconSprite())

  return {
    ctx,
    locale,
    slots,
    pages,
    authChannels,
    dispose() {
      for (const fn of disposers) fn()
    },
  }
}
