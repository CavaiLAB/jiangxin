/** 核心库：读、改、新建，规则与 tools/pm.py 一致，改动只碰该碰的字节。 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { JIANGXIN, KUN } from '../src/core/dialect.ts'
import { agentPrompt, compareForBoard, filterTasks, toDetail, toSummary } from '../src/core/model.ts'
import {
  TaskFileError, applyAcceptance, applySet, checkActor, checkNewTask, parseFrontMatter, parseTask, renderNewTask, taskProblem,
} from '../src/core/taskfile.ts'
import { TASKS_DIR } from './helpers.ts'

const NOW = new Date(2031, 0, 2, 10, 0, 0)
const DATE = '2031-01-02'

/** 本仓库全部任务文件。 */
const FILES = readdirSync(TASKS_DIR).filter(name => name.endsWith('.md')).map(name => ({
  name, text: readFileSync(join(TASKS_DIR, name), 'utf8'),
}))

const SAMPLE = `---
id: JX-PKG-900
title: 示例任务
status: todo            # 注释照留
stage: MX
area: PKG
wave: 10
priority: P1
type: feature
owner: ""
estimate: 1d
depends: [JX-PKG-001, JX-PKG-002]
refs:
  - pm/README.md#3
updated: 2026-12-01
---

## 背景

做一件事。

## 验收

- [ ] 第一条
  - [x] 缩进的一条
- [X] 大写的勾

## 进度日志

- 2026-12-01 claude：创建任务
`

test('头部按 _mini_yaml 的规则读：注释、行内列表、块列表、引号、整数', () => {
  const fm = parseFrontMatter('a: 1 # 注释\nb: [X, Y]\nc:\n  - one\n  - "two"\nd: "q"\n# 整行注释\ne: []\n')
  assert.deepEqual({ ...fm }, { a: 1, b: ['X', 'Y'], c: ['one', 'two'], d: 'q', e: [] })
})

test('读出示例任务的各个部分', () => {
  const task = parseTask(SAMPLE)
  assert.equal(task.id, 'JX-PKG-900')
  assert.equal(task.status, 'todo')
  assert.equal(task.wave, 10)
  assert.equal(task.owner, '')
  assert.deepEqual(task.depends, ['JX-PKG-001', 'JX-PKG-002'])
  assert.deepEqual(task.refs, ['pm/README.md#3'])
  assert.equal(task.background, '做一件事。')
  assert.deepEqual(task.acceptance.map(item => [item.text, item.checked, item.depth]), [['第一条', false, 0], ['缩进的一条', true, 1], ['大写的勾', true, 0]])
  assert.deepEqual(task.log, [{ date: '2026-12-01', actor: 'claude', note: '创建任务' }])
  assert.equal(taskProblem(task, 'JX-PKG-900', JIANGXIN), undefined)
  assert.equal(taskProblem(task, 'JX-PKG-901', JIANGXIN), '文件名和头部的 id 不一致')
})

test('本仓库的全部任务文件都能读出，编号、必填字段、状态都对', () => {
  assert.ok(FILES.length > 100)
  for (const { name, text } of FILES) {
    const task = parseTask(text)
    assert.equal(taskProblem(task, name.slice(0, -3), JIANGXIN), undefined, name)
    assert.ok(task.acceptance.length > 0, `${name} 应当有验收`)
    assert.ok(task.log.length > 0, `${name} 应当有日志`)
  }
})

/** 两段文字逐行比，返回不一样的行（旧、新）。 */
function changedLines(before: string, after: string): { removed: string[]; added: string[] } {
  const a = before.split('\n')
  const b = after.split('\n')
  const removed = a.filter((line, i) => b[i] !== line)
  const added = b.filter((line, i) => a[i] !== line)
  return { removed, added }
}

