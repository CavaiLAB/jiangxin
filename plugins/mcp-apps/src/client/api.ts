/**
 * 浏览器一半访问宿主一半的接口，加上目录的缓存和轮询。
 * 登录凭据在同源的 Cookie 里，DSH 的接口靠它认人；地址相对 document.baseURI 拼（页面可能挂在路径前缀下）。
 */
import type { CallToolResult } from '../shared/mcp-apps.ts'
import { API, type ApiError, type CatalogResponse, type CatalogView, type ViewCallRef } from '../shared/protocol.ts'
import { BridgeCallError } from './bridge.ts'

/** 接口的完整地址。 */
export function apiUrl(path: string, query?: Record<string, string>): string {
  const url = new URL(path.slice(1), document.baseURI)
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value)
  return url.href
}

const isApiError = (value: unknown): value is ApiError =>
  typeof (value as ApiError | null)?.error?.message === 'string'

async function postJson(path: string, body: unknown): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(apiUrl(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new BridgeCallError('连不上宿主')
  }
  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok) throw new BridgeCallError(isApiError(payload) ? payload.error.message : '调用失败')
  return (payload as { result?: unknown } | undefined)?.result
}

/**
 * 替界面调工具。失败时抛 BridgeCallError，消息是宿主给的那句话（不带内部细节）。
 * @param ref 产生界面的那次调用（工具名、调用编号、会话），宿主据此认服务、查那次调用走到了哪一步。
 */
export async function callTool(ref: ViewCallRef, name: string, args: Record<string, unknown> | undefined): Promise<CallToolResult> {
  const result = await postJson(API.call, args === undefined ? { ...ref, name } : { ...ref, name, arguments: args })
  return result as CallToolResult
}

/** 替界面读资源。 */
export async function readResource(ref: ViewCallRef, uri: string): Promise<{ contents: unknown[] }> {
  const result = await postJson(API.resource, { ...ref, uri })
  return result as { contents: unknown[] }
}

/** 取当场截下的完整结果；没有时返回 undefined。 */
export async function fetchResult(ref: ViewCallRef): Promise<CallToolResult | undefined> {
  try {
    const response = await fetch(apiUrl(API.result, { ...ref }), { credentials: 'same-origin', cache: 'no-store' })
    if (!response.ok) return undefined
    const payload = await response.json() as { result?: CallToolResult }
    return payload.result
  } catch {
    return undefined
  }
}

/** 记一条界面日志（不等结果）。 */
export function sendLog(toolName: string, entry: { level: string; logger?: string; data: unknown }): void {
  void postJson(API.log, { tool: toolName, ...entry }).catch(() => undefined)
}

/** 目录：缓存在浏览器里，打开页面时取一次，之后页面可见时每 10 秒刷新一次。 */
export class CatalogStore {
  private views = new Map<string, CatalogView>()
  private readonly listeners = new Set<() => void>()
  private json = ''
  private timer: ReturnType<typeof setInterval> | undefined
  private refreshing: Promise<void> | undefined
  maxFrameHeight = 1200
  maxCallArgumentBytes = 64 * 1024
  /** 当场发生的带界面的调用要不要自动打开右栏的「界面」页签（宿主一半的 panel.autoOpen）。 */
  autoOpen = true

  /** 订阅变化（给 useSyncExternalStore）。 */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get(toolName: string): CatalogView | undefined {
    return this.views.get(toolName)
  }

  names(): string[] {
    return [...this.views.keys()]
  }

  refresh(): Promise<void> {
    this.refreshing ??= (async () => {
      try {
        const response = await fetch(apiUrl(API.catalog), { credentials: 'same-origin', cache: 'no-store' })
        if (!response.ok) return
        const payload = await response.json() as CatalogResponse
        if (!Array.isArray(payload?.views)) return
        const json = JSON.stringify(payload)
        if (json === this.json) return
        this.json = json
        if (typeof payload.maxFrameHeight === 'number') this.maxFrameHeight = payload.maxFrameHeight
        if (typeof payload.maxCallArgumentBytes === 'number') this.maxCallArgumentBytes = payload.maxCallArgumentBytes
        if (typeof payload.panel?.autoOpen === 'boolean') this.autoOpen = payload.panel.autoOpen
        this.views = new Map(payload.views.map(view => [view.toolName, view]))
        for (const listener of [...this.listeners]) listener()
      } catch {
        // 取不到就沿用上一份；下一轮再试。
      } finally {
        this.refreshing = undefined
      }
    })()
    return this.refreshing
  }

  /** 开始轮询。返回停止的函数。 */
  start(): () => void {
    void this.refresh()
    const onVisible = (): void => { if (document.visibilityState === 'visible') void this.refresh() }
    document.addEventListener('visibilitychange', onVisible)
    this.timer = setInterval(() => { if (document.visibilityState === 'visible') void this.refresh() }, 10_000)
    return () => {
      clearInterval(this.timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }
}
