/** 交接记录的校验和存取（宿主一半里不依赖 DSH 的那部分）。用 Node 自带的测试框架跑：pnpm run test。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHandoverStore, InvalidHandoverError, parseNewHandover, SAMPLE_HANDOVERS } from '../src/host/store.ts'
import { API, LIMIT } from '../src/shared/protocol.ts'

test('接口地址在 /api 下面，每一段都符合 DSH 对精确路由路径的要求', () => {
  for (const path of Object.values(API)) {
    assert.ok(path.startsWith('/api/'), path)
    for (const segment of path.slice('/api/'.length).split('/')) assert.match(segment, /^[A-Za-z0-9_$.-]+$/)
  }
})

test('新记录：去掉首尾空白；缺字段、班次不认识、太长都不收', () => {
  assert.deepEqual(
    parseNewHandover({ shift: 'night', handoverBy: ' 王五 ', content: ' 空压机压力偏低 ' }),
    { shift: 'night', handoverBy: '王五', content: '空压机压力偏低' },
  )
  for (const bad of [
    null,
    [],
    { shift: 'noon', handoverBy: '王五', content: '事项' },
    { shift: 'night', handoverBy: '  ', content: '事项' },
    { shift: 'night', handoverBy: '王五' },
    { shift: 'night', handoverBy: '王五', content: '字'.repeat(LIMIT.content + 1) },
  ]) {
    assert.throws(() => parseNewHandover(bad), InvalidHandoverError, JSON.stringify(bad))
  }
})

test('新增的记录排在最前面，超过上限丢掉最早的；列出来的是副本', () => {
  const store = createHandoverStore({ maxItems: 3, now: () => new Date('2026-12-02T00:00:00.000Z') })
  assert.deepEqual(store.list().map(item => item.id), SAMPLE_HANDOVERS.map(item => item.id))

  const added = store.add({ shift: 'morning', handoverBy: '张三', content: '交接一下' })
  assert.equal(added.createdAt, '2026-12-02T00:00:00.000Z')
  const ids = store.list().map(item => item.id)
  assert.deepEqual(ids, [added.id, 'sample-3', 'sample-2'])

  store.list()[0]!.content = '改了副本'
  assert.equal(store.list()[0]!.content, '交接一下')
})
