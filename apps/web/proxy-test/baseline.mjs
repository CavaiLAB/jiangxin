#!/usr/bin/env node
// 反向代理验证的基线：把一次运行的结果（curl-checks.txt、browser/proxy-drive.json）归一化，
// 和入库的 apps/web/proxy-test/baseline.json 比。只用 Node 自带模块。
//
// 用法：
//   node apps/web/proxy-test/baseline.mjs --run       先跑 apps/web/proxy-test/run.sh，再和基线比
//   node apps/web/proxy-test/baseline.mjs [运行目录]   只比一次已有的运行（不给就用 .dev/ 下最新的一次）
//   加 --update：用这次的结果覆盖基线
// 不一致时打印差异，退出码 1；跑不起来退出码 2。--run 时 run.sh 认的环境变量照样生效
// （JX_WEBPROXY_NAME_PREFIX、JX_EGRESS_IMAGE_REPO）。
//
// 归一化：界面 API 应答只留出现过哪些状态码，不留次数（次数随界面加载的时机变）；令牌和 cookie 名本来就隐去了。

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const runsDir = join(here, '.dev')
const baselinePath = join(here, 'baseline.json')

const argv = process.argv.slice(2)
let update = false
let run = false
let runDir
for (const arg of argv) {
  if (arg === '--update') update = true
  else if (arg === '--run') run = true
  else if (arg.startsWith('--')) {
    console.error(`proxy-baseline: 不认识的参数 ${arg}`)
    process.exit(2)
  } else runDir = resolve(arg)
}

const listRuns = () => (existsSync(runsDir) ? readdirSync(runsDir).filter((d) => existsSync(join(runsDir, d, 'curl-checks.txt'))).sort() : [])

if (run) {
  const before = new Set(listRuns())
  // run.sh 的输出（含摘要）都送到标准错误，标准输出只留和基线的差异。
  const result = spawnSync('bash', [join(here, 'run.sh')], { stdio: ['ignore', 2, 2] })
  if (result.status !== 0) {
    console.error(`proxy-baseline: run.sh 失败（退出码 ${String(result.status)}）`)
    process.exit(2)
  }
  const fresh = listRuns().filter((d) => !before.has(d))
  if (fresh.length === 0) {
    console.error('proxy-baseline: run.sh 跑完了，但没找到新的运行目录')
    process.exit(2)
  }
  runDir = join(runsDir, fresh.at(-1))
}
if (runDir === undefined) {
  const latest = listRuns().at(-1)
  if (latest === undefined) {
    console.error('proxy-baseline: 还没有运行结果，先跑 apps/web/proxy-test/run.sh，或者加 --run')
    process.exit(2)
  }
  runDir = join(runsDir, latest)
}

const curlPath = join(runDir, 'curl-checks.txt')
const drivePath = join(runDir, 'browser', 'proxy-drive.json')
if (!existsSync(curlPath)) {
  console.error(`proxy-baseline: ${curlPath} 不存在`)
  process.exit(2)
}
const drive = existsSync(drivePath)
  ? JSON.parse(readFileSync(drivePath, 'utf8'))
  : { error: `浏览器脚本没写出 proxy-drive.json（看 ${join(runDir, 'browser', 'drive.out')}）` }

const current = JSON.stringify({
  curlChecks: readFileSync(curlPath, 'utf8').split('\n').map((line) => line.trimEnd()).filter((line) => line !== ''),
  browser: drive.error !== undefined
    ? { error: drive.error }
    : {
        url: drive.url,
        steps: drive.steps.map((s) => ({ name: s.name, ok: s.ok, ...(s.detail !== undefined ? { detail: s.detail } : {}), ...(s.error !== undefined ? { error: s.error } : {}) })),
        websockets: [...new Set(drive.websockets)].sort(),
        apiStatuses: Object.keys(drive.apiStatuses ?? {}).sort(),
      },
}, null, 2) + '\n'
const label = runDir.startsWith(runsDir) ? `.dev/${runDir.slice(runsDir.length + 1)}` : runDir

if (update) {
  writeFileSync(baselinePath, current)
  console.error(`proxy-baseline: 已用 ${label} 覆盖 apps/web/proxy-test/baseline.json`)
  process.exit(0)
}
if (!existsSync(baselinePath)) {
  console.error('proxy-baseline: 没有基线 apps/web/proxy-test/baseline.json，先用 --update 生成')
  process.exit(1)
}
const baseline = readFileSync(baselinePath, 'utf8')
if (baseline === current) {
  console.error(`proxy-baseline: ${label} 和基线一致`)
  process.exit(0)
}
const scratch = mkdtempSync(join(tmpdir(), 'jx-proxy-baseline-'))
const fresh = join(scratch, 'current.json')
writeFileSync(fresh, current)
const diff = spawnSync('diff', ['-u', '--label', 'apps/web/proxy-test/baseline.json（基线）', '--label', `${label}（这次）`, baselinePath, fresh], { encoding: 'utf8' })
rmSync(scratch, { recursive: true, force: true })
process.stdout.write(diff.stdout || '和基线不同\n')
console.error('proxy-baseline: 和基线不一致。对照 apps/web/README.md 第 3 节「实际转发验证」的期望逐条看；确认以后用 --update 覆盖基线。')
process.exit(1)
