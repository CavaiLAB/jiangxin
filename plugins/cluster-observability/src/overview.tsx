import { useCallback } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Activity,
  Cpu,
  Database,
  ExternalLink,
  FileSearch,
  GitBranch,
  HardDrive,
  Server,
  Settings2,
} from 'lucide-react'
import type { ObservabilityComponentStatus } from './types'
import {
  formatBytes,
  formatDateTime,
  ObsBadge,
  ObsFeedback,
  ObsLoadBoundary,
  ObsProgressBar,
  type ObsTone,
  type ObsViewProps,
  useObsLoad,
} from './ui'

function statusBadge(status: string): { label: string; tone: ObsTone } {
  switch (status) {
    case 'connected':
    case 'exporting':
    case 'active':
    case 'healthy':
      return { label: '运行中', tone: 'success' }
    case 'configured':
      return { label: '已配置', tone: 'brand' }
    case 'local_active':
    case 'local_buffer':
      return { label: '本机生效', tone: 'brand' }
    case 'on_demand':
    case 'optional':
      return { label: '按需选配', tone: 'neutral' }
    case 'pending':
    case 'degraded':
      return { label: '待检查', tone: 'warn' }
    default:
      return { label: '未启用', tone: 'neutral' }
  }
}

function targetRouteForComponent(comp: ObservabilityComponentStatus): string {
  switch (comp.id) {
    case 'k3s':
      return 'obs-nodes'
    case 'prometheus':
    case 'grafana':
      return 'obs-metrics'
    case 'elk':
      return 'obs-logs'
    case 'tracing':
    case 'otel-collector':
      return 'obs-traces'
    default:
      return 'obs-settings'
  }
}

