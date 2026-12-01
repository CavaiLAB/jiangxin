#!/usr/bin/env node
// 合成配置的基线：升级 DSH 前后要对比的「补丁碰到的那些行」，入库成两份文件，升级时直接看差异。
//
// 生成两份文件（distribution/baselines/ 下，入库）：
//   dump-config.patched.yml        经启动器叠上 patches/*.yml 以后 `--dump-config` 的完整输出（profile web）。
//                                  上游新加的行、改了默认值的行、我们的补丁落没落到，都在这一份里看。
//   dump-config.upstream-rows.yml  不叠我们的补丁时，DSH 自己的默认配置里被 patches/*.yml 改到的那些行。
//                                  整行替换 config 的那几行（补丁写了 config 就整个换掉），上游有没有多出键、
//                                  改了默认值、改了行 id，只有这一份看得出来。
// 归一化：发行目录的绝对路径换成 <发行目录>；js-yaml 折行写的长字符串（`键: >-` 加下一行）合成一行。
// 状态目录、HOME、TMPDIR 都指到一个临时的空目录，跑完删掉；环境变量只给最少的几个，
// 不继承调用方的 JX_*、DSH_*（例如 JX_EXTRA_PATCHES）。
//
// 用法（在仓库根目录或任何地方）：
//   node distribution/tests/dump-config-baseline.mjs            重新生成并与基线比；不同就打印差异，退出码 1
//   node distribution/tests/dump-config-baseline.mjs --update   重新生成并覆盖基线
//   加 --out <目录>：把这次生成的两份文件另存到那个目录
// 前提：发行目录里装好了依赖（npm ci --ignore-scripts）。退出码：0 一致（或已更新），1 有差异，2 跑不起来。

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = realpathSync(resolve(here, '..'))
// 启动器用 `cd … && pwd` 算发行目录，得到的可能是没解开符号链接的写法；两种写法都要换掉。
const distForms = [...new Set([resolve(here, '..'), dist])].sort((a, b) => b.length - a.length)
const baselineDir = join(dist, 'baselines')
const files = {
  patched: 'dump-config.patched.yml',
  upstream: 'dump-config.upstream-rows.yml',
}

const argv = process.argv.slice(2)
let update = false
let outDir
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--update') update = true
  else if (argv[i] === '--out') outDir = resolve(argv[++i] ?? '')
  else {
    console.error(`dump-config-baseline: 不认识的参数 ${argv[i]}`)
    process.exit(2)
  }
}

const dshBin = join(dist, 'node_modules', '.bin', 'dsh')
const dshManifest = join(dist, 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
if (!existsSync(dshBin) || !existsSync(dshManifest)) {
  console.error(`dump-config-baseline: 发行目录还没装依赖，先执行 (cd ${dist} && npm ci --ignore-scripts)`)
  process.exit(2)
}
const dshVersion = JSON.parse(readFileSync(dshManifest, 'utf8')).version
const patchDir = join(dist, 'patches')
const patchFiles = readdirSync(patchDir).filter((f) => f.endsWith('.yml')).sort()

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'jx-dump-baseline-')))

/** 跑一次 --dump-config，返回标准输出。 */
function dump(name, command, args) {
  const root = join(scratch, name)
  for (const sub of ['home', 'tmp', 'dsh-home', 'agents-home', 'documents', 'work']) mkdirSync(join(root, sub), { recursive: true })
  const result = spawnSync(command, args, {
    cwd: join(root, 'work'),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: join(root, 'home'),
      TMPDIR: join(root, 'tmp'),
      DSH_HOME: join(root, 'dsh-home'),
      DSH_AGENTS_HOME: join(root, 'agents-home'),
      JX_DOCUMENTS_DIR: join(root, 'documents'),
      LANG: 'C.UTF-8',
    },
  })
  if (result.status !== 0) {
    const tail = (result.stderr ?? '').split('\n').filter((line) => line !== '' && !line.startsWith('jx-dsh:')).slice(-12).join('\n  ')
    throw new Error(`${name}：--dump-config 失败（退出码 ${String(result.status)}）\n  ${tail}`)
  }
  return result.stdout
}

/** 归一化：去掉每台机器都不一样的路径；把 `键: >-` 折行写的字符串合成一行。 */
function normalize(text) {
  let replaced = text.split(scratch).join('<临时目录>')
  for (const form of distForms) replaced = replaced.split(form).join('<发行目录>')
  const lines = replaced.split('\n')
  const out = []
  for (let i = 0; i < lines.length; i++) {
    const folded = /^(\s*)(.*\S)\s+>-$/.exec(lines[i])
    if (folded === null) {
      out.push(lines[i])
      continue
    }
    const indent = folded[1].length
    const parts = []
    while (i + 1 < lines.length && lines[i + 1].trim() !== '' && lines[i + 1].search(/\S/) > indent) {
      parts.push(lines[++i].trim())
    }
    out.push(`${folded[1]}${folded[2]} ${parts.join(' ')}`)
  }
  return out.join('\n')
}

