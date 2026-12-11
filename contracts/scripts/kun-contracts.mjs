#!/usr/bin/env node
// 从 Kun 发布的接口契约生成 TypeScript 类型。三个子命令，都不联网：
//
//   sync      从本机的 Kun 检出按发布标签或固定提交提取契约原件，写进 kun/vendor/，
//             更新来源记录 kun/source.json，再重新生成。只读那个检出：不切分支、不拉取、不构建。
//             契约按 $id 引用的 JSON Schema（比如结构化错误）一并取来。
//   generate  从 kun/vendor/ 下的原件重新生成 kun/generated/ 下的类型。
//   check     核对：原件和来源记录里的 git 对象一致；重新生成的结果和提交的生成物逐字相同；
//             两个目录里没有多出来的文件。不一致就以非零退出。CI 跑这一个，不碰 Kun。
//
// 用法（在仓库根）：
//   pnpm --filter @jx/contracts sync:kun --kun <Kun 的检出目录> --tag <标签> [--add <contracts/ 下的 OpenAPI 路径>]
//   pnpm --filter @jx/contracts generate
//   pnpm --filter @jx/contracts test
// 说明见 contracts/README.md。

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import openapiTS, { astToString } from 'openapi-typescript'

const contractsDir = fileURLToPath(new URL('..', import.meta.url))
const kunDir = join(contractsDir, 'kun')
const vendorDir = join(kunDir, 'vendor')
const generatedDir = join(kunDir, 'generated')
const sourceFile = join(kunDir, 'source.json')
const repoRoot = dirname(contractsDir.replace(/[\\/]+$/, ''))

const REPOSITORY = 'CavaiLAB/kun'
// Kun 的 JSON Schema 以这个前缀作 $id，后面接仓库里 contracts/ 下的路径；契约之间按 $id 互相引用。
// 这是标识符，不要求能打开；生成时换成收进来的原件，不去网上取。
const KUN_SCHEMA_ID = /^https:\/\/kun\.dev\/(contracts\/[A-Za-z0-9._/-]+\.json)$/
const OPENAPI_FILE = /^contracts\/[A-Za-z0-9._/-]+\.openapi\.json$/
const COMMIT = /^[0-9a-f]{40}$/
const TAG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/** 预料之内的失败：只报一句话，不带调用栈。 */
class ContractError extends Error {}

const generatorVersion = JSON.parse(readFileSync(fileURLToPath(import.meta.resolve('openapi-typescript/package.json')), 'utf8')).version

/** git 给文件内容算的对象号（blob 的 SHA-1）。和 Kun 仓库里 git rev-parse <标签>:<路径> 的结果相同。 */
function blobId(bytes) {
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
}

function readSource() {
  let source
  try {
    source = JSON.parse(readFileSync(sourceFile, 'utf8'))
  } catch (error) {
    throw new ContractError(`读不了来源记录 ${relative(repoRoot, sourceFile)}：${error.message}`)
  }
  if (source.repository !== REPOSITORY || typeof source.tag !== 'string' || !TAG.test(source.tag) || !COMMIT.test(source.commit ?? '')) {
    throw new ContractError('来源记录 kun/source.json 缺少仓库、标签或提交，或者格式不对。它只由 sync 写，不要手改')
  }
  if (!Array.isArray(source.files) || source.files.length === 0) throw new ContractError('来源记录 kun/source.json 里没有文件')
  for (const file of source.files) {
    if (typeof file?.path !== 'string' || !/^contracts\/[A-Za-z0-9._/-]+\.json$/.test(file.path) || file.path.includes('..') || !/^[0-9a-f]{40}$/.test(file.blob ?? '')) {
      throw new ContractError(`来源记录 kun/source.json 里有一项不对：${JSON.stringify(file)}`)
    }
  }
  return source
}

function writeSource(source) {
  writeFileSync(sourceFile, `${JSON.stringify(source, null, 2)}\n`)
}

/** 原件在 kun/vendor/ 下保持它在 Kun 仓库里的路径。 */
function vendorPath(path) {
  return join(vendorDir, ...path.split('/'))
}

/** contracts/identity/v1/login-channels.openapi.json → kun/generated/identity/v1/login-channels.ts */
function generatedPath(path) {
  return join(generatedDir, ...path.replace(/^contracts\//, '').replace(/\.openapi\.json$/, '.ts').split('/'))
}

function parseJson(text, path) {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new ContractError(`${path} 不是合法的 JSON：${error.message}`)
  }
}

/** 文档里所有 $ref 的值。 */
function collectRefs(node, refs = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs)
  } else if (node !== null && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') refs.push(value)
      else collectRefs(value, refs)
    }
  }
  return refs
}

