#!/usr/bin/env node
// 查不出网构建的界面文件（dist/mcp-app.html）里有没有会被加载的外部地址。
//
// 用法：node examples/plugins/excalidraw/offline/check-artifact.mjs <界面文件> [--json]
// 退出码：0 没有；1 有（逐条列出）；2 用法错误。--json 时把结果按 JSON 打到标准输出（run-local.sh 的检查用）。
//
// 怎么算「会被加载」：
//   1. CDN 的主机名（esm.sh、unpkg.com、jsdelivr 等）在文件里一处都不许出现，哪怕只是文字。
//   2. 页面骨架（去掉内联的 <script>、<style> 以后剩下的部分）里不许有 src、href、importmap、<link>。
//   3. 内联样式里不许有 @import，url(...) 不许指向 http、https 或 // 打头的地址。
//   4. 脚本里不许有把外部地址直接写进加载调用的写法：import("http…")、from "http…"、fetch("http…")、
//      new Worker("http…")、importScripts、new EventSource/WebSocket("http…")。
//   5. 其余出现的绝对地址都要在下面的名单里（逐条写了为什么不会被加载）；名单外的一律算不通过，要人来看。
// 运行时有没有往外发请求，由 run-local.sh 的 mcp-app-offline 步骤在无头浏览器里拦截并计数，这里只查文件。

import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const CDN_HOSTS = ['esm.sh', 'esm.run', 'unpkg.com', 'jsdelivr.net', 'cdnjs.cloudflare.com', 'skypack.dev', 'jspm.io', 'jspm.dev']

/** 允许出现、但不会被加载的地址：[主机, 路径前缀, 类别]。 */
const KNOWN = [
  // XML 和 JSON Schema 的标识符：只是名字，浏览器不会去取
  ['www.w3.org', '/2000/svg', 'XML 命名空间'],
  ['www.w3.org', '/1999/xlink', 'XML 命名空间'],
  ['www.w3.org', '/1999/xhtml', 'XML 命名空间'],
  ['www.w3.org', '/1998/Math/MathML', 'XML 命名空间'],
  ['www.w3.org', '/XML/1998/namespace', 'XML 命名空间'],
  ['json-schema.org', '/', 'JSON Schema 的 $schema 标识符'],
  // 文字链接和报错信息：只有用户点了才在新窗口打开（宿主的沙箱不许开新窗口）
  ['docs.excalidraw.com', '/', '文字链接'],
  ['github.com', '/excalidraw/', '文字链接'],
  ['discord.gg', '/', '文字链接'],
  ['x.com', '/excalidraw', '文字链接'],
  ['youtube.com', '/@excalidraw', '文字链接'],
  ['plus.excalidraw.com', '/blog', '文字链接'],
  ['libraries.excalidraw.com', '/', '文字链接（发布素材库对话框里的说明）'],
  ['mermaid.js.org', '/syntax/', '文字链接（文字转图表对话框里的说明）'],
  ['react.dev', '/errors/', '报错信息里的链接'],
  ['github.com', '/nodeca/', '报错信息、注释里的链接'],
  ['github.com', '/pmndrs/', '报错信息、注释里的链接'],
  // 嵌入元素的地址模板：只有编辑器里有嵌入元素时才拼；界面设了 validateEmbeddable={false}，一律显示成链接、不嵌子框
  ['www.youtube.com', '/', '嵌入元素的地址模板'],
  ['player.vimeo.com', '/', '嵌入元素的地址模板'],
  ['www.figma.com', '/embed', '嵌入元素的地址模板'],
  ['giphy.com', '/embed/', '嵌入元素的地址模板'],
  ['gist.github.com', '/', '嵌入元素的地址模板'],
  ['twitter.com', '/x/status/', '嵌入元素的地址模板'],
  ['platform.twitter.com', '/widgets.js', '嵌入元素的地址模板'],
  ['reddit.com', '/r/', '嵌入元素的地址模板'],
  ['embed.reddit.com', '/widgets.js', '嵌入元素的地址模板'],
]

