// 命令行这一层的测试：import.mjs 导入仓库里的样板插件、失败时只留报告、不碰别人的目录、用法错误；
// put-credential.mjs 写凭据库（权限、保留别的内容、锁、拒绝写用户自己那份 DSH 的状态）。
// put-credential 要用 DSH 自己的 yaml 包，发行目录没装依赖时跳过那几条。
// 跑法：node --test tools/plugin-import/test/
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..', '..')
const IMPORT = join(HERE, '..', 'import.mjs')
const PUT = join(HERE, '..', 'put-credential.mjs')
const GITHUB = join(REPO, 'examples', 'plugins', 'github')
const EXCALIDRAW = join(REPO, 'examples', 'plugins', 'excalidraw')
const MOCK_CONNECTOR = join(REPO, 'tools', 'mock-connector', 'plugin')

const YAML = (() => {
  try {
    return createRequire(join(REPO, 'distribution', 'node_modules', '@deepseek-ai', 'dsh-credentials-local', 'package.json'))('yaml')
  } catch {
    return undefined
  }
})()
const needsYaml = YAML === undefined ? '发行目录没装依赖（cd distribution && npm ci --ignore-scripts）' : false

let scratch
before(() => { scratch = mkdtempSync(join(tmpdir(), 'jx-plugin-import-cli-')) })
after(() => rmSync(scratch, { recursive: true, force: true }))
let counter = 0
const fresh = (prefix) => join(scratch, `${prefix}-${(counter += 1)}`)

function run(script, args, env = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } })
  return { code: result.status, stdout: result.stdout, stderr: result.stderr }
}

