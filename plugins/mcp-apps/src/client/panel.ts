/**
 * 右栏「界面」页签背后的数据和动作。只用浏览器自带的东西，单测直接跑。
 *
 * 数据来自对话里的行：工具视图每次渲染把这一次调用现在的样子报上来（阶段、入参、结果）。页签和行在同一个插件里注册，
 * 共用这一份模块里的状态；页签本身拿不到工具调用，只读这里，再用和行里同一个界面框显示出来。
 *
 * 页签显示哪一次：用户用「在右侧打开」点名的那一次，没有点名就是这个会话最近的一次。
 *   - 「最近」按调用开始的时间比，同一毫秒的按先报上来的算早。当场的调用用准备阶段的时间，历史里的用工具调用那一条的时间；
 *     一次调用第一次报上来时定下它的位置，后面的阶段不再改。
 *   - 新的当场调用出现时，点名作废，页签回到最近的一次。
 *   - 只在内存里：刷新以后点名作废，页签显示已加载的历史里最近的一次。
 *
 * 自动打开：当场的调用、界面能显示、配置开着、这一条所在的会话正显示在屏幕上、窗口不窄于 768px，同时满足时考虑打开页签，
 * 每次调用只考虑一次。考虑时按顺序看：
 *   - 这个会话里用户自己收起过右栏、或者关掉过这个页签：不开（暂停）。用户自己再打开以后恢复：点对话里那一行的
 *     「在右侧打开」，或者展开右栏、看到这个页签。从没打开过的会话没有暂停，第一次调用照常打开。
 *     暂停只记在页面内存里、按会话记，刷新以后重新开始。
 *   - 页签已经开着，而且右栏展开着（选中的是不是它都算），或者它浮在右栏外面正被看见：不调 openTab，
 *     只让页签的内容和标题跟着换。openTab 遇到开着的页签会切过去，用户切到了别的页签时会被抢走。
 *   - 别的情况用 DSH 右栏的 openTab：没有页签就开一个，右栏收着就展开；不抢输入焦点。
 *
 * 「用户自己收起」怎么知道。DSH 0.2.2-rc.5 公开的只有这几样，下面都只用公开的：
 *   - 收起右栏：页签在的时候页签标题一直挂着（不论右栏收没收、选中的是不是它），标题从插槽给的 useTabInfo()
 *     看到右栏由展开变成收起，就算用户收起。DSH 不说是谁收的：窗口放不下右栏时 DSH 自己收起、别的插件经接口收起，
 *     也都算成用户收起。页签不在时的收起看不到，也用不着（那时只剩「从没打开过」和「关掉过」两种）。
 *   - 关掉页签：DSH 右栏的 registerCloseHandler，用户用关闭按钮、右键菜单、快捷键关掉这个种类的页签，
 *     或者别的页签顶替了它时调用。别的插件经接口关掉它，也算成用户关掉。
 *   - 再打开：页签内容从 useTabInfo() 看到自己正被看见（右栏展开着、选中的是它，或者它浮在外面）。
 *   - 右栏展开没有、有没有这个页签：ctx.sidebarRight 的 isExpanded() 和 tabsIn()，只有现值，没有变化通知。
 */
import type { RecordedResult } from './args.ts'

/** 页签的种类（DSH 右栏按种类开页签，页签地址是 sidebar://<种类>，地址里没有别的东西）。 */
export const PANEL_KIND = 'jx-mcp-apps'

/** 页签类型在 DSH 右栏里的身份，也是页签内容和标题在两个插槽里注册用的键（照 DSH 的建议用包名）。 */
export const PANEL_ID = '@jx/mcp-apps'

/**
 * 页签藏起来（切到同一栏的别的页签、换会话）时内容保留不卸载。开和关的实测见 README.md「右栏的「界面」页签」：
 * 不保留的话切回来界面从头加载一遍，界面里的状态（比如拖过、缩放过的图）也没了；代价是看过的会话的界面框一直留在后台。
 */
export const PANEL_KEEP_MOUNTED = true

/** 窗口窄于这个宽度时 DSH 的右栏铺满整个窗口、盖住对话（DSH 右栏的自动全屏规则），不自动打开。 */
export const NARROW_VIEWPORT_WIDTH = 768

