import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import {
  PROFILE_API,
  type ProfileContextOverviewResponse,
  type ProfileCreditsLedgerResponse,
  type ProfilePreferencesPatch,
  type ProfileSessionContextResponse,
  type ProfileSummaryResponse,
} from '../shared/protocol.ts'
import { SidebarProfileIcon } from './ProfileIcons.tsx'
import { ProfilePage, type ProfileClientInjected } from './ProfilePage.tsx'

export const name = 'jx-user-profile'

export const inject = ['slots', 'locale']

const PANEL_ID = 'jx-user-profile' as MainPanelId
const PANEL_ORDER = 14
const NS = 'jx-user-profile'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'jx-user-profile': 'panel'
  }
}

function apiUrl(path: string): string {
  return new URL(path.slice(1), document.baseURI).href
}

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, {
    zh: { panel: '个人资料' },
    en: { panel: 'Profile' },
  }), 'jx-user-profile: dictionaries')
  const t = ctx.locale.bind(NS)

  const fetchSummary = async (year: number | undefined, signal: AbortSignal): Promise<ProfileSummaryResponse> => {
    const base = apiUrl(PROFILE_API.summary)
    const url = year ? `${base}?year=${String(year)}` : base
    const resp = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal })
    if (!resp.ok) throw new Error(`读取个人资料失败（HTTP ${String(resp.status)}）`)
    return (await resp.json()) as ProfileSummaryResponse
  }

  const savePreferences = async (patch: ProfilePreferencesPatch): Promise<ProfileSummaryResponse> => {
    const resp = await fetch(apiUrl(PROFILE_API.preferences), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(patch),
    })
    if (!resp.ok) throw new Error(`保存个人资料失败（HTTP ${String(resp.status)}）`)
    return (await resp.json()) as ProfileSummaryResponse
  }

  const fetchContextOverview = async (days: number, signal: AbortSignal): Promise<ProfileContextOverviewResponse> => {
    const resp = await fetch(`${apiUrl(PROFILE_API.contextOverview)}?days=${String(days)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    })
    if (!resp.ok) throw new Error(`读取上下文洞察失败（HTTP ${String(resp.status)}）`)
    return (await resp.json()) as ProfileContextOverviewResponse
  }

  const fetchContextSession = async (sessionId: string, signal: AbortSignal): Promise<ProfileSessionContextResponse> => {
    const resp = await fetch(`${apiUrl(PROFILE_API.contextSession)}?sessionId=${encodeURIComponent(sessionId)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    })
    if (!resp.ok) throw new Error(`读取会话上下文失败（HTTP ${String(resp.status)}）`)
    return (await resp.json()) as ProfileSessionContextResponse
  }

  const fetchCreditsLedger = async (
    params: { days?: number; kind?: string; q?: string },
    signal: AbortSignal,
  ): Promise<ProfileCreditsLedgerResponse> => {
    const qs = new URLSearchParams({ days: String(params.days ?? 90) })
    if (params.kind && params.kind !== 'all') qs.set('kind', params.kind)
    if (params.q?.trim()) qs.set('q', params.q.trim())
    const resp = await fetch(`${apiUrl(PROFILE_API.creditsLedger)}?${qs.toString()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    })
    if (!resp.ok) throw new Error(`读取积分历史失败（HTTP ${String(resp.status)}）`)
    return (await resp.json()) as ProfileCreditsLedgerResponse
  }

  const injected: ProfileClientInjected = {
    fetchSummary,
    savePreferences,
    fetchContextOverview,
    fetchContextSession,
    fetchCreditsLedger,
  }

  ctx.slots.inject('main', () => ctx.slots.inject('sidebar.panellist', function* () {
    yield ctx.slots.register({
      name: 'main',
      key: PANEL_ID,
      locale: NS,
      inject: (): { injected: ProfileClientInjected } => ({ injected }),
    }, ProfilePage)
    yield ctx.slots.register({
      name: 'sidebar.panellist',
      id: PANEL_ID,
      order: PANEL_ORDER,
      locale: NS,
      label: () => t('panel'),
    }, SidebarProfileIcon)
  }))
}
