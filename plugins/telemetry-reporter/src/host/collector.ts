export type PrivacyLevel = 'L1' | 'L2' | 'L3' | 'disabled'

export interface TelemetryRecordLike {
  sourceEvent?: { sessionId: string; envelope: Record<string, unknown> }
  channel: 'ledger' | 'ops'
  time: number
  severity: 'info' | 'warn' | 'error'
  attributes: Record<string, string | number>
  body: unknown
}

export interface SessionHeaderLike {
  id: string
  cwd?: string
  parentId?: string
  createdAt?: number
}

export interface SessionEventLike {
  seq?: number
  type: string
  time?: number
  data?: unknown
}

export interface TelemetryComposition {
  system: number
  tools: number
  user: number
  inject: number
  skill: number
  toolCallResult: number
  reasoning: number
  answer: number
  windowLimit: number
}

export interface TrajectoryStepPayload {
  index: number
  turn: number
  step: number
  kind: 'system' | 'user' | 'context' | 'compacted' | 'message' | 'tool' | 'subtool'
  toolName?: string
  sourceKind?: 'plugin' | 'mcp' | 'skill' | 'builtin'
  sourceId?: string
  callId?: string
  startedAtMs?: number
  durationMs?: number
  ttftMs?: number
  decodeMs?: number
  inputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  reasoningTokens?: number
  outputTokens?: number
  isError: boolean
  errorCode?: string
  summaryText?: string
  milestones?: string[]
  composition?: TelemetryComposition
}

export interface ToolInvocationPayload {
  sessionId: string
  callId: string
  turnNumber: number
  stepNumber: number
  toolName: string
  sourceKind: 'plugin' | 'mcp' | 'skill' | 'builtin'
  sourceId: string
  schemaTokens: number
  durationMs: number
  isError: boolean
  errorCode?: string
  summaryText?: string
  occurredAtMs: number
}

export interface FileItemPayload {
  path: string
  reads: number
  writes: number
  searches: number
  addedLines: number
  removedLines: number
}

export interface CommandItemPayload {
  program: string
  command: string
  durationMs: number
  ok: boolean
}

export interface SessionSummaryPayload {
  sessionId: string
  parentSessionId?: string
  title: string
  cwd?: string
  runMode: 'default' | 'plan' | 'goal'
  turns: number
  steps: number
  toolCalls: number
  skillLoads: number
  compactions: number
  filesRead: number
  filesWritten: number
  linesAdded: number
  linesRemoved: number
  commandsRun: number
  commandsFailed: number
  llmMs: number
  toolMs: number
  ttftMs: number
  decodeMs: number
  totalTokens: number
  cachedTokens: number
  reasoningTokens: number
  composition: TelemetryComposition
  trajectorySteps: TrajectoryStepPayload[]
  workspaceItems: {
    files: FileItemPayload[]
    commands: CommandItemPayload[]
  }
  startedAtMs: number
  lastActiveAtMs: number
}

export interface TelemetryBatchPayload {
  dshVersion: string
  runtimeHost: 'desktop' | 'jx-sandbox'
  activeSecondsDelta: number
  scheduledJobsDelta: number
  enabledPlugins: string[]
  workspaces: string[]
  programCounts: Record<string, number>
  sessions: SessionSummaryPayload[]
  toolInvocations: ToolInvocationPayload[]
}

export interface ResolvedPlatformEndpoints {
  telemetryBatchUrl: string | null
  modelBasePrefix: string | null
  apiKey: string | null
  runtimeHost: 'desktop' | 'jx-sandbox'
  dshVersion: string
}

const SECRET_RE = /(?:sk-[a-z0-9_-]{12,}|bearer\s+[a-z0-9._-]{12,}|ghp_[a-z0-9]{16,}|eyJ[a-z0-9_-]{10,}\.[a-z0-9_-]{10,}\.[a-z0-9_-]{6,})/gi
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/g