describe('import.mjs', () => {
  test('导入仓库里的两个样板插件和假连接器', () => {
    const out = fresh('out')
    const result = run(IMPORT, [
      '--out', out,
      '--url', 'excalidraw=http://127.0.0.1:3001/mcp',
      '--url', 'mock-connector=http://127.0.0.1:3193/mcp',
      '--credential', 'github=JX_GITHUB_MCP_TOKEN',
      '--credential', 'mock-connector=JX_MOCK_CONNECTOR_TOKEN',
      GITHUB, EXCALIDRAW, MOCK_CONNECTOR,
    ])
    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /导入成功/)
    assert.deepEqual(readdirSync(out).sort(), ['import-report.json', 'plugin-import.patch.yml', 'skills'])
    assert.ok(existsSync(join(out, 'skills', 'github-issue-from-report', 'SKILL.md')))
    assert.ok(existsSync(join(out, 'skills', 'excalidraw-diagram', 'references', 'layered-architecture.json')))

    const report = JSON.parse(readFileSync(join(out, 'import-report.json'), 'utf8'))
    assert.equal(report.ok, true)
    assert.deepEqual(report.errors, [])
    assert.deepEqual(report.plugins.map((plugin) => plugin.name), ['github', 'excalidraw', 'mock-connector'])
    assert.deepEqual(report.plugins.flatMap((plugin) => [...plugin.errors, ...plugin.warnings]), [])
    assert.deepEqual(report.plugins.flatMap((plugin) => plugin.skipped), [])
    const servers = Object.fromEntries(report.plugins.flatMap((plugin) => plugin.servers).map((server) => [server.name, server]))
    assert.equal(servers.github.url, 'https://api.githubcopilot.com/mcp/')
    assert.equal(servers.github.credentialRef, 'JX_GITHUB_MCP_TOKEN')
    assert.equal(servers.excalidraw.urlOverridden, true)
    assert.equal(servers.excalidraw.credentialRef, null)

    const patch = readFileSync(join(out, 'plugin-import.patch.yml'), 'utf8')
    assert.match(patch, /"Authorization": "Bearer \$\{credential:JX_GITHUB_MCP_TOKEN\}"/)
    assert.match(patch, /url: "http:\/\/127\.0\.0\.1:3001\/mcp"/)
    assert.ok(patch.includes(JSON.stringify(join(out, 'skills'))), '补丁里的技能目录是绝对路径')
  })

  test('不给 --url 时，Excalidraw 的示例域名只是警告', () => {
    const result = run(IMPORT, ['--out', fresh('out'), EXCALIDRAW])
    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /占位的示例域名/)
  })

  test('校验没过：什么都不导入，上一次的技能和补丁也删掉，只留报告', () => {
    const out = fresh('out')
    assert.equal(run(IMPORT, ['--out', out, GITHUB]).code, 0)
    const result = run(IMPORT, ['--out', out, GITHUB, GITHUB])
    assert.equal(result.code, 1)
    assert.match(result.stderr, /校验没过，什么都没导入/)
    assert.deepEqual(readdirSync(out), ['import-report.json'])
    const report = JSON.parse(readFileSync(join(out, 'import-report.json'), 'utf8'))
    assert.equal(report.ok, false)
    assert.equal(report.patch, null)
    assert.match(report.errors.join('\n'), /插件 github 导入了两次/)
  })

  test('输出目录里有别的东西时不动它', () => {
    const out = fresh('out')
    mkdirSync(out)
    writeFileSync(join(out, 'notes.txt'), '别人的文件')
    const result = run(IMPORT, ['--out', out, GITHUB])
    assert.equal(result.code, 2)
    assert.match(result.stderr, /不是导入器生成的东西（notes\.txt）/)
    assert.deepEqual(readdirSync(out), ['notes.txt'])
  })

  test('--mcp-apps：服务写进 @jx/mcp-apps 那一行，地址相对补丁文件；报告写明方式', () => {
    const out = fresh('out')
    const pkg = fresh('mcp-apps')
    mkdirSync(join(pkg, 'lib'), { recursive: true })
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@jx/mcp-apps', version: '0.1.0' }))
    writeFileSync(join(pkg, 'lib', 'index.js'), 'export {}\n')
    const result = run(IMPORT, [
      '--out', out,
      '--url', 'excalidraw=http://127.0.0.1:3001/mcp',
      '--url', 'mock-connector=http://127.0.0.1:3193/mcp',
      '--credential', 'mock-connector=JX_MOCK_CONNECTOR_TOKEN',
      '--mcp-apps', pkg,
      '--allow-domain', 'https://esm.sh',
      '--deny-app-tool', 'excalidraw=export_to_excalidraw',
      '--deny-app-tool', 'mock-connector=fixture_denied',
      EXCALIDRAW, MOCK_CONNECTOR,
    ])
    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /服务交给 @jx\/mcp-apps 登记；允许的外部地址：https:\/\/esm\.sh/)
    const patch = readFileSync(join(out, 'plugin-import.patch.yml'), 'utf8')
    assert.doesNotMatch(patch, /dsh-mcp-client/)
    assert.ok(patch.includes(`name: "../${pkg.split('/').pop()}/lib/index.js"`), patch)
    assert.match(patch, /appToolDeny: \["export_to_excalidraw"\]/)
    assert.match(patch, /allowedDomains: \["https:\/\/esm\.sh"\]/)
    const report = JSON.parse(readFileSync(join(out, 'import-report.json'), 'utf8'))
    assert.equal(report.mode, 'mcp-apps')
    assert.deepEqual(report.mcpApps.allowedDomains, ['https://esm.sh'])

    const notBuilt = run(IMPORT, ['--out', fresh('out'), '--mcp-apps', fresh('missing'), EXCALIDRAW])
    assert.equal(notBuilt.code, 1)
    assert.match(notBuilt.stderr, /没有可读的 package\.json/)
  })

  test('用法错误退出码是 2', () => {
    const out = fresh('out')
    for (const args of [
      [GITHUB],
      ['--out', out],
      ['--out', out, '--url', 'excalidraw', EXCALIDRAW],
      ['--out', out, '--url', '=http://127.0.0.1/mcp', EXCALIDRAW],
      ['--out', out, '--credential', 'github=A', '--credential', 'github=B', GITHUB],
      ['--out', out, '--force', GITHUB],
      ['--out', out, '--allow-domain', 'https://esm.sh', EXCALIDRAW],
      ['--out', out, '--deny-app-tool', 'excalidraw=x', EXCALIDRAW],
      ['--out', out, '--mcp-apps', '/a', '--mcp-apps', '/b', EXCALIDRAW],
      ['--out', out, '--mcp-apps', '/a', '--deny-app-tool', 'excalidraw', EXCALIDRAW],
    ]) {
      const result = run(IMPORT, args)
      assert.equal(result.code, 2, `参数 ${args.join(' ')} 应该是用法错误`)
    }
    assert.equal(existsSync(out), false)
  })
})

