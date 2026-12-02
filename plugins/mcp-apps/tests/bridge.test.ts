/** 消息桥（宿主这一侧）的状态机和消息表：每一行放行的和拒绝的都跑到。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deliveryOf, type RecordedResult } from '../src/client/args.ts'
import {
  AppBridge, BridgeCallError, DISPLAY_ONLY_MESSAGE, MAX_MESSAGES_PER_SECOND, NOT_READY_MESSAGE, type BridgeDeps, type JsonRpcMessage,
} from '../src/client/bridge.ts'
import { LATEST_PROTOCOL_VERSION, REJECTED_REQUESTS, emptyCsp } from '../src/shared/mcp-apps.ts'

function harness(overrides: Partial<BridgeDeps> = {}) {
  const posted: JsonRpcMessage[] = []
  const logs: Array<{ level: string; logger?: string; data: unknown }> = []
  const sizes: Array<{ width?: number; height?: number }> = []
  const timers: Array<{ fn: () => void; ms: number }> = []
  let now = 0
  const calls: Array<{ name: string; args: unknown }> = []
  const bridge = new AppBridge({
    post: message => { posted.push(message) },
    hostInfo: { name: 'jx-mcp-apps', version: '0.1.0' },
    csp: { ...emptyCsp(), resourceDomains: ['https://esm.sh'] },
    hostContext: () => ({ theme: 'light', displayMode: 'inline' }),
    callTool: async (name, args) => {
      calls.push({ name, args })
      return { content: [{ type: 'text', text: `called ${name}` }] }
    },
    readResource: async uri => ({ contents: [{ uri, text: 'x' }] }),
    log: entry => { logs.push(entry) },
    onSize: size => { sizes.push(size) },
    maxCallArgumentBytes: 1024,
    partialIntervalMs: 100,
    setTimer: (fn, ms) => {
      const entry = { fn, ms }
      timers.push(entry)
      return () => { timers.splice(timers.indexOf(entry), 1) }
    },
    now: () => now,
    ...overrides,
  })
  const flushTimers = (): void => {
    for (const timer of timers.splice(0)) timer.fn()
  }
  return { bridge, posted, logs, sizes, timers, calls, flushTimers, advance: (ms: number) => { now += ms } }
}

const request = (id: number | string, method: string, params?: unknown) => ({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })
const notification = (method: string, params?: unknown) => ({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })
const tick = () => new Promise(resolve => setImmediate(resolve))

async function initialized(h: ReturnType<typeof harness>, protocolVersion = LATEST_PROTOCOL_VERSION) {
  h.bridge.receive(request(1, 'ui/initialize', { protocolVersion, appInfo: { name: 'app', version: '1' }, appCapabilities: {} }))
  h.bridge.receive(notification('ui/notifications/initialized', {}))
  await tick()
}

/** 握手完成、产生界面的那次调用也有了结果（界面这时才能代调工具、读资源）。 */
async function withResult(h: ReturnType<typeof harness>) {
  await initialized(h)
  h.bridge.setToolInput({})
  h.bridge.setToolResult({ content: [] })
}

test('握手以前宿主不发任何东西；只认 initialize 和 ping，别的请求一律拒绝', async () => {
  const h = harness()
  h.bridge.setToolInputPartial({ a: 'x' })
  h.bridge.setToolInput({ a: 'xy' })
  h.bridge.setToolResult({ content: [] })
  h.bridge.setHostContext({ theme: 'dark' })
  assert.deepEqual(h.posted, [])
  h.bridge.receive(request(1, 'ping'))
  h.bridge.receive(request(2, 'tools/call', { name: 'x' }))
  await tick()
  assert.deepEqual(h.posted, [
    { jsonrpc: '2.0', id: 1, result: {} },
    { jsonrpc: '2.0', id: 2, error: { code: -32000, message: '界面还没有完成初始化' } },
  ])
})

