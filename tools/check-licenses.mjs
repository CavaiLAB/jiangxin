#!/usr/bin/env node
// 许可白名单：查三棵依赖树里每个第三方包的许可。进产品的包，许可不在白名单里、例外也不放行，就逐个列出、以 1 退出；
// 开发用的包只打印提示，不判失败。白名单和例外写在 tools/license-allowlist.json。
//
// 用法：node tools/check-licenses.mjs [--list]
//   先在仓库根 pnpm install --frozen-lockfile；distribution/ 与 apps/desktop/ 读锁文件，不用安装。
//   --list：只列出各棵树里出现的许可写法与包数，不判定，以 0 退出。
//
// 三棵树各怎么查、哪些算进产品：
//   根 pnpm 工作区（管理端与认证页、共享库、插件、示例、contracts）：pnpm-lock.yaml 不记许可，只能读装上的包，
//     取自 pnpm licenses list。pnpm licenses list --prod 里有的，即从哪个工作区包的 dependencies 能走到的，算进产品，
//     其余算开发用。构建工具写在 dependencies 里也算进产品，靠例外放行，不为它改这条规则。
//     跟着平台装的可选依赖（各平台的预编译二进制）只看得到当前平台装上的那一个。例外里一族的包名照上游声明的各平台包列全，
//     白名单里的许可又不分平台，所以在 macOS 和 Linux 上结论一样。
//   distribution/（DSH 与进发行目录的插件包，整个目录随产品走）：读 package-lock.json 里每个包记的 license。
//     锁文件收着所有平台的可选依赖，在哪个平台跑都查同一批包。没标 dev 的都算进产品。
//   apps/desktop/（桌面壳）：读 package-lock.json。壳自己只有开发依赖；安装包里除了壳的代码和 distribution/，
//     还有 Electron 运行时，所以 electron 这个包算进产品，其余标了 dev 的算开发用。
//
// 怎么判：许可按 SPDX 表达式读，OR 连着的有一个能用就行，AND 连着的要每个都能用，带 WITH 的要「许可 WITH 例外」整个能用。
//   能用的是 allowed 里的许可；包在 exceptions 的某一族里（同一棵树、包名逐个列着）时，再加上这一族的 licenses。
//   没写许可、写成 UNLICENSED、「SEE LICENSE IN …」或者读不懂的算未知，例外也不放行。
//   一族例外这次一个包也没放行（包没了，或者许可换成了白名单里的）时打印提示，可以删掉。只用 Node 自带模块。

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONFIG = 'tools/license-allowlist.json'
const listOnly = process.argv.includes('--list')

const PNPM_TREE = '根 pnpm 工作区'
const DISTRIBUTION_TREE = 'distribution/'
const DESKTOP_TREE = 'apps/desktop/'
const TREES = [PNPM_TREE, DISTRIBUTION_TREE, DESKTOP_TREE]

function stop(message) {
  console.error(`check-licenses: ${message}`)
  process.exit(2)
}

const config = JSON.parse(readFileSync(join(ROOT, CONFIG), 'utf8'))
const allowed = new Set(config.allowed.map((id) => id.toUpperCase()))
const isNonEmptyStrings = (value) => Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.trim() !== '')
const families = (config.exceptions ?? []).map((item, index) => {
  const where = `${CONFIG} 的 exceptions 第 ${index + 1} 项`
  if (typeof item.family !== 'string' || item.family.trim() === '') stop(`${where}没写 family`)
  if (!TREES.includes(item.tree)) stop(`${where}（${item.family}）的 tree 要写 ${TREES.join('、')} 之一`)
  if (!isNonEmptyStrings(item.licenses)) stop(`${where}（${item.family}）要在 licenses 里写这一族放行的许可`)
  if (!isNonEmptyStrings(item.packages)) stop(`${where}（${item.family}）要在 packages 里逐个列出包名`)
  if (typeof item.reason !== 'string' || item.reason.trim() === '') stop(`${where}（${item.family}）没写 reason`)
  return { ...item, licenseIds: new Set(item.licenses.map((id) => id.toUpperCase())), names: new Set(item.packages), passed: 0 }
})
for (const [index, family] of families.entries()) {
  for (const other of families.slice(index + 1)) {
    const shared = other.tree === family.tree ? [...family.names].filter((name) => other.names.has(name)) : []
    if (shared.length > 0) stop(`${CONFIG} 里 ${shared.join('、')} 同时列在「${family.family}」和「${other.family}」两族里`)
  }
}

