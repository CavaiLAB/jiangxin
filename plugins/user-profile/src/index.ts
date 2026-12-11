import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import { UserProfileAggregator, type SessionQueryLike } from './host/aggregator.ts'
import { IntegratedContextInsights, type ExtendedSessionQueryLike } from './host/contextInsights.ts'
import { PROFILE_API, type ProfilePreferencesPatch, type ProfileVisibility } from './shared/protocol.ts'

export const name = 'jx-user-profile'

export const inject = ['connection']

export interface Config {
  visibilityDefault: ProfileVisibility
  showQuotaCard: boolean
  enableFeaturedWorks: boolean
}

export const Config: z<Config> = z.object({
  visibilityDefault: z.union([z.const('private'), z.const('workspace')]).default('private'),
  showQuotaCard: z.boolean().default(true),
  enableFeaturedWorks: z.boolean().default(true),
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx: Context, config: Config): void {
  const aggregator = new UserProfileAggregator({ config })
  const contextInsights = new IntegratedContextInsights()

  ctx.effect(() => ctx.connection.fetch.register({
    path: PROFILE_API.summary,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost')
      const yearParam = url.searchParams.get('year')
      const year = yearParam ? Number(yearParam) : undefined
      const sessionQuery = (ctx as unknown as { get(key: string): unknown }).get('sessionQuery') as SessionQueryLike | undefined
      const summary = await aggregator.buildSummary(sessionQuery, year, request.signal)
      return json(summary)
    },
  }), 'jx-user-profile: summary route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: PROFILE_API.preferences,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      let patch: ProfilePreferencesPatch
      try {
        const text = await request.text()
        patch = text ? (JSON.parse(text) as ProfilePreferencesPatch) : {}
      } catch {
        return json({ error: { code: 'INVALID_JSON', message: '请求体不是合法的 JSON' } }, 400)
      }
      aggregator.savePreferences(patch)
      const sessionQuery = (ctx as unknown as { get(key: string): unknown }).get('sessionQuery') as SessionQueryLike | undefined
      const summary = await aggregator.buildSummary(sessionQuery, undefined, request.signal)
      return json(summary)
    },
  }), 'jx-user-profile: preferences route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: PROFILE_API.contextOverview,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost')
      const days = Number(url.searchParams.get('days') || '30') || 30
      const sessionQuery = (ctx as unknown as { get(key: string): unknown }).get('sessionQuery') as ExtendedSessionQueryLike | undefined
      const overview = await contextInsights.buildOverview(sessionQuery, days, request.signal)
      return json(overview)
    },
  }), 'jx-user-profile: context overview route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: PROFILE_API.contextSession,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost')
      const sessionId = url.searchParams.get('sessionId') || ''
      const sessionQuery = (ctx as unknown as { get(key: string): unknown }).get('sessionQuery') as ExtendedSessionQueryLike | undefined
      const detail = await contextInsights.buildSession(sessionQuery, sessionId, request.signal)
      return json(detail)
    },
  }), 'jx-user-profile: context session route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: PROFILE_API.creditsLedger,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost')
      const days = Number(url.searchParams.get('days') || '90') || 90
      const kind = url.searchParams.get('kind') || 'all'
      const q = url.searchParams.get('q') || ''
      const sessionQuery = (ctx as unknown as { get(key: string): unknown }).get('sessionQuery') as SessionQueryLike | undefined
      const ledger = await aggregator.buildCreditsLedger(sessionQuery, days, kind, q, request.signal)
      return json(ledger)
    },
  }), 'jx-user-profile: credits ledger route')
}
