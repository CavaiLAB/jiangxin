import { useId, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { BarChart3, ChevronLeft, ChevronRight, Columns2, LineChart, SlidersHorizontal } from 'lucide-react'
import type { AiUsageTimeBucket, AnalyticsGranularity } from '@jx/console-workbench'
import { QueryDate, QuerySelect, Segments } from '@jx/console-workbench'

const SERIES_PALETTE = [
  '#2563eb',
  '#0d9488',
  '#7c3aed',
  '#f59e0b',
  '#ec4899',
  '#0284c7',
  '#64748b',
]

export function todayIsoLocal(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftIsoDay(baseIso: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso)
  const base = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : new Date()
  base.setUTCDate(base.getUTCDate() + deltaDays)
  return base.toISOString().slice(0, 10)
}

export function computeWindowBounds(cutoffIso: string, days: number): { from: string; to: string } {
  const to = /^\d{4}-\d{2}-\d{2}$/.test(cutoffIso) ? cutoffIso : todayIsoLocal()
  const span = Math.max(1, days)
  const from = shiftIsoDay(to, -(span - 1))
  return { from, to }
}

/**
 * 轻量内嵌火花线组件：支持平滑面积折线与微型柱状图（用于 Bento 概览卡与表格「趋势」列）。
 */
export function Sparkline({
  values,
  variant = 'area',
  color = '#2563eb',
  width = 96,
  height = 28,
  ceilingValue,
  ariaLabel,
}: {
  values: readonly number[] | undefined
  variant?: 'area' | 'bar'
  color?: string
  width?: number
  height?: number
  ceilingValue?: number
  ariaLabel?: string
}) {
  const gradId = useId()
  const pts = useMemo(() => {
    if (!values || values.length === 0) return [0, 0]
    if (values.length === 1) return [values[0] ?? 0, values[0] ?? 0]
    return values.map(v => (Number.isFinite(v) && v > 0 ? v : 0))
  }, [values])

  const maxVal = useMemo(() => {
    const rawMax = Math.max(...pts, ceilingValue ?? 0)
    return rawMax > 0 ? rawMax : 1
  }, [pts, ceilingValue])

  const padY = 3
  const innerH = Math.max(8, height - padY * 2)

  if (variant === 'bar') {
    const barCount = pts.length
    const gap = barCount > 20 ? 1 : 2
    const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount)
    return (
      <svg
        className="jx-sparkline-svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role={ariaLabel ? 'img' : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : true}
      >
        {ceilingValue && ceilingValue > 0 ? (
          <line
            x1={0}
            x2={width}
            y1={padY + innerH * (1 - Math.min(1, ceilingValue / maxVal))}
            y2={padY + innerH * (1 - Math.min(1, ceilingValue / maxVal))}
            stroke="#dc2626"
            strokeDasharray="3 2"
            strokeWidth={1}
            opacity={0.7}
          />
        ) : null}
        {pts.map((v, idx) => {
          const h = v > 0 ? Math.max(2, (v / maxVal) * innerH) : 1
          const x = idx * (barW + gap)
          const y = height - padY - h
          return (
            <rect
              key={idx}
              x={x}
              y={y}
              width={barW}
              height={h}
              rx={1}
              fill={v > 0 ? color : 'color-mix(in srgb, var(--jx-border) 65%, transparent)'}
            />
          )
        })}
      </svg>
    )
  }

  const coords = pts.map((v, idx) => {
    const x = pts.length <= 1 ? 0 : (idx / (pts.length - 1)) * width
    const y = padY + innerH * (1 - Math.min(1, v / maxVal))
    return { x, y }
  })
  const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L${width},${height - padY} L0,${height - padY} Z`

  return (
    <svg
      className="jx-sparkline-svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.24" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {ceilingValue && ceilingValue > 0 ? (
        <line
          x1={0}
          x2={width}
          y1={padY + innerH * (1 - Math.min(1, ceilingValue / maxVal))}
          y2={padY + innerH * (1 - Math.min(1, ceilingValue / maxVal))}
          stroke="#dc2626"
          strokeDasharray="3 2"
          strokeWidth={1}
          opacity={0.75}
        />
      ) : null}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * 顶栏统一时间区间步进与时间粒度控制条（对标 OpenAI Analytics 顶栏：< 之前 N 天 | 日期区间 | 未来 N 天 > + 粒度 + 对比视图）。
 */
export function AnalyticsTimeBar({
  windowOptions,
  windowDays,
  onWindowDaysChange,
  cutoffDate,
  onCutoffDateChange,
  dateAriaLabel = '分析截止日期',
  granularity,
  onGranularityChange,
  compareActive,
  onToggleCompare,
  activeFilterCount,
  railOpen,
  onToggleRail,
  extraLeft,
}: {
  windowOptions: readonly { id: string; label: string }[]
  windowDays: string
  onWindowDaysChange(next: string): void
  cutoffDate: string
  onCutoffDateChange(next: string): void
  dateAriaLabel?: string
  granularity?: AnalyticsGranularity
  onGranularityChange?(next: AnalyticsGranularity): void
  compareActive?: boolean
  onToggleCompare?(): void
  activeFilterCount?: number
  railOpen?: boolean
  onToggleRail?(): void
  extraLeft?: ReactNode
}) {
  const today = todayIsoLocal()
  const effectiveCutoff = cutoffDate || today
  const span = Math.max(1, Number(windowDays) || 30)
  const bounds = computeWindowBounds(effectiveCutoff, span)
  const atLatest = effectiveCutoff >= today

  function stepBackward() {
    onCutoffDateChange(shiftIsoDay(effectiveCutoff, -span))
  }

  function stepForward() {
    if (atLatest) return
    const next = shiftIsoDay(effectiveCutoff, span)
    onCutoffDateChange(next >= today ? '' : next)
  }

  return (
    <div className="jx-analytics-timebar" role="region" aria-label="时间范围与粒度控制栏">
      <div className="jx-tools">
        {onToggleRail && (
          <Button
            size="sm"
            variant="outline"
            aria-label={railOpen ? '收起分析导航与筛选栏' : '展开分析导航与筛选栏'}
            icon={<SlidersHorizontal size={14} />}
            onClick={onToggleRail}
          >
            筛选栏{activeFilterCount && activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Button>
        )}
        {extraLeft}
        <Segments label="统计周期" options={windowOptions} value={windowDays} change={v => { onWindowDaysChange(v) }} />
        <div className="jx-window-stepper" role="group" aria-label="时间区间前后步进">
          <button
            type="button"
            className="jx-stepper-btn"
            aria-label={`之前 ${span} 天`}
            title={`向前翻页 ${span} 天`}
            onClick={stepBackward}
          >
            <ChevronLeft size={14} aria-hidden />
          </button>
          <span className="jx-stepper-range" title="当前统计日期区间">
            {bounds.from} ~ {bounds.to}
          </span>
          <button
            type="button"
            className="jx-stepper-btn"
            aria-label={`未来 ${span} 天`}
            title={atLatest ? '已是最新日期窗口' : `向后翻页 ${span} 天`}
            disabled={atLatest}
            onClick={stepForward}
          >
            <ChevronRight size={14} aria-hidden />
          </button>
        </div>
        <QueryDate label="截止日期" ariaLabel={dateAriaLabel} value={cutoffDate} change={onCutoffDateChange} />
      </div>

      <div className="jx-tools">
        {granularity && onGranularityChange && (
          <Segments
            label="时间粒度"
            options={[
              { id: 'auto', label: '自动' },
              { id: '1d', label: '1 天' },
              { id: '1h', label: '1 小时' },
              { id: '1m', label: '1 分钟' },
            ]}
            value={granularity}
            change={v => onGranularityChange(v as AnalyticsGranularity)}
          />
        )}
        {onToggleCompare && (
          <Button
            size="sm"
            variant={compareActive ? 'primary' : 'outline'}
            aria-label={compareActive ? '退出对比仪表板' : '开启对比仪表板'}
            icon={<Columns2 size={14} />}
            onClick={onToggleCompare}
          >
            {compareActive ? '退出对比' : '对比仪表板'}
          </Button>
        )}
      </div>
    </div>
  )
}

export type TimeChartMetricKey =
  | 'tokens'
  | 'requests'
  | 'credits'
  | 'cacheReadTokens'
  | 'tpmUtilizationPercent'
  | 'failedAndThrottled'
  | 'avgTtftMs'

export type TimeChartGroupBy = 'none' | 'model' | 'host' | 'status'

const HOST_DISPLAY: Record<string, string> = {
  desktop: '桌面端 (Desktop)',
  'jx-sandbox': '云沙箱 (Jx-Sandbox)',
  web: 'Web 端',
  api: '直连 API',
}

/**
 * 交互式多序列时序图（配备图表级局部「分组方式」「折线/柱状图切换」、100% 容量虚线及悬停浮层）。
 */
export function InteractiveTimeChart({
  title,
  headline,
  subtitle,
  buckets,
  metric,
  formatValue,
  defaultChartType = 'bar',
  defaultGroupBy = 'none',
  allowGroupBy = true,
  ceilingValue,
  ceilingLabel,
  primaryColor = '#2563eb',
  onBucketClick,
}: {
  title: string
  headline: string
  subtitle?: string
  buckets: readonly AiUsageTimeBucket[]
  metric: TimeChartMetricKey
  formatValue(v: number): string
  defaultChartType?: 'line' | 'bar'
  defaultGroupBy?: TimeChartGroupBy
  allowGroupBy?: boolean
  ceilingValue?: number
  ceilingLabel?: string
  primaryColor?: string
  onBucketClick?(bucket: AiUsageTimeBucket): void
}) {
  const [chartType, setChartType] = useState<'line' | 'bar'>(defaultChartType)
  const [groupBy, setGroupBy] = useState<TimeChartGroupBy>(defaultGroupBy)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const readTotal = (b: AiUsageTimeBucket): number => {
    switch (metric) {
      case 'tokens': return b.tokens
      case 'requests': return b.requests
      case 'credits': return b.credits
      case 'cacheReadTokens': return b.cacheReadTokens
      case 'tpmUtilizationPercent': return b.tpmUtilizationPercent
      case 'failedAndThrottled': return b.failedRequests + b.rateLimitedRequests
      case 'avgTtftMs': return b.avgTtftMs
    }
  }

  const seriesKeys = useMemo(() => {
    if (groupBy === 'none') return ['total']
    const totals = new Map<string, number>()
    for (const b of buckets) {
      if (groupBy === 'model') {
        for (const item of b.byModel ?? []) {
          const v = metric === 'credits' ? item.credits : metric === 'requests' ? item.requests : item.tokens
          totals.set(item.key, (totals.get(item.key) ?? 0) + v)
        }
      } else if (groupBy === 'host') {
        for (const item of b.byHost ?? []) {
          const v = metric === 'credits' ? item.credits : metric === 'requests' ? item.requests : item.tokens
          totals.set(item.key, (totals.get(item.key) ?? 0) + v)
        }
      } else if (groupBy === 'status') {
        for (const item of b.byStatus ?? []) {
          if (metric === 'failedAndThrottled' && Number(item.key) < 400) continue
          totals.set(item.key, (totals.get(item.key) ?? 0) + item.count)
        }
      }
    }
    const keys = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0])
    return keys.length > 0 ? keys : ['total']
  }, [buckets, groupBy, metric])

  const readSeriesVal = (b: AiUsageTimeBucket, key: string): number => {
    if (key === 'total' || groupBy === 'none') return readTotal(b)
    if (groupBy === 'model') {
      const hit = b.byModel?.find(x => x.key === key)
      if (!hit) return 0
      return metric === 'credits' ? hit.credits : metric === 'requests' ? hit.requests : hit.tokens
    }
    if (groupBy === 'host') {
      const hit = b.byHost?.find(x => x.key === key)
      if (!hit) return 0
      return metric === 'credits' ? hit.credits : metric === 'requests' ? hit.requests : hit.tokens
    }
    const st = b.byStatus?.find(x => x.key === key)
    return st?.count ?? 0
  }

  const maxY = useMemo(() => {
    let m = ceilingValue ?? 0
    for (const b of buckets) {
      if (chartType === 'bar' && seriesKeys.length > 1) {
        const sum = seriesKeys.reduce((acc, k) => acc + readSeriesVal(b, k), 0)
        if (sum > m) m = sum
      } else {
        for (const k of seriesKeys) {
          const v = readSeriesVal(b, k)
          if (v > m) m = v
        }
      }
    }
    return m > 0 ? m * 1.08 : 1
  }, [buckets, ceilingValue, chartType, seriesKeys, groupBy, metric])

  const svgW = 760
  const svgH = 210
  const padL = 52
  const padR = 16
  const padT = 14
  const padB = 28
  const plotW = svgW - padL - padR
  const plotH = svgH - padT - padB
  const count = Math.max(1, buckets.length)

  const activeBucket = hoverIdx !== null && buckets[hoverIdx] ? buckets[hoverIdx] : null

  return (
    <article className="jx-timechart-card" aria-label={title}>
      <div className="jx-timechart-head">
        <div>
          <span className="jx-timechart-title">{title}</span>
          <div className="jx-timechart-headline">{headline}</div>
          {subtitle && <div className="jx-timechart-sub">{subtitle}</div>}
        </div>
        <div className="jx-tools">
          {allowGroupBy && (
            <QuerySelect
              label="分组方式"
              ariaLabel={`${title}分组方式`}
              value={groupBy === 'none' ? '' : groupBy}
              change={v => setGroupBy((v || 'none') as TimeChartGroupBy)}
              empty="不分组（总体）"
              items={[
                { id: 'model', name: '按逻辑模型' },
                { id: 'host', name: '按运行载体' },
                { id: 'status', name: '按 HTTP 状态码' },
              ]}
            />
          )}
          <div className="jx-chart-type-toggle" role="group" aria-label={`${title}图表形态`}>
            <button
              type="button"
              className={chartType === 'line' ? 'active' : ''}
              aria-label={`${title}切换为折线图`}
              title="折线图"
              onClick={() => setChartType('line')}
            >
              <LineChart size={14} aria-hidden />
            </button>
            <button
              type="button"
              className={chartType === 'bar' ? 'active' : ''}
              aria-label={`${title}切换为柱状图`}
              title="柱状图"
              onClick={() => setChartType('bar')}
            >
              <BarChart3 size={14} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {activeBucket && (
        <div className="jx-timechart-readout" role="status">
          <strong>{activeBucket.label}</strong>
          <span>总计：{formatValue(readTotal(activeBucket))}</span>
          <span>请求：{activeBucket.requests} 次</span>
          {activeBucket.rateLimitedRequests > 0 && <span className="warn">限流 429：{activeBucket.rateLimitedRequests}</span>}
          {activeBucket.failedRequests > 0 && <span className="err">错误：{activeBucket.failedRequests}</span>}
        </div>
      )}

      <div className="jx-timechart-svg-wrap">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="jx-timechart-svg" role="img" aria-label={`${title}时序趋势图`}>
          {[0, 0.25, 0.5, 0.75, 1].map(frac => {
            const y = padT + plotH * (1 - frac)
            const tickVal = maxY * frac
            return (
              <g key={frac}>
                <line x1={padL} x2={svgW - padR} y1={y} y2={y} stroke="var(--jx-border)" strokeWidth={0.75} strokeDasharray={frac === 0 ? undefined : '2 3'} />
                <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--jx-muted)">
                  {frac === 0 ? '0' : formatValue(tickVal)}
                </text>
              </g>
            )
          })}

          {ceilingValue && ceilingValue > 0 && ceilingValue <= maxY ? (
            <g>
              <line
                x1={padL}
                x2={svgW - padR}
                y1={padT + plotH * (1 - ceilingValue / maxY)}
                y2={padT + plotH * (1 - ceilingValue / maxY)}
                stroke="#dc2626"
                strokeWidth={1.25}
                strokeDasharray="5 3"
              />
              {ceilingLabel && (
                <text
                  x={svgW - padR - 4}
                  y={Math.max(12, padT + plotH * (1 - ceilingValue / maxY) - 4)}
                  textAnchor="end"
                  fontSize="10"
                  fill="#dc2626"
                >
                  {ceilingLabel}
                </text>
              )}
            </g>
          ) : null}

          {chartType === 'bar'
            ? buckets.map((b, idx) => {
                const slotW = plotW / count
                const barW = Math.min(26, Math.max(3, slotW * 0.68))
                const x = padL + idx * slotW + (slotW - barW) / 2
                let stackY = padT + plotH
                return (
                  <g
                    key={b.bucket}
                    style={{ cursor: onBucketClick ? 'pointer' : 'default' }}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => onBucketClick?.(b)}
                  >
                    <rect x={padL + idx * slotW} y={padT} width={slotW} height={plotH} fill="transparent" />
                    {seriesKeys.map((sk, sIdx) => {
                      const val = readSeriesVal(b, sk)
                      const h = val > 0 ? Math.max(1.5, (val / maxY) * plotH) : 0
                      stackY -= h
                      const fill = sk === 'total' ? primaryColor : SERIES_PALETTE[sIdx % SERIES_PALETTE.length]!
                      return h > 0 ? (
                        <rect key={sk} x={x} y={stackY} width={barW} height={h} rx={1.5} fill={fill} opacity={hoverIdx === idx ? 1 : 0.88} />
                      ) : null
                    })}
                  </g>
                )
              })
            : seriesKeys.map((sk, sIdx) => {
                const color = sk === 'total' ? primaryColor : SERIES_PALETTE[sIdx % SERIES_PALETTE.length]!
                const pts = buckets.map((b, idx) => {
                  const x = count <= 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW
                  const val = readSeriesVal(b, sk)
                  const y = padT + plotH * (1 - Math.min(1, val / maxY))
                  return { x, y, b, idx }
                })
                const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
                return (
                  <g key={sk}>
                    <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                    {pts.map(p => (
                      <circle
                        key={p.b.bucket}
                        cx={p.x}
                        cy={p.y}
                        r={hoverIdx === p.idx ? 4 : 2.2}
                        fill={color}
                        style={{ cursor: onBucketClick ? 'pointer' : 'default' }}
                        onMouseEnter={() => setHoverIdx(p.idx)}
                        onMouseLeave={() => setHoverIdx(null)}
                        onClick={() => onBucketClick?.(p.b)}
                      />
                    ))}
                  </g>
                )
              })}

          {buckets.map((b, idx) => {
            const stride = Math.max(1, Math.ceil(count / 7))
            if (idx % stride !== 0 && idx !== count - 1) return null
            const x = chartType === 'bar'
              ? padL + (idx + 0.5) * (plotW / count)
              : (count <= 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW)
            return (
              <text key={b.bucket} x={x} y={svgH - 8} textAnchor="middle" fontSize="10" fill="var(--jx-muted)">
                {b.label}
              </text>
            )
          })}
        </svg>
      </div>

      <div className="jx-timechart-legend">
        {seriesKeys.map((sk, sIdx) => {
          const color = sk === 'total' ? primaryColor : SERIES_PALETTE[sIdx % SERIES_PALETTE.length]!
          const label = sk === 'total'
            ? title
            : groupBy === 'host'
              ? (HOST_DISPLAY[sk] ?? sk)
              : groupBy === 'status'
                ? `HTTP ${sk}`
                : sk
          return (
            <span key={sk} className="jx-timechart-legend-item">
              <span className="jx-comp-swatch" style={{ backgroundColor: color }} />
              <span>{label}</span>
            </span>
          )
        })}
      </div>
    </article>
  )
}

/**
 * 表格行内「本周期已用 / 周期额度上限」水位进度条（对标 OpenAI Spend 页「期间支出 / 本月支出 / 限额」同列透视）。
 */
export function QuotaWatermarkCell({
  used,
  limit,
  formatAmount,
}: {
  used: number | undefined
  limit: number | null | undefined
  formatAmount(v: number): string
}) {
  const safeUsed = used ?? 0
  if (limit === null || limit === undefined || limit <= 0) {
    return (
      <div className="jx-watermark-cell">
        <span>{formatAmount(safeUsed)}</span>
        <small className="jx-muted">无限额约束</small>
      </div>
    )
  }
  const pct = Math.min(100, Math.round((safeUsed / limit) * 1000) / 10)
  const tone = pct >= 90 ? '#dc2626' : pct >= 75 ? '#f59e0b' : '#2563eb'
  return (
    <div className="jx-watermark-cell">
      <div className="jx-watermark-top">
        <strong>{formatAmount(safeUsed)}</strong>
        <span className="jx-muted">/ {formatAmount(limit)} ({pct}%)</span>
      </div>
      <div className="jx-watermark-track" aria-hidden>
        <div className="jx-watermark-fill" style={{ width: `${Math.max(2, pct)}%`, backgroundColor: tone }} />
      </div>
    </div>
  )
}
