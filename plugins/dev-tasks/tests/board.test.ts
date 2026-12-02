/** 看板的整理：分列、排序、已完成只留最近几个、筛选项、输入框里的列表拆分；接口客户端把宿主的错误转成短句。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TaskSummary } from '../src/core/model.ts'
import { createTasksApi } from '../src/client/api.ts'
import { UNCLAIMED, buildBoard, filterOptions, hasFilters, splitAcceptance, splitList, toColumns } from '../src/client/board.ts'
import { en, zh } from '../src/client/locales.ts'

const task = (id: string, status: string, extra: Partial<TaskSummary> = {}): TaskSummary => ({
  id, title: `标题 ${id}`, status, stage: 'MX', area: 'PKG', wave: 10, priority: 'P1', type: 'feature', owner: '',
  estimate: '1d', depends: [], updated: '2026-12-01', acceptance: { done: 0, total: 1 }, ...extra,
})

test('分成五列，先后是待办、进行中、评审中、阻塞、已完成；列内按优先级、更新日期、编号排', () => {
  const columns = toColumns([
    task('JX-PKG-003', 'todo', { priority: 'P2' }),
    task('JX-PKG-001', 'todo', { priority: 'P0' }),
    task('JX-PKG-002', 'todo', { updated: '2026-12-03' }),
    task('JX-PKG-004', 'todo'),
    task('JX-PKG-005', 'review'),
    task('JX-PKG-006', 'odd'),
  ], 10)
  assert.deepEqual(columns.map(c => c.status), ['todo', 'doing', 'review', 'blocked', 'done'])
  assert.deepEqual(columns[0]?.cards.map(c => c.id), ['JX-PKG-001', 'JX-PKG-002', 'JX-PKG-004', 'JX-PKG-003'])
  assert.equal(columns[2]?.total, 1)
})

test('已完成按更新日期新的在前，只留最近几个，total 还是全部', () => {
  const done = Array.from({ length: 15 }, (_, i) => task(`JX-PKG-${String(i + 1).padStart(3, '0')}`, 'done', { updated: `2026-11-${String(i + 1).padStart(2, '0')}` }))
  const column = toColumns(done, 10)[4]
  assert.equal(column?.total, 15)
  assert.equal(column?.cards.length, 10)
  assert.equal(column?.cards[0]?.id, 'JX-PKG-015')
})

test('筛选：搜索、领域、优先级、认领人（含没人认领）', () => {
  const all = [
    task('JX-PKG-001', 'todo', { owner: 'claude' }),
    task('JX-ADM-001', 'todo', { area: 'ADM', priority: 'P0' }),
    task('JX-ADM-002', 'doing', { area: 'ADM', title: '登录页' }),
  ]
  assert.equal(buildBoard(all, { query: '' }, 10).shown, 3)
  assert.equal(buildBoard(all, { query: '登录' }, 10).shown, 1)
  assert.equal(buildBoard(all, { query: 'jx-adm' }, 10).shown, 2)
  assert.equal(buildBoard(all, { query: '', area: 'ADM', priority: 'P0' }, 10).shown, 1)
  assert.equal(buildBoard(all, { query: '', owner: UNCLAIMED }, 10).shown, 2)
  assert.equal(buildBoard(all, { query: '', owner: 'claude' }, 10).shown, 1)
  assert.deepEqual(filterOptions(all), { areas: ['ADM', 'PKG'], owners: ['claude'] })
  assert.equal(hasFilters({ query: ' ' }), false)
  assert.equal(hasFilters({ query: '', owner: UNCLAIMED }), true)
})

test('输入框里的列表：逗号、顿号、空白都能隔开；验收一行一条，去掉开头的勾选记号', () => {
  assert.deepEqual(splitList(' JX-PKG-001, JX-PKG-002、JX-PKG-003  JX-PKG-004 '), ['JX-PKG-001', 'JX-PKG-002', 'JX-PKG-003', 'JX-PKG-004'])
  assert.deepEqual(splitAcceptance('- [ ] 甲\n\n- 乙\n[x] 丙\n丁'), ['甲', '乙', '丙', '丁'])
})

test('中英文词典的键一样多', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
})

test('接口客户端：请求带同源凭据，宿主的错误转成短句和错误码，网络错误不抛出去', async () => {
  const seen: { url: string; init: RequestInit | undefined }[] = []
  const api = createTasksApi(path => `http://h${path}`, async (url, init) => {
    seen.push({ url: String(url), init })
    if (String(url).endsWith('/repos')) return new Response(JSON.stringify({ repos: [], defaultActor: '' }), { status: 200 })
    if (String(url).endsWith('/change')) return new Response(JSON.stringify({ error: { code: 'conflict', message: '刚被改过' } }), { status: 409 })
    if (String(url).endsWith('/create')) return new Response('oops', { status: 502 })
    throw new TypeError('network down')
  })
  assert.deepEqual(await api.repos(), { ok: true, value: { repos: [], defaultActor: '' } })
  assert.equal(seen[0]?.init?.method, 'GET')
  assert.equal(seen[0]?.init?.credentials, 'same-origin')
  assert.deepEqual(await api.change('r', 'JX-PKG-001', 'alice', 'abc', { kind: 'log', note: 'x' }), { ok: false, message: '刚被改过', code: 'conflict' })
  assert.deepEqual(JSON.parse(String(seen[1]?.init?.body)), { repo: 'r', id: 'JX-PKG-001', by: 'alice', revision: 'abc', change: { kind: 'log', note: 'x' } })
  assert.deepEqual(await api.create('r', 'alice', { title: 't', stage: 'MX', area: 'PKG' }), { ok: false, message: 'HTTP 502' })
  assert.deepEqual(await api.list('r'), { ok: false, message: 'network down' })
})
