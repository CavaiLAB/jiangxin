export type ClusterObsMenuCode =
  | 'obs.overview'
  | 'obs.nodes'
  | 'obs.metrics'
  | 'obs.logs'
  | 'obs.traces'
  | 'obs.settings'

export type ClusterObsButtonCode =
  | 'node.cordon'
  | 'metrics.query'
  | 'logs.query'
  | 'traces.query'
  | 'stack.probe'
  | 'stack.manage'

export type ObservabilityEdition = 'auto' | 'k3s' | 'standalone-aspire' | 'standalone'
export type DetectedEdition = 'k3s' | 'standalone-aspire' | 'standalone'

export interface ClusterObsPermissions {
  appCode: string
  personId: string
  account: string
  displayName: string
  tenantId: string | null
  tenantName: string | null
  isAdministrator: boolean
  menus: string[]
  buttons: string[]
}

export interface ObservabilityComponentStatus {
  id: string
  name: string
  category: string
  role: string
  enabled: boolean
  configured: boolean
  status: string
  endpoint: string | null
  externalUrl: string | null
  summary: string
}

export interface OtelRuntimeSnapshot {
  serviceName: string
  edition: string
  otlpExportEnabled: boolean
  otlpEndpoint: string | null
  tracingEnabled: boolean
  metricsEnabled: boolean
  loggingEnabled: boolean
  captureInMemoryBuffer: boolean
  capturedSpanCount: number
  capturedLogCount: number
}

export interface ClusterOverviewData {
  revision: number
  hasRuntimeOverride: boolean
  detectedEdition: DetectedEdition
  configuredEdition: ObservabilityEdition
  editionLabel: string
  sourceMode: 'k3s_api' | 'host_runtime'
  clusterName: string
  canManageNodes: boolean
  canManageStack: boolean
  warning: string | null
  collectedAt: string
  summary: {
    totalNodes: number
    readyNodes: number
    cordonedNodes: number
    notReadyNodes: number
    cpuCores: number
    cpuUsedCores: number
    cpuUsagePercent: number
    memoryTotalBytes: number
    memoryUsedBytes: number
    memoryUsagePercent: number
    diskTotalBytes: number
    diskUsedBytes: number
    diskUsagePercent: number
    runningWorkloads: number
    totalWorkloads: number
  }
  otelRuntime: OtelRuntimeSnapshot
  components: ObservabilityComponentStatus[]
}

export interface NodeConditionItem {
  type: string
  status: string
  reason: string
  message: string
  lastTransitionTime: string | null
}

export interface NodeTaintItem {
  key: string
  value: string | null
  effect: string
}

export interface NodeWorkloadItem {
  name: string
  namespace: string
  status: string
  cpuCores: number
  memoryBytes: number
  restarts: number
  ageSeconds: number
}

export interface NodeEventItem {
  type: string
  reason: string
  message: string
  count: number
  lastTimestamp: string | null
}

export interface ClusterNodeItem {
  name: string
  status: 'Ready' | 'NotReady' | 'SchedulingDisabled' | string
  schedulable: boolean
  roles: string[]
  internalIp: string
  externalIp: string | null
  osImage: string
  architecture: string
  kernelVersion: string
  kubeletVersion: string
  containerRuntime: string
  uptimeSeconds: number
  createdAt: string | null
  cpu: {
    capacityCores: number
    allocatableCores: number
    usedCores: number
    usagePercent: number
    load1: number | null
  }
  memory: {
    capacityBytes: number
    allocatableBytes: number
    usedBytes: number
    usagePercent: number
  }
  disk: {
    capacityBytes: number
    allocatableBytes: number
    usedBytes: number
    usagePercent: number
  }
  pods: {
    capacity: number
    running: number
    pending: number
    failed: number
    usagePercent: number
  }
  network: {
    rxBytes: number
    txBytes: number
    interfaces: number
  }
  conditions: NodeConditionItem[]
  labels: Record<string, string>
  taints: NodeTaintItem[]
  workloads: NodeWorkloadItem[]
  events: NodeEventItem[]
}

export interface ClusterNodesData {
  edition: DetectedEdition
  editionLabel: string
  sourceMode: 'k3s_api' | 'host_runtime'
  clusterName: string
  canCordon: boolean
  warning: string | null
  collectedAt: string
  nodes: ClusterNodeItem[]
}

export interface NodeScheduleUpdateResult {
  nodeName: string
  schedulable: boolean
  status: string
  updatedAt: string
}

export interface MetricsSeriesItem {
  key: string
  label: string
  unit: string
  current: number
  threshold: number
  status: 'healthy' | 'warn' | string
}

export interface ScrapeTargetItem {
  job: string
  instance: string
  health: string
  lastScrape: string | null
  scrapeDurationMs: number
  lastError: string
}

export interface DashboardLinkItem {
  id: string
  title: string
  category: string
  description: string
  url: string
}

export interface ClusterMetricsData {
  source: 'prometheus' | 'runtime'
  edition: DetectedEdition
  prometheusUrl: string | null
  grafanaUrl: string | null
  aspireDashboardUrl: string | null
  collectedAt: string
  goldenSignals: {
    requestsPerSecond: number
    errorRatePercent: number
    p95LatencyMs: number
    activeThreads: number
  }
  runtimeMetrics: {
    processCpuPercent: number
    workingSetBytes: number
    gcHeapBytes: number
    totalAvailableMemoryBytes: number
    gen0Collections: number
    gen1Collections: number
    gen2Collections: number
    threadCount: number
    threadPoolPendingWorkItems: number
    uptimeSeconds: number
  }
  scrapeTargets: ScrapeTargetItem[]
  series: MetricsSeriesItem[]
  dashboards: DashboardLinkItem[]
}

