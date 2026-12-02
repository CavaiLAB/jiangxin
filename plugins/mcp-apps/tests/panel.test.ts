/** 右栏「界面」页签：显示哪一次调用、什么时候自动打开、用户自己收起或关掉以后的暂停和恢复、「在右侧打开」。 */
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

/**
 * 假的右栏：照 DSH 的样子记下每个会话有没有「界面」页签、右栏展开没有。openTab 开出页签并展开右栏。
 * 可以让它抛错、换屏幕上的会话；user 模拟用户收起、展开右栏和关掉页签。
 */
function fakeSidebar(onScreen: string | undefined = S1) {
  const opened: string[] = []
  const tabs = new Set<string>()
  const expanded = new Set<string>()
  let closeHandler: ((sessionId: string) => void) | undefined
  const sidebar = {
    onScreen,
    fail: false,
    mounted: { getSnapshot: () => sidebar.onScreen },
    openTab: (kind: string) => {
      const session = sidebar.onScreen
      if (sidebar.fail || session === undefined) throw new Error('boom')
      opened.push(kind)
      tabs.add(session)
      expanded.add(session)
    },
    isExpanded: () => sidebar.onScreen !== undefined && expanded.has(sidebar.onScreen),
    tabsIn: (sessionId: string) => {
      if (sidebar.fail) throw new Error('boom')
      return tabs.has(sessionId) ? [{ kind: PANEL_KIND }] : []
    },
    registerCloseHandler: (kind: string, handler: (sessionId: string) => void) => {
      assert.equal(kind, PANEL_KIND)
      if (closeHandler !== undefined) throw new Error('每个种类只能登记一个')
      closeHandler = handler
      return () => { if (closeHandler === handler) closeHandler = undefined }
    },
  }
  const user = {
    /** 收起右栏：DSH 只改布局。页签标题看到以后报 pause，测试里由调用方照着报。 */
    collapse: (sessionId: string) => { expanded.delete(sessionId) },
    /** 展开右栏。 */
    expand: (sessionId: string) => { expanded.add(sessionId) },
    /** 关掉页签：DSH 先调关闭钩子，再移除页签。 */
    close: (sessionId: string) => {
      closeHandler?.(sessionId)
      tabs.delete(sessionId)
    },
  }
  return { sidebar, opened, user, closeHandlerRegistered: () => closeHandler !== undefined }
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

test('当场的调用：页签还没有时自动打开；同一次调用再报不再考虑；历史里的调用不开', () => {
  const { panel } = controller()
  const { sidebar, opened } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  assert.deepEqual(opened, [PANEL_KIND])
  panel.report(S1, live('a', 100, { phase: 'start', complete: true }), true)
  panel.report(S1, live('a', 100, { phase: 'start', complete: true, argsJson: '{"x":1}' }), true)
  assert.equal(opened.length, 1, '同一次调用只考虑一次')
  panel.report(S1, report('c', 300), true)
  assert.equal(opened.length, 1, '历史里的调用不自动开')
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
  sidebar.onScreen = S2
  panel.report(S2, live('fresh', 200), true)
  assert.equal(errors.length, 2, '自动打开时读右栏出错也只记下')
  sidebar.fail = false
  panel.report(S2, live('fresh', 200), true)
  assert.equal(opened.length, 1, '出过错的那一次不再考虑')
  detach()
  assert.equal(panel.available(), false)
})

test('收起后不再自动开：用户自己收起右栏以后，新的调用不开、页签的内容照样换；点「在右侧打开」以后恢复', () => {
  const { panel } = controller()
  const { sidebar, opened, user } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  assert.equal(opened.length, 1)
  assert.equal(panel.paused(S1), false, '自动打开过、用户没收起：没暂停')
  let notified = 0
  const unsubscribe = panel.subscribePaused(S1, () => { notified += 1 })
  user.collapse(S1)
  panel.pause(S1)
  assert.equal(panel.paused(S1), true)
  assert.equal(notified, 1)
  panel.pause(S1)
  assert.equal(notified, 1, '已经暂停着，不再通知')
  panel.report(S1, live('b', 200), true)
  panel.report(S1, live('b', 200, { phase: 'start', complete: true }), true)
  assert.equal(opened.length, 1, '暂停着：不开')
  assert.equal(sidebar.isExpanded(), false, '右栏还收着')
  assert.equal(panel.store.current(S1)?.callId, 'b', '页签的内容和标题照样换成新的一次')
  assert.equal(panel.show(S1, report('a', 100)), true, '点「在右侧打开」：打开')
  assert.equal(opened.length, 2)
  assert.equal(panel.paused(S1), false, '恢复')
  assert.equal(notified, 2)
  // 恢复以后，右栏不是被用户收起的时候（这里直接改假右栏、不报 pause），新的调用又照常自动开
  user.collapse(S1)
  panel.report(S1, live('c', 300), true)
  assert.equal(opened.length, 3, '恢复以后照常自动开')
  unsubscribe()
  panel.pause(S1)
  assert.equal(notified, 2, '退订以后不再通知')
})

test('关掉页签后不再自动开：关闭钩子暂停自动打开；「在右侧打开」恢复并重新开出页签', () => {
  const { panel } = controller()
  const { sidebar, opened, user } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  user.close(S1)
  assert.equal(panel.paused(S1), true, '关闭钩子：暂停')
  assert.deepEqual(sidebar.tabsIn(S1), [])
  panel.report(S1, live('b', 200), true)
  assert.equal(opened.length, 1, '暂停着：不重新开出页签')
  assert.equal(panel.show(S1, report('b', 200)), true)
  assert.equal(opened.length, 2)
  assert.equal(panel.paused(S1), false, '恢复')
  assert.deepEqual(sidebar.tabsIn(S1), [{ kind: PANEL_KIND }])
})

test('自己展开右栏、看到这个页签以后恢复；只是展开、选中的是别的页签时不恢复', () => {
  const { panel } = controller()
  const { sidebar, opened, user } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  user.collapse(S1)
  panel.pause(S1)
  user.expand(S1)
  assert.equal(panel.paused(S1), true, '展开了，但页签内容没被看见（选中的是别的页签）：还暂停着')
  const release = panel.seen(S1)
  assert.equal(panel.paused(S1), false, '页签内容正被看见：恢复')
  release()
  release()
  // 恢复以后，右栏不是被用户收起的时候（直接改假右栏），页签开着、右栏收着：照常打开（展开右栏、切到它）
  user.collapse(S1)
  panel.report(S1, live('b', 200), true)
  assert.equal(opened.length, 2, '恢复以后照常自动开')
})

test('从没开过的会话照常开：暂停按会话记，别的会话第一次调用照常自动开；刷新（新的一份）以后重新开始', () => {
  const { panel } = controller()
  const { sidebar, opened, user } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  user.collapse(S1)
  panel.pause(S1)
  sidebar.onScreen = S2
  assert.equal(panel.paused(S2), false, '别的会话没暂停')
  panel.report(S2, live('x', 100), true)
  assert.equal(opened.length, 2, 'S2 从没打开过：照常开')
  sidebar.onScreen = S1
  panel.report(S1, live('b', 200), true)
  assert.equal(opened.length, 2, 'S1 还暂停着')
  assert.equal(controller().panel.paused(S1), false, '暂停只在内存里：刷新以后是新的一份，没有暂停')
})

test('切到别的页签时不抢：右栏开着、页签不被看见，新的调用不调 openTab，只换页签的内容和标题', () => {
  const { panel } = controller()
  const { sidebar, opened } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  const release = panel.seen(S1)
  release()
  assert.equal(sidebar.isExpanded(), true)
  panel.report(S1, live('b', 200), true)
  assert.equal(opened.length, 1, '不调 openTab（它会切到这个页签）')
  assert.equal(panel.store.current(S1)?.callId, 'b', '内容和标题换成新的一次')
  assert.equal(panel.paused(S1), false, '切页签不算收起')
})

test('页签浮在右栏外面正被看见、右栏收着：不调 openTab（免得在右栏里再开一份）；不再被看见以后照常开', () => {
  const { panel } = controller()
  const { sidebar, opened, user } = fakeSidebar()
  panel.attach(sidebar)
  panel.report(S1, live('a', 100), true)
  const release = panel.seen(S1)
  user.collapse(S1)
  panel.report(S1, live('b', 200), true)
  assert.equal(opened.length, 1, '浮着的页签正被看见：不调 openTab')
  release()
  panel.report(S1, live('c', 300), true)
  assert.equal(opened.length, 2)
})

test('右栏在不在：到了、撤了都通知；撤的是旧的那个时不动；到了就登记关闭钩子，撤的时候撤掉', () => {
  const { panel } = controller()
  let notified = 0
  const unsubscribe = panel.subscribeAvailable(() => { notified += 1 })
  assert.equal(panel.available(), false)
  const one = fakeSidebar()
  const first = panel.attach(one.sidebar)
  assert.equal(panel.available(), true)
  assert.equal(one.closeHandlerRegistered(), true)
  const two = fakeSidebar()
  const second = panel.attach(two.sidebar)
  assert.equal(notified, 2)
  first()
  assert.equal(one.closeHandlerRegistered(), false, '撤的时候撤掉关闭钩子')
  assert.equal(panel.available(), true, '撤掉旧的不影响新的')
  assert.equal(two.closeHandlerRegistered(), true)
  assert.equal(notified, 2)
  second()
  assert.equal(panel.available(), false)
  assert.equal(notified, 3)
  unsubscribe()
  panel.attach(fakeSidebar().sidebar)
  assert.equal(notified, 3, '退订以后不再通知')
})
