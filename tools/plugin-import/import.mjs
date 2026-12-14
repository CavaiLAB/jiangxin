#!/usr/bin/env node
// 插件导入器：把一个或多个社区通行布局的插件目录转成 DSH 能加载的东西。
// 只用 Node 自带模块，另外用发行目录里 DSH 自己的 YAML 解析器核对生成的补丁（发行目录要先装好依赖）。
//
// 用法：
//   node tools/plugin-import/import.mjs --out <输出目录> [--url <服务名>=<地址>]... \
//     [--credential <服务名>=<凭据引用名>]... \
//     [--mcp-apps <@jx/mcp-apps 的包目录> [--allow-domain <源>]... [--allow-frame-domain <源>]... \
//       [--allow-base-uri-domain <源>]... [--allow-app-tool <服务名>=<工具名>]... [--deny-app-tool <服务名>=<工具名>]...] \
//     [--stdio <服务名>]... [--env <服务名>=<变量名>=<值>]... <插件目录>...
//
// 输出目录里写三样：
//   skills/<技能名>/              技能原样复制（含参考文件，符号链接除外）
//   plugin-import.patch.yml      配置补丁：交给 JX_EXTRA_PATCHES，只插入新行，不改 DSH 原有的行
//   import-report.json           导入报告：导入了什么、跳过了什么、为什么
//   plugins/<插件名>/             用 --stdio 放行了本机服务的插件的拷贝（本机服务从这里起）
// 校验没过时什么都不导入：输出目录里只留报告，不留补丁，免得 DSH 拿到一半的东西。
// 补丁渲染好以后用 DSH 的 YAML 解析器读回来，和计划逐项比，对不上也算校验没过。
//
// 退出码：0 导入成功；1 校验没过；2 用法错误。规则与取舍见 README.md。

import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import {
  PATCH_FILE, PLUGINS_DIR, REPORT_FILE, SKILLS_DIR, buildReport, commentText, copyPlugins, copySkills, isOurPluginsDir, planImport, readMcpAppsPackage,
  readPlugin, renderPatch, verifyPatch,
} from './lib.mjs'

const USAGE = `用法：node tools/plugin-import/import.mjs --out <输出目录> [选项] <插件目录>...

选项：
  --out <目录>                     输出目录（必填）。不存在就建；已存在时只能是空目录或上一次导入的输出
  --url <服务名>=<地址>             覆盖 .mcp.json 里这个远程服务的地址（自托管的服务用），可以写多次
  --credential <服务名>=<引用名>    这个服务要令牌：请求头写成 Authorization: Bearer \${credential:<引用名>}，
                                   令牌本身由 DSH 的凭据库提供，不进补丁。可以写多次
  --mcp-apps <包目录>              远程服务改写进 @jx/mcp-apps 那一行（由它登记服务、显示服务带的界面），
                                   不再每个服务一行 dsh-mcp-client。包目录是构建好的 @jx/mcp-apps
  --allow-domain <源>              （配合 --mcp-apps）界面能从这个外部地址加载内容、建立连接，如 https://esm.sh。
                                   可以写多次；不写就是空名单，界面声明的外部域名一概不放开
  --allow-frame-domain <源>        （配合 --mcp-apps）界面能嵌这个外部地址的子框。放开的地址同时成了界面能导航去的地方，
                                   所以真用上它的界面只能显示，不能代调工具、读资源。可以写多次；缺省为空
  --allow-base-uri-domain <源>     （配合 --mcp-apps）界面的 <base> 能指向这个外部地址。可以写多次；缺省为空
  --allow-app-tool <服务名>=<工具名> （配合 --mcp-apps）同时给模型和界面的、没声明 visibility 的工具，点名让界面调用。
                                   可以写多次；声明成只给界面的不用点名，声明了却不含 app 的点名也没用
  --deny-app-tool <服务名>=<工具名> （配合 --mcp-apps）界面一律调不动的工具（服务自己的工具名）。可以写多次
  --stdio <服务名>                 放行 .mcp.json 里这个用命令启动的本机服务（stdio）。不点名的本机服务一律跳过。
                                   插件目录会复制到输出目录的 plugins/<插件名>/ 下，\${CLAUDE_PLUGIN_ROOT} 指那份拷贝
  --env <服务名>=<变量名>=<值>      （配合 --stdio）给这个本机服务设环境变量，盖过 .mcp.json 里的同名变量。可以写多次；
                                   仅接受非凭据配置；保留给 DSH 或会改变程序加载方式的变量不收
  -h, --help                       显示本说明`

