import type {
  ProfileCommandActivity,
  ProfileContextComposition,
  ProfileContextOverviewResponse,
  ProfileFileActivity,
  ProfileFleetNode,
  ProfileSessionCardItem,
  ProfileSessionContextResponse,
  ProfileTallyItem,
  ProfileTimelineStep,
} from '../shared/protocol.ts'
import { estimateTextTokens, type SessionQueryLike, type SessionSnapshotLike } from './aggregator.ts'

export interface ExtendedSessionQueryLike extends SessionQueryLike {
  listSessions(signal?: AbortSignal): Promise<readonly { header: { id: string; cwd?: string; parentId?: string }; live?: boolean }[]>
  readTitle?(sessionId: string): Promise<{ title?: string } | undefined>
  traceSession?(sessionId: string): Promise<{
    target: { header: { id: string; parentId?: string }; live?: boolean }
    ancestors: readonly { header: { id: string; parentId?: string }; live?: boolean }[]
    descendants: readonly unknown[]
  } | undefined>
}

interface FoldedContextSession {
  eventCount: number
  title: string
  updatedAt: number
  turns: number
  billedTokens: number
  cachedTokens: number
  toolCallsCount: number
  skills: Map<string, number>
  tools: Map<string, number>
  commands: Map<string, number>
  current: ProfileContextComposition
  timeline: ProfileTimelineStep[]
  files: ProfileFileActivity[]
  commandRows: ProfileCommandActivity[]
}

const DEFAULT_WINDOW_LIMIT = 128_000

