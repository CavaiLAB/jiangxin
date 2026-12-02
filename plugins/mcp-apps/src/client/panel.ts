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
 * 自动打开：当场的调用、界面能显示、配置开着、这一条所在的会话正显示在屏幕上、窗口不窄于 768px，同时满足时打开页签，
 * 每次调用最多一次（用户关掉以后同一次调用不再自动开）。打开用 DSH 右栏的 openTab：页签按种类只有一个，已经开着就切过去，
 * 右栏收着就展开；不抢输入焦点。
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

/** 这一次报上来的调用可不可以自动打开页签（「每次调用最多一次」由 PanelController 管）。 */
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
}

export interface PanelControllerOptions {
  /** 配置开着（每次判断时现读，目录刷新以后跟着变）。 */
  autoOpenEnabled(): boolean
  /** 窗口宽度。 */
  viewportWidth(): number
  /** 打开失败时记一下（不往外抛：行的渲染不能因为右栏出错而中断）。 */
  onOpenError(error: unknown): void
}

/** 行和页签共用的那一份：数据、右栏在不在、自动打开记到哪了。 */
export class PanelController {
  readonly store = new PanelStore()
  private readonly options: PanelControllerOptions
  private sidebar: SidebarOpener | undefined
  private readonly autoOpened = new Set<string>()
  private readonly listeners = new Set<() => void>()

  constructor(options: PanelControllerOptions) {
    this.options = options
  }

  /** DSH 的右栏到了（它的插件装着时）。返回撤销的函数。 */
  attach(sidebar: SidebarOpener): () => void {
    this.sidebar = sidebar
    this.notify()
    return () => {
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
   * 行报上一次调用；条件都满足时自动打开页签，每次调用最多一次。
   * @param ready 界面能显示（目录里标着 ready）。
   */
  report(sessionId: string, report: PanelReport, ready: boolean): void {
    this.store.report(sessionId, report)
    const key = `${sessionId}\n${report.callId}`
    if (this.autoOpened.has(key)) return
    const sidebar = this.sidebar
    const allowed = autoOpenAllowed({
      enabled: this.options.autoOpenEnabled(),
      available: sidebar !== undefined,
      ready,
      onScreen: sidebar !== undefined && sidebar.mounted.getSnapshot() === sessionId,
      viewportWidth: this.options.viewportWidth(),
      report,
    })
    if (!allowed) return
    this.autoOpened.add(key)
    this.open(sessionId)
  }

  /**
   * 「在右侧打开」：点名这一次，打开页签。
   * @returns 页签打开了没有（右栏不在、会话不在屏幕上、右栏出错时为 false，点名照样记下）。
   */
  show(sessionId: string, entry: PanelEntry): boolean {
    this.store.pin(sessionId, entry)
    return this.open(sessionId)
  }

  private open(sessionId: string): boolean {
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

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}
