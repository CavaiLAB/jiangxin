import { useCallback } from 'react'
import { Activity, BarChart3, ExternalLink, Gauge, Layers, Zap } from 'lucide-react'
import {
  formatBytes,
  formatDateTime,
  formatUptime,
  ObsBadge,
  ObsLoadBoundary,
  ObsProgressBar,
  type ObsViewProps,
  useObsLoad,
} from './ui'

export function ObsMetricsView({ api, onAccessError }: ObsViewProps) {
  const load = useCallback((signal: AbortSignal) => api.metrics(signal), [api])
  const state = useObsLoad(load)

  return (
    <ObsLoadBoundary state={state} onAccessError={onAccessError} onRetry={state.reload}>
      {data => {
        const { goldenSignals, runtimeMetrics } = data
        return (
          <div className="obs-stack">
            <div className="obs-kpi-grid">
              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">请求吞吐率 (RPS)</span>
                  <Zap size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">{goldenSignals.requestsPerSecond} /s</div>
                <span className="obs-muted">
                  数据源：{data.source === 'prometheus' ? 'Prometheus 聚合' : '进程内 OTel 窗口统计'}
                </span>
              </div>

              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">P95 响应延迟</span>
                  <Gauge size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">{goldenSignals.p95LatencyMs} ms</div>
                <span className="obs-muted">微服务调用链分位耗时</span>
              </div>

              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">异常率</span>
                  <Activity size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">{goldenSignals.errorRatePercent}%</div>
                <ObsBadge tone={goldenSignals.errorRatePercent >= 5 ? 'danger' : 'success'}>
                  {goldenSignals.errorRatePercent >= 5 ? '高于告警阈值' : '服务响应稳定'}
                </ObsBadge>
              </div>

              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">运行时持续时间</span>
                  <Layers size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">{formatUptime(runtimeMetrics.uptimeSeconds)}</div>
                <span className="obs-muted">
                  活跃线程 {runtimeMetrics.threadCount} · 待处理队列 {runtimeMetrics.threadPoolPendingWorkItems}
                </span>
              </div>
            </div>

            <div className="obs-detail-columns">
              <div className="obs-card">
                <div className="obs-card-header">
                  <div>
                    <h3 className="obs-card-title">核心水位与健康阈值指标</h3>
                    <p className="obs-muted">采集时刻 {formatDateTime(data.collectedAt)}</p>
                  </div>
                  <ObsBadge tone={data.source === 'prometheus' ? 'success' : 'brand'}>
                    {data.source === 'prometheus' ? 'Prometheus TSDB' : '.NET Runtime & OTel'}
                  </ObsBadge>
                </div>
                <div className="obs-series-list">
                  {data.series.map(item => {
                    const pct = item.threshold > 0 ? Math.min(100, (item.current / item.threshold) * 100) : 0
                    return (
                      <div key={item.key} className="obs-series-row">
                        <ObsProgressBar
                          label={item.label}
                          percent={pct}
                          detail={`${item.current} ${item.unit}（阈值 ${item.threshold} ${item.unit}）`}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="obs-card">
                <div className="obs-card-header">
                  <div>
                    <h3 className="obs-card-title">宿主进程与内存回收（GC）诊断</h3>
                    <p className="obs-muted">实时反映 Kun 平台宿主资源开销</p>
                  </div>
                </div>
                <dl className="obs-kv-grid">
                  <div>
                    <dt>进程 CPU 占用</dt>
                    <dd>{runtimeMetrics.processCpuPercent}%</dd>
                  </div>
                  <div>
                    <dt>工作集物理内存</dt>
                    <dd>{formatBytes(runtimeMetrics.workingSetBytes)}</dd>
                  </div>
                  <div>
                    <dt>.NET 托管堆</dt>
                    <dd>{formatBytes(runtimeMetrics.gcHeapBytes)}</dd>
                  </div>
                  <div>
                    <dt>宿主可用总内存</dt>
                    <dd>{formatBytes(runtimeMetrics.totalAvailableMemoryBytes)}</dd>
                  </div>
                  <div>
                    <dt>GC 回收次数 (Gen 0 / 1 / 2)</dt>
                    <dd>
                      {runtimeMetrics.gen0Collections} / {runtimeMetrics.gen1Collections} /{' '}
                      {runtimeMetrics.gen2Collections}
                    </dd>
                  </div>
                  <div>
                    <dt>线程池队列积压</dt>
                    <dd>{runtimeMetrics.threadPoolPendingWorkItems}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {data.scrapeTargets.length > 0 && (
              <div className="obs-card">
                <div className="obs-card-header">
                  <div>
                    <h3 className="obs-card-title">Prometheus 抓取目标状态 (Scrape Targets)</h3>
                    <p className="obs-muted">包含 node-exporter、otel-collector 与微服务 Pod 指标端点</p>
                  </div>
                </div>
                <div className="obs-table-wrap">
                  <table className="obs-table">
                    <thead>
                      <tr>
                        <th>Job</th>
                        <th>实例端点</th>
                        <th>健康状态</th>
                        <th>抓取耗时</th>
                        <th>最近抓取 / 错误</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.scrapeTargets.map((target, idx) => (
                        <tr key={`${target.job}-${target.instance}-${idx}`}>
                          <td>
                            <strong>{target.job}</strong>
                          </td>
                          <td>
                            <code>{target.instance}</code>
                          </td>
                          <td>
                            <ObsBadge tone={target.health === 'up' ? 'success' : 'danger'}>
                              {target.health.toUpperCase()}
                            </ObsBadge>
                          </td>
                          <td>{target.scrapeDurationMs} ms</td>
                          <td className="obs-muted">
                            {target.lastError || formatDateTime(target.lastScrape)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="obs-card">
              <div className="obs-card-header">
                <div>
                  <h3 className="obs-card-title">Grafana 大盘与外部可观测工作台联动</h3>
                  <p className="obs-muted">
                    在部署配置或「监控配置」页设置 Grafana / Prometheus / Aspire 外部地址后即可一键直达对应大盘。
                  </p>
                </div>
              </div>
              {data.dashboards.length === 0 ? (
                <div className="obs-empty-inline">
                  当前尚未配置外部 Grafana 或 Aspire 面板链接；可在「监控配置」页填入部署地址，或直接使用上方实时内置指标。
                </div>
              ) : (
                <div className="obs-topology-grid">
                  {data.dashboards.map(dash => (
                    <div key={dash.id} className="obs-topology-item">
                      <div className="obs-topology-top">
                        <div className="obs-topology-title">
                          <BarChart3 size={15} aria-hidden="true" />
                          <strong>{dash.title}</strong>
                        </div>
                        <ObsBadge tone="brand">{dash.category}</ObsBadge>
                      </div>
                      <p className="obs-topology-role">{dash.description}</p>
                      <div className="obs-topology-footer">
                        <a
                          className="obs-external-link"
                          href={dash.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          新窗口打开大盘 <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      }}
    </ObsLoadBoundary>
  )
}
