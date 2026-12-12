import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { Activity, RotateCcw, Save, ShieldCheck } from 'lucide-react'
import type {
  ClusterObservabilityConfigView,
  ClusterObservabilityConfigWriteInput,
  ComponentProbeItem,
  ObservabilityEdition,
} from './types'
import {
  formatDateTime,
  formatObsError,
  ObsBadge,
  ObsFeedback,
  ObsLoadBoundary,
  type ObsTone,
  type ObsViewProps,
  useObsLoad,
} from './ui'

interface FormDraft {
  edition: ObservabilityEdition
  clusterName: string
  k3sEnabled: boolean
  k3sUseInCluster: boolean
  k3sApiServerUrl: string
  k3sBearerToken: string
  k3sClearToken: boolean
  k3sNamespace: string
  otelEnabled: boolean
  otlpEndpoint: string
  otelProtocol: string
  exportTraces: boolean
  exportMetrics: boolean
  exportLogs: boolean
  enrichBaggage: boolean
  promEnabled: boolean
  promEndpointUrl: string
  promExternalUrl: string
  grafanaEnabled: boolean
  grafanaExternalUrl: string
  grafanaNodePath: string
  grafanaApmPath: string
  grafanaApiToken: string
  grafanaClearToken: boolean
  elkEnabled: boolean
  elasticsearchUrl: string
  kibanaUrl: string
  elkIndexPattern: string
  elkApiKey: string
  elkClearKey: boolean
  tracingEnabled: boolean
  tracingProvider: string
  tracingQueryUrl: string
  tracingExternalUiUrl: string
  aspireActivationMode: string
  aspireDashboardUrl: string
  aspireOtlpEndpoint: string
}

function toDraft(view: ClusterObservabilityConfigView): FormDraft {
  const c = view.config
  return {
    edition: c.edition,
    clusterName: c.clusterName ?? '',
    k3sEnabled: c.k3s.enabled,
    k3sUseInCluster: c.k3s.useInCluster,
    k3sApiServerUrl: c.k3s.apiServerUrl ?? '',
    k3sBearerToken: '',
    k3sClearToken: false,
    k3sNamespace: c.k3s.defaultNamespace || 'default',
    otelEnabled: c.otel.enabled,
    otlpEndpoint: c.otel.otlpEndpoint ?? '',
    otelProtocol: c.otel.protocol || 'grpc',
    exportTraces: c.otel.exportTraces,
    exportMetrics: c.otel.exportMetrics,
    exportLogs: c.otel.exportLogs,
    enrichBaggage: c.otel.enrichBaggage,
    promEnabled: c.prometheus.enabled,
    promEndpointUrl: c.prometheus.endpointUrl ?? '',
    promExternalUrl: c.prometheus.externalUrl ?? '',
    grafanaEnabled: c.grafana.enabled,
    grafanaExternalUrl: c.grafana.externalUrl ?? '',
    grafanaNodePath: c.grafana.nodeDashboardPath || '/d/k3s-nodes',
    grafanaApmPath: c.grafana.microserviceDashboardPath || '/d/kun-otel-apm',
    grafanaApiToken: '',
    grafanaClearToken: false,
    elkEnabled: c.elk.enabled,
    elasticsearchUrl: c.elk.elasticsearchUrl ?? '',
    kibanaUrl: c.elk.kibanaUrl ?? '',
    elkIndexPattern: c.elk.indexPattern || 'k3s-logs-*,kun-logs-*',
    elkApiKey: '',
    elkClearKey: false,
    tracingEnabled: c.tracing.enabled,
    tracingProvider: c.tracing.provider || 'jaeger',
    tracingQueryUrl: c.tracing.queryUrl ?? '',
    tracingExternalUiUrl: c.tracing.externalUiUrl ?? '',
    aspireActivationMode: c.aspire.activationMode || 'on_demand',
    aspireDashboardUrl: c.aspire.dashboardUrl ?? '',
    aspireOtlpEndpoint: c.aspire.otlpEndpoint ?? '',
  }
}

