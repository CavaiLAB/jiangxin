#!/usr/bin/env node
// 核对发行目录里入库的插件包产物和源码对得上：vendor/ 下的 tarball、package.json、package-lock.json
// 和生成的补丁（patches/ 下由 scripts/vendor-packages.sh 生成的那几个）。改了进发行目录的插件包，
// 或者 @jx/ui-kit、@jx/plugin-build，却忘了重跑 vendor-packages.sh，这里会报出来。
//
// 用法：node distribution/scripts/check-vendor.mjs [--no-build]
//   先在仓库根 pnpm install。默认先在各插件包目录里构建一次（和 vendor-packages.sh 一样），
//   再 pnpm pack 到临时目录，和 vendor/ 里入库的 tarball 比；--no-build 跳过构建，用现有的 lib/。
//   核对的包取自 distribution/package.json 里写成 file:vendor/*.tgz 的依赖。通过以 0 退出，没通过以 1 退出。
//
// 怎么比：打包和 vendor-packages.sh 一样挂上 scripts/pack-hooks.cjs（把包内 package.json 的依赖表摆回源码
// 的顺序），包里的每个文件因此是确定的。压缩出来的字节却随 zlib 的实现变：官方构建的 Node 自带的 zlib 和
// 系统的 zlib 压出来不一样，换台机器重打，tarball 不一定逐字节相同。所以字节相同直接算通过，不同就解包后
// 逐个文件比：文件清单、可执行位、内容都要一样。锁文件里记的完整性校验值，要和入库的 tarball 本身对得上
// （npm ci 核的就是这个）。只用 Node 自带模块。

import { checkClientPackage } from '../../tools/verify-plugin-artifact.mjs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = join(DIST, '..')
const build = !process.argv.includes('--no-build')
const failures = []
const fail = (message) => failures.push(message)

/** 解析 tar：返回 路径 → { mode, content }。认 ustar 的前缀、pax 与 GNU 的长路径；目录不记。 */
function readTar(buffer) {
  const entries = new Map()
  let offset = 0
  let longPath = null
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const text = (start, length) => {
      const raw = header.subarray(start, start + length)
      const end = raw.indexOf(0)
      return raw.subarray(0, end < 0 ? length : end).toString('utf8')
    }
    const size = parseInt(text(124, 12).trim() || '0', 8)
    const type = header[156] === 0 ? '0' : String.fromCharCode(header[156])
    const prefix = text(257, 6).startsWith('ustar') ? text(345, 155) : ''
    const body = buffer.subarray(offset + 512, offset + 512 + size)
    offset += 512 + Math.ceil(size / 512) * 512
    if (type === 'x') {
      for (const record of body.toString('utf8').split('\n')) {
        const match = record.match(/^\d+ path=(.*)$/)
        if (match) longPath = match[1]
      }
      continue
    }
    if (type === 'L') {
      longPath = body.toString('utf8').replace(/\0+$/, '')
      continue
    }
    if (type === 'g' || type === '5') continue
    const path = longPath ?? (prefix ? `${prefix}/${text(0, 100)}` : text(0, 100))
    longPath = null
    entries.set(path, { mode: parseInt(text(100, 8).trim() || '0', 8), type, content: Buffer.from(body) })
  }
  return entries
}

/** 两个 tarball 解包后的差异，一处一行；没有差异返回空数组。 */
function diffTarballs(committed, fresh) {
  const a = readTar(gunzipSync(committed))
  const b = readTar(gunzipSync(fresh))
  const differences = []
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(path)
    const y = b.get(path)
    if (!x) differences.push(`入库的 tarball 里少了 ${path}`)
    else if (!y) differences.push(`入库的 tarball 里多了 ${path}（源码里已经没有）`)
    else if (x.type !== y.type) differences.push(`${path} 的条目类型不同`)
    else if ((x.mode & 0o111) !== (y.mode & 0o111)) differences.push(`${path} 的可执行位不同`)
    else if (!x.content.equals(y.content)) differences.push(`${path} 的内容不同`)
  }
  return differences
}

/** 照 vendor-packages.sh 第 5 步：插件行的 name 从包名改成相对补丁文件的入口路径（每行只换第一处，同 sed）。 */
function renderPatchBody(source, name, entry) {
  const from = `name: '${name}'`
  return source.split('\n').map((line) => line.replace(from, () => `name: '${entry}'`)).join('\n')
}

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')}（在 ${relative(ROOT, cwd) || '.'}）失败：\n${result.stdout}${result.stderr}`)
  return result.stdout
}

