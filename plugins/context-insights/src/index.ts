import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import { ContextInsightsEngine, type SessionQueryFacade } from './host/insightsEngine.ts'
import { INSIGHTS_API, type ContextInsightsConfig, type ContextPlacement } from './shared/protocol.ts'

export const name = 'jx-context-insights'

export const inject = ['connection']

export type Config = ContextInsightsConfig

export const Config: z<Config> = z.object({
  defaultPlacement: z.union([
    z.const('all'),
    z.const('tab'),
    z.const('sidebar'),
    z.const('hidden'),
  ]).default('tab' as ContextPlacement),
  showOverviewPanel: z.boolean().default(false),
  showFleetTab: z.boolean().default(true),
  defaultRangeDays: z.number().step(1).min(1).max(365).default(30),
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx: Context, config: Config): void {
  const engine = new ContextInsightsEngine()
  const getQuery = () => (ctx as unknown as { get(k: string): unknown }).get('sessionQuery') as SessionQueryFacade | undefined

  ctx.effect(() => ctx.connection.fetch.register({
    path: INSIGHTS_API.config,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => json(config),
  }), 'jx-context-insights: config route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: INSIGHTS_API.overview,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost')
      const days = Number(url.searchParams.get('days') || config.defaultRangeDays)
      const res = await engine.buildOverview(getQuery(), days, request.signal)
      return json(res)
    },
  }), 'jx-context-insights: overview route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: INSIGHTS_API.session,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost')
      const sessionId = url.searchParams.get('sessionId') || undefined
      const res = await engine.buildSessionInsights(getQuery(), sessionId, request.signal)
      return json(res)
    },
  }), 'jx-context-insights: session route')
}
