// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApi,
  type AiCallLogItem,
  type AiUsageAnalyticsOverview,
  type CreditsLedgerResponse,
  type DataReportsOverview,
  type DshRuntimeView,
  type Member,
  type OperationsApi,
  type OrganizationDirectory,
  type SessionTrajectoryDetail,
} from '../src/api'
import { currentRoute, routePath } from '../src/console-route'
import { AiUsageAnalytics } from '../src/pages/AiUsageAnalytics'
import { DataReports } from '../src/pages/DataReports'
import { DshRuntime } from '../src/pages/DshRuntime'
import { UsageQuotas } from '../src/pages/UsageQuotas'

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
  vi.restoreAllMocks()
})

/** 查询栏统一使用平台 SelectBox：点开触发器后点选选项 */
function pickOption(triggerName: string, optionName: string) {
  fireEvent.click(screen.getByRole('button', { name: triggerName }))
  const option = screen.queryByRole('option', { name: optionName })
  if (!option) throw new Error(`找不到选项 ${optionName}，现有：${screen.queryAllByRole('option').map(o => JSON.stringify(o.textContent)).join(', ')}`)
  fireEvent.click(option)
}

const mockTrajectory: SessionTrajectoryDetail = {
  session: {
    sessionId: 'sess-root-1',
    parentSessionId: null,
    tenantId: 't-1',
    subject: 'u-dawn',
    displayName: 'DAWNLEE',
    title: '学习 DSH 框架并上手 Agent Runtime 与 Cordis',
    cwd: '/workspace/jiangxin',
    dshVersion: '0.2.2-rc.5',
    runtimeHost: 'jx-sandbox',
    runMode: 'goal',
    privacyLevel: 'L1',
    startedAt: '2026-12-10T09:00:00Z',
    lastActiveAt: '2026-12-10T09:42:00Z',
    turns: 6,
    steps: 18,
    toolCalls: 14,
    skillLoads: 3,
    compactions: 1,
    totalTokens: 1_970_000,
    cachedTokens: 1_200_000,
    cacheHitPercent: 64.9,
    totalCredits: 3986,
    llmMs: 42_000,
    toolMs: 31_000,
    ttftMs: 5_400,
    decodeMs: 36_600,
  },
  composition: {
    system: 120_000,
    tools: 280_000,
    user: 95_000,
    inject: 65_000,
    skill: 140_000,
    toolCallResult: 1_150_000,
    reasoning: 45_000,
    answer: 75_000,
    windowLimit: 128_000,
  },
  contextTimeline: [
    { turn: 1, step: 1, promptTokens: 420_000, deltaTokens: 420_000, outputTokens: 18_000, milestones: ['加载技能: cordis-guide'] },
    { turn: 3, step: 8, promptTokens: 210_000, deltaTokens: -380_000, outputTokens: 12_000, milestones: ['上下文自动压缩'] },
  ],
  records: [
    {
      index: 1,
      turn: 1,
      step: 1,
      kind: 'message',
      model: 'deepseek-reasoner',
      upstreamId: 'ds-prod',
      toolName: null,
      sourceKind: null,
      sourceId: null,
      inputTokens: 420_000,
      outputTokens: 18_000,
      cacheReadTokens: 240_000,
      reasoningTokens: 9_000,
      credits: 680,
      ttftMs: 780,
      decodeMs: 4200,
      durationMs: 4980,
      isError: false,
      errorCode: null,
      summaryText: null,
    },
    {
      index: 2,
      turn: 1,
      step: 1,
      kind: 'tool',
      model: null,
      upstreamId: null,
      toolName: 'mcp:github_search_code',
      sourceKind: 'mcp',
      sourceId: 'github',
      inputTokens: null,
      outputTokens: null,
      cacheReadTokens: null,
      reasoningTokens: null,
      credits: null,
      ttftMs: null,
      decodeMs: null,
      durationMs: 640,
      isError: false,
      errorCode: null,
      summaryText: '命中 12 个仓库文件',
    },
    {
      index: 3,
      turn: 2,
      step: 4,
      kind: 'tool',
      model: null,
      upstreamId: null,
      toolName: 'bash',
      sourceKind: 'builtin',
      sourceId: 'shell',
      inputTokens: null,
      outputTokens: null,
      cacheReadTokens: null,
      reasoningTokens: null,
      credits: null,
      ttftMs: null,
      decodeMs: null,
      durationMs: 1420,
      isError: true,
      errorCode: 'EXIT_1',
      summaryText: '命令返回非零退出码',
    },
    {
      index: 4,
      turn: 3,
      step: 8,
      kind: 'compacted',
      model: 'deepseek-chat',
      upstreamId: 'ds-prod',
      toolName: null,
      sourceKind: null,
      sourceId: null,
      inputTokens: 590_000,
      outputTokens: 6_000,
      cacheReadTokens: 500_000,
      reasoningTokens: 0,
      credits: 95,
      ttftMs: 320,
      decodeMs: 1100,
      durationMs: 1420,
      isError: false,
      errorCode: null,
      summaryText: '上下文窗口压缩完成',
    },
  ],
  fleet: [
    {
      sessionId: 'sess-root-1',
      parentSessionId: null,
      title: '学习 DSH 框架并上手 Agent Runtime 与 Cordis',
      role: 'current',
      turns: 6,
      steps: 18,
      toolCalls: 14,
      totalTokens: 1_970_000,
      totalCredits: 3986,
      durationMs: 73_000,
      lastActiveAt: '2026-12-10T09:42:00Z',
    },
    {
      sessionId: 'sess-sub-2',
      parentSessionId: 'sess-root-1',
      title: '子智能体：扫描 Cordis 插件生命周期源码',
      role: 'subagent',
      turns: 2,
      steps: 7,
      toolCalls: 6,
      totalTokens: 480_000,
      totalCredits: 610,
      durationMs: 18_500,
      lastActiveAt: '2026-12-10T09:10:00Z',
    },
  ],
  workspaceActivity: {
    filesRead: 16,
    filesWritten: 5,
    linesAdded: 412,
    linesRemoved: 68,
    commandsRun: 9,
    commandsFailed: 1,
    files: [
      { path: 'plugins/telemetry-reporter/src/host/collector.ts', reads: 3, writes: 2, searches: 1, addedLines: 280, removedLines: 12 },
    ],
    commands: [
      { program: 'pnpm', command: 'pnpm test', durationMs: 3200, ok: true },
      { program: 'git', command: 'git status', durationMs: 120, ok: false },
    ],
  },
}