export type CallPhase = 'preparing' | 'start' | 'result'

/** 显示一次调用要的东西（和对话里那一条交给界面框的一样）。 */
export interface PanelEntry {
  readonly toolName: string
  readonly callId: string
  readonly phase: CallPhase
  /** 现在能给的入参（结果阶段而调用那一条不在已加载的记录里时为空）。 */
  readonly args: Record<string, unknown> | undefined
  /** args 的 JSON，用来判断入参有没有变。 */
  readonly argsJson: string
  /** 入参写完了没有。 */
  readonly complete: boolean
  /** 结果阶段的记录；没到结果阶段时为空。 */
  readonly record: RecordedResult | undefined
  /** 对话里那一条挂上时还没有结果（当场看着调用发生的）。 */
  readonly live: boolean
}

/** 行报上来的一次调用：显示要的东西，加上排序用的时间。 */
export interface PanelReport extends PanelEntry {
  /** 调用开始的时间（毫秒）。 */
  readonly time: number
}

interface Position {
  readonly time: number
  readonly seq: number
}

interface SessionPanel {
  readonly positions: Map<string, Position>
  latest: PanelEntry | undefined
  pinned: PanelEntry | undefined
  current: PanelEntry | undefined
  readonly listeners: Set<() => void>
}

function earlier(a: Position, b: Position): boolean {
  return a.time < b.time || (a.time === b.time && a.seq < b.seq)
}

function sameRecord(a: RecordedResult | undefined, b: RecordedResult | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.content === b.content && a.isError === b.isError && a.error?.code === b.error?.code && a.error?.reason === b.error?.reason
}

function sameEntry(a: PanelEntry, b: PanelEntry): boolean {
  return a.callId === b.callId && a.toolName === b.toolName && a.phase === b.phase && a.argsJson === b.argsJson
    && a.complete === b.complete && a.live === b.live && sameRecord(a.record, b.record)
}

function entryOf(report: PanelReport): PanelEntry {
  const { toolName, callId, phase, args, argsJson, complete, record, live } = report
  return { toolName, callId, phase, args, argsJson, complete, record, live }
}

/** 每个会话最近一次带界面的调用和点名的那一次。 */
export class PanelStore {
  private readonly sessions = new Map<string, SessionPanel>()
  private seq = 0

  /** 行报上一次调用现在的样子。 */
  report(sessionId: string, report: PanelReport): void {
    const panel = this.panelOf(sessionId)
    let position = panel.positions.get(report.callId)
    const fresh = position === undefined
    if (position === undefined) {
      position = { time: report.time, seq: ++this.seq }
      panel.positions.set(report.callId, position)
    }
    const entry = entryOf(report)
    // 新的当场调用：点名作废，页签回到最近的一次（也就是这一次）。
    if (fresh && report.live && report.phase !== 'result') panel.pinned = undefined
    if (panel.pinned !== undefined && panel.pinned.callId === entry.callId && !sameEntry(panel.pinned, entry)) panel.pinned = entry
    const latest = panel.latest
    if (latest === undefined) {
      panel.latest = entry
    } else if (latest.callId === entry.callId) {
      if (!sameEntry(latest, entry)) panel.latest = entry
    } else if (earlier(panel.positions.get(latest.callId) as Position, position)) {
      // latest 只从 report 来，它的位置一定记过。
      panel.latest = entry
    }
    this.publish(panel)
  }

  /** 「在右侧打开」：点名这一次。 */
  pin(sessionId: string, entry: PanelEntry): void {
    const panel = this.panelOf(sessionId)
    if (panel.pinned !== undefined && sameEntry(panel.pinned, entry)) return
    panel.pinned = entry
    this.publish(panel)
  }

  /** 页签现在显示的那一次：点名的，没有就是最近的。 */
  current(sessionId: string): PanelEntry | undefined {
    return this.sessions.get(sessionId)?.current
  }

  /** 订阅一个会话的变化（给 useSyncExternalStore）。 */
  subscribe(sessionId: string, listener: () => void): () => void {
    const panel = this.panelOf(sessionId)
    panel.listeners.add(listener)
    return () => { panel.listeners.delete(listener) }
  }

