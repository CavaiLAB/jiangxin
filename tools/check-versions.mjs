#!/usr/bin/env node
// 核对版本矩阵（仓库根的 versions.json）：
//
//   1. 每一项的 value 和它的真正来源（source）一致；
//   2. 别处跟着写的同一个值（also）和它一致；
//   3. 说明文档 docs/17-versions.md 里写着每一项现在的值；
//   4. CI 工作流 .github/workflows/contracts.yml 的触发路径包含上面读到的每个文件，改了任何一处都会跑这项核对。
//
// 只读文件，不改任何东西；不一致就列出来，以非零退出。只用 Node 自带的模块。
// 用法（在仓库根）：pnpm run versions:check。说明见 docs/17-versions.md。

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const MATRIX = 'versions.json'
const DOC = 'docs/17-versions.md'
const WORKFLOW = '.github/workflows/contracts.yml'
const SELF = 'tools/check-versions.mjs'
// 匠心的版本号：发布前写「未发布（主干）」，发布后照协作约定第 7 节写 vYYYY.M.D、vYYYY.M.D-N 或 vYYYY.M.D-beta.N，月和日不补零。
const RELEASE = /^v\d{4}\.[1-9]\d?\.[1-9]\d?(?:-[1-9]\d*|-beta\.[1-9]\d*)?$/
const UNRELEASED = '未发布（主干）'

const problems = []
const texts = new Map()

/** 读仓库里的文件；读不到记一条问题，返回 null。 */
function read(file) {
  if (texts.has(file)) return texts.get(file)
  const path = join(root, ...file.split('/'))
  const text = existsSync(path) ? readFileSync(path, 'utf8') : null
  if (text === null) problems.push(`读不到 ${file}`)
  texts.set(file, text)
  return text
}

/** RFC 6901 的 JSON Pointer：/a/b~1c 取 a 下的 "b/c"。 */
function pointer(value, path) {
  if (path === '') return value
  let node = value
  for (const raw of path.slice(1).split('/')) {
    const key = raw.replaceAll('~1', '/').replaceAll('~0', '~')
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, key)) return undefined
    node = node[key]
  }
  return node
}

