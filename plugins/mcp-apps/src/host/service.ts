/**
 * 宿主一半的核心：几条路由、目录、只给界面调用的工具名单、截下的完整结果、带界面的调用走到了哪一步。
 * 不直接碰 DSH：DSH 的服务由 src/index.ts 接进来，这里只用传进来的接口，方便单测。
 *
 * 路由的把关（每次都重新查，不信浏览器传来的东西）：
 *   - view：只下发目录里登记过的（服务，工具）的界面；查 MIME 类型和大小；下发的是代理页（见 proxy-page.ts），
 *     界面文档嵌在里面；域名校验以后才拼进 CSP 响应头。
 *   - call：按产生界面的工具认出服务；放开了 frame 域名的界面只能显示，一律拒；那次调用要已经执行完、结果不是错误
 *     （这个进程里没见过的调用不拦，由浏览器一半按对话记录把关）；要调的工具必须在这个服务现在的工具列表里、
 *     界面能调（见 catalog.ts 的 isAppCallable）；入参和结果都有大小上限；按服务限流；失败时回给界面的错误不带内部细节。
 *   - resource：只读同一个服务的资源，同样的把关（只能显示、调用结果），限流，有大小上限。
 *   - log：只记进宿主日志，限流、限长，不进对话。
 *
 * 工具名归谁（服务名互为前缀时也不认错）：受管的服务名里没有连着的两个下划线、也不以下划线结尾，
 * 所以一个工具名最多一个受管的服务认得上；前缀后面的部分以下划线开头或含连着的两个下划线时，
 * 它也可能是名字更长的别的服务的工具，这种「有歧义」的名字不显示界面、不截结果，从模型那里拿不拿掉见 isHidden。
 */
import { emptyCsp, type CallToolResult } from '../shared/mcp-apps.ts'
import {
  ERROR_CODE, type ApiError, type CatalogResponse, type CatalogView, type ErrorCode, type LogRequest, type ViewCallRef,
} from '../shared/protocol.ts'
import type { ViewTool } from './catalog.ts'
import type { DshGuardDenial } from './dsh-contracts.ts'
import { TOOL_NAME, type Limits, type PanelConfig } from './config.ts'
import { buildCspHeader, intersectCsp, parseUiResourceMeta, type DomainAllowlist } from './domains.ts'
import { proxyPageHtml } from './proxy-page.ts'
import { RateLimiter } from './rate-limit.ts'
import { describeError, redactSecrets } from './redact.ts'
import { ResultStore, toCallToolResult } from './results.ts'
import type { Logger, ServerRuntime } from './server-runtime.ts'
import { isAmbiguousToolName, toolNamePrefix } from './tool-names.ts'
import { hasUiMeta, listedResourceMeta, pickViewContent } from './view-content.ts'

export interface McpAppsServiceOptions {
  runtimes: ReadonlyMap<string, ServerRuntime>
  allowlist: DomainAllowlist
  limits: Limits
  /** 右栏「界面」页签的设置，原样放进目录给浏览器一半；不给时自动打开。 */
  panel?: PanelConfig
  logger: Logger
  /** DSH 里现在登记着的工具名（全局视图）。 */
  registeredToolNames(): string[]
  /** DSH 的 MCP 管理器里现在有的服务名（含不归这个插件管的）；拿不到时返回空数组。 */
  knownServerNames?(): string[]
  now?: () => number
}

/** 这些日志级别照记，别的写成 info。 */
const LOG_LEVELS = new Set(['debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency'])

/** 给界面看的错误信息：只说是哪一类，不带内部细节。 */
const ERROR_MESSAGE: Record<ErrorCode, string> = {
  invalid: '请求的格式不对',
  'not-found': '找不到这个界面',
  denied: '这个工具不让界面调用',
  'not-ready': '这次工具调用还没有成功的结果（还没做完，或者被拒绝、取消、拦下、出错），界面现在不能调工具、读资源',
  'display-only': '这个界面放开了子框地址，只能显示，不能调工具、读资源',
  unavailable: '服务现在没连上',
  'rate-limited': '调用太频繁，请稍后再试',
  'too-large': '内容太大',
  failed: '调用失败',
}

/** 记多少次带界面的调用走到了哪一步（超出时挤掉最早的）。 */
const MAX_TRACKED_CALLS = 10_000
/** 调用编号、会话编号的长度上限。 */
const MAX_ID_LENGTH = 200

