import { useCallback, useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { ExternalLink, FileSearch, Search, X } from 'lucide-react'
import type { DistributedTraceItem } from './types'
import {
  formatDateTime,
  ObsBadge,
  ObsLoadBoundary,
  type ObsViewProps,
  useObsLoad,
} from './ui'

export function ObsTracesView({
  api,
  navigate,
  onAccessError,
  focusTraceId,
  setFocusTraceId,
}: ObsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'error' | 'slow'>('all')
  const [service, setService] = useState('')
  const [traceId, setTraceId] = useState(focusTraceId)
  const [keyword, setKeyword] = useState('')
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(focusTraceId || null)

  useEffect(() => {
    if (focusTraceId) {
      setTraceId(focusTraceId)
      setSelectedTraceId(focusTraceId)
    }
  }, [focusTraceId])

  const load = useCallback(
    (signal: AbortSignal) =>
      api.traces(
        {
          status: statusFilter,
          service: service.trim() || undefined,
          traceId: traceId.trim() || undefined,
          q: keyword.trim() || undefined,
          limit: 50,
        },
        signal,
      ),
    [api, keyword, service, statusFilter, traceId],
  )
  const state = useObsLoad(load)

  function jumpToLogs(targetTraceId: string) {
    setFocusTraceId(targetTraceId)
    navigate('obs-logs')
  }

  return (
    <div className="obs-stack">
      <div className="obs-filter-bar obs-filter-bar--wrap">
        <div className="obs-segmented" role="tablist" aria-label="追踪状态筛选">
          {(
            [
              ['all', '全部链路'],
              ['error', '异常链路'],
              ['slow', '慢调用 (≥300ms)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={`obs-seg-btn ${statusFilter === key ? 'is-active' : ''}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="obs-search-box">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            value={keyword}
            onChange={e => setKeyword(e.target.value)}
            placeholder="搜索操作名、路由或命令处理器…"
            aria-label="追踪关键字"
          />
        </div>

        <input
          className="obs-text-input"
          type="text"
          value={service}
          onChange={e => setService(e.target.value)}
          placeholder="服务名 (如 kun-platform)"
          aria-label="服务名过滤"
        />

        <div className="obs-trace-filter-box">
          <input
            className="obs-text-input"
            type="text"
            value={traceId}
            onChange={e => {
              setTraceId(e.target.value)
              if (!e.target.value) setFocusTraceId('')
            }}
            placeholder="精确 W3C TraceId…"
            aria-label="W3C TraceId"
          />
          {traceId && (
            <button
              type="button"
              className="obs-clear-btn"
              title="清除 TraceId"
              onClick={() => {
                setTraceId('')
                setFocusTraceId('')
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <ObsLoadBoundary state={state} onAccessError={onAccessError} onRetry={state.reload}>
        {data => {
          const activeTrace: DistributedTraceItem | null =
            data.traces.find(t => t.traceId === selectedTraceId) ?? data.traces[0] ?? null

          return (
            <div className="obs-stack">
              <div className="obs-card">
                <div className="obs-card-header">
                  <div>
                    <h3 className="obs-card-title">
                      OpenTelemetry 分布式调用链列表（共 {data.total} 条）
                    </h3>
                    <p className="obs-muted">
                      数据源：
                      {data.source === 'jaeger_tempo'
                        ? `${data.provider} 追踪存储`
                        : data.source === 'hybrid'
                          ? `${data.provider} + 进程内实时 Span 缓冲`
                          : '进程内 OpenTelemetry Activity 环形缓冲'}
                    </p>
                  </div>
                  <div className="obs-inline-actions">
                    {data.tracingUiUrl && (
                      <a
                        className="obs-external-link"
                        href={data.tracingUiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        打开 {data.provider} 追踪台 <ExternalLink size={12} />
                      </a>
                    )}
                    {data.aspireTracesUrl && (
                      <a
                        className="obs-external-link"
                        href={data.aspireTracesUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        打开 Aspire 追踪台 <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>

                {data.traces.length === 0 ? (
                  <div className="obs-empty">当前筛选条件下暂无调用链记录。</div>
                ) : (
                  <div className="obs-table-wrap">
                    <table className="obs-table obs-table--clickable">
                      <thead>
                        <tr>
                          <th>TraceId / 入口操作</th>
                          <th>涉及服务</th>
                          <th>Span 数</th>
                          <th>总耗时</th>
                          <th>状态</th>
                          <th>发起时间 / 关联</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.traces.map(trace => {
                          const isSelected = activeTrace?.traceId === trace.traceId
                          return (
                            <tr
                              key={trace.traceId}
                              className={isSelected ? 'is-selected' : ''}
                              onClick={() => setSelectedTraceId(trace.traceId)}
                            >
                              <td>
                                <div>
                                  <strong>{trace.rootOperation}</strong>
                                </div>
                                <code className="obs-muted">{trace.traceId}</code>
                              </td>
                              <td>
                                <div className="obs-role-row">
                                  {trace.services.map(svc => (
                                    <ObsBadge key={svc} tone="brand">
                                      {svc}
                                    </ObsBadge>
                                  ))}
                                </div>
                              </td>
                              <td>{trace.spanCount}</td>
                              <td>
                                <strong>{trace.durationMs} ms</strong>
                              </td>
                              <td>
                                <ObsBadge tone={trace.status === 'Error' ? 'danger' : 'success'}>
                                  {trace.status === 'Error'
                                    ? `异常 (${trace.errorCount})`
                                    : '正常'}
                                </ObsBadge>
                              </td>
                              <td>
                                <div className="obs-inline-actions" onClick={e => e.stopPropagation()}>
                                  <span className="obs-muted">{formatDateTime(trace.startTime)}</span>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    icon={<FileSearch size={12} />}
                                    onClick={() => jumpToLogs(trace.traceId)}
                                  >
                                    关联日志
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {activeTrace && (
                <div className="obs-card" aria-label={`链路瀑布图 ${activeTrace.traceId}`}>
                  <div className="obs-card-header">
                    <div>
                      <h3 className="obs-card-title">
                        调用链瀑布图：{activeTrace.rootOperation}（{activeTrace.durationMs} ms）
                      </h3>
                      <p className="obs-muted">
                        TraceId <code>{activeTrace.traceId}</code>
                        {activeTrace.tenantId ? ` · 租户 ${activeTrace.tenantId}` : ''}
                        {activeTrace.userId ? ` · 用户 ${activeTrace.userId}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<FileSearch size={13} />}
                      onClick={() => jumpToLogs(activeTrace.traceId)}
                    >
                      检索同链路日志
                    </Button>
                  </div>

                  <div className="obs-waterfall">
                    {activeTrace.spans.map(span => {
                      const total = Math.max(activeTrace.durationMs, 0.1)
                      const leftPct = Math.min(96, Math.max(0, (span.offsetMs / total) * 100))
                      const widthPct = Math.max(2, Math.min(100 - leftPct, (span.durationMs / total) * 100))
                      const isErr = span.status === 'Error'
                      const tagEntries = Object.entries(span.tags ?? {})

                      return (
                        <div key={span.spanId} className="obs-waterfall-row">
                          <div className="obs-waterfall-meta">
                            <div className="obs-waterfall-op">
                              <ObsBadge tone={isErr ? 'danger' : 'brand'}>{span.serviceName}</ObsBadge>
                              <strong>{span.operationName}</strong>
                            </div>
                            <span className="obs-muted">
                              {span.sourceName} · {span.kind} · {span.durationMs} ms
                            </span>
                          </div>
                          <div className="obs-waterfall-bar-wrap">
                            <div className="obs-waterfall-track">
                              <div
                                className={`obs-waterfall-bar ${isErr ? 'is-error' : ''}`}
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                title={`+${span.offsetMs}ms · 耗时 ${span.durationMs}ms`}
                              />
                            </div>
                            {tagEntries.length > 0 && (
                              <div className="obs-waterfall-tags">
                                {tagEntries.slice(0, 6).map(([k, v]) => (
                                  <code key={k} className="obs-kv-tag">
                                    {k}={v}
                                  </code>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        }}
      </ObsLoadBoundary>
    </div>
  )
}
