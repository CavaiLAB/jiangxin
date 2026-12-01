#!/usr/bin/env node
// 外联检查的基线：把一次运行的 summary.json 归一化成每次都一样的样子，和入库的 tests/egress/baseline.json 比。
// 只用 Node 自带模块。
//
// 用法：
//   node tests/egress/baseline.mjs --run              先跑 tests/egress/run.sh（两遍），再和基线比
//   node tests/egress/baseline.mjs [运行目录]          只比一次已有的运行（不给就用 .dev/runs/ 下最新的一次）
//   加 --update：用这次的结果覆盖基线
// 不一致时打印差异，退出码 1；跑不起来退出码 2。--run 时 run.sh 认的环境变量照样生效
// （JX_EGRESS_NAME_PREFIX、JX_EGRESS_IMAGE_REPO、IDLE_SECONDS）。
//
// 归一化：只留集合，不留次数、时间、端口和抓包文件名。次数跟时机有关（DNS 重试、定时请求赶没赶上），
// 每次都可能不同；要看次数，看那次运行自己的 summary.md。「关之前」那一遍是 DSH 默认配置的对照，
// 它的变化说明上游改了外联，不说明我们的补丁出了问题，但也要逐条看。

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const runsDir = join(here, '.dev', 'runs')
const baselinePath = join(here, 'baseline.json')

const argv = process.argv.slice(2)
let update = false
let run = false
let runDir
for (const arg of argv) {
  if (arg === '--update') update = true
  else if (arg === '--run') run = true
  else if (arg.startsWith('--')) {
    console.error(`egress-baseline: 不认识的参数 ${arg}`)
    process.exit(2)
  } else runDir = resolve(arg)
}

const listRuns = () => (existsSync(runsDir) ? readdirSync(runsDir).filter((d) => existsSync(join(runsDir, d, 'summary.json'))).sort() : [])

if (run) {
  const before = new Set(listRuns())
  // run.sh 的输出（含摘要）都送到标准错误，标准输出只留和基线的差异。
  const result = spawnSync('bash', [join(here, 'run.sh')], { stdio: ['ignore', 2, 2] })
  if (result.status !== 0) {
    console.error(`egress-baseline: run.sh 失败（退出码 ${String(result.status)}）`)
    process.exit(2)
  }
  const fresh = listRuns().filter((d) => !before.has(d))
  if (fresh.length === 0) {
    console.error('egress-baseline: run.sh 跑完了，但没找到新的运行目录')
    process.exit(2)
  }
  runDir = join(runsDir, fresh.at(-1))
}
if (runDir === undefined) {
  const latest = listRuns().at(-1)
  if (latest === undefined) {
    console.error('egress-baseline: 还没有运行结果，先跑 tests/egress/run.sh，或者加 --run')
    process.exit(2)
  }
  runDir = join(runsDir, latest)
}
const summaryPath = join(runDir, 'summary.json')
if (!existsSync(summaryPath)) {
  console.error(`egress-baseline: ${summaryPath} 不存在`)
  process.exit(2)
}

const uniqSorted = (values) => [...new Set(values)].sort()

/** 一个主体（DSH 实例或浏览器）想连哪些地方：只留集合。 */
function side(view) {
  return {
    externalHosts: uniqSorted(view.externalHosts),
    dnsQueries: uniqSorted(view.pcap.dnsQueries.filter((q) => !/\.(in-addr|ip6)\.arpa$/.test(q.name)).map((q) => `${q.name} ${q.type}`)),
    reverseDnsLookups: view.pcap.dnsQueries.some((q) => /\.(in-addr|ip6)\.arpa$/.test(q.name)),
    tcpConnects: uniqSorted(view.pcap.tcpConnects.map((c) => `${c.ip}:${String(c.port)}（${c.note}）`)),
    udpFlows: uniqSorted(view.pcap.udpFlows.map((c) => `${c.ip}:${String(c.port)}`)),
    httpRequests: uniqSorted(view.sink.http.map((h) => {
      const extra = uniqSorted([...h.markers.map((m) => `含 ${m}`), ...h.notable])
      return `${h.method} ${h.origin}${h.path} → ${String(h.status)}${extra.length > 0 ? `；${extra.join('；')}` : ''}`
    })),
    tls: uniqSorted(view.sink.tls.map((t) => `${t.sni}：${t.result}`)),
    rawTcp: uniqSorted(view.sink.rawTcp.map((t) => `${String(t.port)}：${t.firstBytes}`)),
  }
}

function stable(summary) {
  const passes = {}
  for (const p of summary.passes) {
    passes[p.pass] = {
      steps: p.steps.map((s) => `${s.step}${s.ok === true ? '：成功' : s.ok === false ? `：失败（${s.error ?? ''}）` : ''}`),
      modelGateway: {
        requests: p.modelGateway.requests,
        paths: uniqSorted(p.modelGateway.paths),
        carriesAnonymousIdHeader: p.modelGateway.carriesAnonymousIdHeader,
        extraBodyKeys: uniqSorted(p.modelGateway.extraBodyKeys),
      },
      dsh: side(p.dsh),
      browser: side(p.browser),
      pageRequestsOutsideDsh: uniqSorted(p.pageRequestsOutsideDsh),
    }
  }
  return { passes }
}

const current = JSON.stringify(stable(JSON.parse(readFileSync(summaryPath, 'utf8'))), null, 2) + '\n'
const label = runDir.startsWith(runsDir) ? `.dev/runs/${runDir.slice(runsDir.length + 1)}` : runDir

if (update) {
  writeFileSync(baselinePath, current)
  console.error(`egress-baseline: 已用 ${label} 覆盖 tests/egress/baseline.json`)
  process.exit(0)
}
if (!existsSync(baselinePath)) {
  console.error('egress-baseline: 没有基线 tests/egress/baseline.json，先用 --update 生成')
  process.exit(1)
}
const baseline = readFileSync(baselinePath, 'utf8')
if (baseline === current) {
  console.error(`egress-baseline: ${label} 和基线一致`)
  process.exit(0)
}
const scratch = mkdtempSync(join(tmpdir(), 'jx-egress-baseline-'))
const fresh = join(scratch, 'current.json')
writeFileSync(fresh, current)
const diff = spawnSync('diff', ['-u', '--label', 'tests/egress/baseline.json（基线）', '--label', `${label}（这次）`, baselinePath, fresh], { encoding: 'utf8' })
rmSync(scratch, { recursive: true, force: true })
process.stdout.write(diff.stdout || '和基线不同\n')
console.error('egress-baseline: 和基线不一致。「关之后」多出的外部地址、模型请求里多带的东西都要先查清楚；确认以后用 --update 覆盖基线。')
process.exit(1)
