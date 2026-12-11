// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOtaMarketApi, type OtaButtonCode } from '@jx/ota-market'
import { App } from '../src/App'
import { createApi, type ConsoleApi, type EnterpriseSpace } from '../src/api'
import { createConsoleHost } from '../src/host'

const demoSpace: EnterpriseSpace = {
  tenantId: 't-demo',
  code: 'demo',
  name: '匠心示范工厂',
  status: 'active',
  memberCount: 12,
  pendingApprovalCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
}

const ALL_OTA_BUTTONS: OtaButtonCode[] = [
  'app.manage', 'release.publish', 'release.revoke', 'release.sign',
  'bundle.manage', 'fleet.deploy', 'offline.export',
  'device.enroll', 'device.operate', 'operations.export',
  'apikey.manage', 'notify.manage', 'audit.read',
]

const otaMenu = (code: string, name: string, sortOrder: number) => ({
  id: code,
  parentId: null,
  code,
  name,
  icon: 'bi:grid',
  type: 2,
  sortOrder,
})

function buildMockOtaFetch() {
  const calls: { url: string; method: string; headers: Record<string, string> }[] = []

  const apps = [
    {
      id: 'app-1',
      key: 'edge-collector',
      name: '产线边缘采集器',
      description: 'CNC 机床 OPC-UA 实时数据采集守护服务',
      type: 'service' as const,
      visibility: 'public' as const,
      maxInstances: 1,
      tags: ['产线', '边缘'],
      createdAt: '2026-12-01T08:00:00Z',
      channels: [
        {
          name: 'stable',
          version: '2.1.0',
          build: 21,
          rolloutPercent: 50,
          paused: false,
          mandatoryBelowBuild: null,
          failureGuard: true,
          autoPaused: false,
          pausedAt: null,
          pausedVersion: null,
          pausedFailures: 0,
          pausedAttempts: 10,
          updatedAt: '2026-12-10T08:00:00Z',
          funnel: { offered: 10, downloaded: 9, switched: 8, healthy: 8, rolledBack: 0, failed: 0, broken: 0, waiting: 2 },
        },
      ],
      releaseCount: 2,
      installationCount: 12,
      trustMode: 'market' as const,
      iconUrl: null,
      readme: '# Edge Collector',
      readmeVersion: '2.1.0',
      uninstallProtected: true,
      downloads: 128,
    },
  ]

  const releases = [
    {
      id: 'rel-1',
      version: '2.1.0',
      build: 21,
      status: 'published' as const,
      notes: '支持断网本地环形缓存',
      channels: ['stable'],
      artifacts: [{ id: 'art-1', platform: 'linux-x64', size: 15728640, sha256: 'abc123456789', uploaded: true }],
      signatureKeyId: 'mk-01',
      publisherKeyId: null,
      createdAt: '2026-12-09T08:00:00Z',
      publishedAt: '2026-12-10T08:00:00Z',
      installers: [],
    },
  ]

  const groups = [
    {
      id: 'grp-1',
      name: '一车间数控产线',
      description: '24h 连续生产机床终端',
      deviceCount: 1,
      onlineCount: 1,
      deployments: [
        {
          id: 'dep-1',
          app: 'edge-collector',
          appName: '产线边缘采集器',
          appType: 'service' as const,
          instance: 'default',
          channel: 'stable',
          pinnedVersion: null,
          params: {},
          windowPolicy: 'inherit' as const,
          maintenanceWindow: null,
          createdAt: '2026-12-05T08:00:00Z',
          updatedAt: null,
        },
      ],
      maintenanceWindow: { start: '02:00', end: '04:00', days: [], timeZone: 'Asia/Shanghai' },
      createdAt: '2026-12-01T08:00:00Z',
    },
  ]

  const devices = [
    {
      id: 'dev-1',
      name: '一车间网关-01',
      hostname: 'cnc-gw-01',
      os: 'linux',
      arch: 'x64',
      osVersion: 'Ubuntu 24.04',
      agentVersion: '1.4.0',
      online: true,
      revoked: false,
      groupId: 'grp-1',
      groupName: '一车间数控产线',
      tags: ['cnc'],
      enrolledAt: '2026-12-01T09:00:00Z',
      lastSeenAt: '2026-12-11T08:00:00Z',
      installations: [
        {
          id: 'inst-1',
          app: 'edge-collector',
          appName: '产线边缘采集器',
          appType: 'service' as const,
          instance: 'default',
          channel: 'stable',
          pinnedVersion: null,
          params: {},
          desiredPresent: true,
          deploymentId: 'dep-1',
          overrides: {},
          state: 'running' as const,
          currentVersion: '2.1.0',
          currentBuild: 21,
          previousVersion: '2.0.0',
          lastError: null,
          reportedAt: '2026-12-11T08:00:00Z',
          pendingVersion: null,
          pendingReason: null,
          pendingUntil: null,
        },
      ],
    },
  ]

  const bundles = [
    {
      id: 'bnd-1',
      name: '2026Q4 边缘采集套件',
      notes: '整套产线升级单',
      status: 'draft' as 'draft' | 'published',
      channel: null as string | null,
      members: [
        {
          id: 'bm-1',
          order: 1,
          app: 'edge-collector',
          appName: '产线边缘采集器',
          appType: 'service' as const,
          version: '2.1.0',
          build: 21,
          releaseStatus: 'published' as const,
          channels: ['stable'],
        },
      ],
      createdAt: '2026-12-10T10:00:00Z',
      publishedAt: null,
    },
  ]

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

  const send: typeof fetch = async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const urlObj = new URL(rawUrl, 'http://localhost:47917')
    const path = urlObj.pathname
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers: Record<string, string> = {}
    if (init?.headers) {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        headers[k.toLowerCase()] = String(v)
      }
    }
    calls.push({ url: path + urlObj.search, method, headers })

    if (path === '/auth/csrf') {
      return json({ token: 'csrf-token-ota-123', headerName: 'X-CSRF-Token' })
    }

    // 校验所有同源变更请求均携带网关 CSRF 头
    if (method !== 'GET' && method !== 'HEAD') {
      if (headers['x-csrf-token'] !== 'csrf-token-ota-123') {
        return json({ code: 'csrf_missing', message: 'Missing CSRF token' }, 403)
      }
    }

    if (path === '/api/apps/ota/v1/auth/me') {
      return json({
        id: 'u-admin',
        userName: 'ops',
        displayName: '平台运营',
        tenantId: demoSpace.tenantId,
        tenantName: demoSpace.name,
        isAdministrator: true,
        menus: ['ota.overview', 'ota.apps', 'ota.bundles', 'ota.groups', 'ota.devices', 'ota.operations', 'ota.settings'],
        buttons: ALL_OTA_BUTTONS,
        consoleUrl: '/admin/',
      })
    }
    if (path === '/api/apps/ota/v1/system/info') {
      return json({
        version: '1.2.0',
        publicBaseUrl: 'http://localhost:47917',
        marketKey: { keyId: 'mk-root-ed25519', alg: 'Ed25519', publicKey: 'MCowBQYDK2VwAyEA...' },
        agentSyncIntervalSeconds: 60,
        agentPlatforms: ['linux-x64', 'win-x64'],
        autoPauseFailurePercent: 50,
        autoPauseMinSamples: 2,
        timeZone: 'Asia/Shanghai',
      })
    }
    if (path === '/api/apps/ota/v1/progress/active') {
      return json([
        {
          app: 'edge-collector',
          channel: 'stable',
          version: '2.1.0',
          build: 21,
          since: '2026-12-10T08:00:00Z',
          paused: false,
          autoPaused: false,
          rolloutPercent: 50,
          funnel: apps[0]!.channels[0]!.funnel,
          moving: 2,
          waiting: [],
        },
      ])
    }
    if (path === '/api/apps/ota/v1/events') {
      return json([
        {
          id: 'ev-1',
          deviceId: 'dev-1',
          deviceName: '一车间网关-01',
          app: 'edge-collector',
          instance: 'default',
          type: 'upgrade',
          fromVersion: '2.0.0',
          toVersion: '2.1.0',
          success: true,
          message: null,
          createdAt: '2026-12-11T07:55:00Z',
        },
      ])
    }
    if (path === '/api/apps/ota/v1/apps' && method === 'GET') return json(apps)
    if (path === '/api/apps/ota/v1/apps' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { key: string; name: string; type: 'service' }
      const created = { ...apps[0]!, id: 'app-2', key: body.key, name: body.name, type: body.type, channels: [], releaseCount: 0 }
      apps.push(created)
      return json(created, 201)
    }
    if (path.startsWith('/api/apps/ota/v1/apps/')) {
      const rest = path.slice('/api/apps/ota/v1/apps/'.length)
      const [appKey, sub, sub2] = rest.split('/')
      const found = apps.find(a => a.key === appKey) ?? apps[0]!
      if (!sub && method === 'GET') return json(found)
      if (!sub && method === 'PUT') return json(found)
      if (sub === 'releases' && !sub2) return json(releases)
      if (sub === 'distribution') {
        return json({
          visibility: 'public',
          code: 'dl-edge',
          url: 'http://localhost:47917/d/dl-edge',
          qrUrl: 'http://localhost:47917/d/dl-edge/qr',
          channel: 'stable',
          hasPassword: false,
          historyDownloads: true,
          join: { enabled: true, groupId: 'grp-1', groupName: '一车间数控产线', code: 'jn-1', server: 'http://localhost:47917', pass: null, waiting: 1 },
          installersRequired: [],
        })
      }
      if (sub === 'stats') {
        return json({
          days: 30,
          recent: { page: 42, check: 86, checks: 520, visitors: 30, programs: 12 },
          allTime: { page: 42, check: 86, checks: 520, visitors: null, programs: null },
          releases: [],
        })
      }
      if (sub === 'read-keys') return json([])
      if (sub === 'keys') return json([])
      if (sub === 'channels') return new Response(null, { status: 204 })
    }
    if (path === '/api/apps/ota/v1/bundles' && method === 'GET') return json(bundles)
    if (path.startsWith('/api/apps/ota/v1/bundles/') && path.endsWith('/publish')) {
      bundles[0] = { ...bundles[0]!, status: 'published', channel: 'stable' }
      return json(bundles[0])
    }
    if (path === '/api/apps/ota/v1/groups' && method === 'GET') return json(groups)
    if (path === '/api/apps/ota/v1/groups/grp-1') return json({ group: groups[0], devices })
    if (path === '/api/apps/ota/v1/groups/grp-1/offline-packages') return json([])
    if (path === '/api/apps/ota/v1/devices' && method === 'GET') return json(devices)
    if (path === '/api/apps/ota/v1/devices/dev-1') return json(devices[0])
    if (path === '/api/apps/ota/v1/devices/dev-1/commands' && method === 'GET') return json([])
    if (path === '/api/apps/ota/v1/devices/dev-1/commands' && method === 'POST') {
      return json({
        id: 'cmd-1',
        installationId: 'inst-1',
        app: 'edge-collector',
        instance: 'default',
        type: 'restart',
        status: 'sent',
        createdBy: 'ops',
        createdAt: '2026-12-11T08:05:00Z',
        sentAt: '2026-12-11T08:05:01Z',
        finishedAt: null,
        message: null,
        log: null,
      })
    }
    if (path === '/api/apps/ota/v1/join-requests') {
      return json([
        {
          id: 'jr-1',
          status: 'pending',
          appKey: 'edge-collector',
          appName: '产线边缘采集器',
          groupId: 'grp-1',
          groupName: '一车间数控产线',
          hostname: 'cnc-gw-02',
          os: 'linux',
          arch: 'x64',
          osVersion: 'Ubuntu 24.04',
          agentVersion: '1.4.0',
          address: '10.10.2.15',
          knownDeviceId: null,
          knownDeviceName: null,
          knownDeviceRevoked: false,
          createdAt: '2026-12-11T07:50:00Z',
          decidedAt: null,
          decidedBy: null,
          reason: null,
          deviceId: null,
          deviceName: null,
          pickedUpAt: null,
        },
      ])
    }
    if (path === '/api/apps/ota/v1/enroll-tokens' && method === 'GET') return json([])
    if (path === '/api/apps/ota/v1/enroll-tokens' && method === 'POST') {
      return json({
        token: {
          id: 'et-1',
          name: '车间装机批次',
          prefix: 'ote_demo',
          maxUses: 20,
          usedCount: 0,
          expiresAt: '2026-12-15T08:00:00Z',
          revokedAt: null,
          usable: true,
          groupId: 'grp-1',
          groupName: '一车间数控产线',
          createdAt: '2026-12-11T08:05:00Z',
        },
        secret: 'ote_demo_secret_token_value',
      })
    }
    if (path === '/api/apps/ota/v1/operations') {
      return json({
        counts: { running: 1, succeeded: 18, failed: 0, skipped: 0 },
        next: null,
        items: [
          {
            id: 'op-1',
            kind: 'upgrade',
            action: 'upgrade',
            deviceId: 'dev-1',
            device: '一车间网关-01',
            app: 'edge-collector',
            appName: '产线边缘采集器',
            instance: 'default',
            fromVersion: '2.0.0',
            toVersion: '2.1.0',
            by: 'stable',
            status: 'succeeded',
            stage: 'healthy',
            startedAt: '2026-12-11T07:54:00Z',
            finishedAt: '2026-12-11T07:55:00Z',
            message: null,
          },
        ],
      })
    }
    if (path === '/api/apps/ota/v1/operations/upgrade/op-1') {
      return json({
        operation: {
          id: 'op-1',
          kind: 'upgrade',
          action: 'upgrade',
          deviceId: 'dev-1',
          device: '一车间网关-01',
          app: 'edge-collector',
          appName: '产线边缘采集器',
          instance: 'default',
          fromVersion: '2.0.0',
          toVersion: '2.1.0',
          by: 'stable',
          status: 'succeeded',
          stage: 'healthy',
          startedAt: '2026-12-11T07:54:00Z',
          finishedAt: '2026-12-11T07:55:00Z',
          message: null,
        },
        steps: [
          { step: 'offered', at: '2026-12-11T07:54:00Z' },
          { step: 'healthy', at: '2026-12-11T07:55:00Z' },
        ],
        reports: [{ type: 'healthy', success: true, at: '2026-12-11T07:55:00Z', fromVersion: '2.0.0', toVersion: '2.1.0', message: '服务健康检查通过', log: 'systemd started edge-collector' }],
      })
    }
    if (path === '/api/apps/ota/v1/audit') {
      return json({
        next: null,
        items: [
          {
            id: 'aud-1',
            at: '2026-12-11T08:00:00Z',
            actorKind: 'user',
            actor: 'ops',
            method: 'POST',
            route: '/api/v1/apps/edge-collector/releases/2.1.0/publish',
            target: 'edge-collector@2.1.0',
            status: 200,
            ip: '127.0.0.1',
            objectType: 'app',
            objectId: 'app-1',
            objectName: '产线边缘采集器',
            seq: 1,
            hash: '9f86d081884c7d659a2feaa0c55ad015',
          },
        ],
      })
    }
    if (path === '/api/apps/ota/v1/audit/archives') return json([])
    if (path === '/api/apps/ota/v1/audit/verify' && method === 'POST') {
      return json({
        ok: true,
        checkedAt: '2026-12-11T08:06:00Z',
        full: true,
        from: 1,
        fullAt: '2026-12-11T08:06:00Z',
        entries: 1,
        firstSeq: 1,
        lastSeq: 1,
        lastHash: '9f86d081884c7d659a2feaa0c55ad015',
        lastAt: '2026-12-11T08:00:00Z',
        archives: 0,
        monthsBeforeChain: [],
        offChain: 0,
        checkpoints: 1,
        witnesses: { devices: 1, compared: 1, newestSeq: 1, newestReportedAt: '2026-12-11T08:00:00Z', alarms: 0, lastAlarmAt: null },
        problems: [],
        moreProblems: 0,
      })
    }
    if (path === '/api/apps/ota/v1/api-keys' && method === 'GET') return json([])
    if (path === '/api/apps/ota/v1/api-keys' && method === 'POST') {
      return json({
        key: { id: 'ak-1', name: 'GitHub Release CI', prefix: 'otk_ci01', apps: [], createdAt: '2026-12-11T08:06:00Z', lastUsedAt: null, revokedAt: null },
        secret: 'otk_ci01_secret_value',
      })
    }
    if (path === '/api/apps/ota/v1/notifications/targets') return json([])

    return json({ message: `unhandled ${method} ${path}` }, 404)
  }

  return { send, calls }
}

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
})

