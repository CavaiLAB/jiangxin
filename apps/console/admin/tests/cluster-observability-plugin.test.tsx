// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { createClusterObservabilityApi, type ClusterObsButtonCode } from '@jx/cluster-observability'
import { App } from '../src/App'
import { createApi, type ConsoleApi, type EnterpriseSpace } from '../src/api'
import { createConsoleHost } from '../src/host'

const demoSpace: EnterpriseSpace = {
  tenantId: 't-demo',
  code: 'demo',
  name: '匠心示范工厂',
  status: 'active',
  memberCount: 18,
  pendingApprovalCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
}

const ALL_OBS_BUTTONS: ClusterObsButtonCode[] = [
  'node.cordon',
  'metrics.query',
  'logs.query',
  'traces.query',
  'stack.probe',
  'stack.manage',
]

const obsMenu = (code: string, name: string, sortOrder: number) => ({
  id: code.replace('.', '-'),
  parentId: null,
  code,
  name,
  icon: 'bi:hdd-network-fill',
  type: 2,
  sortOrder,
})

function buildMockClusterObsFetch() {
  const calls: { url: string; method: string; body?: unknown }[] = []
  let workerSchedulable = true
  let configRevision = 0
  let hasRuntimeOverride = false
  let edition: 'auto' | 'k3s' | 'standalone-aspire' | 'standalone' = 'k3s'
  let clusterName = 'k3s-enterprise'

  const send = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const parsed = new URL(rawUrl, 'https://console.example.test')
    const path = parsed.pathname
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : undefined
    calls.push({ url: path + parsed.search, method, body })

    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })

    if (path === '/auth/csrf') {
      return json({ token: 'csrf-obs-token', headerName: 'X-CSRF-Token' })
    }

    if (path === '/api/integrations/apps/k3s_observability/me/permissions') {
      return json({
        appCode: 'k3s_observability',
        personId: 'ops-1',
        account: 'ops',
        displayName: '平台运维管理员',
        tenantId: null,
        tenantName: '平台全局运维',
        isAdministrator: true,
        menus: ['obs.overview', 'obs.nodes', 'obs.metrics', 'obs.logs', 'obs.traces', 'obs.settings'],
        buttons: ALL_OBS_BUTTONS,
      })
    }

    if (path === '/api/integrations/cluster-observability/overview') {
      return json({
        revision: configRevision,
        hasRuntimeOverride,
        detectedEdition: 'k3s',
        configuredEdition: edition,
        editionLabel: 'K3s 集群版',
        sourceMode: 'k3s_api',
        clusterName,
        canManageNodes: true,
        canManageStack: true,
        warning: null,
        collectedAt: '2026-12-11T02:00:00Z',
        summary: {
          totalNodes: 2,
          readyNodes: 2,
          cordonedNodes: workerSchedulable ? 0 : 1,
          notReadyNodes: 0,
          cpuCores: 24,
          cpuUsedCores: 6.4,
          cpuUsagePercent: 26.7,
          memoryTotalBytes: 48 * 1024 * 1024 * 1024,
          memoryUsedBytes: 18 * 1024 * 1024 * 1024,
          memoryUsagePercent: 37.5,
          diskTotalBytes: 400 * 1024 * 1024 * 1024,
          diskUsedBytes: 120 * 1024 * 1024 * 1024,
          diskUsagePercent: 30,
          runningWorkloads: 14,
          totalWorkloads: 14,
        },
        otelRuntime: {
          serviceName: 'kun-platform',
          edition: 'k3s',
          otlpExportEnabled: true,
          otlpEndpoint: 'http://otel-collector.observability.svc.cluster.local:4317',
          tracingEnabled: true,
          metricsEnabled: true,
          loggingEnabled: true,
          captureInMemoryBuffer: true,
          capturedSpanCount: 18,
          capturedLogCount: 42,
        },
        components: [
          {
            id: 'k3s',
            name: 'K3s 节点控制面',
            category: 'infrastructure',
            role: '节点运行状态、Pod 容量与 Cordon 调度管理',
            enabled: true,
            configured: true,
            status: 'connected',
            endpoint: 'https://kubernetes.default.svc',
            externalUrl: null,
            summary: '已连接 K3s API Server',
          },
          {
            id: 'elk',
            name: 'ELK 日志中心',
            category: 'logging',
            role: '集中存储与检索 K3s 容器日志与微服务结构化 OTel 日志',
            enabled: true,
            configured: true,
            status: 'configured',
            endpoint: 'http://elasticsearch.observability.svc.cluster.local:9200',
            externalUrl: 'https://kibana.example.test',
            summary: '索引模式 k3s-logs-*,kun-logs-*',
          },
        ],
      })
    }

    if (path === '/api/integrations/cluster-observability/nodes' && method === 'GET') {
      return json({
        edition: 'k3s',
        editionLabel: 'K3s 集群版',
        sourceMode: 'k3s_api',
        clusterName,
        canCordon: true,
        warning: null,
        collectedAt: '2026-12-11T02:00:00Z',
        nodes: [
          {
            name: 'k3s-master-01',
            status: 'Ready',
            schedulable: true,
            roles: ['control-plane', 'etcd'],
            internalIp: '10.20.0.11',
            externalIp: null,
            osImage: 'Ubuntu 24.04.1 LTS',
            architecture: 'amd64',
            kernelVersion: '6.8.0-48-generic',
            kubeletVersion: 'v1.31.4+k3s1',
            containerRuntime: 'containerd://1.7.23-k3s2',
            uptimeSeconds: 86400 * 12,
            createdAt: '2026-11-28T00:00:00Z',
            cpu: { capacityCores: 8, allocatableCores: 7.8, usedCores: 1.9, usagePercent: 23.8, load1: 0.62 },
            memory: { capacityBytes: 16 * 1024 ** 3, allocatableBytes: 15 * 1024 ** 3, usedBytes: 6 * 1024 ** 3, usagePercent: 37.5 },
            disk: { capacityBytes: 200 * 1024 ** 3, allocatableBytes: 180 * 1024 ** 3, usedBytes: 50 * 1024 ** 3, usagePercent: 25 },
            pods: { capacity: 110, running: 6, pending: 0, failed: 0, usagePercent: 5.5 },
            network: { rxBytes: 1024 * 1024 * 120, txBytes: 1024 * 1024 * 95, interfaces: 2 },
            conditions: [{ type: 'Ready', status: 'True', reason: 'KubeletReady', message: 'kubelet 正常', lastTransitionTime: '2026-11-28T00:00:00Z' }],
            labels: { 'kubernetes.io/arch': 'amd64' },
            taints: [],
            workloads: [{ name: 'otel-collector-0', namespace: 'observability', status: 'Running', cpuCores: 0.2, memoryBytes: 256 * 1024 ** 2, restarts: 0, ageSeconds: 3600 }],
            events: [],
          },
          {
            name: 'k3s-worker-01',
            status: workerSchedulable ? 'Ready' : 'SchedulingDisabled',
            schedulable: workerSchedulable,
            roles: ['worker'],
            internalIp: '10.20.0.12',
            externalIp: null,
            osImage: 'Ubuntu 24.04.1 LTS',
            architecture: 'amd64',
            kernelVersion: '6.8.0-48-generic',
            kubeletVersion: 'v1.31.4+k3s1',
            containerRuntime: 'containerd://1.7.23-k3s2',
            uptimeSeconds: 86400 * 10,
            createdAt: '2026-11-30T00:00:00Z',
            cpu: { capacityCores: 16, allocatableCores: 15.8, usedCores: 4.5, usagePercent: 28.1, load1: 1.32 },
            memory: { capacityBytes: 32 * 1024 ** 3, allocatableBytes: 30 * 1024 ** 3, usedBytes: 12 * 1024 ** 3, usagePercent: 37.5 },
            disk: { capacityBytes: 200 * 1024 ** 3, allocatableBytes: 180 * 1024 ** 3, usedBytes: 70 * 1024 ** 3, usagePercent: 35 },
            pods: { capacity: 110, running: 8, pending: 0, failed: 0, usagePercent: 7.3 },
            network: { rxBytes: 1024 * 1024 * 340, txBytes: 1024 * 1024 * 280, interfaces: 2 },
            conditions: [{ type: 'Ready', status: 'True', reason: 'KubeletReady', message: 'kubelet 正常', lastTransitionTime: '2026-11-30T00:00:00Z' }],
            labels: { 'node-role.kubernetes.io/worker': 'true' },
            taints: [],
            workloads: [{ name: 'kun-platform-0', namespace: 'jiangxin-prod', status: 'Running', cpuCores: 0.6, memoryBytes: 512 * 1024 ** 2, restarts: 0, ageSeconds: 7200 }],
            events: [{ type: 'Normal', reason: 'NodeReady', message: 'Node k3s-worker-01 status is Ready', count: 1, lastTimestamp: '2026-12-11T01:00:00Z' }],
          },
        ],
      })
    }

    if (path === '/api/integrations/cluster-observability/nodes/k3s-worker-01/cordon' && method === 'POST') {
      workerSchedulable = false
      return json({ nodeName: 'k3s-worker-01', schedulable: false, status: 'SchedulingDisabled', updatedAt: '2026-12-11T02:10:00Z' })
    }

    if (path === '/api/integrations/cluster-observability/nodes/k3s-worker-01/uncordon' && method === 'POST') {
      workerSchedulable = true
      return json({ nodeName: 'k3s-worker-01', schedulable: true, status: 'Ready', updatedAt: '2026-12-11T02:11:00Z' })
    }

    if (path === '/api/integrations/cluster-observability/metrics') {
      return json({
        source: 'prometheus',
        edition: 'k3s',
        prometheusUrl: 'https://prom.example.test',
        grafanaUrl: 'https://grafana.example.test',
        aspireDashboardUrl: null,
        collectedAt: '2026-12-11T02:00:00Z',
        goldenSignals: { requestsPerSecond: 42.5, errorRatePercent: 0.2, p95LatencyMs: 38.4, activeThreads: 24 },
        runtimeMetrics: {
          processCpuPercent: 6.5,
          workingSetBytes: 320 * 1024 * 1024,
          gcHeapBytes: 140 * 1024 * 1024,
          totalAvailableMemoryBytes: 32 * 1024 ** 3,
          gen0Collections: 120,
          gen1Collections: 18,
          gen2Collections: 2,
          threadCount: 24,
          threadPoolPendingWorkItems: 0,
          uptimeSeconds: 86400,
        },
        scrapeTargets: [
          { job: 'k3s-node-exporter', instance: '10.20.0.12:9100', health: 'up', lastScrape: '2026-12-11T02:00:00Z', scrapeDurationMs: 9.4, lastError: '' },
        ],
        series: [
          { key: 'cluster_cpu_percent', label: '集群节点平均 CPU 使用率', unit: '%', current: 26.7, threshold: 80, status: 'healthy' },
        ],
        dashboards: [
          { id: 'grafana-nodes', title: 'Grafana · K3s 节点与服务器资源大盘', category: 'Grafana', description: '查看节点时序指标', url: 'https://grafana.example.test/d/k3s-nodes' },
        ],
      })
    }

    if (path === '/api/integrations/cluster-observability/logs') {
      return json({
        source: 'elk',
        edition: 'k3s',
        kibanaUrl: 'https://kibana.example.test',
        aspireLogsUrl: null,
        indexPattern: 'k3s-logs-*,kun-logs-*',
        total: 1,
        items: [
          {
            timestamp: '2026-12-11T02:02:00Z',
            level: 'WARN',
            service: 'kun-platform',
            category: 'Kun.Observability',
            message: 'Worker 节点磁盘水位例行巡检告警',
            traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
            spanId: '00f067aa0ba902b7',
            exceptionType: null,
            exceptionMessage: null,
            host: 'k3s-worker-01',
            pod: 'kun-platform-0',
            origin: 'elk',
            attributes: { 'tenant.id': 'demo' },
          },
        ],
      })
    }

    if (path === '/api/integrations/cluster-observability/traces') {
      return json({
        source: 'jaeger_tempo',
        edition: 'k3s',
        provider: 'jaeger',
        tracingUiUrl: 'https://jaeger.example.test',
        aspireTracesUrl: null,
        total: 1,
        traces: [
          {
            traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
            rootService: 'kun-gateway',
            rootOperation: 'GET /api/integrations/cluster-observability/nodes',
            startTime: '2026-12-11T02:02:00Z',
            durationMs: 42.5,
            spanCount: 2,
            errorCount: 0,
            status: 'Ok',
            services: ['kun-gateway', 'kun-platform'],
            tenantId: 'demo',
            userId: 'ops',
            spans: [
              {
                spanId: '1111111111111111',
                parentSpanId: null,
                serviceName: 'kun-gateway',
                sourceName: 'Microsoft.AspNetCore',
                operationName: 'GET /api/integrations/cluster-observability/nodes',
                kind: 'Server',
                status: 'Ok',
                statusDescription: null,
                startTime: '2026-12-11T02:02:00Z',
                offsetMs: 0,
                durationMs: 42.5,
                tags: { 'http.response.status_code': '200' },
              },
              {
                spanId: '00f067aa0ba902b7',
                parentSpanId: '1111111111111111',
                serviceName: 'kun-platform',
                sourceName: 'Kun.Mediator',
                operationName: 'FetchK3sNodes',
                kind: 'Internal',
                status: 'Ok',
                statusDescription: null,
                startTime: '2026-12-11T02:02:00Z',
                offsetMs: 4,
                durationMs: 31,
                tags: { 'k8s.cluster': 'k3s-enterprise' },
              },
            ],
          },
        ],
      })
    }

    if (path === '/api/integrations/cluster-observability/config' && method === 'GET') {
      return json({
        revision: configRevision,
        canManageStack: true,
        hasRuntimeOverride,
        detectedEdition: 'k3s',
        editionLabel: 'K3s 集群版',
        updatedAt: hasRuntimeOverride ? '2026-12-11T02:15:00Z' : null,
        preset: {
          edition: 'k3s',
          clusterName: 'k3s-enterprise',
          inClusterServiceAccountDetected: true,
          k3sApiServerUrl: 'https://kubernetes.default.svc',
          hasK3sToken: true,
          otlpEndpoint: 'http://otel-collector.observability.svc.cluster.local:4317',
          prometheusUrl: 'http://prometheus.observability.svc.cluster.local:9090',
          grafanaUrl: 'https://grafana.example.test',
          elasticsearchUrl: 'http://elasticsearch.observability.svc.cluster.local:9200',
          kibanaUrl: 'https://kibana.example.test',
          tracingProvider: 'jaeger',
          tracingQueryUrl: 'http://jaeger-query.observability.svc.cluster.local:16686',
          tracingUiUrl: 'https://jaeger.example.test',
          aspireDashboardUrl: null,
          aspireOtlpEndpoint: null,
        },
        config: {
          edition,
          clusterName,
          k3s: { enabled: true, useInCluster: true, apiServerUrl: 'https://kubernetes.default.svc', hasBearerToken: true, defaultNamespace: 'jiangxin-prod' },
          otel: { enabled: true, otlpEndpoint: 'http://otel-collector.observability.svc.cluster.local:4317', protocol: 'grpc', exportTraces: true, exportMetrics: true, exportLogs: true, enrichBaggage: true },
          prometheus: { enabled: true, endpointUrl: 'http://prometheus.observability.svc.cluster.local:9090', externalUrl: 'https://prom.example.test' },
          grafana: { enabled: true, externalUrl: 'https://grafana.example.test', nodeDashboardPath: '/d/k3s-nodes', microserviceDashboardPath: '/d/kun-otel-apm', hasApiToken: false },
          elk: { enabled: true, elasticsearchUrl: 'http://elasticsearch.observability.svc.cluster.local:9200', kibanaUrl: 'https://kibana.example.test', indexPattern: 'k3s-logs-*,kun-logs-*', hasApiKey: false },
          tracing: { enabled: true, provider: 'jaeger', queryUrl: 'http://jaeger-query.observability.svc.cluster.local:16686', externalUiUrl: 'https://jaeger.example.test' },
          aspire: { activationMode: 'on_demand', dashboardUrl: null, otlpEndpoint: null },
        },
      })
    }

    if (path === '/api/integrations/cluster-observability/config' && method === 'PUT') {
      const payload = body as { resetToPreset?: boolean; edition?: typeof edition; clusterName?: string }
      if (payload.resetToPreset) {
        hasRuntimeOverride = false
        edition = 'k3s'
        clusterName = 'k3s-enterprise'
      } else {
        configRevision += 1
        hasRuntimeOverride = true
        if (payload.edition) edition = payload.edition
        if (payload.clusterName) clusterName = payload.clusterName
      }
      return send(new URL('/api/integrations/cluster-observability/config', 'https://console.example.test'))
    }

    if (path === '/api/integrations/cluster-observability/probe' && method === 'POST') {
      return json({
        probedAt: '2026-12-11T02:16:00Z',
        detectedEdition: 'k3s',
        results: [
          { id: 'k3s', name: 'K3s API Server', configured: true, reachable: true, status: 'healthy', httpStatus: 200, latencyMs: 4.2, message: '连通正常（HTTP 200）' },
          { id: 'prometheus', name: 'Prometheus', configured: true, reachable: true, status: 'healthy', httpStatus: 200, latencyMs: 6.1, message: '连通正常（HTTP 200）' },
          { id: 'elk', name: 'Elasticsearch (ELK)', configured: true, reachable: true, status: 'healthy', httpStatus: 200, latencyMs: 8.5, message: '连通正常（HTTP 200）' },
        ],
      })
    }

    return json({ message: `Unhandled mock path ${method} ${path}` }, 404)
  }) as typeof fetch

  return { send, calls }
}

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
})

