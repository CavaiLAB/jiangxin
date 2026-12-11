import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { apply } from '../src/index.ts'
import {
  computeInitials, computeStreaks, estimateTextTokens, foldSessionSnapshot,
  toBusinessDay, UserProfileAggregator, type SessionQueryLike,
} from '../src/host/aggregator.ts'
import { foldContextSession, IntegratedContextInsights } from '../src/host/contextInsights.ts'
import { PROFILE_API } from '../src/shared/protocol.ts'

test('会话折叠准确提取 Token、任务最长耗时、连续天数、技能与热门插件及推理强度', () => {
  assert.equal(computeInitials('DAWNLEE'), 'DA')
  assert.equal(computeInitials('Dawn Lee'), 'DL')
  assert.equal(computeInitials(''), 'JX')
  assert.ok(estimateTextTokens('匠心工业智能体平台 hello world') >= 10)

  const t0 = Date.UTC(2026, 11, 8, 2, 0, 0)
  const t1 = t0 + 3_600_000 * 2 // 2 小时任务
  assert.equal(toBusinessDay(t0), '2026-12-08')

  const folded = foldSessionSnapshot({
    session: { id: 's-1', cwd: '/workspace/demo' },
    events: [
      { type: 'model/selection', time: t0, data: { model: 'deepseek-reasoner', reasoningEffort: 'xhigh' } },
      { type: 'turn/start', time: t0 },
      { type: 'user/message', time: t0 + 100, data: { text: '/a11y-debugging 检查页面' } },
      { type: 'tool/call', time: t0 + 500, data: { name: 'skill', arguments: { name: 'cloudflare' } } },
      { type: 'tool/call', time: t0 + 800, data: { name: 'mcp__github__list_pulls', arguments: {} } },
      { type: 'tool/call', time: t0 + 900, data: { name: 'mcp__figma__get_node', arguments: {} } },
      { type: 'tool/call', time: t0 + 950, data: { name: 'mcp__slack__post', arguments: {} } },
      { type: 'command/run', time: t0 + 1100, data: { command: 'git status' } },
      { type: 'step/end', time: t0 + 2000, data: { reasoningEffort: 'xhigh', usage: { totalTokens: 120_000 } } },
      { type: 'step/end', time: t0 + 4000, data: { reasoningEffort: 'low', usage: { prompt_tokens: 30_000, completion_tokens: 10_000 } } },
      { type: 'deliverables/presented', time: t0 + 5000, data: { items: [{ title: '产线驾驶舱', url: 'https://board.example/index.html' }] } },
      { type: 'turn/end', time: t1 },
    ],
  })

  assert.equal(folded.longestTurnMs, 7_200_000)
  assert.equal(folded.days.get('2026-12-08')?.tokens, 160_000)
  assert.equal(folded.skills.size, 2)
  assert.equal(folded.plugins.get('github')?.calls, 2)
  assert.equal(folded.plugins.get('figma')?.calls, 1)
  assert.equal(folded.plugins.get('slack')?.calls, 1)
  assert.equal(folded.plugins.get('terminal')?.calls, 1)
  assert.equal(folded.fastSteps, 1)
  assert.equal(folded.totalSteps, 2)
  assert.equal(folded.deliverables.length, 1)

  const streaks = computeStreaks(['2026-12-08', '2026-12-09', '2026-12-10'], '2026-12-10')
  assert.deepEqual(streaks, { longest: 3, current: 3 })
})

