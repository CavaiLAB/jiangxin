/**
 * 宿主一半用到的 DSH 服务和事件的类型：只抄用到的那几个字段（DSH 0.2.2-rc.5）。
 *
 * 为什么不直接引 DSH 的包：@deepseek-ai/dsh-tools、dsh-agent、dsh-mcp-manager 的类型会连带
 * 十几个 DSH 包进工作区。这里按结构写一份最小的，运行时用的是 DSH 自己的服务。
 * 升级 DSH 时要对着这几个包的源码核一遍（出处写在每一项后面）。
 */
import type {} from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-credentials'

/** 一个 agent（dsh-agent 的 Agent，只用到它的身份；id 就是它所在会话的编号）。 */
export interface DshAgent {
  readonly id: string
}

/** 工具执行（dsh-tools/src/contracts.ts 的 ToolExecution）。 */
export interface DshToolExecution {
  readonly callId: string
  readonly name: string
  readonly arguments: unknown
  readonly agent?: DshAgent
}

/** 工具执行的最终结果（dsh-tools 的 ToolExecutionResult）。 */
export interface DshToolResult {
  readonly isError: boolean
  /** 执行当场的值；MCP 工具是 { content, structuredContent? }。只在 tools/result 钩子里有，不进持久化事件。 */
  readonly value?: unknown
  /** 失败时的说明；审批没通过、被中断时 info.code 是 APPROVAL_REJECTED、ABORTED 这类（dsh-tools/src/error-codes.ts、contracts.ts）。 */
  readonly error?: { readonly message?: string; readonly info?: { readonly name?: string; readonly code?: string } }
}

/** 工具服务（dsh-tools/src/index.ts 的 ToolsService）。 */
export interface DshTools {
  /** 按名字查一个工具（全局视图）；没有登记时为 undefined。 */
  get(name: string): { readonly name: string } | undefined
  /** 全部可见的工具定义（全局视图）。 */
  definitions(): readonly { readonly name: string }[]
  /** 在 agent 作用域里收紧全局工具；名字必须是已经登记的。返回解除的函数。 */
  restrict(filter: { deny: string[] }): () => void
  /**
   * 全局的单调拒绝：返回字符串或 DshGuardDenial 表示拒绝这次调用（dsh-tools 的 ToolGuard、ToolGuardDenial）。
   * 返回解除的函数。
   */
  guard(guard: (exec: DshToolExecution) => string | DshGuardDenial | undefined): () => void
}

/**
 * guard 的结构化拒绝（dsh-tools/src/contracts.ts 的 ToolGuardDenial）：reason 是给模型的那句话，
 * info 是记在结果上的错误身份（result.error.info）。
 */
export interface DshGuardDenial {
  reason: string
  info?: { name: string; code: string }
}

/** MCP 管理器登记的服务条目（dsh-mcp-manager 的 McpServerRegistration，这里只用 Streamable HTTP）。 */
export interface DshMcpRegistration {
  transport: 'streamable-http'
  url: string
  headers: Record<string, string>
  startupTimeoutMs?: number
  toolCallTimeoutMs?: number
}

/** 一个服务的状态（dsh-mcp-manager/src/types.ts 的 McpManagedServerStatus，只列用到的字段）。 */
export type DshMcpStatus =
  | { state: 'connected'; toolCount: number; connectedAt: number }
  | { state: 'connecting'; attempt: number }
  | { state: 'reconnecting'; attempt: number; lastError: string }
  | { state: 'waiting-credentials'; lastError: string }
  | { state: 'failed'; reason: string; lastError?: string }
  | { state: 'closed' }
  | { state: 'disabled' }

/** MCP 管理器（dsh-mcp-manager/src/index.ts）。 */
export interface DshMcpManager {
  /** 插件登记一个服务，跟着插件的生命周期；返回撤销的函数。 */
  register(name: string, entry: DshMcpRegistration): () => void
  /** 现在的服务和状态。 */
  list(): { name: string; status: DshMcpStatus }[]
}

/** agent 登记表（dsh-agent/src/index.ts 的 AgentRegistry）。 */
export interface DshAgents {
  list(): DshAgent[]
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    tools: DshTools
    mcpManager: DshMcpManager
    agents: DshAgents
  }
  interface Events {
    /** dsh-mcp-manager/src/types.ts */
    'mcp-manager/status'(name: string, status: DshMcpStatus): void | Promise<void>
    /** dsh-tools/src/events.ts：进了管线、审批以前（waterfall，要返回 next() 的结果）。 */
    'tools/pre-execute'(exec: DshToolExecution, next: () => Promise<unknown>): Promise<unknown>
    /** dsh-tools/src/events.ts：审批和 guard 都过了、开始执行（waterfall，要返回 next() 的结果）。 */
    'tools/execute'(exec: DshToolExecution, next: () => Promise<unknown>): Promise<unknown>
    /** dsh-tools/src/events.ts：冻结的最终结果，监听者出错不影响调用。 */
    'tools/result'(exec: DshToolExecution, result: DshToolResult): undefined
    /** dsh-tools/src/events.ts：登记、撤销或作用域收紧有变化。 */
    'tools/change'(): void
    /** dsh-agent/src/runtime-types.ts */
    'agent/created'(payload: { agent: DshAgent }): undefined | Promise<undefined>
    /** dsh-agent/src/runtime-types.ts */
    'agent/disposed'(payload: { agent: DshAgent }): void
  }
}