test('initialize：认 2026-01-26 和 2025-11-21，别的版本回最新的；能力只声明真支持的', async () => {
  for (const [requested, expected] of [['2025-11-21', '2025-11-21'], ['2026-01-26', '2026-01-26'], ['1999-01-01', LATEST_PROTOCOL_VERSION]]) {
    const seen: unknown[] = []
    const h = harness({ onInitialized: info => { seen.push(info) } })
    h.bridge.receive(request('init', 'ui/initialize', { protocolVersion: requested, appInfo: { name: 'app', version: '1' } }))
    const reply = h.posted[0] as { result: Record<string, unknown> }
    assert.equal(reply.result.protocolVersion, expected)
    assert.deepEqual(reply.result.hostCapabilities, {
      serverTools: {}, serverResources: {}, logging: {},
      sandbox: { permissions: {}, csp: { ...emptyCsp(), resourceDomains: ['https://esm.sh'] } },
    })
    assert.deepEqual(reply.result.hostInfo, { name: 'jx-mcp-apps', version: '0.1.0' })
    assert.deepEqual(reply.result.hostContext, { theme: 'light', displayMode: 'inline' })
    assert.deepEqual(seen, [{ protocolVersion: expected, requested, appInfo: { name: 'app', version: '1' } }])
    assert.equal(h.bridge.phase, 'initializing')
    h.bridge.receive(request('again', 'ui/initialize', { protocolVersion: requested }))
    assert.deepEqual(h.posted[1], { jsonrpc: '2.0', id: 'again', error: { code: -32000, message: '已经初始化过了' } })
  }
})

test('握手完成以后按顺序补发：上下文变化、部分入参、完整入参、结果', async () => {
  const h = harness()
  h.bridge.receive(request(1, 'ui/initialize', { protocolVersion: LATEST_PROTOCOL_VERSION }))
  h.bridge.setHostContext({ theme: 'dark' })
  h.bridge.setToolInputPartial({ text: 'he' })
  h.bridge.receive(notification('ui/notifications/initialized', {}))
  h.bridge.setToolInput({ text: 'hello' })
  h.bridge.setToolResult({ content: [{ type: 'text', text: 'ok' }], structuredContent: { k: 1 } })
  assert.deepEqual(h.posted.slice(1).map(message => [message.method, message.params]), [
    ['ui/notifications/host-context-changed', { theme: 'dark' }],
    ['ui/notifications/tool-input-partial', { arguments: { text: 'he' } }],
    ['ui/notifications/tool-input', { arguments: { text: 'hello' } }],
    ['ui/notifications/tool-result', { content: [{ type: 'text', text: 'ok' }], structuredContent: { k: 1 } }],
  ])
})

test('部分入参限频、相同的不重发；完整入参只发一次，之后不再发部分入参', async () => {
  const h = harness()
  await initialized(h)
  h.bridge.setToolInputPartial({ text: 'a' })
  h.bridge.setToolInputPartial({ text: 'ab' })
  h.bridge.setToolInputPartial({ text: 'abc' })
  assert.equal(h.posted.filter(message => message.method === 'ui/notifications/tool-input-partial').length, 1)
  assert.equal(h.timers.length, 1)
  h.advance(100)
  h.flushTimers()
  const partials = h.posted.filter(message => message.method === 'ui/notifications/tool-input-partial').map(message => message.params)
  assert.deepEqual(partials, [{ arguments: { text: 'a' } }, { arguments: { text: 'abc' } }])
  h.advance(100)
  h.bridge.setToolInputPartial({ text: 'abc' })
  assert.equal(h.posted.filter(message => message.method === 'ui/notifications/tool-input-partial').length, 2, '相同的不重发')
  h.bridge.setToolInput({ text: 'abcd' })
  h.bridge.setToolInput({ text: 'other' })
  h.advance(1000)
  h.bridge.setToolInputPartial({ text: 'abcde' })
  h.flushTimers()
  const inputs = h.posted.filter(message => message.method === 'ui/notifications/tool-input')
  assert.deepEqual(inputs.map(message => message.params), [{ arguments: { text: 'abcd' } }])
  assert.equal(h.posted.at(-1)?.method, 'ui/notifications/tool-input')
})

test('结果和取消二选一、只发一次；结果要等完整入参发过以后', async () => {
  const h = harness()
  await initialized(h)
  h.bridge.setToolResult({ content: [{ type: 'text', text: 'r' }] })
  assert.equal(h.posted.some(message => message.method === 'ui/notifications/tool-result'), false)
  h.bridge.setToolInput({})
  h.bridge.setToolResult({ content: [{ type: 'text', text: 'second' }] })
  h.bridge.setToolCancelled('不该发')
  assert.deepEqual(h.posted.slice(1).map(message => message.method), ['ui/notifications/tool-input', 'ui/notifications/tool-result'])
  const cancelled = harness()
  await initialized(cancelled)
  cancelled.bridge.setToolCancelled('用户拒绝了这次调用')
  cancelled.bridge.setToolResult({ content: [] })
  assert.deepEqual(cancelled.posted.slice(1).map(message => [message.method, message.params]), [['ui/notifications/tool-cancelled', { reason: '用户拒绝了这次调用' }]])
})