// 和 vendor-packages.sh 打包时挂同一个钩子（pnpm 11 的 pack 不收 --pnpmfile，只能经环境变量传）。
const PACK_HOOKS = join(DIST, 'scripts', 'pack-hooks.cjs')
if (!existsSync(PACK_HOOKS)) {
  console.error('check-vendor: distribution/scripts/pack-hooks.cjs 不存在，打包结果不确定，没法比')
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(join(DIST, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(DIST, 'package-lock.json'), 'utf8'))
const vendored = Object.entries(manifest.dependencies ?? {}).filter(([, spec]) => spec.startsWith('file:vendor/'))
if (vendored.length === 0) fail('distribution/package.json 里没有 file:vendor/ 的依赖，没有可核对的包')

// 工作区里的包：名字 → 目录。进发行目录的插件包都在 plugins/ 或 packages/ 下。
const workspace = new Map()
for (const group of ['plugins', 'packages']) {
  for (const dir of readdirSync(join(ROOT, group))) {
    const file = join(ROOT, group, dir, 'package.json')
    if (existsSync(file)) workspace.set(JSON.parse(readFileSync(file, 'utf8')).name, join(ROOT, group, dir))
  }
}

const patchFiles = readdirSync(join(DIST, 'patches')).filter((file) => file.endsWith('.yml')).sort()
const scratch = mkdtempSync(join(tmpdir(), 'jx-check-vendor-'))
try {
  for (const [name, spec] of vendored) {
    const file = spec.slice('file:vendor/'.length)
    const dir = workspace.get(name)
    if (!dir) {
      fail(`${name}：在 plugins/、packages/ 下找不到这个包的源码`)
      continue
    }
    const source = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const expectedFile = `${name.replace(/^@/, '').replace('/', '-')}-${source.version}.tgz`
    if (file !== expectedFile) fail(`${name}：distribution/package.json 指向 vendor/${file}，源码的版本 ${source.version} 对应 vendor/${expectedFile}`)
    const committedPath = join(DIST, 'vendor', file)
    if (!existsSync(committedPath)) {
      fail(`${name}：vendor/${file} 不存在`)
      continue
    }
    const committed = readFileSync(committedPath)

    // 锁文件：根依赖、解析地址、版本、完整性校验值都要和入库的 tarball 对得上。
    const locked = lock.packages?.[`node_modules/${name}`]
    const integrity = `sha512-${createHash('sha512').update(committed).digest('base64')}`
    if (lock.packages?.['']?.dependencies?.[name] !== spec) fail(`${name}：package-lock.json 根依赖写的不是 ${spec}`)
    if (!locked) fail(`${name}：package-lock.json 里没有 node_modules/${name}`)
    else {
      if (locked.resolved !== spec) fail(`${name}：package-lock.json 的 resolved 是 ${locked.resolved}，应为 ${spec}`)
      if (locked.version !== source.version) fail(`${name}：package-lock.json 的版本是 ${locked.version}，源码是 ${source.version}`)
      if (locked.integrity !== integrity) fail(`${name}：package-lock.json 记的完整性校验值和 vendor/${file} 对不上（npm ci 会失败）`)
    }

    // 从源码重新构建、打包，与入库的比。
    if (build) run('pnpm', ['run', '--silent', source.scripts?.['build:dsh'] ? 'build:dsh' : 'build'], dir)
    const out = join(scratch, name.replace(/[@/]/g, '_'))
    run('pnpm', ['pack', '--pack-destination', out], dir, { ...process.env, pnpm_config_pnpmfile: PACK_HOOKS })
    const packed = readdirSync(out).filter((entry) => entry.endsWith('.tgz'))
    if (packed.length !== 1) throw new Error(`${name}：pnpm pack 没有产出唯一的 tarball（${packed.join('、') || '无'}）`)
    const fresh = readFileSync(join(out, packed[0]))
    const sameBytes = committed.equals(fresh)
    const differences = sameBytes ? [] : diffTarballs(committed, fresh)
    for (const difference of differences) fail(`${name}：${difference}`)

    // 生成的补丁：找开头写着「从 <包名>@」的那个，正文要等于包里补丁改写插件行以后的样子。
    const entries = readTar(gunzipSync(fresh))
    checkClientPackage(entries)
    const packedManifest = JSON.parse(entries.get('package/package.json').content.toString('utf8'))
    const patchInPackage = packedManifest.dsh?.bundle?.patch
    const main = String(packedManifest.main ?? '').replace(/^\.\//, '')
    if (!patchInPackage || !entries.has(`package/${patchInPackage.replace(/^\.\//, '')}`)) fail(`${name}：包里没有 dsh.bundle.patch 指的补丁文件`)
    else if (!entries.has(`package/${main}`)) fail(`${name}：包里没有入口文件 ${main}`)
    else {
      const generated = patchFiles.filter((patch) => readFileSync(join(DIST, 'patches', patch), 'utf8').split('\n', 1)[0].includes(`从 ${name}@`))
      if (generated.length !== 1) fail(`${name}：patches/ 下由它生成的补丁应有一个，找到 ${generated.length} 个`)
      else {
        const text = readFileSync(join(DIST, 'patches', generated[0]), 'utf8')
        const original = entries.get(`package/${patchInPackage.replace(/^\.\//, '')}`).content.toString('utf8')
        const body = renderPatchBody(original, name, `../node_modules/${name}/${main}`)
        const header = text.slice(0, text.length - body.length)
        if (body === original) fail(`${name}：包里的补丁没有 name: '${name}' 这一行，没法改成路径写法`)
        else if (!text.endsWith(body) || header.split('\n').some((line) => line !== '' && !line.startsWith('#'))) fail(`${name}：patches/${generated[0]} 和包里的补丁对不上`)
        else if (!header.split('\n', 1)[0].includes(`从 ${name}@${source.version} `)) fail(`${name}：patches/${generated[0]} 开头记的版本不是 ${source.version}`)
      }
    }

    const verdict = differences.length > 0 ? '和源码对不上' : sameBytes ? '与源码一致（tarball 逐字节相同）' : '与源码一致（解包后逐个文件相同，压缩的字节不同）'
    console.log(`check-vendor: ${name} → vendor/${file}：${verdict}`)
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}

if (failures.length > 0) {
  for (const message of failures) console.error(`check-vendor: ${message}`)
  console.error('check-vendor: 发行目录里的插件包产物和源码对不上。在仓库根 pnpm install 以后跑 distribution/scripts/vendor-packages.sh，把它改动的文件一起提交。')
  process.exit(1)
}
console.log('check-vendor: 发行目录的插件包产物、package.json、锁文件与生成的补丁都和源码对得上。')
