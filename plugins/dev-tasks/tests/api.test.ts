/** 宿主接口：仓库从登记表来，路径安全，错误只回短句。 */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApi, type ApiDeps, type RepoCandidate } from '../src/host/api.ts'
import { API, type ApiError, type ReposResponse, type TaskResponse } from '../src/shared/protocol.ts'
import type { TaskList } from '../src/core/model.ts'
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

- [ ] 一条

## 进度日志

- 2026-12-01 claude：创建任务
`

/** 两个工作区：一个有任务目录，一个没有。 */
function setup(t: { after: (fn: () => void) => void }, overrides: Partial<ApiDeps> = {}) {
  const repoDir = tempDir(t)
  mkdirSync(join(repoDir, 'pm', 'tasks'), { recursive: true })
  mkdirSync(join(repoDir, 'tools'))
  writeFileSync(join(repoDir, 'tools', 'pm.py'), 'ID_PREFIX = "JX"\n')
  writeFileSync(join(repoDir, 'pm', 'tasks', 'JX-PKG-001.md'), TASK('JX-PKG-001'))
  const emptyDir = tempDir(t)
  const candidates: RepoCandidate[] = [
    { key: 'ws-1', title: 'jiangxin', dir: repoDir },
    { key: 'ws-2', title: 'notes', dir: emptyDir },
  ]
  const unexpected: unknown[] = []
  const api = createApi({
    repos: () => candidates,
    defaultActor: 'claude',
    onUnexpected: (_where, error) => { unexpected.push(error) },
    now: () => new Date(2031, 0, 2),
    ...overrides,
  })
  return { api, repoDir, emptyDir, unexpected, candidates }
}

/** 发一个 JSON 请求。 */
function post(path: string, body: unknown, type = 'application/json'): Request {
  return new Request(`http://127.0.0.1${path}`, { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) })
}

async function read<T>(response: Response): Promise<T> {
  return await response.json() as T
}

test('repos：列出全部工作区，标出有没有任务目录和方言', async (t) => {
  const { api } = setup(t)
  const response = await api.repos()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const body = await read<ReposResponse>(response)
  assert.deepEqual(body, {
    defaultActor: 'claude',
    repos: [
      { key: 'ws-1', title: 'jiangxin', hasTasks: true, dialect: 'jiangxin', canCreate: true },
      { key: 'ws-2', title: 'notes', hasTasks: false },
    ],
  })
})

test('list、task、change、create 走通一遍', async (t) => {
  const { api, repoDir } = setup(t)
  const list = await read<TaskList>(await api.list(post(API.list, { repo: 'ws-1' })))
  assert.deepEqual(list.tasks.map(task => task.id), ['JX-PKG-001'])
  const got = await read<TaskResponse>(await api.task(post(API.task, { repo: 'ws-1', id: 'JX-PKG-001' })))
  assert.equal(got.task.title, '任务 JX-PKG-001')
  assert.ok(got.path.endsWith(join('pm', 'tasks', 'JX-PKG-001.md')))
  const changed = await api.change(post(API.change, { repo: 'ws-1', id: 'JX-PKG-001', by: 'alice', revision: got.task.revision, change: { kind: 'claim' } }))
  assert.equal(changed.status, 200)
  assert.equal((await read<TaskResponse>(changed)).task.owner, 'alice')
  // 旧版本再改：409
  const stale = await api.change(post(API.change, { repo: 'ws-1', id: 'JX-PKG-001', by: 'alice', revision: got.task.revision, change: { kind: 'status', status: 'doing' } }))
  assert.equal(stale.status, 409)
  assert.equal((await read<ApiError>(stale)).error.code, 'conflict')
  const created = await api.create(post(API.create, { repo: 'ws-1', by: 'alice', task: { title: '新任务', stage: 'MX', area: 'PKG', wave: 10 } }))
  assert.equal(created.status, 201)
  assert.equal((await read<TaskResponse>(created)).task.id, 'JX-PKG-002')
  assert.match(readFileSync(join(repoDir, 'pm', 'tasks', 'JX-PKG-002.md'), 'utf8'), /^title: 新任务$/m)
})