test('UserProfileAggregator 支持工作区网站发现、偏好持久化、平台权威账本合并及宿主路由响应', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jx-user-profile-'))
  try {
    const docsDir = join(dir, 'documents')
    mkdirSync(join(docsDir, 'portal-site'), { recursive: true })
    writeFileSync(join(docsDir, 'portal-site', 'index.html'), '<!doctype html><title>Portal</title>')

    const prevBase = process.env.JX_MODEL_BASE_URL
    process.env.JX_MODEL_BASE_URL = 'http://127.0.0.1:19999/api/models/v1'

    const mockFetch = (async () => new Response(JSON.stringify({
      displayName: 'DAWNLEE',
      handle: '@idadawn',
      year: 2026,
      availableYears: [2026],
      stats: {
        cumulativeTokens: 40_760_000_000,
        cumulativeCredits: 18500,
        peakDailyTokens: 1_260_000_000,
        longestTaskDurationMs: 43_140_000,
        longestStreakDays: 37,
        currentStreakDays: 37,
        fastModePercent: 28,
        topReasoningEffort: 'xhigh',
        topReasoningPercent: 54,
      },
      quota: {
        tierId: 'pro',
        tierName: '专业研发档',
        period: 'monthly',
        usedTokens: 200_000_000,
        tokenLimit: 300_000_000,
        remainingTokens: 100_000_000,
        usedCredits: 18000,
        creditLimit: 30000,
        remainingCredits: 12000,
        suspended: false,
      },
      heatmapDays: [{ day: '2026-12-10', tokens: 1_260_000_000, credits: 500, requests: 90 }],
    }), { status: 200 })) as unknown as typeof fetch

    const sessionQuery: SessionQueryLike = {
      listSessions: async () => [{ header: { id: 'sess-a' } }],
      readSession: async () => ({
        session: { id: 'sess-a' },
        events: [
          { type: 'tool/call', time: Date.now(), data: { name: 'skill', arguments: { name: 'agents-sdk' } } },
          { type: 'tool/call', time: Date.now(), data: { name: 'skill', arguments: { name: 'agents-sdk' } } },
        ],
      }),
    }

    const agg = new UserProfileAggregator({
      dshHome: dir,
      documentsDir: docsDir,
      config: { visibilityDefault: 'private', showQuotaCard: true, enableFeaturedWorks: true },
      fetchImpl: mockFetch,
    })

    const summary = await agg.buildSummary(sessionQuery, 2026)
    assert.equal(summary.source, 'platform+local')
    assert.equal(summary.identity.displayName, 'DAWNLEE')
    assert.equal(summary.hero.cumulativeTokens, 40_760_000_000)
    assert.equal(summary.insights.exploredSkillsCount, 1)
    assert.equal(summary.insights.totalSkillUses, 2)
    assert.equal(summary.featuredWorks.candidates.some(w => w.id === 'ws:portal-site'), true)

    agg.savePreferences({
      visibility: 'workspace',
      pinnedWorkIds: ['ws:portal-site'],
      customWork: { title: '数字孪生大屏', urlOrPath: 'https://twin.internal' },
    })
    const updated = await agg.buildSummary(sessionQuery, 2026)
    assert.equal(updated.identity.visibility, 'workspace')
    assert.equal(updated.featuredWorks.pinned.length, 2)

    // 验证 Cordis apply 宿主路由注册
    const routes = new Map<string, (req: Request) => Promise<Response>>()
    const prevHome = process.env.DSH_HOME
    process.env.DSH_HOME = dir
    process.env.JX_PLATFORM_PROFILE_FETCH = '0'
    const fakeCtx = {
      effect: (fn: () => unknown) => { fn() },
      get: (k: string) => (k === 'sessionQuery' ? sessionQuery : undefined),
      connection: {
        fetch: {
          register: (spec: { path: string; fetch: (req: Request) => Promise<Response> }) => {
            routes.set(spec.path, spec.fetch)
            return () => routes.delete(spec.path)
          },
        },
      },
    }
    apply(fakeCtx as never, { visibilityDefault: 'private', showQuotaCard: true, enableFeaturedWorks: true })
    const getResp = await routes.get(PROFILE_API.summary)!(new Request('http://localhost' + PROFILE_API.summary))
    assert.equal(getResp.status, 200)
    const badPost = await routes.get(PROFILE_API.preferences)!(new Request('http://localhost' + PROFILE_API.preferences, { method: 'POST', body: '{bad' }))
    assert.equal(badPost.status, 400)
    const okPost = await routes.get(PROFILE_API.preferences)!(new Request('http://localhost' + PROFILE_API.preferences, {
      method: 'POST',
      body: JSON.stringify({ displayName: 'Dawn' }),
    }))
    assert.equal(okPost.status, 200)

    const ctxOvResp = await routes.get(PROFILE_API.contextOverview)!(
      new Request('http://localhost' + PROFILE_API.contextOverview + '?days=30'),
    )
    assert.equal(ctxOvResp.status, 200)
    const ctxOvJson = await ctxOvResp.json() as { kpis: { sessionsCount: number }; sessions: { id: string }[] }
    assert.equal(ctxOvJson.kpis.sessionsCount, 1)
    assert.equal(ctxOvJson.sessions.length, 1)

    const ctxSessResp = await routes.get(PROFILE_API.contextSession)!(
      new Request('http://localhost' + PROFILE_API.contextSession + '?sessionId=' + encodeURIComponent(ctxOvJson.sessions[0]!.id)),
    )
    assert.equal(ctxSessResp.status, 200)
    const ctxSessJson = await ctxSessResp.json() as { timeline: unknown[]; fleet: unknown[] }
    assert.ok(ctxSessJson.timeline.length >= 1)
    assert.ok(ctxSessJson.fleet.length >= 1)

    // 验证本地积分历史折叠与平台积分历史拉取两条路径
    const localLedgerResp = await routes.get(PROFILE_API.creditsLedger)!(
      new Request('http://localhost' + PROFILE_API.creditsLedger + '?days=30&kind=all'),
    )
    assert.equal(localLedgerResp.status, 200)
    const localLedgerJson = await localLedgerResp.json() as { source: string; days: { items: { title: string; deltaCredits: number }[] }[] }
    assert.equal(localLedgerJson.source, 'local')
    assert.ok(localLedgerJson.days.length >= 1)
    assert.ok((localLedgerJson.days[0]?.items[0]?.deltaCredits ?? 0) <= 0)

    const platformAgg = new UserProfileAggregator({
      dshHome: dir,
      config: { visibilityDefault: 'private', showQuotaCard: true, enableFeaturedWorks: true },
      fetchImpl: (async () => new Response(JSON.stringify({
        today: '2026-12-11',
        balance: { tierName: '专业研发档', creditLimit: 38000, usedCycleCredits: 608, remainingCycleCredits: 37392 },
        days: [{
          day: '2026-12-11',
          netDeltaCredits: 7392,
          items: [
            { id: '1', entryKind: 'bonus_grant', sessionId: null, title: '专业研发档', subtitle: null, deltaCredits: 8000, deltaTokens: 0, requests: 0, turns: 0, toolCalls: 0, primaryModel: null, cacheHitPercent: 0, occurredAt: '2026-12-11T00:00:00Z' },
            { id: '2', entryKind: 'session_consume', sessionId: 's1', title: '梳理400kVA非晶铁芯工艺', subtitle: 'reasoner', deltaCredits: -608, deltaTokens: -608000, requests: 3, turns: 2, toolCalls: 4, primaryModel: 'reasoner', cacheHitPercent: 60, occurredAt: '2026-12-11T01:00:00Z' },
          ],
        }],
      }), { status: 200 })) as typeof fetch,
    })
    delete process.env.JX_PLATFORM_PROFILE_FETCH
    process.env.JX_MODEL_BASE_URL = 'http://127.0.0.1:9000/api/models/v1'
    const platLedger = await platformAgg.buildCreditsLedger(sessionQuery, 30, 'all', '')
    assert.equal(platLedger.source, 'platform')
    assert.equal(platLedger.balance?.tierName, '专业研发档')
    assert.equal(platLedger.days[0]?.items.length, 2)

    if (prevBase === undefined) delete process.env.JX_MODEL_BASE_URL
    else process.env.JX_MODEL_BASE_URL = prevBase
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    delete process.env.JX_PLATFORM_PROFILE_FETCH
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('IntegratedContextInsights 完整解析 DSH V4 分块消息、字符串入参、命令与父子编队树', async () => {
  const now = Date.now()
  const v4Snap = {
    session: { id: 'v4-main-session', cwd: '/workspace/app', createdAt: now - 30_000 },
    events: [
      { seq: 1, type: 'session/title', time: now - 29_000, data: { title: '排程检查', source: { kind: 'provider' } } },
      { seq: 2, type: 'request/context', time: now - 28_500, data: { contextWindow: 128_000 } },
      { seq: 3, type: 'request/header', time: now - 28_000, data: { header: { tools: [{ name: 'read' }, { name: 'edit' }] } } },
      { seq: 4, type: 'system/message', time: now - 27_500, data: { message: { role: 'system', content: [{ type: 'text', text: 'System rules' }] } } },
      { seq: 5, type: 'turn/start', time: now - 27_000 },
      { seq: 6, type: 'user/message', time: now - 26_500, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '检查并更新配置' }] } },
      { seq: 7, type: 'user/message', time: now - 26_000, data: { source: { kind: 'system' }, content: [{ type: 'text', text: '<system-reminder>runtime</system-reminder>' }] } },
      { seq: 8, type: 'tool/call', time: now - 25_000, data: { name: 'skill', arguments: '{"name":"k3s-ops"}' } },
      { seq: 9, type: 'tool/call', time: now - 24_500, data: { name: 'read', arguments: '{"file_path":"src/a.ts"}' } },
      { seq: 10, type: 'tool/call', time: now - 24_000, data: { name: 'edit', arguments: '{"file_path":"src/a.ts","target":"1","replacement":"2\\n3"}' } },
      { seq: 11, type: 'tool/call', time: now - 23_500, data: { name: 'grep', arguments: '{"path":"src/a.ts"}' } },
      { seq: 12, type: 'tool/call', time: now - 23_000, data: { name: 'bash', arguments: '{"command":"git status"}' } },
      { seq: 13, type: 'command/run', time: now - 22_500, data: { command: 'pnpm test' } },
      { seq: 14, type: 'command/done', time: now - 21_500, data: { exitCode: 0 } },
      { seq: 15, type: 'tool/result', time: now - 21_000, data: { message: { content: [{ type: 'text', text: 'ok result' }] } } },
      { seq: 16, type: 'assistant/message', time: now - 20_500, data: { message: { content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: '已完成修改' }] }, usage: { inputTokens: 6000, outputTokens: 300, cacheReadTokens: 2000 } } },
      { seq: 17, type: 'compaction/end', time: now - 20_200, data: {} },
      { seq: 18, type: 'step/end', time: now - 20_000, data: {} },
      { seq: 19, type: 'turn/end', time: now - 19_000 },
    ],
  }

  const folded = foldContextSession(v4Snap)
  assert.equal(folded.title, '排程检查')
  assert.equal(folded.billedTokens, 6300)
  assert.equal(folded.files.length, 1)
  assert.equal(folded.files[0]?.reads, 1)
  assert.equal(folded.files[0]?.writes, 1)
  assert.equal(folded.files[0]?.searches, 1)
  assert.equal(folded.commandRows.length, 2)

  const engine = new IntegratedContextInsights()
  const detail = await engine.buildSession({
    listSessions: async () => [{ header: { id: 'v4-main-session' }, live: true }],
    readSession: async () => v4Snap,
    readTitle: async () => ({ title: '排程检查' }),
    traceSession: async () => ({
      target: { header: { id: 'v4-main-session' }, live: true },
      ancestors: [{ header: { id: 'v4-root-parent' }, live: false }],
      descendants: [{ session: { header: { id: 'v4-child-sub' }, live: false }, descendants: [] }],
    }),
  }, 'v4-main-session')
  assert.equal(detail.fleet.length, 3)
  assert.equal(detail.fleet[0]?.role, 'root')
  assert.equal(detail.fleet[1]?.role, 'current')
  assert.equal(detail.fleet[2]?.role, 'subagent')
})