describe('put-credential.mjs', { skip: needsYaml }, () => {
  const VALUE = 'test-value-123'
  const read = (home) => YAML.parse(readFileSync(join(home, '.credentials.yaml'), 'utf8'))
  const mode = (home) => statSync(join(home, '.credentials.yaml')).mode & 0o777

  test('凭据库不存在时新建，权限 600，值不打印', () => {
    const home = fresh('home')
    const result = run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: VALUE })
    assert.equal(result.code, 0, result.stderr)
    assert.ok(!result.stdout.includes(VALUE) && !result.stderr.includes(VALUE))
    assert.equal(mode(home), 0o600)
    assert.deepEqual(read(home), { version: 1, refs: { DEMO_TOKEN: VALUE } })
    assert.equal(existsSync(join(home, '.credentials.yaml.lock')), false)
  })

  test('只改 refs 下的这一项，DSH 写的别的内容和注释都留着；--unset 只删这一项', () => {
    const home = fresh('home')
    mkdirSync(home)
    const file = join(home, '.credentials.yaml')
    writeFileSync(file, '# 本机凭据\nversion: 1\nrefs:\n  OTHER: keep\nrecords:\n  client-connection:\n    key: kept\n', { mode: 0o600 })
    assert.equal(run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: VALUE }).code, 0)
    assert.deepEqual(read(home), { version: 1, refs: { OTHER: 'keep', DEMO_TOKEN: VALUE }, records: { 'client-connection': { key: 'kept' } } })
    assert.match(readFileSync(file, 'utf8'), /^# 本机凭据/)
    assert.equal(run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--unset']).code, 0)
    assert.deepEqual(read(home), { version: 1, refs: { OTHER: 'keep' }, records: { 'client-connection': { key: 'kept' } } })
    assert.equal(mode(home), 0o600)
  })

  test('别人能读的凭据库、没有 version 的旧格式都不碰；拒绝后不留锁', () => {
    const loose = fresh('home')
    mkdirSync(loose)
    writeFileSync(join(loose, '.credentials.yaml'), 'version: 1\nrefs: {}\n')
    chmodSync(join(loose, '.credentials.yaml'), 0o644)
    const refused = run(PUT, ['--home', loose, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: VALUE })
    assert.equal(refused.code, 1)
    assert.match(refused.stderr, /权限是 644/)
    assert.equal(readFileSync(join(loose, '.credentials.yaml'), 'utf8'), 'version: 1\nrefs: {}\n')
    assert.equal(existsSync(join(loose, '.credentials.yaml.lock')), false)

    const legacy = fresh('home')
    mkdirSync(legacy)
    writeFileSync(join(legacy, '.credentials.yaml'), 'refs: {}\n', { mode: 0o600 })
    assert.equal(run(PUT, ['--home', legacy, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: VALUE }).code, 1)
  })

  test('拿锁的进程已经不在了：接过锁照常写', () => {
    const home = fresh('home')
    mkdirSync(home)
    writeFileSync(join(home, '.credentials.yaml.lock'), '99999999\n')
    const result = run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: VALUE })
    assert.equal(result.code, 0, result.stderr)
    assert.equal(existsSync(join(home, '.credentials.yaml.lock')), false)
  })

  test('值只从环境变量来：没设、空、带换行都拒绝', () => {
    const home = fresh('home')
    assert.equal(run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_UNSET_VARIABLE']).code, 2)
    assert.equal(run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: '' }).code, 2)
    assert.equal(run(PUT, ['--home', home, '--ref', 'DEMO_TOKEN', '--from-env', 'JX_TEST_VALUE'], { JX_TEST_VALUE: 'a\nb' }).code, 2)
    assert.equal(run(PUT, ['--home', home, '--ref', '1BAD', '--unset']).code, 2)
    assert.equal(existsSync(home), false)
  })

  test('拒绝写用户自己那份 DSH 的状态（~/.dsh）', () => {
    const fakeHome = fresh('user-home') // 子进程的 HOME 指到临时目录：万一检查失效，也只会写到这里
    mkdirSync(fakeHome)
    const result = run(PUT, ['--home', join(fakeHome, '.dsh'), '--ref', 'DEMO_TOKEN', '--unset'], { HOME: fakeHome })
    assert.equal(result.code, 2)
    assert.match(result.stderr, /拒绝写/)
    assert.equal(existsSync(join(fakeHome, '.dsh')), false)
  })
})
