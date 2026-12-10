export const PROFILE_API = {
  summary: '/api/jx-user-profile/summary',
  preferences: '/api/jx-user-profile/preferences',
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
