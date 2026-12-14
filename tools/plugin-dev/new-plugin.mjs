#!/usr/bin/env node
// 从示例起一个自己的插件：把 examples/hello-plugin 复制到 plugins/<名字>，改好包名、插件 id、接口地址、
// 词典的命名空间和显示名，再在仓库根目录跑一次 pnpm install，把新包接进工作区。
//
// 用法（在仓库根目录）：pnpm run new:plugin -- <名字> [--title <显示名>] [--no-install]
//   <名字>         小写字母开头，只用小写字母、数字和连字符，例如 shift-log。
//                  包名是 @jx/<名字>，插件 id 和接口路径里用 jx-<名字>，词典的命名空间是 jx.<名字>。
//   --title        侧栏入口和插件页上显示的名字，缺省就用 <名字>。页面里别的文字还是示例的，自己改。
//   --no-install   只复制，不跑 pnpm install。
//
// 复制出来的插件马上能过类型检查、单测和构建（pnpm --filter @jx/<名字> check），
// 也能照样在本机工作区里看（pnpm run dev:plugin -- plugins/<名字>）。只用 Node 自带模块。
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SOURCE = 'examples/hello-plugin'
/** 示例里所有和名字有关的地方都带着这一段：@jx/hello-plugin、jx-hello-plugin、jx.hello-plugin。 */
const TOKEN = 'hello-plugin'
/** 复制时跳过的：依赖、构建产物、本机状态。 */
const SKIP = new Set(['node_modules', 'lib', '.dev', '.DS_Store'])
/** 要替换名字的文本文件。 */
const TEXT = new Set(['.ts', '.tsx', '.css', '.json', '.yml', '.md'])

function fail(message) {
  console.error(`new-plugin: ${message}`)
  process.exit(1)
}

// --- 参数 ---------------------------------------------------------------------------------------
const args = process.argv.slice(2).filter(arg => arg !== '--')
let name
let title
let install = true
for (let i = 0; i < args.length; i++) {
  const arg = args[i]
  if (arg === '--title') title = args[++i]
  else if (arg === '--no-install') install = false
  else if (arg.startsWith('-')) fail(`不认识的参数 ${arg}`)
  else if (name === undefined) name = arg
  else fail(`只能给一个名字，多了 ${arg}`)
}
if (name === undefined) fail('用法：pnpm run new:plugin -- <名字> [--title <显示名>] [--no-install]，例如 pnpm run new:plugin -- shift-log')
if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) || name.length > 40) {
  fail(`名字「${name}」不行：小写字母开头，只用小写字母、数字和连字符，不超过 40 个字符，例如 shift-log`)
}
if (name.startsWith('jx-')) fail('名字不用带 jx- 前缀，插件 id 会自动加上')
if (name === TOKEN) fail(`${TOKEN} 是示例自己的名字，换一个`)
if (title !== undefined && title.trim() === '') fail('--title 后面要跟显示名')
title = (title ?? name).trim()

const target = join(ROOT, 'plugins', name)
if (existsSync(target)) fail(`plugins/${name} 已经有了`)
const packageName = `@jx/${name}`
for (const group of ['packages', 'plugins', 'platform/plugins', 'platform/apps', 'examples']) {
  const dir = join(ROOT, group)
  if (!existsSync(dir)) continue
  for (const entry of readdirSync(dir)) {
    const manifest = join(dir, entry, 'package.json')
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === packageName) {
      fail(`工作区里已经有包 ${packageName}（${group}/${entry}）`)
    }
  }
}

// --- 复制、改名字 -------------------------------------------------------------------------------
cpSync(join(ROOT, SOURCE), target, {
  recursive: true,
  filter: source => !SKIP.has(basename(source)) && !source.endsWith('.tsbuildinfo'),
})

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? listFiles(path) : [path]
  })
}

/** 单引号字符串里的值：转义反斜杠和单引号。 */
const quoted = text => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

for (const file of listFiles(target)) {
  if (!TEXT.has(extname(file))) continue
  const original = readFileSync(file, 'utf8')
  // 先换路径，再换名字：示例里写的 examples/hello-plugin 在新插件里应该是 plugins/<名字>。
  const text = original.split(SOURCE).join(`plugins/${name}`).split(TOKEN).join(name)
  if (text !== original) writeFileSync(file, text)
}

// 显示名：插件页上的名字（locale/*.json 的 meta.title），侧栏入口的名字（词典里的 panel）。
for (const lang of ['zh', 'en']) {
  const file = join(target, 'locale', `${lang}.json`)
  const locale = JSON.parse(readFileSync(file, 'utf8'))
  locale.meta.title = title
  locale.meta.description = lang === 'zh' ? `${title}：从示例插件复制而来，页面还是示例的班次交接。` : `${title}: copied from the example plugin; the page is still the shift handover example.`
  writeFileSync(file, `${JSON.stringify(locale, null, 2)}\n`)
}
const localesFile = join(target, 'src', 'client', 'locales.ts')
let panels = 0
const locales = readFileSync(localesFile, 'utf8').replace(/^(\s*'panel':\s*)'(?:[^'\\]|\\.)*'/gm, (_, head) => {
  panels++
  return `${head}${quoted(title)}`
})
if (panels !== 2) fail(`${relative(ROOT, localesFile)} 里应该有中英文两个 'panel'，找到 ${panels} 个；示例的写法变了，要改这个脚本`)
writeFileSync(localesFile, locales)

const manifestFile = join(target, 'package.json')
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
manifest.description = `${title}。从 ${SOURCE} 复制而来，页面还是示例的班次交接。`
writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)

const readmeFile = join(target, 'README.md')
const readme = readFileSync(readmeFile, 'utf8').replace(/^(# .*\n)/, `$1\n> 由 \`pnpm run new:plugin\` 从 \`${SOURCE}\` 复制而来。页面和接口还是示例的班次交接，照下面的说明改成自己的。\n`)
writeFileSync(readmeFile, readme)

console.log(`new-plugin: 已生成 plugins/${name}：包名 ${packageName}，插件 id jx-${name}，显示名「${title}」。`)

// --- 接进工作区 ---------------------------------------------------------------------------------
if (install) {
  // 新包不在锁文件里，pnpm 要给它解析依赖，所以这一步要连得上 npm 源（起工作区不用）。
  console.log('new-plugin: 在仓库根目录跑 pnpm install，把新包接进工作区（会改 pnpm-lock.yaml，要连得上 npm 源）…')
  const result = spawnSync('pnpm', ['install'], { cwd: ROOT, stdio: 'inherit' })
  if (result.status !== 0) fail('pnpm install 没成功。连不上 npm 源时它会重试一阵再失败；看上面的输出，修好以后在仓库根目录再跑一次 pnpm install')
}

console.log(`
接下来：
  类型检查、单测、构建：pnpm --filter ${packageName} check
  在本机工作区里看它：pnpm run dev:plugin -- plugins/${name}
    （已经有一个在跑的话，先停：pnpm run dev:plugin:stop）
提交时把 plugins/${name} 和 pnpm-lock.yaml 的变化一起提交。`)
