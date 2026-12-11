import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type {
  FeaturedWorkItem, ProfileCreditsLedgerDay, ProfileCreditsLedgerItem, ProfileCreditsLedgerResponse,
  ProfileDayPoint, ProfilePreferencesPatch, ProfileQuotaSummary, ProfileSummaryResponse, ProfileVisibility, TopPluginTile,
} from '../shared/protocol.ts'

export interface SessionEventLike {
  seq?: number
  type: string
  time?: number
  data?: unknown
}

export interface SessionSnapshotLike {
  session: {
    id: string
    cwd?: string
    createdAt?: number
  }
  events: readonly SessionEventLike[]
}

export interface SessionQueryLike {
  listSessions(signal?: AbortSignal): Promise<readonly { header: { id: string; cwd?: string } }[]>
  readSession(sessionId: string): Promise<SessionSnapshotLike>
}

export interface ProfilePluginConfig {
  visibilityDefault: ProfileVisibility
  showQuotaCard: boolean
  enableFeaturedWorks: boolean
}

interface StoredPreferences {
  displayName?: string
  handle?: string
  avatarColor?: string
  visibility?: ProfileVisibility
  pinnedWorkIds?: string[]
  customWorks?: FeaturedWorkItem[]
}

interface FoldedSession {
  eventCount: number
  days: Map<string, { tokens: number; requests: number }>
  longestTurnMs: number
  skills: Map<string, number>
  plugins: Map<string, { label: string; iconKind: TopPluginTile['iconKind']; calls: number }>
  efforts: Map<string, number>
  fastSteps: number
  totalSteps: number
  deliverables: FeaturedWorkItem[]
}

const BUSINESS_OFFSET_MS = 8 * 3600 * 1000

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function parseToolArguments(v: unknown): Record<string, unknown> | null {
  const direct = asRecord(v)
  if (direct) return direct
  if (typeof v === 'string' && v.trim().startsWith('{')) {
    try {
      return asRecord(JSON.parse(v))
    } catch {
      return null
    }
  }
  return null
}

function extractContentText(data: Record<string, unknown> | null): string {
  if (!data) return ''
  if (typeof data.text === 'string') return data.text
  const readBlocks = (c: unknown): string => {
    if (typeof c === 'string') return c
    if (!Array.isArray(c)) return ''
    return c.map((item) => {
      if (typeof item === 'string') return item
      const rec = asRecord(item)
      return typeof rec?.text === 'string' ? rec.text : ''
    }).filter(Boolean).join('\n')
  }
  const direct = readBlocks(data.content)
  if (direct) return direct
  const msg = asRecord(data.message)
  return msg ? (typeof msg.text === 'string' ? msg.text : readBlocks(msg.content)) : ''
}

export function toBusinessDay(epochMs: number): string {
  const shifted = new Date(epochMs + BUSINESS_OFFSET_MS)
  return shifted.toISOString().slice(0, 10)
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0
  let cjk = 0
  let other = 0
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) >= 0x2e80) cjk++
    else other++
  }
  return Math.max(1, cjk + Math.ceil(other / 4))
}

export function computeInitials(name: string): string {
  const clean = name.trim()
  if (!clean) return 'JX'
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase()
  }
  const chars = Array.from(clean)
  return chars.slice(0, 2).join('').toUpperCase()
}

export function computeStreaks(activeDays: Iterable<string>, todayIso: string): { longest: number; current: number } {
  const sorted = Array.from(new Set(activeDays)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  if (sorted.length === 0) return { longest: 0, current: 0 }

  const toDayNum = (iso: string): number => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000)
  const nums = sorted.map(toDayNum)
  const numSet = new Set(nums)

  let longest = 0
  let run = 0
  let prev: number | null = null
  for (const n of nums) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1
    if (run > longest) longest = run
    prev = n
  }

  const todayNum = /^\d{4}-\d{2}-\d{2}$/.test(todayIso) ? toDayNum(todayIso) : nums[nums.length - 1]!
  let cursor: number | null = numSet.has(todayNum)
    ? todayNum
    : (numSet.has(todayNum - 1) ? todayNum - 1 : null)
  let current = 0
  while (cursor !== null && numSet.has(cursor)) {
    current++
    cursor--
  }
  return { longest, current }
}

