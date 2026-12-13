#!/usr/bin/env node
/**
 * 构建以后核对产物守身份服务的托管约定和页面的安全约束，有一条不守就退出码 1：
 *
 *   1. 根上有 index.html，别的文件都在 assets/ 下，引用的地址都以 /login/assets/ 开头（身份服务只给 assets/ 长缓存）；
 *   2. index.html 带 meta CSP，没有内联脚本、内联样式和 style 属性（CSP 只放行同源文件）；
 *   3. 没有 source map、没有 data: 图片（img-src 只放行同源）；
 *   4. 产物里没有已归档的前端框架的包（@cavailab/qian-*），没有本机路径和回环地址这类环境值。
 */
import { checkPublicArtifact } from '../../../tools/verify-plugin-artifact.mjs'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONTENT_SECURITY_POLICY } from './csp.ts'

const dist = fileURLToPath(new URL('../dist/auth', import.meta.url))
const problems = []

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const files = walk(dist).map(path => relative(dist, path).split(sep).join('/'))
if (!files.includes('index.html')) problems.push('根上没有 index.html')
for (const file of files) {
  if (file !== 'index.html' && !file.startsWith('assets/')) problems.push(`${file} 不在 assets/ 下`)
  if (file.endsWith('.map')) problems.push(`${file} 是 source map`)
}

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const csp = html.indexOf(`<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}"`)
if (csp === -1) problems.push('index.html 里没有约定的 meta CSP')
else if (csp > html.search(/<(?:script|link)\b/)) problems.push('meta CSP 要在所有脚本和样式之前')
for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!/\bsrc=/.test(match[1]) || match[2].trim() !== '') problems.push('index.html 里有内联脚本')
}
if (/<style\b/.test(html)) problems.push('index.html 里有内联样式')
if (/\sstyle=/.test(html)) problems.push('index.html 里有 style 属性')
for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
  if (!match[1].startsWith('/login/assets/')) problems.push(`index.html 引用了 ${match[1]}，不在 /login/assets/ 下`)
}

const forbidden = [
  [/@cavailab\/qian/, '已归档的前端框架的包'],
  [/\/(?:Users|home)\/[A-Za-z0-9._-]+\//, '本机路径'],
  [/(?:https?:\/\/|["'`])(?:127(?:\.\d{1,3}){3}|localhost|\[::1\])(?=[:/?#"`'])/i, '写死的回环部署地址'],
  [/data:image\//, 'data: 图片'],
  [/\/api\/(?:model-gateway|integrations|connections\/admin)\//, '管理端接口或插件代码'],
]
for (const file of files) {
  if (!/\.(?:html|js|css)$/.test(file)) continue
  const text = readFileSync(join(dist, file), 'utf8')
  checkPublicArtifact(file, text)
  for (const [pattern, what] of forbidden) if (pattern.test(text)) problems.push(`${file} 里有${what}（${pattern}）`)
}

if (problems.length > 0) {
  console.error('认证页的构建产物没过核对：')
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exitCode = 1
} else {
  console.log(`认证页的构建产物核对通过：${files.length} 个文件，meta CSP 在，没有内联脚本与样式，引用都在 /login/assets/ 下，没有已归档框架的包与环境值。`)
}