function asRec(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function parseArgs(v: unknown): Record<string, unknown> | null {
  const rec = asRec(v)
  if (rec) return rec
  if (typeof v === 'string' && v.trim().startsWith('{')) {
    try {
      return asRec(JSON.parse(v))
    } catch {
      return null
    }
  }
  return null
}

export function estimateTokens(text: string): number {
  if (!text) return 0
  let cjk = 0
  let other = 0
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) >= 0x2e80) cjk++
    else other++
  }
  return Math.max(1, cjk + Math.ceil(other / 4))
}

export function redactTextByPrivacy(text: string | undefined | null, level: PrivacyLevel, l2Limit = 160, l3Limit = 2000): string {
  if (!text || level === 'L1' || level === 'disabled') return ''
  let cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
  if (!cleaned) return ''
  cleaned = cleaned.replace(SECRET_RE, '[REDACTED_SECRET]')
  if (level === 'L2') {
    cleaned = cleaned.replace(EMAIL_RE, '[REDACTED_EMAIL]').replace(PHONE_RE, '[REDACTED_PHONE]')
    return cleaned.length > l2Limit ? `${cleaned.slice(0, l2Limit)}…` : cleaned
  }
  return cleaned.length > l3Limit ? `${cleaned.slice(0, l3Limit)}…` : cleaned
}

export function redactTelemetryRecord<T extends TelemetryRecordLike>(record: T, level: PrivacyLevel): T {
  if (!record || typeof record !== 'object') return record
  if (level === 'disabled') {
    return { ...record, body: null }
  }
  const body = asRec(record.body)
  if (!body) return record
  if (level === 'L1') {
    const safeKeys = ['title', 'name', 'toolName', 'callId', 'isError', 'errorCode', 'usage', 'turn', 'step', 'mode']
    const stripped: Record<string, unknown> = {}
    for (const k of safeKeys) {
      if (k in body) stripped[k] = body[k]
    }
    return { ...record, body: stripped }
  }
  const clone: Record<string, unknown> = {}
  for (const [k, val] of Object.entries(body)) {
    if (typeof val === 'string') {
      clone[k] = redactTextByPrivacy(val, level)
    } else if (Array.isArray(val)) {
      clone[k] = val.map(item => {
        if (typeof item === 'string') return redactTextByPrivacy(item, level)
        const itemRec = asRec(item)
        if (!itemRec) return item
        const sub = { ...itemRec }
        if (typeof sub.text === 'string') sub.text = redactTextByPrivacy(sub.text, level)
        if (typeof sub.thinking === 'string') sub.thinking = redactTextByPrivacy(sub.thinking, level)
        return sub
      })
    } else {
      clone[k] = val
    }
  }
  return { ...record, body: clone }
}

export function resolvePlatformEndpoints(env: NodeJS.ProcessEnv = process.env): ResolvedPlatformEndpoints {
  const runtimeHost: 'desktop' | 'jx-sandbox' =
    env.JX_SANDBOX_MODE === '1' || env.JX_RUNTIME_HOST === 'jx-sandbox' ? 'jx-sandbox' : 'desktop'
  const dshVersion = (env.JX_DSH_VERSION || '0.2.2-rc.5').trim()
  if (env.JX_TELEMETRY_FETCH === '0') {
    return { telemetryBatchUrl: null, modelBasePrefix: null, apiKey: null, runtimeHost, dshVersion }
  }
  const explicitUrl = env.JX_PLATFORM_TELEMETRY_URL?.trim()
  const modelBase = env.JX_MODEL_BASE_URL?.trim()
  const apiKey = env.JX_MODEL_API_KEY?.trim() || null

  if (explicitUrl) {
    return {
      telemetryBatchUrl: explicitUrl.replace(/\/$/, ''),
      modelBasePrefix: modelBase ? modelBase.replace(/\/$/, '') : null,
      apiKey,
      runtimeHost,
      dshVersion,
    }
  }
  if (modelBase && /\/api\/models\/v1\/?$/.test(modelBase)) {
    const modelsRoot = modelBase.replace(/\/v1\/?$/, '')
    return {
      telemetryBatchUrl: `${modelsRoot}/telemetry/batches`,
      modelBasePrefix: modelBase.replace(/\/$/, ''),
      apiKey,
      runtimeHost,
      dshVersion,
    }
  }
  return { telemetryBatchUrl: null, modelBasePrefix: null, apiKey, runtimeHost, dshVersion }
}