function classifyToolToPlugin(toolName: string, args: Record<string, unknown> | null): {
  id: string; label: string; iconKind: TopPluginTile['iconKind']
} | null {
  const lower = toolName.toLowerCase()
  if (lower.includes('github') || (lower === 'bash' && typeof args?.command === 'string' && /\b(gh|git)\b/.test(args.command))) {
    return { id: 'github', label: 'GitHub', iconKind: 'github' }
  }
  if (lower.includes('figma')) return { id: 'figma', label: 'Figma', iconKind: 'figma' }
  if (lower.includes('slack')) return { id: 'slack', label: 'Slack', iconKind: 'slack' }
  if (lower.includes('browser') || lower.includes('playwright') || lower.includes('web_')) {
    return { id: 'browser', label: 'Web Browser', iconKind: 'browser' }
  }
  if (lower.includes('sql') || lower.includes('postgres') || lower.includes('database')) {
    return { id: 'database', label: 'Database', iconKind: 'database' }
  }
  if (lower.startsWith('mcp__') || lower.startsWith('mcp:') || lower.includes('__')) {
    const server = lower.replace(/^mcp(?:__|:)/, '').split(/[_:]/)[0] || 'mcp'
    if (server.includes('github')) return { id: 'github', label: 'GitHub', iconKind: 'github' }
    if (server.includes('figma')) return { id: 'figma', label: 'Figma', iconKind: 'figma' }
    if (server.includes('slack')) return { id: 'slack', label: 'Slack', iconKind: 'slack' }
    return { id: `mcp:${server}`, label: server.toUpperCase(), iconKind: 'mcp' }
  }
  if (
    lower === 'bash' || lower === 'shell' || lower === 'exec' || lower === 'terminal' ||
    lower === 'run_command' || lower === 'command'
  ) {
    return { id: 'terminal', label: 'Terminal', iconKind: 'terminal' }
  }
  return null
}

function extractTokensFromObject(obj: Record<string, unknown> | null): number {
  if (!obj) return 0
  const usage = asRecord(obj.usage) ?? obj
  const candidates = [
    usage.totalTokens, usage.total_tokens,
    (typeof usage.inputTokens === 'number' ? usage.inputTokens : 0) +
      (typeof usage.outputTokens === 'number' ? usage.outputTokens : 0),
    (typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : 0) +
      (typeof usage.completion_tokens === 'number' ? usage.completion_tokens : 0),
  ]
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val)
  }
  return 0
}