  private panelOf(sessionId: string): SessionPanel {
    let panel = this.sessions.get(sessionId)
    if (panel === undefined) {
      panel = { positions: new Map(), latest: undefined, pinned: undefined, current: undefined, listeners: new Set() }
      this.sessions.set(sessionId, panel)
    }
    return panel
  }

  private publish(panel: SessionPanel): void {
    const current = panel.pinned ?? panel.latest
    if (current === panel.current) return
    panel.current = current
    for (const listener of [...panel.listeners]) listener()
  }
}

/** 判断自动打开要的几件事。 */
export interface AutoOpenInput {
  /** 配置开着（宿主一半的 panel.autoOpen）。 */
  readonly enabled: boolean
  /** DSH 的右栏在。 */
  readonly available: boolean
  /** 界面能显示（目录里标着 ready）。 */
  readonly ready: boolean
  /** 这一条所在的会话正显示在屏幕上。 */
  readonly onScreen: boolean
  /** 窗口宽度（CSS 像素）。 */
  readonly viewportWidth: number
  readonly report: Pick<PanelReport, 'live' | 'phase'>
}

/**
 * 这一次报上来的调用要不要考虑自动打开页签。「每次调用只考虑一次」、暂停、页签已经开着时不调 openTab，
 * 由 PanelController 管。
 */
export function autoOpenAllowed(input: AutoOpenInput): boolean {
  return input.enabled && input.available && input.ready && input.onScreen && input.report.live
    && input.report.phase !== 'result' && input.viewportWidth >= NARROW_VIEWPORT_WIDTH
}

/** DSH 右栏用到的部分（ctx.sidebarRight 的一小块，见 contract.ts）。 */
export interface SidebarOpener {
  /** 正显示在屏幕上的会话。 */
  readonly mounted: { getSnapshot(): string | undefined }
  /** 在屏幕上的会话里按种类打开页签；没有会话在屏幕上时抛错。 */
  openTab(kind: string): void
  /** 屏幕上那个会话的右栏现在展开着没有。 */
  isExpanded(): boolean
  /** 一个会话的右栏里已经有的页签。 */
  tabsIn(sessionId: string): readonly { readonly kind: string }[]
  /** 登记关掉某个种类的页签以前调用的钩子（每个种类只能登记一个）；返回撤销的函数。 */
  registerCloseHandler(kind: string, handler: (sessionId: string) => void): () => void
}

export interface PanelControllerOptions {
  /** 配置开着（每次判断时现读，目录刷新以后跟着变）。 */
  autoOpenEnabled(): boolean
  /** 窗口宽度。 */
  viewportWidth(): number
  /** 打开失败时记一下（不往外抛：行的渲染不能因为右栏出错而中断）。 */
  onOpenError(error: unknown): void
}

/** 一个会话的自动打开记到哪了。 */
interface SessionWatch {
  /** 用户自己收起过右栏或关掉过页签，还没有再打开。 */
  paused: boolean
  /** 正被看见的页签内容有几处（一个会话通常只有一个页签，分栏时可能多一个）。 */
  seen: number
  readonly listeners: Set<() => void>
}

/** 行和页签共用的那一份：数据、右栏在不在、自动打开记到哪了。 */
export class PanelController {
  readonly store = new PanelStore()
  private readonly options: PanelControllerOptions
  private sidebar: SidebarOpener | undefined
  /** 考虑过自动打开的调用（会话编号加调用编号）。 */
  private readonly considered = new Set<string>()
  private readonly watches = new Map<string, SessionWatch>()
  private readonly listeners = new Set<() => void>()

  constructor(options: PanelControllerOptions) {
    this.options = options
  }

  /**
   * DSH 的右栏到了（它的插件装着时）：记下它，登记这个页签种类的关闭钩子（用户关掉页签就暂停这个会话的自动打开）。
   * 返回撤销的函数。
   */
  attach(sidebar: SidebarOpener): () => void {
    const unregister = sidebar.registerCloseHandler(PANEL_KIND, (sessionId) => { this.pause(sessionId) })
    this.sidebar = sidebar
    this.notify()
    return () => {
      unregister()
      if (this.sidebar !== sidebar) return
      this.sidebar = undefined
      this.notify()
    }
  }