test('tools/call 和 resources/read 转给宿主一半；参数不对、太大、同时太多都拒绝；错误不带内部细节', async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const h = harness({
    callTool: async name => {
      if (name === 'slow') await gate
      if (name === 'denied') throw new BridgeCallError('这个工具不让界面调用')
      if (name === 'broken') throw new Error('内部细节 /srv/secret')
      return { content: [{ type: 'text', text: name }] }
    },
  })
  await withResult(h)
  const start = h.posted.length
  h.bridge.receive(request(10, 'tools/call', { name: 'echo', arguments: { a: 1 } }))
  h.bridge.receive(request(11, 'tools/call', { arguments: {} }))
  h.bridge.receive(request(12, 'tools/call', { name: 'echo', arguments: [1] }))
  h.bridge.receive(request(13, 'tools/call', { name: 'echo', arguments: { text: 'x'.repeat(2000) } }))
  h.bridge.receive(request(14, 'tools/call', { name: 'denied' }))
  h.bridge.receive(request(15, 'tools/call', { name: 'broken' }))
  h.bridge.receive(request(16, 'resources/read', { uri: 'ui://a' }))
  h.bridge.receive(request(17, 'resources/read', {}))
  await tick()
  const byId = new Map(h.posted.slice(start).map(message => [message.id, message]))
  assert.deepEqual(byId.get(10)?.result, { content: [{ type: 'text', text: 'echo' }] })
  assert.equal(byId.get(11)?.error?.code, -32602)
  assert.equal(byId.get(12)?.error?.code, -32602)
  assert.deepEqual(byId.get(13)?.error, { code: -32000, message: '参数太大' })
  assert.deepEqual(byId.get(14)?.error, { code: -32000, message: '这个工具不让界面调用' })
  assert.deepEqual(byId.get(15)?.error, { code: -32000, message: '调用失败' })
  assert.deepEqual(byId.get(16)?.result, { contents: [{ uri: 'ui://a', text: 'x' }] })
  assert.equal(byId.get(17)?.error?.code, -32602)
  for (const id of [20, 21, 22, 23]) h.bridge.receive(request(id, 'tools/call', { name: 'slow' }))
  h.bridge.receive(request(24, 'tools/call', { name: 'echo' }))
  await tick()
  assert.deepEqual(h.posted.find(message => message.id === 24)?.error, { code: -32000, message: '同时进行的调用太多' })
  release()
  await tick()
  assert.equal(h.posted.filter(message => [20, 21, 22, 23].includes(message.id as number) && message.result !== undefined).length, 4)
})

test('审批：模型还在写入参、在等审批时不放行；被拒、取消时不放行；有了结果才放行；显示照旧', async () => {
  // 审批中：入参照样给，tools/call 和 resources/read 一律 -32000
  const pending = harness()
  await initialized(pending)
  pending.bridge.setToolInputPartial({ text: 'he' })
  pending.bridge.setToolInput({ text: 'hello' })
  pending.bridge.receive(request('c1', 'tools/call', { name: 'echo', arguments: {} }))
  pending.bridge.receive(request('r1', 'resources/read', { uri: 'ui://a' }))
  await tick()
  assert.deepEqual(pending.posted.find(message => message.id === 'c1')?.error, { code: -32000, message: NOT_READY_MESSAGE })
  assert.deepEqual(pending.posted.find(message => message.id === 'r1')?.error, { code: -32000, message: NOT_READY_MESSAGE })
  assert.ok(pending.posted.some(message => message.method === 'ui/notifications/tool-input'), '入参照样发')
  assert.equal(pending.calls.length, 0)
  // 被拒：tool-cancelled 照发，之后还是不放行
  const rejected = harness()
  await initialized(rejected)
  rejected.bridge.setToolInput({ text: 'hello' })
  rejected.bridge.setToolCancelled('用户拒绝了这次调用')
  rejected.bridge.receive(request('c2', 'tools/call', { name: 'echo', arguments: {} }))
  rejected.bridge.receive(request('r2', 'resources/read', { uri: 'ui://a' }))
  await tick()
  assert.deepEqual(rejected.posted.find(message => message.id === 'c2')?.error, { code: -32000, message: NOT_READY_MESSAGE })
  assert.deepEqual(rejected.posted.find(message => message.id === 'r2')?.error, { code: -32000, message: NOT_READY_MESSAGE })
  assert.equal(rejected.calls.length, 0)
  // 通过：有了结果以后放行
  const approved = harness()
  await initialized(approved)
  approved.bridge.setToolInput({ text: 'hello' })
  approved.bridge.receive(request('early', 'tools/call', { name: 'echo', arguments: {} }))
  approved.bridge.setToolResult({ content: [{ type: 'text', text: 'ok' }] })
  approved.bridge.receive(request('c3', 'tools/call', { name: 'echo', arguments: {} }))
  approved.bridge.receive(request('r3', 'resources/read', { uri: 'ui://a' }))
  await tick()
  assert.deepEqual(approved.posted.find(message => message.id === 'early')?.error, { code: -32000, message: NOT_READY_MESSAGE })
  assert.deepEqual(approved.posted.find(message => message.id === 'c3')?.result, { content: [{ type: 'text', text: 'called echo' }] })
  assert.deepEqual(approved.posted.find(message => message.id === 'r3')?.result, { contents: [{ uri: 'ui://a', text: 'x' }] })
  assert.deepEqual(approved.calls, [{ name: 'echo', args: {} }])
})

