import { useEffect, useMemo, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import clsx from 'clsx'
import type {
  ProfileDayPoint, ProfilePreferencesPatch, ProfileSummaryResponse,
} from '../shared/protocol.ts'
import {
  EditPenIcon, GlobeTinyIcon, LockTinyIcon, PluginBrandIcon,
  ShareTinyIcon, StackedWebsitesGraphic,
} from './ProfileIcons.tsx'
import styles from './ProfilePage.module.css'

export interface ProfileClientInjected {
  fetchSummary(year: number | undefined, signal: AbortSignal): Promise<ProfileSummaryResponse>
  savePreferences(patch: ProfilePreferencesPatch): Promise<ProfileSummaryResponse>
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
  const [editingProfile, setEditingProfile] = useState(false)
  const [managingWorks, setManagingWorks] = useState(false)
  const [toast, setToast] = useState('')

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