const ABSOLUTE_URL = /\b(?:https?|wss?):\/\/([A-Za-z0-9.-]+(?::\d+)?)(\/[^\s"'`<>()\\,;{}]*)?/g
const LOAD_CALL = /\b(?:import|fetch|importScripts|Worker|SharedWorker|EventSource|WebSocket)\s*\(\s*["'`](?:(?:https?|wss?):)?\/\//g
const STATIC_IMPORT = /\bfrom\s*["'](?:(?:https?):)?\/\//g

/** 从 start 起找开始标签结尾的 `>`（引号里的不算）；没有时是 -1。 */
function tagEndOf(text, start) {
  let quote = ''
  for (let i = start; i < text.length; i += 1) {
    const char = text[i]
    if (quote !== '') {
      if (char === quote) quote = ''
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (char === '>') {
      return i
    }
  }
  return -1
}

/**
 * 取出某种元素（script 或 style）的开始标签和内容，以及去掉这些内容以后剩下的页面。
 * 不用正则匹配标签，照浏览器解析这两种元素的规则逐个找（不分大小写）：开始标签是 `<script` 后面跟空白、`/` 或 `>`；
 * 内容到下一个 `</script` 为止；结束标签到它后面第一个 `>` 为止（`</script >`、`</SCRIPT>` 都认）。
 * @param {string} html
 * @param {'script' | 'style'} tag
 * @returns {{ tags: string[], bodies: string[], rest: string }}
 */
function extractElements(html, tag) {
  const lower = html.toLowerCase()
  const open = `<${tag}`
  const close = `</${tag}`
  const tags = []
  const bodies = []
  let rest = ''
  let cursor = 0
  let from = 0
  for (;;) {
    const start = lower.indexOf(open, from)
    if (start === -1) break
    const next = lower.charAt(start + open.length)
    if (next !== '' && !' \t\n\f\r/>'.includes(next)) {
      from = start + open.length
      continue
    }
    const tagEnd = tagEndOf(lower, start)
    if (tagEnd === -1) break
    const end = lower.indexOf(close, tagEnd + 1)
    const bodyEnd = end === -1 ? html.length : end
    const closeAt = end === -1 ? -1 : lower.indexOf('>', end)
    const closeEnd = closeAt === -1 ? html.length : closeAt + 1
    tags.push(html.slice(start, tagEnd + 1))
    bodies.push(html.slice(tagEnd + 1, bodyEnd))
    rest += html.slice(cursor, tagEnd + 1) + html.slice(bodyEnd, closeEnd)
    cursor = closeEnd
    from = closeEnd
  }
  return { tags, bodies, rest: rest + html.slice(cursor) }
}

/**
 * @param {string} html 界面文件的内容
 * @returns {{ ok: boolean, problems: string[], cdnHits: Record<string, number>, known: Record<string, number>, bytes: number }}
 *   cdnHits：每个 CDN 主机名在文件里出现了几处（出现了的才列）
 */
export function checkArtifact(html) {
  const problems = []
  const cdnHits = {}
  for (const host of CDN_HOSTS) {
    // 有意在整个文件里按文字数：不管是不是地址、会不会被加载，一处都不许有
    const count = html.split(host).length - 1
    if (count > 0) {
      cdnHits[host] = count
      problems.push(`出现了 CDN 的主机名 ${host}（${count} 处）`)
    }
  }

  const scripts = extractElements(html, 'script')
  const styles = extractElements(scripts.rest, 'style')
  const skeleton = styles.rest
  if (/\b(?:src|href)\s*=/i.test(skeleton)) problems.push('页面骨架里有 src 或 href 属性')
  if (skeleton.toLowerCase().includes('<link')) problems.push('页面骨架里有 <link>')
  if (scripts.tags.some((tag) => /\btype\s*=\s*["']?importmap\b/i.test(tag))) problems.push('有 importmap')
  if (scripts.tags.some((tag) => /\bsrc\s*=/i.test(tag))) problems.push('有带 src 的 <script>')

  for (const css of styles.bodies) {
    if (/@import\b/i.test(css)) problems.push('内联样式里有 @import')
    const external = [...css.matchAll(/url\(\s*["']?((?:(?:https?):)?\/\/[^"')\s]*)/gi)].map((match) => match[1])
    if (external.length > 0) problems.push(`内联样式里的 url() 指向外部地址：${external.slice(0, 5).join('、')}`)
  }

  for (const js of scripts.bodies) {
    const calls = [...js.matchAll(LOAD_CALL), ...js.matchAll(STATIC_IMPORT)].map((match) => js.slice(match.index, match.index + 80))
    if (calls.length > 0) problems.push(`脚本里把外部地址直接写进了加载调用：${calls.slice(0, 5).map((text) => JSON.stringify(text)).join('、')}`)
  }

  const known = {}
  const unknown = new Map()
  for (const match of html.matchAll(ABSOLUTE_URL)) {
    const host = match[1].toLowerCase()
    const path = match[2] ?? '/'
    const entry = KNOWN.find(([knownHost, prefix]) => host === knownHost && path.startsWith(prefix))
    if (entry !== undefined) known[entry[2]] = (known[entry[2]] ?? 0) + 1
    else unknown.set(`${host}${path}`.slice(0, 120), (unknown.get(`${host}${path}`.slice(0, 120)) ?? 0) + 1)
  }
  for (const [url, count] of unknown) problems.push(`名单外的地址：${url}（${count} 处）`)

  return { ok: problems.length === 0, problems, cdnHits, known, bytes: Buffer.byteLength(html) }
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const args = process.argv.slice(2)
  const json = args.includes('--json')
  const file = args.find((arg) => !arg.startsWith('--'))
  if (file === undefined) {
    console.error('用法：node check-artifact.mjs <界面文件> [--json]')
    process.exit(2)
  }
  let html
  try {
    html = readFileSync(file, 'utf8')
  } catch (error) {
    console.error(`check-artifact: 读不了 ${file}：${error.message}`)
    process.exit(2)
  }
  const result = checkArtifact(html)
  if (json) console.log(JSON.stringify(result))
  else {
    console.log(`check-artifact: ${result.ok ? '没有会被加载的外部地址' : '有会被加载的外部地址'}（${result.bytes} 字节）`)
    for (const problem of result.problems) console.log(`  ${problem}`)
    for (const [kind, count] of Object.entries(result.known)) console.log(`  名单内（不会被加载）：${kind} ${count} 处`)
  }
  process.exit(result.ok ? 0 : 1)
}