function fail(message) {
  console.error(`plugin-import: ${message}\n\n${USAGE}`)
  process.exit(2)
}

function parseArgs(argv) {
  const options = {
    out: undefined, urls: new Map(), credentials: new Map(), dirs: [], mcpApps: undefined,
    allowDomains: [], allowFrameDomains: [], allowBaseUriDomains: [], allowAppTools: new Map(), denyAppTools: new Map(),
    stdio: new Set(), env: new Map(),
  }
  const toolPair = (flag, value, target) => {
    const index = value?.indexOf('=') ?? -1
    if (index <= 0 || index === value.length - 1) fail(`${flag} 要写成 <服务名>=<工具名>，现在是：${value === undefined ? '（空）' : JSON.stringify(value)}`)
    const server = value.slice(0, index)
    target.set(server, [...(target.get(server) ?? []), value.slice(index + 1)])
  }
  const origin = (flag, value, target) => {
    if (value === undefined || value === '') fail(`${flag} 后面要跟一个源，如 https://esm.sh`)
    target.push(value)
  }
  const pair = (flag, value, target) => {
    const index = value?.indexOf('=') ?? -1
    if (index <= 0 || index === value.length - 1) fail(`${flag} 要写成 <服务名>=<值>，现在是：${value === undefined ? '（空）' : JSON.stringify(value)}`)
    const key = value.slice(0, index)
    if (target.has(key)) fail(`${flag} 对服务 ${key} 写了两次`)
    target.set(key, value.slice(index + 1))
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      console.log(USAGE)
      process.exit(0)
    } else if (arg === '--out') options.out = argv[++i]
    else if (arg === '--url') pair('--url', argv[++i], options.urls)
    else if (arg === '--credential') pair('--credential', argv[++i], options.credentials)
    else if (arg === '--mcp-apps') {
      const value = argv[++i]
      if (value === undefined || value === '') fail('--mcp-apps 后面要跟 @jx/mcp-apps 的包目录')
      if (options.mcpApps !== undefined) fail('--mcp-apps 写了两次')
      options.mcpApps = value
    } else if (arg === '--allow-domain') origin(arg, argv[++i], options.allowDomains)
    else if (arg === '--allow-frame-domain') origin(arg, argv[++i], options.allowFrameDomains)
    else if (arg === '--allow-base-uri-domain') origin(arg, argv[++i], options.allowBaseUriDomains)
    else if (arg === '--allow-app-tool') toolPair(arg, argv[++i], options.allowAppTools)
    else if (arg === '--deny-app-tool') toolPair(arg, argv[++i], options.denyAppTools)
    else if (arg === '--stdio') {
      const value = argv[++i]
      if (value === undefined || value === '' || value.startsWith('-')) fail('--stdio 后面要跟服务名')
      options.stdio.add(value)
    } else if (arg === '--env') {
      // <服务名>=<变量名>=<值>：值里可以再有等号（按前两个等号切）。
      const value = argv[++i]
      const first = value?.indexOf('=') ?? -1
      const second = first < 0 ? -1 : value.indexOf('=', first + 1)
      if (first <= 0 || second <= first + 1) fail('--env 要写成 <服务名>=<变量名>=<值>')
      const server = value.slice(0, first)
      const name = value.slice(first + 1, second)
      const vars = options.env.get(server) ?? new Map()
      if (vars.has(name)) fail(`--env 对服务 ${server} 的变量 ${name} 写了两次`)
      vars.set(name, value.slice(second + 1))
      options.env.set(server, vars)
    }
    else if (arg.startsWith('-')) fail(`不认识的参数 ${JSON.stringify(arg)}`)
    else options.dirs.push(arg)
  }
  if (options.out === undefined || options.out === '') fail('缺 --out <输出目录>')
  if (options.dirs.length === 0) fail('至少给一个插件目录')
  const mcpAppsOnly = options.allowDomains.length + options.allowFrameDomains.length + options.allowBaseUriDomains.length
    + options.allowAppTools.size + options.denyAppTools.size
  if (options.mcpApps === undefined && mcpAppsOnly > 0) {
    fail('--allow-domain、--allow-frame-domain、--allow-base-uri-domain、--allow-app-tool、--deny-app-tool 只能和 --mcp-apps 一起用')
  }
  return options
}