/** 这个插件的 guard 拒绝时记在结果上的错误身份（DSH 的 ToolGuardDenial.info）。 */
export const GUARD_ERROR = { name: 'JxMcpAppsGuardError', code: 'JX_MCP_APPS_TOOL_DENIED' } as const

/**
 * 一次带界面的调用走到了哪一步：pending 进了 DSH 的管线（审批、guard 在后面）；dispatched 批准了、开始执行；
 * allowed 执行完、结果不是错误；refused 没执行（拒绝、取消、没批准、被 guard 或审查拦下），或者执行了但结果是错误
 * （执行中被中断、工具自己出错）。只有 allowed 时界面才能代调工具、读资源。
 */
export type CallStage = 'pending' | 'dispatched' | 'allowed' | 'refused'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isId = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_ID_LENGTH

/** 会话和调用编号拼成的键。 */
const callKey = (sessionId: string, callId: string): string => `${sessionId}\n${callId}`

/** 返回一段 JSON，不许缓存。 */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}

function apiError(code: ErrorCode, status: number): Response {
  const body: ApiError = { error: { code, message: ERROR_MESSAGE[code] } }
  return json(body, status)
}

/** 界面文档以外的回应（出错时）：也放进沙箱，纯文字。 */
function plain(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'content-security-policy': "sandbox; default-src 'none'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  })
}

/** 代理页的固定响应头（CSP 另加）。 */
export const VIEW_HEADERS: Readonly<Record<string, string>> = {
  'content-type': 'text/html; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'SAMEORIGIN',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=(), display-capture=(), payment=(), usb=()',
}

export class McpAppsService {
  readonly results: ResultStore
  private readonly limiter: RateLimiter
  private readonly logs: RateLimiter
  private readonly droppedLogs = new Map<string, number>()
  private readonly stages = new Map<string, { toolName: string; stage: CallStage }>()
  private readonly noted = new Set<string>()
  /** 下发时实际生效的 CSP 里有 frame 域名的界面（DSH 里的工具名）：只能显示。 */
  private readonly framedViews = new Set<string>()

  private readonly options: McpAppsServiceOptions

  constructor(options: McpAppsServiceOptions) {
    this.options = options
    const { limits } = options
    this.results = new ResultStore({
      maxEntries: limits.maxResultEntries,
      ttlMs: limits.resultTtlSeconds * 1000,
      maxEntryBytes: limits.maxResultBytes,
      ...(options.now === undefined ? {} : { now: options.now }),
    })
    this.limiter = new RateLimiter({ perMinute: limits.callsPerMinute, ...(options.now === undefined ? {} : { now: options.now }) })
    this.logs = new RateLimiter({ perMinute: limits.logsPerMinute, ...(options.now === undefined ? {} : { now: options.now }) })
  }

  // -------------------------------------------------------------------------
  // 工具名归谁

  /** 认得上这个工具名的受管服务（只看前缀；受管的服务名规则保证最多一个）。 */
  private managedOwner(toolName: string): ServerRuntime | undefined {
    for (const runtime of this.options.runtimes.values()) {
      if (toolName.startsWith(toolNamePrefix(runtime.name))) return runtime
    }
    return undefined
  }

  /** 不归这个插件管的服务里，有没有哪个的名字前缀也认得上这个工具名。 */
  private claimedByOther(toolName: string): boolean {
    let names: string[] = []
    try {
      names = this.options.knownServerNames?.() ?? []
    } catch {
      names = []
    }
    return names.some(name => !this.options.runtimes.has(name) && toolName.startsWith(toolNamePrefix(name)))
  }

  /** 同一件事只记一次日志。 */
  private note(key: string, message: string): void {
    if (this.noted.has(key)) return
    if (this.noted.size > 10_000) this.noted.clear()
    this.noted.add(key)
    this.options.logger.warn(message)
  }

  /** 按 DSH 里的工具名找带界面的工具：只认受管的、现在连着的服务，名字有歧义的不认。 */
  lookupView(toolName: string): { runtime: ServerRuntime; view: ViewTool } | undefined {
    const runtime = this.managedOwner(toolName)
    if (runtime === undefined || isAmbiguousToolName(runtime.name, toolName)) return undefined
    const view = runtime.catalog?.views.get(toolName)
    return view !== undefined && runtime.isReady() ? { runtime, view } : undefined
  }

  // -------------------------------------------------------------------------
  // 目录