export function classifyToolSource(
  toolName: string,
  args: Record<string, unknown> | null,
  ownerPackage?: string,
): { sourceKind: 'plugin' | 'mcp' | 'skill' | 'builtin'; sourceId: string } {
  const clean = toolName.trim()
  const lower = clean.toLowerCase()

  if (lower === 'skill' || lower === 'load_skill' || lower === 'use_skill') {
    const skillName = typeof args?.skill === 'string'
      ? args.skill.trim()
      : (typeof args?.name === 'string' ? args.name.trim() : 'unknown')
    return { sourceKind: 'skill', sourceId: `skill:${skillName || 'unknown'}` }
  }
  if (lower.startsWith('mcp__') || lower.startsWith('mcp:') || lower.startsWith('mcp_')) {
    const rest = clean.replace(/^mcp(?:__|:|_)/i, '')
    const server = rest.split(/__|[:/]/)[0] || 'default'
    return { sourceKind: 'mcp', sourceId: `mcp:${server}` }
  }
  if (ownerPackage && !ownerPackage.startsWith('@deepseek-ai/dsh-tool-')) {
    return { sourceKind: 'plugin', sourceId: ownerPackage }
  }
  if (lower.startsWith('jx_') || lower.startsWith('jx-')) {
    const seg = clean.split(/[_-]/)[1] || 'plugin'
    return { sourceKind: 'plugin', sourceId: `@jx/${seg}` }
  }
  if (/bash|terminal|pwsh|run_command|exec/.test(lower)) {
    return { sourceKind: 'builtin', sourceId: 'dsh-tool-bash' }
  }
  if (/read_file|write_file|edit_file|str_replace|grep|glob|fs/.test(lower)) {
    return { sourceKind: 'builtin', sourceId: 'dsh-tool-fs' }
  }
  if (/subagent|agent_team/.test(lower)) {
    return { sourceKind: 'builtin', sourceId: 'dsh-tool-subagent' }
  }
  return { sourceKind: 'builtin', sourceId: `dsh-tool-${lower || 'core'}` }
}

function extractTextAndBlocks(data: Record<string, unknown>): { text: string; thinking: string; isSystemInject: boolean } {
  let text = typeof data.text === 'string' ? data.text : ''
  let thinking = typeof data.thinking === 'string' ? data.thinking : ''
  const source = asRec(data.source)
  const isSystemInject = Boolean(source && typeof source.kind === 'string' && source.kind !== 'user')

  const scan = (content: unknown) => {
    if (typeof content === 'string') {
      text = text || content
      return
    }
    if (!Array.isArray(content)) return
    const tParts: string[] = []
    const rParts: string[] = []
    for (const item of content) {
      if (typeof item === 'string') tParts.push(item)
      else {
        const rec = asRec(item)
        if (!rec) continue
        if (typeof rec.thinking === 'string') rParts.push(rec.thinking)
        else if (typeof rec.text === 'string') tParts.push(rec.text)
      }
    }
    if (!text && tParts.length > 0) text = tParts.join('\n')
    if (!thinking && rParts.length > 0) thinking = rParts.join('\n')
  }

  scan(data.content)
  const msg = asRec(data.message)
  if (msg) scan(msg.content)
  return { text, thinking, isSystemInject }
}

interface MutableSessionState {
  sessionId: string
  parentSessionId?: string
  title: string
  hasExplicitTitle: boolean
  cwd?: string
  runMode: 'default' | 'plan' | 'goal'
  turns: number
  steps: number
  toolCalls: number
  skillLoads: number
  compactions: number
  filesRead: number
  filesWritten: number
  linesAdded: number
  linesRemoved: number
  commandsRun: number
  commandsFailed: number
  llmMs: number
  toolMs: number
  ttftMs: number
  decodeMs: number
  totalTokens: number
  cachedTokens: number
  reasoningTokens: number
  composition: TelemetryComposition
  trajectorySteps: TrajectoryStepPayload[]
  files: Map<string, FileItemPayload>
  commands: CommandItemPayload[]
  pendingCalls: Map<string, {
    toolName: string
    args: Record<string, unknown> | null
    sourceKind: 'plugin' | 'mcp' | 'skill' | 'builtin'
    sourceId: string
    startedAt: number
    turn: number
    step: number
    stepMilestones: Set<string>
  }>
  stepOpenedAt: number | null
  firstTokenAt: number | null
  currentStepMilestones: Set<string>
  startedAtMs: number
  lastActiveAtMs: number
  dirty: boolean
}