describe('数据报表与 AI 用量深度分析工作台', () => {
  it('路由与 api.ts 准确映射数据报表、AI 用量分析、积分历史、调用日志与会话轨迹接口', async () => {
    expect(routePath('data-reports')).toBe('/admin/?section=data-reports')
    expect(routePath('ai-usage-analytics')).toBe('/admin/?section=ai-usage-analytics')
    history.replaceState(null, '', '/admin/?section=data-reports')
    expect(currentRoute()).toBe('data-reports')
    history.replaceState(null, '', '/admin/?section=ai-usage-analytics')
    expect(currentRoute()).toBe('ai-usage-analytics')

    const urls: string[] = []
    const send = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      urls.push(url)
      return Response.json({ ok: true })
    })
    const ops = createApi(send as unknown as typeof fetch).operations!
    await ops.dataReportsOverview!({ tenantId: 't-1', days: 30, runtimeHost: 'jx-sandbox', subjects: 'u-1,u-2' })
    await ops.aiUsageAnalytics!({ tenantId: 't-1', subject: 'u-1', days: 7, model: 'deepseek-reasoner' })
    await ops.userCreditsLedger!('u-1', { tenantId: 't-1', days: 90, kind: 'consume', q: 'Cordis' })
    await ops.aiCallLogs!({ tenantId: 't-1', status: 'rate_limited', minTtftMs: 1000, offset: 0, limit: 30 })
    await ops.sessionTrajectory!('sess-root-1', { tenantId: 't-1' })

    expect(urls.some(u => u.startsWith('/api/model-gateway/reports/overview?') && u.includes('runtimeHost=jx-sandbox'))).toBe(true)
    expect(urls.some(u => u.startsWith('/api/model-gateway/analytics/ai-usage?') && u.includes('subject=u-1'))).toBe(true)
    expect(urls.some(u => u.startsWith('/api/model-gateway/analytics/users/u-1/credits-ledger?') && u.includes('kind=consume'))).toBe(true)
    expect(urls.some(u => u.startsWith('/api/model-gateway/analytics/calls?') && u.includes('status=rate_limited'))).toBe(true)
    expect(urls.some(u => u === '/api/model-gateway/analytics/sessions/sess-root-1/trajectory?tenantId=t-1')).toBe(true)
  })

  it('DataReports 数据报表支持五域概览、组织子树与四维筛选、部门对比、插件/MCP/沙箱分栏及 CSV 导出', async () => {
    const mockOrgs: OrganizationDirectory = {
      organizations: [
        { id: 'org-root', parentId: null, orgType: 'company', name: '匠心科技总部', code: 'hq', leaderMembershipId: null, leaderName: '张总', sortOrder: 1, depth: 0, status: 'active' },
        { id: 'org-ai', parentId: 'org-root', orgType: 'dept', name: '智能平台研发部', code: 'ai-rd', leaderMembershipId: null, leaderName: 'DAWNLEE', sortOrder: 1, depth: 1, status: 'active' },
        { id: 'org-ops', parentId: 'org-root', orgType: 'dept', name: '交付运营部', code: 'ops', leaderMembershipId: null, leaderName: '李主管', sortOrder: 2, depth: 1, status: 'active' },
      ],
      positions: [],
      groups: [],
    }

    const mockMembers: Member[] = [
      {
        membershipId: 'm-1', personId: 'u-dawn', account: 'dawn', displayName: 'DAWNLEE', email: 'dawn@jx.test', phone: null,
        status: 'active', primaryOrgId: 'org-ai', primaryOrgName: '智能平台研发部', primaryPositionId: 'p-1', primaryPositionName: '架构师',
        isLeader: true, secondaryOrgNames: [], groupIds: [], roleNames: ['管理员'], createdAt: '2026-10-01T00:00:00Z',
      },
      {
        membershipId: 'm-2', personId: 'u-alice', account: 'alice', displayName: '陈雅琪', email: 'alice@jx.test', phone: null,
        status: 'active', primaryOrgId: 'org-ai', primaryOrgName: '智能平台研发部', primaryPositionId: 'p-2', primaryPositionName: '前端工程师',
        isLeader: false, secondaryOrgNames: [], groupIds: [], roleNames: ['成员'], createdAt: '2026-10-05T00:00:00Z',
      },
      {
        membershipId: 'm-3', personId: 'u-newbie', account: 'newbie', displayName: '王新锐', email: null, phone: null,
        status: 'active', primaryOrgId: 'org-ops', primaryOrgName: '交付运营部', primaryPositionId: null, primaryPositionName: null,
        isLeader: false, secondaryOrgNames: [], groupIds: [], roleNames: ['成员'], createdAt: '2026-12-01T00:00:00Z',
      },
    ]

    const mockReport: DataReportsOverview = {
      fromDay: '2026-11-12',
      toDay: '2026-12-11',
      windowDays: 30,
      asOf: '2026-12-11T10:00:00Z',
      filterOptions: {
        dshVersions: ['0.2.2-rc.5', '0.2.3-rc.1'],
        runtimeHosts: ['desktop', 'jx-sandbox'],
        tiers: [{ id: 'pro', name: '专业研发档' }],
      },
      employeeMetrics: {
        registeredUsers: 3,
        activatedUsers: 2,
        activationRatePercent: 66.7,
        activeUsers: 1,
        activeRatePercent: 33.3,
        dau: 1,
        wau: 1,
        mau: 2,
        retention7dPercent: 85,
        avgDailyActiveMinutes: 64.5,
      },
      conversationMetrics: {
        chatActiveUsers: 1,
        taskInitiators: 1,
        sessionsCount: 18,
        turnsCount: 96,
        stepsCount: 312,
        avgTurnsPerUser: 96,
        fleetSessionsCount: 4,
        subagentsSpawned: 9,
        runModes: [{ mode: 'goal', sessions: 6, tokens: 12_400_000 }],
        topSessions: [
          {
            sessionId: 'sess-root-1',
            parentSessionId: null,
            subject: 'u-dawn',
            displayName: 'DAWNLEE',
            title: '学习 DSH 框架并上手 Agent Runtime 与 Cordis',
            runtimeHost: 'jx-sandbox',
            runMode: 'goal',
            dshVersion: '0.2.2-rc.5',
            turns: 6,
            steps: 18,
            toolCalls: 14,
            totalTokens: 1_970_000,
            totalCredits: 3986,
            durationMs: 73_000,
            lastActiveAt: '2026-12-10T09:42:00Z',
          },
        ],
      },
      pluginMetrics: {
        pluginActiveUsers: 1,
        distinctEnabledPlugins: 4,
        totalPluginCalls: 128,
        avgPluginCallsPerUser: 128,
        successRatePercent: 99.2,
        plugins: [
          {
            id: 'jx-brand-theme',
            packageName: '@jx/brand-theme',
            displayName: '匠心品牌主题',
            category: 'core',
            preseeded: true,
            defaultEnabled: true,
            mandatory: true,
            enabledUsers: 2,
            coveragePercent: 100,
            activeUsers: 1,
            callCount: 0,
            errorCount: 0,
            errorRatePercent: 0,
            avgDurationMs: 0,
            p95DurationMs: 0,
            avgSchemaTokens: 0,
          },
          {
            id: 'jx-dev-tasks',
            packageName: '@jx/dev-tasks',
            displayName: '研发任务协同',
            category: 'app',
            preseeded: true,
            defaultEnabled: true,
            mandatory: false,
            enabledUsers: 2,
            coveragePercent: 100,
            activeUsers: 1,
            callCount: 128,
            errorCount: 1,
            errorRatePercent: 0.8,
            avgDurationMs: 240,
            p95DurationMs: 580,
            avgSchemaTokens: 640,
          },
        ],
      },
      mcpAndSkillMetrics: {
        mcpActiveUsers: 1,
        activeMcpServers: 2,
        mcpCallCount: 46,
        skillActiveUsers: 1,
        distinctSkillsExplored: 7,
        totalSkillLoads: 29,
        avgSkillsPerUser: 29,
        mcpServers: [
          {
            id: 'github',
            toolNames: ['search_code', 'get_pull_request'],
            activeUsers: 1,
            callCount: 38,
            errorCount: 1,
            errorRatePercent: 2.6,
            avgDurationMs: 360,
            p50DurationMs: 320,
            p95DurationMs: 890,
            avgSchemaTokens: 920,
            topErrorCode: 'RATE_LIMIT',
          },
        ],
        skills: [
          {
            id: 'cordis-guide',
            toolNames: ['skill:cordis-guide'],
            activeUsers: 1,
            callCount: 15,
            errorCount: 0,
            errorRatePercent: 0,
            avgDurationMs: 45,
            p50DurationMs: 40,
            p95DurationMs: 70,
            avgSchemaTokens: 0,
            topErrorCode: null,
          },
        ],
        builtinTools: [
          {
            id: 'shell',
            toolNames: ['bash'],
            activeUsers: 1,
            callCount: 84,
            errorCount: 2,
            errorRatePercent: 2.4,
            avgDurationMs: 950,
            p50DurationMs: 600,
            p95DurationMs: 2100,
            avgSchemaTokens: 180,
            topErrorCode: 'EXIT_1',
          },
        ],
      },
      workspaceAndSandboxMetrics: {
        activeWorkspacesCount: 5,
        sandboxActiveUsers: 1,
        sandboxSessionsCount: 12,
        desktopSessionsCount: 6,
        filesRead: 210,
        filesWritten: 58,
        linesAdded: 3420,
        linesRemoved: 610,
        commandsRun: 94,
        commandsSucceeded: 92,
        commandSuccessRatePercent: 97.9,
        scheduledJobsRun: 3,
        topPrograms: [{ program: 'pnpm', count: 48 }, { program: 'dotnet', count: 26 }],
      },
      dailyTrend: [
        {
          day: '2026-12-10',
          activeUsers: 1,
          activeMinutes: 72,
          sessions: 4,
          turns: 22,
          toolCalls: 48,
          pluginCalls: 30,
          mcpCalls: 12,
          skillLoads: 6,
          tokens: 4_200_000,
          credits: 4120,
        },
      ],
      members: [
        {
          tenantId: 't-1',
          subject: 'u-dawn',
          displayName: 'DAWNLEE',
          handle: '@idadawn',
          tierId: 'pro',
          tierName: '专业研发档',
          activated: true,
          activeInWindow: true,
          firstActiveDay: '2026-10-02',
          lastActiveDay: '2026-12-10',
          activeDays: 19,
          activeMinutes: 1225.5,
          avgDailyMinutes: 64.5,
          sessionsCount: 18,
          turnsCount: 96,
          stepsCount: 312,
          toolCallsCount: 142,
          pluginCallsCount: 128,
          mcpCallsCount: 46,
          skillLoadsCount: 29,
          subagentsSpawned: 9,
          filesWritten: 58,
          commandsRun: 94,
          requests: 420,
          totalTokens: 42_600_000,
          cachedTokens: 28_000_000,
          totalCredits: 6820,
          dshVersion: '0.2.2-rc.5',
          runtimeHost: 'jx-sandbox',
          enabledPluginsCount: 4,
          enabledPlugins: ['jx-brand-theme', 'jx-user-profile', 'jx-telemetry-reporter', 'jx-dev-tasks'],
        },
        {
          tenantId: 't-1',
          subject: 'u-alice',
          displayName: '陈雅琪',
          handle: '@alice',
          tierId: 'standard',
          tierName: '标准协作档',
          activated: true,
          activeInWindow: false,
          firstActiveDay: '2026-10-12',
          lastActiveDay: '2026-11-01',
          activeDays: 0,
          activeMinutes: 0,
          avgDailyMinutes: 0,
          sessionsCount: 0,
          turnsCount: 0,
          stepsCount: 0,
          toolCallsCount: 0,
          pluginCallsCount: 0,
          mcpCallsCount: 0,
          skillLoadsCount: 0,
          subagentsSpawned: 0,
          filesWritten: 0,
          commandsRun: 0,
          requests: 0,
          totalTokens: 0,
          cachedTokens: 0,
          totalCredits: 0,
          dshVersion: '0.2.2-rc.5',
          runtimeHost: 'desktop',
          enabledPluginsCount: 3,
          enabledPlugins: ['jx-brand-theme', 'jx-user-profile', 'jx-telemetry-reporter'],
        },
      ],
    }

    const navigate = vi.fn()
    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({ items: [{ tenantId: 't-1', code: 'hq', name: '总部空间', status: 'active', memberCount: 3, pendingApprovalCount: 0, createdAt: '2026-10-01T00:00:00Z' }] }),
      organizationDirectory: vi.fn().mockResolvedValue(mockOrgs),
      members: vi.fn().mockResolvedValue({ items: mockMembers, total: 3 }),
      marketplace: vi.fn().mockResolvedValue({ packages: [{ id: 'p1' }, { id: 'p2' }], submissions: [], sources: [], policies: [] }),
      dataReportsOverview: vi.fn().mockResolvedValue(mockReport),
      sessionTrajectory: vi.fn().mockResolvedValue(mockTrajectory),
    }

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-csv')
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    render(<DataReports route="data-reports" navigate={navigate} onAccessError={vi.fn()} api={ops} />)
    // 验证五域概览渲染与名册融合计算的激活率 (2/3 = 66.7%)、活跃率 (1/3 = 33.3%)
    await waitFor(() => expect(screen.getByText('66.7%')).toBeTruthy())
    expect(screen.getByRole('region', { name: '员工统计概览' })).toBeTruthy()
    expect(screen.getByText('33.3%')).toBeTruthy()
    expect(screen.getByText('+3,420')).toBeTruthy()

    // 测试 CSV 导出
    fireEvent.click(screen.getByText('导出员工报表 CSV'))
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
    expect(anchorClickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-csv')

    // 测试组织部门子树筛选传递 subjects CSV（查询栏统一使用平台 SelectBox）
    pickOption('按组织部门筛选', '智能平台研发部')
    await waitFor(() =>
      expect(ops.dataReportsOverview).toHaveBeenCalledWith(
        expect.objectContaining({ subjects: 'u-dawn,u-alice' }),
        expect.any(AbortSignal),
      ),
    )

    // 恢复全部组织并切换版本、载体与截止日期筛选
    pickOption('按组织部门筛选', '全部组织（3 人）')
    pickOption('全部产品版本', 'DSH 0.2.2-rc.5')
    pickOption('全部运行载体', '云端沙箱（Jx-Sandbox）')
    fireEvent.click(screen.getByRole('button', { name: '报表截止日期' }))
    fireEvent.click(screen.getByRole('button', { name: '今天' }))
    await waitFor(() =>
      expect(ops.dataReportsOverview).toHaveBeenCalledWith(
        expect.objectContaining({ dshVersion: '0.2.2-rc.5', runtimeHost: 'jx-sandbox', to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }),
        expect.any(AbortSignal),
      ),
    )

    // 切换到「员工与部门详情」分栏，验证部门横向对比表与状态筛选
    fireEvent.click(screen.getByText('员工与部门详情'))
    await waitFor(() => expect(screen.getByText('各组织部门激活率、活跃度与效能横向对比')).toBeTruthy())
    expect(screen.getAllByText('王新锐').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByText('尚未激活'))
    expect(screen.getByText('王新锐')).toBeTruthy()
    expect(screen.queryByText('@idadawn')).toBeNull()

    fireEvent.click(screen.getByText('全部员工'))
    fireEvent.change(screen.getByLabelText('搜索员工明细'), { target: { value: 'DAWNLEE' } })
    expect(screen.getAllByText('DAWNLEE').length).toBeGreaterThan(0)

    // 切换到「插件生态详情」分栏
    fireEvent.click(screen.getByText('插件生态详情'))
    await waitFor(() => expect(screen.getByText('研发任务协同')).toBeTruthy())
    expect(screen.getByText('核心强制启用')).toBeTruthy()
    expect(screen.getByText('640 Token')).toBeTruthy()

    // 切换到「MCP 与技能详情」分栏
    fireEvent.click(screen.getByText('MCP 与技能详情'))
    await waitFor(() => expect(screen.getByText('github')).toBeTruthy())
    expect(screen.getByText('cordis-guide')).toBeTruthy()

    // 切换到「工作区与沙箱详情」分栏并点击重度会话轨迹弹窗
    fireEvent.click(screen.getByText('工作区与沙箱详情'))
    await waitFor(() => expect(screen.getByText('学习 DSH 框架并上手 Agent Runtime 与 Cordis')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '轨迹' }))
    await waitFor(() => expect(screen.getByText(/会话调用轨迹与上下文检查器/)).toBeTruthy())
    fireEvent.click(screen.getByLabelText('关闭'))

    // 点击跳转到 AI 用量分析
    fireEvent.click(screen.getByText('AI 用量与轨迹深度分析'))
    expect(navigate).toHaveBeenCalledWith('ai-usage-analytics')
  })

  it('AiUsageAnalytics 支持 8 类上下文构成、端到端耗时条、个人积分历史、请求级详细调用日志及 4 页签会话轨迹检查器', async () => {
    const mockAnalytics: AiUsageAnalyticsOverview = {
      asOf: '2026-12-11T10:00:00Z',
      fromDay: '2026-11-12',
      toDay: '2026-12-11',
      windowDays: 30,
      summary: {
        totalTokens: 86_400_000,
        inputTokens: 78_000_000,
        outputTokens: 8_400_000,
        cacheReadTokens: 52_000_000,
        cacheWriteTokens: 4_000_000,
        reasoningTokens: 3_200_000,
        cacheHitPercent: 66.7,
        estimatedSavedCredits: 4120,
        totalCredits: 12_850,
        grantedPoolCredits: 35_000,
        totalRequests: 640,
        succeededRequests: 628,
        failedRequests: 4,
        rateLimitedRequests: 5,
        cancelledRequests: 3,
        successRatePercent: 98.1,
        avgTtftMs: 740,
        p50TtftMs: 610,
        p95TtftMs: 1850,
        avgDecodeTokensPerSec: 68.4,
        totalLlmMs: 720_000,
        totalToolMs: 480_000,
        activeUsers: 6,
        activeSessions: 42,
      },
      contextComposition: {
        system: 6_000_000,
        tools: 12_000_000,
        user: 5_400_000,
        inject: 4_000_000,
        skill: 7_000_000,
        toolCallResult: 43_600_000,
        reasoning: 3_200_000,
        answer: 5_200_000,
        total: 86_400_000,
        categories: [
          { key: 'system', label: '系统提示词', tokens: 6_000_000, percent: 6.9 },
          { key: 'tools', label: '工具 Schema', tokens: 12_000_000, percent: 13.9 },
          { key: 'user', label: '用户输入', tokens: 5_400_000, percent: 6.3 },
          { key: 'inject', label: '环境与记忆注入', tokens: 4_000_000, percent: 4.6 },
          { key: 'skill', label: '技能指令（SKILL）', tokens: 7_000_000, percent: 8.1 },
          { key: 'toolCallResult', label: '工具调用与返回结果', tokens: 43_600_000, percent: 50.5 },
          { key: 'reasoning', label: '深度思考（Reasoning）', tokens: 3_200_000, percent: 3.7 },
          { key: 'answer', label: '最终回答输出', tokens: 5_200_000, percent: 6.0 },
        ],
      },
      timingBreakdown: {
        ttftMs: 180_000,
        decodeMs: 540_000,
        toolMs: 480_000,
        totalMs: 1_200_000,
      },
      dailySeries: [
        {
          day: '2026-12-10',
          requests: 36,
          tokens: 4_420_000,
          inputTokens: 4_000_000,
          outputTokens: 420_000,
          cachedTokens: 2_800_000,
          reasoningTokens: 200_000,
          credits: 680,
          avgTtftMs: 710,
          activeUsers: 3,
        },
      ],
      models: [
        {
          model: 'deepseek-reasoner',
          upstreamId: 'ds-prod',
          requests: 480,
          tokens: 72_000_000,
          inputTokens: 65_000_000,
          outputTokens: 7_000_000,
          cachedTokens: 46_000_000,
          reasoningTokens: 3_200_000,
          cacheHitPercent: 68.2,
          credits: 10_900,
          avgTtftMs: 820,
          p95TtftMs: 1960,
          tokensPerSec: 64.2,
          errorRatePercent: 0.4,
        },
      ],
      efforts: [{ effort: 'xhigh', requests: 320, tokens: 54_000_000, credits: 8400, percent: 50 }],
      runModes: [{ mode: 'goal', requests: 210, tokens: 38_000_000, credits: 5600 }],
      users: [
        {
          tenantId: 't-1',
          subject: 'u-dawn',
          displayName: 'DAWNLEE',
          handle: '@idadawn',
          tierId: 'pro',
          tierName: '专业研发档',
          requests: 420,
          sessions: 18,
          turns: 96,
          toolCalls: 142,
          totalTokens: 42_600_000,
          inputTokens: 38_500_000,
          outputTokens: 4_100_000,
          cachedTokens: 28_000_000,
          reasoningTokens: 2_100_000,
          cacheHitPercent: 69.5,
          totalCredits: 6820,
          avgTtftMs: 710,
          dshVersion: '0.2.2-rc.5',
          runtimeHost: 'jx-sandbox',
          lastActiveAt: '2026-12-10T09:42:00Z',
        },
      ],
    }

    const mockLedger: CreditsLedgerResponse = {
      today: '2026-12-11',
      windowDays: 90,
      balance: {
        subject: 'u-dawn',
        displayName: 'DAWNLEE',
        handle: '@idadawn',
        tierId: 'pro',
        tierName: '专业研发档',
        period: 'monthly',
        cycleStartDay: '2026-12-01',
        creditLimit: 38_000,
        baseCreditLimit: 30_000,
        bonusCredits: 8_000,
        usedCycleCredits: 6_820,
        remainingCycleCredits: 31_180,
        cumulativeConsumedCredits: 18_520,
        cumulativeGrantedCredits: 38_000,
      },
      days: [
        {
          day: '2026-12-10',
          netDeltaCredits: -4594,
          items: [
            {
              id: 'led-1',
              entryKind: 'session_consume',
              sessionId: 'sess-root-1',
              title: '学习 DSH 框架并上手 Agent Runtime 与 Cordis',
              subtitle: null,
              deltaCredits: -3986,
              deltaTokens: -1_970_000,
              requests: 18,
              turns: 6,
              toolCalls: 14,
              primaryModel: 'deepseek-reasoner',
              cacheHitPercent: 64.9,
              occurredAt: '2026-12-10T09:42:00Z',
            },
            {
              id: 'led-2',
              entryKind: 'session_consume',
              sessionId: 'sess-2',
              title: '梳理400kVA非晶铁芯工艺及带材参数需求',
              subtitle: null,
              deltaCredits: -608,
              deltaTokens: -410_000,
              requests: 5,
              turns: 3,
              toolCalls: 4,
              primaryModel: 'deepseek-chat',
              cacheHitPercent: 52,
              occurredAt: '2026-12-10T08:10:00Z',
            },
          ],
        },
        {
          day: '2026-11-19',
          netDeltaCredits: 7564,
          items: [
            {
              id: 'led-3',
              entryKind: 'tier_grant',
              sessionId: null,
              title: '专业研发档 · 额度加油包发放',
              subtitle: '管理员手工追加积分包',
              deltaCredits: 8000,
              deltaTokens: 0,
              requests: 0,
              turns: 0,
              toolCalls: 0,
              primaryModel: null,
              cacheHitPercent: 0,
              occurredAt: '2026-11-19T10:00:00Z',
            },
            {
              id: 'led-4',
              entryKind: 'session_consume',
              sessionId: 'sess-3',
              title: '调研会议智能记录与决策产品市场及竞品趋势',
              subtitle: null,
              deltaCredits: -436,
              deltaTokens: -310_000,
              requests: 4,
              turns: 2,
              toolCalls: 3,
              primaryModel: 'deepseek-reasoner',
              cacheHitPercent: 40,
              occurredAt: '2026-11-19T09:00:00Z',
            },
          ],
        },
      ],
    }

    const mockCalls: { total: number; offset: number; limit: number; items: AiCallLogItem[] } = {
      total: 2,
      offset: 0,
      limit: 30,
      items: [
        {
          id: '101',
          requestId: 'req-9988776655443322',
          occurredAt: '2026-12-10T09:01:00Z',
          day: '2026-12-10',
          tenantId: 't-1',
          subject: 'u-dawn',
          displayName: 'DAWNLEE',
          handle: '@idadawn',
          sessionId: 'sess-root-1',
          sessionTitle: '学习 DSH 框架并上手 Agent Runtime 与 Cordis',
          parentSessionId: null,
          turnNumber: 1,
          stepNumber: 1,
          agentRole: 'main',
          runMode: 'goal',
          runtimeHost: 'jx-sandbox',
          dshVersion: '0.2.2-rc.5',
          logicalModel: 'deepseek-reasoner',
          servedModel: 'deepseek-r1-0528',
          upstreamId: 'ds-prod',
          reasoningEffort: 'xhigh',
          fastMode: false,
          streaming: true,
          toolsCount: 24,
          promptTokens: 420_000,
          completionTokens: 18_000,
          cacheReadTokens: 240_000,
          cacheWriteTokens: 12_000,
          reasoningTokens: 9_000,
          totalTokens: 438_000,
          cacheHitPercent: 57.1,
          credits: 680,
          ttftMs: 780,
          decodeMs: 4200,
          durationMs: 4980,
          tokensPerSec: 4.3,
          retryCount: 0,
          httpStatus: 200,
          finishReason: 'tool_calls',
          errorCode: null,
        },
        {
          id: '102',
          requestId: 'req-rate-limited-429',
          occurredAt: '2026-12-10T09:15:00Z',
          day: '2026-12-10',
          tenantId: 't-1',
          subject: 'u-dawn',
          displayName: 'DAWNLEE',
          handle: '@idadawn',
          sessionId: 'sess-sub-2',
          sessionTitle: null,
          parentSessionId: 'sess-root-1',
          turnNumber: 2,
          stepNumber: 3,
          agentRole: 'subagent',
          runMode: 'goal',
          runtimeHost: 'jx-sandbox',
          dshVersion: '0.2.2-rc.5',
          logicalModel: 'deepseek-reasoner',
          servedModel: '',
          upstreamId: 'quota-gate',
          reasoningEffort: 'high',
          fastMode: false,
          streaming: true,
          toolsCount: 12,
          promptTokens: 0,
          completionTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          totalTokens: 0,
          cacheHitPercent: 0,
          credits: 0,
          ttftMs: 0,
          decodeMs: 0,
          durationMs: 4,
          tokensPerSec: 0,
          retryCount: 1,
          httpStatus: 429,
          finishReason: 'rate_limited',
          errorCode: 'QUOTA_EXCEEDED',
        },
      ],
    }

    const navigate = vi.fn()
    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({ items: [{ tenantId: 't-1', code: 'hq', name: '总部空间', status: 'active', memberCount: 3, pendingApprovalCount: 0, createdAt: '2026-10-01T00:00:00Z' }] }),
      members: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      aiUsageAnalytics: vi.fn().mockResolvedValue(mockAnalytics),
      userCreditsLedger: vi.fn().mockResolvedValue(mockLedger),
      aiCallLogs: vi.fn().mockResolvedValue(mockCalls),
      sessionTrajectory: vi.fn().mockResolvedValue(mockTrajectory),
    }

    render(<AiUsageAnalytics route="ai-usage-analytics" navigate={navigate} onAccessError={vi.fn()} api={ops} />)
    await waitFor(() => expect(screen.getByRole('region', { name: '8 类上下文 Token 去向构成' })).toBeTruthy())

    // 验证 8 类上下文构成拆解与时间分配渲染
    expect(screen.getByText('工具调用与返回结果')).toBeTruthy()
    expect(screen.getByRole('region', { name: '端到端活跃时间分配' })).toBeTruthy()
    expect(screen.getAllByText('deepseek-reasoner').length).toBeGreaterThan(0)

    // 从全员明细表穿透进入「个人画像与积分历史」
    fireEvent.click(screen.getByLabelText('查看 DAWNLEE 的积分历史与画像'))
    await waitFor(() => expect(screen.getByRole('region', { name: '积分历史' })).toBeTruthy())

    // 验证积分历史正负项与日期标题渲染（含 +8,000 与 -3,986）
    expect(screen.getByText('-3,986')).toBeTruthy()
    expect(screen.getByText('-608')).toBeTruthy()
    expect(screen.getByText('+8,000')).toBeTruthy()
    expect(screen.getByText('11月19日')).toBeTruthy()

    // 切换积分收支筛选与搜索
    fireEvent.click(screen.getByText('任务消耗'))
    await waitFor(() =>
      expect(ops.userCreditsLedger).toHaveBeenCalledWith(
        'u-dawn',
        expect.objectContaining({ kind: 'consume' }),
        expect.any(AbortSignal),
      ),
    )

    // 点击会话行的「查看轨迹」按钮打开 4 页签轨迹检查器
    fireEvent.click(screen.getAllByRole('button', { name: '查看轨迹' })[0]!)
    await waitFor(() => expect(screen.getByRole('region', { name: '步骤耗时水平概览条' })).toBeTruthy())
    expect(screen.getByText('mcp:github_search_code')).toBeTruthy()
    expect(screen.getByText(/失败 EXIT_1/)).toBeTruthy()

    // 切换轨迹弹窗子页签：上下文演变 -> 多智能体编队 -> 文件与命令活动
    fireEvent.click(screen.getByText('上下文演变（Context）'))
    expect(screen.getByText('加载技能: cordis-guide')).toBeTruthy()
    expect(screen.getByText('上下文自动压缩')).toBeTruthy()

    fireEvent.click(screen.getByText('多智能体编队（Fleet）'))
    expect(screen.getByText('子智能体：扫描 Cordis 插件生命周期源码')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '切换查看该智能体轨迹' }))
    await waitFor(() =>
      expect(ops.sessionTrajectory).toHaveBeenCalledWith('sess-sub-2', expect.anything(), expect.any(AbortSignal)),
    )

    fireEvent.click(screen.getByText('文件与命令活动'))
    expect(screen.getByText('plugins/telemetry-reporter/src/host/collector.ts')).toBeTruthy()
    expect(screen.getByText('pnpm test')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('关闭'))

    // 切换到「详细调用日志」页签，验证 200 / 429 状态与多条件过滤
    fireEvent.click(screen.getByText('详细调用日志'))
    await waitFor(() => expect(screen.getByText('429 限流')).toBeTruthy())
    expect(screen.getByText('200 (tool_calls)')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('搜索调用记录'), { target: { value: 'req-9988' } })
    pickOption('状态', '429 额度/速率拦截')
    pickOption('智能体角色', '子智能体（subagent）')
    pickOption('慢首字过滤', 'TTFT ≥ 1,000 ms')
    await waitFor(() =>
      expect(ops.aiCallLogs).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'rate_limited',
          agentRole: 'subagent',
          minTtftMs: 1000,
          q: 'req-9988',
        }),
        expect.any(AbortSignal),
      ),
    )

    // 验证顶部交叉跳转按钮
    fireEvent.click(screen.getByText('查看数据报表'))
    expect(navigate).toHaveBeenCalledWith('data-reports')
    fireEvent.click(screen.getByText('额度档位管理'))
    expect(navigate).toHaveBeenCalledWith('usage-quotas')
  })

  it('DshRuntime 支持配置会话轨迹遥测隐私等级，UsageQuotas 支持快捷跳转到数据报表与 AI 用量分析', async () => {
    let savedRuntime: unknown = null
    const mockRuntime: DshRuntimeView = {
      scopeKey: 'platform',
      tenantId: null,
      inheritedFromPlatform: false,
      revision: 1,
      updatedAt: '2026-12-11T08:00:00Z',
      patchYaml: '- id: jx-telemetry-reporter\n  disabled: false\n',
      policy: {
        defaultVersion: '0.2.2-rc.5',
        minCompatibleVersion: '0.2.2-rc.5',
        canaryVersion: null,
        canaryTenants: [],
        canarySubjects: [],
        telemetryPrivacyLevel: 'L1',
        releases: [
          {
            version: '0.2.2-rc.5',
            channel: 'stable-rc',
            status: 'active',
            sandboxTemplate: 'jx-sandbox-workstation-dsh-0-2-2-rc5',
            sandboxImage: 'jx-sandbox:workstation-dsh-0.2.2-rc.5',
            desktopDownloadUrl: null,
            desktopSha256: null,
            releaseNotes: '稳定版',
            publishedAt: '2026-12-10',
          },
        ],
        sandbox: {
          mode: 'embedded_workstation',
          dshPort: 3180,
          desktopVerifyPort: 6081,
          idlePauseMinutes: 30,
          maxInstances: 200,
          disableUserPluginInstall: true,
        },
        plugins: [
          {
            id: 'jx-telemetry-reporter',
            packageName: '@jx/telemetry-reporter',
            displayName: '会话遥测与用量归因上报',
            category: 'insights',
            summary: '零外联遥测上报',
            entryPath: '../node_modules/@jx/telemetry-reporter/lib/index.js',
            preseededInDistribution: true,
            mandatory: false,
            defaultEnabled: true,
            locked: true,
            defaultConfig: { privacyLevel: 'L1' },
          },
        ],
      },
    }

    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({ items: [] }),
      dshRuntime: vi.fn().mockResolvedValue(mockRuntime),
      saveDshRuntime: vi.fn(async input => { savedRuntime = input }),
      usageOverview: vi.fn().mockResolvedValue({
        windowDays: 30, cutoffDay: '2026-11-12', today: '2026-12-11',
        summary: {
          totalTokens: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, totalCredits: 0,
          totalRequests: 0, activeUsers: 0, registeredUsers: 0, peakDailyTokens: 0, peakDay: null,
          maxTaskDurationMs: 0, fastModePercent: 0, topReasoningEffort: 'none', topReasoningPercent: 0,
        },
        dailySeries: [], models: [], efforts: [], users: [],
      }),
      quotas: vi.fn().mockResolvedValue({
        policy: { scopeKey: 'platform', tenantId: null, defaultTierId: 'standard', enforceQuota: true, revision: 1 },
        tiers: [], assignments: [],
      }),
    }

    render(<DshRuntime route="dsh-runtime" navigate={vi.fn()} onAccessError={vi.fn()} api={ops} />)
    await waitFor(() => expect(screen.getAllByText('0.2.2-rc.5').length).toBeGreaterThan(0))
    fireEvent.click(screen.getByText('默认启用插件（免用户配置）'))
    await waitFor(() => expect(screen.getByLabelText('会话轨迹遥测隐私等级')).toBeTruthy())
    fireEvent.change(screen.getByLabelText('会话轨迹遥测隐私等级'), { target: { value: 'L2' } })
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(1))
    expect((savedRuntime as { telemetryPrivacyLevel: string }).telemetryPrivacyLevel).toBe('L2')

    cleanup()
    const nav = vi.fn()
    render(<UsageQuotas route="usage-quotas" navigate={nav} onAccessError={vi.fn()} api={ops} />)
    await waitFor(() => expect(screen.getByText('数据报表')).toBeTruthy())
    fireEvent.click(screen.getByText('数据报表'))
    expect(nav).toHaveBeenCalledWith('data-reports')
    fireEvent.click(screen.getByText('AI 用量分析'))
    expect(nav).toHaveBeenCalledWith('ai-usage-analytics')
  })
})
