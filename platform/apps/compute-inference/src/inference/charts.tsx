import { useId, useState } from 'react'
import type { MemoryBreakdown, Estimate, Series } from './api'
import { Card, count, EmptyBox, gib } from './ui'

export function samples(series: Series) {
  return (series.points ?? []).map(point => ({
    at: Array.isArray(point) ? point[0] : point.ts_ms ?? 0,
    value: Array.isArray(point) ? point[1] : point.value,
  })).filter(point => Number.isFinite(point.at))
}
export function seriesValues(series: readonly Series[]) {
  return series.flatMap(row => samples(row).flatMap(point => typeof point.value === 'number' && Number.isFinite(point.value) ? [point.value] : []))
}
export function latest(series: readonly Series[]) {
  const values = series.flatMap(row => samples(row).filter(point => typeof point.value === 'number' && Number.isFinite(point.value)).slice(-1))
  return values.length ? values.reduce((sum, point) => sum + (point.value ?? 0), 0) : null
}
const colors = ['var(--dsw-alias-brand-primary)', 'var(--dsw-alias-state-success-primary)', 'var(--dsw-alias-state-warn-primary)', 'var(--dsw-alias-label-secondary)']

export function TimeSeriesChart({ title, series, format = count }: { title: string; series: readonly Series[]; format?(value: number): string }) {
  const id = useId().replaceAll(':', '')
  const [hover, setHover] = useState<number>()
  const rows = series.slice(0, 12).map(row => ({ name: Object.values(row.labels ?? {}).filter(Boolean).join(' · ') || '汇总', points: samples(row) }))
  const all = rows.flatMap(row => row.points)
  const values = seriesValues(series)
  const start = Math.min(...all.map(point => point.at))
  const end = Math.max(...all.map(point => point.at))
  const max = Math.max(...values, 1)
  const x = (at: number) => 48 + (at - start) / Math.max(1, end - start) * 588
  const y = (value: number) => 174 - value / max * 144
  const time = (at: number) => new Date(at < 1e11 ? at * 1000 : at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const at = hover == null ? undefined : start + hover * (end - start)
  return <Card title={title} className="inference-chart-card">
    {!values.length ? <EmptyBox label="此时间范围暂无采样" description="监控采集到数据后会显示时序变化。" /> : <>
      <div className="inference-chart" onMouseLeave={() => setHover(undefined)}>
        <svg viewBox="0 0 660 208" role="img" aria-label={title + '时序图'} onMouseMove={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          setHover(Math.max(0, Math.min(1, ((event.clientX - rect.left) / rect.width * 660 - 48) / 588)))
        }}>
          {[0, .25, .5, .75, 1].map(level => <g key={level}><line x1="48" x2="636" y1={y(level * max)} y2={y(level * max)} className="inference-chart-grid" />
            <text x="40" y={y(level * max) + 4} textAnchor="end">{format(level * max)}</text></g>)}
          <text x="48" y="201">{time(start)}</text><text x="636" y="201" textAnchor="end">{time(end)}</text>
          {rows.map((row, index) => {
            const segments: { at: number; value: number }[][] = []
            let segment: { at: number; value: number }[] = []
            for (const point of row.points) {
              if (typeof point.value === 'number' && Number.isFinite(point.value)) segment.push({ at: point.at, value: point.value })
              else if (segment.length) { segments.push(segment); segment = [] }
            }
            if (segment.length) segments.push(segment)
            const color = colors[index % colors.length]
            return <g key={row.name + index}>
              <defs><linearGradient id={id + index} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".2" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
              {segments.map((part, group) => {
                const line = part.map((point, i) => (i ? 'L' : 'M') + x(point.at) + ',' + y(point.value)).join(' ')
                const first = part[0]!, last = part[part.length - 1]!
                return <g key={group}><path d={line + ' L' + x(last.at) + ',174 L' + x(first.at) + ',174 Z'} fill={'url(#' + id + index + ')'} />
                  <path d={line} stroke={color} strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" /></g>
              })}
            </g>
          })}
          {at != null && <line x1={x(at)} x2={x(at)} y1="24" y2="174" className="inference-chart-cursor" />}
        </svg>
        {at != null && <div className="inference-chart-tooltip" role="status"><strong>{time(at)}</strong>{rows.map((row, index) => {
          const point = row.points.reduce((nearest, next) => Math.abs(next.at - at) < Math.abs(nearest.at - at) ? next : nearest, row.points[0] ?? { at, value: null })
          return <span key={index}>{row.name} {format(point.value ?? NaN)}</span>
        })}</div>}
      </div>
      <div className="inference-chart-legend">{rows.map((row, index) => {
        const values = row.points.flatMap(point => typeof point.value === 'number' && Number.isFinite(point.value) ? [point.value] : [])
        const recent = values.at(-1)
        return <div key={row.name + index}><i style={{ background: colors[index % colors.length] }} /><strong title={row.name}>{row.name}</strong>
          <span>当前 {format(recent ?? NaN)}</span><span>峰值 {format(Math.max(...values))}</span><span>均值 {format(values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN)}</span></div>
      })}</div>
    </>}
  </Card>
}

export function VramEstimate({ report }: { report: Estimate }) {
  const breakdown: MemoryBreakdown = report.breakdown ?? report.vram ?? report.gpu_memory ?? report.memory ?? {}
  const parts = [
    { label: '模型权重', value: breakdown.weight_bytes ?? report.model_weight_bytes, className: 'inference-memory-platform' },
    { label: 'KV Cache', value: breakdown.kv_pool_bytes ?? breakdown.kv_total_bytes, className: 'inference-vram-kv' },
    { label: '运行时预留', value: breakdown.reserve_bytes, className: 'inference-memory-foreign' },
  ]
  const capacity = breakdown.capacity_bytes ?? report.capacity_bytes
  const denominator = capacity || parts.reduce((sum, part) => sum + (part.value ?? 0), 0)
  return <Card title="显存资源预检"><div className="inference-memory-track" role="img" aria-label="显存预检构成">
    {parts.map(part => <span key={part.label} className={part.className} title={part.label + ' ' + gib(part.value)}
      style={{ width: Math.max(0, Math.min(100, denominator ? (part.value ?? 0) / denominator * 100 : 0)) + '%' }} />)}
  </div><div className="inference-vram-legend">{parts.map(part => <span key={part.label}><i className={part.className} />{part.label} <strong>{gib(part.value)}</strong></span>)}</div>
    <p className="inference-muted">单卡估算 {gib(breakdown.per_gpu_bytes ?? breakdown.total_bytes)} · 显卡容量 {gib(capacity)}</p></Card>
}
