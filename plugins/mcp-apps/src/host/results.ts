/**
 * 当场截下的完整工具结果（含 structuredContent），只放在内存里，按调用编号存。
 *
 * DSH 的持久化事件只存给模型的文字，structuredContent 只在执行当场有（tools/result 钩子里的 value）。
 * 界面要完整结果时到这里取；取不到（过期、被挤掉、宿主重启过、历史回放）就只给文字。
 * 有条数上限和过期时间；单条太大的不存。
 */
import type { CallToolResult } from '../shared/mcp-apps.ts'

export interface ResultStoreOptions {
  /** 最多存多少条，超出时挤掉最早的。 */
  maxEntries: number
  /** 存多久（毫秒）。 */
  ttlMs: number
  /** 单条结果序列化以后的字节上限，超过就不存。 */
  maxEntryBytes: number
  /** 当前时间，测试时换掉。 */
  now?: () => number
}

interface Entry {
  toolName: string
  result: CallToolResult
  expiresAt: number
}

export class ResultStore {
  private readonly entries = new Map<string, Entry>()
  private readonly now: () => number

  private readonly options: ResultStoreOptions

  constructor(options: ResultStoreOptions) {
    this.options = options
    this.now = options.now ?? Date.now
  }

  /**
   * 存一条。
   * @param callId 工具调用编号。
   * @param toolName DSH 里的工具名，取的时候要对得上。
   * @param value 工具执行当场的值（MCP 工具是 { content, structuredContent? }）。
   * @returns 存下了没有。
   */
  put(callId: string, toolName: string, value: unknown): boolean {
    const result = toCallToolResult(value)
    if (result === undefined) return false
    let size: number
    try {
      size = Buffer.byteLength(JSON.stringify(result))
    } catch {
      return false
    }
    if (size > this.options.maxEntryBytes) return false
    this.prune()
    this.entries.delete(callId)
    this.entries.set(callId, { toolName, result, expiresAt: this.now() + this.options.ttlMs })
    while (this.entries.size > this.options.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
    return true
  }

  /** 取一条；编号和工具名都要对得上，过期的当作没有。 */
  get(callId: string, toolName: string): CallToolResult | undefined {
    const entry = this.entries.get(callId)
    if (entry === undefined) return undefined
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(callId)
      return undefined
    }
    return entry.toolName === toolName ? entry.result : undefined
  }

  /** 现在存着几条（测试用）。 */
  get size(): number {
    this.prune()
    return this.entries.size
  }

  private prune(): void {
    const now = this.now()
    for (const [callId, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(callId)
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 把工具执行当场的值整理成 CallToolResult；不像 MCP 结果的返回 undefined。 */
export function toCallToolResult(value: unknown): CallToolResult | undefined {
  if (!isRecord(value) || !Array.isArray(value.content)) return undefined
  return {
    content: value.content,
    ...(isRecord(value.structuredContent) ? { structuredContent: value.structuredContent } : {}),
  }
}