/** 按 AppView 的做法把对话记录交给消息桥：取消发 tool-cancelled，别的错误发文字结果，不是错误的发结果。 */
function deliver(h: ReturnType<typeof harness>, record: RecordedResult): void {
  const delivery = deliveryOf(record)
  if (delivery.kind === 'cancelled') h.bridge.setToolCancelled(delivery.reason)
  else if (delivery.kind === 'error') h.bridge.setToolResult(delivery.result)
  else h.bridge.setToolResult({ content: [{ type: 'text', text: 'ok' }], structuredContent: { ok: true } })
}

test('结果是错误的调用：不管有没有错误码、是什么码，界面都不能代调工具、读资源；结果照样发；正常结果才放行', async () => {
  const text = (value: string) => [{ type: 'text', text: value }]
  const cases: Array<[string, RecordedResult, 'allowed' | 'error' | 'cancelled']> = [
    ['没有错误码的拒绝（guard 只给一句话）', { content: text('Error: 不让调'), isError: true }, 'error'],
    ['这个插件的 guard', { content: text('Error: 只给界面'), isError: true, error: { code: 'JX_MCP_APPS_TOOL_DENIED' } }, 'error'],
    ['自动审查拒绝', { content: text('Error: 审查没过'), isError: true, error: { code: 'AUTO_REVIEW_DENIED' } }, 'error'],
    ['自动审查出错', { content: text('Error: 审查失败'), isError: true, error: { code: 'AUTO_REVIEW_FAILED' } }, 'error'],
    ['工具自己报错', { content: text('Error: 画不出来'), isError: true, error: {} }, 'error'],
    ['用户拒绝', { content: text('Error: 拒绝'), isError: true, error: { code: 'APPROVAL_REJECTED' } }, 'cancelled'],
    ['正常结果', { content: text('ok'), isError: false }, 'allowed'],
  ]
  for (const [label, record, expected] of cases) {
    const h = harness()
    await initialized(h)
    h.bridge.setToolInput({ text: 'hello' })
    deliver(h, record)
    h.bridge.receive(request('c', 'tools/call', { name: 'echo', arguments: {} }))
    h.bridge.receive(request('r', 'resources/read', { uri: 'ui://a' }))
    await tick()
    const result = h.posted.find(message => message.method === 'ui/notifications/tool-result')
    const cancelled = h.posted.find(message => message.method === 'ui/notifications/tool-cancelled')
    if (expected === 'allowed') {
      assert.deepEqual(h.posted.find(message => message.id === 'c')?.result, { content: [{ type: 'text', text: 'called echo' }] }, label)
      assert.ok(h.posted.find(message => message.id === 'r')?.result, label)
      assert.equal(h.calls.length, 1, label)
      assert.ok(result !== undefined, label)
      continue
    }
    assert.deepEqual(h.posted.find(message => message.id === 'c')?.error, { code: -32000, message: NOT_READY_MESSAGE }, label)
    assert.deepEqual(h.posted.find(message => message.id === 'r')?.error, { code: -32000, message: NOT_READY_MESSAGE }, label)
    assert.equal(h.calls.length, 0, label)
    if (expected === 'cancelled') {
      assert.ok(cancelled !== undefined && result === undefined, `${label}：发 tool-cancelled`)
    } else {
      assert.ok(result !== undefined && cancelled === undefined, `${label}：结果照样发`)
      assert.equal((result.params as { isError?: boolean }).isError, true, `${label}：标成错误`)
    }
  }
})

