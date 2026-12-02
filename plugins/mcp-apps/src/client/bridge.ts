/**
 * 界面和宿主之间的消息桥（宿主这一侧）。按 MCP Apps 规范写的最小一套，同时认 2026-01-26 和 2025-11-21。
 * 不碰 DOM：发消息、调宿主路由、计时都由调用方传进来，单测直接跑。
 *
 * 规矩：
 *   - 界面先发 ui/initialize，宿主回能力和上下文；收到 ui/notifications/initialized 之前，宿主不主动发任何东西。
 *   - 入参：tool-input-partial（限频）在前，tool-input 只发一次；结果和取消二选一，只发一次。
 *   - 界面能发的请求逐个放行（见 README.md 的消息表）：tools/call、resources/read 转给宿主一半把关；
 *     ui/request-display-mode 回当前的 inline；ping 回 {}；认得但不支持的回 -32000，不认识的回 -32601。
 *   - tools/call、resources/read 要等产生界面的那次调用有了结果、而且结果不是错误才放行：模型还在写入参、在等审批，
 *     或者结果是错误（被取消、拒绝、没批准、被 guard 或审查拦下、工具自己出错，不看错误码）的时候一律回 -32000
 *     （界面照样能拿到入参和结果，显示不受影响）。
 *   - 实际生效的 CSP 里放开了 frame 域名的界面只能显示：tools/call、resources/read 一律回 -32000，
 *     握手时也不声明 serverTools、serverResources（内框能导航到那些域名，新页面在代理页数到第二次加载以前能冒充界面）。
 *   - notifications/message 只记日志（限流、限长）；界面的任何内容都不进对话、不到模型。
 *   - 界面发来的消息每个框每秒最多处理 MAX_MESSAGES_PER_SECOND 条，超出的丢掉（请求也不回）。
 *   - kill() 以后（框被导航走了）不再发任何消息、不再处理任何消息。
 */
import {
  LATEST_PROTOCOL_VERSION, METHOD, PROTOCOL_VERSIONS, REJECTED_REQUESTS, RPC_ERROR, STANDARD_METHOD,
  type CallToolResult, type ResourceCsp,
} from '../shared/mcp-apps.ts'

export type JsonRpcId = string | number

/** 发给界面、或者界面发来的一条 JSON-RPC 消息。 */
export interface JsonRpcMessage {
  jsonrpc: '2.0'
  id?: JsonRpcId
  method?: string
  params?: unknown
  result?: unknown
  error?: { code: number; message: string }
}

/** 宿主上下文（hostContext），形状见规范。 */
export type HostContext = Record<string, unknown>

/** 调宿主路由失败时抛这个，message 是可以给界面看的一句话。 */
export class BridgeCallError extends Error {}

export interface BridgeDeps {
  /** 发一条消息给这个界面（调用方只发给这一个框的 contentWindow）。 */
  post(message: JsonRpcMessage): void
  hostInfo: { name: string; version: string }
  /** 实际生效的外部域名，写进 hostCapabilities.sandbox.csp；frameDomains 不为空时这个界面只能显示。 */
  csp: ResourceCsp
  /** 现在的宿主上下文。 */
  hostContext(): HostContext
  /** 替界面调同一个服务的工具（宿主一半再把关一遍）。 */
  callTool(name: string, args: Record<string, unknown> | undefined): Promise<CallToolResult>
  /** 替界面读同一个服务的资源。 */
  readResource(uri: string): Promise<{ contents: unknown[] }>
  /** 记一条界面日志。 */
  log(entry: { level: string; logger?: string; data: unknown }): void
  /** 界面报了新的尺寸。 */
  onSize(size: { width?: number; height?: number }): void
  /** 握手完成（收到 initialize 以后）。 */
  onInitialized?(info: { protocolVersion: string; requested?: string; appInfo?: unknown }): void
  /** 排查用的事件。 */
  onEvent?(event: string, detail?: unknown): void
  /** 界面代调工具时入参的字节上限。 */
  maxCallArgumentBytes: number
  /** tool-input-partial 的最短间隔（毫秒），缺省 150。 */
  partialIntervalMs?: number
  setTimer?(fn: () => void, ms: number): () => void
  now?(): number
}

