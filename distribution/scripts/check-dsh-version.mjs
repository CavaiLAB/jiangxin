#!/usr/bin/env node
// 换 DSH 版本时要跟着改的地方，是不是都和 distribution/package.json 钉的版本一致。只用 Node 自带模块。
//
// 为什么要有：DSH 的版本除了钉在 distribution/package.json，还写在根 catalog、各插件包的 engines.dsh、
// 品牌包的源码与夹具、桌面壳的单测、外联检查的镜像标签、设置锁定脚本的版本范围和几份说明里。
// 漏改一处，有的是单测不过，有的是检查悄悄测了旧版本（镜像标签），有的是插件被 DSH 停用（engines.dsh）。
//
// 用法：node distribution/scripts/check-dsh-version.mjs [--list]
//   不带参数：逐处核对，列出对不上的地方，有就以 1 退出，都对得上以 0 退出。
//   --list：只打印清单（每一处在哪、为什么要跟着改），不核对。
// 发行目录装了依赖（npm ci --ignore-scripts）时，再拿装好的 DSH 核几样内容：品牌包首页夹具、许可全文、
// 照抄的 personaPrefix、插件构建工具的共享模块表、cordis 与 schemastery 的版本。没装就跳过这几样并说明；
// 装的版本和钉的不一样时算没通过（先重装再核）。
// 说明里写的现行版本也在清单里：升完版本要一起改（docs/10-dsh-upgrade.md 第 10 节）。
// 带日期的记录不在清单里（apps/desktop/docs/ 下的盘点、「在某版上实测」这类句子）。
// 和版本矩阵的核对（tools/check-versions.mjs，docs/17-versions.md）分工：那边只管 versions.json 登记的
// 来源和跟着写的几处，CI 里跑；这里管清单上的全部地方和装好的 DSH 的内容。锁文件、catalog、engines.dsh
// 两边都查，是有意的；矩阵本身写的 DSH 版本也在这里的清单上。

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const readJson = (file) => JSON.parse(read(file))
const listOnly = process.argv.includes('--list')
for (const arg of process.argv.slice(2)) {
  if (arg !== '--list') {
    console.error(`check-dsh-version: 不认识的参数 ${arg}`)
    process.exit(2)
  }
}

// --- 版本号：解析、比较、范围（按「包含预发布版本」算，和 DSH 判断 engines.dsh 的办法一样）---------------
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/
function parse(version) {
  const m = VERSION.exec(version)
  if (m === null) return undefined
  return { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] === undefined ? [] : m[4].split('.') }
}
function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a.nums[i] !== b.nums[i]) return a.nums[i] < b.nums[i] ? -1 : 1
  if (a.pre.length === 0 || b.pre.length === 0) return a.pre.length === b.pre.length ? 0 : a.pre.length === 0 ? 1 : -1
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    if (a.pre[i] === undefined) return -1
    if (b.pre[i] === undefined) return 1
    if (a.pre[i] === b.pre[i]) continue
    const an = /^\d+$/.test(a.pre[i])
    const bn = /^\d+$/.test(b.pre[i])
    if (an && bn) return Number(a.pre[i]) < Number(b.pre[i]) ? -1 : 1
    if (an !== bn) return an ? -1 : 1
    return a.pre[i] < b.pre[i] ? -1 : 1
  }
  return 0
}
/** 只认这几种写法：精确版本、~x.y.z、^x.y.z、空格分开的 >=、>、<=、<、=。认不出就返回 undefined。 */
function satisfies(version, range) {
  const v = parse(version)
  if (v === undefined) return undefined
  const comparators = []
  for (const part of range.trim().split(/\s+/)) {
    const m = /^(>=|<=|>|<|=|~|\^)?(.+)$/.exec(part)
    const bound = m === null ? undefined : parse(m[2])
    if (bound === undefined) return undefined
    const op = m[1] ?? '='
    if (op === '~') {
      comparators.push(['>=', bound], ['<', { nums: [bound.nums[0], bound.nums[1] + 1, 0], pre: ['0'] }])
    } else if (op === '^') {
      const upper = bound.nums[0] > 0 ? [bound.nums[0] + 1, 0, 0] : bound.nums[1] > 0 ? [0, bound.nums[1] + 1, 0] : [0, 0, bound.nums[2] + 1]
      comparators.push(['>=', bound], ['<', { nums: upper, pre: ['0'] }])
    } else comparators.push([op, bound])
  }
  return comparators.every(([op, bound]) => {
    const c = compare(v, bound)
    return op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '<' ? c < 0 : c === 0
  })
}