test('改状态：只换 status、updated 两行，日志接在文件末尾，结果和 pm.py set 一致', () => {
  for (const { name, text } of FILES) {
    const task = parseTask(text)
    const next = task.status === 'review' ? 'doing' : 'review'
    const out = applySet(text, JIANGXIN, { status: next }, { by: 'claude', now: NOW })
    // pm.py set 的做法：两行替换，然后 rstrip 加一行日志。
    const expected = `${text
      .replace(/^status: .*$/m, `status: ${next}`)
      .replace(/^updated: .*$/m, `updated: ${DATE}`)
      .replace(/\n+$/, '')}\n- ${DATE} claude：状态 → ${next}\n`
    assert.equal(out, expected, name)
    assert.equal(parseTask(out).status, next)
  }
})

test('认领与写进度：owner 写成双引号，日志的说法和 pm.py 一样', () => {
  const claimed = applySet(SAMPLE, JIANGXIN, { owner: 'codex' }, { by: 'codex', note: '认领', now: NOW })
  assert.match(claimed, /^owner: "codex"$/m)
  assert.match(claimed, /^updated: 2031-01-02$/m)
  assert.ok(claimed.endsWith('- 2031-01-02 codex：认领\n'))
  // 状态行的注释不受别的字段的改动影响
  assert.match(claimed, /^status: todo            # 注释照留$/m)
  const logged = applySet(SAMPLE, JIANGXIN, {}, { by: 'claude', note: '一句进展', now: NOW })
  assert.deepEqual(changedLines(SAMPLE, logged), {
    removed: ['updated: 2026-12-01', ''],
    added: [`updated: ${DATE}`, '- 2031-01-02 claude：一句进展', ''],
  })
  const defaultNote = applySet(SAMPLE, JIANGXIN, {}, { by: 'claude', now: NOW })
  assert.ok(defaultNote.endsWith('- 2031-01-02 claude：更新\n'))
})

test('勾验收：只换方括号里的一个字符，勾两次回到原样（除了 updated 和日志）', () => {
  const on = applyAcceptance(SAMPLE, JIANGXIN, 0, true, { by: 'claude', now: NOW })
  assert.match(on, /^- \[x\] 第一条$/m)
  assert.equal(parseTask(on).acceptance[0]?.checked, true)
  const off = applyAcceptance(on, JIANGXIN, 0, false, { by: 'claude', now: NOW })
  const strip = (s: string): string => s.replace(/^updated: .*$/m, '').replace(/\n- 2031-01-02 claude：.*$/gm, '')
  assert.equal(strip(off), strip(SAMPLE))
  // 缩进的、大写 X 的条目也认
  const nested = applyAcceptance(SAMPLE, JIANGXIN, 1, false, { by: 'claude', now: NOW })
  assert.match(nested, /^ {2}- \[ \] 缩进的一条$/m)
  const upper = applyAcceptance(SAMPLE, JIANGXIN, 2, false, { by: 'claude', now: NOW })
  assert.match(upper, /^- \[ \] 大写的勾$/m)
  assert.throws(() => applyAcceptance(SAMPLE, JIANGXIN, 3, true, { by: 'claude' }), { code: 'not-found' })
  for (const { name, text } of FILES) {
    const task = parseTask(text)
    task.acceptance.forEach((item, index) => {
      const out = applyAcceptance(text, JIANGXIN, index, !item.checked, { by: 'claude', now: NOW })
      const { removed, added } = changedLines(text, out)
      // 变的只有：那条验收、updated、末尾的日志（pm.py 的 rstrip 会去掉末尾那个空串）
      assert.ok(removed.length <= 3 && added.length <= 4, `${name} #${index}`)
      assert.equal(parseTask(out).acceptance[index]?.checked, !item.checked)
    })
  }
})

test('进度日志后面还有别的节时，日志接在这一节里，不跑到别的节下面', () => {
  const text = `${SAMPLE}\n## 复核备注\n\n一段话。\n`
  const out = applySet(text, KUN, {}, { by: 'claude', note: '进展', now: NOW })
  assert.ok(out.includes('- 2026-12-01 claude：创建任务\n- 2031-01-02 claude：进展\n\n## 复核备注\n\n一段话。\n'))
  assert.deepEqual(parseTask(out).otherSections, [{ title: '复核备注', text: '一段话。' }])
})

test('署名与进度的校验：照 require_actor，另外拦引号和换行；匠心拦本机路径和像裁定编号的写法', () => {
  for (const bad of ['', ' ', 'someone', 'a b', '张：三', 'a"b', 'a\\b', 'x'.repeat(65), 1]) {
    assert.throws(() => checkActor(bad), TaskFileError, String(bad))
  }
  assert.equal(checkActor(' claude '), 'claude')
  assert.throws(() => applySet(SAMPLE, JIANGXIN, {}, { by: 'claude', note: '两行\n进展' }), { code: 'invalid-input' })
  assert.throws(() => applySet(SAMPLE, JIANGXIN, {}, { by: 'claude', note: '看 /Users/somebody/x' }), { code: 'invalid-input' })
  assert.throws(() => applySet(SAMPLE, JIANGXIN, {}, { by: 'claude', note: '照 P123 做' }), { code: 'invalid-input' })
  // Kun 没有这两条
  assert.doesNotThrow(() => applySet(SAMPLE, KUN, {}, { by: 'claude', note: '照 P123 做' }))
  assert.throws(() => applySet(SAMPLE, JIANGXIN, { status: 'finished' as never }, { by: 'claude' }), { code: 'invalid-input' })
  assert.throws(() => applySet('没有头部', JIANGXIN, {}, { by: 'claude' }), { code: 'malformed' })
})

test('新建：校验入参，渲染的格式和 pm.py add 一致', () => {
  const task = checkNewTask({ title: '一个新任务', stage: 'MX', area: 'PKG', wave: 10, refs: ['pm/README.md#3'], acceptance: ['做完 A', '做完 B'] }, JIANGXIN)
  const text = renderNewTask('JX-PKG-031', task, 'claude', NOW)
  assert.equal(text, [
    '---', 'id: JX-PKG-031', 'title: 一个新任务', 'status: todo', 'stage: MX', 'area: PKG', 'wave: 10', 'priority: P1',
    'type: feature', 'owner: ""', 'estimate: 1d', 'depends: []', 'refs:', '  - pm/README.md#3', `updated: ${DATE}`, '---', '',
    '## 背景', '', '（待补充）', '', '## 验收', '', '- [ ] 做完 A', '- [ ] 做完 B', '', '## 进度日志', '',
    `- ${DATE} claude：创建任务`, '',
  ].join('\n'))
  const parsed = parseTask(text)
  assert.equal(taskProblem(parsed, 'JX-PKG-031', JIANGXIN), undefined)
  // 匠心 wave 必填，Kun 缺省 1
  assert.throws(() => checkNewTask({ title: 't', stage: 'MX', area: 'PKG' }, JIANGXIN), { code: 'invalid-input' })
  assert.equal(checkNewTask({ title: 't', stage: 'S1', area: 'RT' }, KUN).wave, 1)
  assert.throws(() => checkNewTask({ title: 't', stage: 'S1', area: 'RT', type: 'decision' }, JIANGXIN), { code: 'invalid-input' })
  assert.equal(checkNewTask({ title: 't', stage: 'S1', area: 'RT', type: 'decision' }, KUN).type, 'decision')
})

test('新建：标题、背景、refs 里会让头部读错或越出仓库的写法都拦下', () => {
  const base = { stage: 'MX', area: 'PKG', wave: 10 }
  for (const title of ['@开头', '`开头', '"引号', '[方括号', '- 横线', '有 #注释', 'key: value', '结尾冒号:', '两行\n标题', '']) {
    assert.throws(() => checkNewTask({ ...base, title }, JIANGXIN), { code: 'invalid-input' }, title)
  }
  assert.doesNotThrow(() => checkNewTask({ ...base, title: '全角冒号：可以' }, JIANGXIN))
  for (const ref of ['/etc/passwd', '../x', 'docs/../../x', 'a b', '-x', 'docs/a\nb']) {
    assert.throws(() => checkNewTask({ ...base, title: 't', refs: [ref] }, JIANGXIN), { code: 'invalid-input' }, ref)
  }
  assert.throws(() => checkNewTask({ ...base, title: 't', background: '一段\n## 验收\n- [x] 偷偷勾上' }, JIANGXIN), { code: 'invalid-input' })
  assert.throws(() => checkNewTask({ ...base, title: 't', depends: ['../../x'] }, JIANGXIN), { code: 'invalid-input' })
  assert.throws(() => checkNewTask({ ...base, title: 't', stage: 'M9' }, JIANGXIN), { code: 'invalid-input' })
  assert.throws(() => checkNewTask({ ...base, title: 't', area: 'XYZ' }, JIANGXIN), { code: 'invalid-input' })
  assert.throws(() => checkNewTask({ ...base, title: 't', estimate: '3 days' }, JIANGXIN), { code: 'invalid-input' })
  assert.throws(() => checkNewTask(null, JIANGXIN), { code: 'invalid-input' })
  const multi = checkNewTask({ ...base, title: 't', background: '第一行\r\n第二行\n' }, JIANGXIN)
  assert.equal(multi.background, '第一行\n第二行')
})

test('取号：同组最大序号加一，Kun 按阶段加领域分组', () => {
  assert.equal(JIANGXIN.nextId(['JX-PKG-001', 'JX-PKG-030', 'JX-ADM-099'], 'MX', 'PKG'), 'JX-PKG-031')
  assert.equal(JIANGXIN.nextId([], 'MX', 'SBX'), 'JX-SBX-001')
  assert.equal(KUN.nextId(['S1-RT-041', 'S2-RT-007'], 'S2', 'RT'), 'S2-RT-008')
  const liveIds = FILES.map(f => f.name.slice(0, -3))
  const nextPkg = JIANGXIN.nextId(liveIds, 'MX', 'PKG')
  assert.match(nextPkg, /^JX-PKG-\d{3}$/)
  assert.ok(!liveIds.includes(nextPkg))
  const maxPkg = Math.max(...liveIds.filter(id => id.startsWith('JX-PKG-')).map(id => Number(id.slice(-3))))
  assert.equal(nextPkg, `JX-PKG-${String(maxPkg + 1).padStart(3, '0')}`)
})

test('卡片、筛选、排序与交给 Agent 的提示词', () => {
  const detail = toDetail(parseTask(SAMPLE), '0123456789abcdef')
  assert.deepEqual(detail.acceptance, { done: 2, total: 3 })
  assert.equal(detail.file, 'pm/tasks/JX-PKG-900.md')
  const summaries = FILES.map(f => toSummary(parseTask(f.text)))
  assert.ok(filterTasks(summaries, { area: 'PKG' }).every(t => t.area === 'PKG'))
  assert.ok(filterTasks(summaries, { owner: '' }).every(t => t.owner === ''))
  assert.ok(filterTasks(summaries, { query: 'jx-pkg-001' }).some(t => t.id === 'JX-PKG-001'))
  const sorted = [...summaries].sort(compareForBoard)
  assert.equal(sorted[0]?.priority, 'P0')
  const zh = agentPrompt(detail, 'jiangxin', 'zh')
  assert.match(zh, /JX-PKG-900/)
  assert.match(zh, /pm\/tasks\/JX-PKG-900\.md/)
  assert.match(zh, /做一件事。/)
  assert.match(zh, /- \[ \] 第一条/)
  assert.match(zh, /dev-task/)
  assert.match(agentPrompt(detail, 'jiangxin', 'en'), /dev-task/)
})