/** 补丁文件里顶格写的行 id（`- id: x`）。insert 里加的新行缩进写，不算。 */
function touchedRows() {
  const rows = new Map()
  for (const file of patchFiles) {
    for (const line of readFileSync(join(patchDir, file), 'utf8').split('\n')) {
      const m = /^- id:\s*['"]?([^'"\s]+)['"]?\s*$/.exec(line)
      if (m === null) continue
      if (!rows.has(m[1])) rows.set(m[1], [])
      rows.get(m[1]).push(file)
    }
  }
  return rows
}

/** 从 --dump-config 的输出里按顶格的 `- id:` 切出每一行，带上它前面最近的来源注释（`# == …`）。 */
function splitRows(text) {
  const rows = new Map()
  let source = ''
  let current
  for (const line of text.split('\n')) {
    if (line.startsWith('# ==')) {
      source = line
      current = undefined
      continue
    }
    const m = /^- id: (\S+)\s*$/.exec(line)
    if (m !== null) {
      current = { source, lines: [line] }
      rows.set(m[1], current)
      continue
    }
    if (/^\S/.test(line)) {
      current = undefined
      continue
    }
    if (current !== undefined && line !== '') current.lines.push(line)
  }
  return rows
}

const header = (what) => [
  `# ${what}`,
  `# 由 distribution/tests/dump-config-baseline.mjs 生成，不要手改。DSH ${dshVersion}，profile web。`,
  '# 重新生成并比较：node distribution/tests/dump-config-baseline.mjs；确认差异都有着落以后加 --update 覆盖。',
  '',
].join('\n')

let generated
try {
  const patched = normalize(dump('patched', 'bash', [join(dist, 'bin', 'jx-dsh'), '--profile', 'web', '--dump-config']))
  const upstream = normalize(dump('upstream', dshBin, ['--profile', 'web', '--dump-config']))
  const upstreamRows = splitRows(upstream)
  const parts = []
  for (const [id, byFiles] of [...touchedRows()].sort((a, b) => a[0].localeCompare(b[0]))) {
    parts.push(`# 改它的补丁：${byFiles.join('、')}`)
    const row = upstreamRows.get(id)
    if (row === undefined) {
      parts.push(`# 上游的默认配置里没有 ${id} 这一行：补丁落空了，或者上游改了行 id`, '')
      continue
    }
    parts.push(row.source, ...row.lines, '')
  }
  generated = {
    patched: header('经启动器叠上 patches/*.yml 以后的合成配置（完整）') + patched.replace(/\n*$/, '\n'),
    upstream: header('不叠我们的补丁时，DSH 默认配置里被 patches/*.yml 改到的行') + parts.join('\n').replace(/\n*$/, '\n'),
  }
} catch (error) {
  console.error(`dump-config-baseline: ${error instanceof Error ? error.message : String(error)}`)
  rmSync(scratch, { recursive: true, force: true })
  process.exit(2)
}

if (outDir !== undefined) {
  mkdirSync(outDir, { recursive: true })
  for (const [key, name] of Object.entries(files)) writeFileSync(join(outDir, name), generated[key])
}

if (update) {
  mkdirSync(baselineDir, { recursive: true })
  for (const [key, name] of Object.entries(files)) writeFileSync(join(baselineDir, name), generated[key])
  rmSync(scratch, { recursive: true, force: true })
  console.error(`dump-config-baseline: 已更新 ${Object.values(files).map((f) => `baselines/${f}`).join('、')}（DSH ${dshVersion}）`)
  process.exit(0)
}

let differs = false
for (const [key, name] of Object.entries(files)) {
  const baselinePath = join(baselineDir, name)
  if (!existsSync(baselinePath)) {
    console.error(`dump-config-baseline: 没有基线 baselines/${name}，先用 --update 生成`)
    differs = true
    continue
  }
  if (readFileSync(baselinePath, 'utf8') === generated[key]) continue
  differs = true
  const fresh = join(scratch, name)
  writeFileSync(fresh, generated[key])
  const diff = spawnSync('diff', ['-u', '--label', `baselines/${name}（基线）`, '--label', `${name}（这次）`, baselinePath, fresh], { encoding: 'utf8' })
  process.stdout.write(diff.stdout || `baselines/${name} 与这次生成的不同\n`)
}
rmSync(scratch, { recursive: true, force: true })
if (differs) {
  console.error('dump-config-baseline: 和基线不一致。逐条看上面的差异：上游改的、要跟着改补丁的、可疑的；都有着落以后用 --update 覆盖基线。')
  process.exit(1)
}
console.error(`dump-config-baseline: 和基线一致（DSH ${dshVersion}，${String(patchFiles.length)} 个补丁）`)