function buildPayload(revision: number, d: FormDraft): ClusterObservabilityConfigWriteInput {
  return {
    revision,
    edition: d.edition,
    clusterName: d.clusterName.trim(),
    k3s: {
      enabled: d.k3sEnabled,
      useInCluster: d.k3sUseInCluster,
      apiServerUrl: d.k3sApiServerUrl.trim() || null,
      bearerToken: d.k3sBearerToken.trim() || null,
      clearBearerToken: d.k3sClearToken,
      defaultNamespace: d.k3sNamespace.trim() || 'default',
    },
    otel: {
      enabled: d.otelEnabled,
      otlpEndpoint: d.otlpEndpoint.trim() || null,
      protocol: d.otelProtocol,
      exportTraces: d.exportTraces,
      exportMetrics: d.exportMetrics,
      exportLogs: d.exportLogs,
      enrichBaggage: d.enrichBaggage,
    },
    prometheus: {
      enabled: d.promEnabled,
      endpointUrl: d.promEndpointUrl.trim() || null,
      externalUrl: d.promExternalUrl.trim() || null,
    },
    grafana: {
      enabled: d.grafanaEnabled,
      externalUrl: d.grafanaExternalUrl.trim() || null,
      nodeDashboardPath: d.grafanaNodePath.trim() || '/d/k3s-nodes',
      microserviceDashboardPath: d.grafanaApmPath.trim() || '/d/kun-otel-apm',
      apiToken: d.grafanaApiToken.trim() || null,
      clearApiToken: d.grafanaClearToken,
    },
    elk: {
      enabled: d.elkEnabled,
      elasticsearchUrl: d.elasticsearchUrl.trim() || null,
      kibanaUrl: d.kibanaUrl.trim() || null,
      indexPattern: d.elkIndexPattern.trim() || 'k3s-logs-*,kun-logs-*',
      apiKey: d.elkApiKey.trim() || null,
      clearApiKey: d.elkClearKey,
    },
    tracing: {
      enabled: d.tracingEnabled,
      provider: d.tracingProvider,
      queryUrl: d.tracingQueryUrl.trim() || null,
      externalUiUrl: d.tracingExternalUiUrl.trim() || null,
    },
    aspire: {
      activationMode: d.aspireActivationMode,
      dashboardUrl: d.aspireDashboardUrl.trim() || null,
      otlpEndpoint: d.aspireOtlpEndpoint.trim() || null,
    },
  }
}

function probeTone(item: ComponentProbeItem): ObsTone {
  if (item.reachable) return 'success'
  if (!item.configured) return 'neutral'
  return 'danger'
}

