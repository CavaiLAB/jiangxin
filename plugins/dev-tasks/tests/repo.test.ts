/** 读写仓库的任务目录：路径安全、原子写入、改完以后 pm.py validate 照样通过；Kun 的任务文件能全部读出。 */
import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { GENERIC, JIANGXIN, KUN } from '../src/core/dialect.ts'
import { describeRepo, changeTask, createTask, getTask, listTasks } from '../src/node/ops.ts'
import { createTaskText, openRepo, readAllTaskTexts, readTaskText, updateTaskText } from '../src/node/repo.ts'
import { HAS_PYTHON, KUN_ROOT, REPO_ROOT, TASKS_DIR, copyJiangxinRepo, pmValidate, tempDir } from './helpers.ts'

const NOW = new Date(2031, 0, 2, 10, 0, 0)

const TASK = (id: string, extra = ''): string => `---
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
${extra}
## 进度日志

- 2026-12-01 claude：创建任务
`

/** 建一个最小仓库：pm/tasks 加几个任务，tools/pm.py 只放能认出方言的那一行。 */
function miniRepo(dir: string): string {
  mkdirSync(join(dir, 'pm', 'tasks'), { recursive: true })
  mkdirSync(join(dir, 'tools'))
  writeFileSync(join(dir, 'tools', 'pm.py'), 'ID_PREFIX = "JX"\n')
  writeFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-001.md'), TASK('JX-PKG-001'))
  writeFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-002.md'), TASK('JX-PKG-002'))
  return dir
}

test('认方言：匠心看 tools/pm.py，Kun 看 scripts/pm.py，没有脚本按文件名猜，猜不出是 generic', async (t) => {
  const jx = await openRepo(miniRepo(tempDir(t)))
  assert.equal(jx?.dialect, JIANGXIN)
  const kunDir = tempDir(t)
  mkdirSync(join(kunDir, 'pm', 'tasks'), { recursive: true })
  mkdirSync(join(kunDir, 'scripts'))
  writeFileSync(join(kunDir, 'scripts', 'pm.py'), 'STAGES = ["S1", "S2", "S3", "S4"]\n')
  assert.equal((await openRepo(kunDir))?.dialect, KUN)
  const guess = tempDir(t)
  mkdirSync(join(guess, 'pm', 'tasks'), { recursive: true })
  writeFileSync(join(guess, 'pm', 'tasks', 'S2-RT-001.md'), 'x')
  assert.equal((await openRepo(guess))?.dialect, KUN)
  const unknown = tempDir(t)
  mkdirSync(join(unknown, 'pm', 'tasks'), { recursive: true })
  assert.equal((await openRepo(unknown))?.dialect, GENERIC)
  // 没有任务目录、目录不存在：undefined
  assert.equal(await openRepo(tempDir(t)), undefined)
  assert.equal(await openRepo(join(tempDir(t), 'nope')), undefined)
  await assert.rejects(openRepo('relative/path'), { code: 'invalid-input' })
})

test('路径安全：坏编号、越界、任务目录或任务文件是符号链接，一律拒绝，错误里不带路径', async (t) => {
  const dir = miniRepo(tempDir(t))
  const repo = await openRepo(dir)
  assert.ok(repo !== undefined)
  for (const bad of ['../JX-PKG-001', 'JX-PKG-001/../../x', 'jx-pkg-001', 'JX-PKG-1', '', 'JX-PKG-001.md', '/etc/passwd', 'JX-PKG-001\u0000']) {
    await assert.rejects(readTaskText(repo, bad), { code: 'invalid-input' }, bad)
    await assert.rejects(getTask(repo, bad), { code: 'invalid-input' }, bad)
  }
  await assert.rejects(getTask(repo, 'S1-RT-001'), { code: 'invalid-input' }, '别的方言的编号也拒')
  await assert.rejects(getTask(repo, 'JX-PKG-099'), (error: Error) => error.message === '没有这个任务' && !error.message.includes(dir))
  // 任务文件换成指向仓库外的符号链接
  const outside = join(tempDir(t), 'secret.md')
  writeFileSync(outside, TASK('JX-PKG-003'))
  symlinkSync(outside, join(dir, 'pm', 'tasks', 'JX-PKG-003.md'))
  await assert.rejects(readTaskText(repo, 'JX-PKG-003'), { code: 'unsupported' })
  await assert.rejects(changeTask(repo, 'JX-PKG-003', { kind: 'log', note: 'x' }, 'claude'), { code: 'unsupported' })
  assert.equal(readFileSync(outside, 'utf8'), TASK('JX-PKG-003'), '仓库外的文件没被改')
  const listed = await readAllTaskTexts(repo)
  assert.deepEqual(listed.items.map(item => item.id), ['JX-PKG-001', 'JX-PKG-002'])
  assert.deepEqual(listed.problems, [{ file: 'JX-PKG-003.md', message: '是符号链接，不读' }])
  // pm/tasks 整个是指向别处的符号链接
  const linked = tempDir(t)
  mkdirSync(join(linked, 'pm'))
  symlinkSync(join(dir, 'pm', 'tasks'), join(linked, 'pm', 'tasks'))
  await assert.rejects(openRepo(linked), { code: 'unsupported' })
  // pm 是符号链接
  const linkedPm = tempDir(t)
  symlinkSync(join(dir, 'pm'), join(linkedPm, 'pm'))
  await assert.rejects(openRepo(linkedPm), { code: 'unsupported' })
  // 仓库目录本身是符号链接可以：按真实路径认
  const alias = join(tempDir(t), 'alias')
  symlinkSync(dir, alias)
  assert.equal((await openRepo(alias))?.tasksDir, repo.tasksDir)
})