/** 每棵树一张表：name@version → { tree, name, version, license, shipped }。同一个包在树里出现几处都只算一个，有一处进产品就算进产品。 */
const packages = new Map(TREES.map((tree) => [tree, new Map()]))

function add(tree, name, version, license, shipped) {
  const key = `${name}@${version}`
  const seen = packages.get(tree).get(key)
  if (seen) {
    seen.shipped ||= shipped
    return
  }
  const text = typeof license === 'string' ? license.trim() : typeof license?.type === 'string' ? license.type.trim() : ''
  packages.get(tree).set(key, { tree, name, version, license: text, shipped })
}

function pnpmLicenses(extra) {
  const result = spawnSync('pnpm', ['licenses', 'list', '--json', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.error || result.status !== 0) stop(`pnpm licenses list 失败（先在仓库根 pnpm install --frozen-lockfile）：\n${result.error?.message ?? result.stderr}`)
  return Object.entries(JSON.parse(result.stdout)).flatMap(([license, entries]) =>
    entries.flatMap((entry) => entry.versions.map((version) => ({ name: entry.name, version, license: entry.license ?? license }))),
  )
}

function fromPnpm() {
  const production = new Set(pnpmLicenses(['--prod']).map((pkg) => `${pkg.name}@${pkg.version}`))
  for (const pkg of pnpmLicenses([])) add(PNPM_TREE, pkg.name, pkg.version, pkg.license, production.has(`${pkg.name}@${pkg.version}`))
  if (packages.get(PNPM_TREE).size === 0) stop('根 pnpm 工作区一个包也没读到，先在仓库根 pnpm install --frozen-lockfile')
}

function fromNpmLock(tree, file, shippedEvenIfDev = []) {
  const lock = JSON.parse(readFileSync(join(ROOT, file), 'utf8'))
  if (!lock.packages || lock.lockfileVersion < 2) stop(`${file} 要是 lockfileVersion 2 或 3 的锁文件`)
  for (const [key, entry] of Object.entries(lock.packages)) {
    // 键是空串的是这棵树自己，不在 node_modules 下的是本地目录，link 指向本地目录：都不是第三方包。
    if (!key.includes('node_modules/') || entry.link) continue
    const name = entry.name ?? key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)
    add(tree, name, entry.version, entry.license, !entry.dev || shippedEvenIfDev.includes(name))
  }
}

/** 把 SPDX 表达式读成树；读不懂返回 null。 */
function parseSpdx(text) {
  const tokens = text.match(/\(|\)|[^\s()]+/g) ?? []
  let index = 0
  const peek = () => tokens[index]
  const next = () => tokens[index++]
  function primary() {
    const token = next()
    if (token === undefined || token === ')') throw new Error('缺少许可')
    if (token === '(') {
      const inner = or()
      if (next() !== ')') throw new Error('括号不配对')
      return inner
    }
    if (/^(AND|OR|WITH)$/i.test(token)) throw new Error(`多余的 ${token}`)
    if (peek() !== undefined && /^WITH$/i.test(peek())) {
      next()
      const exception = next()
      if (exception === undefined || /^(AND|OR|WITH|\(|\))$/i.test(exception)) throw new Error('WITH 后面缺少例外')
      return { id: `${token} WITH ${exception}` }
    }
    return { id: token }
  }
  function and() {
    const parts = [primary()]
    while (peek() !== undefined && /^AND$/i.test(peek())) {
      next()
      parts.push(primary())
    }
    return parts.length === 1 ? parts[0] : { and: parts }
  }
  function or() {
    const parts = [and()]
    while (peek() !== undefined && /^OR$/i.test(peek())) {
      next()
      parts.push(and())
    }
    return parts.length === 1 ? parts[0] : { or: parts }
  }
  try {
    const tree = or()
    return index === tokens.length ? tree : null
  } catch {
    return null
  }
}