/** 按 $id 引用的外部 Schema 对应的 Kun 路径；不是 Kun 的 $id 返回 null。 */
function kunPathOf(url) {
  return KUN_SCHEMA_ID.exec(url)?.[1] ?? null
}

/** 把 $ref 拆成文档地址和片段：'https://…/x.json#/$defs/A' → ['https://…/x.json', '/$defs/A']。 */
function splitRef(ref) {
  const at = ref.indexOf('#')
  return at < 0 ? [ref, ''] : [ref.slice(0, at), ref.slice(at + 1)]
}

/** 递归地把 node 里的 $ref 按 map 换掉。 */
function rewriteRefs(node, map) {
  if (Array.isArray(node)) return node.map((item) => rewriteRefs(item, map))
  if (node === null || typeof node !== 'object') return node
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, key === '$ref' && typeof value === 'string' ? map(value) : rewriteRefs(value, map)]))
}

/**
 * 生成前的唯一一步加工：把契约按 $id 引用的 JSON Schema 并进 components.schemas。
 *
 * 不这样做，生成器会按地址去网上取；交给它从文件里读，它会把 Schema 的 $defs 当成一个属性写进类型。
 * 并进来的 Schema 以它的 title 为名（比如 ErrorDetail），它的 $defs 各项改名为「title.名字」（比如 ErrorDetail.Code），
 * 引用跟着改。原件不动，加工只在内存里。其余全部交给 openapi-typescript，选项都用默认值。
 */
function inlineSchemas(document, path, schemasById) {
  const doc = structuredClone(document)
  doc.components ??= {}
  doc.components.schemas ??= {}
  const names = new Map()

  const claim = (key, url) => {
    if (key in doc.components.schemas) throw new ContractError(`${path} 的 components.schemas 里已经有 ${key}，和 ${url} 并进来的重名`)
  }

  const nameOf = (url) => {
    if (names.has(url)) return names.get(url)
    const schema = schemasById.get(url)
    if (schema === undefined) throw new ContractError(`${path} 引用了没有收进来的 ${url}。重新同步（sync），它会被一并取来`)
    const name = schema.title
    if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new ContractError(`${url} 没有可以当类型名的 title`)
    names.set(url, name)
    const { $schema: _schema, $id: _id, $defs: defs = {}, ...body } = schema
    const local = (ref) => {
      const [base, fragment] = splitRef(ref)
      if (base === '') {
        const def = /^\/\$defs\/([A-Za-z0-9_]+)$/.exec(fragment)
        if (def === null) throw new ContractError(`${url} 里的引用 ${ref} 不是 #/$defs/<名字> 的形式，生成脚本还不会处理`)
        return `#/components/schemas/${name}.${def[1]}`
      }
      return external(ref)
    }
    claim(name, url)
    doc.components.schemas[name] = rewriteRefs(body, local)
    for (const [key, def] of Object.entries(defs)) {
      claim(`${name}.${key}`, url)
      doc.components.schemas[`${name}.${key}`] = rewriteRefs(def, local)
    }
    return name
  }

  const external = (ref) => {
    const [base, fragment] = splitRef(ref)
    if (base === '') return ref
    const name = nameOf(base)
    if (fragment === '') return `#/components/schemas/${name}`
    const def = /^\/\$defs\/([A-Za-z0-9_]+)$/.exec(fragment)
    if (def === null) throw new ContractError(`${path} 里的引用 ${ref} 不是整份 Schema 或 #/$defs/<名字>，生成脚本还不会处理`)
    return `#/components/schemas/${name}.${def[1]}`
  }

  // 先把要并进来的都放进 components.schemas，再改引用：边走边加，会漏掉已经走过的那一层。
  for (const ref of collectRefs(doc)) {
    const [base] = splitRef(ref)
    if (base !== '') nameOf(base)
  }
  const result = rewriteRefs(doc, external)
  const leftover = collectRefs(result).filter((ref) => !ref.startsWith('#'))
  if (leftover.length > 0) throw new ContractError(`${path} 加工以后还有外部引用：${leftover.join('、')}`)
  return result
}

/** 收进来的 JSON Schema，按 $id 索引。 */
function schemasById(source) {
  const map = new Map()
  for (const file of source.files) {
    if (OPENAPI_FILE.test(file.path)) continue
    const schema = parseJson(readFileSync(vendorPath(file.path), 'utf8'), file.path)
    if (typeof schema.$id === 'string') map.set(schema.$id, schema)
  }
  return map
}

