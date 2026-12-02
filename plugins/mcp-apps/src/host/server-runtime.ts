/**
 * 一个服务在宿主一半里的全部状态：界面用的那条连接、工具目录、界面资源的声明。
 *
 * 连接跟着 DSH 那条走：DSH 报 connected 才连（连上以后建目录），DSH 报别的状态就断开、目录清空。
 * 这样重连、退避、等凭据都以 DSH 的为准，两边看到的「服务在不在」一致。
 * 凭据引用更新时立刻断开（不再用旧令牌），DSH 那边连上以后再按新值连。
 * 连接意外断开、而 DSH 那边还连着时，自己按 1、2、4…30 秒退避重试。
 * 断开或换了凭据以后，旧的凭据值还留一小段时间（RETIRED_SECRET_MS）用来脱敏：晚到的错误里可能还带着它。
 */
import type { UnavailableReason } from '../shared/protocol.ts'
import { buildServerCatalog, type ServerCatalog, type ViewTool } from './catalog.ts'
import type { Limits, ServerConfig } from './config.ts'
import { parseUiResourceMeta, type UiResourceMeta } from './domains.ts'
import type { DshMcpStatus } from './dsh-contracts.ts'
import { describeError, redactSecrets } from './redact.ts'
import { credentialRefsIn, resolveTemplates } from './templates.ts'
import type { UiSession, UiSessionFactory } from './ui-session.ts'
import { hasUiMeta, listedResourceMeta, pickViewContent } from './view-content.ts'

/** 宿主一半写日志用的最小接口（Cordis 的 ctx.logger 满足它）。 */
export interface Logger {
  info(message: string): void
  warn(message: string): void
  error(message: string): void
}

/** 一个界面资源的情况：读得出来、格式对不对，声明了哪些外部域名。 */
export interface ResourceInfo {
  ok: boolean
  meta: UiResourceMeta
  /** 读不出来或格式不对的原因（只写日志）。 */
  problem?: string
}

export interface ServerRuntimeDeps {
  factory: UiSessionFactory
  /** 按引用名取凭据；取不到返回 undefined。 */
  resolveCredential(ref: string): Promise<string | undefined>
  logger: Logger
  limits: Limits
  /** 目录或状态有变化。 */
  onChange(): void
  /** 定时器，测试时换掉。返回取消的函数。 */
  setTimer?(fn: () => void, ms: number): () => void
  /** 当前时间，测试时换掉。 */
  now?(): number
}

export type RuntimeState = 'idle' | 'connecting' | 'ready' | 'waiting-credentials' | 'disconnected' | 'failed'

const defaultTimer = (fn: () => void, ms: number): (() => void) => {
  const timer = setTimeout(fn, ms)
  timer.unref?.()
  return () => clearTimeout(timer)
}

/** 最长的重试间隔。 */
const MAX_RETRY_MS = 30_000
/** 断开或换凭据以后，旧的凭据值还留多久用来脱敏。 */
export const RETIRED_SECRET_MS = 10 * 60_000

export class ServerRuntime {
  state: RuntimeState = 'idle'
  /** 现在的目录；没连上时为 undefined。 */
  catalog: ServerCatalog | undefined
  /** 界面资源的情况，按地址。 */
  resources = new Map<string, ResourceInfo>()
  /** 这个进程里见过的带界面的工具（断开以后也留着，好让历史记录里的那一条显示退路提示）。 */
  readonly knownViews = new Map<string, ViewTool>()
  private reason: UnavailableReason = 'connecting'
  private session: UiSession | undefined
  private generation = 0
  private chain: Promise<void> = Promise.resolve()
  private managerConnected = false
  private secrets: string[] = []
  /** 换下来的凭据值和留到什么时候。 */
  private retired: Array<{ secrets: string[]; until: number }> = []
  private retry = 0
  private cancelRetry: (() => void) | undefined
  private disposed = false
  private readonly refs: Set<string>
  private readonly setTimer: (fn: () => void, ms: number) => () => void
  private readonly now: () => number

  readonly name: string
  readonly config: ServerConfig
  private readonly deps: ServerRuntimeDeps

  constructor(name: string, config: ServerConfig, deps: ServerRuntimeDeps) {
    this.name = name
    this.config = config
    this.deps = deps
    this.refs = new Set([config.url, ...Object.values(config.headers)].flatMap(credentialRefsIn))
    this.setTimer = deps.setTimer ?? defaultTimer
    this.now = deps.now ?? Date.now
  }

  /** 现在能不能用。 */
  isReady(): boolean {
    return this.state === 'ready' && this.session !== undefined && this.catalog !== undefined
  }

  /** 显示不了界面的原因（isReady 为假时有意义）。 */
  unavailableReason(): UnavailableReason {
    return this.reason
  }

