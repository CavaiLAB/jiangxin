/**
 * 浏览器一半用到的 DSH 插槽和服务契约（类型声明，DSH 0.2.2-rc.5）。
 *
 * `tool.call.toolview` 由 @deepseek-ai/dsh-client-ui-tool 声明（src/client/contract/slots.ts）：
 * 按工具的完整名字分格，注册了的格整个替换那一条工具调用的视图，没注册的用通用行。
 *
 * 右栏的两个插槽和两个服务由 @deepseek-ai/dsh-client-ui-sidebar-right 声明和提供（src/client/contract/slots.ts、
 * src/client/index.ts、service.ts、tab-registry.ts、tab-info.ts）：页签类型登记进 `ctx.sidebarRightTabs`，页签内容和标题
 * 按类型的 id 注册进 `sidebar.right.pane.tab` 和 `sidebar.right.pane.tab.title`；`ctx.sidebarRight` 打开页签、
 * 读右栏展开没有和有哪些页签、登记关闭钩子。
 *
 * 这两个包不在 pnpm 的统一版本表里，它们的类型又连带十几个 DSH 包，所以这里只把用到的部分合并进来；
 * 运行时由 DSH 自己的插槽和服务提供。升级 DSH 时要对着上面那几个文件核一遍。
 */
import type { PreparingToolCall, StartedToolCall, ToolResultNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SlotHookFactory } from '@deepseek-ai/dsh-client-ui-slots'
import type { McpAppsKey } from './locales.ts'

/** 三个阶段的数据：preparing（模型还在写入参）、start（入参写完、在执行）、result（有结果了）。 */
export type ToolCallPhaseProps =
  | { readonly phase: 'preparing'; readonly block: PreparingToolCall }
  | { readonly phase: 'start'; readonly block: StartedToolCall }
  | { readonly phase: 'result'; readonly block: ToolResultNode }

/** 插槽传给工具视图的数据（只列用到的）。 */
export type ToolViewOwnerProps = {
  /** 调用编号，各阶段不变。 */
  callId: string
  /** 工具的完整名字（也是分格的键）。 */
  toolName: string
  /** 这条调用所在的会话（会话作用域插槽的标准属性，dsh-client-ui-session 的 SessionStandardProps）。 */
  sessionId: string
} & ToolCallPhaseProps

/**
 * 右栏页签的信息（右栏插件的 SidebarRightTabInfo，只列用到的）。右栏的布局每变一次，用它的组件就重画一次。
 * 页签内容在页签第一次显示时挂上（类型开着 keepMounted 时以后藏起来也不拆）；页签标题在页签存在时一直挂在标签条上，
 * 右栏收着时也是。
 */
export interface PanelTabInfo {
  readonly sidebar: {
    /** 这个会话的右栏展开着没有。 */
    readonly expanded: boolean
    /** 右栏是不是铺满了整个窗口（窄窗口自动全屏，或者用户切的）。 */
    readonly fullscreen: boolean
  }
  readonly tab: {
    readonly id: string
    readonly kind: string
    /** 打开时登记的标题（类型定义的 title）。 */
    readonly title: string
    /**
     * 页签内容正被看见：会话在屏幕上，而且右栏展开着、这一栏里选中的是它，或者它在浮动面板里。
     * 标题拿到的这一项不管选没选中（右栏展开着或者浮着就为真）。
     */
    readonly visible: boolean
  }
}

/** 页签内容和标题拿到的钩子：读页签现在的信息。 */
export type UsePanelTabInfo = () => PanelTabInfo

/** 右栏两个插槽的公共注入（右栏插件的 SidebarRightTabInjected）。 */
interface PanelTabInjected {
  hooks: { tabInfo: SlotHookFactory<'sidebar.right.pane.tab', UsePanelTabInfo> }
}

/** 右栏页签的登记项（右栏插件的 SidebarRightTabDefinition，只列用到的）。 */
export interface SidebarTabDefinition {
  /** 实现的身份，全局唯一；页签内容和标题按它注册。 */
  readonly id: string
  /** 页签的种类：openTab 打开的就是它。 */
  readonly kind: string
  /** 藏起来以后内容保留不卸载（第一次显示以后才挂上）；缺省不保留。 */
  readonly keepMounted?: boolean
  /** 页签初始的标题（没有注册标题插槽时页签上显示它）。 */
  readonly title: (address: string) => string
}

/** `ctx.sidebarRightTabs`：页签类型的登记表。 */
export interface SidebarTabRegistry {
  /** 登记一个类型；返回撤销的函数。登记挂在调用方的生命周期上。 */
  register(definition: SidebarTabDefinition): () => void
}

/** 右栏里的一个页签（右栏插件转出的 dsh-client-ui-dockkit 的 TabRecord）。 */
export interface SidebarTabRecord {
  readonly id: string
  readonly kind: string
  /** 页签的地址；页面类的页签是 sidebar://<种类>。 */
  readonly contentId: string
  /** 打开时登记的标题。 */
  readonly title: string
}

/** `ctx.sidebarRight`：右栏的导航（右栏插件的 SidebarRightController，只列用到的）。 */
export interface SidebarRightFace {
  /** 正显示在屏幕上的会话；没有会话在屏幕上时为空。 */
  readonly mounted: { getSnapshot(): string | undefined; subscribe(listener: () => void): () => void }
  /**
   * 在屏幕上的会话里按种类打开页签：没有就开一个；已经开着就切过去（选中它，已经在眼前的闪一下），右栏收着就展开。
   * 种类没登记、没有会话在屏幕上时抛错。
   */
  openTab(kind: string): void
  /** 屏幕上那个会话的右栏现在展开着没有；没有会话在屏幕上时为 false。只有现值，没有变化通知。 */
  isExpanded(): boolean
  /** 一个会话的右栏里已经提交的页签（DSH 写明给页签的提供方恢复内容用）；那个会话的右栏还没建起来时为空。 */
  tabsIn(sessionId: string): readonly SidebarTabRecord[]
  /**
   * 登记一个种类的关闭钩子：这个种类的页签被明确关掉（关闭按钮、右键菜单、快捷键，或者别的插件经接口关掉）、
   * 或者被别的页签顶替时，移除以前同步调用；钩子抛错时页签留着。每个种类只能登记一个，重复登记抛错。返回撤销的函数。
   */
  registerCloseHandler(kind: string, handler: (sessionId: string, tab: SidebarTabRecord) => void): () => void
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    sidebarRight: SidebarRightFace
    sidebarRightTabs: SidebarTabRegistry
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  /** dsh-client-ui-session 合并进来的会话标识（那边是带品牌的 SessionId，这里只当字符串用）。 */
  interface SessionStandardProps {
    sessionId: string
  }
  interface SlotMap {
    'tool.call.toolview': {
      kind: 'keyed'
      scope: 'session'
      owner: ToolViewOwnerProps
    }
    'sidebar.right.pane.tab': {
      kind: 'keyed'
      scope: 'session'
      hookContext: unknown
      inject: PanelTabInjected
    }
    'sidebar.right.pane.tab.title': {
      kind: 'keyed'
      scope: 'session'
      hookContext: unknown
      inject: PanelTabInjected
    }
  }
  interface LocaleNamespaceMap {
    'jx.mcpApps': McpAppsKey
  }
}
