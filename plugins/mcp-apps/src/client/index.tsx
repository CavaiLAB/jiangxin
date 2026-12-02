/**
 * @jx/mcp-apps 的浏览器一半：按宿主一半给的目录，给每个带界面的工具注册一个工具视图。
 *
 * 位置是 DSH 的 tool.call.toolview 插槽：按工具的完整名字分格，注册了的格整个替换那一条工具调用的视图，
 * 没注册的仍是 DSH 通用的工具行。目录变了（服务连上、断开、工具列表变化）就跟着增减注册。
 * 目录里标着「显示不了」的工具也注册：视图显示退路提示和文字结果，而不是悄悄退回通用行。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { CatalogStore } from './api.ts'
import { AppView, type McpAppsInjected } from './AppView.tsx'
import type {} from './contract.ts'
import { NS, en, zh } from './locales.ts'

/** Cordis 插件名（和宿主一半同名）。 */
export const name = 'jx-mcp-apps'

/** 用到的服务：插槽登记表、文案。 */
export const inject = ['slots', 'locale']

/**
 * 注册文案，开始轮询目录，按目录注册工具视图。
 * @param ctx 浏览器端的插件上下文。
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'jx-mcp-apps: dictionaries')
  const catalog = new CatalogStore()
  ctx.effect(() => catalog.start(), 'jx-mcp-apps: catalog')
  const injected: McpAppsInjected = { catalog }

  ctx.slots.inject('tool.call.toolview', () => {
    const registered = new Map<string, () => void>()
    let active = true
    const sync = (): void => {
      if (!active) return
      const names = new Set(catalog.names())
      for (const [key, dispose] of registered) {
        if (names.has(key)) continue
        registered.delete(key)
        dispose()
      }
      for (const key of names) {
        if (registered.has(key)) continue
        registered.set(key, ctx.slots.register({
          name: 'tool.call.toolview', key, locale: NS,
          inject: (): McpAppsInjected => injected,
        }, AppView))
      }
    }
    sync()
    const unsubscribe = catalog.subscribe(sync)
    return () => {
      active = false
      unsubscribe()
      for (const dispose of registered.values()) dispose()
      registered.clear()
    }
  })
}