export type BridgePhase = 'waiting' | 'initializing' | 'ready' | 'closed' | 'dead'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isId = (value: unknown): value is JsonRpcId => typeof value === 'string' || typeof value === 'number'

const finite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined

const byteLength = (text: string): number => new TextEncoder().encode(text).length

/** 同时进行的工具调用和资源读取的上限。 */
const MAX_IN_FLIGHT = 4
/** 每个框每秒最多处理多少条界面发来的消息。 */
export const MAX_MESSAGES_PER_SECOND = 200
/** 那次调用还没有成功的结果（还没做完，或者结果是错误）时回给界面的话。 */
export const NOT_READY_MESSAGE = '这次工具调用还没有成功的结果（还没做完，或者被拒绝、取消、拦下、出错），界面现在不能调工具、读资源'
/** 放开了 frame 域名的界面调工具、读资源时回给界面的话。 */
export const DISPLAY_ONLY_MESSAGE = '这个界面放开了子框地址，只能显示，不能调工具、读资源'
/** 日志限流：每 10 秒最多 10 条，单条最多 2000 个字符。 */
const LOG_WINDOW_MS = 10_000
const LOG_PER_WINDOW = 10
const LOG_MAX_CHARS = 2000

export class AppBridge {
  phase: BridgePhase = 'waiting'
  /** 协商好的协议版本。 */
  protocolVersion: string | undefined
  private partial: Record<string, unknown> | undefined
  private partialSentJson: string | undefined
  private cancelPartialTimer: (() => void) | undefined
  private lastPartialAt = Number.NEGATIVE_INFINITY
  private input: Record<string, unknown> | undefined
  private inputSent = false
  private result: CallToolResult | undefined
  private cancelled: string | undefined
  private finalSent = false
  private pendingContext: HostContext | undefined
  private nextId = 1
  private inFlight = 0
  private logWindowStart = Number.NEGATIVE_INFINITY
  private logCount = 0
  private logDropped = 0
  private messageWindowStart = Number.NEGATIVE_INFINITY
  private messageCount = 0
  private messagesDropped = 0
  private readonly setTimer: (fn: () => void, ms: number) => () => void
  private readonly now: () => number
  /** 实际生效的 CSP 里放开了 frame 域名：只能显示，不能代调工具、读资源。 */
  readonly displayOnly: boolean

  private readonly deps: BridgeDeps

  constructor(deps: BridgeDeps) {
    this.deps = deps
    this.displayOnly = deps.csp.frameDomains.length > 0
    this.setTimer = deps.setTimer ?? ((fn, ms) => {
      const timer = setTimeout(fn, ms)
      return () => clearTimeout(timer)
    })
    this.now = deps.now ?? Date.now
  }

  /** 收到界面发来的一条消息（调用方已经核对过它来自这个框）。 */
  receive(data: unknown): void {
    if (this.phase === 'dead' || this.phase === 'closed') return
    if (!this.admit()) return
    if (!isRecord(data) || data.jsonrpc !== '2.0') return
    const id = data.id
    if (typeof data.method === 'string') {
      if (isId(id)) {
        // 处理请求时不管出什么意外都只回一个错误，不能变成未处理的拒绝。
        this.handleRequest(id, data.method, data.params).catch(() => {
          try {
            this.fail(id, RPC_ERROR.rejected, '宿主出错')
          } catch {
            // 框已经没了：什么都不做。
          }
        })
      }
      else if (id === undefined) this.handleNotification(data.method, data.params)
      return
    }
    // 界面对宿主请求（ui/resource-teardown）的回复：这一轮不等回复，收到就算。
    if (isId(id) && ('result' in data || 'error' in data)) this.deps.onEvent?.('response', { id })
  }

