/** 右栏「界面」页签：显示哪一次调用、什么时候自动打开、「在右侧打开」。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  NARROW_VIEWPORT_WIDTH, PANEL_KIND, PanelController, PanelStore, autoOpenAllowed, type AutoOpenInput, type PanelReport,
} from '../src/client/panel.ts'

const S1 = 'session-1'
const S2 = 'session-2'

/** 对话记录里的结果内容：DSH 每次渲染给的是同一份。 */
const CONTENT: readonly unknown[] = []

/** 一次调用的报告；缺省是历史里的一条（已经有结果）。 */
function report(callId: string, time: number, extra: Partial<PanelReport> = {}): PanelReport {
  return {
    toolName: 'mcp__excalidraw__create_view', callId, phase: 'result', args: { elements: '[]' }, argsJson: '{"elements":"[]"}',
    complete: true, record: { content: CONTENT, isError: false }, live: false, time, ...extra,
  }
}

/** 当场的一条，还在写入参。 */
const live = (callId: string, time: number, extra: Partial<PanelReport> = {}): PanelReport =>
  report(callId, time, { phase: 'preparing', complete: false, record: undefined, live: true, ...extra })

test('显示最近的一次：按调用开始的时间比，先报上来的老调用不会顶掉新的；同一毫秒按先报上来的算早', () => {
  const store = new PanelStore()
  assert.equal(store.current(S1), undefined, '没有调用时为空')
  store.report(S1, report('b', 200))
  store.report(S1, report('a', 100))
  assert.equal(store.current(S1)?.callId, 'b', '更早的调用后报上来，不顶掉')
  store.report(S1, report('c', 200))
  assert.equal(store.current(S1)?.callId, 'c', '同一毫秒：后报上来的算新')
  store.report(S1, report('b', 200))
  assert.equal(store.current(S1)?.callId, 'c', '老调用再报一次也不顶掉')
  assert.equal(store.current(S2), undefined, '会话各管各的')
})

test('同一次调用后面的阶段：位置不变，内容跟着更新；没变的报告不通知', () => {
  const store = new PanelStore()
  let notified = 0
  const unsubscribe = store.subscribe(S1, () => { notified += 1 })
  store.report(S1, live('x', 100))
  assert.equal(notified, 1)
  const first = store.current(S1)
  store.report(S1, live('x', 100))
  assert.equal(store.current(S1), first, '一样的报告不换对象')
  assert.equal(notified, 1, '一样的报告不通知')
  store.report(S1, live('x', 150, { phase: 'start', complete: true, argsJson: '{"a":1}', args: { a: 1 } }))
  assert.equal(store.current(S1)?.phase, 'start')
  assert.equal(notified, 2)
  const content = [{ type: 'text', text: 'ok' }]
  store.report(S1, live('x', 400, { phase: 'result', complete: true, record: { content, isError: false } }))
  assert.deepEqual(store.current(S1)?.record, { content, isError: false })
  store.report(S1, report('y', 120))
  assert.equal(store.current(S1)?.callId, 'y', 'x 的位置按第一次报上来的时间（100）定，不按后面阶段的 150、400：120 的 y 比它新')
  store.report(S1, report('z', 90))
  assert.equal(store.current(S1)?.callId, 'y', '90 的 z 比 y 老')
  store.report(S1, report('y', 120, { record: { content, isError: true, error: { code: 'X', reason: 'r' } } }))
  assert.equal(store.current(S1)?.record?.isError, true, '结果从成功变成错误也算变了')
  const notifiedBefore = notified
  store.report(S1, report('y', 120, { record: { content, isError: true, error: { code: 'X', reason: 'r' } } }))
  assert.equal(notified, notifiedBefore, '记录内容相同（同一份 content、同样的错误）不通知')
  unsubscribe()
  store.report(S1, report('w', 999))
  assert.equal(notified, notifiedBefore, '退订以后不再通知')
})

test('点名：显示点名的那一次；它的更新跟着显示；新的当场调用让点名作废，历史里新冒出来的不会', () => {
  const store = new PanelStore()
  store.report(S1, report('old', 100))
  store.report(S1, report('new', 200))
  const old = store.current(S1)
  store.report(S1, report('old', 100))
  assert.equal(store.current(S1)?.callId, 'new')
  store.pin(S1, { ...report('old', 100) })
  assert.equal(store.current(S1)?.callId, 'old', '点名以后显示点名的')
  let notified = 0
  store.subscribe(S1, () => { notified += 1 })
  store.pin(S1, { ...report('old', 100) })
  assert.equal(notified, 0, '重复点名同样的内容不通知')
  store.report(S1, report('old', 100, { argsJson: '{"elements":"[1]"}' }))
  assert.equal(store.current(S1)?.argsJson, '{"elements":"[1]"}', '点名的那一次更新了，显示跟着变')
  assert.notEqual(store.current(S1), old)
  store.report(S1, report('history', 300))
  assert.equal(store.current(S1)?.callId, 'old', '历史里新冒出来的调用不让点名作废')
  store.report(S1, live('fresh', 400))
  assert.equal(store.current(S1)?.callId, 'fresh', '新的当场调用让点名作废')
  store.pin(S1, report('new', 200))
  store.report(S1, live('fresh', 400, { phase: 'start', complete: true }))
  assert.equal(store.current(S1)?.callId, 'new', '已经见过的当场调用再报，不让点名作废')
})