  /** 目录：连着的服务给出现在的界面；没连着的服务只给这个进程里见过的界面，标成显示不了。 */
  catalog(): CatalogResponse {
    const views: CatalogView[] = []
    for (const runtime of this.options.runtimes.values()) {
      if (runtime.isReady() && runtime.catalog !== undefined) {
        for (const view of runtime.catalog.views.values()) {
          const resource = runtime.resources.get(view.resourceUri)
          const meta = resource?.meta ?? parseUiResourceMeta(undefined)
          const { effective, missing } = intersectCsp(meta.csp, this.options.allowlist)
          views.push({
            toolName: view.toolName,
            server: runtime.name,
            tool: view.tool,
            ...(resource?.ok === true ? { state: 'ready' as const } : { state: 'unavailable' as const, reason: 'resource-invalid' as const }),
            missingDomains: missing,
            csp: effective,
            ...(meta.prefersBorder === undefined ? {} : { prefersBorder: meta.prefersBorder }),
            toolInfo: view.toolInfo,
          })
        }
      } else {
        for (const view of runtime.knownViews.values()) {
          views.push({
            toolName: view.toolName,
            server: runtime.name,
            tool: view.tool,
            state: 'unavailable',
            reason: runtime.unavailableReason(),
            missingDomains: [],
            csp: emptyCsp(),
          })
        }
      }
    }
    return {
      views,
      maxFrameHeight: this.options.limits.maxFrameHeight,
      maxCallArgumentBytes: this.options.limits.maxCallArgumentBytes,
      panel: { autoOpen: this.options.panel?.autoOpen ?? true },
    }
  }

  // -------------------------------------------------------------------------
  // 只给界面调用的工具

  /** 要从模型那里拿掉的工具（只返回 DSH 里登记着的名字）。规则见 isHidden。 */
  hiddenToolNames(): string[] {
    const registered = this.options.registeredToolNames()
    const out: string[] = []
    for (const name of registered) if (this.isHidden(name)) out.push(name)
    return out
  }

  /**
   * 这个名字该不该从模型那里拿掉：
   *   - 没有受管的服务认得上它（不归这个插件管）：不拿掉。
   *   - 受管的服务认得上、名字没有歧义：目录列着它就按 visibility 定；目录还没建好或还没跟上（没列着），先拿掉。
   *   - 名字有歧义（也可能是名字更长的别的服务的）：受管服务的目录说它只给界面调用，宁可先拿掉（记日志）；
   *     目录说模型能用，不拿掉；目录没列着（或还没建好）时，DSH 里有别的服务认得上它就不拿掉，没有就当成受管服务的、先拿掉。
   */
  isHidden(toolName: string): boolean {
    const runtime = this.managedOwner(toolName)
    if (runtime === undefined) return false
    const catalog = runtime.catalog
    const hidden = catalog !== undefined && catalog.listedPublic.has(toolName) ? catalog.modelHidden.has(toolName) : undefined
    if (!isAmbiguousToolName(runtime.name, toolName)) return hidden ?? true
    if (hidden !== undefined) {
      if (!hidden) return false
      this.note(`hidden:${toolName}`, `jx-mcp-apps：工具名 ${toolName} 有歧义（也可能是别的服务的），服务 ${runtime.name} 说它只给界面调用，先从模型那里拿掉`)
      return true
    }
    if (this.claimedByOther(toolName)) return false
    this.note(`unlisted:${toolName}`, `jx-mcp-apps：工具名 ${toolName} 有歧义，服务 ${runtime.name} 的目录还没列它、也没有别的服务认得上它，先从模型那里拿掉`)
    return true
  }

  /** 拒绝模型调这个工具的理由；不拒绝时为 undefined。 */
  denial(toolName: string): string | undefined {
    if (!this.isHidden(toolName)) return undefined
    return `工具 ${toolName} 只给 MCP 服务自己的界面调用（或者它的服务刚连上、工具清单还没核对完），模型不能直接调用。`
  }

  /** 全局 guard：名单里的工具一律拒绝，拒绝带上名字和错误码（记在结果的 error.info 上，界面那边认得出这是拒绝）。 */
  guardDenial(toolName: string): DshGuardDenial | undefined {
    const reason = this.denial(toolName)
    return reason === undefined ? undefined : { reason, info: { ...GUARD_ERROR } }
  }

  // -------------------------------------------------------------------------
  // 带界面的调用走到了哪一步（DSH 的工具管线：pre-execute → 审批 → guard → execute → post-execute → result）