function satisfied(node, usable) {
  if (node.or) return node.or.some((part) => satisfied(part, usable))
  if (node.and) return node.and.every((part) => satisfied(part, usable))
  return usable(node.id.toUpperCase())
}

/** 'allowed'（白名单就够）、'exception'（靠所在那一族例外）、'unknown'（没写或读不懂）或 'denied'。 */
function verdict(pkg) {
  const { license } = pkg
  if (license === '' || /^(UNLICENSED|UNKNOWN|NONE)$/i.test(license) || /^SEE LICEN[CS]E IN /i.test(license)) return { status: 'unknown' }
  const expression = parseSpdx(license)
  if (!expression) return { status: 'unknown' }
  if (satisfied(expression, (id) => allowed.has(id))) return { status: 'allowed' }
  const family = families.find((item) => item.tree === pkg.tree && item.names.has(pkg.name))
  if (family && satisfied(expression, (id) => allowed.has(id) || family.licenseIds.has(id))) return { status: 'exception', family }
  return { status: 'denied' }
}

fromPnpm()
fromNpmLock(DISTRIBUTION_TREE, 'distribution/package-lock.json')
fromNpmLock(DESKTOP_TREE, 'apps/desktop/package-lock.json', ['electron'])

console.log('check-licenses: 各依赖树里出现的许可写法与包数')
for (const tree of TREES) {
  const counts = new Map()
  for (const pkg of packages.get(tree).values()) counts.set(pkg.license || '（没写）', (counts.get(pkg.license || '（没写）') ?? 0) + 1)
  const listed = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([license, count]) => `${license} ${count}`)
  console.log(`  ${tree}（${packages.get(tree).size} 个）：${listed.join('；')}`)
}
if (listOnly) process.exit(0)

const failures = []
const notices = []
let total = 0
let byAllowlist = 0
let byException = 0
for (const tree of TREES) {
  const sorted = [...packages.get(tree).values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
  for (const pkg of sorted) {
    total += 1
    const result = verdict(pkg)
    if (result.status === 'allowed') byAllowlist += 1
    else if (result.status === 'exception') {
      byException += 1
      result.family.passed += 1
    } else (pkg.shipped ? failures : notices).push({ pkg, why: result.status === 'unknown' ? '许可未知' : '不在白名单里' })
  }
}

for (const family of families) {
  if (family.passed > 0) console.log(`check-licenses: 按例外放行：${family.tree}「${family.family}」${family.passed} 个（${family.licenses.join('、')}）`)
}
for (const { pkg, why } of notices) console.log(`check-licenses: 提示：${pkg.tree} ${pkg.name}@${pkg.version}：${pkg.license || '（没写）'}，${why}（开发用，不进产品，不判失败）`)
for (const family of families) {
  if (family.passed === 0) console.log(`check-licenses: 提示：${family.tree}「${family.family}」这一族例外这次一个包也没放行，可以删掉`)
}
const summary = `查了 ${total} 个包：${byAllowlist} 个在白名单里，${byException} 个按例外放行，${notices.length} 个开发用的只提示`
if (failures.length === 0) {
  console.log(`check-licenses: 通过。${summary}。`)
  process.exit(0)
}
for (const { pkg, why } of failures) console.error(`check-licenses: ${pkg.tree} ${pkg.name}@${pkg.version}：${pkg.license || '（没写）'}，${why}（进产品）`)
console.error(`check-licenses: 不通过。${summary}，${failures.length} 个进产品的包许可不能用。换掉这个依赖；或者确认能用后，在 ${CONFIG} 的 exceptions 里按包名族加一条，写明理由。`)
process.exit(1)