  /** 模型还在写入参：现在能给的部分入参。 */
  setToolInputPartial(args: Record<string, unknown>): void {
    if (this.input !== undefined || this.inputSent || this.finalSent || this.cancelled !== undefined) return
    this.partial = args
    if (this.phase !== 'ready') return
    const wait = this.lastPartialAt + (this.deps.partialIntervalMs ?? 150) - this.now()
    if (wait <= 0) {
      this.sendPartial()
    } else if (this.cancelPartialTimer === undefined) {
      this.cancelPartialTimer = this.setTimer(() => {
        this.cancelPartialTimer = undefined
        this.sendPartial()
      }, wait)
    }
  }

  /** 入参写完了。只认第一次。 */
  setToolInput(args: Record<string, unknown>): void {
    if (this.input !== undefined || this.inputSent) return
    this.input = args
    this.stopPartialTimer()
    this.flush()
  }

  /** 工具结果。和取消二选一，只认第一次。 */
  setToolResult(result: CallToolResult): void {
    if (this.result !== undefined || this.cancelled !== undefined) return
    this.result = result
    this.flush()
  }

  /** 调用被取消、中断或没批准。 */
  setToolCancelled(reason: string): void {
    if (this.result !== undefined || this.cancelled !== undefined) return
    this.cancelled = reason
    this.stopPartialTimer()
    this.flush()
  }

  /** 宿主上下文有变化（主题、宽度）。 */
  setHostContext(changed: HostContext): void {
    if (this.phase === 'ready') this.notify(METHOD.hostContextChanged, changed)
    else if (this.phase === 'initializing') this.pendingContext = { ...this.pendingContext, ...changed }
  }

  /** 卸载前：发 ui/resource-teardown（不等回复，DSH 的视图卸载不能延后），然后不再发别的。 */
  teardown(): void {
    if (this.phase === 'initializing' || this.phase === 'ready') {
      this.send({ jsonrpc: '2.0', id: `host-${this.nextId++}`, method: METHOD.resourceTeardown, params: {} })
    }
    this.stop('closed')
  }

  /** 框被导航走了：立刻停，不再发也不再收。 */
  kill(): void {
    this.stop('dead')
  }

  /** 总的限流：这一秒里还能不能再处理一条。换到新的一秒时，把上一秒丢掉的条数记一笔日志。 */
  private admit(): boolean {
    const now = this.now()
    if (now - this.messageWindowStart >= 1000) {
      if (this.messagesDropped > 0) {
        this.deps.log({ level: 'warning', data: `界面一秒内发来的消息超过 ${MAX_MESSAGES_PER_SECOND} 条，丢掉了 ${this.messagesDropped} 条` })
        this.deps.onEvent?.('messages-dropped', { count: this.messagesDropped })
      }
      this.messageWindowStart = now
      this.messageCount = 0
      this.messagesDropped = 0
    }
    if (this.messageCount >= MAX_MESSAGES_PER_SECOND) {
      this.messagesDropped += 1
      return false
    }
    this.messageCount += 1
    return true
  }

  /** 界面现在能不能代调工具、读资源：产生界面的那次调用有了结果，而且结果不是错误（不看错误码），也不是取消。 */
  private mayUseServer(): boolean {
    return this.result !== undefined && this.result.isError !== true && this.cancelled === undefined
  }

  /** tools/call、resources/read 共用的把关；不放行时回错误并返回 false。 */
  private admitServerRequest(id: JsonRpcId): boolean {
    if (this.displayOnly) {
      this.fail(id, RPC_ERROR.rejected, DISPLAY_ONLY_MESSAGE)
      return false
    }
    if (!this.mayUseServer()) {
      this.fail(id, RPC_ERROR.rejected, NOT_READY_MESSAGE)
      return false
    }
    return true
  }

  private stop(phase: 'closed' | 'dead'): void {
    if (this.phase === 'dead') return
    this.phase = phase
    this.stopPartialTimer()
  }

  private stopPartialTimer(): void {
    this.cancelPartialTimer?.()
    this.cancelPartialTimer = undefined
  }

  private send(message: JsonRpcMessage): void {
    if (this.phase === 'dead' || this.phase === 'closed') return
    this.deps.post(message)
  }

