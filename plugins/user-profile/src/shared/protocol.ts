export const PROFILE_API = {
  summary: '/api/jx-user-profile/summary',
  preferences: '/api/jx-user-profile/preferences',
  contextOverview: '/api/jx-user-profile/context-overview',
  contextSession: '/api/jx-user-profile/context-session',
  creditsLedger: '/api/jx-user-profile/credits-ledger',
} as const

export type ProfileVisibility = 'private' | 'workspace'

export interface FeaturedWorkItem {
  id: string
  title: string
  kind: 'website' | 'app' | 'deliverable'
  urlOrPath: string
  subtitle: string
  pinned: boolean
}

export interface TopPluginTile {
  id: string
  label: string
  iconKind: 'github' | 'figma' | 'slack' | 'terminal' | 'browser' | 'database' | 'mcp'
  calls: number
}

export interface ProfileDayPoint {
  day: string
  tokens: number
  credits: number
  requests: number
}

export interface ProfileQuotaSummary {
  tierId: string
  tierName: string
  period: 'daily' | 'monthly' | 'quarterly' | 'total'
  usedTokens: number
  tokenLimit: number | null
  remainingTokens: number | null
  usedCredits: number
  creditLimit: number | null
  remainingCredits: number | null
  suspended: boolean
}

export interface ProfileSummaryResponse {
  identity: {
    displayName: string
    handle: string
    initials: string
    avatarColor: string
    visibility: ProfileVisibility
  }
  config: {
    showQuotaCard: boolean
    enableFeaturedWorks: boolean
  }
  source: 'platform+local' | 'local'
  year: number
  availableYears: number[]
  hero: {
    cumulativeTokens: number
    cumulativeCredits: number
    peakDailyTokens: number
    longestTaskDurationMs: number
    longestStreakDays: number
    currentStreakDays: number
  }
  quota: ProfileQuotaSummary | null
  featuredWorks: {
    pinned: FeaturedWorkItem[]
    candidates: FeaturedWorkItem[]
  }
  activity: {
    days: ProfileDayPoint[]
  }
  topPlugins: TopPluginTile[]
  insights: {
    fastModePercent: number
    topReasoningEffort: string
    topReasoningPercent: number
    exploredSkillsCount: number
    totalSkillUses: number
  }
}

export interface ProfilePreferencesPatch {
  displayName?: string
  handle?: string
  avatarColor?: string
  visibility?: ProfileVisibility
  pinnedWorkIds?: string[]
  customWork?: {
    title: string
    urlOrPath: string
    subtitle?: string
  }
}

export interface ProfileContextComposition {
  system: number
  tools: number
  user: number
  inject: number
  skill: number
  assistant: number
  toolResult: number
  total: number
  windowLimit: number
}

export interface ProfileTallyItem {
  name: string
  count: number
}

export interface ProfileSessionCardItem {
  id: string
  title: string
  updatedAt: number
  turns: number
  totalTokens: number
  cacheHitPercent: number
  composition: ProfileContextComposition
}

export interface ProfileContextOverviewResponse {
  rangeDays: number
  kpis: {
    billedTokens: number
    cachedTokens: number
    cacheHitPercent: number
    sessionsCount: number
    turns: number
    toolCalls: number
  }
  composition: ProfileContextComposition
  skills: ProfileTallyItem[]
  tools: ProfileTallyItem[]
  commands: ProfileTallyItem[]
  sessions: ProfileSessionCardItem[]
}

export interface ProfileTimelineStep {
  step: number
  turn: number
  totalTokens: number
  deltaTokens: number
  userSummary: string
  responseSummary: string
}

export interface ProfileFileActivity {
  path: string
  reads: number
  writes: number
  searches: number
  addedLines: number
  removedLines: number
}

export interface ProfileCommandActivity {
  seq: number
  command: string
  program: string
  durationMs: number
  ok: boolean
}

export interface ProfileFleetNode {
  id: string
  title: string
  role: 'root' | 'current' | 'subagent'
  depth: number
  live: boolean
  billedTokens: number
  turns: number
}

export interface ProfileSessionContextResponse {
  sessionId: string
  title: string
  turns: number
  steps: number
  billedTokens: number
  cacheHitPercent: number
  current: ProfileContextComposition
  timeline: ProfileTimelineStep[]
  files: ProfileFileActivity[]
  commands: ProfileCommandActivity[]
  fleet: ProfileFleetNode[]
}

export interface ProfileCreditsLedgerItem {
  id: string
  entryKind: 'tier_grant' | 'bonus_grant' | 'manual_adjust' | 'session_consume' | 'cycle_reset' | string
  sessionId: string | null
  title: string
  subtitle: string | null
  deltaCredits: number
  deltaTokens: number
  requests: number
  turns: number
  toolCalls: number
  primaryModel: string | null
  cacheHitPercent: number
  occurredAt: string
}

export interface ProfileCreditsLedgerDay {
  day: string
  netDeltaCredits: number
  items: ProfileCreditsLedgerItem[]
}

export interface ProfileCreditsLedgerResponse {
  today: string
  windowDays: number
  source: 'platform' | 'local'
  balance: {
    tierName: string
    creditLimit: number | null
    usedCycleCredits: number
    remainingCycleCredits: number | null
  } | null
  days: ProfileCreditsLedgerDay[]
}