test('实际生效的 CSP 里放开了 frame 域名：只能显示——握手不声明代调能力，代调工具、读资源一律拒，入参和结果照发', async () => {
  const framed = harness({ csp: { ...emptyCsp(), resourceDomains: ['https://esm.sh'], frameDomains: ['https://frames.test'] } })
  assert.equal(framed.bridge.displayOnly, true)
  await initialized(framed)
  const capabilities = (framed.posted[0] as { result: { hostCapabilities: Record<string, unknown> } }).result.hostCapabilities
  assert.deepEqual(Object.keys(capabilities).sort(), ['logging', 'sandbox'])
  framed.bridge.setToolInput({ text: 'hello' })
  framed.bridge.setToolResult({ content: [{ type: 'text', text: 'ok' }] })
  framed.bridge.receive(request('c', 'tools/call', { name: 'echo', arguments: {} }))
  framed.bridge.receive(request('r', 'resources/read', { uri: 'ui://a' }))
  await tick()
  assert.deepEqual(framed.posted.find(message => message.id === 'c')?.error, { code: -32000, message: DISPLAY_ONLY_MESSAGE })
  assert.deepEqual(framed.posted.find(message => message.id === 'r')?.error, { code: -32000, message: DISPLAY_ONLY_MESSAGE })
  assert.equal(framed.calls.length, 0)
  assert.ok(framed.posted.some(message => message.method === 'ui/notifications/tool-input'), '入参照发')
  assert.ok(framed.posted.some(message => message.method === 'ui/notifications/tool-result'), '结果照发')
  // 没放开 frame 域名（只放开资源）：照常声明、照常放行
  const normal = harness()
  assert.equal(normal.bridge.displayOnly, false)
  await withResult(normal)
  const normalCapabilities = (normal.posted[0] as { result: { hostCapabilities: Record<string, unknown> } }).result.hostCapabilities
  assert.deepEqual(Object.keys(normalCapabilities).sort(), ['logging', 'sandbox', 'serverResources', 'serverTools'])
  normal.bridge.receive(request('c', 'tools/call', { name: 'echo', arguments: {} }))
  await tick()
  assert.ok(normal.posted.find(message => message.id === 'c')?.result)
})

