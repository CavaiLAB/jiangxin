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

    if (prevBase === undefined) delete process.env.JX_MODEL_BASE_URL
    else process.env.JX_MODEL_BASE_URL = prevBase
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    delete process.env.JX_PLATFORM_PROFILE_FETCH
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
