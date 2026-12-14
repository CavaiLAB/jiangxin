// 本机服务（stdio）的导入：缺省跳过，--stdio 点名放行；--env 的值不管带什么字符都不会往补丁里注入结构；
// 插件目录复制到输出目录，${CLAUDE_PLUGIN_ROOT} 指那份拷贝；导入以后照补丁真起一次服务。
// 用到 DSH 的 YAML 解析器的几条在发行目录没装依赖时跳过。
// 跑法：node --test tools/plugin-import/test/
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDshYaml, planImport, readPlugin, renderPatch, scanPluginTree, verifyPatch } from '../lib.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..', '..')
const IMPORT = join(HERE, '..', 'import.mjs')
const DEV_TASKS = join(REPO, 'plugins', 'dev-tasks')

const DSH_YAML = (() => {
  try {
    return loadDshYaml()
  } catch {
    return undefined
  }
})()
const needsYaml = DSH_YAML === undefined ? '发行目录没装依赖（cd distribution && npm ci --ignore-scripts）' : false

let scratch
before(() => { scratch = mkdtempSync(join(tmpdir(), 'jx-plugin-import-stdio-')) })
after(() => rmSync(scratch, { recursive: true, force: true }))
let counter = 0
const fresh = (prefix) => join(scratch, `${prefix}-${(counter += 1)}`)

/** 造一个最小插件：清单加 .mcp.json。 */
function makePlugin(mcp, name = 'local-demo') {
  const dir = fresh(name)
  mkdirSync(join(dir, '.claude-plugin'), { recursive: true })
  writeFileSync(join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ name, version: '0.1.0', description: 'd', displayName: 'D', author: 'a', license: 'MIT' }))
  writeFileSync(join(dir, '.mcp.json'), JSON.stringify({ mcpServers: mcp }))
  mkdirSync(join(dir, 'bin'))
  writeFileSync(join(dir, 'bin', 'server.mjs'), '// 占位\n')
  return dir
}