  /** DSH 那条连接的状态变了。 */
  onManagerStatus(status: DshMcpStatus | undefined): Promise<void> {
    const connected = status?.state === 'connected'
    const was = this.managerConnected
    this.managerConnected = connected
    if (connected) {
      // 已经连着：工具数可能变了，重新拉一次目录；没连着：去连。
      if (was && this.isReady()) return this.enqueue(() => this.refresh(this.generation))
      if (this.state === 'connecting' || this.isReady()) return this.chain
      return this.enqueue(() => this.connect())
    }
    return this.enqueue(() => this.disconnect(reasonOf(status)))
  }

  /** 凭据库里某个引用的值变了。 */
  onCredentialUpdated(ref: string): Promise<void> {
    if (!this.refs.has(ref)) return this.chain
    return this.enqueue(async () => {
      await this.disconnect('connecting')
      await this.connect()
    })
  }

  /** 读一个资源（界面文档或界面要读的资源）。 */
  async readResource(uri: string): Promise<unknown> {
    return this.requireSession().readResource(uri, this.config.toolCallTimeoutMs)
  }

  /** 列资源（内容项没带 `_meta.ui` 时找声明用）。 */
  async listResources(): Promise<unknown> {
    return this.requireSession().listResources(this.config.toolCallTimeoutMs)
  }

  /** 替界面调一个工具。调用前的把关在路由里做。 */
  async callTool(name: string, args: Record<string, unknown> | undefined): Promise<unknown> {
    return this.requireSession().callTool(name, args, this.config.toolCallTimeoutMs)
  }

  /** 写日志之前抹掉这条连接用到的凭据值（现在的，和刚换下来、还没过期的）。 */
  redact(text: string): string {
    return redactSecrets(text, this.knownSecrets())
  }

  /** 现在的凭据值加上还没过期的旧值。 */
  knownSecrets(): string[] {
    const now = this.now()
    this.retired = this.retired.filter(entry => entry.until > now)
    return [...this.secrets, ...this.retired.flatMap(entry => entry.secrets)]
  }

  /** 插件卸载。 */
  async dispose(): Promise<void> {
    this.disposed = true
    this.generation += 1
    this.cancelRetry?.()
    this.cancelRetry = undefined
    await this.enqueue(() => this.dropSession())
  }

  private requireSession(): UiSession {
    if (!this.isReady() || this.session === undefined) throw new Error(`服务 ${this.name} 现在没连上`)
    return this.session
  }

  private enqueue(op: () => Promise<void>): Promise<void> {
    const run = this.chain.then(op)
    this.chain = run.catch((error: unknown) => {
      this.deps.logger.error(`jx-mcp-apps：服务 ${this.name} 的界面连接出错：${this.redact(describeError(error))}`)
    })
    return this.chain
  }

  private setState(state: RuntimeState, reason?: UnavailableReason): void {
    const changed = this.state !== state || (reason !== undefined && reason !== this.reason)
    this.state = state
    if (reason !== undefined) this.reason = reason
    if (changed) this.deps.onChange()
  }