function unquote(text) {
  const trimmed = text.trim()
  return /^(['"]).*\1$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed
}

/** 工作流里 actions/checkout 取某个仓库的那一步的 ref。 */
function checkoutRef(text, repository) {
  const lines = text.split('\n')
  const refs = []
  lines.forEach((line, index) => {
    const match = /^(\s*)repository:\s*(.+?)\s*$/.exec(line)
    if (match === null || unquote(match[2]) !== repository) return
    const indent = match[1].length
    // 同一个 with: 块里、缩进相同的几行
    const block = []
    for (let i = index - 1; i >= 0 && (lines[i].trim() === '' || lines[i].search(/\S/) >= indent); i--) block.push(lines[i])
    for (let i = index + 1; i < lines.length && (lines[i].trim() === '' || lines[i].search(/\S/) >= indent); i++) block.push(lines[i])
    for (const item of block) {
      const ref = /^(\s*)ref:\s*(.+?)\s*$/.exec(item)
      if (ref !== null && ref[1].length === indent) refs.push(unquote(ref[2]))
    }
  })
  return refs
}

/** pnpm-workspace.yaml 的 catalog 里，键以 prefix 开头的那些值。 */
function catalogValues(text, prefix) {
  const values = []
  let inCatalog = false
  for (const line of text.split('\n')) {
    if (/^catalog:\s*$/.test(line)) {
      inCatalog = true
      continue
    }
    if (inCatalog && /^\S/.test(line)) break
    if (!inCatalog || line.trim() === '' || line.trim().startsWith('#')) continue
    const entry = /^\s+(['"]?)([^'"]+)\1:\s*(.+?)\s*(?:#.*)?$/.exec(line)
    if (entry !== null && entry[2].startsWith(prefix)) values.push(unquote(entry[3]))
  }
  return values
}

/** 按一条 source 或 also 的说法，从文件里取出值（可能有几处）。 */
function extract(locator, expected) {
  const text = read(locator.file)
  if (text === null) return null
  let values
  if (typeof locator.json === 'string') {
    let json
    try {
      json = JSON.parse(text)
    } catch (error) {
      problems.push(`${locator.file} 不是合法的 JSON：${error.message}`)
      return null
    }
    const value = pointer(json, locator.json)
    values = value === undefined ? [] : [value]
  } else if (typeof locator.checkout === 'string') {
    values = checkoutRef(text, locator.checkout)
  } else if (typeof locator.with === 'string') {
    values = [...text.matchAll(new RegExp(`^\\s*${locator.with.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(.+?)\\s*$`, 'gm'))].map((match) => unquote(match[1]))
  } else if (typeof locator.element === 'string') {
    values = [...text.matchAll(new RegExp(`<${locator.element}>([^<]*)</${locator.element}>`, 'g'))].map((match) => match[1].trim())
  } else if (typeof locator.pattern === 'string') {
    values = [...text.matchAll(new RegExp(locator.pattern, 'gm'))].map((match) => match[1])
  } else if (typeof locator.catalogPrefix === 'string') {
    values = catalogValues(text, locator.catalogPrefix)
  } else if (locator.contains === true) {
    values = text.includes(expected) ? [expected] : []
  } else {
    problems.push(`${MATRIX} 里有一处来源的写法认不出：${JSON.stringify(locator)}`)
    return null
  }
  if (typeof locator.prefix === 'string') {
    values = values.map((value) => (typeof value === 'string' && value.startsWith(locator.prefix) ? value.slice(locator.prefix.length) : value))
  }
  return values
}

function describe(locator) {
  const [how] = Object.entries(locator).filter(([key]) => key !== 'file' && key !== 'prefix')
  return how === undefined ? locator.file : `${locator.file}（${how[0]}: ${JSON.stringify(how[1])}）`
}

/** 一处来源取出的值和矩阵里的值比。 */
function compare(item, locator, role) {
  const values = extract(locator, item.value)
  if (values === null) return
  if (values.length === 0) {
    problems.push(`${item.id}：在${role} ${describe(locator)} 里没找到${locator.contains ? ` ${item.value}` : '这一项'}`)
    return
  }
  if (locator.checkout || locator.with || locator.element || locator.pattern) {
    if (values.length > 1) problems.push(`${item.id}：${role} ${describe(locator)} 里有 ${values.length} 处，应当只有一处`)
  }
  for (const value of new Set(values.map(String))) {
    if (value !== item.value) problems.push(`${item.id}：${MATRIX} 写的是 ${item.value}，${role} ${describe(locator)} 是 ${value}`)
  }
}

/** contracts.yml 的触发路径（pull_request 与 push 两处）。 */
function workflowPaths(text) {
  const lists = []
  let current = null
  let indent = -1
  for (const line of text.split('\n')) {
    const header = /^(\s*)paths:\s*$/.exec(line)
    if (header !== null) {
      current = []
      lists.push(current)
      indent = header[1].length
      continue
    }
    if (current === null) continue
    const item = /^(\s*)-\s*(.+?)\s*$/.exec(line)
    if (item !== null && item[1].length > indent) current.push(unquote(item[2]))
    else if (line.trim() !== '' && !line.trim().startsWith('#')) current = null
  }
  return lists
}

/** 触发路径的通配：** 跨目录，* 不跨。 */
function globMatches(glob, file) {
  const source = glob.split('**').map((part) => part.split('*').map((piece) => piece.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*')
  return new RegExp(`^${source}$`).test(file)
}

// ── 核对开始 ──

let matrix
try {
  matrix = JSON.parse(read(MATRIX) ?? 'null')
} catch (error) {
  problems.push(`${MATRIX} 不是合法的 JSON：${error.message}`)
}

if (matrix !== null && typeof matrix === 'object') {
  if (matrix.jiangxin !== UNRELEASED && !RELEASE.test(matrix.jiangxin ?? '')) {
    problems.push(`${MATRIX} 的 jiangxin 要么是「${UNRELEASED}」，要么是 vYYYY.M.D 这类版本号，现在是 ${JSON.stringify(matrix.jiangxin)}`)
  }
  const items = Array.isArray(matrix.items) ? matrix.items : []
  if (items.length === 0) problems.push(`${MATRIX} 里没有 items`)
  const ids = new Set()
  const files = new Set([MATRIX, DOC, SELF, WORKFLOW])
  for (const item of items) {
    if (typeof item?.id !== 'string' || typeof item.name !== 'string' || typeof item.value !== 'string' || item.value === '' || typeof item.source?.file !== 'string') {
      problems.push(`${MATRIX} 里有一项缺 id、name、value 或 source.file：${JSON.stringify(item)}`)
      continue
    }
    if (ids.has(item.id)) problems.push(`${MATRIX} 里 ${item.id} 出现了两次`)
    ids.add(item.id)
    compare(item, item.source, '真正来源')
    files.add(item.source.file)
    for (const locator of Array.isArray(item.also) ? item.also : []) {
      compare(item, locator, '跟着写的')
      files.add(locator.file)
    }
  }

  // 说明文档里的表要跟着改。
  const doc = read(DOC)
  if (doc !== null) {
    for (const value of [matrix.jiangxin, ...items.map((item) => item.value)]) {
      if (typeof value === 'string' && !doc.includes(value)) problems.push(`${DOC} 里没有写 ${value}：表要跟着 ${MATRIX} 改`)
    }
  }

  // 改了任何一个来源文件，CI 都要跑这项核对。
  const workflow = read(WORKFLOW)
  if (workflow !== null) {
    const lists = workflowPaths(workflow)
    if (lists.length === 0) problems.push(`${WORKFLOW} 里没有触发路径`)
    for (const list of lists) {
      for (const file of [...files].sort()) {
        if (!list.some((glob) => globMatches(glob, file))) problems.push(`${WORKFLOW} 有一组触发路径没有包含 ${file}`)
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`版本矩阵核对没过：\n  - ${problems.join('\n  - ')}`)
  console.error(`改版本时改真正的来源，再把 ${MATRIX} 和 ${DOC} 的表一起改掉。见 ${DOC}。`)
  process.exitCode = 1
} else {
  const width = Math.max(...matrix.items.map((item) => item.id.length))
  console.log(`版本矩阵核对通过（匠心：${matrix.jiangxin}）：`)
  for (const item of matrix.items) console.log(`  ${item.id.padEnd(width)}  ${item.value}  ← ${item.source.file}`)
}