export function foldSessionSnapshot(snapshot: SessionSnapshotLike): FoldedSession {
  const days = new Map<string, { tokens: number; requests: number }>()
  const skills = new Map<string, number>()
  const plugins = new Map<string, { label: string; iconKind: TopPluginTile['iconKind']; calls: number }>()
  const efforts = new Map<string, number>()
  const deliverables: FeaturedWorkItem[] = []

  let longestTurnMs = 0
  let turnStartMs: number | null = null
  let currentEffort = 'medium'
  let currentModel = ''
  let fastSteps = 0
  let totalSteps = 0

  const addPluginCall = (info: { id: string; label: string; iconKind: TopPluginTile['iconKind'] }) => {
    const prev = plugins.get(info.id)
    if (prev) prev.calls += 1
    else plugins.set(info.id, { label: info.label, iconKind: info.iconKind, calls: 1 })
  }

  const addDayTokens = (timeMs: number, tokens: number, isRequest: boolean) => {
    const day = toBusinessDay(timeMs)
    const entry = days.get(day) ?? { tokens: 0, requests: 0 }
    entry.tokens += Math.max(0, tokens)
    if (isRequest) entry.requests += 1
    days.set(day, entry)
  }

  for (const ev of snapshot.events) {
    const time = typeof ev.time === 'number' && Number.isFinite(ev.time) ? ev.time : Date.now()
    const data = asRecord(ev.data)

    if (ev.type === 'model/selection' || ev.type === 'request/header') {
      const model = typeof data?.model === 'string' ? data.model : (typeof data?.modelId === 'string' ? data.modelId : '')
      if (model) currentModel = model
      const eff = typeof data?.reasoningEffort === 'string'
        ? data.reasoningEffort
        : (typeof data?.thinkingLevel === 'string' ? data.thinkingLevel : '')
      if (eff) currentEffort = eff.toLowerCase()
    }

    if (ev.type === 'turn/start') {
      turnStartMs = time
    } else if (ev.type === 'turn/end') {
      if (turnStartMs !== null && time >= turnStartMs) {
        const span = time - turnStartMs
        if (span > longestTurnMs) longestTurnMs = span
      }
      turnStartMs = null
    }

    if (ev.type === 'user/message') {
      const text = extractContentText(data)
      const slashSkill = /^\/([a-z0-9][a-z0-9_-]{1,48})\b/i.exec(text.trim())
      if (slashSkill && slashSkill[1] !== 'context' && slashSkill[1] !== 'compact' && slashSkill[1] !== 'clear') {
        const sName = slashSkill[1]!.toLowerCase()
        skills.set(sName, (skills.get(sName) ?? 0) + 1)
      }
    }

    if (ev.type === 'step/end' || ev.type === 'assistant/message') {
      const reportedTokens = extractTokensFromObject(data)
      let stepTokens = reportedTokens
      if (stepTokens === 0 && ev.type === 'assistant/message') {
        const text = extractContentText(data) || JSON.stringify(data ?? {})
        stepTokens = estimateTextTokens(text)
      }
      if (stepTokens > 0 || ev.type === 'step/end') {
        addDayTokens(time, stepTokens, ev.type === 'step/end' || reportedTokens > 0)
      }
      if (ev.type === 'step/end') {
        totalSteps++
        const eff = (typeof data?.reasoningEffort === 'string' ? data.reasoningEffort : currentEffort || 'medium').toLowerCase()
        efforts.set(eff, (efforts.get(eff) ?? 0) + 1)
        const isFast = eff === 'none' || eff === 'minimal' || eff === 'low' || /flash|fast|lite|mini/i.test(currentModel)
        if (isFast) fastSteps++
      }
    }

    if (ev.type === 'command/run') {
      addPluginCall({ id: 'terminal', label: 'Terminal', iconKind: 'terminal' })
      const cmd = typeof data?.command === 'string' ? data.command : ''
      if (/\b(gh|git)\b/.test(cmd)) addPluginCall({ id: 'github', label: 'GitHub', iconKind: 'github' })
    }

    if (ev.type === 'tool/call') {
      const toolName = typeof data?.name === 'string' ? data.name : (typeof data?.toolName === 'string' ? data.toolName : '')
      const args = parseToolArguments(data?.arguments) ?? parseToolArguments(data?.input)
      if (toolName === 'skill' || toolName === 'load_skill' || toolName === 'use_skill') {
        const skillName = typeof args?.name === 'string'
          ? args.name
          : (typeof args?.skill === 'string' ? args.skill : 'general-skill')
        skills.set(skillName, (skills.get(skillName) ?? 0) + 1)
      } else if (toolName) {
        const classified = classifyToolToPlugin(toolName, args)
        if (classified) addPluginCall(classified)
      }
    }

    if (ev.type === 'deliverables/presented') {
      const items = Array.isArray(data?.items) ? data.items : (Array.isArray(data?.deliverables) ? data.deliverables : [])
      for (const raw of items) {
        const rec = asRecord(raw)
        if (!rec) continue
        const title = typeof rec.title === 'string' ? rec.title : (typeof rec.name === 'string' ? rec.name : '')
        const path = typeof rec.url === 'string' ? rec.url : (typeof rec.path === 'string' ? rec.path : '')
        if (!title && !path) continue
        deliverables.push({
          id: `deliv:${snapshot.session.id}:${deliverables.length}`,
          title: title || basename(path),
          kind: /\.html?$/i.test(path) || /^https?:\/\//i.test(path) ? 'website' : 'deliverable',
          urlOrPath: path || snapshot.session.cwd || '',
          subtitle: '会话交付成果',
          pinned: false,
        })
      }
    }
  }

  return {
    eventCount: snapshot.events.length,
    days,
    longestTurnMs,
    skills,
    plugins,
    efforts,
    fastSteps,
    totalSteps,
    deliverables,
  }
}

interface PlatformProfilePayload {
  displayName?: string | null
  handle?: string | null
  year?: number
  availableYears?: number[]
  stats?: {
    cumulativeTokens?: number
    cumulativeCredits?: number
    peakDailyTokens?: number
    longestTaskDurationMs?: number
    longestStreakDays?: number
    currentStreakDays?: number
    fastModePercent?: number
    topReasoningEffort?: string
    topReasoningPercent?: number
  }
  quota?: {
    tierId?: string
    tierName?: string
    period?: 'daily' | 'monthly' | 'quarterly' | 'total'
    usedTokens?: number
    tokenLimit?: number | null
    remainingTokens?: number | null
    usedCredits?: number
    creditLimit?: number | null
    remainingCredits?: number | null
    suspended?: boolean
  }
  heatmapDays?: { day: string; tokens: number; credits: number; requests: number }[]
}