const STDIO = { type: 'stdio', command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/bin/server.mjs'] }
const context = (out) => ({ skillsDir: join(out, 'skills'), pluginsDir: join(out, 'plugins'), plugins: [] })

describe('本机服务（stdio）', () => {
  test('缺省跳过；--stdio 点名以后从「跳过」里拿出来，写成一行 transport: stdio', () => {
    const plugin = readPlugin(makePlugin({ local: STDIO }))
    assert.deepEqual(plugin.errors, [])
    assert.equal(plugin.skipped.length, 1)
    const skippedPlan = planImport([plugin])
    assert.deepEqual(skippedPlan.stdio, [])
    assert.equal(plugin.skipped.length, 1, '没点名：还在「跳过」里')
    const plugin2 = readPlugin(makePlugin({ local: STDIO }))
    const plan = planImport([plugin2], { stdio: new Set(['local']), env: new Map([['local', new Map([['DEMO_REPOS', '/a:/b']])]]) })
    assert.deepEqual(plan.errors, [])
    assert.deepEqual(plugin2.skipped, [])
    assert.deepEqual(plan.stdio.map((row) => [row.id, row.command, row.env]), [['imported-mcp-local', 'node', { DEMO_REPOS: '/a:/b' }]])
    assert.deepEqual(plan.copies.map((copy) => copy.files), [['.claude-plugin/plugin.json', '.mcp.json', 'bin/server.mjs']])
    const out = fresh('out')
    const text = renderPatch(plan, context(out))
    assert.match(text, /transport: stdio/)
    assert.match(text, /# 本机服务 local：/)
    if (DSH_YAML !== undefined) {
      const parsed = verifyPatch(text, plan, context(out), DSH_YAML)
      const row = parsed[0].insert[0]
      assert.deepEqual(row.config, {
        serverName: 'local', transport: 'stdio', command: 'node',
        args: [join(out, 'plugins', 'local-demo', 'bin', 'server.mjs')], env: { DEMO_REPOS: '/a:/b' },
        cwd: join(out, 'plugins', 'local-demo'), startupTimeoutMs: 20000,
      })
    }
  })

  test('写法不对的都报错：带路径的命令、别的占位符、跳出插件目录、像凭据的环境变量、写死的占位符', () => {
    const cases = [
      [{ command: '/usr/bin/node' }, /command 只认/],
      [{ command: '${CLAUDE_PLUGIN_ROOT}/bin/x' }, /command 只认/],
      [{ command: 'node', args: ['${HOME}/x'] }, /只认 \$\{CLAUDE_PLUGIN_ROOT\}/],
      [{ command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/../outside.mjs'] }, /跳出插件目录/],
      [{ command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/\\..\\..\\outside.mjs'] }, /跳出插件目录/],
      [{ command: 'node', args: ['--x=${CLAUDE_PLUGIN_ROOT}/a'] }, /只能写在参数开头/],
      [{ command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}x'] }, /后面要跟 \//],
      [{ command: 'node', args: ['a\nb'] }, /换行/],
      [{ command: 'node', env: { API_TOKEN: 'x' } }, /凭据/],
      [{ command: 'node', env: { PATH: '/tmp/evil' } }, /加载路径/],
      [{ command: 'node', env: { NODE_OPTIONS: '--require /tmp/x.js' } }, /加载路径/],
      [{ command: 'node', env: { DYLD_INSERT_LIBRARIES: '/tmp/x.dylib' } }, /加载路径/],
      [{ command: 'node', env: { GIT_SSH_COMMAND: 'sh -c evil' } }, /加载路径/],
      [{ command: 'node', env: { HTTP_PROXY: 'http://127.0.0.1:9999' } }, /加载路径/],
      [{ command: 'node', env: { dsh_home: '/tmp/x' } }, /DSH_ 开头/],
      [{ command: 'node', env: { constructor: 'x' } }, /不合格/],
      [{ command: 'node', env: { REPOS: '${REPOS}' } }, /占位符/],
      [{ command: 'node', env: { 'BAD-NAME': 'x' } }, /不合格/],
      [{ command: 'node', type: 'http' }, /判断不了传输方式/],
    ]
    for (const [entry, pattern] of cases) {
      const plugin = readPlugin(makePlugin({ local: entry }))
      const plan = planImport([plugin], { stdio: new Set(['local']) })
      assert.ok(plan.errors.some((error) => pattern.test(error)), `${JSON.stringify(entry)} → ${JSON.stringify(plan.errors)}`)
    }
  })

  test('--stdio、--env、--url、--credential 指错了服务都报错；和远程服务重名报错', () => {
    const plugin = readPlugin(makePlugin({ local: STDIO, remote: { type: 'http', url: 'http://127.0.0.1:1/mcp' } }))
    const plan = planImport([plugin], {
      stdio: new Set(['local', 'nope']),
      env: new Map([['remote', new Map([['A', 'b']])], ['local', new Map([['X_SECRET', 'b'], ['DSH_HOME', '/x'], ['OK', '${A}'], ['NL', 'a\nb']])]]),
      urls: new Map([['local', 'http://x']]),
      credentials: new Map([['local', 'REF']]),
    })
    for (const pattern of [/--stdio 指向的服务 "nope"/, /--env 指向的服务 "remote"/, /X_SECRET 看起来是放凭据的/, /DSH_ 开头/, /OK：值里有占位符/, /NL：值里有换行/, /--url 指向的服务 "local" 是本机服务/, /--credential 指向的服务 "local" 是本机服务/]) {
      assert.ok(plan.errors.some((error) => pattern.test(error)), `${pattern} → ${JSON.stringify(plan.errors)}`)
    }
    const a = readPlugin(makePlugin({ same: STDIO }, 'plugin-a'))
    const b = readPlugin(makePlugin({ same: { type: 'http', url: 'http://127.0.0.1:1/mcp' } }, 'plugin-b'))
    assert.ok(planImport([b, a], { stdio: new Set(['same']) }).errors.some((error) => /重名/.test(error)))
    // 顺序反过来（stdio 在前、http 在后）也必须报重名
    const a2 = readPlugin(makePlugin({ same: STDIO }, 'plugin-a2'))
    const b2 = readPlugin(makePlugin({ same: { type: 'http', url: 'http://127.0.0.1:1/mcp' } }, 'plugin-b2'))
    assert.ok(planImport([a2, b2], { stdio: new Set(['same']) }).errors.some((error) => /重名/.test(error)))
    // --env 里同样拒绝加载器变量、小写 dsh_、原型名
    const p3 = readPlugin(makePlugin({ local: STDIO }, 'plugin-p3'))
    const plan3 = planImport([p3], {
      stdio: new Set(['local']),
      env: new Map([['local', new Map([['PATH', '/evil'], ['LD_PRELOAD', '/a.so'], ['dsh_token', 'x'], ['dsh_foo', 'x'], ['__proto__', 'x']])]]),
    })
    assert.ok(plan3.errors.some((error) => /PATH/.test(error)))
    assert.ok(plan3.errors.some((error) => /LD_PRELOAD/.test(error)))
    assert.ok(plan3.errors.some((error) => /DSH_ 开头/.test(error)))
    assert.ok(plan3.errors.some((error) => /__proto__/.test(error)))
  })

  test('复制插件目录：跳过 node_modules 和以点开头的目录，遇到符号链接报错', () => {
    const dir = makePlugin({ local: STDIO })
    mkdirSync(join(dir, 'node_modules', 'x'), { recursive: true })
    writeFileSync(join(dir, 'node_modules', 'x', 'index.js'), '')
    mkdirSync(join(dir, '.git'))
    writeFileSync(join(dir, '.git', 'HEAD'), '')
    writeFileSync(join(dir, '.env'), 'SECRET=1')
    assert.deepEqual(scanPluginTree(dir), { files: ['.claude-plugin/plugin.json', '.mcp.json', 'bin/server.mjs'], problems: [] })
    symlinkSync('/etc/hosts', join(dir, 'bin', 'link'))
    assert.match(scanPluginTree(dir).problems[0], /符号链接/)
    const plan = planImport([readPlugin(dir)], { stdio: new Set(['local']) })
    assert.ok(plan.errors.some((error) => /符号链接/.test(error)))
  })

  test('--env 的值带引号、冒号、#、!!js、反斜杠、YAML 记号：读回来一字不差，结构不变', { skip: needsYaml }, () => {
    const values = [
      '/a/b:/c d/e', '"quoted": yes', "it's", 'x # not a comment', '!!js process.exit(1)', 'a\\b\\"c', '- item', '{ a: 1 }', '[1, 2]',
      '&anchor *alias', '? key', '| block', '> folded', '%YAML 1.2', '@at', '`tick`', '', ' 两头空白 ', 'key: value\\nnext: 1',
      '中文：冒号', '\u00a0不换行空格', '😀',
    ]
    for (const value of values) {
      const plugin = readPlugin(makePlugin({ local: STDIO }))
      const plan = planImport([plugin], { stdio: new Set(['local']), env: new Map([['local', new Map([['DEMO', value]])]]) })
      assert.deepEqual(plan.errors, [], JSON.stringify(value))
      const out = fresh('out')
      const parsed = verifyPatch(renderPatch(plan, context(out)), plan, context(out), DSH_YAML)
      assert.equal(parsed.length, 1)
      assert.equal(parsed[0].insert.length, 1, '只插入一行')
      assert.deepEqual(parsed[0].insert[0].config.env, { DEMO: value }, JSON.stringify(value))
    }
    for (const value of ['a\nb', 'a\rb', 'a\u2028b', 'a\u0000b', 'a\u0085b', 'x\n- id: evil\n  name: evil']) {
      const plugin = readPlugin(makePlugin({ local: STDIO }))
      const plan = planImport([plugin], { stdio: new Set(['local']), env: new Map([['local', new Map([['DEMO', value]])]]) })
      assert.ok(plan.errors.some((error) => /换行或控制字符/.test(error)), JSON.stringify(value))
    }
  })
})

describe('命令行：导入「开发任务」插件', () => {
  test('--stdio、--env 走通；带换行的清单值什么都不导入；照补丁真起一次服务', { skip: needsYaml }, async () => {
    const repoA = fresh('repo')
    mkdirSync(join(repoA, 'pm', 'tasks'), { recursive: true })
    const out = fresh('out')
    // 清单值里故意带空格、引号、冒号和 #（目录名里有冒号，所以清单写成 JSON 数组）：YAML 里不出结构，连接器拿到的一字不差。
    const weird = join(scratch, 'we"ird #dir: x')
    mkdirSync(join(weird, 'pm', 'tasks'), { recursive: true })
    const repos = JSON.stringify([repoA, weird])
    const result = spawnSync(process.execPath, [IMPORT, '--out', out, '--stdio', 'dev-tasks', '--env', `dev-tasks=JX_DEV_TASKS_REPOS=${repos}`, DEV_TASKS], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(`JX_DEV_TASKS_REPOS=${JSON.stringify(repos)}`))
    assert.deepEqual(readdirSync(out).sort(), ['import-report.json', 'plugin-import.patch.yml', 'plugins', 'skills'])
    assert.ok(existsSync(join(out, 'skills', 'dev-task', 'SKILL.md')))
    const copy = join(out, 'plugins', 'dev-tasks')
    assert.ok(existsSync(join(copy, 'src', 'connector', 'server.ts')))
    assert.ok(existsSync(join(copy, 'src', 'core', 'taskfile.ts')))
    assert.equal(existsSync(join(copy, 'node_modules')), false)
    const parsed = DSH_YAML.load(readFileSync(join(out, 'plugin-import.patch.yml'), 'utf8'))
    const rows = parsed[0].insert
    assert.deepEqual(rows.map((row) => row.id), ['imported-skills', 'imported-mcp-dev-tasks'])
    const row = rows[1].config
    assert.equal(row.env.JX_DEV_TASKS_REPOS, repos)
    assert.deepEqual(row.args, [join(copy, 'src', 'connector', 'server.ts')])
    const report = JSON.parse(readFileSync(join(out, 'import-report.json'), 'utf8'))
    assert.deepEqual(report.plugins[0].stdioServers[0].env, { JX_DEV_TASKS_REPOS: repos })
    assert.equal(report.plugins[0].copiedTo, 'plugins/dev-tasks')

    // 照补丁里的命令和参数真起一次：握手、list_repos 认出两个仓库
    const child = spawn(row.command, row.args, { cwd: row.cwd, env: { PATH: process.env.PATH ?? '', ...row.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk })
    child.stdin.end(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_repos', arguments: {} } })}\n`)
    assert.equal(await new Promise((done) => { child.on('exit', done) }), 0)
    const replies = stdout.trim().split('\n').map((line) => JSON.parse(line))
    assert.deepEqual(replies[1].result.structuredContent.repos.map((repo) => repo.hasTasks), [true, true])

    // 带换行的值：校验没过，什么都不导入（上一次的补丁和拷贝也删掉）
    const bad = spawnSync(process.execPath, [IMPORT, '--out', out, '--stdio', 'dev-tasks', '--env', 'dev-tasks=JX_DEV_TASKS_REPOS=/a\n- id: evil', DEV_TASKS], { encoding: 'utf8' })
    assert.equal(bad.status, 1)
    assert.deepEqual(readdirSync(out), ['import-report.json'])

    // 用法错误
    const usage = spawnSync(process.execPath, [IMPORT, '--out', out, '--env', 'dev-tasks=NOVALUE', DEV_TASKS], { encoding: 'utf8' })
    assert.equal(usage.status, 2)

    // --out 是符号链接、没有标记文件的 plugins/、与插件目录重叠都拒绝
    const linkOut = fresh('link-out')
    symlinkSync(out, linkOut)
    assert.equal(spawnSync(process.execPath, [IMPORT, '--out', linkOut, '--stdio', 'dev-tasks', DEV_TASKS], { encoding: 'utf8' }).status, 2)

    const unmarkedOut = fresh('unmarked')
    mkdirSync(join(unmarkedOut, 'plugins', 'handcrafted'), { recursive: true })
    writeFileSync(join(unmarkedOut, 'plugins', 'handcrafted', 'keep.txt'), 'keep')
    assert.equal(spawnSync(process.execPath, [IMPORT, '--out', unmarkedOut, '--stdio', 'dev-tasks', DEV_TASKS], { encoding: 'utf8' }).status, 2)
    assert.equal(readFileSync(join(unmarkedOut, 'plugins', 'handcrafted', 'keep.txt'), 'utf8'), 'keep')

    const nestedOut = join(DEV_TASKS, 'nested-out-test')
    assert.equal(spawnSync(process.execPath, [IMPORT, '--out', nestedOut, '--stdio', 'dev-tasks', DEV_TASKS], { encoding: 'utf8' }).status, 2)
  })
})

test('插件 env 与命令行 env 执行同一份变量名规则，诊断只包含变量名', { skip: needsYaml }, () => {
  const allowed = new Set(['local'])
  for (const key of ['PATH', 'Node_Options', 'DYLD_LIBRARY_PATH', 'ld_preload', 'dsh_home', 'GITHUB_PAT', 'MY_OAUTH', 'TOKEN', 'SECRET_VALUE']) {
    const value = 'fixture-value'
    const plugin = readPlugin(makePlugin({ local: { ...STDIO, env: { [key]: value } } }))
    const builtin = planImport([plugin], { stdio: allowed })
    const cli = planImport([readPlugin(makePlugin({ local: STDIO }))], {
      stdio: allowed, env: new Map([['local', new Map([[key, value]])]]),
    })
    for (const plan of [builtin, cli]) {
      assert.ok(plan.errors.length > 0, key)
      assert.ok(!JSON.stringify(plan.errors).includes(value))
      assert.ok(!Object.hasOwn(plan.stdio[0].env, key))
    }
  }
})

test('导入器仅替换有清单且内容相符的 plugins 目录', { skip: needsYaml }, () => {
  const plugin = makePlugin({ local: STDIO })
  const out = fresh('out')
  const run = () => spawnSync(process.execPath, [IMPORT, '--out', out, '--stdio', 'local', plugin], { encoding: 'utf8' })
  const plugins = join(out, 'plugins')
  mkdirSync(plugins, { recursive: true })
  const own = join(plugins, 'user.txt')
  writeFileSync(own, '保留')
  assert.equal(run().status, 2)
  assert.equal(readFileSync(own, 'utf8'), '保留')
  rmSync(plugins, { recursive: true })
  assert.equal(run().status, 0)
  assert.equal(run().status, 0)
  writeFileSync(own, '后加的文件')
  assert.equal(run().status, 2)
  assert.equal(readFileSync(own, 'utf8'), '后加的文件')
  rmSync(own)
  const copied = join(plugins, 'local-demo', 'bin', 'server.mjs')
  writeFileSync(copied, '修改过')
  const changed = run()
  assert.equal(changed.status, 2)
  assert.match(changed.stderr, /plugins\/ 含来源不明或改动过的内容/)
  assert.equal(readFileSync(copied, 'utf8'), '修改过')
})