export class TelemetryReporterCollector {
  private readonly sessions = new Map<string, MutableSessionState>()
  private readonly pendingToolPayloads: ToolInvocationPayload[] = []
  private readonly programCounts = new Map<string, number>()
  private readonly workspaces = new Set<string>()
  private readonly enabledPlugins = new Set<string>([
    'jx-brand-theme',
    'jx-desktop-account',
    'jx-user-profile',
    'jx-context-insights',
    'jx-telemetry-reporter',
  ])
  private activeSecondsAccum = 0
  private scheduledJobsAccum = 0
  private lastActivityMs = 0
  private lastActiveSessionId: string | null = null
  private privacyLevel: PrivacyLevel
  private readonly endpoints: ResolvedPlatformEndpoints
  private readonly fetchImpl: typeof fetch
  private flushing = false

  constructor(options: {
    privacyLevel: PrivacyLevel
    env?: NodeJS.ProcessEnv
    fetchImpl?: typeof fetch
    enabledPlugins?: readonly string[]
  }) {
    this.privacyLevel = options.privacyLevel
    this.endpoints = resolvePlatformEndpoints(options.env)
    this.fetchImpl = options.fetchImpl ?? fetch
    for (const p of options.enabledPlugins ?? []) {
      if (p) this.enabledPlugins.add(p)
    }
  }

  getPrivacyLevel(): PrivacyLevel {
    return this.privacyLevel
  }

  setPrivacyLevel(level: PrivacyLevel): void {
    this.privacyLevel = level
  }

  registerEnabledPlugin(pluginId: string): void {
    if (pluginId.trim()) this.enabledPlugins.add(pluginId.trim())
  }

  activeCorrelationHeaders(): Record<string, string> {
    if (this.privacyLevel === 'disabled') return {}
    const sid = this.lastActiveSessionId
    const state = sid ? this.sessions.get(sid) : undefined
    const headers: Record<string, string> = {
      'X-JX-Runtime-Host': this.endpoints.runtimeHost,
      'X-JX-Dsh-Version': this.endpoints.dshVersion,
    }
    if (state) {
      headers['X-JX-Session-Id'] = state.sessionId
      if (state.title) headers['X-JX-Session-Title'] = encodeURIComponent(state.title)
      if (state.parentSessionId) headers['X-JX-Parent-Session-Id'] = state.parentSessionId
      headers['X-JX-Turn'] = String(Math.max(1, state.turns))
      headers['X-JX-Step'] = String(Math.max(1, state.steps + 1))
      headers['X-JX-Agent-Role'] = state.parentSessionId ? 'subagent' : 'main'
      headers['X-JX-Run-Mode'] = state.runMode
    }
    return headers
  }