  private setStage(sessionId: string, callId: string, toolName: string, stage: CallStage): void {
    const key = callKey(sessionId, callId)
    this.stages.delete(key)
    this.stages.set(key, { toolName, stage })
    while (this.stages.size > MAX_TRACKED_CALLS) {
      const oldest = this.stages.keys().next().value
      if (oldest === undefined) break
      this.stages.delete(oldest)
    }
  }

  /** tools/pre-execute：进了管线，还没审批。 */
  onPreExecute(sessionId: string, callId: string, toolName: string): void {
    if (this.lookupView(toolName) === undefined) return
    this.setStage(sessionId, callId, toolName, 'pending')
  }

  /** tools/execute：审批和 guard 都过了，开始执行。 */
  onExecute(sessionId: string, callId: string, toolName: string): void {
    const entry = this.stages.get(callKey(sessionId, callId))
    if (entry === undefined ? this.lookupView(toolName) === undefined : entry.toolName !== toolName) return
    this.setStage(sessionId, callId, toolName, 'dispatched')
  }

  /** tools/result：执行过、结果不是错误的才算有了结果；没执行过的、结果是错误的（不管有没有错误码、是什么码）一律不算。 */
  onResult(sessionId: string, callId: string, toolName: string, isError: boolean): void {
    const entry = this.stages.get(callKey(sessionId, callId))
    if (entry === undefined ? this.lookupView(toolName) === undefined : entry.toolName !== toolName) return
    this.setStage(sessionId, callId, toolName, entry?.stage === 'dispatched' && !isError ? 'allowed' : 'refused')
  }

  /** 这次调用现在走到哪一步；这个进程里没见过（宿主重启以前的历史、被挤掉的）时为 undefined。 */
  stageOf(sessionId: string, callId: string, toolName: string): CallStage | undefined {
    const entry = this.stages.get(callKey(sessionId, callId))
    return entry !== undefined && entry.toolName === toolName ? entry.stage : undefined
  }

  // -------------------------------------------------------------------------
  // 截下完整结果

  /** tools/result 钩子：带界面的工具成功时，把执行当场的值存下来（按会话加调用编号）。 */
  captureResult(sessionId: string, callId: string, toolName: string, isError: boolean, value: unknown): void {
    if (isError || this.lookupView(toolName) === undefined) return
    this.results.put(callKey(sessionId, callId), toolName, value)
  }

  /** 写日志之前抹掉所有服务的凭据值（现在的和刚换下来的）。 */
  redact(text: string): string {
    const secrets: string[] = []
    for (const runtime of this.options.runtimes.values()) secrets.push(...runtime.knownSecrets())
    return redactSecrets(text, secrets)
  }

  // -------------------------------------------------------------------------
  // 路由

  /** GET catalog */
  async handleCatalog(): Promise<Response> {
    return json(this.catalog())
  }

  /** GET view?tool= */
  async handleView(request: Request): Promise<Response> {
    const toolName = new URL(request.url).searchParams.get('tool') ?? ''
    const found = this.lookupView(toolName)
    if (found === undefined) return plain('找不到这个界面，或者它的服务现在没连上。', 404)
    const { runtime, view } = found
    if (runtime.resources.get(view.resourceUri)?.ok === false) return plain('这个界面的资源格式不对，显示不了。', 502)
    let read: unknown
    try {
      read = await runtime.readResource(view.resourceUri)
    } catch (error) {
      this.options.logger.warn(`jx-mcp-apps：读服务 ${runtime.name} 的界面资源失败：${runtime.redact(describeError(error))}`)
      return plain('界面资源读不出来。', 502)
    }
    const content = pickViewContent(read, view.resourceUri, this.options.limits.maxViewBytes)
    if (!content.ok) {
      this.options.logger.warn(`jx-mcp-apps：服务 ${runtime.name} 的界面资源 ${view.resourceUri} 不能用：${content.problem}`)
      return plain('这个界面的资源格式不对，显示不了。', 502)
    }
    let meta = content.meta
    if (!hasUiMeta(meta)) {
      meta = listedResourceMeta(await runtime.listResources().catch(() => undefined), view.resourceUri)
    }
    const { effective } = intersectCsp(parseUiResourceMeta(meta).csp, this.options.allowlist)
    // 放开了 frame 域名的界面只能显示：记下来，call、resource 路由一律拒（这个进程里一直记着）。
    if (effective.frameDomains.length > 0) this.framedViews.add(toolName)
    return new Response(proxyPageHtml(content.html), {
      status: 200,
      headers: { ...VIEW_HEADERS, 'content-security-policy': buildCspHeader(effective) },
    })
  }