  private reply(id: JsonRpcId, result: unknown): void {
    this.send({ jsonrpc: '2.0', id, result })
  }

  private fail(id: JsonRpcId, code: number, message: string): void {
    this.send({ jsonrpc: '2.0', id, error: { code, message } })
  }

  private notify(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params })
  }

  private sendPartial(): void {
    if (this.phase !== 'ready' || this.inputSent || this.input !== undefined || this.partial === undefined) return
    const json = JSON.stringify(this.partial)
    if (json === this.partialSentJson) return
    this.partialSentJson = json
    this.lastPartialAt = this.now()
    this.notify(METHOD.toolInputPartial, { arguments: this.partial })
  }

  /** 握手完成以后，按顺序把攒着的东西发出去。 */
  private flush(): void {
    if (this.phase !== 'ready') return
    if (this.pendingContext !== undefined) {
      this.notify(METHOD.hostContextChanged, this.pendingContext)
      this.pendingContext = undefined
    }
    if (!this.inputSent && this.input === undefined && this.cancelled === undefined) this.sendPartial()
    if (!this.inputSent && this.input !== undefined) {
      this.stopPartialTimer()
      this.notify(METHOD.toolInput, { arguments: this.input })
      this.inputSent = true
    }
    if (this.finalSent) return
    if (this.result !== undefined && this.inputSent) {
      this.notify(METHOD.toolResult, this.result)
      this.finalSent = true
    } else if (this.cancelled !== undefined) {
      this.notify(METHOD.toolCancelled, { reason: this.cancelled })
      this.finalSent = true
    }
  }

  private async handleRequest(id: JsonRpcId, method: string, params: unknown): Promise<void> {
    if (method === METHOD.initialize) return this.initialize(id, params)
    if (method === STANDARD_METHOD.ping) return this.reply(id, {})
    if (this.phase === 'waiting') return this.fail(id, RPC_ERROR.rejected, '界面还没有完成初始化')
    switch (method) {
      case STANDARD_METHOD.toolsCall: return this.toolsCall(id, params)
      case STANDARD_METHOD.resourcesRead: return this.resourcesRead(id, params)
      // 规范：宿主回实际生效的显示方式。这一轮只有行内，一律回 inline，不切换。
      case METHOD.requestDisplayMode: return this.reply(id, { mode: 'inline' })
      default: break
    }
    this.deps.onEvent?.('rejected-request', { method })
    if (REJECTED_REQUESTS.includes(method)) return this.fail(id, RPC_ERROR.rejected, '宿主不支持这个请求')
    return this.fail(id, RPC_ERROR.methodNotFound, '没有这个方法')
  }

  private initialize(id: JsonRpcId, params: unknown): void {
    if (this.phase !== 'waiting') return this.fail(id, RPC_ERROR.rejected, '已经初始化过了')
    const requested = isRecord(params) && typeof params.protocolVersion === 'string' ? params.protocolVersion : undefined
    const protocolVersion = (PROTOCOL_VERSIONS as readonly string[]).includes(requested ?? '') ? (requested as string) : LATEST_PROTOCOL_VERSION
    this.protocolVersion = protocolVersion
    this.phase = 'initializing'
    this.reply(id, {
      protocolVersion,
      hostInfo: this.deps.hostInfo,
      // 只声明这一轮真的支持的：代调工具、代读资源（只能显示的界面不声明）、收日志；沙箱写实际生效的外部域名，
      // 权限一概不给。不声明 openLinks、message、updateModelContext、downloadFile、sampling。
      hostCapabilities: {
        ...(this.displayOnly ? {} : { serverTools: {}, serverResources: {} }),
        logging: {},
        sandbox: { permissions: {}, csp: this.deps.csp },
      },
      hostContext: this.deps.hostContext(),
    })
    this.deps.onInitialized?.({
      protocolVersion,
      ...(requested === undefined ? {} : { requested }),
      ...(isRecord(params) && params.appInfo !== undefined ? { appInfo: params.appInfo } : {}),
    })
  }

  private handleNotification(method: string, params: unknown): void {
    switch (method) {
      case METHOD.initialized:
        if (this.phase === 'initializing') {
          this.phase = 'ready'
          this.flush()
        }
        return
      case METHOD.sizeChanged: {
        if (this.phase === 'waiting' || !isRecord(params)) return
        const width = finite(params.width)
        const height = finite(params.height)
        if (width !== undefined || height !== undefined) {
          this.deps.onSize({ ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) })
        }
        return
      }
      case STANDARD_METHOD.log:
        if (this.phase !== 'waiting') this.log(params)
        return
      default:
        // ui/notifications/request-teardown 等：这一轮不处理，只留个记号。
        this.deps.onEvent?.('ignored-notification', { method })
    }
  }

  private async toolsCall(id: JsonRpcId, params: unknown): Promise<void> {
    if (!isRecord(params) || typeof params.name !== 'string' || params.name === '') {
      return this.fail(id, RPC_ERROR.invalidParams, '参数不对')
    }
    const args = params.arguments
    if (args !== undefined && !isRecord(args)) return this.fail(id, RPC_ERROR.invalidParams, '参数不对')
    if (!this.admitServerRequest(id)) return
    // 先查并发上限，再序列化入参（序列化可能很贵）；结构化克隆允许循环引用，序列化失败回参数不对。
    if (this.inFlight >= MAX_IN_FLIGHT) return this.fail(id, RPC_ERROR.rejected, '同时进行的调用太多')
    if (args !== undefined) {
      let text: string | undefined
      try {
        text = JSON.stringify(args)
      } catch {
        text = undefined
      }
      if (text === undefined) return this.fail(id, RPC_ERROR.invalidParams, '参数不能序列化成 JSON')
      if (byteLength(text) > this.deps.maxCallArgumentBytes) return this.fail(id, RPC_ERROR.rejected, '参数太大')
    }
    this.inFlight += 1
    try {
      const result = await this.deps.callTool(params.name, args)
      this.reply(id, result)
    } catch (error) {
      this.fail(id, RPC_ERROR.rejected, error instanceof BridgeCallError ? error.message : '调用失败')
    } finally {
      this.inFlight -= 1
    }
  }

  private async resourcesRead(id: JsonRpcId, params: unknown): Promise<void> {
    if (!isRecord(params) || typeof params.uri !== 'string' || params.uri === '') {
      return this.fail(id, RPC_ERROR.invalidParams, '参数不对')
    }
    if (!this.admitServerRequest(id)) return
    if (this.inFlight >= MAX_IN_FLIGHT) return this.fail(id, RPC_ERROR.rejected, '同时进行的调用太多')
    this.inFlight += 1
    try {
      this.reply(id, await this.deps.readResource(params.uri))
    } catch (error) {
      this.fail(id, RPC_ERROR.rejected, error instanceof BridgeCallError ? error.message : '读取失败')
    } finally {
      this.inFlight -= 1
    }
  }

  private log(params: unknown): void {
    if (!isRecord(params)) return
    const now = this.now()
    if (now - this.logWindowStart >= LOG_WINDOW_MS) {
      this.logWindowStart = now
      this.logCount = 0
    }
    if (this.logCount >= LOG_PER_WINDOW) {
      this.logDropped += 1
      return
    }
    this.logCount += 1
    let text: string
    try {
      text = typeof params.data === 'string' ? params.data : JSON.stringify(params.data) ?? ''
    } catch {
      text = '（无法序列化）'
    }
    const dropped = this.logDropped
    this.logDropped = 0
    this.deps.log({
      level: typeof params.level === 'string' ? params.level.slice(0, 20) : 'info',
      ...(typeof params.logger === 'string' ? { logger: params.logger.slice(0, 40) } : {}),
      data: `${text.length > LOG_MAX_CHARS ? `${text.slice(0, LOG_MAX_CHARS)}…` : text}${dropped > 0 ? `（此前丢掉 ${dropped} 条）` : ''}`,
    })
  }
}
