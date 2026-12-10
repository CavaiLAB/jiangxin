import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../src/index.ts'
import { ContextInsightsEngine, dayKey, estimateTokens, foldSessionDetail, type SessionQueryFacade } from '../src/host/insightsEngine.ts'
import { INSIGHTS_API } from '../src/shared/protocol.ts'

test('上下文洞察引擎准确折叠单会话组成、逐请求时间线、文件与命令活动及父子编队树', async () => {
  const now = Date.UTC(2026, 11, 10, 4, 0, 0)
  assert.equal(dayKey(now), '2026-12-10')
  assert.ok(estimateTokens('分析上下文组成 context composition') > 5)

  const snap = {
    session: { id: 'root-session-1234', cwd: '/workspace/app', createdAt: now - 60_000 },
    events: [
      { seq: 1, type: 'session/title', time: now - 50_000, data: { title: '产线排程优化' } },
      { seq: 2, type: 'model/selection', time: now - 49_000, data: { contextWindow: 65536 } },
      { seq: 3, type: 'turn/start', time: now - 48_000 },
      { seq: 4, type: 'user/message', time: now - 47_000, data: { text: '请读取排程配置并执行校验脚本' } },
      { seq: 5, type: 'system/message', time: now - 46_000, data: { text: '注入工作区规则' } },
      { seq: 6, type: 'tool/call', time: now - 45_000, data: { name: 'skill', arguments: { name: 'motion-planning' } } },
      { seq: 7, type: 'tool/call', time: now - 44_000, data: { name: 'read_file', arguments: { path: 'src/schedule.ts' } } },
      { seq: 8, type: 'tool/result', time: now - 43_000, data: { output: 'export const shift = 1' } },
      { seq: 9, type: 'tool/call', time: now - 42_000, data: { name: 'edit_file', arguments: { path: 'src/schedule.ts', target: '1', replacement: '2\n3' } } },
      { seq: 10, type: 'command/run', time: now - 41_000, data: { command: 'pnpm test' } },
      { seq: 11, type: 'command/done', time: now - 39_000, data: { exitCode: 0 } },
      { seq: 12, type: 'assistant/message', time: now - 38_000, data: { text: '已完成排程配置更新与单测验证' } },
      { seq: 13, type: 'step/end', time: now - 37_000, data: { usage: { inputTokens: 12000, outputTokens: 800, cacheReadTokens: 6000 } } },
      { seq: 14, type: 'compaction/end', time: now - 36_000, data: {} },
      { seq: 15, type: 'subagent/descriptor', time: now - 35_000, data: {} },
      { seq: 16, type: 'step/end', time: now - 34_000, data: { usage: { inputTokens: 8000, outputTokens: 400, cacheReadTokens: 4000 } } },
      { seq: 17, type: 'turn/end', time: now - 30_000 },
    ],
  }

  const folded = foldSessionDetail(snap)
  assert.equal(folded.title, '产线排程优化')
  assert.equal(folded.turns, 1)
  assert.equal(folded.billedTokens, 21200)
  assert.equal(folded.cachedTokens, 10000)
  assert.equal(folded.timeline.length, 2)
  assert.equal(folded.files.length, 1)
  assert.equal(folded.files[0]?.reads, 1)
  assert.equal(folded.files[0]?.writes, 1)
  assert.equal(folded.commandRows.length, 1)
  assert.equal(folded.commandRows[0]?.program, 'pnpm')

  const subSnap = {
    session: { id: 'child-session-5678', cwd: '/workspace/app', parentId: 'root-session-1234', createdAt: now - 35_000 },
    events: [
      { seq: 1, type: 'turn/start', time: now - 35_000 },
      { seq: 2, type: 'step/end', time: now - 33_000, data: { usage: { inputTokens: 3000, outputTokens: 200 } } },
      { seq: 3, type: 'turn/end', time: now - 32_000 },
    ],
  }

  const query: SessionQueryFacade = {
    listSessions: async () => [
      { header: { id: 'root-session-1234', cwd: '/workspace/app' }, live: true },
      { header: { id: 'child-session-5678', cwd: '/workspace/app', parentId: 'root-session-1234' }, live: false },
    ],
    readSession: async id => (id === 'root-session-1234' ? snap : subSnap),
    readTitle: async id => (id === 'root-session-1234' ? { title: '产线排程优化' } : { title: '子代理核验' }),
    traceSession: async () => ({
      target: { header: { id: 'root-session-1234', cwd: '/workspace/app' }, live: true },
      ancestors: [],
      descendants: [
        {
          session: { header: { id: 'child-session-5678', cwd: '/workspace/app', parentId: 'root-session-1234' }, live: false },
          descendants: [],
        },
      ],
    }),
  }

  const engine = new ContextInsightsEngine()
  const overview = await engine.buildOverview(query, 30)
  assert.equal(overview.kpis.billedTokens, 24400)
  assert.equal(overview.kpis.sessionsCount, 2)
  assert.equal(overview.skills[0]?.name, 'motion-planning')

  const sessionDetail = await engine.buildSessionInsights(query, 'root-session-1234')
  assert.equal(sessionDetail.fleet.length, 2)
  assert.equal(sessionDetail.fleet[0]?.role, 'current')
  assert.equal(sessionDetail.fleet[1]?.role, 'subagent')

  // 验证宿主路由注册
  const routes = new Map<string, (req: Request) => Promise<Response>>()
  const fakeCtx = {
    effect: (fn: () => unknown) => { fn() },
    get: (k: string) => (k === 'sessionQuery' ? query : undefined),
    connection: {
      fetch: {
        register: (spec: { path: string; fetch: (req: Request) => Promise<Response> }) => {
          routes.set(spec.path, spec.fetch)
          return () => routes.delete(spec.path)
        },
      },
    },
  }
  apply(fakeCtx as never, { defaultPlacement: 'all', showOverviewPanel: true, showFleetTab: true, defaultRangeDays: 30 })
  const cfgResp = await routes.get(INSIGHTS_API.config)!(new Request('http://localhost' + INSIGHTS_API.config))
  assert.equal(cfgResp.status, 200)
  const ovResp = await routes.get(INSIGHTS_API.overview)!(new Request('http://localhost' + INSIGHTS_API.overview + '?days=7'))
  assert.equal(ovResp.status, 200)
  const sResp = await routes.get(INSIGHTS_API.session)!(new Request('http://localhost' + INSIGHTS_API.session))
  assert.equal(sResp.status, 200)

  // 验证真实 DSH V4 字符串化入参与分块消息数组
  const v4Folded = foldSessionDetail({
    session: { id: 'v4-real-1234', cwd: '/workspace/app', createdAt: now - 20_000 },
    events: [
      { seq: 1, type: 'request/context', time: now - 19_000, data: { contextWindow: 128000 } },
      { seq: 2, type: 'request/header', time: now - 18_500, data: { header: { tools: [{ name: 'read' }] } } },
      { seq: 3, type: 'system/message', time: now - 18_000, data: { message: { role: 'system', content: [{ type: 'text', text: 'rules' }] } } },
      { seq: 4, type: 'turn/start', time: now - 17_500 },
      { seq: 5, type: 'user/message', time: now - 17_000, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '读文件' }] } },
      { seq: 6, type: 'user/message', time: now - 16_800, data: { source: { kind: 'system' }, content: [{ type: 'text', text: '<system-reminder>ctx</system-reminder>' }] } },
      { seq: 7, type: 'tool/call', time: now - 16_000, data: { name: 'read', arguments: '{"file_path":"a.ts"}' } },
      { seq: 8, type: 'tool/call', time: now - 15_500, data: { name: 'grep', arguments: '{"Path":"a.ts"}' } },
      { seq: 9, type: 'tool/call', time: now - 15_000, data: { name: 'bash', arguments: '{"command":"git status"}' } },
      { seq: 10, type: 'tool/result', time: now - 14_500, data: { message: { content: [{ type: 'text', text: 'done' }] } } },
      { seq: 11, type: 'assistant/message', time: now - 14_000, data: { message: { content: [{ type: 'thinking', thinking: 'think' }, { type: 'text', text: '好' }] }, usage: { inputTokens: 3000, outputTokens: 100, cacheReadTokens: 500 } } },
      { seq: 12, type: 'step/end', time: now - 13_500, data: {} },
    ],
  })
  assert.equal(v4Folded.billedTokens, 3100)
  assert.equal(v4Folded.files[0]?.reads, 1)
  assert.equal(v4Folded.files[0]?.searches, 1)
})