  /** 右栏在不在（行上的按钮跟着它显示）。 */
  available = (): boolean => this.sidebar !== undefined

  /** 订阅「右栏在不在」的变化（给 useSyncExternalStore）。 */
  subscribeAvailable = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * 行报上一次调用；条件都满足时考虑自动打开页签，每次调用只考虑一次（见文件开头）。
   * @param ready 界面能显示（目录里标着 ready）。
   */
  report(sessionId: string, report: PanelReport, ready: boolean): void {
    this.store.report(sessionId, report)
    const key = `${sessionId}\n${report.callId}`
    if (this.considered.has(key)) return
    const sidebar = this.sidebar
    if (sidebar === undefined) return
    const allowed = autoOpenAllowed({
      enabled: this.options.autoOpenEnabled(),
      available: true,
      ready,
      onScreen: sidebar.mounted.getSnapshot() === sessionId,
      viewportWidth: this.options.viewportWidth(),
      report,
    })
    if (!allowed) return
    this.considered.add(key)
    if (this.paused(sessionId)) return
    try {
      // 页签已经开着、右栏展开着或者它正被看见：openTab 会切到它，不调；内容和标题自己跟着换。
      const open = sidebar.tabsIn(sessionId).some((tab) => tab.kind === PANEL_KIND)
      if (open && (sidebar.isExpanded() || this.watchOf(sessionId).seen > 0)) return
      sidebar.openTab(PANEL_KIND)
    } catch (error) {
      this.options.onOpenError(error)
    }
  }

  /**
   * 「在右侧打开」：恢复这个会话的自动打开，点名这一次，打开页签（开着就切过去）。
   * @returns 页签打开了没有（右栏不在、会话不在屏幕上、右栏出错时为 false，恢复和点名照样记下）。
   */
  show(sessionId: string, entry: PanelEntry): boolean {
    this.resume(sessionId)
    this.store.pin(sessionId, entry)
    const sidebar = this.sidebar
    if (sidebar === undefined || sidebar.mounted.getSnapshot() !== sessionId) return false
    try {
      sidebar.openTab(PANEL_KIND)
      return true
    } catch (error) {
      this.options.onOpenError(error)
      return false
    }
  }

  /** 用户自己收起了右栏（页签标题看到的）或者关掉了页签（关闭钩子）：这个会话暂停自动打开。 */
  pause(sessionId: string): void {
    const watch = this.watchOf(sessionId)
    if (watch.paused) return
    watch.paused = true
    this.notifyWatch(watch)
  }

  /**
   * 页签内容正被看见（右栏展开着、选中的是它，或者它浮在外面）：恢复这个会话的自动打开。
   * @returns 不再被看见（或者内容拆掉）时调用的函数。
   */
  seen(sessionId: string): () => void {
    const watch = this.watchOf(sessionId)
    watch.seen += 1
    this.resume(sessionId)
    let released = false
    return () => {
      if (released) return
      released = true
      watch.seen -= 1
    }
  }

  /** 这个会话的自动打开是不是暂停着。 */
  paused(sessionId: string): boolean {
    return this.watches.get(sessionId)?.paused === true
  }

  /** 订阅一个会话「暂停没有」的变化（给 useSyncExternalStore）。 */
  subscribePaused(sessionId: string, listener: () => void): () => void {
    const watch = this.watchOf(sessionId)
    watch.listeners.add(listener)
    return () => { watch.listeners.delete(listener) }
  }

  private resume(sessionId: string): void {
    const watch = this.watchOf(sessionId)
    if (!watch.paused) return
    watch.paused = false
    this.notifyWatch(watch)
  }

  private watchOf(sessionId: string): SessionWatch {
    let watch = this.watches.get(sessionId)
    if (watch === undefined) {
      watch = { paused: false, seen: 0, listeners: new Set() }
      this.watches.set(sessionId, watch)
    }
    return watch
  }

  private notifyWatch(watch: SessionWatch): void {
    for (const listener of [...watch.listeners]) listener()
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}