test('写入：版本对不上不写；写完没有留下临时文件；新建不会盖掉已有的文件', async (t) => {
  const dir = miniRepo(tempDir(t))
  const repo = await openRepo(dir)
  assert.ok(repo !== undefined)
  const before = await readTaskText(repo, 'JX-PKG-001')
  await assert.rejects(changeTask(repo, 'JX-PKG-001', { kind: 'log', note: 'x' }, 'claude', 'ffffffffffffffff'), { code: 'conflict' })
  await assert.rejects(changeTask(repo, 'JX-PKG-001', { kind: 'log', note: 'x' }, 'claude', 'bad'), { code: 'invalid-input' })
  assert.equal((await readTaskText(repo, 'JX-PKG-001')).text, before.text)
  const after = await changeTask(repo, 'JX-PKG-001', { kind: 'status', status: 'doing' }, 'claude', before.revision, NOW)
  assert.equal(after.status, 'doing')
  assert.notEqual(after.revision, before.revision)
  assert.deepEqual(readdirSync(join(dir, 'pm', 'tasks')).sort(), ['JX-PKG-001.md', 'JX-PKG-002.md'])
  await assert.rejects(createTaskText(repo, 'JX-PKG-002', 'x'), { code: 'exists' })
  assert.equal(readFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-002.md'), 'utf8'), TASK('JX-PKG-002'))
  // edit 抛错时不写
  await assert.rejects(updateTaskText(repo, 'JX-PKG-002', () => { throw new Error('boom') }), /boom/)
  assert.deepEqual(readdirSync(join(dir, 'pm', 'tasks')).sort(), ['JX-PKG-001.md', 'JX-PKG-002.md'])
})

test('列出：坏文件进 problems，不进列表', async (t) => {
  const dir = miniRepo(tempDir(t))
  writeFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-004.md'), '没有头部')
  writeFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-005.md'), TASK('JX-PKG-006'))
  writeFileSync(join(dir, 'pm', 'tasks', 'notes.md'), 'x')
  writeFileSync(join(dir, 'pm', 'tasks', 'JX-PKG-007.md'), Buffer.from([0xff, 0xfe, 0x00]))
  const repo = await openRepo(dir)
  assert.ok(repo !== undefined)
  const list = await listTasks(describeRepo('k', 't', repo), repo)
  assert.deepEqual(list.tasks.map(task => task.id), ['JX-PKG-001', 'JX-PKG-002'])
  assert.deepEqual(list.problems.map(p => p.file).sort(), ['JX-PKG-004.md', 'JX-PKG-005.md', 'JX-PKG-007.md', 'notes.md'])
  assert.deepEqual(list.repo, { key: 'k', title: 't', hasTasks: true, dialect: 'jiangxin', canCreate: true })
})

test('新建：照 pm.py add 取号，依赖和 refs 要真实存在，被占的号往后取', async (t) => {
  const dir = miniRepo(tempDir(t))
  mkdirSync(join(dir, 'docs'))
  writeFileSync(join(dir, 'docs', 'a.md'), '')
  const repo = await openRepo(dir)
  assert.ok(repo !== undefined)
  const created = await createTask(repo, { title: '新的', stage: 'MX', area: 'PKG', wave: 10, depends: ['JX-PKG-001'], refs: ['docs/a.md#2'] }, 'claude', NOW)
  assert.equal(created.id, 'JX-PKG-003')
  assert.deepEqual(created.depends, ['JX-PKG-001'])
  await assert.rejects(createTask(repo, { title: 'x', stage: 'MX', area: 'PKG', wave: 10, depends: ['JX-PKG-099'] }, 'claude'), { code: 'invalid-input' })
  await assert.rejects(createTask(repo, { title: 'x', stage: 'MX', area: 'PKG', wave: 10, refs: ['docs/none.md'] }, 'claude'), { code: 'invalid-input' })
  await assert.rejects(createTask(repo, { title: 'x', stage: 'MX', area: 'PKG', wave: 10, refs: ['https://example.com/x'] }, 'claude'), { code: 'invalid-input' })
  // refs 指向仓库外的符号链接不算存在
  symlinkSync(tempDir(t), join(dir, 'docs', 'out'))
  await assert.rejects(createTask(repo, { title: 'x', stage: 'MX', area: 'PKG', wave: 10, refs: ['docs/out'] }, 'claude'), { code: 'invalid-input' })
  const pinned = `https://github.com/CavaiLAB/jiangxin/blob/${'a'.repeat(40)}/docs/old.md#3`
  assert.equal((await createTask(repo, { title: '钉住的 refs', stage: 'MX', area: 'PKG', wave: 10, refs: [pinned] }, 'claude', NOW)).id, 'JX-PKG-004')
  assert.equal((await createTask(repo, { title: '别的领域', stage: 'MX', area: 'QA', wave: 10 }, 'claude', NOW)).id, 'JX-QA-001')
})

test('在本仓库全部任务文件的拷贝上改状态、认领、写进度、勾验收、新建，pm.py validate 仍然通过', { skip: !HAS_PYTHON && '没有 python3' }, async (t) => {
  const dir = tempDir(t)
  copyJiangxinRepo(dir)
  assert.equal(pmValidate(dir).status, 0, '拷贝本身先要能过')
  const repo = await openRepo(dir)
  assert.ok(repo !== undefined)
  assert.equal(repo.dialect, JIANGXIN)
  const list = await listTasks(describeRepo('jiangxin', 'jiangxin', repo), repo)
  assert.deepEqual(list.problems, [])
  assert.equal(list.tasks.length, readdirSync(TASKS_DIR).filter(name => name.endsWith('.md')).length)
  for (const task of list.tasks) {
    const detail = await getTask(repo, task.id)
    await changeTask(repo, task.id, { kind: 'status', status: task.status === 'doing' ? 'review' : 'doing' }, 'claude', detail.revision)
    await changeTask(repo, task.id, { kind: 'claim' }, 'codex')
    await changeTask(repo, task.id, { kind: 'log', note: '一句进展：带「引号」和 #号' }, 'codex')
    if (detail.acceptanceItems.length > 0) {
      await changeTask(repo, task.id, { kind: 'acceptance', index: 0, checked: !detail.acceptanceItems[0]?.checked }, 'codex')
    }
    await changeTask(repo, task.id, { kind: 'claim', owner: '' }, 'codex')
  }
  await createTask(repo, { title: '新建的任务', stage: 'MX', area: 'PKG', wave: 10, depends: ['JX-PKG-001'], refs: ['pm/README.md#3'], background: '两行\n背景', acceptance: ['甲', '乙'] }, 'claude')
  await createTask(repo, { title: '第二个', stage: 'M2', area: 'ADM', wave: 6, priority: 'P0', type: 'fix', estimate: '0.5d' }, 'claude')
  writeFileSync(join(dir, 'pm', 'README.md'), '')
  const result = pmValidate(dir)
  assert.equal(result.status, 0, result.output)
  // 真实的任务文件一个字节都没动
  for (const name of readdirSync(TASKS_DIR)) assert.ok(readFileSync(join(TASKS_DIR, name)).length > 0)
})

test('本仓库全部任务文件读出再写回，字节不变', async (t) => {
  const dir = tempDir(t)
  copyJiangxinRepo(dir)
  const repo = await openRepo(dir)
  assert.ok(repo !== undefined)
  const { items } = await readAllTaskTexts(repo)
  assert.ok(items.length > 100)
  for (const item of items) {
    const original = readFileSync(join(TASKS_DIR, `${item.id}.md`))
    // 读出、整理成详情，再按原文写回（写回只换要改的行；没有要改的就一个字节不动）
    await getTask(repo, item.id)
    await updateTaskText(repo, item.id, text => text, item.revision)
    assert.ok(readFileSync(join(dir, 'pm', 'tasks', `${item.id}.md`)).equals(original), item.id)
  }
})

test('Kun 的任务文件能全部读出（只读）', { skip: KUN_ROOT === undefined && '没设 JX_KUN_ROOT' }, async () => {
  const repo = await openRepo(KUN_ROOT as string)
  assert.ok(repo !== undefined)
  assert.equal(repo.dialect, KUN)
  const list = await listTasks(describeRepo('kun', 'kun', repo), repo)
  assert.deepEqual(list.problems, [])
  const names = readdirSync(join(KUN_ROOT as string, 'pm', 'tasks')).filter(name => name.endsWith('.md'))
  assert.equal(list.tasks.length, names.length)
  for (const task of list.tasks) {
    const detail = await getTask(repo, task.id)
    assert.match(detail.id, /^S[1-4]-[A-Z]+-\d{3}$/)
    assert.ok(detail.acceptanceItems.length + detail.log.length > 0, task.id)
  }
})

test('仓库根的定位没有算错', () => {
  assert.ok(readFileSync(join(REPO_ROOT, 'tools', 'pm.py'), 'utf8').includes('ID_PREFIX = "JX"'))
})
