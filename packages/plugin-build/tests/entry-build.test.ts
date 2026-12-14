import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readPlugin, validateExtension } from '../src/manifest.mjs'

const build = fileURLToPath(new URL('../src/build-plugin.mjs', import.meta.url))
const entries = { admin: './admin/index.tsx', auth: './auth/index.tsx', shared: './shared/index.ts' }
const extension = { entries, backend: { kind: 'binding', component: 'kun.identity' } }
const pkg = {
  name: '@jx/sample', version: '1.0.0', files: ['dist/admin', 'dist/auth'],
  exports: { './admin': entries.admin, './auth': entries.auth, './shared': entries.shared },
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'jx-entries-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const dir of ['admin', 'auth', 'shared', '.kun-plugin']) mkdirSync(join(root, dir))
  writeFileSync(join(root, 'package.json'), JSON.stringify(pkg))
  writeFileSync(join(root, '.kun-plugin/plugin.json'), JSON.stringify({
    id: 'jx.sample', version: pkg.version, 'x-jiangxin': extension,
  }))
  writeFileSync(join(root, entries.shared), "export const label = 'shared-label'")
  for (const role of ['admin', 'auth'] as const) {
    writeFileSync(join(root, entries[role]),
      "import { label } from '../shared/index.ts'; export const text = label + '-" + role + "-entry'")
  }
  return root
}

test('管理与认证产物共用纯逻辑，分别构建且不会携带对方页面', t => {
  const root = fixture(t)
  assert.deepEqual(readPlugin(root, pkg), entries)
  const run = spawnSync(process.execPath, [build], { cwd: root, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  for (const [role, other] of [['admin', 'auth'], ['auth', 'admin']] as const) {
    const file = join(root, 'dist', role, 'index.js')
    const code = readFileSync(file, 'utf8')
    assert.ok(code.includes('shared-label') && code.includes(role + '-entry'))
    assert.ok(!code.includes(other + '-entry'))
    assert.equal(existsSync(file + '.map'), false)
  }
  assert.equal(existsSync(join(root, 'lib')), false)
})

test('清单拒绝版本漂移、跨目录导出、额外导出与不应发布的文件', t => {
  const root = fixture(t)
  assert.throws(() => readPlugin(root, { ...pkg, version: '1.0.1' }), /发布版本/)
  assert.throws(() => readPlugin(root, { ...pkg, exports: { ...pkg.exports, './auth': entries.admin } }), /导出入口/)
  assert.throws(() => readPlugin(root, { ...pkg, exports: { ...pkg.exports, './debug': entries.admin } }), /未声明/)
  assert.throws(() => readPlugin(root, { ...pkg, files: [...pkg.files, 'admin'] }), /files/)
  assert.throws(() => validateExtension({ ...extension, backend: { kind: 'self-contained' } }), /x-jiangxin/)
  assert.throws(() => validateExtension({ ...extension, entries: { ...entries, host: '../host/index.ts' } }), /x-jiangxin/)
})

test('入口不能通过符号链接指到另一个宿主', t => {
  const root = fixture(t)
  const path = join(root, entries.auth)
  rmSync(path)
  symlinkSync(join(root, entries.admin), path)
  assert.throws(() => readPlugin(root, pkg), /入口越界/)
})

test('构建时再次拒绝经过共享文件间接引入管理页面的认证入口', t => {
  const root = fixture(t)
  writeFileSync(join(root, entries.admin), "export const label = 'admin-only'")
  writeFileSync(join(root, entries.shared), "export { label } from '../admin/index.tsx'")
  const run = spawnSync(process.execPath, [build], { cwd: root, encoding: 'utf8' })
  assert.notEqual(run.status, 0)
  assert.match(run.stderr, /产物包含 .*admin\/index\.tsx/)
})

test('工作区连接插件只把客户端与宿主成品交给桌面发行包', () => {
  const root = fileURLToPath(new URL('../../../plugins/connections/', import.meta.url))
  const source = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const declared = readPlugin(root, source)
  assert.equal(declared.client, './client/index.tsx')
  assert.equal(declared.host, './host/index.ts')
  for (const path of ['lib/client.js', 'lib/index.js']) {
    assert.throws(() => readPlugin(root, {
      ...source, files: source.files.filter((item: string) => item !== path),
    }), /files/)
  }
})