test('路径安全：越界的编号、坏编号、符号链接、不认识的仓库，都回短句，不带路径', async (t) => {
  const { api, repoDir, emptyDir } = setup(t)
  const outside = join(tempDir(t), 'outside.md')
  writeFileSync(outside, TASK('JX-PKG-009'))
  symlinkSync(outside, join(repoDir, 'pm', 'tasks', 'JX-PKG-009.md'))
  const cases: [Request, number, string][] = [
    [post(API.task, { repo: 'ws-1', id: '../../../etc/passwd' }), 400, 'invalid-input'],
    [post(API.task, { repo: 'ws-1', id: 'JX-PKG-001/../JX-PKG-002' }), 400, 'invalid-input'],
    [post(API.task, { repo: 'ws-1', id: 'JX-PKG-1' }), 400, 'invalid-input'],
    [post(API.task, { repo: 'ws-1', id: 42 }), 400, 'invalid-input'],
    [post(API.task, { repo: 'ws-1', id: 'JX-PKG-404' }), 404, 'not-found'],
    [post(API.task, { repo: 'ws-1', id: 'JX-PKG-009' }), 422, 'unsupported'],
    [post(API.change, { repo: 'ws-1', id: 'JX-PKG-009', by: 'alice', change: { kind: 'log', note: 'x' } }), 422, 'unsupported'],
    [post(API.task, { repo: 'ws-9', id: 'JX-PKG-001' }), 404, 'not-found'],
    [post(API.task, { repo: 'ws-2', id: 'JX-PKG-001' }), 404, 'not-found'],
    [post(API.task, { repo: { $ne: 1 }, id: 'JX-PKG-001' }), 400, 'invalid-input'],
    [post(API.list, 'not json'), 400, 'invalid-input'],
    [post(API.list, '[1]'), 400, 'invalid-input'],
    [post(API.list, { repo: 'ws-1' }, 'text/plain'), 400, 'invalid-input'],
    [post(API.list, { repo: 'ws-1', pad: 'x'.repeat(70 * 1024) }), 400, 'invalid-input'],
    [post(API.change, { repo: 'ws-1', id: 'JX-PKG-001', by: 'alice', change: { kind: 'rm' } }), 400, 'invalid-input'],
    [post(API.change, { repo: 'ws-1', id: 'JX-PKG-001', by: 'some one', change: { kind: 'log', note: 'x' } }), 400, 'invalid-input'],
    [post(API.create, { repo: 'ws-1', by: 'alice', task: { title: 't', stage: 'MX', area: 'PKG', wave: 10, refs: ['../../etc/passwd'] } }), 400, 'invalid-input'],
  ]
  for (const [request, status, code] of cases) {
    const handler = request.url.endsWith(API.task) ? api.task : request.url.endsWith(API.change) ? api.change : request.url.endsWith(API.create) ? api.create : api.list
    const response = await handler(request)
    const body = await read<ApiError>(response)
    assert.equal(response.status, status, `${request.url} ${body.error.message}`)
    assert.equal(body.error.code, code)
    for (const dir of [repoDir, emptyDir, outside]) assert.ok(!body.error.message.includes(dir), '错误里不带路径')
  }
  assert.equal(readFileSync(outside, 'utf8'), TASK('JX-PKG-009'), '仓库外的文件没被改')
})

test('意料之外的错误：页面只看到一句话，细节交给日志', async (t) => {
  const { api, unexpected } = setup(t, { repos: () => { throw new Error('/secret/internal/path exploded') } })
  const response = await api.list(post(API.list, { repo: 'ws-1' }))
  assert.equal(response.status, 500)
  const body = await read<ApiError>(response)
  assert.deepEqual(body, { error: { code: 'internal', message: '出了点问题，请稍后再试' } })
  assert.equal(unexpected.length, 1)
})

test('任务目录是指向别处的符号链接：repos 里当没有，list 回短句', async (t) => {
  const real = tempDir(t)
  mkdirSync(join(real, 'pm', 'tasks'), { recursive: true })
  const linked = tempDir(t)
  mkdirSync(join(linked, 'pm'))
  symlinkSync(join(real, 'pm', 'tasks'), join(linked, 'pm', 'tasks'))
  const api = createApi({ repos: () => [{ key: 'l', title: 'linked', dir: linked }], defaultActor: '', onUnexpected: () => undefined })
  assert.deepEqual((await read<ReposResponse>(await api.repos())).repos, [{ key: 'l', title: 'linked', hasTasks: false }])
  const response = await api.list(post(API.list, { repo: 'l' }))
  assert.equal(response.status, 422)
  assert.equal((await read<ApiError>(response)).error.code, 'unsupported')
})

test('请求体限额按字节计，分块超过 64 KiB 时取消余下的读取', async (t) => {
  const { api } = setup(t)
  const limit = 64 * 1024
  const valid = JSON.stringify({ repo: 'ws-1' })
  assert.equal((await api.list(post(API.list, valid.padEnd(limit)))).status, 200)
  let pulls = 0
  let canceled = false
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls++
      controller.enqueue(pulls === 1 ? new Uint8Array(limit - 1) : new TextEncoder().encode('字'))
    },
    cancel() { canceled = true },
  }, { highWaterMark: 0 })
  const request = new Request('http://localhost/tasks', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body, duplex: 'half',
  } as RequestInit)
  const response = await api.list(request)
  assert.equal(response.status, 400)
  assert.match(await response.text(), /请求体太大/)
  assert.equal(canceled, true)
  assert.equal(pulls, 2)
  const declared = post(API.list, valid)
  declared.headers.set('content-length', String(limit + 1))
  assert.equal((await api.list(declared)).status, 400)
})