  private async connect(): Promise<void> {
    if (this.disposed || !this.managerConnected) return
    this.cancelRetry?.()
    this.cancelRetry = undefined
    const generation = ++this.generation
    this.setState('connecting', 'connecting')
    const resolved = await resolveTemplates(this.config.url, this.config.headers, this.deps.resolveCredential)
    if (generation !== this.generation) return
    if (!resolved.ok) {
      this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 在等凭据（${resolved.missing.join('、')}），界面先不连`)
      this.setState('waiting-credentials', 'waiting-credentials')
      return
    }
    if (this.secrets.length > 0) this.retired.push({ secrets: this.secrets, until: this.now() + RETIRED_SECRET_MS })
    this.secrets = resolved.secrets
    try {
      const session = await this.deps.factory({
        url: resolved.url,
        headers: resolved.headers,
        timeoutMs: this.config.startupTimeoutMs,
        onClose: () => { void this.onSessionClosed(generation) },
        onToolsChanged: () => { void this.enqueue(() => this.refresh(generation)) },
      })
      if (generation !== this.generation) {
        await session.close().catch(() => undefined)
        return
      }
      this.session = session
      await this.loadCatalog(generation)
      if (generation !== this.generation) return
      this.retry = 0
      this.setState('ready')
      const views = this.catalog?.views.size ?? 0
      this.deps.logger.info(`jx-mcp-apps：服务 ${this.name} 的界面连接已建立，带界面的工具 ${views} 个`)
    } catch (error) {
      if (generation !== this.generation) return
      this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的界面连接没建起来：${this.redact(describeError(error))}`)
      await this.dropSession()
      this.catalog = undefined
      this.setState('disconnected', 'disconnected')
      this.scheduleRetry()
    }
  }

  private async refresh(generation: number): Promise<void> {
    if (generation !== this.generation || this.session === undefined) return
    try {
      await this.loadCatalog(generation)
    } catch (error) {
      if (generation !== this.generation) return
      this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的工具目录刷新失败：${this.redact(describeError(error))}`)
      this.generation += 1
      await this.dropSession()
      this.catalog = undefined
      this.setState('disconnected', 'disconnected')
      this.scheduleRetry()
    }
  }

  /** 拉工具列表、预读每个界面资源（只留声明，不留 HTML），建目录。 */
  private async loadCatalog(generation: number): Promise<void> {
    const session = this.session
    if (session === undefined) return
    const timeout = this.config.toolCallTimeoutMs
    const tools = await session.listTools(timeout)
    const catalog = buildServerCatalog(this.name, tools, {
      appToolAllow: this.config.appToolAllow,
      appToolDeny: this.config.appToolDeny,
      maxViewResources: this.deps.limits.maxViewResources,
    })
    if (catalog.ambiguous.length > 0) {
      this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的这些工具名有歧义（也可能是名字更长的别的服务的工具），不显示界面、不截结果：${catalog.ambiguous.join('、')}`)
    }
    if (catalog.overLimit.length > 0) {
      this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的界面资源超过 ${this.deps.limits.maxViewResources} 个，这些工具不显示界面：${catalog.overLimit.join('、')}`)
    }
    const resources = new Map<string, ResourceInfo>()
    let listing: unknown
    for (const uri of catalog.resourceUris) {
      try {
        const content = pickViewContent(await session.readResource(uri, timeout), uri, this.deps.limits.maxViewBytes)
        if (!content.ok) {
          resources.set(uri, { ok: false, meta: parseUiResourceMeta(undefined), problem: content.problem })
          this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的界面资源 ${uri} 不能用：${content.problem}`)
          continue
        }
        let meta = content.meta
        if (!hasUiMeta(meta)) {
          listing ??= await session.listResources(timeout).catch(() => undefined)
          meta = listedResourceMeta(listing, uri)
        }
        const parsed = parseUiResourceMeta(meta)
        if (parsed.invalid.length > 0) {
          this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的界面资源 ${uri} 声明了不合格的外部域名，已丢掉：${parsed.invalid.join('；')}`)
        }
        resources.set(uri, { ok: true, meta: parsed })
      } catch (error) {
        resources.set(uri, { ok: false, meta: parseUiResourceMeta(undefined), problem: 'read' })
        this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的界面资源 ${uri} 读不出来：${this.redact(describeError(error))}`)
      }
    }
    if (generation !== this.generation) return
    this.catalog = catalog
    this.resources = resources
    for (const view of catalog.views.values()) this.knownViews.set(view.toolName, view)
    this.deps.onChange()
  }

  private async disconnect(reason: UnavailableReason): Promise<void> {
    this.generation += 1
    this.cancelRetry?.()
    this.cancelRetry = undefined
    this.retry = 0
    await this.dropSession()
    const hadCatalog = this.catalog !== undefined
    this.catalog = undefined
    this.resources = new Map()
    const state: RuntimeState = reason === 'waiting-credentials' ? 'waiting-credentials'
      : reason === 'failed' ? 'failed'
        : reason === 'connecting' ? 'idle' : 'disconnected'
    this.setState(state, reason)
    if (hadCatalog) this.deps.onChange()
  }

  private onSessionClosed(generation: number): Promise<void> {
    return this.enqueue(async () => {
      if (generation !== this.generation || this.disposed) return
      this.deps.logger.warn(`jx-mcp-apps：服务 ${this.name} 的界面连接断了`)
      this.generation += 1
      await this.dropSession()
      this.catalog = undefined
      this.setState('disconnected', 'disconnected')
      this.scheduleRetry()
    })
  }

  private scheduleRetry(): void {
    if (this.disposed || !this.managerConnected) return
    const delay = Math.min(MAX_RETRY_MS, 1000 * 2 ** this.retry)
    this.retry += 1
    this.cancelRetry?.()
    this.cancelRetry = this.setTimer(() => {
      this.cancelRetry = undefined
      void this.enqueue(() => this.connect())
    }, delay)
  }

  private async dropSession(): Promise<void> {
    const session = this.session
    this.session = undefined
    if (this.secrets.length > 0) this.retired.push({ secrets: this.secrets, until: this.now() + RETIRED_SECRET_MS })
    this.secrets = []
    if (session !== undefined) await session.close().catch(() => undefined)
  }
}

/** DSH 那条连接的状态 → 显示不了的原因。 */
function reasonOf(status: DshMcpStatus | undefined): UnavailableReason {
  switch (status?.state) {
    case 'waiting-credentials': return 'waiting-credentials'
    case 'failed': return 'failed'
    case 'closed':
    case 'disabled': return 'disconnected'
    default: return 'connecting'
  }
}