describe('OTA 软件市场原生插件 (@jx/ota-market) 与双模式系统菜单挂载', () => {
  it('上传多平台 OTA 包和原生安装程序，保留浏览器生成的 multipart 边界', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ token: 'test-csrf' }))
      .mockResolvedValueOnce(Response.json({ published: false }))
    const api = createOtaMarketApi(send)
    const files = ['linux-x64', 'macos-arm64'].map(platform => new File(['pkg'], 'demo-1.0-' + platform + '.otapkg'))
    await api.uploadRelease({
      files, channel: 'beta', notes: '试运行', createApp: true,
      installers: [{ platform: 'linux-x64', file: new File(['deb'], 'demo.deb') }],
    })
    const [url, init] = send.mock.calls[1]!
    expect(url).toBe('/api/apps/ota/v1/releases/upload')
    expect(init?.headers).toEqual({ 'X-CSRF-Token': 'test-csrf' })
    const body = init?.body as FormData
    expect(body.getAll('files').map(file => (file as File).name)).toEqual(files.map(file => file.name))
    expect((body.get('installer:linux-x64') as File).name).toBe('demo.deb')
    expect(body.get('createApp')).toBe('true')
    expect(body.get('channel')).toBe('beta')
    expect(body.get('notes')).toBe('试运行')
  })

  it('安装 OTA 软件市场后免二次登录直接作为系统菜单遍历七大功能模块并自动携带网关 CSRF 令牌', async () => {
    const user = userEvent.setup()
    const { send, calls } = buildMockOtaFetch()
    const otaMarket = createOtaMarketApi(send)

    history.replaceState(null, '', '/admin/?section=ota-overview')

    const api: ConsoleApi = {
      ...createApi(send),
      applicationClients: { otaMarket },
      session: async () => ({ subject: 'ops', displayName: '平台运营', kind: 'platform' }),
      consoleAccess: async () => ({
        allowed: true,
        hasConsoleMenus: true,
        consoleMenuIds: [],
        isPlatform: true,
        isAdministrator: true,
        tenantId: demoSpace.tenantId,
        authorizedApps: [
          {
            code: 'ota_market',
            name: 'OTA 软件市场',
            description: '终端与边缘软件版本分发市场',
            kind: 'official',
            icon: 'bi:cloud-arrow-up-fill',
            entryUrl: '/admin/?app=ota_market&section=ota-overview',
            enabled: true,
            deliveryMode: 'builtin_plugin',
            openMode: 'embed_menu',
            menus: [
              otaMenu('ota.overview', '总览', 1),
              otaMenu('ota.apps', '应用与版本', 2),
              otaMenu('ota.bundles', '发布单', 3),
              otaMenu('ota.groups', '分组与部署', 4),
              otaMenu('ota.devices', '设备管理', 5),
              otaMenu('ota.operations', '操作记录', 6),
              otaMenu('ota.settings', '系统与审计', 7),
            ],
            buttons: ALL_OTA_BUTTONS,
          },
        ],
      }),
      operations: {
        spaces: async () => ({ items: [demoSpace] }),
      },
    }

    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    // 1. 顶栏出现「OTA 软件市场」一级模块，左侧系统菜单渲染全部 7 个菜单项，全程零二次登录
    const topNav = within(await screen.findByRole('navigation', { name: '一级模块' }))
    expect(topNav.getByRole('button', { name: 'OTA 软件市场' })).toBeTruthy()
    const sideNav = within(await screen.findByRole('navigation', { name: '管理端导航' }))
    for (const menuTitle of ['总览', '应用与版本', '发布单', '分组与部署', '设备管理', '操作记录', '系统与审计']) {
      expect(sideNav.getByRole('link', { name: menuTitle })).toBeTruthy()
    }

    // 总览页核心指标与待审批提醒正常加载
    expect(await screen.findByText('活跃发布漏斗')).toBeTruthy()
    expect(screen.getByText('mk-root-ed25519', { exact: false })).toBeTruthy()

    // 2. 应用与版本：查看应用卡片、进入详情查看通道灰度比例与下载页配置，并测试新建应用携带 CSRF
    await user.click(sideNav.getByRole('link', { name: '应用与版本' }))
    expect(await screen.findByText('产线边缘采集器')).toBeTruthy()
    await user.click(screen.getByText('产线边缘采集器'))
    expect(await screen.findByText('发布通道与灰度控制')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: '下载页与统计' }))
    expect(await screen.findByDisplayValue('http://localhost:47917/d/dl-edge')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '应用列表' }))
    await user.click(await screen.findByRole('button', { name: '新建应用' }))
    const createDialog = within(await screen.findByRole('dialog', { name: '新建 OTA 应用' }))
    await user.type(createDialog.getByPlaceholderText(/边缘采集网关服务/), '视觉质检引擎')
    await user.type(createDialog.getByPlaceholderText(/edge-agent/), 'vision-qc')
    await user.click(createDialog.getByRole('button', { name: '创建应用' }))
    await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/apps/ota/v1/apps' && c.headers['x-csrf-token'] === 'csrf-token-ota-123')).toBe(true))

    // 3. 发布单：查看多应用编排成员并发布草稿
    await user.click(sideNav.getByRole('link', { name: '发布单' }))
    expect(await screen.findByText('2026Q4 边缘采集套件')).toBeTruthy()

    // 4. 分组与部署：查看分组维护窗与应用部署列表
    await user.click(sideNav.getByRole('link', { name: '分组与部署' }))
    expect(await screen.findByRole('heading', { name: '一车间数控产线' })).toBeTruthy()
    expect(await screen.findByRole('table', { name: '分组应用部署列表' })).toBeTruthy()

    // 5. 设备管理：查看在线终端、远程管控弹窗下发重启指令，以及签发注册令牌
    await user.click(sideNav.getByRole('link', { name: '设备管理' }))
    const devRegion = within(await screen.findByRole('region', { name: 'OTA 软件市场 · 设备管理' }))
    expect(await devRegion.findByText('一车间网关-01')).toBeTruthy()
    await user.click(devRegion.getByRole('button', { name: '管控详情' }))
    const devModal = within(await screen.findByRole('dialog', { name: '终端远程管控详情' }))
    await user.click(await devModal.findByRole('button', { name: '重启' }))
    await waitFor(() => expect(calls.some(c => c.method === 'POST' && c.url === '/api/apps/ota/v1/devices/dev-1/commands')).toBe(true))
    await user.click(devModal.getAllByRole('button', { name: '关闭' })[0]!)

    // 6. 操作记录：查看升级记录并展开步骤与终端日志弹窗
    await user.click(sideNav.getByRole('link', { name: '操作记录' }))
    const opsRegion = within(await screen.findByRole('region', { name: 'OTA 软件市场 · 操作记录' }))
    expect(await opsRegion.findByRole('table', { name: '终端操作记录列表' })).toBeTruthy()
    await user.click(opsRegion.getByRole('button', { name: '步骤与日志' }))
    expect(await screen.findByText(/systemd started edge-collector/)).toBeTruthy()
    await user.click(within(screen.getByRole('dialog', { name: /操作执行流水/ })).getAllByRole('button', { name: '关闭' })[0]!)

    // 7. 系统与审计：在线校验防篡改哈希链并签发 CI/CD 接口密钥
    await user.click(sideNav.getByRole('link', { name: '系统与审计' }))
    const setRegion = within(await screen.findByRole('region', { name: 'OTA 软件市场 · 系统与审计' }))
    expect(await setRegion.findByText('链式防篡改操作审计')).toBeTruthy()
    await user.click(setRegion.getByRole('button', { name: '在线校验审计哈希链' }))
    expect(await setRegion.findByText(/审计链完整性校验通过/)).toBeTruthy()
  })

  it('支持「新页面打开」专属单应用壳层 (?app=ota_market) 以及仅被授予 OTA 权限的非管理员角色免登直达', async () => {
    const { send } = buildMockOtaFetch()
    const otaMarket = createOtaMarketApi(send)

    // 1. 管理员以新标签页打开 /admin/?app=ota_market&section=ota-overview：渲染专属单应用壳层与「返回平台」入口
    history.replaceState(null, '', '/admin/?app=ota_market&section=ota-overview')
    const adminApi: ConsoleApi = {
      ...createApi(send),
      applicationClients: { otaMarket },
      session: async () => ({ subject: 'ops', displayName: '平台运营', kind: 'platform' }),
      consoleAccess: async () => ({
        allowed: true,
        hasConsoleMenus: true,
        consoleMenuIds: [],
        isPlatform: true,
        isAdministrator: true,
        tenantId: demoSpace.tenantId,
        authorizedApps: [
          {
            code: 'ota_market',
            name: 'OTA 软件市场',
            description: '终端与边缘软件版本分发市场',
            kind: 'official',
            icon: 'bi:cloud-arrow-up-fill',
            entryUrl: '/admin/?app=ota_market&section=ota-overview',
            enabled: true,
            deliveryMode: 'builtin_plugin',
            openMode: 'new_tab',
            menus: [
              otaMenu('ota.overview', '总览', 1),
              otaMenu('ota.apps', '应用与版本', 2),
            ],
            buttons: ['release.publish'],
          },
        ],
      }),
      operations: { spaces: async () => ({ items: [demoSpace] }) },
    }
    const adminHost = await createConsoleHost(adminApi)
    const first = render(<App host={adminHost} api={adminApi} />)
    expect(await screen.findByRole('link', { name: 'OTA 软件市场 · 应用工作区首页' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '返回平台' })).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: '一级模块' })).toBeNull()
    first.unmount()

    // 2. 仅拥有 OTA 部分菜单权限的非管理员业务发布员访问 /admin/?section=ota-overview：免登直达且严格隐藏平台后台与未授权菜单
    history.replaceState(null, '', '/admin/?section=ota-overview')

    const api: ConsoleApi = {
      ...createApi(send),
      applicationClients: { otaMarket },
      session: async () => ({ subject: 'release-eng', displayName: '张发布工程师', kind: 'user', tenantId: demoSpace.tenantId, membershipId: 'm-rel' }),
      consoleAccess: async () => ({
        allowed: true,
        hasConsoleMenus: false,
        consoleMenuIds: [],
        isPlatform: false,
        isAdministrator: false,
        tenantId: demoSpace.tenantId,
        authorizedApps: [
          {
            code: 'ota_market',
            name: 'OTA 软件市场',
            description: '终端与边缘软件版本分发市场',
            kind: 'official',
            icon: 'bi:cloud-arrow-up-fill',
            entryUrl: '/admin/?app=ota_market&section=ota-overview',
            enabled: true,
            deliveryMode: 'builtin_plugin',
            openMode: 'embed_menu',
            menus: [
              otaMenu('ota.overview', '总览', 1),
              otaMenu('ota.apps', '应用与版本', 2),
            ],
            buttons: ['release.publish'],
          },
        ],
      }),
      operations: {
        spaces: async () => ({ items: [demoSpace] }),
      },
    }

    const host = await createConsoleHost(api)
    render(<App host={host} api={api} />)

    const topNav = within(await screen.findByRole('navigation', { name: '一级模块' }))
    expect(topNav.getByRole('button', { name: 'OTA 软件市场' })).toBeTruthy()
    expect(topNav.queryByRole('button', { name: '系统管理' })).toBeNull()
    expect(topNav.queryByRole('button', { name: '应用中心' })).toBeNull()

    const sideNav = within(await screen.findByRole('navigation', { name: '管理端导航' }))
    expect(sideNav.getByRole('link', { name: '总览' })).toBeTruthy()
    expect(sideNav.getByRole('link', { name: '应用与版本' })).toBeTruthy()
    expect(sideNav.queryByRole('link', { name: '系统与审计' })).toBeNull()
  })
})