function asRec(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function parseArgs(v: unknown): Record<string, unknown> | null {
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

function extractBlocks(c: unknown): string {
  if (typeof c === 'string') return c
  if (!Array.isArray(c)) return ''
  const out: string[] = []
  for (const item of c) {
    if (typeof item === 'string') out.push(item)
    else {
      const rec = asRec(item)
      if (typeof rec?.text === 'string') out.push(rec.text)
      else if (typeof rec?.thinking === 'string') out.push(rec.thinking)
    }
  }
  return out.join('\n')
}

function extractText(data: Record<string, unknown> | null): string {
  if (!data) return ''
  if (typeof data.text === 'string') return data.text
  if (typeof data.output === 'string') return data.output
  const direct = extractBlocks(data.content)
  if (direct) return direct
  const msg = asRec(data.message)
  return msg ? (typeof msg.text === 'string' ? msg.text : extractBlocks(msg.content)) : ''
}

function emptyComp(windowLimit = DEFAULT_WINDOW_LIMIT): ProfileContextComposition {
  return { system: 0, tools: 0, user: 0, inject: 0, skill: 0, assistant: 0, toolResult: 0, total: 0, windowLimit }
}

function finalizeComp(c: ProfileContextComposition): ProfileContextComposition {
  const total = c.system + c.tools + c.user + c.inject + c.skill + c.assistant + c.toolResult
  return { ...c, total }
}

export function foldContextSession(snap: SessionSnapshotLike, fallbackTitle?: string): FoldedContextSession {
  const comp = emptyComp()
  comp.system = 1800
  comp.tools = 3400

  const skills = new Map<string, number>()
  const tools = new Map<string, number>()
  const commands = new Map<string, number>()
  const filesMap = new Map<string, ProfileFileActivity>()
  const commandRows: ProfileCommandActivity[] = []
  const timeline: ProfileTimelineStep[] = []

  let title = fallbackTitle || `会话 ${snap.session.id.slice(0, 8)}`
  let hasExplicitTitle = Boolean(fallbackTitle)
  let turns = 0
  let stepNum = 0
  let billedTokens = 0
  let cachedTokens = 0
  let toolCallsCount = 0
  let updatedAt = snap.session.createdAt ?? Date.now()
  let lastUserSummary = ''
  let lastResponseSummary = ''
  let prevTotal = comp.system + comp.tools
  let pendingUsage: Record<string, unknown> | null = null
  const cmdStart = new Map<number, { cmd: string; time: number }>()

  const bump = (m: Map<string, number>, k: string) => {
    if (k) m.set(k, (m.get(k) ?? 0) + 1)
  }
  const touchFile = (path: string): ProfileFileActivity => {
    let r = filesMap.get(path)
    if (!r) {
      r = { path, reads: 0, writes: 0, searches: 0, addedLines: 0, removedLines: 0 }
      filesMap.set(path, r)
    }
    return r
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
      if (typeof data?.contextWindow === 'number' && data.contextWindow > 0) comp.windowLimit = data.contextWindow
    } else if (ev.type === 'request/header') {
      const hdr = asRec(data?.header)
      if (Array.isArray(hdr?.tools) && hdr.tools.length > 0) comp.tools = estimateTextTokens(JSON.stringify(hdr.tools))
    } else if (ev.type === 'turn/start') {
      turns += 1
    } else if (ev.type === 'user/message') {
      const txt = extractText(data)
      const src = asRec(data?.source)
      const isInjected = (src?.kind !== undefined && src.kind !== 'user') || txt.trim().startsWith('<system-reminder>')
      if (isInjected) {
        comp.inject += estimateTextTokens(txt)
      } else {
        if (!hasExplicitTitle && turns <= 1 && txt.trim()) title = txt.trim().slice(0, 36)
        if (txt.trim()) lastUserSummary = txt.trim().slice(0, 80)
        comp.user += estimateTextTokens(txt)
      }
    } else if (ev.type === 'system/message' || ev.type === 'developer/message') {
      const txt = extractText(data) || JSON.stringify(data ?? {})
      if (ev.type === 'system/message' && asRec(data?.message)?.role === 'system') {
        comp.system = Math.max(comp.system, estimateTextTokens(txt))
      } else {
        comp.inject += estimateTextTokens(txt)
      }
    } else if (ev.type === 'compaction/end' || ev.type === 'compaction/prune') {
      comp.assistant = Math.round(comp.assistant * 0.45)
      comp.toolResult = Math.round(comp.toolResult * 0.35)
    } else if (ev.type === 'tool/call') {
      toolCallsCount += 1
      const name = typeof data?.name === 'string' ? data.name : (typeof data?.toolName === 'string' ? data.toolName : 'tool')
      const args = parseArgs(data?.arguments) ?? parseArgs(data?.input)
      bump(tools, name)
      if (name === 'skill' || name === 'load_skill') {
        bump(skills, typeof args?.name === 'string' ? args.name : 'skill')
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
            : (typeof args?.replacement === 'string' ? args.replacement : '')
          const oldStr = typeof args?.target === 'string' ? args.target : ''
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
        bump(commands, prog)
        commandRows.push({ seq: ev.seq ?? commandRows.length, command: cmd.slice(0, 140), program: prog, durationMs: 120, ok: true })
      }
    } else if (ev.type === 'command/run') {
      const cmd = typeof data?.command === 'string' ? data.command : ''
      const prog = cmd.trim().split(/\s+/)[0] || 'sh'
      bump(commands, prog)
      cmdStart.set(ev.seq ?? 0, { cmd, time })
    } else if (ev.type === 'command/done') {
      const exitCode = typeof data?.exitCode === 'number' ? data.exitCode : 0
      const last = [...cmdStart.entries()].pop()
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
      const raw = extractText(data) || JSON.stringify(data ?? {})
      comp.toolResult += Math.min(16_000, estimateTextTokens(raw))
    } else if (ev.type === 'assistant/message') {
      const txt = extractText(data)
      lastResponseSummary = txt.trim() ? txt.trim().slice(0, 90) : '完成工具调用'
      comp.assistant += estimateTextTokens(txt)
      const u = asRec(data?.usage)
      if (u) pendingUsage = u
    }

    if (ev.type === 'step/end') {
      stepNum += 1
      const usage = asRec(data?.usage) ?? pendingUsage ?? data
      pendingUsage = null
      const prompt = typeof usage?.inputTokens === 'number'
        ? usage.inputTokens
        : (typeof usage?.prompt_tokens === 'number' ? usage.prompt_tokens : finalizeComp(comp).total)
      const output = typeof usage?.outputTokens === 'number'
        ? usage.outputTokens
        : (typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : 220)
      const cached = typeof usage?.cacheReadTokens === 'number'
        ? usage.cacheReadTokens
        : (typeof usage?.prompt_cache_hit_tokens === 'number' ? usage.prompt_cache_hit_tokens : 0)
      billedTokens += Math.max(1, prompt + output)
      cachedTokens += Math.max(0, cached)

      const snapComp = finalizeComp(comp)
      const delta = snapComp.total - prevTotal
      prevTotal = snapComp.total
      timeline.push({
        step: stepNum,
        turn: Math.max(1, turns),
        totalTokens: snapComp.total,
        deltaTokens: delta,
        userSummary: lastUserSummary || '继续执行当前轮次',
        responseSummary: lastResponseSummary || '生成模型响应',
      })
    }
  }

  const current = finalizeComp(comp)
  if (timeline.length === 0 && snap.events.length > 0) {
    billedTokens = Math.max(billedTokens, current.total)
    timeline.push({
      step: 1,
      turn: Math.max(1, turns),
      totalTokens: current.total,
      deltaTokens: current.total,
      userSummary: lastUserSummary || '初始化会话',
      responseSummary: lastResponseSummary || '会话就绪',
    })
  }

  return {
    eventCount: snap.events.length,
    title,
    updatedAt,
    turns: Math.max(turns, timeline.length > 0 ? 1 : 0),
    billedTokens,
    cachedTokens,
    toolCallsCount,
    skills,
    tools,
    commands,
    current,
    timeline,
    files: Array.from(filesMap.values()).sort((a, b) => (b.reads + b.writes) - (a.reads + a.writes)).slice(0, 20),
    commandRows: commandRows.slice(-20).reverse(),
  }
}

export class IntegratedContextInsights {
  private readonly cache = new Map<string, FoldedContextSession>()

  private async loadFolded(query: ExtendedSessionQueryLike, id: string): Promise<FoldedContextSession | null> {
    try {
      const [snap, titleRec] = await Promise.all([
        query.readSession(id),
        query.readTitle ? query.readTitle(id).catch(() => undefined) : Promise.resolve(undefined),
      ])
      const cached = this.cache.get(id)
      if (cached && cached.eventCount === snap.events.length) return cached
      const folded = foldContextSession(snap, titleRec?.title)
      this.cache.set(id, folded)
      return folded
    } catch {
      return this.cache.get(id) ?? null
    }
  }

  async buildOverview(query: ExtendedSessionQueryLike | undefined, rangeDays = 30, signal?: AbortSignal): Promise<ProfileContextOverviewResponse> {
    const daysClamped = Math.min(365, Math.max(1, Math.round(rangeDays)))
    const cutoff = Date.now() - daysClamped * 86_400_000

    let billedTokens = 0
    let cachedTokens = 0
    let sessionsCount = 0
    let turns = 0
    let toolCalls = 0
    const aggComp = emptyComp()
    const skillsMap = new Map<string, number>()
    const toolsMap = new Map<string, number>()
    const commandsMap = new Map<string, number>()
    const sessionCards: ProfileSessionCardItem[] = []

    const mergeMap = (dst: Map<string, number>, src: Map<string, number>) => {
      for (const [k, c] of src) dst.set(k, (dst.get(k) ?? 0) + c)
    }

    if (query) {
      const records = await query.listSessions(signal).catch(() => [])
      for (const rec of records.slice(0, 200)) {
        const id = rec.header?.id
        if (!id) continue
        const folded = await this.loadFolded(query, id)
        if (!folded || folded.updatedAt < cutoff) continue

        sessionsCount += 1
        billedTokens += folded.billedTokens
        cachedTokens += folded.cachedTokens
        turns += folded.turns
        toolCalls += folded.toolCallsCount

        aggComp.system += folded.current.system
        aggComp.tools += folded.current.tools
        aggComp.user += folded.current.user
        aggComp.inject += folded.current.inject
        aggComp.skill += folded.current.skill
        aggComp.assistant += folded.current.assistant
        aggComp.toolResult += folded.current.toolResult

        mergeMap(skillsMap, folded.skills)
        mergeMap(toolsMap, folded.tools)
        mergeMap(commandsMap, folded.commands)

        sessionCards.push({
          id,
          title: folded.title,
          updatedAt: folded.updatedAt,
          turns: folded.turns,
          totalTokens: folded.billedTokens,
          cacheHitPercent: folded.billedTokens > 0 ? Math.min(100, Math.round((folded.cachedTokens * 100) / folded.billedTokens)) : 0,
          composition: folded.current,
        })
      }
    }

    const toTallies = (m: Map<string, number>): ProfileTallyItem[] =>
      Array.from(m.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)

    sessionCards.sort((a, b) => b.updatedAt - a.updatedAt)

    return {
      rangeDays: daysClamped,
      kpis: {
        billedTokens,
        cachedTokens,
        cacheHitPercent: billedTokens > 0 ? Math.min(100, Math.round((cachedTokens * 100) / billedTokens)) : 0,
        sessionsCount,
        turns,
        toolCalls,
      },
      composition: finalizeComp(aggComp),
      skills: toTallies(skillsMap),
      tools: toTallies(toolsMap),
      commands: toTallies(commandsMap),
      sessions: sessionCards.slice(0, 12),
    }
  }

  async buildSession(query: ExtendedSessionQueryLike | undefined, sessionId: string, signal?: AbortSignal): Promise<ProfileSessionContextResponse> {
    const empty: ProfileSessionContextResponse = {
      sessionId,
      title: '暂无会话数据',
      turns: 0,
      steps: 0,
      billedTokens: 0,
      cacheHitPercent: 0,
      current: emptyComp(),
      timeline: [],
      files: [],
      commands: [],
      fleet: [],
    }
    if (!query || !sessionId) return empty
    const folded = await this.loadFolded(query, sessionId)
    if (!folded) return empty

    const fleet: ProfileFleetNode[] = []
    if (query.traceSession) {
      const trace = await query.traceSession(sessionId).catch(() => undefined)
      if (trace) {
        let depth = 0
        for (const anc of trace.ancestors) {
          const f = await this.loadFolded(query, anc.header.id)
          fleet.push({
            id: anc.header.id,
            title: f?.title ?? anc.header.id.slice(0, 8),
            role: depth === 0 ? 'root' : 'subagent',
            depth,
            live: Boolean(anc.live),
            billedTokens: f?.billedTokens ?? 0,
            turns: f?.turns ?? 0,
          })
          depth += 1
        }
        fleet.push({
          id: sessionId,
          title: folded.title,
          role: 'current',
          depth,
          live: Boolean(trace.target?.live),
          billedTokens: folded.billedTokens,
          turns: folded.turns,
        })
        const walkDesc = async (nodes: readonly unknown[], d: number) => {
          for (const raw of nodes) {
            const node = asRec(raw)
            const sess = asRec(node?.session)
            const hdr = asRec(sess?.header)
            const cid = typeof hdr?.id === 'string' ? hdr.id : ''
            if (!cid) continue
            const cf = await this.loadFolded(query, cid)
            fleet.push({
              id: cid,
              title: cf?.title ?? cid.slice(0, 8),
              role: 'subagent',
              depth: d,
              live: Boolean(sess?.live),
              billedTokens: cf?.billedTokens ?? 0,
              turns: cf?.turns ?? 0,
            })
            if (Array.isArray(node?.descendants)) await walkDesc(node.descendants, d + 1)
          }
        }
        await walkDesc(trace.descendants, depth + 1)
      }
    }
    if (fleet.length === 0) {
      const records = await query.listSessions(signal).catch(() => [])
      const curRec = records.find(r => r.header?.id === sessionId)
      fleet.push({
        id: sessionId,
        title: folded.title,
        role: 'current',
        depth: 0,
        live: Boolean(curRec?.live),
        billedTokens: folded.billedTokens,
        turns: folded.turns,
      })
    }

    return {
      sessionId,
      title: folded.title,
      turns: folded.turns,
      steps: folded.timeline.length,
      billedTokens: folded.billedTokens,
      cacheHitPercent: folded.billedTokens > 0 ? Math.min(100, Math.round((folded.cachedTokens * 100) / folded.billedTokens)) : 0,
      current: folded.current,
      timeline: folded.timeline,
      files: folded.files,
      commands: folded.commandRows,
      fleet,
    }
  }
}