  /**
   * call 和 resource 共用的把关：请求里的那次调用要认得出服务，界面不是只能显示的，那次调用已经有了成功的结果。
   * @returns 认出来的服务；不合格时返回给浏览器的回应。
   */
  private gate(body: Record<string, unknown>): { runtime: ServerRuntime } | { response: Response } {
    const { tool, callId, sessionId } = body as Partial<ViewCallRef>
    if (typeof tool !== 'string' || !isId(callId) || !isId(sessionId)) return { response: apiError(ERROR_CODE.invalid, 400) }
    const found = this.lookupView(tool)
    if (found === undefined) return { response: apiError(ERROR_CODE.unavailable, 409) }
    if (this.isFramed(tool, found.runtime, found.view)) {
      this.options.logger.info(`jx-mcp-apps：拒绝了服务 ${found.runtime.name} 的界面请求（这个界面放开了 frame 域名，只能显示）`)
      return { response: apiError(ERROR_CODE.displayOnly, 403) }
    }
    // 这个进程里没见过的调用（宿主重启以前的历史、被挤出记录的、服务没就绪时没记上的）不在这里拦：
    // 浏览器一半按对话记录把关，只在结果不是错误时放行。
    const stage = this.stageOf(sessionId, callId, tool)
    if (stage !== undefined && stage !== 'allowed') {
      this.options.logger.info(`jx-mcp-apps：拒绝了服务 ${found.runtime.name} 的界面请求（产生界面的那次调用现在是 ${stage}）`)
      return { response: apiError(ERROR_CODE.notReady, 403) }
    }
    return { runtime: found.runtime }
  }

  /**
   * 这个界面实际生效的 CSP 里有没有 frame 域名：按目录预读的声明算一遍，再看这个进程里下发时有没有过。
   * 有就只能显示（内框能导航到那些域名，新页面在代理页数到第二次加载以前能冒充界面）。
   */
  private isFramed(toolName: string, runtime: ServerRuntime, view: ViewTool): boolean {
    if (this.framedViews.has(toolName)) return true
    const meta = runtime.resources.get(view.resourceUri)?.meta ?? parseUiResourceMeta(undefined)
    return intersectCsp(meta.csp, this.options.allowlist).effective.frameDomains.length > 0
  }

  /** POST call */
  async handleCall(request: Request): Promise<Response> {
    const body = await this.readJson(request, this.options.limits.maxCallArgumentBytes + 4096)
    if (body === 'too-large') return apiError(ERROR_CODE.tooLarge, 413)
    if (!isRecord(body)) return apiError(ERROR_CODE.invalid, 400)
    const name = body.name
    const args = body.arguments
    if (typeof name !== 'string' || !TOOL_NAME.test(name)) return apiError(ERROR_CODE.invalid, 400)
    if (args !== undefined && !isRecord(args)) return apiError(ERROR_CODE.invalid, 400)
    if (args !== undefined && Buffer.byteLength(JSON.stringify(args)) > this.options.limits.maxCallArgumentBytes) {
      return apiError(ERROR_CODE.tooLarge, 413)
    }
    const gate = this.gate(body)
    if ('response' in gate) return gate.response
    const { runtime } = gate
    const catalog = runtime.catalog
    if (catalog === undefined || !catalog.listed.has(name) || !catalog.appCallable.has(name)) {
      this.options.logger.info(`jx-mcp-apps：拒绝了服务 ${runtime.name} 的界面调用 ${name}（不在界面能调的工具里）`)
      return apiError(ERROR_CODE.denied, 403)
    }
    if (!this.limiter.take(runtime.name)) return apiError(ERROR_CODE.rateLimited, 429)
    try {
      const raw = await runtime.callTool(name, args)
      const result: CallToolResult | undefined = toCallToolResult(raw)
      if (result === undefined) return apiError(ERROR_CODE.failed, 502)
      // 服务自己回的 isError 结果照转（那是协议里正常的结果，内容是服务给自己的界面的）。
      if (isRecord(raw) && raw.isError === true) result.isError = true
      const text = JSON.stringify({ result })
      if (Buffer.byteLength(text) > this.options.limits.maxCallResultBytes) {
        this.options.logger.warn(`jx-mcp-apps：服务 ${runtime.name} 的界面调用 ${name} 的结果超过 ${this.options.limits.maxCallResultBytes} 字节，没有转给界面`)
        return apiError(ERROR_CODE.tooLarge, 413)
      }
      return new Response(text, {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
      })
    } catch (error) {
      this.options.logger.warn(`jx-mcp-apps：服务 ${runtime.name} 的界面调用 ${name} 失败：${runtime.redact(describeError(error))}`)
      return apiError(ERROR_CODE.failed, 502)
    }
  }