export class UserProfileAggregator {
  private readonly sessionCache = new Map<string, FoldedSession>()
  private readonly dshHome: string
  private readonly documentsDir: string
  private readonly config: ProfilePluginConfig
  private readonly fetchImpl: typeof fetch

  constructor(options: {
    dshHome?: string
    documentsDir?: string
    config: ProfilePluginConfig
    fetchImpl?: typeof fetch
  }) {
    this.dshHome = options.dshHome || process.env.DSH_HOME || join(process.cwd(), '.dev', 'home')
    this.documentsDir = options.documentsDir || process.env.JX_DOCUMENTS_DIR || join(this.dshHome, 'documents')
    this.config = options.config
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private prefsFile(): string {
    return join(this.dshHome, 'jx-user-profile.json')
  }

  readPreferences(): StoredPreferences {
    const file = this.prefsFile()
    if (!existsSync(file)) return {}
    try {
      const parsed = asRecord(JSON.parse(readFileSync(file, 'utf8')))
      return (parsed ?? {}) as StoredPreferences
    } catch {
      return {}
    }
  }

  savePreferences(patch: ProfilePreferencesPatch): StoredPreferences {
    const current = this.readPreferences()
    const next: StoredPreferences = { ...current }
    if (typeof patch.displayName === 'string') {
      const clean = patch.displayName.trim().slice(0, 64)
      if (clean) next.displayName = clean
    }
    if (typeof patch.handle === 'string') {
      const raw = patch.handle.trim().slice(0, 48)
      if (raw) next.handle = raw.startsWith('@') ? raw : `@${raw}`
    }
    if (typeof patch.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.avatarColor)) {
      next.avatarColor = patch.avatarColor
    }
    if (patch.visibility === 'private' || patch.visibility === 'workspace') {
      next.visibility = patch.visibility
    }
    if (Array.isArray(patch.pinnedWorkIds)) {
      next.pinnedWorkIds = Array.from(new Set(patch.pinnedWorkIds.filter(id => typeof id === 'string' && id.length <= 160))).slice(0, 24)
    }
    if (patch.customWork && typeof patch.customWork.title === 'string' && patch.customWork.title.trim()) {
      const customList = [...(next.customWorks ?? [])]
      const id = `custom:${Date.now().toString(36)}`
      customList.push({
        id,
        title: patch.customWork.title.trim().slice(0, 80),
        kind: 'website',
        urlOrPath: (patch.customWork.urlOrPath || '').trim().slice(0, 260),
        subtitle: (patch.customWork.subtitle || '精选展示作品').trim().slice(0, 100),
        pinned: true,
      })
      next.customWorks = customList.slice(-24)
      next.pinnedWorkIds = Array.from(new Set([...(next.pinnedWorkIds ?? []), id]))
    }

    mkdirSync(dirname(this.prefsFile()), { recursive: true })
    writeFileSync(this.prefsFile(), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 })
    return next
  }

  private discoverWorkspaceWebsites(extraRoots: readonly string[] = []): FeaturedWorkItem[] {
    const results: FeaturedWorkItem[] = []
    try {
      const roots = Array.from(new Set([
        this.documentsDir,
        join(this.documentsDir, 'deepseek-harness'),
        join(this.documentsDir, 'deepseek-harness', 'default-workspace'),
        ...(process.env.JX_WORKSPACE ? [process.env.JX_WORKSPACE] : []),
        ...extraRoots,
      ].filter(Boolean)))
      for (const root of roots) {
        if (!existsSync(root)) continue
        for (const entry of readdirSync(root, { withFileTypes: true }).slice(0, 30)) {
          if (!entry.isDirectory() || entry.name === 'default-workspace' || entry.name.startsWith('.') || entry.name === 'node_modules') continue
          const dir = join(root, entry.name)
          const hasIndexHtml = existsSync(join(dir, 'index.html')) || existsSync(join(dir, 'dist', 'index.html'))
          const hasPkg = existsSync(join(dir, 'package.json'))
          if (hasIndexHtml || hasPkg) {
            results.push({
              id: `ws:${entry.name}`,
              title: entry.name,
              kind: hasIndexHtml ? 'website' : 'app',
              urlOrPath: dir,
              subtitle: hasIndexHtml ? '工作区网站项目' : '工作区应用项目',
              pinned: false,
            })
          }
        }
      }
    } catch {
      // 只读扫描失败时静默返回已发现项
    }
    return results
  }

  /**
   * 仅当环境变量指向平台模型网关（/api/models/v1）或显式指定同源平台地址时，读取权威个人账本。
   * 绝不访问任何公共外网域名，满足零外联基线要求。
   */
  private async tryFetchPlatformProfile(year: number, signal?: AbortSignal): Promise<PlatformProfilePayload | null> {
    if (process.env.JX_PLATFORM_PROFILE_FETCH === '0') return null
    const explicit = process.env.JX_PLATFORM_PROFILE_URL
    const modelBase = process.env.JX_MODEL_BASE_URL
    let targetUrl: string | null = null

    if (explicit) {
      targetUrl = `${explicit.replace(/\/$/, '')}?year=${String(year)}`
    } else if (modelBase && /\/api\/models\/v1\/?$/.test(modelBase)) {
      targetUrl = `${modelBase.replace(/\/v1\/?$/, '')}/me/profile?year=${String(year)}`
    }
    if (!targetUrl) return null

    const headers: Record<string, string> = { accept: 'application/json' }
    const apiKey = process.env.JX_MODEL_API_KEY
    if (apiKey) headers.authorization = `Bearer ${apiKey}`

    const timeout = AbortSignal.timeout(1800)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    try {
      const resp = await this.fetchImpl(targetUrl, { headers, signal: combined })
      if (!resp.ok) return null
      return (await resp.json()) as PlatformProfilePayload
    } catch {
      return null
    }
  }

  async buildCreditsLedger(
    query: SessionQueryLike | undefined,
    days = 90,
    kindFilter = 'all',
    search = '',
    signal?: AbortSignal,
  ): Promise<ProfileCreditsLedgerResponse> {
    const safeDays = Math.min(366, Math.max(1, Math.round(days || 90)))
    const today = toBusinessDay(Date.now())

    // 1. 优先从同源平台模型网关读取权威积分流水账单
    if (process.env.JX_PLATFORM_PROFILE_FETCH !== '0') {
      const explicitLedger = process.env.JX_PLATFORM_CREDITS_LEDGER_URL
      const modelBase = process.env.JX_MODEL_BASE_URL
      let ledgerUrl: string | null = null
      const qs = new URLSearchParams({ days: String(safeDays) })
      if (kindFilter && kindFilter !== 'all') qs.set('kind', kindFilter)
      if (search.trim()) qs.set('q', search.trim())

      if (explicitLedger) {
        ledgerUrl = `${explicitLedger.replace(/\/$/, '')}?${qs.toString()}`
      } else if (modelBase && /\/api\/models\/v1\/?$/.test(modelBase)) {
        ledgerUrl = `${modelBase.replace(/\/v1\/?$/, '')}/me/credits-ledger?${qs.toString()}`
      }
      if (ledgerUrl) {
        const headers: Record<string, string> = { accept: 'application/json' }
        if (process.env.JX_MODEL_API_KEY) headers.authorization = `Bearer ${process.env.JX_MODEL_API_KEY}`
        const timeout = AbortSignal.timeout(2000)
        const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
        try {
          const resp = await this.fetchImpl(ledgerUrl, { headers, signal: combined })
          if (resp.ok) {
            const payload = asRecord(await resp.json())
            if (payload && Array.isArray(payload.days)) {
              const bal = asRecord(payload.balance)
              return {
                today: typeof payload.today === 'string' ? payload.today : today,
                windowDays: safeDays,
                source: 'platform',
                balance: bal ? {
                  tierName: typeof bal.tierName === 'string' ? bal.tierName : '标准协作档',
                  creditLimit: typeof bal.creditLimit === 'number' ? bal.creditLimit : null,
                  usedCycleCredits: typeof bal.usedCycleCredits === 'number' ? bal.usedCycleCredits : 0,
                  remainingCycleCredits: typeof bal.remainingCycleCredits === 'number' ? bal.remainingCycleCredits : null,
                } : null,
                days: payload.days as ProfileCreditsLedgerDay[],
              }
            }
          }
        } catch {
          // 网关不可达时平滑回退至本机会话估算流水
        }
      }
    }

    // 2. 回退：按本机会话列表折叠每日任务消耗流水（按 1,000 Token ≈ 1 积分做参考折算）
    const cutoffMs = Date.now() - (safeDays - 1) * 86_400_000
    const cutoffDay = toBusinessDay(cutoffMs)
    const byDay = new Map<string, ProfileCreditsLedgerItem[]>()
    const qLower = search.trim().toLowerCase()

    if (query) {
      try {
        const list = await query.listSessions(signal)
        for (const entry of list.slice(0, 200)) {
          const sid = entry.header?.id
          if (!sid) continue
          let snap: SessionSnapshotLike
          try {
            snap = await query.readSession(sid)
          } catch {
            continue
          }
          let title = ''
          let hasExplicitTitle = false
          let turns = 0
          let requests = 0
          let toolCalls = 0
          let totalTokens = 0
          let cachedTokens = 0
          let lastTime = snap.session.createdAt ?? Date.now()
          let primaryModel: string | null = null

          for (const ev of snap.events) {
            if (typeof ev.time === 'number' && ev.time > lastTime) lastTime = ev.time
            const data = asRecord(ev.data)
            if (ev.type === 'session/title' && typeof data?.title === 'string' && data.title.trim()) {
              title = data.title.trim()
              hasExplicitTitle = true
            } else if (ev.type === 'turn/start') {
              turns += 1
            } else if (ev.type === 'user/message') {
              const src = asRecord(data?.source)
              const isUser = !src || src.kind === undefined || src.kind === 'user'
              const txt = extractContentText(data)
              if (isUser && !txt.includes('<system-reminder>')) {
                if (!hasExplicitTitle && !title && txt.trim()) {
                  title = txt.trim().split('\n')[0]!.slice(0, 72)
                }
                totalTokens += estimateTextTokens(txt)
              }
            } else if (ev.type === 'tool/call') {
              toolCalls += 1
            } else if (ev.type === 'assistant/message') {
              requests += 1
              if (typeof data?.model === 'string' && !primaryModel) primaryModel = data.model
              const usage = asRecord(data?.usage)
              if (usage) {
                const inTok = Number(usage.prompt_tokens ?? usage.inputTokens ?? usage.input ?? 0) || 0
                const outTok = Number(usage.completion_tokens ?? usage.outputTokens ?? usage.output ?? 0) || 0
                const cacheTok = Number(
                  asRecord(usage.prompt_tokens_details)?.cached_tokens ??
                  usage.prompt_cache_hit_tokens ??
                  usage.cacheReadTokens ??
                  0,
                ) || 0
                totalTokens += inTok + outTok
                cachedTokens += cacheTok
              } else {
                totalTokens += estimateTextTokens(extractContentText(data))
              }
            }
          }

          const day = toBusinessDay(lastTime)
          if (day < cutoffDay) continue
          const finalTitle = title || `对话任务 #${sid.slice(0, 8)}`
          if (qLower && !finalTitle.toLowerCase().includes(qLower) && !sid.toLowerCase().includes(qLower)) continue
          if (kindFilter === 'grant') continue

          const estCredits = totalTokens > 0 ? -Math.max(1, Math.round(totalTokens / 1000)) : 0
          const row: ProfileCreditsLedgerItem = {
            id: `local:${day}:${sid}`,
            entryKind: 'session_consume',
            sessionId: sid,
            title: finalTitle,
            subtitle: primaryModel,
            deltaCredits: estCredits,
            deltaTokens: -totalTokens,
            requests: Math.max(1, requests),
            turns: Math.max(1, turns),
            toolCalls,
            primaryModel,
            cacheHitPercent: totalTokens > 0 ? Math.round((Math.min(totalTokens, cachedTokens) * 1000) / totalTokens) / 10 : 0,
            occurredAt: new Date(lastTime).toISOString(),
          }
          const arr = byDay.get(day) ?? []
          arr.push(row)
          byDay.set(day, arr)
        }
      } catch {
        // 忽略本机读取错误
      }
    }

    const ledgerDays: ProfileCreditsLedgerDay[] = Array.from(byDay.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([day, items]) => ({
        day,
        netDeltaCredits: Math.round(items.reduce((s, i) => s + i.deltaCredits, 0) * 100) / 100,
        items: items.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
      }))

    return {
      today,
      windowDays: safeDays,
      source: 'local',
      balance: null,
      days: ledgerDays,
    }
  }

  async buildSummary(query: SessionQueryLike | undefined, requestedYear?: number, signal?: AbortSignal): Promise<ProfileSummaryResponse> {
    const now = Date.now()
    const todayIso = toBusinessDay(now)
    const defaultYear = Number(todayIso.slice(0, 4))
    const year = requestedYear && requestedYear >= 2020 && requestedYear <= 2100 ? requestedYear : defaultYear

    const localDays = new Map<string, { tokens: number; requests: number }>()
    const allSkills = new Map<string, number>()
    const allPlugins = new Map<string, { label: string; iconKind: TopPluginTile['iconKind']; calls: number }>()
    const allEfforts = new Map<string, number>()
    const sessionDeliverables: FeaturedWorkItem[] = []
    let localLongestTaskMs = 0
    let localFastSteps = 0
    let localTotalSteps = 0

    const sessionCwds = new Set<string>()
    if (query) {
      try {
        const records = await query.listSessions(signal)
        for (const rec of records.slice(0, 300)) {
          if (rec.header?.cwd) sessionCwds.add(rec.header.cwd)
          const id = rec.header?.id
          if (!id) continue
          let folded: FoldedSession | undefined
          try {
            const snap = await query.readSession(id)
            const cached = this.sessionCache.get(id)
            if (cached && cached.eventCount === snap.events.length) {
              folded = cached
            } else {
              folded = foldSessionSnapshot(snap)
              this.sessionCache.set(id, folded)
            }
          } catch {
            folded = this.sessionCache.get(id)
          }
          if (!folded) continue

          if (folded.longestTurnMs > localLongestTaskMs) localLongestTaskMs = folded.longestTurnMs
          localFastSteps += folded.fastSteps
          localTotalSteps += folded.totalSteps

          for (const [d, val] of folded.days) {
            const cur = localDays.get(d) ?? { tokens: 0, requests: 0 }
            cur.tokens += val.tokens
            cur.requests += val.requests
            localDays.set(d, cur)
          }
          for (const [sk, cnt] of folded.skills) {
            allSkills.set(sk, (allSkills.get(sk) ?? 0) + cnt)
          }
          for (const [pid, pval] of folded.plugins) {
            const cur = allPlugins.get(pid)
            if (cur) cur.calls += pval.calls
            else allPlugins.set(pid, { ...pval })
          }
          for (const [eff, cnt] of folded.efforts) {
            allEfforts.set(eff, (allEfforts.get(eff) ?? 0) + cnt)
          }
          for (const deliv of folded.deliverables) {
            sessionDeliverables.push(deliv)
          }
        }
      } catch {
        // 会话库为空或暂未初始化时平滑回退空集合
      }
    }

    const platform = await this.tryFetchPlatformProfile(year, signal)
    const prefs = this.readPreferences()

    const displayName = prefs.displayName
      || platform?.displayName
      || process.env.JX_USER_DISPLAY_NAME
      || '匠心成员'
    const handle = prefs.handle
      || platform?.handle
      || process.env.JX_USER_HANDLE
      || '@jiangxin'
    const avatarColor = prefs.avatarColor || '#E5951A'
    const visibility = prefs.visibility || this.config.visibilityDefault

    // 合并 Token 账本：平台模型网关有权威数据时优先以平台账本为准（跨客户端与 Jx-Sandbox 统一累计）
    const hasPlatformStats = Boolean(platform?.stats && (
      (platform.stats.cumulativeTokens ?? 0) > 0 || (platform.heatmapDays?.length ?? 0) > 0
    ))

    let cumulativeTokens = 0
    let cumulativeCredits = 0
    let peakDailyTokens = 0
    let longestStreakDays = 0
    let currentStreakDays = 0
    let activityDays: ProfileDayPoint[] = []
    let availableYears = [year]

    if (hasPlatformStats && platform?.stats) {
      cumulativeTokens = platform.stats.cumulativeTokens ?? 0
      cumulativeCredits = platform.stats.cumulativeCredits ?? 0
      peakDailyTokens = platform.stats.peakDailyTokens ?? 0
      longestStreakDays = platform.stats.longestStreakDays ?? 0
      currentStreakDays = platform.stats.currentStreakDays ?? 0
      activityDays = (platform.heatmapDays ?? []).map(d => ({
        day: d.day,
        tokens: d.tokens,
        credits: d.credits,
        requests: d.requests,
      }))
      if (platform.availableYears?.length) availableYears = platform.availableYears
    } else {
      const yearPrefix = `${String(year)}-`
      const activeDayKeys: string[] = []
      const yearSet = new Set<number>([year])
      for (const [day, val] of Array.from(localDays.entries()).sort(([a], [b]) => a.localeCompare(b))) {
        cumulativeTokens += val.tokens
        if (val.tokens > peakDailyTokens) peakDailyTokens = val.tokens
        if (val.tokens > 0) activeDayKeys.push(day)
        const y = Number(day.slice(0, 4))
        if (Number.isFinite(y)) yearSet.add(y)
        if (day.startsWith(yearPrefix)) {
          activityDays.push({ day, tokens: val.tokens, credits: 0, requests: val.requests })
        }
      }
      const streaks = computeStreaks(activeDayKeys, todayIso)
      longestStreakDays = streaks.longest
      currentStreakDays = streaks.current
      availableYears = Array.from(yearSet).sort((a, b) => b - a)
    }

    const longestTaskDurationMs = Math.max(localLongestTaskMs, platform?.stats?.longestTaskDurationMs ?? 0)

    // 热门插件排行（若暂无调用记录，展示默认已连接的常用插件占位）
    let topPlugins: TopPluginTile[] = Array.from(allPlugins.entries())
      .map(([id, v]) => ({ id, label: v.label, iconKind: v.iconKind, calls: v.calls }))
      .sort((a, b) => b.calls - a.calls)
      .slice(0, 6)
    if (topPlugins.length === 0) {
      topPlugins = [
        { id: 'github', label: 'GitHub', iconKind: 'github', calls: 0 },
        { id: 'figma', label: 'Figma', iconKind: 'figma', calls: 0 },
        { id: 'slack', label: 'Slack', iconKind: 'slack', calls: 0 },
        { id: 'terminal', label: 'Terminal', iconKind: 'terminal', calls: 0 },
      ]
    }

    // 推理强度与快速模式洞察
    let fastModePercent = localTotalSteps > 0 ? Math.round((localFastSteps * 100) / localTotalSteps) : 0
    let topReasoningEffort = 'high'
    let topReasoningPercent = 0
    if (hasPlatformStats && platform?.stats && (platform.stats.topReasoningPercent ?? 0) > 0) {
      fastModePercent = Math.round(platform.stats.fastModePercent ?? 0)
      topReasoningEffort = platform.stats.topReasoningEffort ?? 'high'
      topReasoningPercent = Math.round(platform.stats.topReasoningPercent ?? 0)
    } else if (allEfforts.size > 0 && localTotalSteps > 0) {
      const sortedEff = Array.from(allEfforts.entries()).sort((a, b) => b[1] - a[1])
      topReasoningEffort = sortedEff[0]![0]
      topReasoningPercent = Math.round((sortedEff[0]![1] * 100) / localTotalSteps)
    }

    let totalSkillUses = 0
    for (const c of allSkills.values()) totalSkillUses += c

    // 精选作品：合并工作区发现项 + 会话交付项 + 自定义添加项
    const rawCandidates = [
      ...(prefs.customWorks ?? []),
      ...this.discoverWorkspaceWebsites(Array.from(sessionCwds)),
      ...sessionDeliverables,
    ]
    const seenWorkIds = new Set<string>()
    const pinnedSet = new Set(prefs.pinnedWorkIds ?? [])
    const uniqueWorks: FeaturedWorkItem[] = []
    for (const item of rawCandidates) {
      if (seenWorkIds.has(item.id)) continue
      seenWorkIds.add(item.id)
      uniqueWorks.push({ ...item, pinned: pinnedSet.has(item.id) })
    }

    let quota: ProfileQuotaSummary | null = null
    if (platform?.quota?.tierId) {
      quota = {
        tierId: platform.quota.tierId,
        tierName: platform.quota.tierName ?? platform.quota.tierId,
        period: platform.quota.period ?? 'monthly',
        usedTokens: platform.quota.usedTokens ?? 0,
        tokenLimit: platform.quota.tokenLimit ?? null,
        remainingTokens: platform.quota.remainingTokens ?? null,
        usedCredits: platform.quota.usedCredits ?? 0,
        creditLimit: platform.quota.creditLimit ?? null,
        remainingCredits: platform.quota.remainingCredits ?? null,
        suspended: platform.quota.suspended ?? false,
      }
    }

    return {
      identity: {
        displayName,
        handle,
        initials: computeInitials(displayName),
        avatarColor,
        visibility,
      },
      config: {
        showQuotaCard: this.config.showQuotaCard,
        enableFeaturedWorks: this.config.enableFeaturedWorks,
      },
      source: platform ? 'platform+local' : 'local',
      year,
      availableYears,
      hero: {
        cumulativeTokens,
        cumulativeCredits,
        peakDailyTokens,
        longestTaskDurationMs,
        longestStreakDays,
        currentStreakDays,
      },
      quota,
      featuredWorks: {
        pinned: uniqueWorks.filter(w => w.pinned),
        candidates: uniqueWorks,
      },
      activity: {
        days: activityDays,
      },
      topPlugins,
      insights: {
        fastModePercent,
        topReasoningEffort,
        topReasoningPercent,
        exploredSkillsCount: allSkills.size,
        totalSkillUses,
      },
    }
  }
}