describe('节点与可观测中心原生应用插件 (@jx/cluster-observability)', () => {
  it('支持嵌入菜单与独立新标签页双模式、K3s 节点 Cordon/Uncordon 调度、日志与调用链关联跳转及配置探测', async () => {
    const user = userEvent.setup()
    const { send, calls } = buildMockClusterObsFetch()
    const clusterObservability = createClusterObservabilityApi(send)

    // 1. 独立新标签页模式（/admin/?app=k3s_observability&section=obs-overview）
    history.replaceState(null, '', '/admin/?app=k3s_observability&section=obs-overview')

    const authorizedApp = {
      code: 'k3s_observability',
      name: '节点与可观测中心',
      description: 'K3s 节点状态与全栈可观测中心',
      kind: 'official' as const,
      icon: 'bi:hdd-network-fill',
      entryUrl: '/admin/?app=k3s_observability&section=obs-overview',
      enabled: true,
      deliveryMode: 'builtin_plugin' as const,
      openMode: 'new_tab' as const,
      menus: [
        obsMenu('obs.overview', '运行总览', 1),
        obsMenu('obs.nodes', '节点与服务器', 2),
        obsMenu('obs.metrics', '指标监控', 3),
        obsMenu('obs.logs', '日志中心', 4),
        obsMenu('obs.traces', '全链路追踪', 5),
        obsMenu('obs.settings', '监控配置', 6),
      ],
      buttons: ALL_OBS_BUTTONS,
    }

    const api: ConsoleApi = {
      ...createApi(send),
      applicationClients: { clusterObservability },
      session: async () => ({ subject: 'ops-1', displayName: '平台运维', kind: 'user', tenantId: null, membershipId: null }),
      consoleAccess: async () => ({
        allowed: true,
        hasConsoleMenus: true,
        consoleMenuIds: ['home', 'app-center'],
        isPlatform: true,
        isAdministrator: true,
        tenantId: null,
        authorizedApps: [authorizedApp],
      }),
      operations: { spaces: async () => ({ items: [demoSpace] }) },
    }

    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    expect(await screen.findByRole('link', { name: '节点与可观测中心 · 应用工作区首页' })).toBeTruthy()
    expect(await screen.findByText(/k3s-enterprise · 服务器与全栈可观测运行态势/)).toBeTruthy()

    // 2. 切换到「节点与服务器」，检查 K3s 节点指标并执行 Cordon 封锁调度与 Uncordon 恢复调度
    const sideNav = within(await screen.findByRole('navigation', { name: '管理端导航' }))
    await user.click(sideNav.getByRole('link', { name: '节点与服务器' }))

    expect(await screen.findByText('k3s-worker-01')).toBeTruthy()
    expect(screen.getByText('10.20.0.12')).toBeTruthy()

    const cordonBtns = screen.getAllByRole('button', { name: '封锁调度 (Cordon)' })
    await user.click(cordonBtns[1]!)
    expect(await screen.findByText(/确认封锁节点「k3s-worker-01」的调度/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '确认封锁调度' }))

    await waitFor(() => {
      expect(calls.some(c => c.method === 'POST' && c.url === '/api/integrations/cluster-observability/nodes/k3s-worker-01/cordon')).toBe(true)
    })
    expect(await screen.findByText('已封锁调度 (Cordoned)')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '恢复调度 (Uncordon)' }))
    await user.click(await screen.findByRole('button', { name: '确认恢复调度' }))
    await waitFor(() => {
      expect(calls.some(c => c.method === 'POST' && c.url === '/api/integrations/cluster-observability/nodes/k3s-worker-01/uncordon')).toBe(true)
    })

    // 3. 切换到「指标监控」，核验 Prometheus 目标与 Grafana 大盘外链
    await user.click(sideNav.getByRole('link', { name: '指标监控' }))
    expect(await screen.findByText('42.5 /s')).toBeTruthy()
    expect(screen.getByText('k3s-node-exporter')).toBeTruthy()
    expect(screen.getByText('Grafana · K3s 节点与服务器资源大盘')).toBeTruthy()

    // 4. 切换到「日志中心」，点击 TraceId 一键跳转到「全链路追踪」瀑布图
    await user.click(sideNav.getByRole('link', { name: '日志中心' }))
    expect(await screen.findByText('Worker 节点磁盘水位例行巡检告警')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /4bf92f35/ }))

    expect(await screen.findByText(/调用链瀑布图：GET \/api\/integrations\/cluster-observability\/nodes/)).toBeTruthy()
    expect(screen.getByText('FetchK3sNodes')).toBeTruthy()

    // 5. 切换到「监控配置」，运行组件连通性探测、保存运行时配置并恢复部署预置
    await user.click(sideNav.getByRole('link', { name: '监控配置' }))
    expect(await screen.findByText('部署预置与版本形态识别')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '探测组件连通性' }))
    expect(await screen.findByText('监控组件实时连通性探测结果')).toBeTruthy()
    expect(screen.getByText('Elasticsearch (ELK)')).toBeTruthy()

    const nameInput = screen.getByPlaceholderText('如 k3s-enterprise 或 standalone-node')
    await user.clear(nameInput)
    await user.type(nameInput, 'k3s-factory-01')
    await user.click(screen.getByRole('button', { name: '保存监控插件配置' }))
    expect(await screen.findByText(/已保存监控插件连接配置/)).toBeTruthy()

    await user.click(await screen.findByRole('button', { name: '恢复部署预置配置' }))
    expect(await screen.findByText(/已清除运行时覆盖，恢复为部署环境变量\/配置文件预置值/)).toBeTruthy()
  })
})
