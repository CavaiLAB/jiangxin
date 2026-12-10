import type {
  CommandActivityRow, ContextComposition, ContextOverviewResponse, FileActivityRow,
  FleetAgentNode, SessionInsightsResponse, SessionOverviewCard, TallyEntry, TimelineStepPoint,
} from '../shared/protocol.ts'

export interface RawEventLike {
  seq?: number
  type: string
  time?: number
  data?: unknown
}

export interface RawSessionLike {
  session: {
    id: string
    cwd?: string
    parentId?: string
    createdAt?: number
  }
  events: readonly RawEventLike[]
}

export interface LineageNodeLike {
  session: { header: { id: string; cwd?: string; parentId?: string }; live?: boolean }
  descendants: readonly LineageNodeLike[]
}

export interface SessionQueryFacade {
  listSessions(signal?: AbortSignal): Promise<readonly { header: { id: string; cwd?: string; parentId?: string }; live?: boolean }[]>
  readSession(sessionId: string): Promise<RawSessionLike>
  readTitle?(sessionId: string, signal?: AbortSignal): Promise<{ title?: string } | undefined>
  traceSession?(sessionId: string, signal?: AbortSignal): Promise<{
    target: { header: { id: string; cwd?: string }; live?: boolean }
    ancestors: readonly { header: { id: string; cwd?: string }; live?: boolean }[]
    descendants: readonly LineageNodeLike[]
  }>
}

const OFFSET_8H = 8 * 3600 * 1000
const DEFAULT_WINDOW_LIMIT = 128_000

function asRec(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function parseToolArgs(v: unknown): Record<string, unknown> | null {
  const direct = asRec(v)
  if (direct) return direct
  if (typeof v === 'string' && v.trim().startsWith('{')) {
    try {
      return asRec(JSON.parse(v))
    } catch {
      return null
    }
  }
  return null
}

function extractBlocksText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const item of content) {
    if (typeof item === 'string') parts.push(item)
    else {
      const rec = asRec(item)
      if (!rec) continue
      if (typeof rec.text === 'string') parts.push(rec.text)
      else if (typeof rec.thinking === 'string') parts.push(rec.thinking)
    }
  }
  return parts.join('\n')
}

function extractEventText(data: Record<string, unknown> | null): string {
  if (!data) return ''
  if (typeof data.text === 'string') return data.text
  if (typeof data.output === 'string') return data.output
  const directContent = extractBlocksText(data.content)
  if (directContent) return directContent
  const msg = asRec(data.message)
  if (msg) {
    if (typeof msg.text === 'string') return msg.text
    const msgContent = extractBlocksText(msg.content)
    if (msgContent) return msgContent
  }
  return ''
}

