import { useEffect, useMemo, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import clsx from 'clsx'
import type {
  ProfileContextComposition,
  ProfileContextOverviewResponse,
  ProfileCreditsLedgerResponse,
  ProfileDayPoint,
  ProfilePreferencesPatch,
  ProfileSessionContextResponse,
  ProfileSummaryResponse,
  ProfileTallyItem,
} from '../shared/protocol.ts'
import {
  EditPenIcon, GlobeTinyIcon, LockTinyIcon, PluginBrandIcon,
  ShareTinyIcon, StackedWebsitesGraphic,
} from './ProfileIcons.tsx'
import styles from './ProfilePage.module.css'

export interface ProfileClientInjected {
  fetchSummary(year: number | undefined, signal: AbortSignal): Promise<ProfileSummaryResponse>
  savePreferences(patch: ProfilePreferencesPatch): Promise<ProfileSummaryResponse>
  fetchContextOverview?(days: number, signal: AbortSignal): Promise<ProfileContextOverviewResponse>
  fetchContextSession?(sessionId: string, signal: AbortSignal): Promise<ProfileSessionContextResponse>
  fetchCreditsLedger?(params: { days?: number; kind?: string; q?: string }, signal: AbortSignal): Promise<ProfileCreditsLedgerResponse>
}

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

function formatLedgerDayLabel(isoDay: string, todayIso: string): string {
  if (isoDay === todayIso) return '今天'
  const d = new Date(`${isoDay}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return isoDay
  const t = new Date(`${todayIso}T00:00:00Z`)
  const diffDays = !Number.isNaN(t.getTime()) ? Math.round((t.getTime() - d.getTime()) / 86_400_000) : 999
  if (diffDays > 0 && diffDays <= 6) {
    return `${WEEKDAY_CN[d.getUTCDay()]}（${d.getUTCMonth() + 1}月${d.getUTCDate()}日）`
  }
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
}

function formatSignedCredits(delta: number): string {
  if (!delta || Object.is(delta, -0)) return '0'
  const sign = delta > 0 ? '+' : '-'
  const abs = Math.abs(delta)
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString('zh-CN')
    : abs.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  return `${sign}${formatted}`
}

const COMP_SEGMENTS: { key: keyof Omit<ProfileContextComposition, 'total' | 'windowLimit'>; label: string; color: string }[] = [
  { key: 'system', label: '系统提示词', color: '#6366f1' },
  { key: 'tools', label: '工具定义', color: '#0ea5e9' },
  { key: 'user', label: '用户消息', color: '#10b981' },
  { key: 'inject', label: '注入上下文', color: '#f59e0b' },
  { key: 'skill', label: '技能注入', color: '#a855f7' },
  { key: 'assistant', label: '助手回复', color: '#2563eb' },
  { key: 'toolResult', label: '工具结果', color: '#64748b' },
]

function ContextCompositionBar({ comp, showLegend = true }: { comp: ProfileContextComposition; showLegend?: boolean }) {
  const denom = Math.max(1, comp.total)
  return (
    <>
      <div className={styles.ctxStackedTrack}>
        {COMP_SEGMENTS.map(seg => {
          const val = comp[seg.key]
          if (val <= 0) return null
          return (
            <div
              key={seg.key}
              title={`${seg.label}：${formatTokensCn(val)} Token`}
              style={{ width: `${(val / denom) * 100}%`, backgroundColor: seg.color }}
            />
          )
        })}
      </div>
      {showLegend && (
        <div className={styles.ctxLegendGrid}>
          {COMP_SEGMENTS.map(seg => (
            <span key={seg.key} className={styles.ctxLegendItem}>
              <span className={styles.ctxSwatch} style={{ backgroundColor: seg.color }} />
              <span>{seg.label} {formatTokensCn(comp[seg.key])}</span>
            </span>
          ))}
        </div>
      )}
    </>
  )
}

function MiniTallyCard({ title, items, emptyText }: { title: string; items: ProfileTallyItem[]; emptyText: string }) {
  return (
    <div className={styles.ctxCard}>
      <h3 className={styles.ctxCardTitle}>{title}</h3>
      {items.length === 0 ? (
        <span className={styles.ctxMuted}>{emptyText}</span>
      ) : (
        <div className={styles.ctxTallyList}>
          {items.map(it => (
            <div key={it.name} className={styles.ctxTallyRow}>
              <code>{it.name}</code>
              <strong>{it.count} 次</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const AVATAR_COLORS = ['#E5951A', '#1677FF', '#0F766E', '#7C3AED', '#E11D48', '#334155']

const EFFORT_LABELS: Record<string, string> = {
  none: '标准',
  minimal: '极简',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '极高',
}

export function formatTokensCn(n: number | null | undefined): string {
  if (n === null || n === undefined) return '无限制'
  const abs = Math.abs(n)
  if (abs >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, '')}亿`
  if (abs >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, '')}万`
  return n.toLocaleString('zh-CN')
}

export function formatDurationCn(ms: number): string {
  if (!ms || ms <= 0) return '0 分'
  const totalMins = Math.max(1, Math.round(ms / 60_000))
  const hours = Math.floor(totalMins / 60)
  const mins = totalMins % 60
  if (hours > 0) return `${hours} 小时 ${mins} 分`
  return `${mins} 分`
}

interface DotCell {
  day: string | null
  tokens: number
  level: -1 | 0 | 1 | 2 | 3 | 4
}

function buildYearGrid(year: number, days: ProfileDayPoint[]): DotCell[][] {
  const byDay = new Map(days.map(d => [d.day, d.tokens]))
  const max = Math.max(1, ...days.map(d => d.tokens))
  const jan1 = new Date(Date.UTC(year, 0, 1))
  const startDow = (jan1.getUTCDay() + 6) % 7 // 周一=0 .. 周日=6
  const cursor = new Date(Date.UTC(year, 0, 1 - startDow))
  const cols: DotCell[][] = []
  for (let w = 0; w < 53; w++) {
    const col: DotCell[] = []
    for (let r = 0; r < 7; r++) {
      const inYear = cursor.getUTCFullYear() === year
      const iso = cursor.toISOString().slice(0, 10)
      const tokens = inYear ? (byDay.get(iso) ?? 0) : 0
      const ratio = tokens / max
      const level: DotCell['level'] = !inYear
        ? -1
        : tokens <= 0 ? 0 : ratio < 0.22 ? 1 : ratio < 0.48 ? 2 : ratio < 0.76 ? 3 : 4
      col.push({ day: inYear ? iso : null, tokens, level })
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    cols.push(col)
  }
  return cols
}

function buildWeeklyAndCumulative(year: number, grid: DotCell[][]) {
  const weekly = grid.map((col, idx) => {
    const tokens = col.reduce((sum, c) => sum + (c.tokens > 0 ? c.tokens : 0), 0)
    const label = col.find(c => c.day)?.day ?? `${year}-W${idx + 1}`
    return { label, tokens }
  })
  let running = 0
  const cumulative = weekly.map(w => {
    running += w.tokens
    return { label: w.label, tokens: running }
  })
  return { weekly, cumulative }
}

export function ProfilePage({ injected }: { injected?: ProfileClientInjected }) {
  const [data, setData] = useState<ProfileSummaryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activityMode, setActivityMode] = useState<'daily' | 'weekly' | 'cumulative'>('daily')
  const [ctxRangeDays, setCtxRangeDays] = useState<1 | 7 | 30 | 90>(30)
  const [ctxOverview, setCtxOverview] = useState<ProfileContextOverviewResponse | null>(null)
  const [drillSessionId, setDrillSessionId] = useState<string | null>(null)
  const [drillSession, setDrillSession] = useState<ProfileSessionContextResponse | null>(null)
  const [selectedStepIdx, setSelectedStepIdx] = useState<number | null>(null)
  const [ledgerKind, setLedgerKind] = useState<'all' | 'consume' | 'grant'>('all')
  const [creditsLedger, setCreditsLedger] = useState<ProfileCreditsLedgerResponse | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [managingWorks, setManagingWorks] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!injected?.fetchContextOverview) return
    const abort = new AbortController()
    void injected.fetchContextOverview(ctxRangeDays, abort.signal).then(res => {
      if (!abort.signal.aborted) setCtxOverview(res)
    }).catch(() => {})
    return () => abort.abort()
  }, [injected, ctxRangeDays])

  useEffect(() => {
    if (!injected?.fetchCreditsLedger) return
    const abort = new AbortController()
    void injected.fetchCreditsLedger({ days: 90, kind: ledgerKind }, abort.signal).then(res => {
      if (!abort.signal.aborted) setCreditsLedger(res)
    }).catch(() => {})
    return () => abort.abort()
  }, [injected, ledgerKind])

  useEffect(() => {
    if (!drillSessionId || !injected?.fetchContextSession) {
      setDrillSession(null)
      return
    }
    const abort = new AbortController()
    void injected.fetchContextSession(drillSessionId, abort.signal).then(res => {
      if (!abort.signal.aborted) {
        setDrillSession(res)
        setSelectedStepIdx(res.timeline.length > 0 ? res.timeline.length - 1 : null)
      }
    }).catch(() => {})
    return () => abort.abort()
  }, [injected, drillSessionId])

  useEffect(() => {
    if (!injected) return
    const abort = new AbortController()
    setLoading(true)
    setError('')
    void injected.fetchSummary(undefined, abort.signal).then(
      res => {
        if (!abort.signal.aborted) {
          setData(res)
          setLoading(false)
        }
      },
      err => {
        if (!abort.signal.aborted) {
          setError(err instanceof Error ? err.message : String(err))
          setLoading(false)
        }
      },
    )
    return () => abort.abort()
  }, [injected])

  function notify(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }

  async function applyPatch(patch: ProfilePreferencesPatch, okMsg?: string) {
    if (!injected) return
    try {
      const updated = await injected.savePreferences(patch)
      setData(updated)
      if (okMsg) notify(okMsg)
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存失败')
    }
  }

  const year = data?.year ?? new Date().getFullYear()
  const grid = useMemo(() => buildYearGrid(year, data?.activity.days ?? []), [year, data?.activity.days])
  const { weekly, cumulative } = useMemo(() => buildWeeklyAndCumulative(year, grid), [year, grid])

  if (loading && !data) {
    return <div className={styles.page}><div className={styles.container}><p className={styles.handle}>正在加载个人资料…</p></div></div>
  }
  if (error && !data) {
    return <div className={styles.page}><div className={styles.container}><p role="alert">{error}</p></div></div>
  }
  if (!data) return null

  const { identity, hero, quota, featuredWorks, topPlugins, insights, config } = data
  const candidateCount = featuredWorks.candidates.length
  const effortName = EFFORT_LABELS[insights.topReasoningEffort] ?? insights.topReasoningEffort

  async function handleShare() {
    const summaryText = [
      `${identity.displayName} (${identity.handle})`,
      `累计 Token：${formatTokensCn(hero.cumulativeTokens)} · 峰值：${formatTokensCn(hero.peakDailyTokens)}`,
      `最长任务用时：${formatDurationCn(hero.longestTaskDurationMs)} · 连续活跃：${hero.currentStreakDays} 天`,
      `已探索技能：${insights.exploredSkillsCount} · 技能调用总数：${insights.totalSkillUses.toLocaleString('zh-CN')}`,
    ].join('\n')
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(summaryText)
      notify('个人资料摘要卡已复制到剪贴板')
    } else {
      notify('当前环境不支持剪贴板复制')
    }
  }

  const series = activityMode === 'weekly' ? weekly : cumulative
  const seriesMax = Math.max(1, ...series.map(s => s.tokens))

  return (
    <div className={styles.page}>
      <div className={styles.topActions}>
        <button type="button" className={styles.ghostAction} onClick={() => setEditingProfile(true)}>
          <EditPenIcon />
          <span>编辑</span>
        </button>
        <button
          type="button"
          className={styles.ghostAction}
          onClick={() => void applyPatch(
            { visibility: identity.visibility === 'private' ? 'workspace' : 'private' },
            identity.visibility === 'private' ? '已切换为工作空间可见' : '已切换为仅自己可见（私有）',
          )}
        >
          {identity.visibility === 'private' ? <LockTinyIcon /> : <GlobeTinyIcon />}
          <span>{identity.visibility === 'private' ? '私有' : '空间可见'}</span>
        </button>
        <button type="button" className={styles.ghostAction} onClick={() => void handleShare()}>
          <ShareTinyIcon />
          <span>分享</span>
        </button>
      </div>

      <div className={styles.container}>
        <header className={styles.identityHeader}>
          <div className={styles.avatar} style={{ backgroundColor: identity.avatarColor }}>
            {identity.initials}
          </div>
          <h1 className={styles.displayName}>{identity.displayName}</h1>
          <p className={styles.handle}>{identity.handle}</p>
          {config.showQuotaCard && quota && (
            <div className={styles.quotaPill} aria-label="个人额度档位概览">
              <strong>{quota.tierName}</strong>
              <span>·</span>
              <span>
                剩余 Token {formatTokensCn(quota.remainingTokens)} / 剩余积分{' '}
                {quota.remainingCredits === null ? '无限制' : quota.remainingCredits.toLocaleString('zh-CN')}
              </span>
            </div>
          )}
        </header>

        <section className={styles.heroBar} aria-label="核心生涯统计">
          <div className={styles.heroCell}>
            <span className={styles.heroValue}>{formatTokensCn(hero.cumulativeTokens)}</span>
            <span className={styles.heroLabel}>累计 Token 数</span>
          </div>
          <div className={styles.heroCell}>
            <span className={styles.heroValue}>{formatTokensCn(hero.peakDailyTokens)}</span>
            <span className={styles.heroLabel}>Token 使用峰值</span>
          </div>
          <div className={styles.heroCell}>
            <span className={styles.heroValue}>{formatDurationCn(hero.longestTaskDurationMs)}</span>
            <span className={styles.heroLabel}>最长任务用时</span>
          </div>
          <div className={styles.heroCell}>
            <span className={styles.heroValue}>{hero.longestStreakDays} 天</span>
            <span className={styles.heroLabel}>最长连续天数</span>
          </div>
          <div className={styles.heroCell}>
            <span className={styles.heroValue}>{hero.currentStreakDays} 天</span>
            <span className={styles.heroLabel}>当前连续天数</span>
          </div>
        </section>

        {config.enableFeaturedWorks && (
          <section className={styles.section} aria-label="精选作品">
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>精选作品</h2>
              {featuredWorks.pinned.length > 0 && (
                <button type="button" className={styles.modeTab} onClick={() => setManagingWorks(true)}>
                  管理展示作品
                </button>
              )}
            </div>
            {featuredWorks.pinned.length === 0 ? (
              <div className={styles.featuredCard}>
                <StackedWebsitesGraphic />
                <p className={styles.featuredHint}>
                  {candidateCount > 0 ? `你有 ${candidateCount} 个网站可展示` : '可将工作区构建的网站或应用展示在此处'}
                </p>
                <button type="button" className={styles.darkPillBtn} onClick={() => setManagingWorks(true)}>
                  <span>添加到个人资料</span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>
            ) : (
              <div className={styles.worksGrid}>
                {featuredWorks.pinned.map(item => (
                  <article key={item.id} className={styles.workItemCard}>
                    <span className={styles.workItemTitle}>{item.title}</span>
                    <span className={styles.workItemMeta}>{item.subtitle}</span>
                    {item.urlOrPath && <code className={styles.workItemMeta}>{item.urlOrPath}</code>}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <section className={styles.section} aria-label="Token 活动">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Token 活动</h2>
            <div className={styles.modeTabs} role="tablist" aria-label="Token 活动时间粒度">
              {([
                ['daily', '每天'],
                ['weekly', '每周'],
                ['cumulative', '累计总量'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activityMode === id}
                  className={clsx(styles.modeTab, activityMode === id && styles.modeTabActive)}
                  onClick={() => setActivityMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.dotHeatmapWrap}>
            {activityMode === 'daily' ? (
              <div className={styles.dotColumns} role="img" aria-label={`${year} 年每日 Token 圆点热力图`}>
                {grid.map((col, wi) => (
                  <div key={wi} className={styles.dotCol}>
                    {col.map((cell, ri) => (
                      <span
                        key={ri}
                        title={cell.day ? `${cell.day}：${formatTokensCn(cell.tokens)} Token` : undefined}
                        className={clsx(
                          styles.dot,
                          cell.level === -1 && styles.dotHidden,
                          cell.level === 1 && styles.dotL1,
                          cell.level === 2 && styles.dotL2,
                          cell.level === 3 && styles.dotL3,
                          cell.level === 4 && styles.dotL4,
                        )}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.barChart} role="img" aria-label={activityMode === 'weekly' ? '每周 Token 柱状图' : '累计 Token 增长图'}>
                {series.map((pt, idx) => (
                  <div
                    key={idx}
                    className={styles.barCol}
                    title={`${pt.label}：${formatTokensCn(pt.tokens)} Token`}
                    style={{ height: `${Math.max(5, Math.round((pt.tokens / seriesMax) * 100))}%` }}
                  />
                ))}
              </div>
            )}

            <div className={styles.monthAxis}>
              {['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'].map(m => (
                <span key={m}>{m}</span>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.section} aria-label="热门插件">
          <h2 className={styles.sectionTitle}>热门插件</h2>
          <div className={styles.pluginRow}>
            {topPlugins.map(item => (
              <div
                key={item.id}
                className={styles.pluginTile}
                title={item.calls > 0 ? `${item.label} · 已使用 ${item.calls.toLocaleString('zh-CN')} 次` : item.label}
              >
                <PluginBrandIcon kind={item.iconKind} />
              </div>
            ))}
          </div>
        </section>

        <section className={styles.section} aria-label="洞察">
          <h2 className={styles.sectionTitle}>洞察</h2>
          <div className={styles.insightsList}>
            <div className={styles.insightRow}>
              <span className={styles.insightKey}>快速模式</span>
              <span className={styles.insightVal}>占运行次数的 {insights.fastModePercent}%</span>
            </div>
            <div className={styles.insightRow}>
              <span className={styles.insightKey}>最常用的推理强度</span>
              <span className={styles.insightVal}>{effortName} · {insights.topReasoningPercent}%</span>
            </div>
            <div className={styles.insightRow}>
              <span className={styles.insightKey}>已探索技能数</span>
              <span className={styles.insightVal}>{insights.exploredSkillsCount.toLocaleString('zh-CN')}</span>
            </div>
            <div className={styles.insightRow}>
              <span className={styles.insightKey}>使用的技能总数</span>
              <span className={styles.insightVal}>{insights.totalSkillUses.toLocaleString('zh-CN')}</span>
            </div>
          </div>
        </section>

        {injected?.fetchCreditsLedger && (
          <section className={styles.section} aria-label="积分历史">
            <div className={styles.sectionHeader}>
              <div className={styles.ledgerTitleGroup}>
                <h2 className={styles.sectionTitle}>积分历史</h2>
                <span
                  className={styles.helpBadge}
                  title="基于统一模型服务按模型输入、缓存命中与输出倍率实时折算积分，同日同一会话的多次调用自动聚合为单条记录。"
                  aria-label="积分结算规则说明"
                >
                  ?
                </span>
              </div>
              <div className={styles.modeTabs} role="tablist" aria-label="积分收支筛选">
                {([
                  ['all', '全部'],
                  ['consume', '消耗'],
                  ['grant', '发放'],
                ] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={ledgerKind === k}
                    className={clsx(styles.modeTab, ledgerKind === k && styles.modeTabActive)}
                    onClick={() => setLedgerKind(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.ledgerBox}>
              {(creditsLedger?.days.length ?? 0) === 0 ? (
                <p className={styles.ctxMuted}>近 90 天暂无积分收支记录</p>
              ) : (
                (creditsLedger?.days ?? []).slice(0, 14).map(dayGroup => (
                  <div key={dayGroup.day} className={styles.ledgerDayGroup}>
                    <div className={styles.ledgerDayHeader}>
                      <span>{formatLedgerDayLabel(dayGroup.day, creditsLedger?.today ?? '')}</span>
                    </div>
                    <div className={styles.ledgerDayRows}>
                      {dayGroup.items.map(item => {
                        const positive = item.deltaCredits > 0
                        const clickable = Boolean(item.sessionId && injected.fetchContextSession)
                        return (
                          <div
                            key={item.id}
                            role={clickable ? 'button' : undefined}
                            tabIndex={clickable ? 0 : undefined}
                            className={clsx(styles.ledgerRow, clickable && styles.ledgerRowClickable)}
                            onClick={() => {
                              if (item.sessionId && injected.fetchContextSession) {
                                setDrillSessionId(item.sessionId)
                              }
                            }}
                            onKeyDown={e => {
                              if ((e.key === 'Enter' || e.key === ' ') && item.sessionId && injected.fetchContextSession) {
                                e.preventDefault()
                                setDrillSessionId(item.sessionId)
                              }
                            }}
                          >
                            <div className={styles.ledgerRowMain}>
                              <span className={styles.ledgerRowTitle}>{item.title || '-'}</span>
                              {(item.requests > 0 || item.subtitle) && (
                                <span className={styles.ledgerRowMeta}>
                                  {item.entryKind === 'session_consume'
                                    ? `${item.turns} 轮 · ${item.requests} 次调用${item.toolCalls > 0 ? ` · ${item.toolCalls} 次工具` : ''}${item.cacheHitPercent > 0 ? ` · 缓存 ${item.cacheHitPercent}%` : ''}`
                                    : item.subtitle}
                                </span>
                              )}
                            </div>
                            <strong
                              className={clsx(
                                styles.ledgerDelta,
                                positive && styles.ledgerDeltaPositive,
                              )}
                            >
                              {formatSignedCredits(item.deltaCredits)}
                            </strong>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {injected?.fetchContextOverview && (
          <section className={styles.section} aria-label="上下文洞察">
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>上下文洞察</h2>
              {!drillSessionId && (
                <div className={styles.modeTabs} role="tablist" aria-label="上下文洞察统计周期">
                  {([
                    [1, '今天'],
                    [7, '近 7 天'],
                    [30, '近 30 天'],
                    [90, '近 90 天'],
                  ] as const).map(([d, label]) => (
                    <button
                      key={d}
                      type="button"
                      role="tab"
                      aria-selected={ctxRangeDays === d}
                      className={clsx(styles.modeTab, ctxRangeDays === d && styles.modeTabActive)}
                      onClick={() => setCtxRangeDays(d)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {drillSessionId ? (
              <SessionDrilldownCard
                detail={drillSession}
                selectedStepIdx={selectedStepIdx}
                onSelectStep={setSelectedStepIdx}
                onBack={() => setDrillSessionId(null)}
              />
            ) : (
              <>
                <div className={styles.ctxSubBar}>
                  <div className={styles.heroCell}>
                    <span className={styles.heroValue}>{formatTokensCn(ctxOverview?.kpis.billedTokens ?? 0)}</span>
                    <span className={styles.heroLabel}>本机计费 Token</span>
                  </div>
                  <div className={styles.heroCell}>
                    <span className={styles.heroValue}>{ctxOverview?.kpis.cacheHitPercent ?? 0}%</span>
                    <span className={styles.heroLabel}>缓存命中率</span>
                  </div>
                  <div className={styles.heroCell}>
                    <span className={styles.heroValue}>
                      {ctxOverview?.kpis.turns ?? 0} / {ctxOverview?.kpis.sessionsCount ?? 0}
                    </span>
                    <span className={styles.heroLabel}>对话轮次 / 会话</span>
                  </div>
                  <div className={styles.heroCell}>
                    <span className={styles.heroValue}>{(ctxOverview?.kpis.toolCalls ?? 0).toLocaleString('zh-CN')}</span>
                    <span className={styles.heroLabel}>工具执行次数</span>
                  </div>
                </div>

                {ctxOverview && (
                  <div className={styles.ctxCard}>
                    <h3 className={styles.ctxCardTitle}>汇总上下文组成</h3>
                    <ContextCompositionBar comp={ctxOverview.composition} />
                  </div>
                )}

                <div className={styles.ctxThreeCols}>
                  <MiniTallyCard title="技能加载" items={ctxOverview?.skills ?? []} emptyText="所选范围内暂无技能加载" />
                  <MiniTallyCard title="工具调用" items={ctxOverview?.tools ?? []} emptyText="所选范围内暂无工具调用" />
                  <MiniTallyCard title="命令执行" items={ctxOverview?.commands ?? []} emptyText="所选范围内暂无命令执行" />
                </div>

                <div className={styles.ctxCard}>
                  <h3 className={styles.ctxCardTitle}>最近会话上下文透视（点击查看水位时间线、文件读写与编队）</h3>
                  {(ctxOverview?.sessions.length ?? 0) === 0 ? (
                    <span className={styles.ctxMuted}>所选范围内暂无本机会话记录</span>
                  ) : (
                    <div className={styles.ctxSessionGrid}>
                      {(ctxOverview?.sessions ?? []).map(s => (
                        <button
                          key={s.id}
                          type="button"
                          className={styles.ctxSessionBtn}
                          onClick={() => setDrillSessionId(s.id)}
                        >
                          <span className={styles.ctxSessionTitle}>{s.title}</span>
                          <span className={styles.ctxMuted}>
                            {formatTokensCn(s.totalTokens)} Token · {s.turns} 轮 · 缓存 {s.cacheHitPercent}%
                          </span>
                          <ContextCompositionBar comp={s.composition} showLegend={false} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </div>

      {toast && <div className={styles.toast} role="status">{toast}</div>}

      {editingProfile && (
        <EditProfileModal
          initial={identity}
          close={() => setEditingProfile(false)}
          save={async patch => {
            await applyPatch(patch, '个人资料已更新')
            setEditingProfile(false)
          }}
        />
      )}

      {managingWorks && (
        <ManageWorksModal
          candidates={featuredWorks.candidates}
          close={() => setManagingWorks(false)}
          save={async patch => {
            await applyPatch(patch, '精选作品已更新')
            setManagingWorks(false)
          }}
        />
      )}
    </div>
  )
}

function EditProfileModal({
  initial, close, save,
}: {
  initial: ProfileSummaryResponse['identity']
  close(): void
  save(patch: ProfilePreferencesPatch): Promise<void>
}) {
  const [displayName, setDisplayName] = useState(initial.displayName)
  const [handle, setHandle] = useState(initial.handle)
  const [avatarColor, setAvatarColor] = useState(initial.avatarColor)

  return (
    <Modal open title="编辑个人资料" closeLabel="关闭" onClose={close}>
      <div className={styles.modalForm}>
        <label className={styles.fieldLabel}>
          <span>显示名称</span>
          <input className={styles.textInput} value={displayName} onChange={e => setDisplayName(e.target.value)} />
        </label>
        <label className={styles.fieldLabel}>
          <span>账号标识</span>
          <input className={styles.textInput} value={handle} onChange={e => setHandle(e.target.value)} />
        </label>
        <div className={styles.fieldLabel}>
          <span>头像配色</span>
          <div className={styles.colorSwatches}>
            {AVATAR_COLORS.map(c => (
              <button
                key={c}
                type="button"
                aria-label={`选择头像配色 ${c}`}
                className={clsx(styles.colorDot, avatarColor === c && styles.colorDotSelected)}
                style={{ backgroundColor: c }}
                onClick={() => setAvatarColor(c)}
              />
            ))}
          </div>
        </div>
        <div className={styles.modalActions}>
          <Button variant="outline" onClick={close}>取消</Button>
          <Button variant="primary" onClick={() => void save({ displayName, handle, avatarColor })}>保存</Button>
        </div>
      </div>
    </Modal>
  )
}

function ManageWorksModal({
  candidates, close, save,
}: {
  candidates: ProfileSummaryResponse['featuredWorks']['candidates']
  close(): void
  save(patch: ProfilePreferencesPatch): Promise<void>
}) {
  const [pinned, setPinned] = useState<string[]>(() => candidates.filter(c => c.pinned).map(c => c.id))
  const [newTitle, setNewTitle] = useState('')
  const [newUrl, setNewUrl] = useState('')

  function toggle(id: string) {
    setPinned(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  return (
    <Modal open title="添加精选作品到个人资料" closeLabel="关闭" onClose={close}>
      <div className={styles.modalForm}>
        {candidates.map(item => (
          <label key={item.id} className={styles.candidateRow}>
            <div>
              <strong>{item.title}</strong>
              <div className={styles.handle}>{item.subtitle}{item.urlOrPath ? ` · ${item.urlOrPath}` : ''}</div>
            </div>
            <input type="checkbox" checked={pinned.includes(item.id)} onChange={() => toggle(item.id)} />
          </label>
        ))}
        <label className={styles.fieldLabel}>
          <span>新增展示网站或应用名称（选填）</span>
          <input className={styles.textInput} value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="例如 智能产线看板" />
        </label>
        <label className={styles.fieldLabel}>
          <span>访问地址或工作区路径（选填）</span>
          <input className={styles.textInput} value={newUrl} onChange={e => setNewUrl(e.target.value)} placeholder="https://... 或项目目录" />
        </label>
        <div className={styles.modalActions}>
          <Button variant="outline" onClick={close}>取消</Button>
          <Button
            variant="primary"
            onClick={() => void save({
              pinnedWorkIds: pinned,
              ...(newTitle.trim() ? { customWork: { title: newTitle.trim(), urlOrPath: newUrl.trim() } } : {}),
            })}
          >
            保存展示
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function SessionDrilldownCard({
  detail,
  selectedStepIdx,
  onSelectStep,
  onBack,
}: {
  detail: ProfileSessionContextResponse | null
  selectedStepIdx: number | null
  onSelectStep(idx: number): void
  onBack(): void
}) {
  if (!detail) {
    return (
      <div className={styles.ctxCard}>
        <button type="button" className={styles.ctxBackBtn} onClick={onBack}>← 返回全局洞察</button>
        <span className={styles.ctxMuted}>正在加载会话上下文明细…</span>
      </div>
    )
  }

  const maxStepTokens = Math.max(1, ...detail.timeline.map(t => t.totalTokens))
  const currentStep = selectedStepIdx !== null ? detail.timeline[selectedStepIdx] : detail.timeline[detail.timeline.length - 1]

  return (
    <>
      <button type="button" className={styles.ctxBackBtn} onClick={onBack}>← 返回全局洞察</button>

      <div className={styles.ctxCard}>
        <h3 className={styles.ctxCardTitle}>
          {detail.title} · 计费 {formatTokensCn(detail.billedTokens)} Token（{detail.turns} 轮 / {detail.steps} 步 · 缓存命中 {detail.cacheHitPercent}%）
        </h3>
        <ContextCompositionBar comp={detail.current} />
      </div>

      {detail.timeline.length > 0 && (
        <div className={styles.ctxCard}>
          <h3 className={styles.ctxCardTitle}>上下文水位时间线（{formatTokensCn(detail.current.total)} / {formatTokensCn(detail.current.windowLimit)}）</h3>
          <div className={styles.ctxTimelineBars}>
            {detail.timeline.map((pt, idx) => (
              <button
                key={pt.step}
                type="button"
                title={`步骤 #${pt.step}：${formatTokensCn(pt.totalTokens)} Token`}
                className={clsx(
                  styles.ctxStepBar,
                  (selectedStepIdx ?? detail.timeline.length - 1) === idx && styles.ctxStepBarActive,
                )}
                style={{ height: `${Math.max(10, Math.round((pt.totalTokens / maxStepTokens) * 100))}%` }}
                onClick={() => onSelectStep(idx)}
              />
            ))}
          </div>
          {currentStep && (
            <div className={styles.ctxStepDigest}>
              <strong>
                步骤 #{currentStep.step}（第 {currentStep.turn} 轮）· 变化 {currentStep.deltaTokens >= 0 ? '+' : ''}{formatTokensCn(currentStep.deltaTokens)}
              </strong>
              <span className={styles.ctxMuted}>输入摘要：{currentStep.userSummary}</span>
              <span className={styles.ctxMuted}>响应摘要：{currentStep.responseSummary}</span>
            </div>
          )}
        </div>
      )}

      <div className={styles.ctxTwoCols}>
        <div className={styles.ctxCard}>
          <h3 className={styles.ctxCardTitle}>文件活动</h3>
          {detail.files.length === 0 ? (
            <span className={styles.ctxMuted}>暂无文件读写记录</span>
          ) : (
            <div className={styles.ctxTallyList}>
              {detail.files.map(f => (
                <div key={f.path} className={styles.ctxTallyRow}>
                  <code>{f.path}</code>
                  <span>读 {f.reads} · 写 {f.writes} (+{f.addedLines}/-{f.removedLines})</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.ctxCard}>
          <h3 className={styles.ctxCardTitle}>命令执行</h3>
          {detail.commands.length === 0 ? (
            <span className={styles.ctxMuted}>暂无命令执行记录</span>
          ) : (
            <div className={styles.ctxTallyList}>
              {detail.commands.map(c => (
                <div key={c.seq} className={styles.ctxTallyRow}>
                  <code>{c.command}</code>
                  <span>{c.durationMs}ms</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {detail.fleet.length > 1 && (
        <div className={styles.ctxCard}>
          <h3 className={styles.ctxCardTitle}>子代理编队树</h3>
          <div className={styles.ctxTallyList}>
            {detail.fleet.map(node => (
              <div key={node.id} className={styles.ctxTallyRow} style={{ marginLeft: `${node.depth * 14}px` }}>
                <strong>{node.title}</strong>
                <span>{formatTokensCn(node.billedTokens)} Token · {node.turns} 轮</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