/** 补丁里写的入口地址：相对补丁文件所在的目录，以 ./ 或 ../ 打头（DSH 按补丁文件的位置解析相对地址）。 */
function entryRelativeTo(dir, entry) {
  const rel = relative(dir, entry).split(sep).join('/')
  return rel.startsWith('../') ? rel : `./${rel}`
}

const options = parseArgs(process.argv.slice(2))
const outDir = resolve(options.out)
const artifacts = [SKILLS_DIR, PATCH_FILE, REPORT_FILE, PLUGINS_DIR]
const outStat = lstatSync(outDir, { throwIfNoEntry: false })
if (outStat !== undefined) {
  if (outStat.isSymbolicLink()) fail(`--out 不能是符号链接：${outDir}`)
  if (!outStat.isDirectory()) fail(`--out 不是目录：${outDir}`)
  const foreign = readdirSync(outDir).filter((name) => !artifacts.includes(name))
  if (foreign.length > 0) fail(`输出目录里有不是导入器生成的东西（${foreign.join('、')}），换一个空目录`)
  for (const name of artifacts) {
    const childStat = lstatSync(join(outDir, name), { throwIfNoEntry: false })
    if (childStat !== undefined && childStat.isSymbolicLink()) fail(`输出目录里的 ${name} 是符号链接，拒绝覆盖`)
  }
}
for (const dir of options.dirs) {
  const pluginRoot = resolve(dir)
  const relOut = relative(pluginRoot, outDir)
  const relIn = relative(outDir, pluginRoot)
  if (relOut === '' || (!relOut.startsWith('..') && !relOut.startsWith(sep)) || (!relIn.startsWith('..') && !relIn.startsWith(sep))) {
    fail(`--out 不能与插件目录重叠：${outDir} 与 ${pluginRoot}`)
  }
}

const plugins = options.dirs.map((dir) => readPlugin(dir))
const mcpAppsPackage = options.mcpApps === undefined ? undefined : readMcpAppsPackage(options.mcpApps)
const plan = planImport(plugins, {
  urls: options.urls,
  credentials: options.credentials,
  stdio: options.stdio,
  env: options.env,
  ...(options.mcpApps === undefined ? {} : {
    mcpApps: {
      allowedDomains: options.allowDomains,
      allowedFrameDomains: options.allowFrameDomains,
      allowedBaseUriDomains: options.allowBaseUriDomains,
      appToolAllow: options.allowAppTools,
      appToolDeny: options.denyAppTools,
    },
  }),
})
if (mcpAppsPackage !== undefined) plan.errors.push(...mcpAppsPackage.errors)
const skillsDir = join(outDir, SKILLS_DIR)
const pluginsDir = join(outDir, PLUGINS_DIR)
const context = {
  skillsDir,
  pluginsDir,
  plugins: plugins.map((plugin) => ({ name: plugin.name, version: plugin.manifest?.version, dir: plugin.dir })),
  ...(mcpAppsPackage === undefined ? {} : { mcpAppsEntry: entryRelativeTo(outDir, mcpAppsPackage.entry) }),
}
// 补丁先在内存里渲染、用 DSH 的 YAML 解析器读回来核对；核对没过也算校验没过，什么都不落盘。
let patchText
if (plan.errors.length === 0 && plugins.every((plugin) => plugin.errors.length === 0)) {
  try {
    patchText = renderPatch(plan, context)
    verifyPatch(patchText, plan, context)
  } catch (error) {
    patchText = undefined
    plan.errors.push(commentText(error?.message ?? error, 600))
  }
}
const ok = patchText !== undefined

