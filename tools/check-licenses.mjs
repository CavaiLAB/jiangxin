#!/usr/bin/env node
// 许可白名单：查根 pnpm 工作区、distribution/、apps/desktop/ 三棵依赖树里每个第三方包的许可，
// 不在白名单里的逐个列出，以 1 退出。白名单和逐包的例外写在 tools/license-allowlist.json。
//
// 用法：node tools/check-licenses.mjs [--list]
//   先在仓库根 pnpm install：根工作区的许可取自 pnpm licenses list（开发依赖也算）。
//   distribution/ 与 apps/desktop/ 读各自 package-lock.json 里记的 license 字段，不用安装。
//   --list：只列出三棵树里出现的全部许可写法和包数，不判定，以 0 退出。
//
// 怎么判：许可按 SPDX 表达式读。OR 连着的有一个在白名单里就行，AND 连着的要每个都在；带 WITH 例外的，
// 要「许可 WITH 例外」原样在白名单里。没写许可、写成 UNLICENSED、「SEE LICENSE IN …」或者读不懂的，
// 算未知，不通过。逐包的例外要写明包名、许可原文和理由，只放行那一个包。
// 根工作区跟着平台装的可选依赖（各平台的原生二进制）只查当前平台装上的那些。只用 Node 自带模块。

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const config = JSON.parse(readFileSync(join(ROOT, 'tools', 'license-allowlist.json'), 'utf8'))
const allowed = new Set(config.allowed.map((id) => id.toUpperCase()))
const listOnly = process.argv.includes('--list')

/** 一个包：哪棵树、名字、版本、许可原文、是不是开发依赖或可选依赖。 */
const packages = []

function pnpmLicenses(extra) {
  const result = spawnSync('pnpm', ['licenses', 'list', '--json', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.status !== 0) {
    console.error(`check-licenses: pnpm licenses list 失败（先在仓库根 pnpm install）：\n${result.stderr}`)
    process.exit(2)
  }
  return Object.entries(JSON.parse(result.stdout)).flatMap(([license, entries]) => entries.flatMap((entry) => entry.versions.map((version) => ({ name: entry.name, version, license: entry.license ?? license }))))
}

function fromPnpm() {
  const production = new Set(pnpmLicenses(['--prod']).map((pkg) => `${pkg.name}@${pkg.version}`))
  for (const pkg of pnpmLicenses([])) packages.push({ tree: '根 pnpm 工作区', ...pkg, flags: production.has(`${pkg.name}@${pkg.version}`) ? '' : '开发依赖' })
}

function fromNpmLock(tree, file) {
  const lock = JSON.parse(readFileSync(join(ROOT, file), 'utf8'))
  for (const [key, entry] of Object.entries(lock.packages ?? {})) {
    if (key === '' || entry.link) continue
    const name = entry.name ?? key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)
    const license = typeof entry.license === 'object' && entry.license !== null ? entry.license.type : entry.license
    const flags = [entry.dev ? '开发依赖' : '', entry.devOptional ? '开发或可选依赖' : '', entry.optional ? '可选依赖' : ''].filter(Boolean).join('、')
    packages.push({ tree, name, version: entry.version, license, flags })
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

function permits(node) {
  if (node.or) return node.or.some(permits)
  if (node.and) return node.and.every(permits)
  return allowed.has(node.id.toUpperCase())
}

/** 这个包的许可能不能用：'ok'、'unknown'（没写或读不懂）或 'denied'。 */
function verdict(pkg) {
  const license = typeof pkg.license === 'string' ? pkg.license.trim() : ''
  const exception = (config.exceptions ?? []).find((item) => item.package === pkg.name && item.license === license && (item.version === undefined || item.version === pkg.version))
  if (exception) return 'ok'
  if (license === '' || /^(UNLICENSED|UNKNOWN|NONE)$/i.test(license) || /^SEE LICEN[CS]E IN /i.test(license)) return 'unknown'
  const tree = parseSpdx(license)
  if (!tree) return allowed.has(license.toUpperCase()) ? 'ok' : 'unknown'
  return permits(tree) ? 'ok' : 'denied'
}

fromPnpm()
fromNpmLock('distribution/', 'distribution/package-lock.json')
fromNpmLock('apps/desktop/', 'apps/desktop/package-lock.json')

const trees = [...new Set(packages.map((pkg) => pkg.tree))]
console.log('check-licenses: 各依赖树里出现的许可写法与包数')
for (const tree of trees) {
  const counts = new Map()
  for (const pkg of packages.filter((item) => item.tree === tree)) counts.set(String(pkg.license ?? '（没写）'), (counts.get(String(pkg.license ?? '（没写）')) ?? 0) + 1)
  console.log(`  ${tree}：${[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([license, count]) => `${license} ${count}`).join('；')}`)
}
if (listOnly) process.exit(0)

const problems = packages.map((pkg) => ({ ...pkg, verdict: verdict(pkg) })).filter((pkg) => pkg.verdict !== 'ok')
if (problems.length === 0) {
  console.log(`check-licenses: 查了 ${packages.length} 个包，许可都在白名单里。`)
  process.exit(0)
}
for (const pkg of problems) {
  const reason = pkg.verdict === 'unknown' ? '许可未知' : '不在白名单里'
  console.error(`check-licenses: ${pkg.tree} ${pkg.name}@${pkg.version}：${pkg.license ?? '（没写）'}，${reason}${pkg.flags ? `（${pkg.flags}）` : ''}`)
}
console.error(`check-licenses: ${problems.length} 个包的许可要人定：放行一种许可就加进 tools/license-allowlist.json 的 allowed，只放行某个包就加进 exceptions。`)
process.exit(1)