test('自动打开的条件：配置开着、右栏在、界面能显示、会话在屏幕上、当场的、还没结果、窗口不窄于 768px', () => {
  const yes: AutoOpenInput = { enabled: true, available: true, ready: true, onScreen: true, viewportWidth: 1280, report: { live: true, phase: 'preparing' } }
  assert.equal(NARROW_VIEWPORT_WIDTH, 768)
  assert.equal(autoOpenAllowed(yes), true)
  assert.equal(autoOpenAllowed({ ...yes, report: { live: true, phase: 'start' } }), true)
  assert.equal(autoOpenAllowed({ ...yes, viewportWidth: 768 }), true)
  for (const no of [
    { enabled: false }, { available: false }, { ready: false }, { onScreen: false }, { viewportWidth: 767 },
    { report: { live: false, phase: 'preparing' as const } }, { report: { live: true, phase: 'result' as const } },
  ]) assert.equal(autoOpenAllowed({ ...yes, ...no }), false, JSON.stringify(no))
})

/** 假的右栏：记下打开了几次；可以让它抛错、换屏幕上的会话。 */
function fakeSidebar(onScreen: string | undefined = S1) {
  const opened: string[] = []
  const sidebar = {
    onScreen,
    fail: false,
    mounted: { getSnapshot: () => sidebar.onScreen },
    openTab: (kind: string) => {
      if (sidebar.fail) throw new Error('boom')
      opened.push(kind)
    },
  }
  return { sidebar, opened }
}

function controller(options: { enabled?: boolean; width?: number } = {}) {
  const errors: unknown[] = []
  const settings = { enabled: options.enabled ?? true, width: options.width ?? 1280 }
  const panel = new PanelController({
    autoOpenEnabled: () => settings.enabled,
    viewportWidth: () => settings.width,
    onOpenError: (error) => { errors.push(error) },
  })
  return { panel, errors, settings }
}

test('当场的调用自动打开一次：同一次调用再报（含关掉以后）不再开；新的调用再开', () => {
  const { panel } = controller()
  const { sidebar, opened } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  assert.deepEqual(opened, [PANEL_KIND])
  panel.report(S1, live('a', 100, { phase: 'start', complete: true }), true)
  panel.report(S1, live('a', 100, { phase: 'start', complete: true, argsJson: '{"x":1}' }), true)
  assert.equal(opened.length, 1, '同一次调用只自动开一次（用户关掉以后也不再开）')
  panel.report(S1, live('b', 200), true)
  assert.equal(opened.length, 2, '新的一次再开')
  panel.report(S1, report('c', 300), true)
  assert.equal(opened.length, 2, '历史里的调用不自动开')
  assert.equal(panel.store.current(S1)?.callId, 'c', '历史里的调用也记下（刷新以后显示最近的一次）')
})

test('不自动打开：配置关了、窗口窄、界面显示不了、会话不在屏幕上、右栏不在；条件后来满足了而调用还没完，再报时补开', () => {
  const { panel, settings } = controller({ enabled: false })
  const { sidebar, opened } = fakeSidebar()
  panel.report(S1, live('a', 100), true)
  assert.equal(opened.length, 0, '右栏不在')
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  assert.equal(opened.length, 0, '配置关了')
  settings.enabled = true
  settings.width = 700
  panel.report(S1, live('a', 100), true)
  assert.equal(opened.length, 0, '窗口窄于 768px')
  settings.width = 1024
  panel.report(S1, live('a', 100), false)
  assert.equal(opened.length, 0, '界面显示不了')
  sidebar.onScreen = S2
  panel.report(S1, live('a', 100), true)
  assert.equal(opened.length, 0, '会话不在屏幕上')
  sidebar.onScreen = S1
  panel.report(S1, live('a', 100, { phase: 'start', complete: true }), true)
  assert.equal(opened.length, 1, '条件都满足了、调用还没完：补开')
})

test('「在右侧打开」：点名并打开；会话不在屏幕上或右栏不在时只点名不打开；右栏出错时记下、不往外抛', () => {
  const { panel, errors } = controller()
  const entry = report('old', 100)
  assert.equal(panel.show(S1, entry), false, '右栏不在')
  assert.equal(panel.store.current(S1)?.callId, 'old', '点名照样记下')
  const { sidebar, opened } = fakeSidebar(S2)
  const detach = panel.attach(sidebar)
  assert.equal(panel.show(S1, entry), false, '会话不在屏幕上')
  sidebar.onScreen = S1
  assert.equal(panel.show(S1, entry), true)
  assert.deepEqual(opened, [PANEL_KIND])
  sidebar.fail = true
  assert.equal(panel.show(S1, entry), false)
  assert.equal(errors.length, 1)
  panel.report(S1, live('fresh', 200), true)
  assert.equal(errors.length, 2, '自动打开出错也只记下')
  sidebar.fail = false
  panel.report(S1, live('fresh', 200), true)
  assert.equal(opened.length, 1, '出过错的那一次不再自动开')
  detach()
  assert.equal(panel.available(), false)
})

test('右栏在不在：到了、撤了都通知；撤的是旧的那个时不动', () => {
  const { panel } = controller()
  let notified = 0
  const unsubscribe = panel.subscribeAvailable(() => { notified += 1 })
  assert.equal(panel.available(), false)
  const first = panel.attach(fakeSidebar().sidebar)
  assert.equal(panel.available(), true)
  const second = panel.attach(fakeSidebar().sidebar)
  assert.equal(notified, 2)
  first()
  assert.equal(panel.available(), true, '撤掉旧的不影响新的')
  assert.equal(notified, 2)
  second()
  assert.equal(panel.available(), false)
  assert.equal(notified, 3)
  unsubscribe()
  panel.attach(fakeSidebar().sidebar)
  assert.equal(notified, 3, '退订以后不再通知')
})