/** 一份 OpenAPI 契约生成出来的文件内容。 */
async function render(source, file, byId) {
  const document = parseJson(readFileSync(vendorPath(file.path), 'utf8'), file.path)
  const ast = await openapiTS(inlineSchemas(document, file.path, byId))
  const header = [
    '// 由 contracts/scripts/kun-contracts.mjs 生成，不要手改。换 Kun 的版本见 contracts/README.md 的「重新同步」。',
    `// 来源：${REPOSITORY} 标签 ${source.tag}（提交 ${source.commit}）的 ${file.path}`,
    `// 生成器：openapi-typescript ${generatorVersion}`,
    '',
  ].join('\n')
  const text = header + astToString(ast)
  // 生成物进公开仓库：不许带本机的路径。
  if (text.includes(repoRoot) || text.includes(contractsDir)) throw new ContractError(`${file.path} 生成的类型里出现了本机路径`)
  return text
}

/** 目录下所有文件的相对路径（用 / 分隔）。以点开头的（.DS_Store 这类，不进 git）不算。 */
function listFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
}

async function generate(source = readSource()) {
  const byId = schemasById(source)
  const expected = new Set()
  for (const file of source.files.filter((item) => OPENAPI_FILE.test(item.path))) {
    const target = generatedPath(file.path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, await render(source, file, byId))
    expected.add(relative(generatedDir, target).split(sep).join('/'))
    console.log(`生成 ${relative(repoRoot, target)}`)
  }
  for (const stale of listFiles(generatedDir).filter((path) => !expected.has(path))) {
    rmSync(join(generatedDir, ...stale.split('/')))
    console.log(`删掉多余的 ${relative(repoRoot, join(generatedDir, stale))}`)
  }
}