// --- 钉住的版本 ----------------------------------------------------------------------------------------
const pinned = readJson('distribution/package.json').dependencies?.['@deepseek-ai/dsh']
if (typeof pinned !== 'string' || parse(pinned) === undefined) {
  console.error(`check-dsh-version: distribution/package.json 里的 @deepseek-ai/dsh 必须是精确版本，现在是 ${JSON.stringify(pinned)}`)
  process.exit(1)
}
const esc = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// --- 清单 ------------------------------------------------------------------------------------------------
// 每一处：在哪个文件、属于哪一类、为什么要跟着改、怎么找出写在那里的版本（正则的第一个捕获组）、至少要找到几处。
// find 也可以是函数，返回 [{ found, ok, where }]。
const V = '(\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?)'
const PLACES = [
  // 依赖与锁文件
  { group: '依赖与锁文件', file: 'distribution/package-lock.json', why: '锁文件要跟着刷新，npm ci 按它装', find: () => {
    const lock = readJson('distribution/package-lock.json')
    return [
      { where: 'packages[""].dependencies', found: lock.packages?.['']?.dependencies?.['@deepseek-ai/dsh'] },
      { where: 'packages["node_modules/@deepseek-ai/dsh"].version', found: lock.packages?.['node_modules/@deepseek-ai/dsh']?.version },
    ].map((x) => ({ ...x, ok: x.found === pinned }))
  } },
  { group: '依赖与锁文件', file: 'pnpm-workspace.yaml', why: '根 catalog 里的 DSH 客户端包，插件包和独立宿主按它装', re: new RegExp(`^\\s*'@deepseek-ai/dsh-[a-z0-9-]+':\\s*'${V}'`, 'gm'), min: 1 },
  { group: '依赖与锁文件', file: 'pnpm-lock.yaml', why: '根 catalog 改了以后 pnpm install 刷新的锁文件', find: () => {
    const lines = read('pnpm-lock.yaml').split('\n')
    const out = []
    let inCatalog = false
    for (let i = 0; i < lines.length; i++) {
      if (/^catalogs:/.test(lines[i])) { inCatalog = true; continue }
      if (inCatalog && /^\S/.test(lines[i])) break
      const name = /^\s{4}'?(@deepseek-ai\/dsh-[a-z0-9-]+)'?:\s*$/.exec(lines[i])
      if (!inCatalog || name === null) continue
      for (const key of ['specifier', 'version']) {
        const m = new RegExp(`^\\s{6}${key}:\\s*${V}`).exec(lines[i + (key === 'specifier' ? 1 : 2)] ?? '')
        out.push({ where: `catalogs ${name[1]} ${key}（第 ${String(i + 1)} 行起）`, found: m?.[1], ok: m?.[1] === pinned })
      }
    }
    return out.length > 0 ? out : [{ where: 'catalogs', found: undefined, ok: false }]
  } },
  { group: '依赖与锁文件', file: 'packages/*、platform/*/*、plugins/*、apps/console 的 package.json', why: 'DSH 的包要么写 catalog:，要么写钉的精确版本；engines.dsh 写钉的精确版本，对不上 DSH 会停用这个插件', find: () => {
    const out = []
    const manifests = ['apps/console/package.json']
    for (const dir of ['packages', 'plugins', 'platform/plugins', 'platform/apps']) {
      if (!existsSync(join(ROOT, dir))) continue
      for (const name of readdirSync(join(ROOT, dir))) if (existsSync(join(ROOT, dir, name, 'package.json'))) manifests.push(`${dir}/${name}/package.json`)
    }
    for (const file of manifests.sort()) {
      const manifest = readJson(file)
      if (manifest.engines?.dsh !== undefined) out.push({ where: `${file} engines.dsh`, found: manifest.engines.dsh, ok: manifest.engines.dsh === pinned })
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        for (const [dep, spec] of Object.entries(manifest[field] ?? {})) {
          if (!/^@deepseek-ai\/dsh(-|$)/.test(dep) || spec === 'catalog:') continue
          out.push({ where: `${file} ${field}.${dep}`, found: spec, ok: spec === pinned })
        }
      }
    }
    return out
  } },

  // 版本矩阵（docs/17-versions.md）：tools/check-versions.mjs 核对矩阵和它登记的来源、跟着写的几处一致，
  // 这里只看矩阵自己写的 DSH 版本是不是钉的那个，两边重叠是有意的。
  { group: '版本矩阵', file: 'versions.json', why: '版本矩阵里 id 为 dsh 的那一项的 value；pnpm run versions:check 也核它和来源、跟着写的几处一致', find: () => {
    const item = (readJson('versions.json').items ?? []).find((x) => x.id === 'dsh')
    return [{ where: 'items[id=dsh].value', found: item?.value, ok: item?.value === pinned }]
  } },
  { group: '版本矩阵', file: 'docs/17-versions.md', why: '版本矩阵那一篇的两张表：第 1 节当前这一行的 DSH 一格，第 2 节 DSH 那一行现在的值；pnpm run versions:check 也核这一篇写着现在的值', find: () => {
    const text = read('docs/17-versions.md')
    const now = new RegExp(`^\\| DSH \\| \`${V}\` \\|`, 'm').exec(text)
    const label = readJson('versions.json').jiangxin
    const lines = text.split('\n')
    const header = lines.findIndex((line) => /^\|.*\| DSH \|/.test(line))
    const col = header < 0 ? -1 : lines[header].split('|').map((cell) => cell.trim()).indexOf('DSH')
    const row = header < 0 ? undefined : lines.slice(header + 2).find((line) => line.startsWith('|') && line.split('|')[1]?.trim() === label)
    const cell = row === undefined || col < 0 ? undefined : row.split('|')[col]
    const inMatrix = cell === undefined ? null : new RegExp(`\`${V}\``).exec(cell)
    return [
      { where: `第 1 节矩阵里「${String(label)}」那一行的 DSH 一格`, found: inMatrix?.[1], ok: inMatrix?.[1] === pinned },
      { where: '第 2 节「DSH」那一行', found: now?.[1], ok: now?.[1] === pinned },
    ]
  } },

  // 品牌包、插件构建工具、认证页里跟着版本走的
  { group: '跟着版本走的源码与夹具', file: 'plugins/brand-theme/src/brand.ts', why: 'UPSTREAM.pinnedVersion：关于行取不到运行中实例的版本时显示它', re: new RegExp(`pinnedVersion:\\s*'${V}'`, 'g'), min: 1 },
  { group: '跟着版本走的源码与夹具', file: 'plugins/brand-theme/NOTICE.md', why: '随包分发的第三方声明里写着基于哪一版', re: new RegExp(`DSH（版本 ${V}）`, 'g'), min: 1 },
  { group: '跟着版本走的源码与夹具', file: 'plugins/brand-theme/tests/index-html.test.ts', why: '单测里那份首页 HTML 的夹具是这一版的原文，换版本要换成新版的原文（装了依赖时下面会对内容）', re: new RegExp(`夹具是 DSH ${V} 发布的`, 'g'), min: 1 },
  { group: '跟着版本走的源码与夹具', file: 'packages/plugin-build/src/build-plugin.mjs', why: 'DSH_PLATFORM_MODULES 是这一版的共享模块表，换版本要对着新版核（装了依赖时下面会对内容）', re: new RegExp(`DSH ${V} 的共享模块表`, 'g'), min: 1 },
  { group: '跟着版本走的源码与夹具', file: 'apps/console/auth/NOTICE.md', why: '认证页的第三方声明里写着用到的 DSH 包的版本', re: new RegExp(`\`@deepseek-ai/dsh-client-ui-theme\` \\| ${V} \\|`, 'g'), min: 1 },
  { group: '跟着版本走的源码与夹具', file: 'distribution/patches/90-presets.yml', why: '由 distribution/scripts/gen-presets-patch.mjs 从这一版 DSH 自带的预设整行生成，开头记着版本；换版本要重新生成，看上游的预设变了什么，不手改（--check 也会报不一致）', re: new RegExp(`从 @deepseek-ai/dsh-web-app@${V} 的预设生成`, 'g'), min: 1 },
  { group: '跟着版本走的源码与夹具', file: 'apps/desktop/src/overlay.js', why: '注释里记着「workspace-controller 这一行在这一版里没有别的默认配置」：壳的补丁整行替换它，换版本要先看 distribution/baselines/dump-config.upstream-rows.yml 里这一行还是没有 config，再改版本号', re: new RegExp(`workspace-controller 这一行在 ${V} 里没有别的默认配置`, 'g'), min: 1 },

  // 测试与检查脚本
  { group: '测试与检查脚本', file: 'apps/desktop/tests/isolation.test.js', why: '单测写死了钉的版本，不改单测不过', re: new RegExp(`(?:assert\\.equal\\(pinned, '${V}'\\)|钉死的是 DSH ${V}；)`, 'g'), min: 2, pick: (m) => m[1] ?? m[2] },
  { group: '测试与检查脚本', file: 'distribution/tests/settings-lock.mjs', why: '测试用的组合包声明的 engines.dsh 范围要认钉的版本，不然 dsh plugin add 拒绝安装', find: () => {
    const m = /engines:\s*\{\s*dsh:\s*'([^']+)'\s*\}/.exec(read('distribution/tests/settings-lock.mjs'))
    const ok = m === null ? false : satisfies(pinned, m[1])
    return [{ where: 'engines.dsh 范围', found: m?.[1], ok: ok === true, note: ok === undefined ? '认不出这个范围的写法' : undefined }]
  } },
  { group: '测试与检查脚本', file: 'tests/egress/build-images.sh', why: '外联检查的 DSH 镜像标签写着版本；标签不改，检查可能用的还是旧版本的镜像', re: new RegExp(`/dsh:${V}`, 'g'), min: 2 },
  { group: '测试与检查脚本', file: 'tests/egress/run.sh', why: '同上，运行时按这个标签找镜像', re: new RegExp(`/dsh:${V}`, 'g'), min: 2 },
  { group: '测试与检查脚本', file: 'tests/egress/docker/dsh.Dockerfile', why: '镜像说明里写着版本', re: new RegExp(`^# DSH ${V}（`, 'gm'), min: 1 },
  { group: '测试与检查脚本', file: 'apps/web/proxy-test/run.sh', why: '反向代理验证复用外联检查的 DSH 镜像，标签写着版本', re: new RegExp(`/dsh:${V}`, 'g'), min: 1 },
  { group: '测试与检查脚本', file: 'apps/desktop/scripts/check-patches.sh', why: '说明里写着源码按哪个标签检出', re: new RegExp(`dsh-v${V}`, 'g'), min: 1 },
  { group: '测试与检查脚本', file: 'patches/README.md', why: '源码补丁对着哪个标签写的；换版本先跑 check-patches.sh，能打上再改', re: new RegExp(`标签 \`dsh-v${V}\``, 'g'), min: 1 },
  { group: '测试与检查脚本', file: 'patches/desktop-*.patch', why: '每个源码补丁的文件头写着针对的版本和标签', find: () => {
    const out = []
    for (const name of readdirSync(join(ROOT, 'patches')).filter((f) => /^desktop-.*\.patch$/.test(f)).sort()) {
      const text = read(`patches/${name}`)
      for (const m of text.matchAll(new RegExp(`针对　　DSH ${V}（标签 dsh-v${V}`, 'g'))) {
        out.push({ where: `patches/${name}`, found: m[1] === m[2] ? m[1] : `${m[1]} / dsh-v${m[2]}`, ok: m[1] === pinned && m[2] === pinned })
      }
    }
    return out
  } },

  // 说明里写的现行版本（docs/10-dsh-upgrade.md 第 10 节：升完以后搜一遍旧版本号，逐处改）
  { group: '说明里写的现行版本', file: 'AGENTS.md', re: new RegExp(`（现在是 \`${V}\`）`, 'g'), min: 1 },
  { group: '说明里写的现行版本', file: 'README.md', re: new RegExp(`钉死版本的 DSH（\`${V}\`）`, 'g'), min: 1 },
  { group: '说明里写的现行版本', file: 'docs/glossary.md', re: new RegExp(`现在钉的版本是 \`${V}\``, 'g'), min: 1 },
  { group: '说明里写的现行版本', file: 'packages/README.md', re: new RegExp(`统一钉死 DSH \`${V}\``, 'g'), min: 1 },
  { group: '说明里写的现行版本', file: 'distribution/README.md', re: new RegExp(`(?:精确依赖 \`@deepseek-ai/dsh@${V}\`|「当前版本：${V}」|「基于 DSH ${V} 构建」)`, 'g'), min: 3, pick: (m) => m[1] ?? m[2] ?? m[3] },
  { group: '说明里写的现行版本', file: 'distribution/docs/dsh-facts.md', why: '每条事实对着哪个标签核的；改之前先在新版本上重核（docs/10-dsh-upgrade.md 第 10 节）', re: new RegExp(`(?:（标签 \`dsh-v${V}\`）|钉死的版本是 \`${V}\`)`, 'g'), min: 2, pick: (m) => m[1] ?? m[2] },
  { group: '说明里写的现行版本', file: 'apps/web/README.md', re: new RegExp(`\`@deepseek-ai/dsh@${V}\``, 'g'), min: 1 },
  { group: '说明里写的现行版本', file: 'apps/desktop/README.md', re: new RegExp(`(?:已发布的 DSH \`${V}\`|「基于 DSH ${V} 构建」|按标签 \`dsh-v${V}\`)`, 'g'), min: 3, pick: (m) => m[1] ?? m[2] ?? m[3] },
  { group: '说明里写的现行版本', file: 'plugins/brand-theme/README.md', re: new RegExp(`(?:对应 DSH 版本：\`${V}\`|精确依赖 \`@deepseek-ai/dsh@${V}\`|dsh-client-ui-layout@${V}|「基于 DSH ${V} 构建」)`, 'g'), min: 4, pick: (m) => m[1] ?? m[2] ?? m[3] ?? m[4] },
  { group: '说明里写的现行版本', file: 'plugins/enterprise-workbench/README.md', re: new RegExp(`(?:对应 DSH 版本：\`${V}\`|版本钉死 \`${V}\`)`, 'g'), min: 2, pick: (m) => m[1] ?? m[2] },
  { group: '说明里写的现行版本', file: 'tests/egress/README.md', re: new RegExp(`(?:jx-egress/dsh:${V}|DSH ${V} 插件页上)`, 'g'), min: 3, pick: (m) => m[1] ?? m[2] },
]