export function ObsOverviewView({ api, navigate, onAccessError }: ObsViewProps) {
  const load = useCallback((signal: AbortSignal) => api.overview(signal), [api])
  const state = useObsLoad(load)

  return (
    <ObsLoadBoundary state={state} onAccessError={onAccessError} onRetry={state.reload}>
      {data => {
        const { summary, otelRuntime } = data
        const editionTone: ObsTone =
          data.detectedEdition === 'k3s'
            ? 'brand'
            : data.detectedEdition === 'standalone-aspire'
              ? 'success'
              : 'neutral'

        return (
          <div className="obs-stack">
            <div className="obs-banner-card">
              <div className="obs-banner-main">
                <div className="obs-banner-badges">
                  <ObsBadge tone={editionTone}>{data.editionLabel}</ObsBadge>
                  <ObsBadge tone={data.sourceMode === 'k3s_api' ? 'success' : 'neutral'}>
                    {data.sourceMode === 'k3s_api' ? 'K3s 控制面直连' : '单机宿主实时探针'}
                  </ObsBadge>
                  <ObsBadge tone={data.hasRuntimeOverride ? 'warn' : 'neutral'}>
                    {data.hasRuntimeOverride ? '插件自定义配置' : '部署预置配置'}
                  </ObsBadge>
                </div>
                <h2 className="obs-section-title">
                  {data.clusterName} · 服务器与全栈可观测运行态势
                </h2>
                <p className="obs-muted">
                  {data.detectedEdition === 'k3s'
                    ? '当前运行于 K3s 集群形态：通过 OpenTelemetry 采集管线统一汇集日志、指标与分布式调用链至 ELK、Prometheus 与 Grafana。'
                    : data.detectedEdition === 'standalone-aspire'
                      ? '当前运行于单机 Aspire 遥测形态：宿主已连接 OTLP 接收端，统一汇聚结构化日志、运行时指标与全链路追踪。'
                      : '当前运行于单机轻量监控形态：自动采集本机服务器 CPU、内存、磁盘与网络状态，并在进程内保留最近 OTel 日志与调用链。'}
                </p>
              </div>
              <div className="obs-banner-actions">
                <Button variant="outline" size="sm" icon={<Server size={14} />} onClick={() => navigate('obs-nodes')}>
                  查看服务器状态
                </Button>
                <Button variant="outline" size="sm" icon={<Settings2 size={14} />} onClick={() => navigate('obs-settings')}>
                  监控插件配置
                </Button>
              </div>
            </div>

            {data.warning && <ObsFeedback>{data.warning}</ObsFeedback>}

            <div className="obs-kpi-grid">
              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">节点与服务器状态</span>
                  <Server size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">
                  {summary.readyNodes} <span className="obs-kpi-sub">/ {summary.totalNodes} 就绪</span>
                </div>
                <div className="obs-kpi-meta">
                  {summary.cordonedNodes > 0 && <ObsBadge tone="warn">{summary.cordonedNodes} 台已封锁调度</ObsBadge>}
                  {summary.notReadyNodes > 0 && <ObsBadge tone="danger">{summary.notReadyNodes} 台未就绪</ObsBadge>}
                  {summary.cordonedNodes === 0 && summary.notReadyNodes === 0 && (
                    <span className="obs-muted">全部节点健康可调度</span>
                  )}
                </div>
              </div>

              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">CPU 算力负载</span>
                  <Cpu size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">{summary.cpuUsagePercent}%</div>
                <ObsProgressBar
                  percent={summary.cpuUsagePercent}
                  detail={`${summary.cpuUsedCores} / ${summary.cpuCores} 核`}
                />
              </div>

              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">物理内存占用</span>
                  <Activity size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">{summary.memoryUsagePercent}%</div>
                <ObsProgressBar
                  percent={summary.memoryUsagePercent}
                  detail={`${formatBytes(summary.memoryUsedBytes)} / ${formatBytes(summary.memoryTotalBytes)}`}
                />
              </div>

              <div className="obs-card obs-kpi-card">
                <div className="obs-kpi-header">
                  <span className="obs-kpi-label">磁盘与运行负载</span>
                  <HardDrive size={16} className="obs-kpi-icon" />
                </div>
                <div className="obs-kpi-value">
                  {summary.runningWorkloads} <span className="obs-kpi-sub">运行实例</span>
                </div>
                <ObsProgressBar
                  percent={summary.diskUsagePercent}
                  detail={`存储已用 ${formatBytes(summary.diskUsedBytes)} (${summary.diskUsagePercent}%)`}
                />
              </div>
            </div>

            <div className="obs-card">
              <div className="obs-card-header">
                <div>
                  <h3 className="obs-card-title">OpenTelemetry 应用侧统一遥测流水线</h3>
                  <p className="obs-muted">
                    服务标识 <code>{otelRuntime.serviceName}</code> · 采集时间 {formatDateTime(data.collectedAt)}
                  </p>
                </div>
                <div className="obs-inline-actions">
                  <Button variant="outline" size="sm" icon={<FileSearch size={14} />} onClick={() => navigate('obs-logs')}>
                    检索日志 ({otelRuntime.capturedLogCount})
                  </Button>
                  <Button variant="outline" size="sm" icon={<GitBranch size={14} />} onClick={() => navigate('obs-traces')}>
                    追踪链路 ({otelRuntime.capturedSpanCount})
                  </Button>
                </div>
              </div>
              <div className="obs-otel-strip">
                <div className="obs-otel-pill">
                  <span>OTLP 外部导出</span>
                  <ObsBadge tone={otelRuntime.otlpExportEnabled ? 'success' : 'neutral'}>
                    {otelRuntime.otlpExportEnabled ? '已开启' : '仅本机缓冲'}
                  </ObsBadge>
                </div>
                <div className="obs-otel-pill">
                  <span>Traces 全链路</span>
                  <ObsBadge tone={otelRuntime.tracingEnabled ? 'success' : 'neutral'}>
                    {otelRuntime.tracingEnabled ? '采集中' : '已关闭'}
                  </ObsBadge>
                </div>
                <div className="obs-otel-pill">
                  <span>Metrics 指标</span>
                  <ObsBadge tone={otelRuntime.metricsEnabled ? 'success' : 'neutral'}>
                    {otelRuntime.metricsEnabled ? '采集中' : '已关闭'}
                  </ObsBadge>
                </div>
                <div className="obs-otel-pill">
                  <span>Logs 结构化日志</span>
                  <ObsBadge tone={otelRuntime.loggingEnabled ? 'success' : 'neutral'}>
                    {otelRuntime.loggingEnabled ? '采集中' : '已关闭'}
                  </ObsBadge>
                </div>
                <div className="obs-otel-pill obs-otel-pill--wide">
                  <span>导出端点</span>
                  <code>{otelRuntime.otlpEndpoint || 'in-memory://kun-telemetry-buffer'}</code>
                </div>
              </div>
            </div>

            <div className="obs-card">
              <div className="obs-card-header">
                <div>
                  <h3 className="obs-card-title">微服务监控与可观测基础组件拓扑</h3>
                  <p className="obs-muted">
                    按当前部署版本动态装配：K3s 集群版启用 ELK + Prometheus + Grafana + 链路追踪；单机版按需对接 Aspire Dashboard。
                  </p>
                </div>
              </div>
              <div className="obs-topology-grid">
                {data.components.map(comp => {
                  const badge = statusBadge(comp.status)
                  return (
                    <div key={comp.id} className="obs-topology-item">
                      <div className="obs-topology-top">
                        <div className="obs-topology-title">
                          <Database size={15} aria-hidden="true" />
                          <strong>{comp.name}</strong>
                        </div>
                        <ObsBadge tone={badge.tone}>{badge.label}</ObsBadge>
                      </div>
                      <p className="obs-topology-role">{comp.role}</p>
                      <div className="obs-topology-summary">{comp.summary}</div>
                      {comp.endpoint && (
                        <div className="obs-topology-endpoint">
                          <code>{comp.endpoint}</code>
                        </div>
                      )}
                      <div className="obs-topology-footer">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(targetRouteForComponent(comp))}
                        >
                          进入面板
                        </Button>
                        {comp.externalUrl && (
                          <a
                            className="obs-external-link"
                            href={comp.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            外部控制台 <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )
      }}
    </ObsLoadBoundary>
  )
}
