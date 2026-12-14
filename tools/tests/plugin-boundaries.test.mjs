import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readPlugin, validateExtension } from '../../packages/plugin-build/src/manifest.mjs'
import { checkSource } from '../check-plugin-boundaries.mjs'
import { checkClientPackage, checkPublicArtifact } from '../verify-plugin-artifact.mjs'
import { composeProfile, selectedApps } from '../compose-profile.mjs'

test('后端声明和 C# 工程必须匹配', () => {
  const server = { server: './server/Demo.csproj' }
  const client = { client: './client/index.ts' }
  validateExtension({ entries: server, backend: { kind: 'self-contained' } })
  validateExtension({ entries: client, backend: { kind: 'none' } })
  for (const [entries, backend] of [[server, { kind: 'none' }], [client, { kind: 'self-contained' }],
    [client, { kind: 'binding' }], [{ admin: './auth/index.ts' }, { kind: 'none' }]])
    assert.throws(() => validateExtension({ entries, backend }))
})

test('源码边界检查覆盖转导出、动态加载、间接入口和共享目录', t => {
  const root = mkdtempSync(join(tmpdir(), 'jx-boundary-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  for (const role of ['admin','account','auth','client','host','shared']) {
    mkdirSync(join(root,role))
    const file = join(root,role,'index.ts')
    for (const snippet of ["export * from '../server/secrets'", "import('../" + (role === 'admin' ? 'client' : 'admin') + "/index')",
      "require(variable)", "import '@jx/other/" + (role === 'admin' ? 'account' : 'admin') + "'",
      ...(role === 'shared' ? ['const flag = window.name'] : [])]) {
      writeFileSync(file, snippet)
      assert.throws(() => checkSource(root,file),snippet)
    }
    writeFileSync(file, "export type { Id } from '../shared/index'")
    checkSource(root,file)
  }
})

test('客户端禁止额外发布目录、管理端路径和接口', () => {
  const root = fileURLToPath(new URL('../../plugins/connections/',import.meta.url))
  const pkg = JSON.parse(readFileSync(join(root,'package.json')))
  assert.throws(() => readPlugin(root,{ ...pkg,files:[...pkg.files,'admin'] }))
  assert.throws(() => readPlugin(root,{ ...pkg,exports:{ ...pkg.exports,'./client':'./admin/index.tsx' } }))
  assert.throws(() => checkClientPackage(new Map([['package/admin/page.ts',{}]])))
  assert.throws(() => checkPublicArtifact('lib/client.js','/api/connections/admin/usage'))
  checkPublicArtifact('lib/client.js','/api/workspace/connections')
})

test('四种产品和两类部署可自由组合，必备插件不可覆盖', () => {
  for (const product of ['base','ota','enterprise','inference']) for (const mode of ['standalone','cluster']) {
    const name = 'jiangxin-' + product
    const result = composeProfile(name,mode,{ 'jx.auth-wechat':true })
    assert.ok(result.enabled.includes('jx.auth-setup-' + mode))
    assert.equal(result.enabled.includes('jx.compute-inference'), ['enterprise','inference'].includes(product))
    assert.equal(result.bindings.find(b => b.id === 'jx.vault').component,'kun.vault')
    assert.equal(new Set(result.installed).size,result.installed.length)
    assert.throws(() => composeProfile(name,mode,{ 'jx.vault':false }))
    assert.throws(() => composeProfile(name,mode,{ 'jx.unknown':true }))
  }
  assert.deepEqual(selectedApps({ JX_PRODUCT:'jiangxin-base' }),[])
  assert.throws(() => composeProfile('../other','cluster'))
})

test('导出给身份服务的应用与前端装配一致，禁止覆盖已有产物', t => {
  const root = mkdtempSync(join(tmpdir(), 'jx-applications-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('../export-applications.mjs', import.meta.url))
  for (const product of ['jiangxin-base', 'jiangxin-enterprise', 'jiangxin-inference', 'jiangxin-ota']) {
    const dest = join(root, product)
    const env = { ...process.env, JX_PRODUCT: product, JX_DEPLOYMENT: 'standalone' }
    const run = () => execFileSync(process.execPath, [script, dest], { env, stdio: 'pipe' })
    run()
    const files = readdirSync(dest).sort()
    assert.deepEqual(files, selectedApps(env).map(app => app.code + '.json').sort())
    for (const file of files) {
      const app = JSON.parse(readFileSync(join(dest, file), 'utf8'))
      assert.equal(file, app.code + '.json')
      assert.ok(app.menus.some(menu => menu.id === app.entryRoute))
    }
    if (files.length) assert.throws(run, /输出目录必须为空/)
  }
})
