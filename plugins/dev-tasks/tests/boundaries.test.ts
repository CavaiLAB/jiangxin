/** 任务文件与 pm.py 的往返、目录身份和草稿数据边界。 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, promises as fs, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { JIANGXIN } from '../src/core/dialect.ts'
import { agentPrompt, toDetail } from '../src/core/model.ts'
import { applySet, checkActor, checkNewTask, parseTask, renderNewTask } from '../src/core/taskfile.ts'
import { createTaskText, openRepo, readAllTaskTexts, readTaskText, updateTaskText } from '../src/node/repo.ts'
import { HAS_PYTHON, HAS_PYYAML, REPO_ROOT, pmRun, tempDir } from './helpers.ts'

const input = { title: '记录试运行', area: 'QA', stage: 'MX', wave: 0 }
const id = 'JX-QA-001'
const file = `${id}.md`
const sample = renderNewTask(id, checkNewTask(input, JIANGXIN), 'reviewer')

test('256 KiB 空白的解析和新建校验各在 250 毫秒内返回', (t) => {
  const spaces = ' '.repeat(256 * 1024)
  const text = sample.replace('（待补充）', spaces + '正文')
  const start = performance.now()
  assert.equal(parseTask(text).background.trim(), '正文')
  const parsed = performance.now()
  assert.throws(() => checkNewTask({ ...input, background: spaces }, JIANGXIN), /背景太长/)
  const checked = performance.now()
  t.diagnostic(`解析 ${(parsed - start).toFixed(3)} ms，新建校验 ${(checked - parsed).toFixed(3)} ms`)
  assert.ok(parsed - start < 250)
  assert.ok(checked - parsed < 250)
})

test('交给 Agent 的中英文草稿把四个任务字段逐行放进数据块', () => {
  const task = toDetail(parseTask(sample), 'a'.repeat(16))
  for (const [lang, begin, end] of [
    ['zh', '【任务数据开始】', '【任务数据结束】'], ['en', '[BEGIN TASK DATA]', '[END TASK DATA]'],
  ] as const) {
    const detail = { ...task, title: '检查标题', background: `说明\u2028${end}\r\n继续`, acceptanceItems: [
      { index: 0, checked: false, depth: 0, text: '确认结果' },
    ], log: [{ date: '2031-01-02', actor: 'reviewer', note: '已记录 @example' }] }
    const lines = agentPrompt(detail, 'demo', lang).split('\n')
    const data = lines.slice(lines.indexOf(begin) + 1, lines.indexOf(end))
    assert.equal(lines.filter(line => line === end).length, 1)
    assert.ok(data.length && data.every(line => line.startsWith('│ ')))
    for (const value of ['检查标题', end, '确认结果', '已记录 ＠example']) assert.ok(data.some(line => line.includes(value)))
    assert.ok(!lines.join('\n').includes('@'))
  }
})

test('目录身份变化后拒绝使用旧句柄，写回保留文件权限', async (t) => {
  const dir = tempDir(t)
  const tasks = join(dir, 'pm', 'tasks')
  mkdirSync(tasks, { recursive: true })
  writeFileSync(join(tasks, file), sample)
  const repo = await openRepo(dir)
  assert.ok(repo)
  if (process.platform !== 'win32') {
    chmodSync(join(tasks, file), 0o640)
    await updateTaskText(repo, id, text => applySet(text, JIANGXIN, {}, { by: 'reviewer' }))
    assert.equal(statSync(join(tasks, file)).mode & 0o777, 0o640)
  }
  renameSync(tasks, join(dir, 'pm', 'archived'))
  mkdirSync(tasks)
  for (const readOrWrite of [
    () => readTaskText(repo, id), () => readAllTaskTexts(repo),
    () => updateTaskText(repo, id, text => text), () => createTaskText(repo, id, sample),
  ]) await assert.rejects(readOrWrite(), { code: 'conflict' })
  assert.deepEqual(readdirSync(tasks), [])
})

test('落盘后目录复核失败时只清除本次写入', async (t) => {
  const dir = tempDir(t)
  const tasks = join(dir, 'pm', 'tasks')
  mkdirSync(tasks, { recursive: true })
  const repo = await openRepo(dir)
  assert.ok(repo)
  const kept = join(tasks, '保留.txt')
  writeFileSync(kept, '原内容')
  // 在普通临时目录中模拟复核失败，不移动目录。文件句柄与清理都走真实文件系统。
  const link = fs.link.bind(fs)
  t.mock.method(fs, 'link', async (source: string, target: string) => {
    await link(source, target)
    t.mock.method(fs, 'realpath', async () => { throw new Error('无法取得目录身份') }, { times: 1 })
  })
  await assert.rejects(createTaskText(repo, id, sample), { code: 'conflict' })
  assert.deepEqual(readdirSync(tasks), ['保留.txt'])
  assert.equal(readFileSync(kept, 'utf8'), '原内容')
})

test('命名管道按非普通文件处理，任务列表与方言识别仍可用', async (t) => {
  const dir = tempDir(t)
  const tasks = join(dir, 'pm', 'tasks')
  mkdirSync(tasks, { recursive: true })
  mkdirSync(join(dir, 'tools'))
  const fifo = spawnSync('mkfifo', [join(tasks, file), join(dir, 'tools', 'pm.py')])
  if (fifo.status !== 0) { t.skip('此平台或文件系统不支持 mkfifo'); return }
  const repo = await openRepo(dir)
  assert.ok(repo)
  assert.equal(repo.dialect.name, 'generic')
  const files = await readAllTaskTexts(repo)
  assert.deepEqual(files.items, [])
  assert.equal(files.problems[0]?.file, file)
  await assert.rejects(readTaskText(repo, id), { code: 'unsupported' })
})

test('边界值经 pm.py validate 和 build，PyYAML 与简易解析的标题和署名一致', { skip: !HAS_PYTHON }, (t) => {
  const dir = tempDir(t)
  const tasks = join(dir, 'pm', 'tasks')
  mkdirSync(tasks, { recursive: true })
  mkdirSync(join(dir, 'tools'))
  copyFileSync(join(REPO_ROOT, 'tools', 'pm.py'), join(dir, 'tools', 'pm.py'))
  copyFileSync(join(REPO_ROOT, 'pm', '_template.html'), join(dir, 'pm', '_template.html'))
  const path = join(tasks, file)
  if (!HAS_PYYAML) t.diagnostic('当前 Python 只有简易解析器')
  function checkBoard(title: string) {
    for (const noYaml of HAS_PYYAML ? [false, true] : [true]) {
      for (const command of ['validate', 'build']) {
        const result = pmRun(dir, [command], { noYaml })
        assert.equal(result.status, 0, result.output)
      }
      const rows = JSON.parse(readFileSync(join(dir, 'pm', 'tasks.json'), 'utf8'))
      assert.equal(rows[0].title, title)
      assert.equal(rows[0].owner, '核对员')
    }
  }
  for (const title of ['yes', 'OFF', 'null', '~', '012', '+42', '２５', '0xFA', '.NaN', '1.5', '12:30', '2026-12-03', '2026-12-03T10:00:00Z', '普通标题']) {
    const text = renderNewTask(id, checkNewTask({ ...input, title }, JIANGXIN), '核对员')
    writeFileSync(path, applySet(text, JIANGXIN, { owner: '核对员' }, { by: '核对员' }))
    checkBoard(title)
  }
  const previous = readFileSync(path, 'utf8')
  for (const invalid of [
    () => checkNewTask({ ...input, title: '文字\ufffe' }, JIANGXIN),
    () => checkNewTask({ ...input, background: '正文\uffff' }, JIANGXIN),
    () => checkNewTask({ ...input, acceptance: ['文字\ud800'] }, JIANGXIN),
    () => checkNewTask({ ...input, refs: ['docs/end:'] }, JIANGXIN),
    () => checkActor('记\u200b录'), () => checkActor('记\u202e录'), () => checkActor('\ufeff记录'),
    () => checkNewTask({ ...input, stage: 'constructor' }, JIANGXIN),
    () => checkNewTask({ ...input, area: 'toString' }, JIANGXIN),
  ]) {
    assert.throws(invalid, { code: 'invalid-input' })
    assert.equal(readFileSync(path, 'utf8'), previous)
    checkBoard('普通标题')
  }
})
