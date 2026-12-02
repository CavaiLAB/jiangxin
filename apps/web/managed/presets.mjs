// 托管实例的会话预设：构建镜像时由 Dockerfile 运行，写出 presets.yml；实例启动时经 JX_EXTRA_PATCHES
// 叠在发行目录的补丁之后（见 start.mjs）。从钉住的 DSH 自带的预设整行重写 standard、ptc、cordis 三个：
//   - 托管实例没有安装插件的管理服务，去掉插件管理、插件市场两个工具；
//   - 自动压缩的参数和发行目录一样，取自 distribution/scripts/preset-rows.mjs（只写在那里）。这一份会盖掉
//     发行目录 patches/90-presets.yml 对这三个预设的改动，所以要带上同样的参数。
// 用法：node apps/web/managed/presets.mjs <输出文件>（先在 distribution/ 里装好依赖）。
// 镜像里本文件放在 /opt/jx/apps/web/managed/，和仓库里一样，下面按相对路径引用发行目录。
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { presetRow, renderRows } from '../../../distribution/scripts/preset-rows.mjs'

const out = process.argv[2]
if (!out) throw new Error('用法：node presets.mjs <输出文件>')
const PLUGIN_TOOLS = ['tool-plugin-manager', 'tool-plugin-market']
const rows = ['standard', 'ptc', 'cordis'].map((name) => {
  const { row, plugins } = presetRow(name)
  if (!plugins.items.some(item => item.get('id') === 'tool-plugin-manager'))
    throw new Error('需要重新核对 DSH 预设 ' + name)
  // 托管实例没有安装插件的管理服务，子会话预设也须移除相应工具。
  plugins.items = plugins.items.filter(item => !PLUGIN_TOOLS.includes(item.get('id')))
  return row
})
const header = '# 托管实例的会话预设，构建镜像时由 apps/web/managed/presets.mjs 生成，不要手改。\n'
mkdirSync(dirname(resolve(out)), { recursive: true })
writeFileSync(out, renderRows(rows, header))