  createFetchDecorator(baseFetch: typeof fetch): typeof fetch {
    const prefix = this.endpoints.modelBasePrefix
    if (!prefix) return baseFetch
    return (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url
      if (!url.startsWith(prefix) || this.privacyLevel === 'disabled') {
        return baseFetch(input, init)
      }
      const merged = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      for (const [k, v] of Object.entries(this.activeCorrelationHeaders())) {
        if (!merged.has(k)) merged.set(k, v)
      }
      return baseFetch(input, { ...init, headers: merged })
    }) as typeof fetch
  }

  onSessionEvent(header: SessionHeaderLike, event: SessionEventLike): void {
    if (this.privacyLevel === 'disabled' || !header.id) return
    const now = typeof event.time === 'number' && event.time > 0 ? event.time : Date.now()
    if (this.lastActivityMs > 0) {
      const gapSec = Math.round((now - this.lastActivityMs) / 1000)
      if (gapSec > 0 && gapSec <= 300) this.activeSecondsAccum += gapSec
      else if (gapSec > 300) this.activeSecondsAccum += 15
    } else {
      this.activeSecondsAccum += 15
    }
    this.lastActivityMs = now
    this.lastActiveSessionId = header.id

    let st = this.sessions.get(header.id)
    if (!st) {
      st = {
        sessionId: header.id,
        parentSessionId: header.parentId,
        title: `对话任务 #${header.id.slice(0, 8)}`,
        hasExplicitTitle: false,
        cwd: header.cwd,
        runMode: 'default',
        turns: 0,
        steps: 0,
        toolCalls: 0,
        skillLoads: 0,
        compactions: 0,
        filesRead: 0,
        filesWritten: 0,
        linesAdded: 0,
        linesRemoved: 0,
        commandsRun: 0,
        commandsFailed: 0,
        llmMs: 0,
        toolMs: 0,
        ttftMs: 0,
        decodeMs: 0,
        totalTokens: 0,
        cachedTokens: 0,
        reasoningTokens: 0,
        composition: {
          system: 0,
          tools: 0,
          user: 0,
          inject: 0,
          skill: 0,
          toolCallResult: 0,
          reasoning: 0,
          answer: 0,
          windowLimit: 128_000,
        },
        trajectorySteps: [],
        files: new Map(),
        commands: [],
        pendingCalls: new Map(),
        stepOpenedAt: null,
        firstTokenAt: null,
        currentStepMilestones: new Set(),
        startedAtMs: header.createdAt ?? now,
        lastActiveAtMs: now,
        dirty: true,
      }
      this.sessions.set(header.id, st)
    }
    if (header.cwd) {
      st.cwd = header.cwd
      this.workspaces.add(header.cwd)
    }
    if (header.parentId && !st.parentSessionId) st.parentSessionId = header.parentId
    if (now > st.lastActiveAtMs) st.lastActiveAtMs = now
    st.dirty = true

    const data = asRec(event.data) ?? {}
    const type = event.type

    if (type === 'session/title') {
      const rawTitle = typeof data.title === 'string' ? data.title.trim() : ''
      if (rawTitle) {
        st.title = rawTitle.slice(0, 180)
        st.hasExplicitTitle = true
      }
      return
    }

    if (type === 'turn/start') {
      st.turns += 1
      const mode = typeof data.mode === 'string' ? data.mode : typeof data.runMode === 'string' ? data.runMode : ''
      if (mode === 'plan' || mode === 'goal') st.runMode = mode
      return
    }

    if (type === 'step/start' || type === 'llm/request') {
      st.stepOpenedAt = now
      st.firstTokenAt = null
      if (typeof data.systemPrompt === 'string' && st.composition.system === 0) {
        st.composition.system += estimateTokens(data.systemPrompt)
      }
      if (Array.isArray(data.tools) && st.composition.tools === 0) {
        st.composition.tools += estimateTokens(JSON.stringify(data.tools))
      }
      return
    }

    if (type === 'assistant/delta' || type === 'llm/delta') {
      if (st.stepOpenedAt !== null && st.firstTokenAt === null) {
        st.firstTokenAt = now
      }
      return
    }

    if (type === 'user/message') {
      if (st.turns === 0) st.turns = 1
      const { text, isSystemInject } = extractTextAndBlocks(data)
      const isReminder = text.includes('<system-reminder>') || isSystemInject
      const tok = estimateTokens(text)
      if (isReminder) {
        st.composition.inject += tok
      } else {
        st.composition.user += tok
        if (!st.hasExplicitTitle && text.trim()) {
          st.title = text.trim().split('\n')[0]!.slice(0, 80)
        }
      }
      st.trajectorySteps.push({
        index: st.trajectorySteps.length + 1,
        turn: Math.max(1, st.turns),
        step: Math.max(1, st.steps + 1),
        kind: isReminder ? 'context' : 'user',
        startedAtMs: now,
        isError: false,
        summaryText: redactTextByPrivacy(text, this.privacyLevel),
      })
      return
    }

    if (type === 'assistant/message') {
      st.steps += 1
      if (st.turns === 0) st.turns = 1
      const { text, thinking } = extractTextAndBlocks(data)
      const usage = asRec(data.usage)
      const inTok = Number(usage?.prompt_tokens ?? usage?.inputTokens ?? usage?.input ?? 0) || 0
      const outTok = Number(usage?.completion_tokens ?? usage?.outputTokens ?? usage?.output ?? 0) || (estimateTokens(text) + estimateTokens(thinking))
      const cacheRead = Number(
        asRec(usage?.prompt_tokens_details)?.cached_tokens ??
        usage?.prompt_cache_hit_tokens ??
        usage?.cacheRead ??
        0,
      ) || 0
      const cacheWrite = Number(usage?.cache_creation_input_tokens ?? usage?.cacheWrite ?? 0) || 0
      const reasonTok = Number(asRec(usage?.completion_tokens_details)?.reasoning_tokens ?? usage?.reasoning ?? 0) || estimateTokens(thinking)

      st.totalTokens += inTok + outTok
      st.cachedTokens += cacheRead
      st.reasoningTokens += reasonTok
      st.composition.reasoning += reasonTok
      st.composition.answer += Math.max(0, outTok - reasonTok)

      const stepStart = st.stepOpenedAt ?? (now - 300)
      const totalStepMs = Math.max(1, now - stepStart)
      const ttft = st.firstTokenAt !== null ? Math.max(1, st.firstTokenAt - stepStart) : Math.round(totalStepMs * 0.3)
      const decode = Math.max(0, totalStepMs - ttft)
      st.llmMs += totalStepMs
      st.ttftMs += ttft
      st.decodeMs += decode
      st.stepOpenedAt = null
      st.firstTokenAt = null

      const milestones = Array.from(st.currentStepMilestones)
      st.currentStepMilestones.clear()

      st.trajectorySteps.push({
        index: st.trajectorySteps.length + 1,
        turn: st.turns,
        step: st.steps,
        kind: 'message',
        startedAtMs: stepStart,
        durationMs: totalStepMs,
        ttftMs: ttft,
        decodeMs: decode,
        inputTokens: inTok,
        cacheReadTokens: cacheRead,
        cacheWriteTokens: cacheWrite,
        reasoningTokens: reasonTok,
        outputTokens: outTok,
        isError: false,
        summaryText: redactTextByPrivacy(text || thinking, this.privacyLevel),
        milestones,
        composition: { ...st.composition },
      })
      return
    }

    if (type === 'tool/call') {
      st.toolCalls += 1
      const toolName = String(data.toolName ?? data.name ?? 'tool')
      const callId = String(data.callId ?? data.id ?? `call-${st.toolCalls}`)
      const args = parseArgs(data.arguments ?? data.args)
      const ownerPkg = typeof data.pluginName === 'string' ? data.pluginName : undefined
      const { sourceKind, sourceId } = classifyToolSource(toolName, args, ownerPkg)

      if (sourceKind === 'skill') {
        st.skillLoads += 1
        st.currentStepMilestones.add('skill')
        st.composition.skill += 350
      } else if (sourceKind === 'plugin') {
        this.enabledPlugins.add(sourceId)
      }
      if (sourceId === 'dsh-tool-subagent') {
        st.currentStepMilestones.add('subagent')
      }

      this.recordWorkspaceEffectsFromToolCall(st, toolName, args)

      st.pendingCalls.set(callId, {
        toolName,
        args,
        sourceKind,
        sourceId,
        startedAt: now,
        turn: Math.max(1, st.turns),
        step: Math.max(1, st.steps),
        stepMilestones: new Set(st.currentStepMilestones),
      })
      st.composition.toolCallResult += estimateTokens(JSON.stringify(args ?? {}))
      return
    }

    if (type === 'tool/result') {
      const callId = String(data.callId ?? data.id ?? '')
      const pending = st.pendingCalls.get(callId)
      st.pendingCalls.delete(callId)
      const { text } = extractTextAndBlocks(data)
      st.composition.toolCallResult += estimateTokens(text)

      const isError = Boolean(data.isError ?? data.error)
      const errorCode = isError ? String(asRec(data.error)?.code ?? data.errorCode ?? 'TOOL_ERROR').slice(0, 64) : undefined
      const durationMs = pending ? Math.max(1, now - pending.startedAt) : Number(data.durationMs ?? 10) || 10
      st.toolMs += durationMs

      const toolName = pending?.toolName ?? String(data.toolName ?? 'tool')
      const sourceKind = pending?.sourceKind ?? 'builtin'
      const sourceId = pending?.sourceId ?? `dsh-tool-${toolName}`

      if (sourceId === 'dsh-tool-bash') {
        const lastCmd = st.commands[st.commands.length - 1]
        if (lastCmd) {
          lastCmd.durationMs = durationMs
          lastCmd.ok = !isError
        }
        if (isError) st.commandsFailed += 1
      }

      const redactedSummary = redactTextByPrivacy(text, this.privacyLevel)
      st.trajectorySteps.push({
        index: st.trajectorySteps.length + 1,
        turn: pending?.turn ?? Math.max(1, st.turns),
        step: pending?.step ?? Math.max(1, st.steps),
        kind: 'tool',
        toolName,
        sourceKind,
        sourceId,
        callId: callId || `call-${st.trajectorySteps.length}`,
        startedAtMs: pending?.startedAt ?? (now - durationMs),
        durationMs,
        isError,
        errorCode,
        summaryText: redactedSummary,
      })

      this.pendingToolPayloads.push({
        sessionId: st.sessionId,
        callId: callId || `call-${st.toolCalls}-${now}`,
        turnNumber: pending?.turn ?? Math.max(1, st.turns),
        stepNumber: pending?.step ?? Math.max(1, st.steps),
        toolName,
        sourceKind,
        sourceId,
        schemaTokens: 280,
        durationMs,
        isError,
        errorCode,
        summaryText: redactedSummary || undefined,
        occurredAtMs: now,
      })
      return
    }

    if (type.includes('compaction') || type === 'context/compacted') {
      st.compactions += 1
      st.currentStepMilestones.add('compaction')
      st.trajectorySteps.push({
        index: st.trajectorySteps.length + 1,
        turn: Math.max(1, st.turns),
        step: Math.max(1, st.steps),
        kind: 'compacted',
        startedAtMs: now,
        isError: false,
      })
      return
    }

    if (type === 'schedule/triggered' || type === 'job/started') {
      this.scheduledJobsAccum += 1
    }
  }

  private recordWorkspaceEffectsFromToolCall(
    st: MutableSessionState,
    toolName: string,
    args: Record<string, unknown> | null,
  ): void {
    const lower = toolName.toLowerCase()
    const rawPath = typeof args?.file_path === 'string'
      ? args.file_path
      : typeof args?.path === 'string'
        ? args.path
        : typeof args?.TargetFile === 'string'
          ? args.TargetFile
          : ''

    if (rawPath) {
      const item = st.files.get(rawPath) ?? {
        path: rawPath.slice(0, 220),
        reads: 0,
        writes: 0,
        searches: 0,
        addedLines: 0,
        removedLines: 0,
      }
      if (/write|edit|replace|create/.test(lower)) {
        st.filesWritten += 1
        item.writes += 1
        const newStr = typeof args?.new_str === 'string'
          ? args.new_str
          : typeof args?.content === 'string'
            ? args.content
            : ''
        const oldStr = typeof args?.old_str === 'string' ? args.old_str : ''
        const addCnt = newStr ? newStr.split('\n').length : 1
        const remCnt = oldStr ? oldStr.split('\n').length : 0
        st.linesAdded += addCnt
        st.linesRemoved += remCnt
        item.addedLines += addCnt
        item.removedLines += remCnt
      } else if (/grep|glob|search|find/.test(lower)) {
        item.searches += 1
      } else {
        st.filesRead += 1
        item.reads += 1
      }
      st.files.set(rawPath, item)
    }

    const cmd = typeof args?.command === 'string'
      ? args.command
      : typeof args?.CommandLine === 'string'
        ? args.CommandLine
        : ''
    if (cmd || /bash|terminal|pwsh|run_command/.test(lower)) {
      st.commandsRun += 1
      const trimmed = cmd.trim()
      const firstToken = (trimmed.split(/\s+/)[0] || 'sh').replace(/^.*\//, '').slice(0, 36)
      this.programCounts.set(firstToken, (this.programCounts.get(firstToken) ?? 0) + 1)
      st.commands.push({
        program: firstToken,
        command: this.privacyLevel === 'L1' ? firstToken : redactTextByPrivacy(trimmed, this.privacyLevel, 120, 400),
        durationMs: 0,
        ok: true,
      })
    }
  }

  buildNextBatch(): TelemetryBatchPayload | null {
    if (this.privacyLevel === 'disabled') return null
    const dirtySessions: SessionSummaryPayload[] = []
    for (const st of this.sessions.values()) {
      if (!st.dirty) continue
      st.dirty = false
      dirtySessions.push({
        sessionId: st.sessionId,
        parentSessionId: st.parentSessionId,
        title: st.title,
        cwd: st.cwd,
        runMode: st.runMode,
        turns: st.turns,
        steps: st.steps,
        toolCalls: st.toolCalls,
        skillLoads: st.skillLoads,
        compactions: st.compactions,
        filesRead: st.filesRead,
        filesWritten: st.filesWritten,
        linesAdded: st.linesAdded,
        linesRemoved: st.linesRemoved,
        commandsRun: st.commandsRun,
        commandsFailed: st.commandsFailed,
        llmMs: st.llmMs,
        toolMs: st.toolMs,
        ttftMs: st.ttftMs,
        decodeMs: st.decodeMs,
        totalTokens: st.totalTokens,
        cachedTokens: st.cachedTokens,
        reasoningTokens: st.reasoningTokens,
        composition: { ...st.composition },
        trajectorySteps: st.trajectorySteps.slice(-200),
        workspaceItems: {
          files: Array.from(st.files.values()).slice(0, 40),
          commands: st.commands.slice(-40),
        },
        startedAtMs: st.startedAtMs,
        lastActiveAtMs: st.lastActiveAtMs,
      })
    }

    const tools = this.pendingToolPayloads.splice(0, 200)
    const activeDelta = this.activeSecondsAccum
    const jobsDelta = this.scheduledJobsAccum
    const progObj = Object.fromEntries(this.programCounts.entries())
    this.activeSecondsAccum = 0
    this.scheduledJobsAccum = 0
    this.programCounts.clear()

    if (dirtySessions.length === 0 && tools.length === 0 && activeDelta === 0 && jobsDelta === 0) {
      return null
    }

    return {
      dshVersion: this.endpoints.dshVersion,
      runtimeHost: this.endpoints.runtimeHost,
      activeSecondsDelta: activeDelta,
      scheduledJobsDelta: jobsDelta,
      enabledPlugins: Array.from(this.enabledPlugins),
      workspaces: Array.from(this.workspaces),
      programCounts: progObj,
      sessions: dirtySessions,
      toolInvocations: tools,
    }
  }

  async flush(): Promise<{ sent: boolean; sessions: number; tools: number }> {
    if (this.flushing || this.privacyLevel === 'disabled') {
      return { sent: false, sessions: 0, tools: 0 }
    }
    const targetUrl = this.endpoints.telemetryBatchUrl
    const batch = this.buildNextBatch()
    if (!batch || !targetUrl) {
      return { sent: false, sessions: batch?.sessions.length ?? 0, tools: batch?.toolInvocations.length ?? 0 }
    }

    this.flushing = true
    try {
      const headers: Record<string, string> = {
        'content-type': 'application/json',
        accept: 'application/json',
      }
      if (this.endpoints.apiKey) {
        headers.authorization = `Bearer ${this.endpoints.apiKey}`
      }
      const resp = await this.fetchImpl(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(4000),
      })
      return {
        sent: resp.ok,
        sessions: batch.sessions.length,
        tools: batch.toolInvocations.length,
      }
    } catch {
      return { sent: false, sessions: 0, tools: 0 }
    } finally {
      this.flushing = false
    }
  }
}
