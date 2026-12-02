/**
 * @jx/mcp-apps 的浏览器一半：按宿主一半给的目录，给每个带界面的工具注册一个工具视图；DSH 的右栏在时，再加一个「界面」页签。
 *
 * 位置是 DSH 的 tool.call.toolview 插槽：按工具的完整名字分格，注册了的格整个替换那一条工具调用的视图，
 * 没注册的仍是 DSH 通用的工具行。目录变了（服务连上、断开、工具列表变化）就跟着增减注册。
 * 目录里标着「显示不了」的工具也注册：视图显示退路提示和文字结果，而不是悄悄退回通用行。
 *
 * 右栏的页签走 DSH 右栏的公开路子：类型登记进 ctx.sidebarRightTabs，内容和标题按类型的 id 注册进
 * sidebar.right.pane.tab 和 sidebar.right.pane.tab.title。右栏插件不在（比如别的组合里没装）时这一块不起，
 * 行上也不出「在右侧打开」，别的照旧。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { CatalogStore } from './api.ts'
import { AppView, type McpAppsInjected } from './AppView.tsx'
import type {} from './contract.ts'
import { NS, en, zh } from './locales.ts'
import { PANEL_ID, PANEL_KEEP_MOUNTED, PANEL_KIND, PanelController } from './panel.ts'
import { PanelTab, PanelTitle } from './PanelTab.tsx'

/** Cordis 插件名（和宿主一半同名）。 */
export const name = 'jx-mcp-apps'

/** 用到的服务：插槽登记表、文案。右栏的两个服务是可选的，见下面的 ctx.inject。 */
export const inject = ['slots', 'locale']

/**
 * 注册文案，开始轮询目录，按目录注册工具视图；右栏在时登记「界面」页签。
 * @param ctx 浏览器端的插件上下文。
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'jx-mcp-apps: dictionaries')
  const catalog = new CatalogStore()
  ctx.effect(() => catalog.start(), 'jx-mcp-apps: catalog')
  const panel = new PanelController({
    autoOpenEnabled: () => catalog.autoOpen,
    viewportWidth: () => window.innerWidth,
    onOpenError: (error) => { console.warn('jx-mcp-apps: 打开右栏的界面页签失败', error) },
  })
  const injected: McpAppsInjected = { catalog, panel }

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

  // 右栏的「界面」页签：右栏插件提供了这两个服务才起。
  ctx.inject(['sidebarRight', 'sidebarRightTabs'], (sidebar: ClientContext) => {
    const t = sidebar.locale.bind(NS)
    sidebar.effect(() => sidebar.sidebarRightTabs.register({
      id: PANEL_ID,
      kind: PANEL_KIND,
      keepMounted: PANEL_KEEP_MOUNTED,
      title: () => t('panel.title'),
    }), 'jx-mcp-apps: panel type')
    sidebar.effect(() => sidebar.slots.inject('sidebar.right.pane.tab', () => sidebar.slots.register({
      name: 'sidebar.right.pane.tab', key: PANEL_ID, locale: NS,
      inject: (): McpAppsInjected => injected,
    }, PanelTab)), 'jx-mcp-apps: panel body')
    sidebar.effect(() => sidebar.slots.inject('sidebar.right.pane.tab.title', () => sidebar.slots.register({
      name: 'sidebar.right.pane.tab.title', key: PANEL_ID, locale: NS,
      inject: (): McpAppsInjected => injected,
    }, PanelTitle)), 'jx-mcp-apps: panel title')
    // 打开页签、读右栏展开没有和有哪些页签；同时登记这个种类的关闭钩子（用户关掉页签就暂停这个会话的自动打开）。
    sidebar.effect(() => panel.attach(sidebar.sidebarRight), 'jx-mcp-apps: panel opener')
  })
}
