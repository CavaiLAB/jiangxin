// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApi, type DshRuntimeView, type OperationsApi, type QuotasOverview, type UsageOverview, type UserUsageProfile } from '../src/api'
import { currentRoute, routePath } from '../src/console-route'
import { DshRuntime } from '../src/pages/DshRuntime'
import { formatCredits, formatDurationCn, formatTokensCn, UsageQuotas } from '../src/pages/UsageQuotas'

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/admin/')
})

describe('DSH 运行时与插件、用量与额度档位工作台', () => {
  it('路由与单位格式化准确处理亿/万 Token、积分与小时分钟', () => {
    expect(formatTokensCn(40_760_000_000)).toBe('407.6亿')
    expect(formatTokensCn(1_260_000_000)).toBe('12.6亿')
    expect(formatTokensCn(50_000_000)).toBe('5000万')
    expect(formatTokensCn(820)).toBe('820')
    expect(formatTokensCn(null)).toBe('无限制')
    expect(formatCredits(5000)).toContain('5,000')
    expect(formatCredits(null)).toBe('无限制')
    expect(formatDurationCn(43_140_000)).toBe('11 小时 59 分')
    expect(formatDurationCn(125_000)).toBe('2 分 5 秒')
    expect(formatDurationCn(9_000)).toBe('9 秒')
    expect(formatDurationCn(0)).toBe('0 秒')

    expect(routePath('dsh-runtime')).toBe('/admin/?section=dsh-runtime')
    expect(routePath('usage-quotas')).toBe('/admin/?section=usage-quotas')
    history.replaceState(null, '', '/admin/?section=dsh-runtime')
    expect(currentRoute()).toBe('dsh-runtime')
    history.replaceState(null, '', '/admin/?section=usage-quotas')
    expect(currentRoute()).toBe('usage-quotas')
  })

  it('api.ts 对接模型网关的额度档位、用量大盘与 DSH 运行时策略接口', async () => {
    const calls: { url: string; method: string }[] = []
    const send = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ url, method })
      if (url === '/auth/csrf') return new Response(JSON.stringify({ headerName: 'X-CSRF', token: 'tok' }), { status: 200 })
      if (method !== 'GET') return new Response(null, { status: 204 })
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    })
    const api = createApi(send as unknown as typeof fetch)
    const ops = api.operations!
    await ops.quotas!('tenant-1')
    await ops.saveQuotaTier!({
      id: 'pro-max', name: '高阶档', period: 'monthly', tokenLimit: 100_000_000, creditLimit: 9000,
      alertPercent: 85, maxReasoningEffort: null, isDefault: false, sortOrder: 35, revision: 0,
    })
    await ops.saveQuotaTier!({
      id: 'pro-max', name: '高阶档', period: 'monthly', tokenLimit: 100_000_000, creditLimit: 9000,
      alertPercent: 85, maxReasoningEffort: null, isDefault: false, sortOrder: 35, revision: 1,
    }, 'pro-max')
    await ops.deleteQuotaTier!('pro-max', 2)
    await ops.saveQuotaPolicy!({ tenantId: null, defaultTierId: 'standard', enforceQuota: true, revision: 0 })
    await ops.saveUserQuota!('dawn', {
      tenantId: 'tenant-1', tierId: 'pro-max', bonusTokens: 10000, bonusCredits: 10,
      customTokenLimit: null, customCreditLimit: null, suspended: false, resetCycle: true, revision: 0,
    })
    await ops.usageOverview!({ tenantId: 'tenant-1', days: 30 })
    await ops.userUsageProfile!('dawn', { tenantId: 'tenant-1', year: 2026 })
    await ops.dshRuntime!()

    expect(calls.some(c => c.url === '/api/model-gateway/quotas?tenantId=tenant-1')).toBe(true)
    expect(calls.some(c => c.url === '/api/model-gateway/quotas/tiers' && c.method === 'POST')).toBe(true)
    expect(calls.some(c => c.url === '/api/model-gateway/quotas/tiers/pro-max' && c.method === 'PUT')).toBe(true)
    expect(calls.some(c => c.url === '/api/model-gateway/quotas/tiers/pro-max' && c.method === 'DELETE')).toBe(true)
    expect(calls.some(c => c.url === '/api/model-gateway/quotas/users/dawn' && c.method === 'PUT')).toBe(true)
    expect(calls.some(c => c.url.startsWith('/api/model-gateway/usage/overview'))).toBe(true)
    expect(calls.some(c => c.url.startsWith('/api/model-gateway/usage/users/dawn'))).toBe(true)
    expect(calls.some(c => c.url === '/api/model-gateway/dsh-runtime')).toBe(true)
  })

  it('DSH 运行时与插件页面支持版本灰度提升、默认插件免配置启停与 Jx-Sandbox 补丁预览', async () => {
    let savedDoc: unknown = null
    const mockRuntime: DshRuntimeView = {
      scopeKey: 'platform',
      tenantId: null,
      inheritedFromPlatform: false,
      revision: 3,
      updatedAt: '2026-12-10T12:00:00Z',
      patchYaml: '- id: jx-user-profile\n  disabled: false\n',
      policy: {
        defaultVersion: '0.2.2-rc.5',
        minCompatibleVersion: '0.2.2-rc.5',
        canaryVersion: '0.2.3-rc.1',
        canaryTenants: [],
        canarySubjects: ['dawn'],
        releases: [
          {
            version: '0.2.2-rc.5',
            channel: 'stable-rc',
            status: 'active',
            sandboxTemplate: 'jx-sandbox-workstation-dsh-0-2-2-rc5',
            sandboxImage: 'jx-sandbox:workstation-dsh-0.2.2-rc.5',
            desktopDownloadUrl: null,
            desktopSha256: null,
            releaseNotes: '当前稳定版',
            publishedAt: '2026-12-10',
          },
          {
            version: '0.2.3-rc.1',
            channel: 'canary-rc',
            status: 'canary',
            sandboxTemplate: 'jx-sandbox-workstation-dsh-0-2-3-rc1',
            sandboxImage: 'jx-sandbox:workstation-dsh-0.2.3-rc.1',
            desktopDownloadUrl: null,
            desktopSha256: null,
            releaseNotes: '灰度候选版',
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
            id: 'jx-brand-theme',
            packageName: '@jx/brand-theme',
            displayName: '匠心品牌主题',
            category: 'core',
            summary: '品牌主题',
            entryPath: '../node_modules/@jx/brand-theme/lib/index.js',
            preseededInDistribution: true,
            mandatory: true,
            defaultEnabled: true,
            locked: true,
            defaultConfig: null,
          },
          {
            id: 'jx-user-profile',
            packageName: '@jx/user-profile',
            displayName: '个人资料与生涯洞察',
            category: 'profile',
            summary: '个人资料展示',
            entryPath: '../node_modules/@jx/user-profile/lib/index.js',
            preseededInDistribution: true,
            mandatory: false,
            defaultEnabled: true,
            locked: true,
            defaultConfig: { visibilityDefault: 'private' },
          },
        ],
      },
    }

    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({ items: [{ tenantId: 't-1', code: 'hq', name: '总部空间', status: 'active' }] }),
      dshRuntime: vi.fn().mockResolvedValue(mockRuntime),
      saveDshRuntime: vi.fn(async input => { savedDoc = input }),
    }

    render(<DshRuntime route="dsh-runtime" navigate={vi.fn()} onAccessError={vi.fn()} api={ops} />)
    await waitFor(() => expect(screen.getAllByText('0.2.3-rc.1').length).toBeGreaterThan(0))

    // 一键提升灰度版为默认版
    fireEvent.click(screen.getByText('提升灰度版为默认版'))
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(1))
    expect((savedDoc as { defaultVersion: string }).defaultVersion).toBe('0.2.3-rc.1')

    // 切到默认启用插件页签并切换个人资料开关 + 登记预置插件
    fireEvent.click(screen.getByText('默认启用插件（免用户配置）'))
    await waitFor(() => expect(screen.getByText('个人资料与生涯洞察')).toBeTruthy())
    fireEvent.click(screen.getByRole('switch', { name: '默认启用 个人资料与生涯洞察' }))
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByText('登记预置插件'))
    fireEvent.change(screen.getByDisplayValue('jx-'), { target: { value: 'jx-team-radar' } })
    fireEvent.change(screen.getByDisplayValue('@jx/'), { target: { value: '@jx/team-radar' } })
    fireEvent.change(screen.getByLabelText('显示名称'), { target: { value: '团队效能雷达' } })
    fireEvent.change(screen.getByPlaceholderText('../node_modules/@jx/example/lib/index.js'), { target: { value: '../node_modules/@jx/team-radar/lib/index.js' } })
    fireEvent.change(screen.getByPlaceholderText(/visibilityDefault/), { target: { value: '{"autoOpen": true}' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(3))

    // 切到版本页签登记新版本与配置灰度策略
    fireEvent.click(screen.getByText('版本矩阵与灰度升级'))
    fireEvent.click(screen.getByText('登记 DSH 版本'))
    fireEvent.change(screen.getByPlaceholderText('如 0.2.3-rc.1'), { target: { value: '0.2.4-rc.1' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(4))

    fireEvent.click(screen.getByText('配置升级与灰度策略'))
    fireEvent.change(screen.getByPlaceholderText('如 dawn, alice'), { target: { value: 'dawn, bob' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(5))

    // 切到 Jx-Sandbox 装配与补丁预览页签并编辑沙箱参数
    fireEvent.click(screen.getByText('Jx-Sandbox 装配与补丁预览'))
    expect(screen.getByLabelText('生成的 Cordis 补丁预览').textContent).toContain('jx-user-profile')
    fireEvent.click(screen.getByText('编辑 Jx-Sandbox 装配参数'))
    fireEvent.change(screen.getByLabelText('空闲自动暂停时长（分钟）'), { target: { value: '45' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(ops.saveDshRuntime).toHaveBeenCalledTimes(6))
  })

  it('用量与额度档位页面支持全员与每个人统计、个人全年热力图画像穿透及新建档位', async () => {
    const mockUsage: UsageOverview = {
      windowDays: 30,
      cutoffDay: '2026-11-11',
      today: '2026-12-10',
      summary: {
        totalTokens: 40_760_000_000,
        promptTokens: 30_000_000_000,
        completionTokens: 10_760_000_000,
        cachedTokens: 12_000_000_000,
        totalCredits: 18520.5,
        totalRequests: 2450,
        activeUsers: 12,
        registeredUsers: 15,
        peakDailyTokens: 1_260_000_000,
        peakDay: '2026-12-08',
        maxTaskDurationMs: 43_140_000,
        fastModePercent: 28,
        topReasoningEffort: 'xhigh',
        topReasoningPercent: 54,
      },
      dailySeries: [{ day: '2026-12-10', tokens: 1_260_000_000, credits: 520, requests: 110, activeUsers: 8 }],
      models: [{ model: 'deepseek-reasoner', requests: 1800, tokens: 35_000_000_000, credits: 16000 }],
      efforts: [{ effort: 'xhigh', requests: 1323, percent: 54 }],
      users: [
        {
          tenantId: 't-1',
          subject: 'u-dawn',
          displayName: 'DAWNLEE',
          handle: '@idadawn',
          tierId: 'pro',
          tierName: '专业研发档',
          period: 'monthly',
          totalTokens: 40_760_000_000,
          totalCredits: 18520.5,
          requests: 2100,
          cycleTokens: 210_000_000,
          cycleCredits: 18000,
          tokenLimit: 300_000_000,
          creditLimit: 30000,
          bonusTokens: 0,
          bonusCredits: 0,
          customTokenLimit: null,
          customCreditLimit: null,
          tokenUsagePercent: 70,
          creditUsagePercent: 60,
          peakDailyTokens: 1_260_000_000,
          longestTaskDurationMs: 43_140_000,
          longestStreakDays: 37,
          currentStreakDays: 37,
          suspended: false,
          alertTriggered: false,
          lastActiveDay: '2026-12-10',
          quotaRevision: 1,
        },
      ],
    }

    const mockQuotas: QuotasOverview = {
      policy: { scopeKey: 'platform', tenantId: null, defaultTierId: 'standard', enforceQuota: true, revision: 1 },
      tiers: [
        {
          id: 'standard', name: '标准协作档', description: '默认档', period: 'monthly',
          tokenLimit: 50_000_000, creditLimit: 5000, alertPercent: 80, maxReasoningEffort: null,
          isDefault: true, isBuiltin: true, sortOrder: 20, revision: 1,
        },
        {
          id: 'pro', name: '专业研发档', description: '专业档', period: 'monthly',
          tokenLimit: 300_000_000, creditLimit: 30000, alertPercent: 85, maxReasoningEffort: null,
          isDefault: false, isBuiltin: true, sortOrder: 30, revision: 1,
        },
      ],
      assignments: [
        {
          tenantId: 't-1', subject: 'u-dawn', displayName: 'DAWNLEE', handle: '@idadawn',
          tierId: 'pro', bonusTokens: 10_000_000, bonusCredits: 500, customTokenLimit: null, customCreditLimit: null,
          suspended: false, note: '核心研发', cycleResetAt: null, revision: 1, updatedAt: '2026-12-10T10:00:00Z',
        },
      ],
    }

    const mockProfile: UserUsageProfile = {
      subject: 'u-dawn',
      tenantId: 't-1',
      displayName: 'DAWNLEE',
      handle: '@idadawn',
      year: 2026,
      availableYears: [2026],
      today: '2026-12-10',
      stats: {
        cumulativeTokens: 40_760_000_000,
        cumulativeCredits: 18520.5,
        peakDailyTokens: 1_260_000_000,
        peakDay: '2026-12-08',
        longestTaskDurationMs: 43_140_000,
        longestStreakDays: 37,
        currentStreakDays: 37,
        totalRequests: 2100,
        fastModeRequests: 588,
        fastModePercent: 28,
        topReasoningEffort: 'xhigh',
        topReasoningPercent: 54,
      },
      quota: {
        tierId: 'pro', tierName: '专业研发档', period: 'monthly', enforceQuota: true, cycleStartDay: '2026-12-01',
        usedTokens: 210_000_000, tokenLimit: 300_000_000, remainingTokens: 90_000_000, bonusTokens: 0,
        usedCredits: 18000, creditLimit: 30000, remainingCredits: 12000, bonusCredits: 0, alertPercent: 85,
        suspended: false, revision: 1,
      },
      heatmapDays: [{ day: '2026-12-08', tokens: 1_260_000_000, credits: 500, requests: 90 }],
      efforts: [{ effort: 'xhigh', requests: 1134, percent: 54 }],
      models: [{ model: 'deepseek-reasoner', requests: 1800, tokens: 35_000_000_000, credits: 16000 }],
    }

    const ops: Partial<OperationsApi> = {
      spaces: vi.fn().mockResolvedValue({ items: [{ tenantId: 't-1', code: 'hq', name: '总部空间', status: 'active' }] }),
      members: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      usageOverview: vi.fn().mockResolvedValue(mockUsage),
      quotas: vi.fn().mockResolvedValue(mockQuotas),
      userUsageProfile: vi.fn().mockResolvedValue(mockProfile),
      saveQuotaTier: vi.fn().mockResolvedValue(undefined),
      saveQuotaPolicy: vi.fn().mockResolvedValue(undefined),
      saveUserQuota: vi.fn().mockResolvedValue(undefined),
    }

    render(<UsageQuotas route="usage-quotas" navigate={vi.fn()} onAccessError={vi.fn()} api={ops} />)
    await waitFor(() => expect(screen.getAllByText('407.6亿').length).toBeGreaterThan(0))
    expect(screen.getByText('DAWNLEE')).toBeTruthy()

    // 打开个人画像穿透弹窗，检查全年热力图与连续活跃天数
    fireEvent.click(screen.getByLabelText('查看 DAWNLEE 的个人画像'))
    await waitFor(() => expect(screen.getByLabelText('2026 年全年 Token 活跃圆点热力图')).toBeTruthy())
    expect(screen.getByText('37 天')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('关闭'))

    // 切到额度档位管理并新建一个档位、修改默认档位策略
    fireEvent.click(screen.getByText('额度档位管理'))
    fireEvent.change(screen.getByLabelText('缺省额度档位'), { target: { value: 'pro' } })
    await waitFor(() => expect(ops.saveQuotaPolicy).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByText('新建额度档位'))
    fireEvent.change(screen.getByPlaceholderText('如 team-plus'), { target: { value: 'vip-team' } })
    fireEvent.change(screen.getByPlaceholderText('如 团队进阶档'), { target: { value: '核心攻关档' } })
    fireEvent.change(screen.getByPlaceholderText('例如 5000 表示 5,000万 Token'), { target: { value: '8000' } })
    fireEvent.change(screen.getByPlaceholderText('例如 5000'), { target: { value: '8000' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(ops.saveQuotaTier).toHaveBeenCalledTimes(1))

    // 切到成员档位分配与调额，新增分配
    fireEvent.click(screen.getByText('成员档位分配与调额'))
    fireEvent.click(screen.getByText('给成员分配档位与额度'))
    fireEvent.change(screen.getByLabelText('成员唯一标识（Subject）'), { target: { value: 'u-bob' } })
    fireEvent.change(screen.getByLabelText('所属企业空间 ID'), { target: { value: 't-1' } })
    fireEvent.change(screen.getByPlaceholderText('如 DAWNLEE'), { target: { value: 'BOB' } })
    fireEvent.click(screen.getByText('保存'))
    await waitFor(() => expect(ops.saveUserQuota).toHaveBeenCalledTimes(1))
  })
})
