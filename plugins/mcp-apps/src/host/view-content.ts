/**
 * 从 resources/read 的结果里取出界面文档：地址要对得上、MIME 类型要是 MCP App 的、大小要在上限以内。
 */
import { RESOURCE_MIME_TYPE } from '../shared/mcp-apps.ts'

/** 取到了，或者取不到的原因。 */
export type ViewContent =
  | { ok: true; html: string; bytes: number; meta: unknown }
  | { ok: false; problem: 'missing' | 'mime' | 'too-large' | 'encoding' }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** MIME 类型比较：不分大小写，忽略空白。 */
export function isAppMimeType(value: unknown): boolean {
  return typeof value === 'string' && value.toLowerCase().replace(/\s+/g, '') === RESOURCE_MIME_TYPE
}

/**
 * @param result resources/read 的结果。
 * @param uri 要的资源地址。
 * @param maxBytes 字节上限。
 */
export function pickViewContent(result: unknown, uri: string, maxBytes: number): ViewContent {
  const contents = isRecord(result) && Array.isArray(result.contents) ? result.contents : []
  const item = contents.find((entry): entry is Record<string, unknown> => isRecord(entry) && entry.uri === uri)
  if (item === undefined) return { ok: false, problem: 'missing' }
  if (!isAppMimeType(item.mimeType)) return { ok: false, problem: 'mime' }
  let html: string
  if (typeof item.text === 'string') {
    html = item.text
  } else if (typeof item.blob === 'string') {
    // base64 解出来的字节数大约是字符数的四分之三，先粗查一遍，免得解一个巨大的串。
    if (item.blob.length * 0.75 > maxBytes + 4) return { ok: false, problem: 'too-large' }
    try {
      html = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(item.blob, 'base64'))
    } catch {
      return { ok: false, problem: 'encoding' }
    }
  } else {
    return { ok: false, problem: 'encoding' }
  }
  const bytes = Buffer.byteLength(html)
  if (bytes > maxBytes) return { ok: false, problem: 'too-large' }
  return { ok: true, html, bytes, meta: item._meta }
}

/** resources/list 的结果里找同一个地址的那一项，取它的 `_meta`（内容项没带 `_meta.ui` 时的退路）。 */
export function listedResourceMeta(result: unknown, uri: string): unknown {
  const resources = isRecord(result) && Array.isArray(result.resources) ? result.resources : []
  const item = resources.find((entry): entry is Record<string, unknown> => isRecord(entry) && entry.uri === uri)
  return item?._meta
}

/** 内容项的 `_meta` 里有没有 `ui`。 */
export function hasUiMeta(meta: unknown): boolean {
  return isRecord(meta) && isRecord(meta.ui)
}
