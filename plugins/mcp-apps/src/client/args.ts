/**
 * 对话记录里的一条工具调用 → 发给界面的入参和结果（纯函数，不碰 DOM，单测直接跑）。
 *
 * 入参：DSH 的参数视图（PartialArguments）在模型流式写入参时就地增长。
 *   - 写完以前（preparing）：字符串字段给已经写出来的前缀，别的字段写完了才给 → tool-input-partial；
 *   - 写完以后（start / result）：完整的入参 → tool-input，只发一次。
 * 结果：当场截下的完整结果在宿主一半，取不到时（历史回放、宿主重启过）用对话记录里给模型的文字。
 */
import type { CallToolResult } from '../shared/mcp-apps.ts'

/** DSH 参数视图里用到的读法。 */
export interface ArgsView {
  keys(): readonly string[]
  text(key: string): string | undefined
  value(key: string): unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * 从参数视图里读出现在能给的入参。在渲染时调用：DSH 记下读过哪些字段，字段变了才重新渲染。
 * @returns 字符串字段（含还在写的前缀）和已经写完的其他字段。
 */
export function argumentsFromView(view: ArgsView): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of view.keys()) {
    const text = view.text(key)
    if (text !== undefined) {
      out[key] = text
      continue
    }
    const value = view.value(key)
    if (value !== undefined) out[key] = value
  }
  return out
}

/** 解析完整的入参文本；不是 JSON 对象时返回 undefined。 */
export function argumentsFromRaw(raw: string | null | undefined): Record<string, unknown> | undefined {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined
  try {
    const value: unknown = JSON.parse(raw)
    return isRecord(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** 对话记录里一条工具结果用到的字段。 */
export interface RecordedResult {
  content: readonly unknown[]
  isError: boolean
  error?: { code?: string; reason?: string } | undefined
}

/** 用对话记录里给模型的文字拼一个 CallToolResult（只有文字块）。 */
export function resultFromRecord(block: RecordedResult): CallToolResult {
  const content = block.content
    .filter((entry): entry is { type: 'text'; text: string } => isRecord(entry) && entry.type === 'text' && typeof entry.text === 'string')
    .map(entry => ({ type: 'text', text: entry.text }))
  return block.isError ? { content, isError: true } : { content }
}

/** 对话记录里的文字结果（退路提示下面显示用），最多 limit 个字符。 */
export function resultText(block: RecordedResult | undefined, limit = 2000): string {
  if (block === undefined) return ''
  const text = resultFromRecord(block).content.map(entry => (entry as { text: string }).text).join('\n')
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

/**
 * 这条调用是不是被取消、中断或者没批准（工具本身没有跑出结果）。只用来决定给界面发 tool-cancelled 还是 tool-result；
 * 界面能不能代调工具、读资源不看这个，只看结果是不是错误（见 deliveryOf）。
 * @returns 取消的原因（给界面看的一句话）；不是取消时返回 undefined。
 */
export function cancellationOf(block: RecordedResult): string | undefined {
  if (!block.isError) return undefined
  const code = block.error?.code ?? ''
  const lowered = code.toLowerCase()
  if (code === 'APPROVAL_REJECTED') return '用户拒绝了这次调用'
  if (code === 'APPROVAL_CANCELLED') return '审批被取消'
  if (code === 'APPROVAL_UNAVAILABLE') return '没有可用的审批渠道'
  // DSH 的中断：ABORTED（执行中）、ABORTED_BEFORE_DISPATCH（还没开始执行）。
  if (lowered === 'interrupted' || lowered === 'cancelled' || lowered === 'canceled' || lowered.startsWith('aborted')) return '调用被中断'
  return undefined
}

/** 结果阶段要发给界面的东西。 */
export type ResultDelivery =
  /** 取消、中断、没批准：发 tool-cancelled。 */
  | { kind: 'cancelled'; reason: string }
  /** 别的错误（没有错误码的拒绝、审查拦下、工具自己出错等）：发对话记录里的文字，标成错误。 */
  | { kind: 'error'; result: CallToolResult }
  /** 不是错误：先取当场截下的完整结果，取不到用对话记录里的文字。 */
  | { kind: 'success' }

/**
 * 按对话记录决定结果阶段发什么。消息桥只在发出去的结果不是错误时放行界面代调工具、读资源，
 * 所以结果是错误的调用，不管有没有错误码、是什么码，界面都不能代调。
 */
export function deliveryOf(block: RecordedResult): ResultDelivery {
  const reason = cancellationOf(block)
  if (reason !== undefined) return { kind: 'cancelled', reason }
  if (block.isError) return { kind: 'error', result: resultFromRecord(block) }
  return { kind: 'success' }
}