test('入参：先查并发上限再序列化；循环引用、BigInt 回参数不对，不会变成未处理的拒绝', async () => {
  const unhandled: unknown[] = []
  const onUnhandled = (error: unknown): void => { unhandled.push(error) }
  process.on('unhandledRejection', onUnhandled)
  try {
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const h = harness({ callTool: async name => { if (name === 'slow') await gate; return { content: [] } } })
    await withResult(h)
    const cyclic: Record<string, unknown> = { a: 1 }
    cyclic.self = cyclic
    h.bridge.receive(request('cyclic', 'tools/call', { name: 'echo', arguments: cyclic }))
    h.bridge.receive(request('bigint', 'tools/call', { name: 'echo', arguments: { n: 10n } }))
    for (const id of ['s1', 's2', 's3', 's4']) h.bridge.receive(request(id, 'tools/call', { name: 'slow', arguments: {} }))
    let serialized = 0
    h.bridge.receive(request('busy', 'tools/call', { name: 'echo', arguments: { big: { toJSON() { serialized += 1; return 'x' } } } }))
    await tick()
    assert.deepEqual(h.posted.find(message => message.id === 'cyclic')?.error, { code: -32602, message: '参数不能序列化成 JSON' })
    assert.deepEqual(h.posted.find(message => message.id === 'bigint')?.error, { code: -32602, message: '参数不能序列化成 JSON' })
    assert.deepEqual(h.posted.find(message => message.id === 'busy')?.error, { code: -32000, message: '同时进行的调用太多' })
    assert.equal(serialized, 0, '并发满了就不再序列化入参')
    release()
    await tick()
    await new Promise(resolve => setTimeout(resolve, 10))
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('总的限流：每个框每秒最多处理固定条数，超出的丢掉；下一秒记一笔丢了几条', async () => {
  const h = harness()
  await initialized(h)
  const start = h.posted.length
  for (let i = 0; i < MAX_MESSAGES_PER_SECOND + 50; i += 1) h.bridge.receive(request(`p${i}`, 'ping'))
  await tick()
  // 握手的两条也算在这一秒里
  assert.equal(h.posted.length - start, MAX_MESSAGES_PER_SECOND - 2)
  assert.equal(h.logs.length, 0)
  h.advance(1000)
  h.bridge.receive(request('after', 'ping'))
  await tick()
  assert.deepEqual(h.posted.at(-1), { jsonrpc: '2.0', id: 'after', result: {} })
  assert.match(String(h.logs.at(-1)?.data), new RegExp(`超过 ${MAX_MESSAGES_PER_SECOND} 条，丢掉了 52 条`))
})

test('显示方式回当前的 inline；认得但不支持的回 -32000，不认识的回 -32601', async () => {
  const h = harness()
  await initialized(h)
  h.bridge.receive(request('mode', 'ui/request-display-mode', { mode: 'fullscreen' }))
  REJECTED_REQUESTS.forEach((method, index) => h.bridge.receive(request(`r${index}`, method, {})))
  h.bridge.receive(request('unknown', 'sampling/createMessage', {}))
  await tick()
  assert.deepEqual(h.posted.find(message => message.id === 'mode')?.result, { mode: 'inline' })
  REJECTED_REQUESTS.forEach((method, index) => {
    assert.deepEqual(h.posted.find(message => message.id === `r${index}`)?.error, { code: -32000, message: '宿主不支持这个请求' }, method)
  })
  assert.deepEqual(h.posted.find(message => message.id === 'unknown')?.error, { code: -32601, message: '没有这个方法' })
  for (const method of ['ui/message', 'ui/update-model-context', 'ui/open-link', 'ui/download-file']) assert.ok(REJECTED_REQUESTS.includes(method), method)
})

test('notifications/message 只记日志：限流、限长；尺寸只认非负数；别的通知不处理', async () => {
  const h = harness()
  h.bridge.receive(notification('notifications/message', { level: 'info', data: '握手以前的不记' }))
  await initialized(h)
  for (let i = 0; i < 12; i += 1) h.bridge.receive(notification('notifications/message', { level: 'info', logger: 'app', data: `line ${i}` }))
  assert.equal(h.logs.length, 10)
  h.advance(10_000)
  h.bridge.receive(notification('notifications/message', { level: 'warning', data: { long: 'x'.repeat(3000) } }))
  const last = h.logs.at(-1)
  assert.equal(last?.level, 'warning')
  assert.match(String(last?.data), /…（此前丢掉 2 条）$/)
  h.bridge.receive(notification('ui/notifications/size-changed', { width: 300, height: 200 }))
  h.bridge.receive(notification('ui/notifications/size-changed', { width: -1, height: Number.NaN }))
  h.bridge.receive(notification('ui/notifications/size-changed', { height: 50 }))
  assert.deepEqual(h.sizes, [{ width: 300, height: 200 }, { height: 50 }])
  const before = h.posted.length
  h.bridge.receive(notification('ui/notifications/request-teardown', {}))
  h.bridge.receive(notification('ui/notifications/whatever', {}))
  h.bridge.receive({ jsonrpc: '1.0', id: 99, method: 'ping' })
  h.bridge.receive([request(98, 'ping')])
  h.bridge.receive('not an object')
  await tick()
  assert.equal(h.posted.length, before, '通知不回，格式不对的消息不理')
})

test('卸载前发 ui/resource-teardown，之后不再发；框被导航走（kill）以后不发也不收', async () => {
  const h = harness()
  await initialized(h)
  h.bridge.teardown()
  assert.deepEqual(h.posted.at(-1), { jsonrpc: '2.0', id: 'host-1', method: 'ui/resource-teardown', params: {} })
  const count = h.posted.length
  h.bridge.setToolInput({})
  h.bridge.receive(request(5, 'ping'))
  await tick()
  assert.equal(h.posted.length, count)

  const killed = harness()
  await initialized(killed)
  killed.bridge.kill()
  killed.bridge.teardown()
  killed.bridge.setToolInput({ a: 1 })
  killed.bridge.receive(request(6, 'ping'))
  killed.bridge.receive(request(7, 'tools/call', { name: 'echo' }))
  await tick()
  assert.equal(killed.posted.length, 1, '只有握手的回复')
  assert.equal(killed.calls.length, 0)
  assert.equal(killed.bridge.phase, 'dead')
})