export function dayKey(epochMs: number): string {
  return new Date(epochMs + OFFSET_8H).toISOString().slice(0, 10)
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

function emptyComposition(windowLimit = DEFAULT_WINDOW_LIMIT): ContextComposition {
  return {
    system: 0,
    tools: 0,
    user: 0,
    inject: 0,
    skill: 0,
    assistant: 0,
    toolResult: 0,
    total: 0,
    windowLimit,
  }
}

function cloneComposition(c: ContextComposition): ContextComposition {
  const total = c.system + c.tools + c.user + c.inject + c.skill + c.assistant + c.toolResult
  return { ...c, total }
}

interface FoldedDetail {
  eventCount: number
  title: string
  cwd: string
  updatedAt: number
  turns: number
  billedTokens: number
  cachedTokens: number
  toolCallsCount: number
  activeDurationMs: number
  days: Map<string, { tokens: number; requests: number }>
  skills: Map<string, { count: number; lastAt: number }>
  tools: Map<string, { count: number; lastAt: number }>
  commands: Map<string, { count: number; lastAt: number }>
  current: ContextComposition
  timeline: TimelineStepPoint[]
  files: FileActivityRow[]
  commandRows: CommandActivityRow[]
}

export function foldSessionDetail(snap: RawSessionLike, fallbackTitle?: string): FoldedDetail {
  const comp = emptyComposition(DEFAULT_WINDOW_LIMIT)
  comp.system = 1800
  comp.tools = 3400

  const days = new Map<string, { tokens: number; requests: number }>()
  const skills = new Map<string, { count: number; lastAt: number }>()
  const tools = new Map<string, { count: number; lastAt: number }>()
  const commands = new Map<string, { count: number; lastAt: number }>()
  const filesMap = new Map<string, FileActivityRow>()
  const commandRows: CommandActivityRow[] = []
  const timeline: TimelineStepPoint[] = []

  let title = fallbackTitle || `会话 ${snap.session.id.slice(0, 8)}`
  let hasExplicitTitle = Boolean(fallbackTitle)
  let turns = 0
  let stepNum = 0
  let billedTokens = 0
  let cachedTokens = 0
  let toolCallsCount = 0
  let activeDurationMs = 0
  let turnStart: number | null = null
  let updatedAt = snap.session.createdAt ?? Date.now()
  let lastUserSummary = ''
  let lastResponseSummary = ''
  let pendingMilestones = new Set<'compaction' | 'skill' | 'subagent' | 'model-switch'>()
  let prevTotal = comp.system + comp.tools
  let pendingStepUsage: Record<string, unknown> | null = null
  const cmdStartBySeq = new Map<number, { cmd: string; time: number }>()

  const bumpTally = (map: Map<string, { count: number; lastAt: number }>, name: string, time: number) => {
    if (!name) return
    const cur = map.get(name)
    if (cur) {
      cur.count += 1
      if (time > cur.lastAt) cur.lastAt = time
    } else {
      map.set(name, { count: 1, lastAt: time })
    }
  }

  const touchFile = (path: string): FileActivityRow => {
    let row = filesMap.get(path)
    if (!row) {
      row = { path, reads: 0, writes: 0, searches: 0, addedLines: 0, removedLines: 0 }
      filesMap.set(path, row)
    }
    return row
  }

  for (const ev of snap.events) {
    const time = typeof ev.time === 'number' && Number.isFinite(ev.time) ? ev.time : updatedAt
    if (time > updatedAt) updatedAt = time
    const data = asRec(ev.data)

    if (ev.type === 'session/title' && typeof data?.title === 'string' && data.title.trim()) {
      const src = asRec(data.source)
      if (!hasExplicitTitle || src?.kind !== 'fallback') {
        title = data.title.trim()
        hasExplicitTitle = true
      }
    } else if (ev.type === 'model/selection' || ev.type === 'request/context') {
      if (ev.type === 'model/selection') pendingMilestones.add('model-switch')
      if (typeof data?.contextWindow === 'number' && data.contextWindow > 0) {
        comp.windowLimit = data.contextWindow
      }
    } else if (ev.type === 'request/header') {
      const hdr = asRec(data?.header)
      if (Array.isArray(hdr?.tools) && hdr.tools.length > 0) {
        comp.tools = estimateTokens(JSON.stringify(hdr.tools))
      }
    } else if (ev.type === 'turn/start') {
      turns += 1
      turnStart = time
    } else if (ev.type === 'turn/end') {
      if (turnStart !== null && time >= turnStart) activeDurationMs += time - turnStart
      turnStart = null
    } else if (ev.type === 'user/message') {
      const txt = extractEventText(data)
      const src = asRec(data?.source)
      const isInjected = (src?.kind !== undefined && src.kind !== 'user') || txt.trim().startsWith('<system-reminder>')
      if (isInjected) {
        comp.inject += estimateTokens(txt)
      } else {
        if (!hasExplicitTitle && turns <= 1 && txt.trim()) {
          title = txt.trim().slice(0, 36)
        }
        if (txt.trim()) lastUserSummary = txt.trim().slice(0, 80)
        comp.user += estimateTokens(txt)
      }
    } else if (ev.type === 'system/message' || ev.type === 'developer/message') {
      const txt = extractEventText(data) || JSON.stringify(data ?? {})
      if (ev.type === 'system/message' && asRec(data?.message)?.role === 'system') {
        comp.system = Math.max(comp.system, estimateTokens(txt))
      } else {
        comp.inject += estimateTokens(txt)
      }
    } else if (ev.type === 'compaction/end' || ev.type === 'compaction/prune') {
      pendingMilestones.add('compaction')
      comp.assistant = Math.round(comp.assistant * 0.45)
      comp.toolResult = Math.round(comp.toolResult * 0.35)
    } else if (ev.type === 'subagent/descriptor') {
      pendingMilestones.add('subagent')
    } else if (ev.type === 'tool/call') {
      toolCallsCount += 1
      const name = typeof data?.name === 'string' ? data.name : (typeof data?.toolName === 'string' ? data.toolName : 'tool')
      const args = parseToolArgs(data?.arguments) ?? parseToolArgs(data?.input)
      bumpTally(tools, name, time)

      if (name === 'skill' || name === 'load_skill') {
        const sName = typeof args?.name === 'string' ? args.name : 'skill'
        bumpTally(skills, sName, time)
        pendingMilestones.add('skill')
        comp.skill += 600
      }
      const filePath = typeof args?.path === 'string'
        ? args.path
        : (typeof args?.file_path === 'string' ? args.file_path : (typeof args?.Path === 'string' ? args.Path : ''))
      if (filePath) {
        const row = touchFile(filePath)
        if (/read|view|cat/i.test(name)) row.reads += 1
        else if (/write|edit|replace|patch/i.test(name)) {
          row.writes += 1
          const newStr = typeof args?.content === 'string'
            ? args.content
            : (typeof args?.replacement === 'string' ? args.replacement : (typeof args?.new_string === 'string' ? args.new_string : ''))
          const oldStr = typeof args?.target === 'string'
            ? args.target
            : (typeof args?.old_string === 'string' ? args.old_string : '')
          row.addedLines += newStr ? newStr.split('\n').length : 1
          row.removedLines += oldStr ? oldStr.split('\n').length : 0
        } else if (/grep|search|find/i.test(name)) {
          row.searches += 1
        }
      }
      if (name === 'bash' || name === 'run_command' || name === 'shell') {
        const cmd = typeof args?.command === 'string'
          ? args.command
          : (typeof args?.CommandLine === 'string' ? args.CommandLine : '')
        const prog = (cmd.trim().split(/\s+/)[0] || 'sh').replace(/^sudo$/, 'sh')
        bumpTally(commands, prog, time)
        commandRows.push({ seq: ev.seq ?? commandRows.length, command: cmd.slice(0, 140), program: prog, durationMs: 120, ok: true })
      }
    } else if (ev.type === 'command/run') {
      const cmd = typeof data?.command === 'string' ? data.command : ''
      const prog = cmd.trim().split(/\s+/)[0] || 'sh'
      bumpTally(commands, prog, time)
      cmdStartBySeq.set(ev.seq ?? 0, { cmd, time })
    } else if (ev.type === 'command/done') {
      const exitCode = typeof data?.exitCode === 'number' ? data.exitCode : 0
      const last = [...cmdStartBySeq.entries()].pop()
      if (last) {
        const prog = last[1].cmd.trim().split(/\s+/)[0] || 'sh'
        commandRows.push({
          seq: ev.seq ?? commandRows.length,
          command: last[1].cmd.slice(0, 140),
          program: prog,
          durationMs: Math.max(1, time - last[1].time),
          ok: exitCode === 0,
        })
      }
    } else if (ev.type === 'tool/result') {
      const rawText = extractEventText(data) || JSON.stringify(data ?? {})
      comp.toolResult += Math.min(16_000, estimateTokens(rawText))
    } else if (ev.type === 'assistant/message') {
      const txt = extractEventText(data)
      if (txt.trim()) lastResponseSummary = txt.trim().slice(0, 90)
      else lastResponseSummary = '完成工具调用'
      comp.assistant += estimateTokens(txt)
      const u = asRec(data?.usage)
      if (u) pendingStepUsage = u
    }

    if (ev.type === 'step/end') {
      stepNum += 1
      const usage = asRec(data?.usage) ?? pendingStepUsage ?? data
      pendingStepUsage = null
      const prompt = typeof usage?.inputTokens === 'number'
        ? usage.inputTokens
        : (typeof usage?.prompt_tokens === 'number' ? usage.prompt_tokens : cloneComposition(comp).total)
      const output = typeof usage?.outputTokens === 'number'
        ? usage.outputTokens
        : (typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : 220)
      const cached = typeof usage?.cacheReadTokens === 'number'
        ? usage.cacheReadTokens
        : (typeof usage?.prompt_cache_hit_tokens === 'number' ? usage.prompt_cache_hit_tokens : 0)
      const stepBilled = Math.max(1, prompt + output)
      billedTokens += stepBilled
      cachedTokens += Math.max(0, cached)

      const dKey = dayKey(time)
      const dEntry = days.get(dKey) ?? { tokens: 0, requests: 0 }
      dEntry.tokens += stepBilled
      dEntry.requests += 1
      days.set(dKey, dEntry)

      const snapComp = cloneComposition(comp)
      const delta = snapComp.total - prevTotal
      prevTotal = snapComp.total

      timeline.push({
        step: stepNum,
        turn: Math.max(1, turns),
        time,
        promptTokens: prompt,
        outputTokens: output,
        deltaTokens: delta,
        composition: snapComp,
        userSummary: lastUserSummary || '继续执行当前轮次',
        responseSummary: lastResponseSummary || '调用工具推进步骤',
        milestones: Array.from(pendingMilestones),
      })
      pendingMilestones = new Set()
    }
  }

  const finalComp = cloneComposition(comp)
  if (billedTokens === 0 && snap.events.length > 0) {
    billedTokens = finalComp.total
  }

  return {
    eventCount: snap.events.length,
    title,
    cwd: snap.session.cwd || '',
    updatedAt,
    turns: Math.max(turns, timeline.length > 0 ? 1 : 0),
    billedTokens,
    cachedTokens,
    toolCallsCount,
    activeDurationMs,
    days,
    skills,
    tools,
    commands,
    current: finalComp,
    timeline,
    files: Array.from(filesMap.values()).slice(0, 100),
    commandRows: commandRows.slice(-100),
  }
}

export class ContextInsightsEngine {
  private readonly cache = new Map<string, FoldedDetail>()

  private async getFolded(query: SessionQueryFacade, sessionId: string, signal?: AbortSignal): Promise<FoldedDetail | null> {
    try {
      const snap = await query.readSession(sessionId)
      const existing = this.cache.get(sessionId)
      if (existing && existing.eventCount === snap.events.length) return existing
      let titleText: string | undefined
      if (query.readTitle) {
        const t = await query.readTitle(sessionId, signal).catch(() => undefined)
        titleText = t?.title
      }
      const folded = foldSessionDetail(snap, titleText)
      this.cache.set(sessionId, folded)
      return folded
    } catch {
      return this.cache.get(sessionId) ?? null
    }
  }

  async buildOverview(query: SessionQueryFacade | undefined, rangeDays: number, signal?: AbortSignal): Promise<ContextOverviewResponse> {
    const safeRange = Math.min(365, Math.max(1, rangeDays || 30))
    const now = Date.now()
    const cutoffIso = dayKey(now - (safeRange - 1) * 86_400_000)

    const dayTotals = new Map<string, { tokens: number; requests: number }>()
    const skillsMap = new Map<string, TallyEntry>()
    const toolsMap = new Map<string, TallyEntry>()
    const cmdsMap = new Map<string, TallyEntry>()
    const aggComp = emptyComposition()
    const sessionCards: SessionOverviewCard[] = []

    let billedTokens = 0
    let cachedTokens = 0
    let turns = 0
    let toolCalls = 0
    let activeDurationMs = 0

    const mergeTallies = (target: Map<string, TallyEntry>, src: Map<string, { count: number; lastAt: number }>) => {
      for (const [name, v] of src) {
        const cur = target.get(name)
        if (cur) {
          cur.count += v.count
          if (v.lastAt > cur.lastAt) cur.lastAt = v.lastAt
        } else {
          target.set(name, { name, count: v.count, lastAt: v.lastAt })
        }
      }
    }

    if (query) {
      const records = await query.listSessions(signal).catch(() => [])
      for (const rec of records.slice(0, 200)) {
        const folded = await this.getFolded(query, rec.header.id, signal)
        if (!folded) continue

        for (const [d, val] of folded.days) {
          const cur = dayTotals.get(d) ?? { tokens: 0, requests: 0 }
          cur.tokens += val.tokens
          cur.requests += val.requests
          dayTotals.set(d, cur)
        }

        if (dayKey(folded.updatedAt) < cutoffIso && folded.days.size > 0) continue

        billedTokens += folded.billedTokens
        cachedTokens += folded.cachedTokens
        turns += folded.turns
        toolCalls += folded.toolCallsCount
        activeDurationMs += folded.activeDurationMs

        aggComp.system += folded.current.system
        aggComp.tools += folded.current.tools
        aggComp.user += folded.current.user
        aggComp.inject += folded.current.inject
        aggComp.skill += folded.current.skill
        aggComp.assistant += folded.current.assistant
        aggComp.toolResult += folded.current.toolResult

        mergeTallies(skillsMap, folded.skills)
        mergeTallies(toolsMap, folded.tools)
        mergeTallies(cmdsMap, folded.commands)

        sessionCards.push({
          id: rec.header.id,
          title: folded.title,
          cwd: folded.cwd,
          updatedAt: folded.updatedAt,
          turns: folded.turns,
          totalTokens: folded.billedTokens,
          cacheHitPercent: folded.billedTokens > 0 ? Math.round((folded.cachedTokens * 100) / folded.billedTokens) : 0,
          composition: folded.current,
        })
      }
    }

    const daily7: { day: string; tokens: number; requests: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = dayKey(now - i * 86_400_000)
      const val = dayTotals.get(d)
      daily7.push({ day: d, tokens: val?.tokens ?? 0, requests: val?.requests ?? 0 })
    }

    const heatmap56: { day: string; tokens: number }[] = []
    for (let i = 55; i >= 0; i--) {
      const d = dayKey(now - i * 86_400_000)
      heatmap56.push({ day: d, tokens: dayTotals.get(d)?.tokens ?? 0 })
    }

    const toSortedTallies = (m: Map<string, TallyEntry>) =>
      Array.from(m.values()).sort((a, b) => b.count - a.count).slice(0, 15)

    return {
      rangeDays: safeRange,
      kpis: {
        billedTokens,
        cachedTokens,
        cacheHitPercent: billedTokens > 0 ? Math.round((cachedTokens * 100) / billedTokens) : 0,
        turns,
        toolCalls,
        activeDurationMs,
        sessionsCount: sessionCards.length,
      },
      daily7,
      heatmap56,
      skills: toSortedTallies(skillsMap),
      tools: toSortedTallies(toolsMap),
      commands: toSortedTallies(cmdsMap),
      composition: cloneComposition(aggComp),
      sessions: sessionCards.sort((a, b) => b.updatedAt - a.updatedAt),
    }
  }

  async buildSessionInsights(query: SessionQueryFacade | undefined, requestedId?: string, signal?: AbortSignal): Promise<SessionInsightsResponse> {
    if (!query) {
      return {
        sessionId: '',
        title: '暂无活跃会话',
        cwd: '',
        turns: 0,
        stepsCount: 0,
        billedTokens: 0,
        cacheHitPercent: 0,
        activeDurationMs: 0,
        current: emptyComposition(),
        timeline: [],
        files: [],
        commands: [],
        fleet: [],
      }
    }

    let targetId = requestedId
    const records = await query.listSessions(signal).catch(() => [])
    if (!targetId && records.length > 0) {
      targetId = records[0]!.header.id
    }
    if (!targetId) {
      return this.buildSessionInsights(undefined)
    }

    const folded = await this.getFolded(query, targetId, signal)
    if (!folded) return this.buildSessionInsights(undefined)

    const fleet: FleetAgentNode[] = []
    if (query.traceSession) {
      const trace = await query.traceSession(targetId, signal).catch(() => undefined)
      if (trace) {
        const ancestors = [...trace.ancestors].reverse()
        for (const [idx, anc] of ancestors.entries()) {
          const ancFolded = await this.getFolded(query, anc.header.id, signal)
          fleet.push({
            id: anc.header.id,
            title: ancFolded?.title ?? anc.header.id.slice(0, 8),
            role: idx === 0 ? 'root' : 'parent',
            depth: idx,
            turns: ancFolded?.turns ?? 0,
            billedTokens: ancFolded?.billedTokens ?? 0,
            live: Boolean(anc.live),
          })
        }
        const selfDepth = ancestors.length
        fleet.push({
          id: targetId,
          title: folded.title,
          role: 'current',
          depth: selfDepth,
          turns: folded.turns,
          billedTokens: folded.billedTokens,
          live: Boolean(trace.target.live),
        })
        const walkDescendants = async (nodes: readonly LineageNodeLike[], depth: number) => {
          for (const node of nodes) {
            const subFolded = await this.getFolded(query, node.session.header.id, signal)
            fleet.push({
              id: node.session.header.id,
              title: subFolded?.title ?? node.session.header.id.slice(0, 8),
              role: 'subagent',
              depth,
              turns: subFolded?.turns ?? 0,
              billedTokens: subFolded?.billedTokens ?? 0,
              live: Boolean(node.session.live),
            })
            if (node.descendants.length > 0) await walkDescendants(node.descendants, depth + 1)
          }
        }
        await walkDescendants(trace.descendants, selfDepth + 1)
      }
    }
    if (fleet.length === 0) {
      fleet.push({
        id: targetId,
        title: folded.title,
        role: 'current',
        depth: 0,
        turns: folded.turns,
        billedTokens: folded.billedTokens,
        live: true,
      })
    }

    return {
      sessionId: targetId,
      title: folded.title,
      cwd: folded.cwd,
      turns: folded.turns,
      stepsCount: folded.timeline.length,
      billedTokens: folded.billedTokens,
      cacheHitPercent: folded.billedTokens > 0 ? Math.round((folded.cachedTokens * 100) / folded.billedTokens) : 0,
      activeDurationMs: folded.activeDurationMs,
      current: folded.current,
      timeline: folded.timeline,
      files: folded.files,
      commands: folded.commandRows,
      fleet,
    }
  }
}
