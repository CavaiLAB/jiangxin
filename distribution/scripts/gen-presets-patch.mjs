#!/usr/bin/env node
// 生成发行目录的 patches/90-presets.yml：DSH 的 Web 组合自带的每个预设整行重写，自动压缩的参数换成
// scripts/preset-rows.mjs 里的 COMPACTION，其余和上游的预设一样。为什么只能整行重写，见 preset-rows.mjs 开头。
//
// 用法（在仓库根目录或任何地方）：
//   node distribution/scripts/gen-presets-patch.mjs           重新生成，覆盖 patches/90-presets.yml
//   node distribution/scripts/gen-presets-patch.mjs --check   按装好的 DSH 重新生成，和入库的比；不一样就打印差异，退出码 1
// 前提：发行目录里装好了依赖（npm ci --ignore-scripts），装的正好是 package.json 钉的 DSH。
// 退出码：0 一致（或已生成），1 不一致，2 跑不起来。
//
// 为什么要 --check：补丁里是从上游的预设文件抄来的整行。升级 DSH 时上游的预设变了（加了工具、改了配置、
// 多了一个预设），入库的这份不会跟着变，叠上去反而把上游的改动盖掉。CI 的 distribution 工作流跑 --check：
// 文件开头记着从哪一版的预设生成，换了 DSH 版本或上游的预设变了，这里都会不一致。这时重新生成，看清差异，
// 和升级的改动一起提交。

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..')
const TARGET = join(DIST, 'patches', '90-presets.yml')
const SHOWN = 'patches/90-presets.yml'

const argv = process.argv.slice(2)
const check = argv.includes('--check')
for (const arg of argv) {
  if (arg !== '--check') {
    console.error(`gen-presets-patch: 不认识的参数 ${arg}`)
    process.exit(2)
  }
}

// 装的 DSH 要正好是钉的版本：拿别的版本的预设生成，等于把别的版本的预设叠到钉住的 DSH 上。
const pinned = JSON.parse(readFileSync(join(DIST, 'package.json'), 'utf8')).dependencies?.['@deepseek-ai/dsh']
const installedManifest = join(DIST, 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
if (!existsSync(installedManifest)) {
  console.error(`gen-presets-patch: 发行目录还没装依赖，先执行 (cd ${DIST} && npm ci --ignore-scripts)`)
  process.exit(2)
}
const installed = JSON.parse(readFileSync(installedManifest, 'utf8')).version
if (installed !== pinned) {
  console.error(`gen-presets-patch: 装的 DSH 是 ${installed}，package.json 钉的是 ${String(pinned)}；先按锁文件重装 (cd ${DIST} && npm ci --ignore-scripts)`)
  process.exit(2)
}

let generated
try {
  const { COMPACTION, presetRow, renderRows, upstreamPresetNames, webAppVersion } = await import('./preset-rows.mjs')
  const names = upstreamPresetNames()
  const version = webAppVersion()
  if (version !== pinned) throw new Error(`装的 @deepseek-ai/dsh-web-app 是 ${version}，和钉的 DSH ${String(pinned)} 不是同一版`)
  const header = [
    `# 由 distribution/scripts/gen-presets-patch.mjs 从 @deepseek-ai/dsh-web-app@${version} 的预设生成，不要手改。`,
    '# 要改压缩的参数，改 distribution/scripts/preset-rows.mjs 里的 COMPACTION，再跑一次脚本；升级 DSH 以后也要重跑。',
    '# CI 的 distribution 工作流用 --check 核对这个文件和按钉住的 DSH 重新生成的一样。',
    '#',
    '# 补丁 90：自动压缩的参数，写进每个会话预设',
    '#',
    `# 做什么：DSH 的 Web 组合自带的预设（${names.join('、')}）各整行重写一遍，只改一处：`,
    `#   compaction 分组下 compaction-basic 的配置写成 ${Object.entries(COMPACTION).map(([key, value]) => `${key}: ${String(value)}`).join('、')}，`,
    '#   别的键照上游的缺省。其余内容和上游的预设文件一样；去掉了 name，这是按行 id 改整行的补丁，不是插入新行。',
    '# 为什么：上游的缺省按很长的上下文定，给摘要留 65536 个 token，上下文 8.2 万及以下的模型算不出能用的压缩阈值，',
    '#   自动压缩不启用，会话长满以后卡住。DSH 按 4 个字符一个 token 估算，中文实际是估算的两三倍；压缩时原样保留的',
    '#   最近一段也按估算留，缺省的 16% 在中文会话里压完还剩一大半：上下文 8.4 万到 12.8 万的模型压完仍高于阈值，',
    '#   每一轮都要多发两次摘要请求，上下文却不降。余量改成 4096、比例 0.75 以后，各种长度的模型都在七成半左右开始压缩；',
    '#   保留收到 5%，压完明显下降。',
    '# 为什么整行重写：Web 组合里顶层的 compaction-basic 是停用的，起作用的是嵌在每个预设里的那一份。补丁按行 id',
    '#   只找得到顶层的行和分组里的子行，找不到预设插件列表里的行；写了 config 又是整个替换，不按键合并。',
    '# 托管实例在这之后另叠一份 standard、ptc、cordis 三个预设（apps/web/managed/presets.mjs 生成），参数从同一处取。',
    '# 什么时候可以去掉：上游的缺省对上下文短的模型和中文会话也正常以后；或者 DSH 能只改预设里的某一项以后，改成只改那一项。',
    '',
  ].join('\n')
  generated = renderRows(names.map((name) => presetRow(name).row), header)
} catch (error) {
  console.error(`gen-presets-patch: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}

if (!check) {
  writeFileSync(TARGET, generated)
  console.error(`gen-presets-patch: 已生成 ${SHOWN}（DSH ${installed}）`)
  process.exit(0)
}

if (existsSync(TARGET) && readFileSync(TARGET, 'utf8') === generated) {
  console.error(`gen-presets-patch: ${SHOWN} 和按 DSH ${installed} 重新生成的一致`)
  process.exit(0)
}
if (!existsSync(TARGET)) {
  console.error(`gen-presets-patch: 没有 ${SHOWN}，先不带 --check 跑一次生成`)
  process.exit(1)
}
const scratch = mkdtempSync(join(tmpdir(), 'jx-presets-patch-'))
try {
  const fresh = join(scratch, '90-presets.yml')
  writeFileSync(fresh, generated)
  const diff = spawnSync('diff', ['-u', '--label', `${SHOWN}（入库的）`, '--label', '90-presets.yml（重新生成的）', TARGET, fresh], { encoding: 'utf8' })
  process.stdout.write(diff.stdout || `${SHOWN} 与重新生成的不同\n`)
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
console.error([
  `gen-presets-patch: ${SHOWN} 和按 DSH ${installed} 重新生成的不一致。`,
  '  升级 DSH 或改了 scripts/preset-rows.mjs 以后要重新生成：node distribution/scripts/gen-presets-patch.mjs。',
  '  看清上面的差异（上游的预设加了什么、改了什么），再和这次的改动一起提交。',
].join('\n'))
process.exit(1)
