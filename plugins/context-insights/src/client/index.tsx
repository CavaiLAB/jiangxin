import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import {
  INSIGHTS_API, type ContextInsightsConfig, type ContextOverviewResponse, type SessionInsightsResponse,
} from '../shared/protocol.ts'
import {
  ContextOverviewDashboard, InsightsSidebarIcon, SessionContextDashboard, type InsightsClientApi,
} from './ContextInsightsView.tsx'

export const name = 'jx-context-insights'

export const inject = ['slots', 'locale']

const PANEL_ID = 'jx-context-insights' as MainPanelId
const PANEL_ORDER = 16
const NS = 'jx-context-insights'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'jx-context-insights': 'panel' | 'tabContext' | 'tabFleet'
  }
}

function apiUrl(path: string): string {
  return new URL(path.slice(1), document.baseURI).href
}

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, {
    zh: { panel: '上下文洞察', tabContext: '上下文', tabFleet: '编队' },
    en: { panel: 'Context Insights', tabContext: 'Context', tabFleet: 'Fleet' },
  }), 'jx-context-insights: dictionaries')
  const t = ctx.locale.bind(NS)

  const api: InsightsClientApi = {
    async fetchOverview(days, signal) {
      const resp = await fetch(`${apiUrl(INSIGHTS_API.overview)}?days=${String(days)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      })
      if (!resp.ok) throw new Error(`HTTP ${String(resp.status)}`)
      return (await resp.json()) as ContextOverviewResponse
    },
    async fetchSession(sessionId, signal) {
      const q = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''
      const resp = await fetch(`${apiUrl(INSIGHTS_API.session)}${q}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      })
      if (!resp.ok) throw new Error(`HTTP ${String(resp.status)}`)
      return (await resp.json()) as SessionInsightsResponse
    },
  }

  let disposed = false
  const cleanups: (() => void)[] = []
  ctx.effect(() => () => {
    disposed = true
    for (const fn of cleanups.splice(0)) fn()
  }, 'jx-context-insights: dynamic mounts')

  const mountWithConfig = (cfg: ContextInsightsConfig) => {
    if (disposed) return
    if (cfg.showOverviewPanel) {
      const disposeOverview = ctx.slots.inject('main', () => ctx.slots.inject('sidebar.panellist', function* () {
        yield ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ api, defaultDays: cfg.defaultRangeDays }),
        }, ContextOverviewDashboard)
        yield ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: PANEL_ORDER,
          locale: NS,
          label: () => t('panel'),
        }, InsightsSidebarIcon)
      }))
      if (typeof disposeOverview === 'function') cleanups.push(disposeOverview)
    }

    if (cfg.defaultPlacement === 'all' || cfg.defaultPlacement === 'tab') {
      const disposeTab = ctx.slots.inject('conversation.view', function* () {
        yield ctx.slots.register({
          name: 'conversation.view',
          id: 'jx-context-tab',
          order: 20,
          locale: NS,
          label: () => t('tabContext'),
        }, (props: { sessionId?: string }) => (
          <SessionContextDashboard api={api} sessionId={props?.sessionId} mode="context" />
        ))
        if (cfg.showFleetTab) {
          yield ctx.slots.register({
            name: 'conversation.view',
            id: 'jx-fleet-tab',
            order: 21,
            locale: NS,
            label: () => t('tabFleet'),
          }, (props: { sessionId?: string }) => (
            <SessionContextDashboard api={api} sessionId={props?.sessionId} mode="fleet" />
          ))
        }
      })
      if (typeof disposeTab === 'function') cleanups.push(disposeTab)
    }
  }

  void fetch(apiUrl(INSIGHTS_API.config), { credentials: 'same-origin', cache: 'no-store' })
    .then(r => (r.ok ? (r.json() as Promise<ContextInsightsConfig>) : null))
    .catch(() => null)
    .then(cfg => {
      mountWithConfig(cfg ?? {
        defaultPlacement: 'tab',
        showOverviewPanel: false,
        showFleetTab: true,
        defaultRangeDays: 30,
      })
    })
}
