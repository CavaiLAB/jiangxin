import { useEffect, useState } from 'react'
import clsx from 'clsx'
import type {
  ContextComposition, ContextOverviewResponse, SessionInsightsResponse, TallyEntry,
} from '../shared/protocol.ts'
import styles from './ContextInsights.module.css'

export interface InsightsClientApi {
  fetchOverview(days: number, signal: AbortSignal): Promise<ContextOverviewResponse>
  fetchSession(sessionId: string | undefined, signal: AbortSignal): Promise<SessionInsightsResponse>
}

export function InsightsSidebarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M7 15v2M12 10v7M17 7v10" />
    </svg>
  )
}

function fmtTokens(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}亿`
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`
  return n.toLocaleString('zh-CN')
}

function fmtDuration(ms: number): string {
  if (!ms || ms <= 0) return '0 秒'
  const s = Math.round(ms / 1000)
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${s}s`
}

const COMP_SEGMENTS: { key: keyof Omit<ContextComposition, 'total' | 'windowLimit'>; label: string; color: string }[] = [
  { key: 'system', label: '系统提示词', color: '#6366f1' },
  { key: 'tools', label: '工具定义', color: '#0ea5e9' },
  { key: 'user', label: '用户消息', color: '#10b981' },
  { key: 'inject', label: '注入上下文', color: '#f59e0b' },
  { key: 'skill', label: '技能注入', color: '#a855f7' },
  { key: 'assistant', label: '助手回复', color: '#2563eb' },
  { key: 'toolResult', label: '工具结果', color: '#64748b' },
]

function CompositionBar({ comp }: { comp: ContextComposition }) {
  const denom = Math.max(1, comp.total)
  return (
    <>
      <div className={styles.stackedTrack}>
        {COMP_SEGMENTS.map(seg => {
          const val = comp[seg.key]
          if (val <= 0) return null
          return (
            <div
              key={seg.key}
              title={`${seg.label}：${fmtTokens(val)} Token`}
              style={{ width: `${(val / denom) * 100}%`, backgroundColor: seg.color }}
            />
          )
        })}
      </div>
      <div className={styles.legendGrid}>
        {COMP_SEGMENTS.map(seg => (
          <span key={seg.key} className={styles.legendItem}>
            <span className={styles.swatch} style={{ backgroundColor: seg.color }} />
            <span>{seg.label} {fmtTokens(comp[seg.key])}</span>
          </span>
        ))}
      </div>
    </>
  )
}

function TallyCard({ title, items, emptyText }: { title: string; items: TallyEntry[]; emptyText: string }) {
  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>{title}</h3>
      {items.length === 0 ? (
        <span className={styles.kpiLabel}>{emptyText}</span>
      ) : (
        <div className={styles.tallyList}>
          {items.map(it => (
            <div key={it.name} className={styles.tallyRow}>
              <code>{it.name}</code>
              <strong>{it.count} 次</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function ContextOverviewDashboard({ api, defaultDays = 30 }: { api?: InsightsClientApi; defaultDays?: number }) {
  const [rangeDays, setRangeDays] = useState(defaultDays)
  const [overview, setOverview] = useState<ContextOverviewResponse | null>(null)
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)

  useEffect(() => {
    if (!api) return
    const abort = new AbortController()
    void api.fetchOverview(rangeDays, abort.signal).then(res => {
      if (!abort.signal.aborted) setOverview(res)
    }).catch(() => {})
    return () => abort.abort()
  }, [api, rangeDays])

  if (selectedSessionId) {
    return (
      <SessionContextDashboard
        api={api}
        sessionId={selectedSessionId}
        onBack={() => setSelectedSessionId(null)}
      />
    )
  }

  const max7 = Math.max(1, ...(overview?.daily7.map(d => d.tokens) ?? [1]))
  const maxHeat = Math.max(1, ...(overview?.heatmap56.map(d => d.tokens) ?? [1]))
  const heatCols: { day: string; tokens: number }[][] = []
  const raw56 = overview?.heatmap56 ?? []
  for (let w = 0; w < 8; w++) {
    heatCols.push(raw56.slice(w * 7, w * 7 + 7))
  }

  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.headerRow}>
          <div className={styles.titleGroup}>
            <h1 className={styles.title}>上下文洞察</h1>
            <p className={styles.subtitle}>跨会话上下文组成、计费 Token 消耗、技能/工具/命令频次与多智能体演进总览</p>
          </div>
          <div className={styles.pillGroup}>
            {[1, 7, 30, 90].map(d => (
              <button
                key={d}
                type="button"
                className={clsx(styles.pillBtn, rangeDays === d && styles.pillBtnActive)}
                onClick={() => setRangeDays(d)}
              >
                {d === 1 ? '今天' : `近 ${d} 天`}
              </button>
            ))}
          </div>
        </header>

        <section className={styles.kpiGrid}>
          <div className={styles.card}>
            <span className={styles.kpiLabel}>计费 Token 总量</span>
            <strong className={styles.kpiValue}>{fmtTokens(overview?.kpis.billedTokens ?? 0)}</strong>
          </div>
          <div className={styles.card}>
            <span className={styles.kpiLabel}>缓存命中率</span>
            <strong className={styles.kpiValue}>{overview?.kpis.cacheHitPercent ?? 0}%</strong>
          </div>
          <div className={styles.card}>
            <span className={styles.kpiLabel}>对话轮次 / 会话数</span>
            <strong className={styles.kpiValue}>{overview?.kpis.turns ?? 0} / {overview?.kpis.sessionsCount ?? 0}</strong>
          </div>
          <div className={styles.card}>
            <span className={styles.kpiLabel}>工具执行次数</span>
            <strong className={styles.kpiValue}>{(overview?.kpis.toolCalls ?? 0).toLocaleString('zh-CN')}</strong>
          </div>
          <div className={styles.card}>
            <span className={styles.kpiLabel}>累计活跃时长</span>
            <strong className={styles.kpiValue}>{fmtDuration(overview?.kpis.activeDurationMs ?? 0)}</strong>
          </div>
        </section>

        <div className={styles.twoCols}>
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>近 7 天每日计费 Token</h2>
            <div className={styles.bars7}>
              {(overview?.daily7 ?? []).map(d => (
                <div key={d.day} className={styles.bar7Item} title={`${d.day}：${fmtTokens(d.tokens)} Token`}>
                  <div className={styles.bar7Fill} style={{ height: `${Math.max(4, Math.round((d.tokens / max7) * 100))}%` }} />
                  <span className={styles.bar7Label}>{d.day.slice(5)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>近 8 周活动热力图</h2>
            <div className={styles.miniHeatmap}>
              {heatCols.map((col, ci) => (
                <div key={ci} className={styles.miniHeatCol}>
                  {col.map(cell => {
                    const ratio = cell.tokens / maxHeat
                    const bg = cell.tokens <= 0
                      ? undefined
                      : ratio < 0.3 ? '#93c5fd' : ratio < 0.65 ? '#3b82f6' : '#1d4ed8'
                    return (
                      <span
                        key={cell.day}
                        title={`${cell.day}：${fmtTokens(cell.tokens)} Token`}
                        className={styles.miniHeatDot}
                        style={bg ? { backgroundColor: bg } : undefined}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
          </section>
        </div>

        {overview && (
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>汇总上下文组成（Context Composition）</h2>
            <CompositionBar comp={overview.composition} />
          </section>
        )}

        <div className={styles.threeCols}>
          <TallyCard title="技能加载（Skills）" items={overview?.skills ?? []} emptyText="所选范围内暂无技能加载" />
          <TallyCard title="工具调用（Tools）" items={overview?.tools ?? []} emptyText="所选范围内暂无工具调用" />
          <TallyCard title="命令执行（Commands）" items={overview?.commands ?? []} emptyText="所选范围内暂无命令执行" />
        </div>

        <section className={styles.card}>
          <h2 className={styles.cardTitle}>会话上下文卡片（点击透视单会话时间线与编队）</h2>
          {(overview?.sessions.length ?? 0) === 0 ? (
            <span className={styles.kpiLabel}>当前实例暂无会话记录</span>
          ) : (
            <div className={styles.sessionGrid}>
              {(overview?.sessions ?? []).map(s => (
                <button
                  key={s.id}
                  type="button"
                  className={styles.sessionCard}
                  onClick={() => setSelectedSessionId(s.id)}
                >
                  <strong>{s.title}</strong>
                  <span className={styles.kpiLabel}>
                    {fmtTokens(s.totalTokens)} Token · {s.turns} 轮 · 缓存 {s.cacheHitPercent}%
                  </span>
                  <CompositionBar comp={s.composition} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export function SessionContextDashboard({
  api, sessionId, onBack, mode = 'context',
}: {
  api?: InsightsClientApi
  sessionId?: string
  onBack?(): void
  mode?: 'context' | 'fleet'
}) {
  const [detail, setDetail] = useState<SessionInsightsResponse | null>(null)
  const [timelineMode, setTimelineMode] = useState<'total' | 'delta'>('total')
  const [selectedStep, setSelectedStep] = useState<number | null>(null)

  useEffect(() => {
    if (!api) return
    const abort = new AbortController()
    void api.fetchSession(sessionId, abort.signal).then(res => {
      if (!abort.signal.aborted) {
        setDetail(res)
        setSelectedStep(res.timeline.at(-1)?.step ?? null)
      }
    }).catch(() => {})
    return () => abort.abort()
  }, [api, sessionId])

  if (!detail) {
    return <div className={styles.page}><div className={styles.wrap}><span className={styles.kpiLabel}>正在读取会话上下文…</span></div></div>
  }

  if (mode === 'fleet') {
    return (
      <div className={styles.page}>
        <div className={styles.wrap}>
          <header className={styles.headerRow}>
            <div className={styles.titleGroup}>
              <h2 className={styles.title}>Agent 编队网络（Fleet）</h2>
              <p className={styles.subtitle}>{detail.title} · 共 {detail.fleet.length} 个关联智能体节点</p>
            </div>
          </header>
          <div className={styles.fleetList}>
            {detail.fleet.map(node => (
              <div
                key={node.id}
                className={clsx(styles.fleetNode, node.role === 'current' && styles.fleetCurrent)}
                style={{ marginLeft: `${node.depth * 20}px` }}
              >
                <div>
                  <strong>{node.title}</strong>
                  <div className={styles.kpiLabel}>
                    角色：{node.role} · <code>{node.id.slice(0, 10)}</code>
                  </div>
                </div>
                <span>{fmtTokens(node.billedTokens)} Token · {node.turns} 轮</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  const maxStepVal = Math.max(
    1,
    ...detail.timeline.map(pt => timelineMode === 'total' ? pt.composition.total : Math.abs(pt.deltaTokens)),
  )
  const activePoint = detail.timeline.find(pt => pt.step === selectedStep) ?? detail.timeline.at(-1)

  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.headerRow}>
          <div className={styles.titleGroup}>
            <h2 className={styles.title}>{detail.title}</h2>
            <p className={styles.subtitle}>
              计费 {fmtTokens(detail.billedTokens)} Token · {detail.turns} 轮 / {detail.stepsCount} 步 · 缓存命中 {detail.cacheHitPercent}%
            </p>
          </div>
          {onBack && (
            <button type="button" className={clsx(styles.pillBtn, styles.pillBtnActive)} onClick={onBack}>
              ← 返回跨会话总览
            </button>
          )}
        </header>

        <section className={styles.card}>
          <h3 className={styles.cardTitle}>
            当前上下文窗口占用（{fmtTokens(detail.current.total)} / {fmtTokens(detail.current.windowLimit)}）
          </h3>
          <CompositionBar comp={detail.current} />
        </section>

        <section className={styles.card}>
          <div className={styles.headerRow}>
            <h3 className={styles.cardTitle}>上下文演进时间线（按模型请求步骤）</h3>
            <div className={styles.pillGroup}>
              <button
                type="button"
                className={clsx(styles.pillBtn, timelineMode === 'total' && styles.pillBtnActive)}
                onClick={() => setTimelineMode('total')}
              >
                Total（累计）
              </button>
              <button
                type="button"
                className={clsx(styles.pillBtn, timelineMode === 'delta' && styles.pillBtnActive)}
                onClick={() => setTimelineMode('delta')}
              >
                Delta（增减）
              </button>
            </div>
          </div>

          {detail.timeline.length === 0 ? (
            <span className={styles.kpiLabel}>当前会话尚无已完成步骤</span>
          ) : (
            <>
              <div className={styles.timelineBars}>
                {detail.timeline.map(pt => {
                  const val = timelineMode === 'total' ? pt.composition.total : Math.abs(pt.deltaTokens)
                  const neg = timelineMode === 'delta' && pt.deltaTokens < 0
                  return (
                    <button
                      key={pt.step}
                      type="button"
                      title={`步骤 #${pt.step}（第 ${pt.turn} 轮）：${fmtTokens(pt.composition.total)} Token`}
                      className={clsx(styles.stepBar, activePoint?.step === pt.step && styles.stepBarSelected)}
                      style={{
                        height: `${Math.max(8, Math.round((val / maxStepVal) * 100))}%`,
                        backgroundColor: neg ? '#10b981' : '#2563eb',
                      }}
                      onClick={() => setSelectedStep(pt.step)}
                    />
                  )
                })}
              </div>
              {activePoint && (
                <div className={styles.tallyRow}>
                  <div>
                    <strong>步骤 #{activePoint.step}（轮次 {activePoint.turn}）</strong>
                    <div className={styles.kpiLabel}>输入摘要：{activePoint.userSummary}</div>
                    <div className={styles.kpiLabel}>响应摘要：{activePoint.responseSummary}</div>
                  </div>
                  <span>
                    变化 {activePoint.deltaTokens >= 0 ? `+${fmtTokens(activePoint.deltaTokens)}` : fmtTokens(activePoint.deltaTokens)}
                  </span>
                </div>
              )}
            </>
          )}
        </section>

        <div className={styles.twoCols}>
          <section className={styles.card}>
            <h3 className={styles.cardTitle}>文件活动（File Activity）</h3>
            {detail.files.length === 0 ? (
              <span className={styles.kpiLabel}>暂无文件读写记录</span>
            ) : (
              <div className={styles.tallyList}>
                {detail.files.map(f => (
                  <div key={f.path} className={styles.tallyRow}>
                    <code>{f.path}</code>
                    <span>读 {f.reads} · 写 {f.writes}（+{f.addedLines}/-{f.removedLines}）</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.card}>
            <h3 className={styles.cardTitle}>命令执行（Command Executions）</h3>
            {detail.commands.length === 0 ? (
              <span className={styles.kpiLabel}>暂无命令执行记录</span>
            ) : (
              <div className={styles.tallyList}>
                {detail.commands.map(c => (
                  <div key={c.seq} className={styles.tallyRow}>
                    <code>{c.command || c.program}</code>
                    <span>{c.ok ? 'OK' : 'ERR'} · {fmtDuration(c.durationMs)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
