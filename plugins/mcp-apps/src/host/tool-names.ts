/**
 * MCP 工具在 DSH 里的名字（模型看到的名字，也是对话记录里的工具名）。
 *
 * 照抄 DSH 0.2.2-rc.5 的算法（@deepseek-ai/dsh-mcp-client 的 publicToolName）：
 * 干净的情况是 `mcp__<服务名>__<工具名>`；要替换字符或截到 64 个字符时，后面接上身份的 SHA-256 前 12 位。
 * 这是 DSH 的内部细节，升级 DSH 时要核对；插件也会再用 ctx.tools.get 确认 DSH 里真有这个名字。
 */
import { createHash } from 'node:crypto'

const MAX_PUBLIC_NAME_LENGTH = 64
const INVALID_NAME_CHARS = /[^A-Za-z0-9_-]/g
const HASH_LENGTH = 12

/**
 * @param serverName 服务名（DSH 的规则：`[A-Za-z0-9_-]{1,32}`）。
 * @param rawName 服务自己的工具名。
 * @returns DSH 里的工具名。
 */
export function publicToolName(serverName: string, rawName: string): string {
  const joined = `mcp__${serverName}__${rawName}`
  const normalized = joined.replace(INVALID_NAME_CHARS, '_')
  if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized
  const hash = createHash('sha256').update(`${serverName}\0${rawName}`).digest('hex').slice(0, HASH_LENGTH)
  return `${normalized.slice(0, MAX_PUBLIC_NAME_LENGTH - HASH_LENGTH - 1)}_${hash}`
}

/** 一个服务的工具在 DSH 里共用的名字前缀。 */
export function toolNamePrefix(serverName: string): string {
  return `mcp__${serverName}__`
}

/**
 * 受管的服务名：在 DSH 的规则之外，不许有连着的两个下划线，也不许以下划线结尾。
 * 这样两个受管的服务名互相不会是对方工具名的前缀（`a` 和 `a__b`、`a` 和 `a_` 都分不清），
 * 一个工具名最多只有一个受管的服务认得上。
 */
export function isManageableServerName(serverName: string): boolean {
  return !serverName.includes('__') && !serverName.endsWith('_')
}

/**
 * 这个工具名在受管的服务 serverName 名下是不是有歧义：前缀后面的部分以下划线开头、或者含连着的两个下划线时，
 * 它也可能是名字更长的别的服务（`<serverName>_…`、`<serverName>__…`）的工具。
 * 前缀后面的部分不是这样的，就只可能是 serverName 的工具（受管的服务名见 isManageableServerName）。
 * @param serverName 受管的服务名。
 * @param toolName DSH 里的工具名，要以 toolNamePrefix(serverName) 开头。
 */
export function isAmbiguousToolName(serverName: string, toolName: string): boolean {
  const rest = toolName.slice(toolNamePrefix(serverName).length)
  return rest.startsWith('_') || rest.includes('__')
}