export function ObsSettingsView({ api, can, onAccessError }: ObsViewProps) {
  const load = useCallback((signal: AbortSignal) => api.config(signal), [api])
  const state = useObsLoad(load)

  const [draft, setDraft] = useState<FormDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [probing, setProbing] = useState(false)
  const [probeResults, setProbeResults] = useState<ComponentProbeItem[] | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; danger?: boolean } | null>(null)

  const readyData = state.kind === 'ready' ? state.data : null
  useEffect(() => {
    if (readyData) {
      setDraft(toDraft(readyData))
    }
  }, [readyData])

  async function handleSave(e: FormEvent, currentRevision: number) {
    e.preventDefault()
    if (!draft) return
    setSaving(true)
    setFeedback(null)
    try {
      const updated = await api.saveConfig(buildPayload(currentRevision, draft))
      setDraft(toDraft(updated))
      setFeedback({ text: '已保存监控插件连接配置（凭据已加密落盘）。' })
      state.reload()
    } catch (err) {
      setFeedback({ text: formatObsError(err), danger: true })
    } finally {
      setSaving(false)
    }
  }

  async function handleResetToPreset(currentRevision: number) {
    setSaving(true)
    setFeedback(null)
    try {
      const updated = await api.saveConfig({ revision: currentRevision, resetToPreset: true })
      setDraft(toDraft(updated))
      setFeedback({ text: '已清除运行时覆盖，恢复为部署环境变量/配置文件预置值。' })
      state.reload()
    } catch (err) {
      setFeedback({ text: formatObsError(err), danger: true })
    } finally {
      setSaving(false)
    }
  }

  async function handleProbe(currentRevision: number) {
    if (!draft) return
    setProbing(true)
    setFeedback(null)
    try {
      const res = await api.probe(buildPayload(currentRevision, draft))
      setProbeResults(res.results)
    } catch (err) {
      setFeedback({ text: formatObsError(err), danger: true })
    } finally {
      setProbing(false)
    }
  }

  return (
    <ObsLoadBoundary state={state} onAccessError={onAccessError} onRetry={state.reload}>
      {data => {
        const d = draft ?? toDraft(data)
        const writable = data.canManageStack && can('stack.manage')
        const canProbe = data.canManageStack && can('stack.probe')
        const update = (patch: Partial<FormDraft>) => setDraft(prev => ({ ...(prev ?? d), ...patch }))

        return (
          <form className="obs-stack" onSubmit={e => void handleSave(e, data.revision)}>
            <div className="obs-card">
              <div className="obs-card-header">
                <div>
                  <h3 className="obs-card-title">部署预置与版本形态识别</h3>
                  <p className="obs-muted">
                    既可在部署期通过环境变量 / ConfigMap 预配开箱即用，也可在此作为应用插件在线查看、探测或覆盖。
                  </p>
                </div>
                <div className="obs-inline-actions">
                  <ObsBadge tone="brand">{data.editionLabel}</ObsBadge>
                  <ObsBadge tone={data.hasRuntimeOverride ? 'warn' : 'success'}>
                    {data.hasRuntimeOverride
                      ? `插件覆盖中 (修订 #${data.revision})`
                      : '当前使用部署预置'}
                  </ObsBadge>
                </div>
              </div>

              <dl className="obs-kv-grid">
                <div>
                  <dt>集群内 ServiceAccount 检测</dt>
                  <dd>{data.preset.inClusterServiceAccountDetected ? '已挂载 K3s ServiceAccount' : '未检测到（非集群容器或本机）'}</dd>
                </div>
                <div>
                  <dt>预置 OTLP 导出端点</dt>
                  <dd><code>{data.preset.otlpEndpoint || '未预置'}</code></dd>
                </div>
                <div>
                  <dt>预置 Prometheus / Grafana</dt>
                  <dd>
                    <code>{data.preset.prometheusUrl || '—'}</code> /{' '}
                    <code>{data.preset.grafanaUrl || '—'}</code>
                  </dd>
                </div>
                <div>
                  <dt>预置 ELK / Aspire</dt>
                  <dd>
                    <code>{data.preset.elasticsearchUrl || '—'}</code> /{' '}
                    <code>{data.preset.aspireDashboardUrl || '—'}</code>
                  </dd>
                </div>
              </dl>
            </div>

            {feedback && <ObsFeedback danger={feedback.danger}>{feedback.text}</ObsFeedback>}

            {probeResults && (
              <div className="obs-card" aria-label="组件连通性探测结果">
                <div className="obs-card-header">
                  <h3 className="obs-card-title">监控组件实时连通性探测结果</h3>
                </div>
                <div className="obs-table-wrap">
                  <table className="obs-table">
                    <thead>
                      <tr>
                        <th>组件</th>
                        <th>状态</th>
                        <th>HTTP 响应</th>
                        <th>延迟</th>
                        <th>诊断说明</th>
                      </tr>
                    </thead>
                    <tbody>
                      {probeResults.map(item => (
                        <tr key={item.id}>
                          <td><strong>{item.name}</strong></td>
                          <td>
                            <ObsBadge tone={probeTone(item)}>
                              {item.reachable ? '连通正常' : item.configured ? '连接异常' : '未配置'}
                            </ObsBadge>
                          </td>
                          <td>{item.httpStatus ?? '—'}</td>
                          <td>{item.configured ? `${item.latencyMs} ms` : '—'}</td>
                          <td className="obs-muted">{item.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="obs-card">
              <div className="obs-card-header">
                <h3 className="obs-card-title">版本形态与全局标识</h3>
                {data.updatedAt && (
                  <span className="obs-muted">上次更新：{formatDateTime(data.updatedAt)}</span>
                )}
              </div>
              <div className="obs-form-grid">
                <label className="obs-field">
                  <span>监控版本策略</span>
                  <select
                    value={d.edition}
                    disabled={!writable}
                    onChange={e => update({ edition: e.target.value as ObservabilityEdition })}
                  >
                    <option value="auto">自动识别（优先 K3s，其次 Aspire，回退单机本机）</option>
                    <option value="k3s">K3s 集群版（ELK + Prometheus + Grafana + OTel 全链路）</option>
                    <option value="standalone-aspire">单机版 · Aspire 遥测工作台</option>
                    <option value="standalone">单机版 · 本机轻量监控（零外部容器依赖）</option>
                  </select>
                </label>
                <label className="obs-field">
                  <span>集群或单机环境名称</span>
                  <input
                    type="text"
                    value={d.clusterName}
                    disabled={!writable}
                    onChange={e => update({ clusterName: e.target.value })}
                    placeholder="如 k3s-enterprise 或 standalone-node"
                  />
                </label>
              </div>
            </div>

            <div className="obs-detail-columns">
              <div className="obs-card">
                <div className="obs-card-header">
                  <h3 className="obs-card-title">K3s 集群控制面接入</h3>
                  <Switch
                    label="启用 K3s 节点 API"
                    checked={d.k3sEnabled}
                    disabled={!writable}
                    onChange={checked => update({ k3sEnabled: checked })}
                  />
                </div>
                <div className="obs-form-stack">
                  <div className="obs-switch-row">
                    <Switch
                      label="优先使用集群内 ServiceAccount 凭据"
                      checked={d.k3sUseInCluster}
                      disabled={!writable || !d.k3sEnabled}
                      onChange={checked => update({ k3sUseInCluster: checked })}
                    />
                  </div>
                  <label className="obs-field">
                    <span>K3s API Server 地址（集群外直连时填写）</span>
                    <input
                      type="url"
                      value={d.k3sApiServerUrl}
                      disabled={!writable || !d.k3sEnabled}
                      onChange={e => update({ k3sApiServerUrl: e.target.value })}
                      placeholder="https://kubernetes.default.svc"
                    />
                  </label>
                  <label className="obs-field">
                    <span>
                      Bearer 访问令牌{' '}
                      {data.config.k3s.hasBearerToken && (
                        <ObsBadge tone="success">已存加密令牌</ObsBadge>
                      )}
                    </span>
                    <input
                      type="password"
                      value={d.k3sBearerToken}
                      disabled={!writable || !d.k3sEnabled}
                      onChange={e => update({ k3sBearerToken: e.target.value, k3sClearToken: false })}
                      placeholder={data.config.k3s.hasBearerToken ? '留空保持已保存令牌不变' : '输入最小权限 ServiceAccount Token'}
                    />
                  </label>
                </div>
              </div>

              <div className="obs-card">
                <div className="obs-card-header">
                  <h3 className="obs-card-title">OpenTelemetry 采集器 (OTel)</h3>
                  <Switch
                    label="启用 OpenTelemetry"
                    checked={d.otelEnabled}
                    disabled={!writable}
                    onChange={checked => update({ otelEnabled: checked })}
                  />
                </div>
                <div className="obs-form-stack">
                  <label className="obs-field">
                    <span>OTLP Collector 地址</span>
                    <input
                      type="url"
                      value={d.otlpEndpoint}
                      disabled={!writable || !d.otelEnabled}
                      onChange={e => update({ otlpEndpoint: e.target.value })}
                      placeholder="http://otel-collector.observability.svc.cluster.local:4317"
                    />
                  </label>
                  <label className="obs-field">
                    <span>传输协议</span>
                    <select
                      value={d.otelProtocol}
                      disabled={!writable || !d.otelEnabled}
                      onChange={e => update({ otelProtocol: e.target.value })}
                    >
                      <option value="grpc">gRPC (4317)</option>
                      <option value="http/protobuf">HTTP/Protobuf (4318)</option>
                    </select>
                  </label>
                  <div className="obs-switch-row">
                    <Switch
                      label="自动注入租户与用户 Baggage 关联标签"
                      checked={d.enrichBaggage}
                      disabled={!writable || !d.otelEnabled}
                      onChange={checked => update({ enrichBaggage: checked })}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="obs-detail-columns">
              <div className="obs-card">
                <div className="obs-card-header">
                  <h3 className="obs-card-title">Prometheus 与 Grafana 指标大盘</h3>
                  <Switch
                    label="启用 Prometheus 与 Grafana"
                    checked={d.promEnabled}
                    disabled={!writable}
                    onChange={checked => update({ promEnabled: checked, grafanaEnabled: checked })}
                  />
                </div>
                <div className="obs-form-stack">
                  <label className="obs-field">
                    <span>Prometheus 查询地址（集群内或可达 HTTP）</span>
                    <input
                      type="url"
                      value={d.promEndpointUrl}
                      disabled={!writable}
                      onChange={e => update({ promEndpointUrl: e.target.value })}
                      placeholder="http://prometheus.observability.svc.cluster.local:9090"
                    />
                  </label>
                  <label className="obs-field">
                    <span>Grafana 外部访问地址</span>
                    <input
                      type="url"
                      value={d.grafanaExternalUrl}
                      disabled={!writable}
                      onChange={e => update({ grafanaExternalUrl: e.target.value, grafanaEnabled: Boolean(e.target.value.trim()) || d.grafanaEnabled })}
                      placeholder="https://grafana.example.com"
                    />
                  </label>
                  <label className="obs-field">
                    <span>K3s 节点大盘路径</span>
                    <input
                      type="text"
                      value={d.grafanaNodePath}
                      disabled={!writable}
                      onChange={e => update({ grafanaNodePath: e.target.value })}
                      placeholder="/d/k3s-nodes"
                    />
                  </label>
                </div>
              </div>

              <div className="obs-card">
                <div className="obs-card-header">
                  <h3 className="obs-card-title">ELK 集中日志与 OTel 全链路追踪</h3>
                  <Switch
                    label="启用 ELK 日志检索"
                    checked={d.elkEnabled}
                    disabled={!writable}
                    onChange={checked => update({ elkEnabled: checked })}
                  />
                </div>
                <div className="obs-form-stack">
                  <label className="obs-field">
                    <span>Elasticsearch 接口地址</span>
                    <input
                      type="url"
                      value={d.elasticsearchUrl}
                      disabled={!writable}
                      onChange={e => update({ elasticsearchUrl: e.target.value })}
                      placeholder="http://elasticsearch.observability.svc.cluster.local:9200"
                    />
                  </label>
                  <label className="obs-field">
                    <span>Kibana 外部检索地址</span>
                    <input
                      type="url"
                      value={d.kibanaUrl}
                      disabled={!writable}
                      onChange={e => update({ kibanaUrl: e.target.value })}
                      placeholder="https://kibana.example.com"
                    />
                  </label>
                  <label className="obs-field">
                    <span>链路追踪查询地址 ({d.tracingProvider})</span>
                    <input
                      type="url"
                      value={d.tracingQueryUrl}
                      disabled={!writable}
                      onChange={e => update({ tracingQueryUrl: e.target.value, tracingEnabled: Boolean(e.target.value.trim()) || d.tracingEnabled })}
                      placeholder="http://jaeger-query.observability.svc.cluster.local:16686"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="obs-card">
              <div className="obs-card-header">
                <div>
                  <h3 className="obs-card-title">单机版 Aspire Dashboard 按需监控配置</h3>
                  <p className="obs-muted">
                    单机版视资源与排查需求按需开启 Aspire Dashboard；关闭时仅保留零开销的本机硬件与环形缓冲监控。
                  </p>
                </div>
              </div>
              <div className="obs-form-grid">
                <label className="obs-field">
                  <span>单机版激活策略</span>
                  <select
                    value={d.aspireActivationMode}
                    disabled={!writable}
                    onChange={e => update({ aspireActivationMode: e.target.value })}
                  >
                    <option value="on_demand">按需启用（检测到 Aspire 环境变量或叠加容器时自动激活）</option>
                    <option value="enabled">常驻启用</option>
                    <option value="disabled">停用（单机版仅使用内置服务器状态面板）</option>
                  </select>
                </label>
                <label className="obs-field">
                  <span>Aspire Dashboard 面板地址</span>
                  <input
                    type="url"
                    value={d.aspireDashboardUrl}
                    disabled={!writable}
                    onChange={e => update({ aspireDashboardUrl: e.target.value })}
                    placeholder="http://127.0.0.1:18888"
                  />
                </label>
                <label className="obs-field">
                  <span>Aspire OTLP 接收地址</span>
                  <input
                    type="url"
                    value={d.aspireOtlpEndpoint}
                    disabled={!writable}
                    onChange={e => update({ aspireOtlpEndpoint: e.target.value })}
                    placeholder="http://127.0.0.1:18889"
                  />
                </label>
              </div>
            </div>

            <div className="obs-settings-actions">
              <div className="obs-inline-actions">
                {canProbe && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={probing || saving}
                    icon={<Activity size={14} />}
                    onClick={() => void handleProbe(data.revision)}
                  >
                    {probing ? '正在探测各组件…' : '探测组件连通性'}
                  </Button>
                )}
                {writable && data.hasRuntimeOverride && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving || probing}
                    icon={<RotateCcw size={14} />}
                    onClick={() => void handleResetToPreset(data.revision)}
                  >
                    恢复部署预置配置
                  </Button>
                )}
              </div>

              {writable ? (
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={saving || probing}
                  icon={<Save size={14} />}
                >
                  {saving ? '正在保存…' : '保存监控插件配置'}
                </Button>
              ) : (
                <span className="obs-muted">
                  <ShieldCheck size={14} /> 当前为只读检视权限（修改全局监控连接需平台运营超管权限）
                </span>
              )}
            </div>
          </form>
        )
      }}
    </ObsLoadBoundary>
  )
}
