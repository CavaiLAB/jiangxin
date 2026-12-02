/** 对话记录里的一条工具调用 → 发给界面的入参和结果。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { argumentsFromRaw, argumentsFromView, cancellationOf, deliveryOf, resultFromRecord, resultText, type ArgsView } from '../src/client/args.ts'

/** 模拟 DSH 的参数视图：字符串字段给已经写出来的前缀，别的字段写完了才给。 */
function view(fields: Record<string, { text?: string; value?: unknown }>): ArgsView {
  return {
    keys: () => Object.keys(fields),
    text: key => fields[key]?.text,
    value: key => fields[key]?.value,
  }
}

test('写入参的过程中：字符串给前缀，没写完的别的字段先不给', () => {
  assert.deepEqual(argumentsFromView(view({ elements: { text: '[{"type":"rect' }, count: {}, done: { value: true } })), { elements: '[{"type":"rect', done: true })
  assert.deepEqual(argumentsFromView(view({})), {})
})

test('完整入参：只认 JSON 对象', () => {
  assert.deepEqual(argumentsFromRaw('{"a":1}'), { a: 1 })
  for (const raw of ['', '  ', '[1]', 'null', '{bad', undefined, null]) assert.equal(argumentsFromRaw(raw), undefined, String(raw))
})

test('对话记录里的结果：只留文字块，isError 照留；退路提示下面的文字限长', () => {
  const record = { content: [{ type: 'text', text: '第一段' }, { type: 'image', data: 'xx' }, { type: 'text', text: '第二段' }], isError: false }
  assert.deepEqual(resultFromRecord(record), { content: [{ type: 'text', text: '第一段' }, { type: 'text', text: '第二段' }] })
  assert.deepEqual(resultFromRecord({ content: [], isError: true }), { content: [], isError: true })
  assert.equal(resultText(record), '第一段\n第二段')
  assert.equal(resultText({ content: [{ type: 'text', text: 'x'.repeat(10) }], isError: false }, 4), 'xxxx…')
  assert.equal(resultText(undefined), '')
})

test('取消、中断、没批准认得出来；工具自己的错误不算取消', () => {
  assert.equal(cancellationOf({ content: [], isError: true, error: { code: 'APPROVAL_REJECTED' } }), '用户拒绝了这次调用')
  assert.equal(cancellationOf({ content: [], isError: true, error: { code: 'APPROVAL_CANCELLED' } }), '审批被取消')
  assert.equal(cancellationOf({ content: [], isError: true, error: { code: 'Interrupted' } }), '调用被中断')
  assert.equal(cancellationOf({ content: [], isError: true, error: { code: 'ABORTED' } }), '调用被中断')
  assert.equal(cancellationOf({ content: [], isError: true, error: { code: 'ABORTED_BEFORE_DISPATCH' } }), '调用被中断')
  assert.equal(cancellationOf({ content: [], isError: true, error: { code: 'TOOL_FAILED' } }), undefined)
  assert.equal(cancellationOf({ content: [], isError: false, error: { code: 'APPROVAL_REJECTED' } }), undefined)
})

test('结果阶段发什么：取消发 tool-cancelled；别的错误（不管有没有码）发标成错误的文字；不是错误的才去取完整结果', () => {
  const text = [{ type: 'text', text: 'Error: x' }]
  assert.deepEqual(deliveryOf({ content: text, isError: true, error: { code: 'APPROVAL_REJECTED' } }), { kind: 'cancelled', reason: '用户拒绝了这次调用' })
  for (const error of [undefined, {}, { code: 'AUTO_REVIEW_DENIED' }, { code: 'AUTO_REVIEW_FAILED' }, { code: 'JX_MCP_APPS_TOOL_DENIED' }]) {
    assert.deepEqual(deliveryOf({ content: text, isError: true, error }), { kind: 'error', result: { content: [{ type: 'text', text: 'Error: x' }], isError: true } }, JSON.stringify(error))
  }
  assert.deepEqual(deliveryOf({ content: [{ type: 'text', text: 'ok' }], isError: false }), { kind: 'success' })
})