export interface ClusterLogItem {
  timestamp: string
  level: string
  service: string
  category: string
  message: string
  traceId: string | null
  spanId: string | null
  exceptionType: string | null
  exceptionMessage: string | null
  host: string | null
  pod: string | null
  origin: 'elk' | 'otel_buffer' | string
  attributes: Record<string, string>
}

export interface ClusterLogsQuery {
  level?: string
  service?: string
  traceId?: string
  q?: string
  limit?: number
}

export interface ClusterLogsData {
  source: 'elk' | 'in_memory_otel' | 'hybrid'
  edition: DetectedEdition
  kibanaUrl: string | null
  aspireLogsUrl: string | null
  indexPattern: string
  total: number
  items: ClusterLogItem[]
}

export interface TraceWaterfallSpan {
  spanId: string
  parentSpanId: string | null
  serviceName: string
  sourceName: string
  operationName: string
  kind: string
  status: string
  statusDescription: string | null
  startTime: string
  offsetMs: number
  durationMs: number
  tags: Record<string, string>
}

export interface DistributedTraceItem {
  traceId: string
  rootService: string
  rootOperation: string
  startTime: string
  durationMs: number
  spanCount: number
  errorCount: number
  status: 'Ok' | 'Error' | string
  services: string[]
  tenantId: string | null
  userId: string | null
  spans: TraceWaterfallSpan[]
}

export interface ClusterTracesQuery {
  service?: string
  traceId?: string
  status?: 'all' | 'error' | 'slow' | ''
  q?: string
  limit?: number
}

export interface ClusterTracesData {
  source: 'jaeger_tempo' | 'in_memory_otel' | 'hybrid'
  edition: DetectedEdition
  provider: string
  tracingUiUrl: string | null
  aspireTracesUrl: string | null
  total: number
  traces: DistributedTraceItem[]
}

export interface ClusterObservabilityConfigView {
  revision: number
  canManageStack: boolean
  hasRuntimeOverride: boolean
  detectedEdition: DetectedEdition
  editionLabel: string
  updatedAt: string | null
  preset: {
    edition: string
    clusterName: string
    inClusterServiceAccountDetected: boolean
    k3sApiServerUrl: string | null
    hasK3sToken: boolean
    otlpEndpoint: string | null
    prometheusUrl: string | null
    grafanaUrl: string | null
    elasticsearchUrl: string | null
    kibanaUrl: string | null
    tracingProvider: string
    tracingQueryUrl: string | null
    tracingUiUrl: string | null
    aspireDashboardUrl: string | null
    aspireOtlpEndpoint: string | null
  }
  config: {
    edition: ObservabilityEdition
    clusterName: string
    k3s: {
      enabled: boolean
      useInCluster: boolean
      apiServerUrl: string | null
      hasBearerToken: boolean
      defaultNamespace: string
    }
    otel: {
      enabled: boolean
      otlpEndpoint: string | null
      protocol: 'grpc' | 'http/protobuf' | string
      exportTraces: boolean
      exportMetrics: boolean
      exportLogs: boolean
      enrichBaggage: boolean
    }
    prometheus: {
      enabled: boolean
      endpointUrl: string | null
      externalUrl: string | null
    }
    grafana: {
      enabled: boolean
      externalUrl: string | null
      nodeDashboardPath: string
      microserviceDashboardPath: string
      hasApiToken: boolean
    }
    elk: {
      enabled: boolean
      elasticsearchUrl: string | null
      kibanaUrl: string | null
      indexPattern: string
      hasApiKey: boolean
    }
    tracing: {
      enabled: boolean
      provider: 'jaeger' | 'tempo' | 'elastic-apm' | 'aspire' | string
      queryUrl: string | null
      externalUiUrl: string | null
    }
    aspire: {
      activationMode: 'enabled' | 'on_demand' | 'disabled' | string
      dashboardUrl: string | null
      otlpEndpoint: string | null
    }
  }
}

export interface ClusterObservabilityConfigWriteInput {
  revision: number
  resetToPreset?: boolean
  edition?: ObservabilityEdition
  clusterName?: string
  k3s?: {
    enabled: boolean
    useInCluster: boolean
    apiServerUrl?: string | null
    bearerToken?: string | null
    clearBearerToken?: boolean
    defaultNamespace?: string
  }
  otel?: {
    enabled: boolean
    otlpEndpoint?: string | null
    protocol?: string
    exportTraces: boolean
    exportMetrics: boolean
    exportLogs: boolean
    enrichBaggage: boolean
  }
  prometheus?: {
    enabled: boolean
    endpointUrl?: string | null
    externalUrl?: string | null
  }
  grafana?: {
    enabled: boolean
    externalUrl?: string | null
    nodeDashboardPath?: string
    microserviceDashboardPath?: string
    apiToken?: string | null
    clearApiToken?: boolean
  }
  elk?: {
    enabled: boolean
    elasticsearchUrl?: string | null
    kibanaUrl?: string | null
    indexPattern?: string
    apiKey?: string | null
    clearApiKey?: boolean
  }
  tracing?: {
    enabled: boolean
    provider?: string
    queryUrl?: string | null
    externalUiUrl?: string | null
  }
  aspire?: {
    activationMode?: string
    dashboardUrl?: string | null
    otlpEndpoint?: string | null
  }
}

export interface ComponentProbeItem {
  id: string
  name: string
  configured: boolean
  reachable: boolean
  status: string
  httpStatus: number | null
  latencyMs: number
  message: string
}

export interface ClusterObservabilityProbeResult {
  probedAt: string
  detectedEdition: DetectedEdition
  results: ComponentProbeItem[]
}