if (existsSync(outDir)) {
  if (!lstatSync(outDir).isDirectory()) fail(`--out 不是目录：${outDir}`)
  const entries = readdirSync(outDir)
  if (entries.includes(PLUGINS_DIR) && !isOurPluginsDir(join(outDir, PLUGINS_DIR))) {
    fail('输出目录的 plugins/ 含来源不明或改动过的内容，已保留原文件。请换一个空目录')
  }
  const foreign = entries.filter((name) => !artifacts.includes(name))
  if (foreign.length > 0) fail(`输出目录里有不是导入器生成的东西（${foreign.join('、')}），换一个空目录`)
}
mkdirSync(outDir, { recursive: true })
for (const name of artifacts) rmSync(join(outDir, name), { recursive: true, force: true })
const report = buildReport(plugins, plan, { outDir, ok, ...(mcpAppsPackage === undefined ? {} : { mcpAppsPackage: mcpAppsPackage.dir }) })
if (ok) {
  if (plan.skills.length > 0) copySkills(plan, skillsDir)
  if (plan.copies.length > 0) copyPlugins(plan, pluginsDir)
  writeFileSync(join(outDir, PATCH_FILE), patchText)
}
writeFileSync(join(outDir, REPORT_FILE), `${JSON.stringify(report, null, 2)}\n`)

// 给人看的摘要：插件里来的文字压成一行、去掉控制字符再打印。
const label = (plugin) => commentText(plugin.name ?? plugin.dir, 80)
const skipped = plugins.flatMap((plugin) => plugin.skipped.map((entry) => commentText(`${label(plugin)}：${entry.item}（${entry.reason}）`, 400)))
const warnings = [...plugins.flatMap((plugin) => plugin.warnings.map((text) => commentText(`${label(plugin)}：${text}`, 400))), ...plan.warnings.map((text) => commentText(text, 400))]
const errors = [...plugins.flatMap((plugin) => plugin.errors.map((text) => commentText(`${label(plugin)}：${text}`, 400))), ...plan.errors.map((text) => commentText(text, 600))]
const list = (title, items) => (items.length === 0 ? [] : [`${title}：`, ...items.map((item) => `  - ${item}`)])
const lines = [
  `plugin-import: ${ok ? '导入成功' : '校验没过，什么都没导入'}。插件 ${plugins.length} 个：${plugins.map((p) => commentText(`${p.name ?? p.dir} ${typeof p.manifest?.version === 'string' ? p.manifest.version : ''}`.trim(), 80)).join('、')}`,
]
if (ok) {
  const localServices = plan.stdio.map(row => {
    const vars = Object.entries(row.env).map(([name, value]) => `${name}=${JSON.stringify(value)}`)
    return `${row.serverName}（${row.command}${vars.length ? `，环境变量 ${vars.join('、')}` : ''}）`
  })
  lines.push(
    `  技能 ${plan.skills.length} 个：${commentText(plan.skills.map((skill) => skill.name).join('、'), 1000) || '无'}`,
    `  本机服务 ${localServices.length} 个：${localServices.join('、') || '无'}`,
    `  远程服务 ${plan.servers.length} 个：${commentText(plan.servers.map((row) => `${row.serverName}（${row.url}${row.credentialRef ? `，凭据引用 ${row.credentialRef}` : ''}）`).join('、'), 2000) || '无'}`,
    plan.mcpApps == null
      ? '  写法：每个服务一行 dsh-mcp-client'
      : `  写法：服务交给 @jx/mcp-apps 登记；允许的外部地址：${plan.mcpApps.allowedDomains.join('、') || '无'}${plan.mcpApps.allowedFrameDomains.length > 0 ? `；子框：${plan.mcpApps.allowedFrameDomains.join('、')}` : ''}${plan.mcpApps.allowedBaseUriDomains.length > 0 ? `；base-uri：${plan.mcpApps.allowedBaseUriDomains.join('、')}` : ''}`,
    `  补丁：${join(outDir, PATCH_FILE)}`,
  )
}
lines.push(`  报告：${join(outDir, REPORT_FILE)}`, ...list('跳过', skipped), ...list('警告', warnings), ...list('错误', errors))
;(ok ? console.log : console.error)(lines.join('\n'))
process.exit(ok ? 0 : 1)
