#!/usr/bin/env node
// 覆盖率阈值：按 tools/coverage-thresholds.json 逐个包带覆盖率跑一遍单测，行、分支、函数三项
// 任何一项低于阈值就以 1 退出。阈值定在现状略低处，用来防倒退，不是目标。
//
// 用法：node tools/check-coverage.mjs [--group <组>] [--report]
//   --group：只跑这一组（frontend：根 pnpm 工作区与微信小程序，CI 的 frontend 工作流跑；desktop：桌面壳，
//            desktop 工作流跑）。不给就全跑。
//   --report：只打印量出来的数，不和阈值比。
//   先在仓库根 pnpm install。Vitest 的包用 @vitest/coverage-v8，算 include 里的全部文件，没被测试加载的
//   也算进去；node:test 的包用 Node 自带的覆盖率，只算测试加载到的文件。只用 Node 自带模块。

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const config = JSON.parse(readFileSync(join(ROOT, 'tools', 'coverage-thresholds.json'), 'utf8'))
const args = process.argv.slice(2)
const groupIndex = args.indexOf('--group')
const group = groupIndex >= 0 ? args[groupIndex + 1] : undefined
const reportOnly = args.includes('--report')
const METRICS = ['lines', 'branches', 'functions']
const LABEL = { lines: '行', branches: '分支', functions: '函数' }

function run(command, commandArgs, cwd) {
  const result = spawnSync(command, commandArgs, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.split('\n').slice(-40).join('\n')
    throw new Error(`${command} ${commandArgs.join(' ')} 失败（退出码 ${result.status}）：\n${output}`)
  }
}

const pct = (hit, found) => (found === 0 ? 100 : Math.round((hit / found) * 10000) / 100)

/** Vitest：读 json-summary 的合计。 */
function measureVitest(suite, out) {
  const include = suite.include.map((glob) => `--coverage.include=${glob}`)
  run('pnpm', ['exec', 'vitest', 'run', '--coverage.enabled=true', '--coverage.provider=v8', '--coverage.reporter=json-summary', `--coverage.reportsDirectory=${out}`, ...include], join(ROOT, suite.dir))
  const total = JSON.parse(readFileSync(join(out, 'coverage-summary.json'), 'utf8')).total
  return Object.fromEntries(METRICS.map((metric) => [metric, total[metric].pct]))
}

/** node:test：读 lcov，把各文件的数加起来。 */
function measureNode(suite, out) {
  const include = suite.include.map((glob) => `--test-coverage-include=${glob}`)
  const lcov = join(out, 'lcov.info')
  run(process.execPath, ['--test', '--experimental-test-coverage', ...include, '--test-reporter=lcov', `--test-reporter-destination=${lcov}`, '--test-reporter=dot', '--test-reporter-destination=stdout', ...suite.tests], join(ROOT, suite.dir))
  const sum = { LF: 0, LH: 0, BRF: 0, BRH: 0, FNF: 0, FNH: 0 }
  for (const line of readFileSync(lcov, 'utf8').split('\n')) {
    const match = line.match(/^(LF|LH|BRF|BRH|FNF|FNH):(\d+)$/)
    if (match) sum[match[1]] += Number(match[2])
  }
  if (sum.LF === 0) throw new Error(`覆盖率数据是空的：测试没有加载 ${suite.include.join('、')} 下的任何文件`)
  return { lines: pct(sum.LH, sum.LF), branches: pct(sum.BRH, sum.BRF), functions: pct(sum.FNH, sum.FNF) }
}

const suites = config.suites.filter((suite) => group === undefined || suite.group === group)
if (suites.length === 0) {
  console.error(`check-coverage: 没有 ${group} 这一组`)
  process.exit(2)
}
const failures = []
const rows = []
for (const suite of suites) {
  const out = mkdtempSync(join(tmpdir(), 'jx-coverage-'))
  try {
    const measured = suite.runner === 'vitest' ? measureVitest(suite, out) : measureNode(suite, out)
    rows.push({ suite, measured })
    if (!reportOnly) {
      for (const metric of METRICS) {
        if (measured[metric] < suite.thresholds[metric]) failures.push(`${suite.id}：${LABEL[metric]}覆盖率 ${measured[metric]}% 低于阈值 ${suite.thresholds[metric]}%`)
      }
    }
  } catch (error) {
    failures.push(`${suite.id}：${error.message}`)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

console.log('| 包 | 运行器 | 行 | 分支 | 函数 | 阈值（行/分支/函数） |')
console.log('|---|---|---|---|---|---|')
for (const { suite, measured } of rows) {
  console.log(`| ${suite.id} | ${suite.runner} | ${measured.lines}% | ${measured.branches}% | ${measured.functions}% | ${METRICS.map((metric) => suite.thresholds[metric]).join(' / ')} |`)
}
if (failures.length > 0) {
  for (const message of failures) console.error(`check-coverage: ${message}`)
  console.error('check-coverage: 覆盖率低于阈值。补上测试；确实要降的，改 tools/coverage-thresholds.json 并在 PR 里写明原因。')
  process.exit(1)
}
console.log(reportOnly ? 'check-coverage: 只打印，没有和阈值比。' : `check-coverage: ${rows.length} 组单测的覆盖率都不低于阈值。`)
