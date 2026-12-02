// 要整行重写的会话预设：从钉住的 DSH 自带的预设文件读出整行，改要改的那一项，写成补丁。
// 只用发行目录里装好的依赖（yaml 和 DSH 的 Web 组合），按本文件所在的发行目录找。
//
// 为什么要整行重写：自动压缩的参数不在顶层。Web 组合里顶层的 compaction-basic 那一行是停用的，起作用的是
// 嵌在每个预设（standard、ptc、minimal、cordis）里、compaction 分组下的那一份。补丁按行 id 只找得到顶层的行
// 和分组（group: true）里的子行，找不到预设 config.plugins 里的行；补丁写了 config，又是把那一行的 config
// 整个换掉，不按键合并。所以只能从上游的预设文件读出整行，改嵌套的那一项，去掉 name，再整行写回去。
//
// 压缩的参数只写在这里（COMPACTION）。用到它的地方：
//   - scripts/gen-presets-patch.mjs 生成发行目录的 patches/90-presets.yml，--check 核对入库的那份；
//   - apps/web/managed/presets.mjs 生成托管实例的 presets.yml（它在发行目录的补丁之后叠，会盖掉 90 号补丁
//     对这几个预设的改动，所以要带上同样的参数）；
//   - apps/web/managed/smoke.mjs、tests/compaction-check.mjs 核对生成的文件和运行中实例的预设。

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../package.json', import.meta.url))
const { Document, isSeq, parseDocument } = require('yaml')

/**
 * 每个预设里 compaction-basic 的配置。只写这三个键，别的键照上游的缺省。
 *   headroomTokens  留给摘要的余量。上游缺省 65536：上下文短的模型算不出能用的压缩阈值，自动压缩不启用。
 *   thresholdRatio  上下文用到多少开始压缩。上游缺省 0.8；DSH 按 4 个字符一个 token 估新加的内容，
 *                   中文会被低估，取 0.75 给这个误差留余地。
 *   retainRatio     压缩时原样保留的最近一段占可用预算的比例。上游缺省 0.16；这一段也按估算留，
 *                   中文会话里实际是预算的两三倍，16% 压完还剩一大半，收到 5% 才明显下降。
 */
export const COMPACTION = Object.freeze({ headroomTokens: 4096, thresholdRatio: 0.75, retainRatio: 0.05 })

const WEB_APP = '@deepseek-ai/dsh-web-app'

/** 装好的 DSH Web 组合的版本（DSH 的包统一版本号，和钉住的 DSH 一样）。 */
export function webAppVersion() {
  return require(`${WEB_APP}/package.json`).version
}

/** Web 组合自带的预设名，按它叠的顺序（它的 package.json 里 dsh.bundle.patch 列的 presets/*.patch.yml）。 */
export function upstreamPresetNames() {
  const patches = require(`${WEB_APP}/package.json`).dsh?.bundle?.patch
  if (!Array.isArray(patches)) throw new Error(`${WEB_APP} 的 package.json 里没有 dsh.bundle.patch，要重新核对预设从哪里来`)
  const names = patches.map((file) => /^\.\/presets\/([a-z0-9-]+)\.patch\.yml$/.exec(file)?.[1]).filter((name) => name !== undefined)
  if (names.length === 0) throw new Error(`${WEB_APP} 的 dsh.bundle.patch 里没有 presets/*.patch.yml，要重新核对预设从哪里来`)
  return names
}

const idOf = (node) => (typeof node?.get === 'function' ? node.get('id') : undefined)

/**
 * 上游一个预设的整行（yaml 的节点），name 已经去掉：写进补丁就是按行 id 把整行的 config 换掉。
 * @param {string} name 预设名，比如 standard。
 * @param {{ compaction?: Record<string, unknown> | null }} [options]
 *   compaction：compaction 分组下 compaction-basic 的配置，缺省是 COMPACTION；null 表示这一项照上游不改。
 *   上游的这一项已经有了自己的配置时报错，不悄悄盖掉：先对一遍，再决定怎么合。
 * @returns {{ row: import('yaml').YAMLMap, plugins: import('yaml').YAMLSeq }} 这一行和它的插件列表（调用方可以再改）。
 */
export function presetRow(name, { compaction = COMPACTION } = {}) {
  const file = require.resolve(`${WEB_APP}/presets/${name}.patch.yml`)
  const doc = parseDocument(readFileSync(file, 'utf8'))
  if (doc.errors.length > 0) throw new Error(`上游预设 ${name} 解析失败：${doc.errors.map(String).join('；')}`)
  const row = doc.getIn([0, 'insert', 0], true)
  if (idOf(row) !== `preset-${name}` || row.get('name') !== '@deepseek-ai/dsh-agent-preset') {
    throw new Error(`上游预设 ${name} 的文件里第一个插入的不是 preset-${name} 这一行，要重新核对`)
  }
  const plugins = row.getIn(['config', 'plugins'], true)
  if (!isSeq(plugins)) throw new Error(`上游预设 ${name} 没有 config.plugins 列表，要重新核对`)
  if (compaction !== null) {
    const group = plugins.items.find((item) => idOf(item) === 'compaction')
    const entries = group?.get('config', true)
    const basic = isSeq(entries) ? entries.items.find((item) => idOf(item) === 'compaction-basic') : undefined
    if (basic === undefined || basic.get('name') !== '@deepseek-ai/dsh-compaction-basic') {
      throw new Error(`上游预设 ${name} 的 compaction 分组里找不到 compaction-basic，要重新核对`)
    }
    if (basic.has('config')) throw new Error(`上游预设 ${name} 里的 compaction-basic 有了自己的配置，先对一遍再决定怎么合`)
    basic.set('config', doc.createNode({ ...compaction }))
  }
  row.delete('name')
  return { row, plugins }
}

/** 把几行写成补丁文件的正文：header（注释，可以为空）在前，各行按给的顺序。 */
export function renderRows(rows, header = '') {
  const doc = new Document([])
  for (const row of rows) doc.contents.add(row)
  return header + String(doc)
}

/**
 * 从一个预设的插件列表里取出 compaction 分组下 compaction-basic 的配置。插件列表是解析成普通对象的
 * config.plugins，或者实例的 agentPresets/read 返回的 content 解析出来的那一份。
 * @returns 那一项的 config；有这一项但没写配置时是 null，找不到这一项时是 undefined。
 */
export function compactionConfigOf(plugins) {
  const group = Array.isArray(plugins) ? plugins.find((entry) => entry?.id === 'compaction') : undefined
  const basic = Array.isArray(group?.config) ? group.config.find((entry) => entry?.id === 'compaction-basic') : undefined
  if (basic === undefined) return undefined
  return basic.config ?? null
}
