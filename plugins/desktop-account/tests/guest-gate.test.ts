/// <reference lib="dom" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import { installGuestGate } from '../src/client/guest-gate.ts'

const { JSDOM }: { JSDOM: new (markup: string) => { window: Window & typeof globalThis } } = createRequire(import.meta.url)('jsdom')

function setup(get = async (): Promise<unknown> => ({ status: 'signedOut' }),
  observe?: (host: Window & typeof globalThis) => void, signInResult = async () => {}) {
  const { window } = new JSDOM(`
    <button id="new"><span>新对话</span></button><textarea></textarea><form></form>
    <div role="tab">工作空间</div><div style="cursor:pointer">智能体</div><p>说明</p>
    <div data-jx-account><button>登录</button></div>
    <div role="dialog" aria-label="预览版说明"><button>继续</button></div>
    <div role="dialog" aria-label="设置"><button>保存</button></div>`)
  let change: ((value: unknown) => void) | undefined
  let signIns = 0
  const shortcuts: Pick<ShortcutCatalogEntry, 'id' | 'binding' | 'aria'>[] = []
  observe?.(window)
  const dispose = installGuestGate(window, {
    get,
    subscribe: fn => { change = fn; return () => { change = undefined } },
    signIn: async () => { signIns++; await signInResult() },
    signOut: async () => {},
  }, () => '预览版说明', { getSnapshot: () => shortcuts })
  const send = (selector: string, type: string, init = {}) => {
    const ctor = type === 'keydown' ? window.KeyboardEvent : window.MouseEvent
    return window.document.querySelector(selector)!.dispatchEvent(new ctor(type, { cancelable: true, bubbles: true, ...init }))
  }
  return { send, shortcuts, signIns: () => signIns, change: (status: string) => change?.({ status }), dispose, window }
}

test('游客业务控件按下、点击、键盘激活和表单输入在捕获阶段被拦截，合成事件不会启动登录', async () => {
  const { send, signIns, window } = setup()
  await Promise.resolve()
  let actions = 0
  window.document.querySelector('#new')!.addEventListener('pointerdown', () => { actions++ })
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    assert.equal(send('#new span', type), false)
  }
  for (const selector of ['[role="tab"]', '[style]', '[aria-label="设置"] button']) assert.equal(send(selector, 'click'), false)
  for (const key of ['Enter', ' ']) assert.equal(send('#new', 'keydown', { key }), false)
  assert.equal(send('textarea', 'beforeinput'), false)
  assert.equal(send('form', 'submit'), false)
  assert.equal(actions, 0)
  assert.equal(signIns(), 0)
  window.close()
})

test('滚动、选字、右键和 Tab 可用，预览说明和账号行继续自行处理', async () => {
  const { send, window } = setup()
  await Promise.resolve()
  assert.equal(send('p', 'click'), true)
  assert.equal(send('#new', 'wheel'), true)
  assert.equal(send('#new', 'mousedown', { button: 2 }), true)
  for (const key of ['Tab', 'Escape', 'c']) assert.equal(send('#new', 'keydown', { key }), true)
  for (const selector of ['[data-jx-account] button', '[aria-label="预览版说明"] button']) assert.equal(send(selector, 'click'), true)
  assert.equal(window.dispatchEvent(new window.Event('click', { cancelable: true })), true)
  window.close()
})

test('账号广播优先于首次快照；已登录、无平台以及插件卸载后能正常操作', async () => {
  let resolve!: (value: unknown) => void
  const initial = new Promise<unknown>(done => { resolve = done })
  const { send, change, dispose, window } = setup(() => initial)
  assert.equal(send('#new', 'click'), false)
  change('signedIn')
  resolve({ status: 'signedOut' })
  await initial
  assert.equal(send('#new', 'click'), true)
  change('unconfigured')
  assert.equal(send('#new', 'click'), true)
  change('signingIn')
  assert.equal(send('#new', 'click'), false)
  change('signedOut')
  dispose()
  assert.equal(send('#new', 'click'), true)
  window.close()
})

test('桥暂不可用时继续允许本地浏览', async () => {
  const { window, send } = setup(() => Promise.reject(new Error('unavailable')))
  await Promise.resolve()
  assert.equal(send('#new', 'click'), true)
  window.close()
})

test('可信激活动作直接调用客户端登录，登录中仍拦截工作区但不会再弹一次', async (t) => {
  let capture!: EventListener
  const { window, signIns, change } = setup(undefined, host => {
    const add = host.addEventListener.bind(host)
    t.mock.method(host, 'addEventListener', (type: string, listener: EventListener, options: boolean) => {
      if (type === 'click') capture = listener
      add(type, listener, options)
    })
  }, async () => { throw new Error('窗口已切换') })
  await Promise.resolve()
  // DOM 的 dispatchEvent 固定生成合成事件。这里在捕获监听器入口送入可信事件，
  // 真实的用户激活和 IPC 完整路径另由 Electron 自检的 sendInputEvent 覆盖。
  const gesture = { type: 'click', target: window.document.querySelector('#new'), isTrusted: true,
    preventDefault() {}, stopImmediatePropagation() {} } as unknown as Event
  capture(gesture)
  assert.equal(signIns(), 1)
  change('signingIn')
  capture(gesture)
  assert.equal(signIns(), 1)
  window.close()
})

test('读取 DSH 实际启用的业务快捷键，包括新对话、设置及用户修改的绑定，保留复制和关闭窗口', async () => {
  const { send, shortcuts, window } = setup()
  await Promise.resolve()
  const add = (id: string, code: string, modifiers: ('control' | 'alt' | 'shift' | 'meta')[], enabled = true) =>
    shortcuts.push({ id: id as ShortcutCatalogEntry['id'], binding: { code, modifiers }, aria: enabled ? code : undefined })
  add('settings.open', 'Comma', ['alt', 'meta'])
  add('session.new', 'KeyN', ['control'])
  add('page.close', 'KeyW', ['meta'])
  add('custom.disabled', 'KeyB', ['control'], false)
  const press = (code: string, init: KeyboardEventInit) => send('p', 'keydown', { code, ...init })
  assert.equal(press('Comma', { metaKey: true, altKey: true }), false)
  assert.equal(send('[data-jx-account] button', 'keydown', { code: 'Comma', metaKey: true, altKey: true }), false)
  assert.equal(press('KeyN', { ctrlKey: true }), false)
  assert.equal(press('KeyN', { ctrlKey: true, shiftKey: true }), true)
  assert.equal(press('KeyW', { metaKey: true }), true)
  assert.equal(press('KeyC', { metaKey: true }), true)
  assert.equal(press('KeyB', { ctrlKey: true }), true)
  assert.equal(press('Comma', { metaKey: true, altKey: true, isComposing: true }), true)
  shortcuts.length = 0
  add('session.new', 'KeyJ', ['control', 'shift'])
  assert.equal(press('KeyN', { ctrlKey: true }), true)
  assert.equal(press('KeyJ', { ctrlKey: true, shiftKey: true }), false)
  window.close()
})
