/** 按 agent 收紧工具列表：串行、不叠两次、先收紧新的再撤销旧的；全局 guard 的判断。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DshAgent } from '../src/host/dsh-contracts.ts'
import { ModelToolGate, type AgentScope } from '../src/host/model-tools.ts'
import { collectLogs } from './helpers.ts'

interface Harness {
  gate: ModelToolGate
  agent: DshAgent
  events: string[]
  active: () => string[][]
  setHidden: (names: string[]) => void
  /** restrict 时同步再触发一次 tools/change（DSH 的 restrict 和撤销都会这样）。 */
  reentrant: { on: boolean }
  failNext: { on: boolean }
  scopes: number
}

function harness(): Harness {
  let hidden: string[] = []
  const events: string[] = []
  const active = new Set<string[]>()
  const reentrant = { on: false }
  const failNext = { on: false }
  const state = { scopes: 0 }
  let gate!: ModelToolGate
  const createScope = (): AgentScope => {
    state.scopes += 1
    return {
      restrict(deny: string[]) {
        if (failNext.on) {
          failNext.on = false
          throw new Error('tools.restrict() names unknown global tool')
        }
        const entry = [...deny]
        active.add(entry)
        events.push(`restrict ${deny.join(',')}`)
        if (reentrant.on) gate.reconcileAll()
        return () => {
          active.delete(entry)
          events.push(`release ${deny.join(',')}`)
          if (reentrant.on) gate.reconcileAll()
        }
      },
      dispose() { events.push('dispose') },
    }
  }
  gate = new ModelToolGate({
    hiddenToolNames: () => hidden,
    denial: name => (hidden.includes(name) ? `拒绝 ${name}` : undefined),
    createScope,
    logger: collectLogs(),
  })
  return {
    gate,
    agent: { id: 'agent-1' } as DshAgent,
    events,
    active: () => [...active],
    setHidden: names => { hidden = names },
    reentrant,
    failNext,
    get scopes() { return state.scopes },
  }
}

test('名单没变不重复收紧；名单变了先收紧新的、再撤销旧的', () => {
  const h = harness()
  h.setHidden(['mcp__t__b', 'mcp__t__a'])
  h.gate.addAgent(h.agent)
  h.gate.reconcileAll()
  h.gate.reconcileAll()
  assert.deepEqual(h.events, ['restrict mcp__t__a,mcp__t__b'])
  h.setHidden(['mcp__t__a'])
  h.gate.reconcileAll()
  assert.deepEqual(h.events.slice(1), ['restrict mcp__t__a', 'release mcp__t__a,mcp__t__b'])
  assert.deepEqual(h.active(), [['mcp__t__a']], '任何时刻同一个 agent 身上只剩一条收紧')
  assert.equal(h.scopes, 1, '一个 agent 一个作用域')
})

test('restrict 和撤销同步触发 tools/change（重入）：只记一个标记，不叠收紧、不死循环', () => {
  const h = harness()
  h.reentrant.on = true
  h.setHidden(['mcp__t__a'])
  h.gate.addAgent(h.agent)
  assert.equal(h.gate.restrictCount.get(h.agent), 1)
  h.setHidden(['mcp__t__a', 'mcp__t__b'])
  h.gate.reconcileAll()
  assert.equal(h.gate.restrictCount.get(h.agent), 2)
  assert.deepEqual(h.active(), [['mcp__t__a', 'mcp__t__b']])
  assert.deepEqual(h.gate.appliedFor(h.agent), ['mcp__t__a', 'mcp__t__b'])
})

test('名单空了就撤销；agent 没了撤销并释放作用域；restrict 失败时旧的收紧留着', () => {
  const h = harness()
  h.setHidden(['mcp__t__a'])
  h.gate.addAgent(h.agent)
  h.failNext.on = true
  h.setHidden(['mcp__t__a', 'mcp__t__gone'])
  h.gate.reconcileAll()
  assert.deepEqual(h.active(), [['mcp__t__a']], 'restrict 抛错时保留上一条')
  h.setHidden([])
  h.gate.reconcileAll()
  assert.deepEqual(h.active(), [])
  h.setHidden(['mcp__t__a'])
  h.gate.reconcileAll()
  h.gate.removeAgent(h.agent)
  assert.deepEqual(h.active(), [])
  assert.equal(h.events.at(-1), 'dispose')
})

test('全局 guard：名单里的工具一律拒绝，名单外的放行', () => {
  const h = harness()
  h.setHidden(['mcp__t__a'])
  assert.equal(h.gate.check('mcp__t__a'), '拒绝 mcp__t__a')
  assert.equal(h.gate.check('mcp__t__b'), undefined)
})
