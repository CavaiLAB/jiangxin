import { useCallback, useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { ExternalLink, GitBranch, Search, X } from 'lucide-react'
import type { ClusterLogItem } from './types'
import {
  formatDateTime,
  ObsBadge,
  ObsLoadBoundary,
  type ObsTone,
  type ObsViewProps,
  useObsLoad,
} from './ui'

const LEVELS = ['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG'] as const

function levelTone(level: string): ObsTone {
  const upper = level.toUpperCase()
  if (upper === 'ERROR' || upper === 'CRITICAL' || upper === 'FATAL') return 'danger'
  if (upper === 'WARN' || upper === 'WARNING') return 'warn'
  if (upper === 'INFO') return 'brand'
  return 'neutral'
}

export function ObsLogsView({
  api,
  navigate,
  onAccessError,
  focusTraceId,
  setFocusTraceId,
}: ObsViewProps) {
  const [level, setLevel] = useState<string>('ALL')
  const [service, setService] = useState('')
  const [traceFilter, setTraceFilter] = useState(focusTraceId)
  const [keyword, setKeyword] = useState('')
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null)

  useEffect(() => {
    if (focusTraceId) {
      setTraceFilter(focusTraceId)
    }
  }, [focusTraceId])

  const load = useCallback(
    (signal: AbortSignal) =>
      api.logs(
        {
          level: level === 'ALL' ? undefined : level,
          service: service.trim() || undefined,
          traceId: traceFilter.trim() || undefined,
          q: keyword.trim() || undefined,
          limit: 120,
        },
        signal,
      ),
    [api, keyword, level, service, traceFilter],
  )
  const state = useObsLoad(load)

  function jumpToTrace(traceId: string) {
    setFocusTraceId(traceId)
    navigate('obs-traces')
  }

  return (
    <div className="obs-stack">
      <div className="obs-filter-bar obs-filter-bar--wrap">
        <div className="obs-segmented" role="tablist" aria-label="日志级别">
          {LEVELS.map(lv => (
            <button
              key={lv}
              type="button"
              role="tab"
              aria-selected={level === lv}
              className={`obs-seg-btn ${level === lv ? 'is-active' : ''}`}
              onClick={() => setLevel(lv)}
            >
              {lv === 'ALL' ? '全部级别' : lv}
            </button>
          ))}
        </div>

        <div className="obs-search-box">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            value={keyword}
            onChange={e => setKeyword(e.target.value)}
            placeholder="检索日志正文、Logger 或异常信息…"
            aria-label="日志关键字"
          />
        </div>

        <input
          className="obs-text-input"
          type="text"
          value={service}
          onChange={e => setService(e.target.value)}
          placeholder="按服务名过滤 (如 kun-platform)"
          aria-label="按服务名过滤"
        />

        <div className="obs-trace-filter-box">
          <input
            className="obs-text-input"
            type="text"
            value={traceFilter}
            onChange={e => {
              setTraceFilter(e.target.value)
              if (!e.target.value) setFocusTraceId('')
            }}
            placeholder="按 TraceId 关联检索…"
            aria-label="按 TraceId 过滤"
          />
          {traceFilter && (
            <button
              type="button"
              className="obs-clear-btn"
              title="清除 TraceId 筛选"
              onClick={() => {
                setTraceFilter('')
                setFocusTraceId('')
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <ObsLoadBoundary state={state} onAccessError={onAccessError} onRetry={state.reload}>
        {data => (
          <div className="obs-card">
            <div className="obs-card-header">
              <div>
                <h3 className="obs-card-title">
                  微服务与节点结构化日志（共 {data.total} 条）
                </h3>
                <p className="obs-muted">
                  数据源：
                  {data.source === 'elk'
                    ? `ELK Elasticsearch（索引 ${data.indexPattern}）`
                    : data.source === 'hybrid'
                      ? `ELK Elasticsearch + 进程内 OTel 实时缓冲`
                      : 'OpenTelemetry 进程内结构化环形缓冲'}
                </p>
              </div>
              <div className="obs-inline-actions">
                {data.kibanaUrl && (
                  <a
                    className="obs-external-link"
                    href={data.kibanaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    打开 Kibana 检索 <ExternalLink size={12} />
                  </a>
                )}
                {data.aspireLogsUrl && (
                  <a
                    className="obs-external-link"
                    href={data.aspireLogsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    打开 Aspire 日志台 <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>

            {data.items.length === 0 ? (
              <div className="obs-empty">当前筛选条件下暂无日志记录。</div>
            ) : (
              <div className="obs-log-list">
                {data.items.map((item: ClusterLogItem, idx: number) => {
                  const isOpen = expandedIdx === idx
                  const attrEntries = Object.entries(item.attributes ?? {})
                  return (
                    <div
                      key={`${item.timestamp}-${item.spanId ?? idx}-${idx}`}
                      className={`obs-log-row ${isOpen ? 'is-open' : ''}`}
                    >
                      <div
                        className="obs-log-summary"
                        onClick={() => setExpandedIdx(isOpen ? null : idx)}
                      >
                        <span className="obs-log-time">{formatDateTime(item.timestamp)}</span>
                        <ObsBadge tone={levelTone(item.level)}>{item.level}</ObsBadge>
                        <code className="obs-log-svc">{item.service}</code>
                        <span className="obs-log-msg">{item.message || item.category}</span>
                        {item.traceId && (
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<GitBranch size={12} />}
                            onClick={e => {
                              e.stopPropagation()
                              jumpToTrace(item.traceId!)
                            }}
                          >
                            {item.traceId.slice(0, 8)}…
                          </Button>
                        )}
                      </div>

                      {isOpen && (
                        <div className="obs-log-detail">
                          <div className="obs-log-meta-grid">
                            <div>
                              <span>Logger 分类：</span>
                              <code>{item.category}</code>
                            </div>
                            <div>
                              <span>采集来源：</span>
                              <code>{item.origin === 'elk' ? 'ELK Elasticsearch' : 'OTel RingBuffer'}</code>
                            </div>
                            {item.host && (
                              <div>
                                <span>服务器节点：</span>
                                <code>{item.host}</code>
                              </div>
                            )}
                            {item.pod && (
                              <div>
                                <span>Pod 实例：</span>
                                <code>{item.pod}</code>
                              </div>
                            )}
                            {item.traceId && (
                              <div>
                                <span>W3C TraceId：</span>
                                <code>{item.traceId}</code>
                              </div>
                            )}
                            {item.spanId && (
                              <div>
                                <span>SpanId：</span>
                                <code>{item.spanId}</code>
                              </div>
                            )}
                          </div>

                          {item.exceptionMessage && (
                            <pre className="obs-exception-box">
                              {item.exceptionType ? `${item.exceptionType}: ` : ''}
                              {item.exceptionMessage}
                            </pre>
                          )}

                          {attrEntries.length > 0 && (
                            <div className="obs-labels-block">
                              <span className="obs-muted">结构化字段与上下文：</span>
                              {attrEntries.map(([k, v]) => (
                                <code key={k} className="obs-kv-tag">
                                  {k}={v}
                                </code>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </ObsLoadBoundary>
    </div>
  )
}
