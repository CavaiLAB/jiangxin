export const INSIGHTS_API = {
  config: '/api/jx-context-insights/config',
  overview: '/api/jx-context-insights/overview',
  session: '/api/jx-context-insights/session',
} as const

export type ContextPlacement = 'all' | 'tab' | 'sidebar' | 'hidden'

export interface ContextInsightsConfig {
  defaultPlacement: ContextPlacement
  showOverviewPanel: boolean
  showFleetTab: boolean
  defaultRangeDays: number
}

export interface ContextComposition {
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

export interface TallyEntry {
  name: string
  count: number
  lastAt: number
}

export interface SessionOverviewCard {
  id: string
  title: string
  cwd: string
  updatedAt: number
  turns: number
  totalTokens: number
  cacheHitPercent: number
  composition: ContextComposition
}

export interface ContextOverviewResponse {
  rangeDays: number
  kpis: {
    billedTokens: number
    cachedTokens: number
    cacheHitPercent: number
    turns: number
    toolCalls: number
    activeDurationMs: number
    sessionsCount: number
  }
  daily7: { day: string; tokens: number; requests: number }[]
  heatmap56: { day: string; tokens: number }[]
  skills: TallyEntry[]
  tools: TallyEntry[]
  commands: TallyEntry[]
  composition: ContextComposition
  sessions: SessionOverviewCard[]
}

export interface TimelineStepPoint {
  step: number
  turn: number
  time: number
  promptTokens: number
  outputTokens: number
  deltaTokens: number
  composition: ContextComposition
  userSummary: string
  responseSummary: string
  milestones: ('compaction' | 'skill' | 'subagent' | 'model-switch')[]
}

export interface FileActivityRow {
  path: string
  reads: number
  writes: number
  searches: number
  addedLines: number
  removedLines: number
}

export interface CommandActivityRow {
  seq: number
  command: string
  program: string
  durationMs: number
  ok: boolean
}

export interface FleetAgentNode {
  id: string
  title: string
  role: 'root' | 'parent' | 'current' | 'subagent'
  depth: number
  turns: number
  billedTokens: number
  live: boolean
}

export interface SessionInsightsResponse {
  sessionId: string
  title: string
  cwd: string
  turns: number
  stepsCount: number
  billedTokens: number
  cacheHitPercent: number
  activeDurationMs: number
  current: ContextComposition
  timeline: TimelineStepPoint[]
  files: FileActivityRow[]
  commands: CommandActivityRow[]
  fleet: FleetAgentNode[]
}
