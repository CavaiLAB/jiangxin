/** 连接器：每个工具一条，入参校验，协议握手，经 stdio 真起一次子进程。 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { handleMessage, PROTOCOL_VERSIONS } from '../src/connector/mcp.ts'
import { configuredRepos } from '../src/connector/server.ts'
import { TOOLS, ToolRunner, type ToolResult } from '../src/connector/tools.ts'
import { tempDir } from './helpers.ts'

const TASK = (id: string): string => `---
id: ${id}
title: 任务 ${id}
status: todo
stage: MX
area: PKG
wave: 10
priority: P1
type: feature
owner: ""
estimate: 1d
depends: []
refs: []
updated: 2026-12-01
---

## 背景

背景。

## 验收

- [ ] 第一条
- [ ] 第二条

## 进度日志

- 2026-12-01 claude：创建任务
`

function repo(t: { after: (fn: () => void) => void }, name = 'jiangxin'): string {
  const dir = join(tempDir(t), name)
  mkdirSync(join(dir, 'pm', 'tasks'), { recursive: true })
  mkdirSync(join(dir, 'tools'))
  writeFileSync(join(dir, 'tools', 'pm.py'), 'ID_PREFIX = "JX"\n')
  writeFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-001.md'), TASK('JX-PKG-001'))
  return dir
}

const data = (result: ToolResult): Record<string, unknown> => {
  assert.notEqual(result.isError, true, result.content[0]?.text)
  return result.structuredContent as Record<string, unknown>
}

test('工具清单：八个工具，名字短，都不收多余的参数', () => {
  assert.deepEqual(TOOLS.map(tool => tool.name), ['list_repos', 'list_tasks', 'get_task', 'create_task', 'set_status', 'claim_task', 'log_progress', 'check_item'])
  for (const tool of TOOLS) {
    assert.ok(tool.name.length <= 16)
    assert.ok(tool.description.length > 0 && tool.description.length < 200)
    assert.equal((tool.inputSchema as { additionalProperties: boolean }).additionalProperties, false)
  }
})

test('list_repos、list_tasks、get_task', async (t) => {
  const dir = repo(t)
  const runner = new ToolRunner([{ key: 'jiangxin', dir }, { key: 'empty', dir: tempDir(t) }])
  assert.deepEqual(data(await runner.call('list_repos', {})).repos, [
    { key: 'jiangxin', title: 'jiangxin', hasTasks: true, dialect: 'jiangxin', canCreate: true },
    { key: 'empty', title: 'empty', hasTasks: false },
  ])
  const list = data(await runner.call('list_tasks', { repo: 'jiangxin', status: 'todo' }))
  assert.equal(list.matched, 1)
  assert.deepEqual((list.tasks as { id: string; acceptance: string }[])[0], { id: 'JX-PKG-001', title: '任务 JX-PKG-001', status: 'todo', priority: 'P1', area: 'PKG', owner: '', updated: '2026-12-01', acceptance: '0/2' })
  assert.equal(data(await runner.call('list_tasks', { repo: 'jiangxin', status: 'done' })).matched, 0)
  const got = data(await runner.call('get_task', { repo: 'jiangxin', id: 'JX-PKG-001' }))
  assert.equal((got.task as { background: string }).background, '背景。')
  assert.equal('path' in (got.task as object), false, '不把宿主上的绝对路径交给模型')
  // 两个仓库时要指名
  const missing = await runner.call('list_tasks', {})
  assert.equal(missing.isError, true)
  assert.match(missing.content[0]?.text ?? '', /repo/)
})

test('create_task：照 pm.py add 取号', async (t) => {
  const dir = repo(t)
  const runner = new ToolRunner([{ key: 'jiangxin', dir }])
  const missing = await runner.call('create_task', { by: 'claude', title: '新任务', stage: 'MX', area: 'PKG' })
  assert.equal(missing.isError, true)
  assert.match(missing.content[0]!.text, /工作线/)
  const created = data(await runner.call('create_task', { by: 'claude', title: '新任务', stage: 'MX', area: 'PKG', wave: 10, acceptance: ['甲'] }))
  assert.equal(created.created, 'JX-PKG-002')
  assert.match(readFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-002.md'), 'utf8'), /^- \[ \] 甲$/m)
})

test('set_status、claim_task、log_progress、check_item', async (t) => {
  const dir = repo(t)
  const runner = new ToolRunner([{ key: 'jiangxin', dir }])
  assert.equal(data(await runner.call('claim_task', { id: 'JX-PKG-001', by: 'codex' })).owner, 'codex')
  assert.equal(data(await runner.call('set_status', { id: 'JX-PKG-001', by: 'codex', status: 'doing', note: '开始' })).status, 'doing')
  const logged = data(await runner.call('log_progress', { id: 'JX-PKG-001', by: 'codex', note: '写完了一半' })).lastLog as { date: string; actor: string; note: string }
  assert.match(logged.date, /^\d{4}-\d{2}-\d{2}$/)
  assert.deepEqual({ actor: logged.actor, note: logged.note }, { actor: 'codex', note: '写完了一半' })
  assert.equal(data(await runner.call('check_item', { id: 'JX-PKG-001', by: 'codex', index: 1, checked: true })).acceptance, '1/2')
  const text = readFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-001.md'), 'utf8')
  assert.match(text, /^owner: "codex"$/m)
  assert.match(text, /^status: doing$/m)
  assert.match(text, /^- \[x\] 第二条$/m)
  assert.match(text, /codex：开始\n/)
})

test('入参校验：不认识的工具、多余的参数、类型不对、坏编号、越界的仓库，都只回短句', async (t) => {
  const dir = repo(t)
  const runner = new ToolRunner([{ key: 'jiangxin', dir }])
  const bad: [string, unknown][] = [
    ['rm_rf', {}],
    ['get_task', { id: 'JX-PKG-001', path: '/etc/passwd' }],
    ['get_task', { id: 1 }],
    ['get_task', { id: '../../../etc/passwd' }],
    ['get_task', {}],
    ['get_task', 'not an object'],
    ['get_task', { id: 'JX-PKG-001', repo: '../..' }],
    ['set_status', { id: 'JX-PKG-001', by: 'claude', status: 'finished' }],
    ['log_progress', { id: 'JX-PKG-001', by: 'some one', note: 'x' }],
    ['log_progress', { id: 'JX-PKG-001', by: 'claude', note: '两行\n内容' }],
    ['check_item', { id: 'JX-PKG-001', by: 'claude', index: 9, checked: true }],
    ['check_item', { id: 'JX-PKG-001', by: 'claude', index: 0, checked: 'yes' }],
    ['create_task', { by: 'claude', title: 't', stage: 'MX', area: 'PKG', wave: 10, refs: ['../../etc/passwd'] }],
    ['list_tasks', { limit: 1.5 }],
    ['list_tasks', { limit: -1 }],
    ['list_tasks', { limit: 0 }],
    ['list_tasks', { limit: 501 }],
    ['list_tasks', { constructor: 'x' }],
    ['list_tasks', JSON.parse('{"__proto__": {"x": 1}}')],
    ['get_task', { id: 'JX-PKG-001', toString: 'x' }],
    ['create_task', { by: 'claude', title: 't', stage: 'constructor', area: 'PKG', wave: 10 }],
    ['create_task', { by: 'claude', title: '2026-12-03: 非法标量', stage: 'MX', area: 'PKG', wave: 10 }],
    ['create_task', { by: 'P123', title: 't', stage: 'MX', area: 'PKG', wave: 10 }],
    ['log_progress', { id: 'JX-PKG-001', by: 'P123', note: '正常' }],
  ]
  for (const [name, args] of bad) {
    const result = await runner.call(name, args)
    assert.equal(result.isError, true, `${name} ${JSON.stringify(args)}`)
    assert.ok(!(result.content[0]?.text ?? '').includes(dir), '不带路径')
  }
  assert.equal(readFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-001.md'), 'utf8'), TASK('JX-PKG-001'), '文件没被改')
})

test('协议：握手认版本，ping、tools/list、tools/call，未知方法 -32601，通知不回', async (t) => {
  const runner = new ToolRunner([{ key: 'jiangxin', dir: repo(t) }])
  const init = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, runner)
  assert.equal((init?.result as { protocolVersion: string }).protocolVersion, '2025-06-18')
  const newer = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } }, runner)
  assert.equal((newer?.result as { protocolVersion: string }).protocolVersion, PROTOCOL_VERSIONS[0])
  assert.equal(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, runner), undefined)
  assert.deepEqual(await handleMessage({ jsonrpc: '2.0', id: 3, method: 'ping' }, runner), { jsonrpc: '2.0', id: 3, result: {} })
  assert.equal(((await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, runner))?.result as { tools: unknown[] }).tools.length, 8)
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 5, method: 'server/discover' }, runner))?.error?.code, -32601)
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: {} }, runner))?.error?.code, -32602)
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: [1] }, runner))?.error?.code, -32602)
  assert.equal((await handleMessage([1], runner))?.error?.code, -32600)
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: { x: 1 }, method: 'ping' }, runner))?.error?.code, -32600)
})

test('仓库清单：系统路径分隔符隔开，只认绝对路径，重名加后缀；没配时用当前目录（要有 pm/tasks）', (t) => {
  const a = repo(t, 'jiangxin')
  const b = repo(t, 'jiangxin')
  const { repos, skipped } = configuredRepos({ JX_DEV_TASKS_REPOS: [a, 'relative/dir', b, ''].join(delimiter) }, '/')
  assert.equal(skipped, 1)
  assert.deepEqual(repos.map(r => r.key), ['jiangxin', 'jiangxin-2'])
  assert.deepEqual(configuredRepos({}, a).repos.map(r => r.dir), [a])
  // 目录里带冒号时用 JSON 数组
  const colon = join(tempDir(t), 'a:b')
  assert.deepEqual(configuredRepos({ JX_DEV_TASKS_REPOS: JSON.stringify([colon, a, 1]) }, '/').repos.map(r => r.dir), [colon, a])
  assert.equal(configuredRepos({ JX_DEV_TASKS_REPOS: JSON.stringify([colon, a, 1]) }, '/').skipped, 1)
  assert.deepEqual(configuredRepos({ JX_DEV_TASKS_REPOS: '[not json' }, '/'), { repos: [], skipped: 1 })
  assert.deepEqual(configuredRepos({}, tempDir(t)).repos, [])
})

test('经 stdio 真起一次：握手、列工具、调工具，进程收到 EOF 就退出', async (t) => {
  const dir = repo(t)
  const server = fileURLToPath(new URL('../src/connector/server.ts', import.meta.url))
  const child = spawn(process.execPath, [server], { env: { PATH: process.env.PATH ?? '', JX_DEV_TASKS_REPOS: dir }, stdio: ['pipe', 'pipe', 'pipe'] })
  let out = ''
  let err = ''
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => { out += chunk })
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => { err += chunk })
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'log_progress', arguments: { id: 'JX-PKG-001', by: 'claude', note: '经 stdio 写的' } } },
  ]
  child.stdin.write(`${lines.map(line => JSON.stringify(line)).join('\n')}\n{not json}\n[]\n`)
  child.stdin.end()
  const code = await new Promise<number | null>((resolve) => { child.on('exit', resolve) })
  assert.equal(code, 0, err)
  const replies = out.trim().split('\n').map(line => JSON.parse(line) as { id: number | null; result?: Record<string, unknown>; error?: { code: number } })
  assert.equal(replies.length, 5)
  assert.equal(replies[0]?.result?.protocolVersion, '2025-11-25')
  assert.equal((replies[1]?.result?.tools as unknown[]).length, 8)
  assert.notEqual((replies[2]?.result as { isError?: boolean }).isError, true)
  assert.equal(replies[3]?.error?.code, -32700)
  assert.equal(replies[4]?.error?.code, -32600)
  assert.match(readFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-001.md'), 'utf8'), /claude：经 stdio 写的\n$/)
  assert.equal(err, '')
})