// 装了依赖时，拿装好的 DSH 核内容。
const installedManifest = join(ROOT, 'distribution', 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
const installed = existsSync(installedManifest) ? JSON.parse(readFileSync(installedManifest, 'utf8')).version : undefined
const nm = (...parts) => join(ROOT, 'distribution', 'node_modules', '@deepseek-ai', ...parts)
const CONTENT = [
  { file: 'plugins/brand-theme/tests/index-html.test.ts', why: '首页夹具和装好的 @deepseek-ai/dsh-web-frontend/dist/index.html 逐字相同', check: () => {
    const fixture = /const UPSTREAM_INDEX = `([\s\S]*?)`/.exec(read('plugins/brand-theme/tests/index-html.test.ts'))?.[1]
    const actual = readFileSync(nm('dsh-web-frontend', 'dist', 'index.html'), 'utf8')
    return fixture === actual ? undefined : '夹具和装好的 index.html 不一样：把夹具换成新版的原文，再看单测和替换逻辑'
  } },
  { file: 'plugins/brand-theme/src/brand.ts、plugins/brand-theme/NOTICE.md', why: '许可全文和装好的 @deepseek-ai/dsh/LICENSE 相同', check: () => {
    const license = readFileSync(nm('dsh', 'LICENSE'), 'utf8').trim()
    const inBrand = /UPSTREAM_LICENSE_TEXT = `([\s\S]*?)`/.exec(read('plugins/brand-theme/src/brand.ts'))?.[1]?.trim()
    const inNotice = /```\n([\s\S]*?)```/.exec(read('plugins/brand-theme/NOTICE.md'))?.[1]?.trim()
    const bad = [inBrand === license ? '' : 'brand.ts 的 UPSTREAM_LICENSE_TEXT', inNotice === license ? '' : 'NOTICE.md 的许可全文'].filter(Boolean)
    return bad.length === 0 ? undefined : `${bad.join('、')}和装好的 LICENSE 不一样`
  } },
  { file: 'plugins/brand-theme/cordis.patch.yml', why: '照抄的 personaPrefix 和装好的 @deepseek-ai/dsh-web-app/cordis.patch.yml 里的相同（补丁整行替换 config，原文要照抄）', check: () => {
    const ours = personaPrefix(read('plugins/brand-theme/cordis.patch.yml'))
    const upstream = personaPrefix(readFileSync(nm('dsh-web-app', 'cordis.patch.yml'), 'utf8'))
    if (upstream === undefined) return '装好的 web-app 组合里找不到 system-prompt 的 personaPrefix：上游改了写法，人工看 distribution/baselines/dump-config.upstream-rows.yml'
    return ours === upstream ? undefined : `我们照抄的是「${String(ours)}」，上游现在是「${upstream}」`
  } },
  { file: 'packages/plugin-build/src/build-plugin.mjs', why: 'DSH_PLATFORM_MODULES 和装好的界面里的共享模块表相同（表里少了的模块，插件运行时 require 会抛错）', check: () => {
    const ours = /export const DSH_PLATFORM_MODULES = \[([\s\S]*?)\]/.exec(read('packages/plugin-build/src/build-plugin.mjs'))?.[1]
    const ourList = ours === undefined ? [] : [...ours.matchAll(/'([^']+)'/g)].map((m) => m[1])
    const assets = nm('dsh-web-frontend', 'dist', 'assets')
    let upstreamList
    for (const name of readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f))) {
      const literal = /function [\w$]+\(\)\{return(\{react:[^{}]*\})\}/.exec(readFileSync(join(assets, name), 'utf8'))?.[1]
      if (literal !== undefined) upstreamList = [...literal.matchAll(/[{,](?:"([^"]+)"|([A-Za-z_$][\w$]*)):/g)].map((m) => m[1] ?? m[2])
    }
    if (upstreamList === undefined) return '在装好的界面产物里认不出共享模块表（上游改了产物的写法）：人工对着源码 packages/client/web/src/platform.ts 的 PLATFORM_MODULES 核'
    const missing = upstreamList.filter((x) => !ourList.includes(x))
    const extra = ourList.filter((x) => !upstreamList.includes(x))
    return missing.length === 0 && extra.length === 0 ? undefined : `上游有、我们没有：${missing.join('、') || '无'}；我们有、上游没有：${extra.join('、') || '无'}`
  } },
  { file: 'pnpm-workspace.yaml、plugins/*/package.json', why: '@deepseek-ai/cordis、@deepseek-ai/schemastery 跟着 DSH 走：catalog 里的版本要满足装好的 DSH 声明的范围，插件包对 cordis 的对等依赖要和 DSH 写的一样', check: () => {
    const dsh = JSON.parse(readFileSync(nm('dsh', 'package.json'), 'utf8'))
    const workspace = read('pnpm-workspace.yaml')
    const problems = []
    for (const dep of ['@deepseek-ai/cordis', '@deepseek-ai/schemastery']) {
      const range = dsh.dependencies?.[dep]
      const catalog = new RegExp(`^\\s*'${esc(dep)}':\\s*'([^']+)'`, 'm').exec(workspace)?.[1]
      if (range === undefined || catalog === undefined) {
        problems.push(`${dep}：DSH 的依赖（${String(range)}）或 catalog（${String(catalog)}）找不到`)
        continue
      }
      const exact = catalog.replace(/^[~^]/, '')
      if (satisfies(exact, range) !== true) problems.push(`${dep}：catalog 是 ${catalog}，DSH 要 ${range}`)
      if (dep === '@deepseek-ai/cordis') {
        for (const name of readdirSync(join(ROOT, 'plugins'))) {
          const file = `plugins/${name}/package.json`
          if (!existsSync(join(ROOT, file))) continue
          const peer = readJson(file).peerDependencies?.[dep]
          if (peer !== undefined && peer !== range) problems.push(`${file} 的 peerDependencies.${dep} 是 ${peer}，DSH 写的是 ${range}`)
        }
      }
    }
    return problems.length === 0 ? undefined : problems.join('；')
  } },
]

/** 从补丁文本里取 system-prompt 那一行的 personaPrefix（认行内写法和 >- 折行写法）。 */
function personaPrefix(text) {
  const lines = text.split('\n')
  let inRow = false
  for (let i = 0; i < lines.length; i++) {
    if (/^- id:\s*system-prompt\s*$/.test(lines[i])) { inRow = true; continue }
    if (inRow && /^\S/.test(lines[i])) inRow = false
    if (!inRow) continue
    const m = /^(\s*)personaPrefix:\s*(.*)$/.exec(lines[i])
    if (m === null) continue
    if (/^>-?$/.test(m[2])) {
      const parts = []
      while (i + 1 < lines.length && lines[i + 1].search(/\S/) > m[1].length) parts.push(lines[++i].trim())
      return parts.join(' ')
    }
    return m[2].trim().replace(/^(['"])(.*)\1$/, '$2')
  }
  return undefined
}

// --- 打印清单或核对 ----------------------------------------------------------------------------------
if (listOnly) {
  console.log(`换 DSH 版本时要跟着改的地方（现在钉的是 ${pinned}，源头是 distribution/package.json）：`)
  let group
  for (const place of PLACES) {
    if (place.group !== group) {
      group = place.group
      console.log(`\n## ${group}`)
    }
    console.log(`- ${place.file}${place.why ? `：${place.why}` : ''}`)
  }
  console.log('\n## 和装好的 DSH 对内容（发行目录装了依赖时才核）')
  for (const item of CONTENT) console.log(`- ${item.file}：${item.why}`)
  process.exit(0)
}

const failures = []
let checked = 0
for (const place of PLACES) {
  let findings
  if (place.find !== undefined) {
    findings = place.find()
  } else {
    const text = read(place.file)
    findings = [...text.matchAll(place.re)].map((m) => {
      const found = place.pick ? place.pick(m) : m[1]
      const line = text.slice(0, m.index).split('\n').length
      return { where: `第 ${String(line)} 行`, found, ok: found === pinned }
    })
    if (findings.length < (place.min ?? 1)) {
      failures.push(`${place.file}：应当找到 ${String(place.min ?? 1)} 处写着版本的地方，只找到 ${String(findings.length)} 处（写法改了的话，同时改这个脚本里的清单）`)
    }
  }
  for (const f of findings) {
    checked++
    if (!f.ok) failures.push(`${place.file} ${f.where}：写的是 ${String(f.found)}，钉的是 ${pinned}${f.note ? `（${f.note}）` : ''}`)
  }
}

let contentNote
if (installed === undefined) {
  contentNote = `发行目录没装依赖，跳过 ${String(CONTENT.length)} 项内容核对（先 cd distribution && npm ci --ignore-scripts）`
} else if (installed !== pinned) {
  failures.push(`发行目录装的 DSH 是 ${installed}，钉的是 ${pinned}：先在 distribution/ 里 npm ci --ignore-scripts，再核内容`)
} else {
  for (const item of CONTENT) {
    let problem
    try {
      problem = item.check()
    } catch (error) {
      problem = `核不了：${error instanceof Error ? error.message : String(error)}`
    }
    checked++
    if (problem !== undefined) failures.push(`${item.file}：${problem}`)
  }
  contentNote = `内容核对了 ${String(CONTENT.length)} 项（对着装好的 DSH ${installed}）`
}

if (failures.length > 0) {
  console.error(`check-dsh-version: 有 ${String(failures.length)} 处和钉的 DSH ${pinned} 对不上：`)
  for (const failure of failures) console.error(`  - ${failure}`)
  if (contentNote) console.error(`check-dsh-version: ${contentNote}`)
  console.error('check-dsh-version: 清单和每一处为什么要跟着改：node distribution/scripts/check-dsh-version.mjs --list')
  process.exit(1)
}
console.error(`check-dsh-version: 都和钉的 DSH ${pinned} 一致（核了 ${String(checked)} 处）。${contentNote}`)