async function check() {
  const source = readSource()
  const problems = []
  const listed = new Set(source.files.map((file) => file.path.replace(/^contracts\//, '')))
  for (const file of source.files) {
    const path = vendorPath(file.path)
    if (!existsSync(path)) {
      problems.push(`缺少原件 ${relative(repoRoot, path)}`)
      continue
    }
    const actual = blobId(readFileSync(path))
    if (actual !== file.blob) problems.push(`原件 ${relative(repoRoot, path)} 和来源记录对不上（记的是 ${file.blob}，现在是 ${actual}）。原件只由 sync 写，不要手改`)
  }
  for (const extra of listFiles(join(vendorDir, 'contracts')).filter((path) => !listed.has(path))) {
    problems.push(`kun/vendor/contracts/${extra} 不在来源记录里`)
  }
  const strays = listFiles(vendorDir).filter((path) => !path.startsWith('contracts/'))
  for (const stray of strays) problems.push(`kun/vendor/${stray} 不在来源记录里`)

  if (problems.length === 0) {
    const byId = schemasById(source)
    const expected = new Set()
    for (const file of source.files.filter((item) => OPENAPI_FILE.test(item.path))) {
      const target = generatedPath(file.path)
      expected.add(relative(generatedDir, target).split(sep).join('/'))
      const wanted = await render(source, file, byId)
      const actual = existsSync(target) ? readFileSync(target, 'utf8') : null
      if (actual === null) problems.push(`缺少生成物 ${relative(repoRoot, target)}`)
      else if (actual !== wanted) problems.push(`生成物 ${relative(repoRoot, target)} 和契约对不上：运行 pnpm --filter @jx/contracts generate 重新生成，不要手改`)
    }
    for (const extra of listFiles(generatedDir).filter((path) => !expected.has(path))) {
      problems.push(`kun/generated/${extra} 不是从来源记录里的契约生成的`)
    }
  }

  if (problems.length > 0) throw new ContractError(`契约核对没过：\n  - ${problems.join('\n  - ')}`)
  const entries = source.files.filter((item) => OPENAPI_FILE.test(item.path)).length
  console.log(`契约核对通过：Kun ${source.tag}（${source.commit.slice(0, 12)}），${source.files.length} 份原件，${entries} 份生成物，生成器 openapi-typescript ${generatorVersion}。`)
}

function git(kun, args, options = {}) {
  try {
    return execFileSync('git', ['-C', kun, ...args], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...options })
  } catch (error) {
    const detail = String(error.stderr ?? '').trim().split('\n')[0] ?? ''
    throw new ContractError(`git ${args.join(' ')} 失败${detail ? `：${detail}` : ''}`)
  }
}

async function sync(argv) {
  const { values } = parseArgs({
    args: argv,
    options: { kun: { type: 'string' }, tag: { type: 'string' }, commit: { type: 'string' }, add: { type: 'string', multiple: true, default: [] } },
  })
  const given = values.kun ?? process.env.KUN_CHECKOUT
  if (!given) throw new ContractError('要给 Kun 的检出目录：--kun <目录>，或者设 KUN_CHECKOUT')
  // pnpm 在包目录里跑脚本；相对路径按敲命令时所在的目录算。
  const kun = resolve(process.env.INIT_CWD ?? process.cwd(), given)
  if (Boolean(values.tag) === Boolean(values.commit)) throw new ContractError('请指定一个已发布标签或完整的 Kun 提交号')
  if (values.tag && !TAG.test(values.tag) || values.commit && !COMMIT.test(values.commit)) {
    throw new ContractError('标签不合法，或提交号不是 40 位对象号')
  }
  const sourceRef = values.tag ? 'refs/tags/' + values.tag : values.commit
  const object = git(kun, ['rev-parse', '--verify', sourceRef]).toString().trim()
  const commit = git(kun, ['rev-parse', '--verify', sourceRef + '^{commit}']).toString().trim()
  if (!COMMIT.test(object) || !COMMIT.test(commit) || values.commit && commit !== values.commit) {
    throw new ContractError('来源没有解析到指定的提交')
  }
  const tag = values.tag ?? commit
  const annotated = values.tag && git(kun, ['cat-file', '-t', object]).toString().trim() === 'tag'

  const previous = existsSync(sourceFile) ? readSource() : { files: [] }
  const entries = [...new Set([...previous.files.map((file) => file.path).filter((path) => OPENAPI_FILE.test(path)), ...values.add])]
  for (const path of entries) {
    if (!OPENAPI_FILE.test(path) || path.includes('..')) throw new ContractError(`只收 Kun 仓库根 contracts/ 下的 OpenAPI 契约（*.openapi.json），${path} 不是`)
  }
  if (entries.length === 0) throw new ContractError('没有要收的契约：用 --add 给出 contracts/ 下的 OpenAPI 路径')

  // 从各份 OpenAPI 出发，把按 $id 引用的 Schema 也取来，直到没有新的。
  const fetched = new Map()
  const queue = entries.map((path) => ({ path, id: null }))
  while (queue.length > 0) {
    const { path, id } = queue.shift()
    if (fetched.has(path)) continue
    const bytes = git(kun, ['cat-file', 'blob', `${commit}:${path}`])
    const blob = git(kun, ['rev-parse', `${commit}:${path}`]).toString().trim()
    if (blob !== blobId(bytes)) throw new ContractError(`${path} 取出来的内容和 git 对象对不上`)
    const json = parseJson(bytes.toString('utf8'), path)
    if (id !== null && json.$id !== id) throw new ContractError(`${path} 的 $id 是 ${json.$id}，不是引用它的 ${id}`)
    fetched.set(path, { bytes, blob })
    for (const ref of collectRefs(json)) {
      const [base] = splitRef(ref)
      if (base === '') continue
      const target = kunPathOf(base)
      if (target === null) throw new ContractError(`${path} 引用了 ${base}，不是 Kun 契约的 $id，生成脚本不会去取`)
      queue.push({ path: target, id: base })
    }
  }

  rmSync(vendorDir, { recursive: true, force: true })
  for (const [path, { bytes }] of fetched) {
    mkdirSync(dirname(vendorPath(path)), { recursive: true })
    writeFileSync(vendorPath(path), bytes)
  }
  const source = {
    repository: REPOSITORY,
    tag,
    tagObject: annotated ? ref : null,
    commit,
    files: [...fetched].map(([path, { blob }]) => ({ path, blob })).sort((a, b) => a.path.localeCompare(b.path)),
  }
  writeSource(source)
  console.log(`收进 Kun ${tag}（提交 ${commit}）的 ${source.files.length} 份原件`)
  await generate(source)
  console.log('接着改版本矩阵里 Kun 契约的标签与提交两项（仓库根 versions.json 与 docs/17-versions.md 的表），再在仓库根跑 pnpm run check')
}

const [command, ...rest] = process.argv.slice(2).filter((arg) => arg !== '--')
try {
  if (command === 'sync') await sync(rest)
  else if (command === 'generate') await generate()
  else if (command === 'check') await check()
  else throw new ContractError('用法：kun-contracts.mjs sync --kun <Kun 的检出目录> (--tag <标签> 或 --commit <提交>) | generate | check')
} catch (error) {
  if (!(error instanceof ContractError)) throw error
  console.error(error.message)
  process.exitCode = 1
}
