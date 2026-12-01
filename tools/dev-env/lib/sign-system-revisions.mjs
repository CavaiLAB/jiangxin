#!/usr/bin/env node
// 本机开发环境的系统组件修订签名清单。
//
// Kun 的平台宿主开户时要求每个预装的 system 级组件在 Lifecycle 里有已激活、经信任根验签的修订，
// 修订由平台宿主的 --install-system-revisions 照签名清单安装。部署时清单由 Kun 的 scripts/sign-system-revisions.py 生成；
// 这里照它的口径（同一套选组件的规则、同一个目录摘要、Ed25519 签摘要的 32 字节原始值）用 Node 自带的 crypto 生成，
// 本机不用另装 Python 的 cryptography 包。算得对不对由安装那一步把关：摘要与宿主算的不一致、验签不过，Job 都会失败。
//
// 用法：node sign-system-revisions.mjs <Kun 的 plugins 目录> <私钥文件> <签名清单的输出文件> <公钥的输出文件>
//   私钥文件不存在时新生成一把（权限 0600），存在就沿用：同一份数据库里已激活的修订，下次起环境还认得这把钥。
//   私钥只给这一套本机开发环境用，放在它自己的状态目录里。

import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const FORMAT = 'qian.system-revisions.signatures/v1'
const MANIFEST = join('.qian-plugin', 'plugin.json')
// 不属于制品的构建产物与依赖目录，和 Kun 的签名脚本、平台宿主算摘要时的口径相同。
const EXCLUDED = new Set(['bin', 'obj', 'node_modules', 'dist'])

function fail(message) {
  console.error(`sign-system-revisions: ${message}`)
  process.exit(1)
}

/** 目录下所有属于制品的文件，键是用 / 分隔的相对路径。 */
function collect(folder, prefix = '', out = new Map()) {
  for (const entry of readdirSync(join(folder, prefix), { withFileTypes: true })) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    const full = join(folder, relative)
    const isDirectory = entry.isDirectory() || (entry.isSymbolicLink() && statSync(full).isDirectory())
    if (isDirectory) {
      if (!EXCLUDED.has(entry.name)) collect(folder, relative, out)
    } else {
      out.set(relative, readFileSync(full))
    }
  }
  return out
}

/** 目录摘要：按路径排好的「路径\t字节数\tSHA-256」清单（UTF-8、LF）再取 SHA-256。JS 的字符串比较按 UTF-16 码元，和 .NET 的序数比较一致。 */
function digest(folder) {
  const files = collect(folder)
  const keys = [...files.keys()].sort()
  const inventory = keys
    .map((key) => `${key}\t${files.get(key).length}\t${createHash('sha256').update(files.get(key)).digest('hex')}\n`)
    .join('')
  return `sha256:${createHash('sha256').update(inventory, 'utf8').digest('hex')}`
}

/** system 级、module 形态、不是骨架的组件。 */
function components(plugins) {
  const result = []
  for (const name of readdirSync(plugins).sort()) {
    const folder = join(plugins, name)
    if (!statSync(folder).isDirectory() || !existsSync(join(folder, MANIFEST))) continue
    const manifest = JSON.parse(readFileSync(join(folder, MANIFEST), 'utf8'))
    if (manifest.policy?.tier !== 'system' || manifest.runtime?.form !== 'module' || manifest['x-skeleton'] === true) continue
    result.push({ plugin: manifest.id, version: manifest.version, digest: digest(folder) })
  }
  if (result.length === 0) fail(`${plugins} 里没有 system 级、module 形态的组件`)
  return result.sort((a, b) => (a.plugin < b.plugin ? -1 : a.plugin > b.plugin ? 1 : 0))
}

const [pluginsArg, keyFile, outFile, publicFile] = process.argv.slice(2)
if (!pluginsArg || !keyFile || !outFile || !publicFile) fail('用法：sign-system-revisions.mjs <plugins 目录> <私钥文件> <签名清单> <公钥文件>')
const plugins = resolve(pluginsArg)
if (!existsSync(plugins) || !statSync(plugins).isDirectory()) fail(`目录不存在：${plugins}`)

if (!existsSync(keyFile)) {
  const { privateKey } = generateKeyPairSync('ed25519')
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' })
}
const privateKey = createPrivateKey(readFileSync(keyFile))
if (privateKey.asymmetricKeyType !== 'ed25519') fail('私钥必须是 Ed25519')
const publicKey = createPublicKey(privateKey)
const spki = publicKey.export({ type: 'spki', format: 'der' })

const artifacts = components(plugins).map((item) => ({
  ...item,
  signature: sign(null, Buffer.from(item.digest.slice('sha256:'.length), 'hex'), privateKey).toString('base64'),
}))
const document = { format: FORMAT, keyId: `sha256:${createHash('sha256').update(spki).digest('hex')}`, source: `dir:${plugins}`, artifacts }
writeFileSync(outFile, `${JSON.stringify(document, null, 2)}\n`)
writeFileSync(publicFile, publicKey.export({ type: 'spki', format: 'pem' }))
console.log(`sign-system-revisions: 签了 ${artifacts.length} 个组件`)