  /** POST resource */
  async handleResource(request: Request): Promise<Response> {
    const body = await this.readJson(request, 8192)
    if (body === 'too-large') return apiError(ERROR_CODE.tooLarge, 413)
    if (!isRecord(body)) return apiError(ERROR_CODE.invalid, 400)
    const uri = body.uri
    if (typeof uri !== 'string' || uri.length === 0 || uri.length > 2048 || /[\s\u0000-\u001f]/.test(uri)) {
      return apiError(ERROR_CODE.invalid, 400)
    }
    const gate = this.gate(body)
    if ('response' in gate) return gate.response
    const { runtime } = gate
    if (!this.limiter.take(runtime.name)) return apiError(ERROR_CODE.rateLimited, 429)
    try {
      const read = await runtime.readResource(uri)
      const contents = isRecord(read) && Array.isArray(read.contents) ? read.contents : []
      const size = Buffer.byteLength(JSON.stringify(contents))
      if (size > this.options.limits.maxViewBytes) return apiError(ERROR_CODE.tooLarge, 413)
      return json({ result: { contents } })
    } catch (error) {
      this.options.logger.warn(`jx-mcp-apps：服务 ${runtime.name} 的界面读资源失败：${runtime.redact(describeError(error))}`)
      return apiError(ERROR_CODE.failed, 502)
    }
  }

  /** GET result?tool=&callId=&sessionId= */
  async handleResult(request: Request): Promise<Response> {
    const params = new URL(request.url).searchParams
    const toolName = params.get('tool') ?? ''
    const callId = params.get('callId')
    const sessionId = params.get('sessionId')
    if (toolName === '' || !isId(callId) || !isId(sessionId)) return apiError(ERROR_CODE.invalid, 400)
    const result = this.results.get(callKey(sessionId, callId), toolName)
    if (result === undefined) return apiError(ERROR_CODE.notFound, 404)
    return json({ result })
  }

  /** POST log */
  async handleLog(request: Request): Promise<Response> {
    const body = await this.readJson(request, 8192)
    if (!isRecord(body)) return apiError(ERROR_CODE.invalid, 400)
    const { tool, level, logger, data } = body as Partial<LogRequest>
    if (typeof tool !== 'string') return apiError(ERROR_CODE.invalid, 400)
    const found = this.lookupView(tool)
    if (found === undefined) return apiError(ERROR_CODE.notFound, 404)
    const server = found.runtime.name
    if (!this.logs.take(server)) {
      this.droppedLogs.set(server, (this.droppedLogs.get(server) ?? 0) + 1)
      return new Response(null, { status: 204 })
    }
    const dropped = this.droppedLogs.get(server) ?? 0
    this.droppedLogs.delete(server)
    const levelText = typeof level === 'string' && LOG_LEVELS.has(level) ? level : 'info'
    const loggerText = typeof logger === 'string' ? ` ${logger.replace(/[^\w.-]/g, '').slice(0, 40)}` : ''
    let text: string
    try {
      text = typeof data === 'string' ? data : JSON.stringify(data) ?? ''
    } catch {
      text = '（无法序列化）'
    }
    const line = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 1000)
    this.options.logger.info(`jx-mcp-apps：界面日志 [${server}/${tool.slice(0, 100)}] ${levelText}${loggerText}：${line}${dropped > 0 ? `（此前因限流丢掉 ${dropped} 条）` : ''}`)
    return new Response(null, { status: 204 })
  }

  /** 读请求体里的 JSON；超过上限返回 'too-large'，不是 JSON 返回 undefined。 */
  private async readJson(request: Request, maxBytes: number): Promise<unknown> {
    let text: string
    try {
      text = await request.text()
    } catch {
      return undefined
    }
    if (Buffer.byteLength(text) > maxBytes) return 'too-large'
    try {
      return JSON.parse(text) as unknown
    } catch {
      return undefined
    }
  }
}
