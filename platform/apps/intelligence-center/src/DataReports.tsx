import { useMemo, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Activity, ArrowRight, Bot, Boxes, Download, Layers, MessageSquareText,
  Puzzle, RefreshCw, Search, TerminalSquare, UsersRound, Wrench,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  DataReportsMemberRow,
  DataReportsOverview,
  Member,
  OperationsApi,
  Organization,
} from '@jx/console-workbench'
import {
  Badge, QuerySelect, ReadStatus, Segments, SpacePicker, Table,
  useRead, useSpace, Workspace,
} from '@jx/console-workbench'
import { AnalyticsTimeBar, QuotaWatermarkCell, Sparkline } from './AnalyticsWidgets'
import { SessionTrajectoryModal } from './AiUsageAnalytics'
import { formatCredits, formatTokensCn } from './UsageQuotas'

const viewTabs = [
  { id: 'overview', label: '数据概览' },
  { id: 'employees', label: '员工与部门详情' },
  { id: 'plugins', label: '插件生态详情' },
  { id: 'mcp-skills', label: 'MCP 与技能详情' },
  { id: 'sandbox', label: '工作区与沙箱详情' },
] as const

const dayOptions = [
  { id: '1', label: '今日' },
  { id: '7', label: '近 7 天' },
  { id: '30', label: '近 30 天' },
  { id: '90', label: '近 90 天' },
] as const

const RUNTIME_HOST_OPTIONS = [
  { id: 'desktop', name: '桌面客户端（Desktop）' },
  { id: 'jx-sandbox', name: '云端沙箱（Jx-Sandbox）' },
]

const employeeStateFilterOptions = [
  { id: 'all', label: '全部员工' },
  { id: 'active', label: '周期内活跃' },
  { id: 'inactive', label: '已激活未活跃' },
  { id: 'unactivated', label: '尚未激活' },
] as const

function collectDescendantOrgIds(orgs: Organization[], rootId: string): Set<string> {
  const result = new Set<string>([rootId])
  let added = true
  while (added) {
    added = false
    for (const o of orgs) {
      if (o.parentId && result.has(o.parentId) && !result.has(o.id)) {
        result.add(o.id)
        added = true
      }
    }
  }
  return result
}

function MetricTile({
  label,
  tip,
  value,
  sub,
  sparkValues,
  sparkColor = '#2563eb',
}: {
  label: string
  tip: string
  value: string | number
  sub?: string
  sparkValues?: readonly number[]
  sparkColor?: string
}) {
  return (
    <div className="jx-report-metric-tile">
      <span className="jx-report-metric-label">
        <span>{label}</span>
        <span className="jx-report-help-dot" title={tip} aria-label={`${label}统计口径`}>?</span>
      </span>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '8px' }}>
        <strong className="jx-report-metric-value">{value}</strong>
        {sparkValues && sparkValues.length > 0 && (
          <Sparkline values={sparkValues} color={sparkColor} width={68} height={22} />
        )}
      </div>
      {sub && <span className="jx-report-metric-sub">{sub}</span>}
    </div>
  )
}

export function DataReports({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const [view, setView] = useState<typeof viewTabs[number]['id']>('overview')
  const [days, setDays] = useState<'1' | '7' | '30' | '90'>('30')
  const [cutoffDate, setCutoffDate] = useState<string>('')
  const [orgFilter, setOrgFilter] = useState<string>('')
  const [versionFilter, setVersionFilter] = useState<string>('')
  const [hostFilter, setHostFilter] = useState<string>('')
  const [tierFilter, setTierFilter] = useState<string>('')
  const [empStateFilter, setEmpStateFilter] = useState<'all' | 'active' | 'inactive' | 'unactivated'>('all')
  const [search, setSearch] = useState('')
  const [inspectingSessionId, setInspectingSessionId] = useState<string | null>(null)

  const tenant = space.tenant || undefined

  const orgDirState = useRead(
    tenant ? `reports-orgs:${tenant}` : '',
    signal => tenant ? api.organizationDirectory?.(tenant, signal) : undefined,
    onAccessError,
  )

  const membersState = useRead(
    tenant ? `reports-members:${tenant}` : '',
    signal => tenant ? api.members?.(tenant, { limit: 500 }, signal) : undefined,
    onAccessError,
  )

  const marketplaceState = useRead(
    `reports-market:${tenant ?? 'platform'}`,
    signal => api.marketplace?.(tenant, signal),
    onAccessError,
  )

  const orgs = orgDirState.data?.organizations ?? []
  const rosterMembers = membersState.data?.items ?? []

  // 按所选部门过滤名册员工（包含子部门）
  const filteredRoster = useMemo(() => {
    if (!orgFilter || orgs.length === 0) return rosterMembers
    const subtree = collectDescendantOrgIds(orgs, orgFilter)
    return rosterMembers.filter(m => m.primaryOrgId && subtree.has(m.primaryOrgId))
  }, [orgFilter, orgs, rosterMembers])

  const subjectsCsv = useMemo(() => {
    if (!orgFilter || rosterMembers.length === 0) return undefined
    if (filteredRoster.length === 0) return '__none__'
    return filteredRoster.map(m => m.personId).join(',')
  }, [orgFilter, rosterMembers.length, filteredRoster])

  const reportState = useRead<DataReportsOverview>(
    `data-reports:${tenant ?? 'all'}:${days}:${cutoffDate}:${versionFilter}:${hostFilter}:${tierFilter}:${subjectsCsv ?? 'all'}`,
    signal => api.dataReportsOverview?.({
      tenantId: tenant,
      days: Number(days),
      to: cutoffDate || undefined,
      dshVersion: versionFilter || undefined,
      runtimeHost: hostFilter || undefined,
      tierId: tierFilter || undefined,
      subjects: subjectsCsv,
    }, signal),
    onAccessError,
  )

  const report = reportState.data
  // 切换筛选条件时报表会重新加载，筛选项沿用上一次的可选值，避免下拉框在加载期间变空。
  const lastFilterOptions = useRef<DataReportsOverview['filterOptions'] | null>(null)
  if (report) lastFilterOptions.current = report.filterOptions
  const filterOptions = report?.filterOptions ?? lastFilterOptions.current

  const reportMemberMap = useMemo(() => {
    const map = new Map<string, DataReportsMemberRow>()
    for (const row of report?.members ?? []) {
      map.set(row.subject, row)
    }
    return map
  }, [report?.members])

  // 合并组织名册与网关活跃数据：确保名册内未激活员工也完整计入总人数与部门对比
  const unifiedEmployees = useMemo(() => {
    const seen = new Set<string>()
    const list: {
      subject: string
      displayName: string
      handle: string
      orgId: string | null
      orgName: string
      positionName: string
      tierName: string
      activated: boolean
      activeInWindow: boolean
      activeDays: number
      avgDailyMinutes: number
      sessionsCount: number
      turnsCount: number
      pluginCallsCount: number
      mcpCallsCount: number
      skillLoadsCount: number
      totalTokens: number
      totalCredits: number
      usedCycleCredits?: number
      cycleCreditLimit?: number | null
      dailySparkline?: number[]
      dshVersion: string
      runtimeHost: string
      lastActiveDay: string | null
    }[] = []

    const sourceRoster = orgFilter ? filteredRoster : rosterMembers
    for (const m of sourceRoster) {
      seen.add(m.personId)
      const r = reportMemberMap.get(m.personId)
      list.push({
        subject: m.personId,
        displayName: r?.displayName || m.displayName || m.account,
        handle: r?.handle || (m.email ? `@${m.email.split('@')[0]}` : `@${m.account}`),
        orgId: m.primaryOrgId,
        orgName: m.primaryOrgName || '未分配部门',
        positionName: m.primaryPositionName || '—',
        tierName: r?.tierName || '默认档位',
        activated: r?.activated ?? false,
        activeInWindow: r?.activeInWindow ?? false,
        activeDays: r?.activeDays ?? 0,
        avgDailyMinutes: r?.avgDailyMinutes ?? 0,
        sessionsCount: r?.sessionsCount ?? 0,
        turnsCount: r?.turnsCount ?? 0,
        pluginCallsCount: r?.pluginCallsCount ?? 0,
        mcpCallsCount: r?.mcpCallsCount ?? 0,
        skillLoadsCount: r?.skillLoadsCount ?? 0,
        totalTokens: r?.totalTokens ?? 0,
        totalCredits: r?.totalCredits ?? 0,
        usedCycleCredits: r?.usedCycleCredits,
        cycleCreditLimit: r?.cycleCreditLimit,
        dailySparkline: r?.dailySparkline,
        dshVersion: r?.dshVersion || '—',
        runtimeHost: r?.runtimeHost || '—',
        lastActiveDay: r?.lastActiveDay ?? null,
      })
    }

    if (!orgFilter) {
      for (const r of report?.members ?? []) {
        if (seen.has(r.subject)) continue
        list.push({
          subject: r.subject,
          displayName: r.displayName || r.subject,
          handle: r.handle || '',
          orgId: null,
          orgName: '平台成员',
          positionName: '—',
          tierName: r.tierName,
          activated: r.activated,
          activeInWindow: r.activeInWindow,
          activeDays: r.activeDays,
          avgDailyMinutes: r.avgDailyMinutes,
          sessionsCount: r.sessionsCount,
          turnsCount: r.turnsCount,
          pluginCallsCount: r.pluginCallsCount,
          mcpCallsCount: r.mcpCallsCount,
          skillLoadsCount: r.skillLoadsCount,
          totalTokens: r.totalTokens,
          totalCredits: r.totalCredits,
          usedCycleCredits: r.usedCycleCredits,
          cycleCreditLimit: r.cycleCreditLimit,
          dailySparkline: r.dailySparkline,
          dshVersion: r.dshVersion,
          runtimeHost: r.runtimeHost,
          lastActiveDay: r.lastActiveDay,
        })
      }
    }

    return list
  }, [orgFilter, filteredRoster, rosterMembers, reportMemberMap, report?.members])

  // 计算员工总览真实口径（结合组织名册总人数）
  const totalHeadcount = unifiedEmployees.length || (report?.employeeMetrics.registeredUsers ?? 0)
  const activatedHeadcount = unifiedEmployees.length > 0
    ? unifiedEmployees.filter(e => e.activated).length
    : (report?.employeeMetrics.activatedUsers ?? 0)
  const activeHeadcount = unifiedEmployees.length > 0
    ? unifiedEmployees.filter(e => e.activeInWindow).length
    : (report?.employeeMetrics.activeUsers ?? 0)
  const activationRate = totalHeadcount > 0 ? Math.round((activatedHeadcount * 1000) / totalHeadcount) / 10 : 0
  const activeRate = totalHeadcount > 0 ? Math.round((activeHeadcount * 1000) / totalHeadcount) / 10 : 0

  // 部门横向对比表
  const departmentComparison = useMemo(() => {
    if (orgs.length === 0) return []
    return orgs
      .slice()
      .sort((a, b) => a.depth - b.depth || a.sortOrder - b.sortOrder)
      .map(org => {
        const subtree = collectDescendantOrgIds(orgs, org.id)
        const deptMembers = rosterMembers.filter((m: Member) => m.primaryOrgId && subtree.has(m.primaryOrgId))
        const deptHeadcount = deptMembers.length
        let deptActivated = 0
        let deptActive = 0
        let sumMinutes = 0
        let sumTurns = 0
        let sumTools = 0
        let sumTokens = 0
        let sumCredits = 0
        for (const m of deptMembers) {
          const r = reportMemberMap.get(m.personId)
          if (!r) continue
          if (r.activated) deptActivated++
          if (r.activeInWindow) deptActive++
          sumMinutes += r.avgDailyMinutes
          sumTurns += r.turnsCount
          sumTools += r.toolCallsCount
          sumTokens += r.totalTokens
          sumCredits += r.totalCredits
        }
        return {
          id: org.id,
          name: `${'　'.repeat(Math.max(0, org.depth))}${org.name}`,
          leaderName: org.leaderName || '—',
          headcount: deptHeadcount,
          activated: deptActivated,
          activationRate: deptHeadcount > 0 ? Math.round((deptActivated * 1000) / deptHeadcount) / 10 : 0,
          active: deptActive,
          activeRate: deptHeadcount > 0 ? Math.round((deptActive * 1000) / deptHeadcount) / 10 : 0,
          avgMinutes: deptActive > 0 ? Math.round((sumMinutes / deptActive) * 10) / 10 : 0,
          turns: sumTurns,
          tools: sumTools,
          tokens: sumTokens,
          credits: Math.round(sumCredits * 100) / 100,
        }
      })
  }, [orgs, rosterMembers, reportMemberMap])

  const qLower = search.trim().toLowerCase()
  const displayedEmployees = useMemo(() => {
    return unifiedEmployees.filter(e => {
      if (empStateFilter === 'active' && !e.activeInWindow) return false
      if (empStateFilter === 'inactive' && (!e.activated || e.activeInWindow)) return false
      if (empStateFilter === 'unactivated' && e.activated) return false
      if (qLower) {
        return [e.displayName, e.handle, e.subject, e.orgName, e.tierName].some(v => v.toLowerCase().includes(qLower))
      }
      return true
    })
  }, [unifiedEmployees, empStateFilter, qLower])

  function exportEmployeesCsv() {
    if (typeof document === 'undefined') return
    const header = ['成员ID', '姓名', '句柄', '所属部门', '岗位', '额度档位', '是否激活', '周期活跃天数', '日均时长(分)', '会话数', '对话轮次', '插件调用', 'MCP调用', '技能加载', '总Token', '总积分', 'DSH版本', '运行载体']
    const rows = displayedEmployees.map(e => [
      e.subject, e.displayName, e.handle, e.orgName, e.positionName, e.tierName,
      e.activated ? '已激活' : '未激活', String(e.activeDays), String(e.avgDailyMinutes),
      String(e.sessionsCount), String(e.turnsCount), String(e.pluginCallsCount),
      String(e.mcpCallsCount), String(e.skillLoadsCount), String(e.totalTokens),
      String(e.totalCredits), e.dshVersion, e.runtimeHost,
    ])
    const csv = '\uFEFF' + [header, ...rows]
      .map(line => line.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `data-reports-${report?.toDay || 'export'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const conv = report?.conversationMetrics
  const plug = report?.pluginMetrics
  const mcpSkill = report?.mcpAndSkillMetrics
  const wsSbx = report?.workspaceAndSandboxMetrics
  const marketCount = marketplaceState.data?.packages.length ?? 0

  const dailyTrend = report?.dailyTrend ?? []
  const trendActiveUsers = useMemo(() => dailyTrend.map(d => d.activeUsers), [dailyTrend])
  const trendActiveMinutes = useMemo(() => dailyTrend.map(d => d.activeMinutes), [dailyTrend])
  const trendTurns = useMemo(() => dailyTrend.map(d => d.turns), [dailyTrend])
  const trendPlugins = useMemo(() => dailyTrend.map(d => d.pluginCalls), [dailyTrend])
  const trendMcp = useMemo(() => dailyTrend.map(d => d.mcpCalls), [dailyTrend])
  const trendSkills = useMemo(() => dailyTrend.map(d => d.skillLoads), [dailyTrend])
  const trendTokens = useMemo(() => dailyTrend.map(d => d.tokens), [dailyTrend])

  const activeFacetCount = [orgFilter, versionFilter, hostFilter, tierFilter].filter(Boolean).length
  function resetReportFacets() {
    setOrgFilter('')
    setVersionFilter('')
    setHostFilter('')
    setTierFilter('')
  }

  return (
    <Workspace title="数据报表">
      <div className="jx-report-header">
        <div>
          <div className="jx-report-heading-bar">
            <h2>数据概览与多维运营报表</h2>
          </div>
          <p className="jx-report-asof">
            {report
              ? `统计区间 ${report.fromDay} 至 ${report.toDay} · 截止到 ${new Date(report.asOf).toLocaleString('zh-CN', { hour12: false })} 的最新数据`
              : '正在加载平台运营统计数据…'}
          </p>
        </div>
        <div className="jx-tools">
          <Button size="sm" variant="outline" onClick={exportEmployeesCsv} icon={<Download size={14} />}>
            导出员工报表 CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('ai-usage-analytics')} icon={<ArrowRight size={14} />}>
            AI 用量与轨迹深度分析
          </Button>
          <Button size="sm" variant="outline" onClick={reportState.refresh} icon={<RefreshCw size={14} />}>
            刷新
          </Button>
        </div>
      </div>

      <AnalyticsTimeBar
        windowOptions={dayOptions}
        windowDays={days}
        onWindowDaysChange={v => setDays(v as '1' | '7' | '30' | '90')}
        cutoffDate={cutoffDate}
        onCutoffDateChange={setCutoffDate}
        dateAriaLabel="报表截止日期"
      />

      <div className="jx-report-filters" role="region" aria-label="数据报表四维筛选栏">
        <SpacePicker items={space.items} tenant={space.tenant} change={id => { space.select(id); setOrgFilter('') }} disabled={space.locked} />
        {orgs.length > 0 && (
          <QuerySelect
            label="组织部门"
            ariaLabel="按组织部门筛选"
            value={orgFilter}
            change={setOrgFilter}
            empty={`全部组织（${rosterMembers.length} 人）`}
            items={orgs.slice().sort((a, b) => a.depth - b.depth || a.sortOrder - b.sortOrder).map(o => ({
              id: o.id,
              name: `${'　'.repeat(Math.max(0, o.depth))}${o.name}`,
            }))}
          />
        )}
        <QuerySelect
          label="产品版本"
          ariaLabel="全部产品版本"
          value={versionFilter}
          change={setVersionFilter}
          empty="全部产品版本"
          items={(filterOptions?.dshVersions ?? []).map(v => ({ id: v, name: `DSH ${v}` }))}
        />
        <QuerySelect
          label="运行载体"
          ariaLabel="全部运行载体"
          value={hostFilter}
          change={setHostFilter}
          empty="全部载体"
          items={RUNTIME_HOST_OPTIONS}
        />
        <QuerySelect
          label="额度档位"
          ariaLabel="全部额度档位"
          value={tierFilter}
          change={setTierFilter}
          empty="全部额度档位"
          items={(filterOptions?.tiers ?? []).map(t => ({ id: t.id, name: t.name }))}
        />
        {activeFacetCount > 0 && (
          <button type="button" className="jx-analytics-clear-btn" onClick={resetReportFacets}>
            清除维度筛选 ({activeFacetCount})
          </button>
        )}
      </div>

      <ReadStatus state={reportState} />

      <div className="jx-work-toolbar">
        <Segments label="数据报表分栏视图" options={viewTabs} value={view} change={setView} underline />
      </div>

      {view === 'overview' && (
        <div className="jx-report-sections">
          {/* 1. 员工维度 */}
          <section className="jx-report-domain" aria-label="员工统计概览">
            <div className="jx-report-domain-head">
              <span className="jx-report-domain-icon" data-tone="amber"><UsersRound size={15} /></span>
              <span className="jx-report-domain-title">员工</span>
              <button type="button" className="jx-report-detail-link" onClick={() => setView('employees')}>
                查看详情
              </button>
            </div>
            <div className="jx-report-cards-grid">
              <MetricTile
                label="总人数"
                tip="当前所选企业空间或部门下的组织名册成员总数（未建组织名册时取已登记额度与调用总人数）"
                value={totalHeadcount.toLocaleString('zh-CN')}
                sub={orgFilter ? '当前部门及子部门编制' : '全组织编制成员'}
              />
              <MetricTile
                label="激活人数"
                tip="历史累计至少登录并发起过一次智能体会话或模型调用的员工人数"
                value={activatedHeadcount.toLocaleString('zh-CN')}
                sub={`未激活 ${Math.max(0, totalHeadcount - activatedHeadcount)} 人`}
              />
              <MetricTile
                label="激活率"
                tip="激活人数 / 总人数"
                value={`${activationRate}%`}
              />
              <MetricTile
                label="活跃人数"
                tip="所选统计周期内产生过有效会话、模型调用或插件/工具执行的员工人数"
                value={activeHeadcount.toLocaleString('zh-CN')}
                sub={`DAU ${report?.employeeMetrics.dau ?? 0} · WAU ${report?.employeeMetrics.wau ?? 0} · MAU ${report?.employeeMetrics.mau ?? 0}`}
                sparkValues={trendActiveUsers}
                sparkColor="#d97706"
              />
              <MetricTile
                label="活跃率"
                tip="所选周期活跃人数 / 总人数"
                value={`${activeRate}%`}
                sub={`7 日留存率 ${report?.employeeMetrics.retention7dPercent ?? 0}%`}
              />
              <MetricTile
                label="每日人均使用时长（分钟）"
                tip="活跃员工在活跃自然日内的平均有效交互与智能体执行时长"
                value={report?.employeeMetrics.avgDailyActiveMinutes ?? 0}
                sparkValues={trendActiveMinutes}
                sparkColor="#0d9488"
              />
            </div>
          </section>

          {/* 2. 会话与智能体任务维度 */}
          <section className="jx-report-domain" aria-label="会话与智能体统计概览">
            <div className="jx-report-domain-head">
              <span className="jx-report-domain-icon" data-tone="teal"><MessageSquareText size={15} /></span>
              <span className="jx-report-domain-title">对话与智能体任务</span>
              <button type="button" className="jx-report-detail-link" onClick={() => navigate('ai-usage-analytics')}>
                查看详情
              </button>
            </div>
            <div className="jx-report-cards-grid">
              <MetricTile
                label="对话活跃人数"
                tip="周期内发起过模型对话的独立员工人数"
                value={(conv?.chatActiveUsers ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="发起长程/工具任务人数"
                tip="使用过工具调用、Plan 规划模式或 Goal 目标模式的员工人数"
                value={(conv?.taskInitiators ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="新建会话总数"
                tip="周期内创建的智能体会话总数"
                value={(conv?.sessionsCount ?? 0).toLocaleString('zh-CN')}
                sub={`总执行步骤 ${conv?.stepsCount ?? 0} 步`}
              />
              <MetricTile
                label="发送对话轮次数"
                tip="周期内完成的完整人机交互轮次（Turns）总和"
                value={(conv?.turnsCount ?? 0).toLocaleString('zh-CN')}
                sparkValues={trendTurns}
                sparkColor="#0d9488"
              />
              <MetricTile
                label="人均对话轮次数"
                tip="总对话轮次数 / 对话活跃人数"
                value={conv?.avgTurnsPerUser ?? 0}
              />
              <MetricTile
                label="多智能体编队（Fleet）"
                tip="派生了子智能体（Subagent）协同工作的父会话数量及派生子智能体总数"
                value={(conv?.fleetSessionsCount ?? 0).toLocaleString('zh-CN')}
                sub={`共派生 ${conv?.subagentsSpawned ?? 0} 个子智能体`}
              />
            </div>
          </section>

          {/* 3. 插件生态维度（整体 + 核心内置插件分项卡） */}
          <section className="jx-report-domain" aria-label="插件生态统计概览">
            <div className="jx-report-domain-head">
              <span className="jx-report-domain-icon" data-tone="blue"><Puzzle size={15} /></span>
              <span className="jx-report-domain-title">插件生态</span>
              <button type="button" className="jx-report-detail-link" onClick={() => setView('plugins')}>
                查看详情
              </button>
            </div>
            <div className="jx-report-cards-grid">
              <MetricTile
                label="插件活跃人数"
                tip="周期内启用或触发过插件能力的活跃员工人数"
                value={(plug?.pluginActiveUsers ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="已启用插件数"
                tip="平台默认下发启用及员工实际激活的独立插件数量"
                value={(plug?.distinctEnabledPlugins ?? 0).toLocaleString('zh-CN')}
                sub={marketCount > 0 ? `插件市场共上架 ${marketCount} 款` : '含后端锁定层默认下发插件'}
              />
              <MetricTile
                label="插件工具调用次数"
                tip="归属于插件扩展包的工具执行总次数"
                value={(plug?.totalPluginCalls ?? 0).toLocaleString('zh-CN')}
                sparkValues={trendPlugins}
                sparkColor="#2563eb"
              />
              <MetricTile
                label="人均插件调用次数"
                tip="插件工具调用总次数 / 插件活跃人数"
                value={plug?.avgPluginCallsPerUser ?? 0}
              />
              <MetricTile
                label="插件调用成功率"
                tip="未返回错误的插件工具调用占比"
                value={`${plug?.successRatePercent ?? 100}%`}
              />
            </div>
          </section>

          {/* 4. MCP 连接器与技能（Skills）维度 */}
          <section className="jx-report-domain" aria-label="MCP 与技能统计概览">
            <div className="jx-report-domain-head">
              <span className="jx-report-domain-icon" data-tone="purple"><Wrench size={15} /></span>
              <span className="jx-report-domain-title">MCP 服务与技能（Skills）</span>
              <button type="button" className="jx-report-detail-link" onClick={() => setView('mcp-skills')}>
                查看详情
              </button>
            </div>
            <div className="jx-report-cards-grid">
              <MetricTile
                label="MCP 活跃人数"
                tip="周期内通过 MCP 协议调用过企业外部系统或数据连接器的员工人数"
                value={(mcpSkill?.mcpActiveUsers ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="活跃 MCP 服务数"
                tip="周期内产生过实际工具调用的 MCP 服务标识数量"
                value={(mcpSkill?.activeMcpServers ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="MCP 工具调用次数"
                tip="周期内所有 mcp:* 工具执行总次数"
                value={(mcpSkill?.mcpCallCount ?? 0).toLocaleString('zh-CN')}
                sparkValues={trendMcp}
                sparkColor="#7c3aed"
              />
              <MetricTile
                label="技能触发人数"
                tip="周期内加载并使用过领域技能（SKILL.md）的员工人数"
                value={(mcpSkill?.skillActiveUsers ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="已探索技能种类"
                tip="全组织员工累计触发过的不同技能名称去重数"
                value={(mcpSkill?.distinctSkillsExplored ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="技能加载总次数"
                tip="周期内技能注入上下文与调用的总次数"
                value={(mcpSkill?.totalSkillLoads ?? 0).toLocaleString('zh-CN')}
                sub={`人均加载 ${mcpSkill?.avgSkillsPerUser ?? 0} 次`}
                sparkValues={trendSkills}
                sparkColor="#a855f7"
              />
            </div>
          </section>

          {/* 5. 工作区与云端沙箱（Jx-Sandbox）维度 */}
          <section className="jx-report-domain" aria-label="工作区与沙箱统计概览">
            <div className="jx-report-domain-head">
              <span className="jx-report-domain-icon" data-tone="orange"><Boxes size={15} /></span>
              <span className="jx-report-domain-title">工作区与云端沙箱（Jx-Sandbox）</span>
              <button type="button" className="jx-report-detail-link" onClick={() => setView('sandbox')}>
                查看详情
              </button>
            </div>
            <div className="jx-report-cards-grid">
              <MetricTile
                label="活跃工作区数量"
                tip="周期内智能体实际绑定并操作的独立项目工作目录数"
                value={(wsSbx?.activeWorkspacesCount ?? 0).toLocaleString('zh-CN')}
              />
              <MetricTile
                label="沙箱活跃人数"
                tip="在 Jx-Sandbox 托管沙箱容器内运行智能体任务的员工人数"
                value={(wsSbx?.sandboxActiveUsers ?? 0).toLocaleString('zh-CN')}
                sub={`沙箱会话 ${wsSbx?.sandboxSessionsCount ?? 0} / 桌面 ${wsSbx?.desktopSessionsCount ?? 0}`}
              />
              <MetricTile
                label="Jx-Sandbox 容器活跃时长"
                tip="周期内云端托管沙箱容器累计运行智能体任务与工具的活跃分钟数"
                value={`${wsSbx?.sandboxContainerMinutes ?? 0} 分`}
                sub={`桌面端活跃 ${wsSbx?.desktopActiveMinutes ?? 0} 分`}
                sparkValues={trendTokens}
                sparkColor="#ea580c"
              />
              <MetricTile
                label="创建与修改文件次数"
                tip="智能体通过文件工具创建、编辑或覆写文件的总次数"
                value={(wsSbx?.filesWritten ?? 0).toLocaleString('zh-CN')}
                sub={`读取文件 ${wsSbx?.filesRead ?? 0} 次`}
              />
              <MetricTile
                label="代码与文档净增行数"
                tip="周期内智能体辅助编写新增与删除的行数统计"
                value={`+${(wsSbx?.linesAdded ?? 0).toLocaleString('zh-CN')}`}
                sub={`删除 -${(wsSbx?.linesRemoved ?? 0).toLocaleString('zh-CN')} 行`}
              />
              <MetricTile
                label="终端命令执行次数"
                tip="智能体在本地或沙箱终端派发的命令执行总数及成功率"
                value={(wsSbx?.commandsRun ?? 0).toLocaleString('zh-CN')}
                sub={`执行成功率 ${wsSbx?.commandSuccessRatePercent ?? 100}%`}
              />
              <MetricTile
                label="自动化定时任务运行"
                tip="后台定时与驻留作业触发次数"
                value={(wsSbx?.scheduledJobsRun ?? 0).toLocaleString('zh-CN')}
              />
            </div>
          </section>
        </div>
      )}

      {view === 'employees' && (
        <>
          {departmentComparison.length > 0 && (
            <div style={{ padding: '14px 20px 0' }}>
              <h3 style={{ marginBottom: '10px' }}>各组织部门激活率、活跃度与效能横向对比</h3>
              <Table
                label="部门采用率与用量横向对比"
                columns={['部门层级名称', '负责人', '编制人数', '激活人数 / 激活率', '周期活跃 / 活跃率', '日均时长', '总对话轮次', '工具调用', '消耗 Token / 积分']}
                rows={departmentComparison.map(d => ({
                  id: d.id,
                  cells: [
                    <strong key="n">{d.name}</strong>,
                    d.leaderName,
                    d.headcount,
                    `${d.activated} (${d.activationRate}%)`,
                    `${d.active} (${d.activeRate}%)`,
                    `${d.avgMinutes} 分`,
                    d.turns.toLocaleString('zh-CN'),
                    d.tools.toLocaleString('zh-CN'),
                    `${formatTokensCn(d.tokens)} / ${formatCredits(d.credits)}`,
                  ],
                }))}
              />
            </div>
          )}

          <div className="jx-work-toolbar">
            <Segments label="员工激活状态筛选" options={employeeStateFilterOptions} value={empStateFilter} change={setEmpStateFilter} />
            <label className="jx-pill-search">
              <Search size={15} aria-hidden />
              <input
                aria-label="搜索员工明细"
                placeholder="搜索姓名、部门、成员 ID 或档位…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </label>
          </div>

          <Table
            label="员工多维活跃与产出明细表"
            empty="当前筛选条件下暂无员工记录"
            columns={[
              '员工姓名与账号',
              '所属部门 / 岗位',
              '状态',
              '额度档位',
              '趋势',
              '活跃天数 / 日均时长',
              '会话 / 轮次',
              '插件 / MCP / 技能调用',
              '累计 Token / 积分',
              '本周期额度水位',
              '版本与载体',
              '最后活跃日',
            ]}
            rows={displayedEmployees.map(e => ({
              id: e.subject,
              cells: [
                <div key="w">
                  <strong>{e.displayName}</strong>
                  <div className="jx-muted">{e.handle ? `${e.handle} · ` : ''}<code>{e.subject}</code></div>
                </div>,
                <div key="org">
                  <span>{e.orgName}</span>
                  <div className="jx-muted">{e.positionName}</div>
                </div>,
                e.activeInWindow
                  ? <Badge key="st" tone="green">周期活跃</Badge>
                  : e.activated
                    ? <Badge key="st" tone="amber">近期沉默</Badge>
                    : <Badge key="st" tone="neutral">未激活</Badge>,
                <Badge key="t" tone="blue">{e.tierName}</Badge>,
                <Sparkline key="sp" values={e.dailySparkline ?? (e.activeInWindow ? trendTokens : [0, 0])} color="#2563eb" width={72} height={22} />,
                `${e.activeDays} 天 / ${e.avgDailyMinutes} 分`,
                `${e.sessionsCount} / ${e.turnsCount}`,
                `插件 ${e.pluginCallsCount} · MCP ${e.mcpCallsCount} · 技能 ${e.skillLoadsCount}`,
                <div>
                  <strong>{formatTokensCn(e.totalTokens)}</strong>
                  <div className="jx-muted">{formatCredits(e.totalCredits)}</div>
                </div>,
                <QuotaWatermarkCell
                  key="wm"
                  used={e.usedCycleCredits ?? e.totalCredits}
                  limit={e.cycleCreditLimit}
                  formatAmount={formatCredits}
                />,
                <div>
                  <code>{e.dshVersion}</code>
                  <div className="jx-muted">{e.runtimeHost === 'jx-sandbox' ? 'Jx-Sandbox' : e.runtimeHost === 'desktop' ? 'Desktop' : e.runtimeHost}</div>
                </div>,
                e.lastActiveDay || '—',
              ],
            }))}
          />
        </>
      )}

      {view === 'plugins' && (
        <Table
          label="插件启用覆盖率、活跃度与工具执行健康度报表"
          empty="暂无插件启用或调用记录"
          columns={[
            '插件名称与包名',
            '分类与策略',
            '趋势',
            '启用覆盖人数 / 覆盖率',
            '周期活跃人数',
            '工具调用次数',
            '平均 / P95 耗时',
            '报错数 / 错误率',
            '平均 Schema Token 开销',
          ]}
          rows={(plug?.plugins ?? []).map(p => ({
            id: p.id,
            cells: [
              <div key="n">
                <strong>{p.displayName}</strong>
                <div className="jx-muted"><code>{p.packageName}</code></div>
              </div>,
              <div key="c" className="jx-tools">
                <Badge tone="neutral">{p.category}</Badge>
                {p.mandatory
                  ? <Badge tone="blue">核心强制启用</Badge>
                  : p.defaultEnabled
                    ? <Badge tone="green">后端默认启用</Badge>
                    : <Badge tone="amber">按需启用</Badge>}
              </div>,
              <Sparkline key="sp" values={p.dailySparkline ?? trendPlugins} color="#0d9488" width={72} height={22} />,
              `${p.enabledUsers} 人 (${p.coveragePercent}%)`,
              `${p.activeUsers} 人`,
              <strong>{p.callCount.toLocaleString('zh-CN')}</strong>,
              p.callCount > 0 ? `${p.avgDurationMs} / ${p.p95DurationMs} ms` : '—',
              p.errorCount > 0
                ? <Badge tone="red">{p.errorCount} ({p.errorRatePercent}%)</Badge>
                : <Badge tone="green">0 (0%)</Badge>,
              p.avgSchemaTokens > 0 ? `${p.avgSchemaTokens} Token` : '无面向模型 Schema',
            ],
          }))}
        />
      )}

      {view === 'mcp-skills' && (
        <div className="jx-split-panels">
          <article className="jx-service-card">
            <h3><Wrench size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />MCP 连接器调用与延迟排行</h3>
            <Table
              label="MCP 服务调用明细"
              empty="周期内暂无 MCP 服务工具调用"
              columns={['MCP 服务标识', '覆盖工具', '活跃人数', '调用次数', 'P50 / P95 耗时', '错误率']}
              rows={(mcpSkill?.mcpServers ?? []).map(m => ({
                id: m.id,
                cells: [
                  <code key="id">{m.id}</code>,
                  m.toolNames.join(', ') || '—',
                  m.activeUsers,
                  <strong>{m.callCount.toLocaleString('zh-CN')}</strong>,
                  `${m.p50DurationMs} / ${m.p95DurationMs} ms`,
                  m.errorCount > 0
                    ? <Badge tone="red">{m.errorRatePercent}% ({m.topErrorCode || 'ERR'})</Badge>
                    : <Badge tone="green">0%</Badge>,
                ],
              }))}
            />
          </article>

          <article className="jx-service-card">
            <h3><Bot size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />领域技能（Skills）与内置工具热度排行</h3>
            <Table
              label="技能与内置工具排行"
              empty="周期内暂无技能或内置工具调用"
              columns={['技能 / 工具包标识', '活跃人数', '触发次数', '平均耗时', '错误率']}
              rows={[
                ...(mcpSkill?.skills ?? []),
                ...(mcpSkill?.builtinTools ?? []),
              ].map(s => ({
                id: s.id,
                cells: [
                  <code key="id">{s.id}</code>,
                  s.activeUsers,
                  <strong>{s.callCount.toLocaleString('zh-CN')}</strong>,
                  `${s.avgDurationMs} ms`,
                  s.errorCount > 0 ? <Badge tone="red">{s.errorRatePercent}%</Badge> : <Badge tone="green">0%</Badge>,
                ],
              }))}
            />
          </article>
        </div>
      )}

      {view === 'sandbox' && (
        <>
          <div className="jx-split-panels">
            <article className="jx-service-card">
              <h3><TerminalSquare size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />高频终端执行程序排行</h3>
              <Table
                label="终端程序调用排行"
                empty="周期内暂无终端程序执行统计"
                columns={['可执行程序名', '派发执行次数']}
                rows={(wsSbx?.topPrograms ?? []).map(p => ({
                  id: p.program,
                  cells: [<code key="p">{p.program}</code>, p.count.toLocaleString('zh-CN')],
                }))}
              />
            </article>

            <article className="jx-service-card">
              <h3><Activity size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />重度任务会话 Top 榜（点击下钻轨迹）</h3>
              <Table
                label="重度智能体任务排行"
                empty="周期内暂无会话摘要上报"
                columns={['任务会话标题', '成员', '载体 / 模式', '轮次 / 工具', 'Token / 积分', '轨迹']}
                rows={(conv?.topSessions ?? []).map(s => ({
                  id: s.sessionId,
                  cells: [
                    <strong key="t">{s.title}</strong>,
                    s.displayName || s.subject,
                    `${s.runtimeHost === 'jx-sandbox' ? '沙箱' : '桌面'} · ${s.runMode}`,
                    `${s.turns} 轮 / ${s.toolCalls} 工具`,
                    `${formatTokensCn(s.totalTokens)} / ${formatCredits(s.totalCredits)}`,
                    <Button
                      key="tr"
                      size="sm"
                      variant="ghost"
                      icon={<Layers size={14} />}
                      onClick={() => setInspectingSessionId(s.sessionId)}
                    >
                      轨迹
                    </Button>,
                  ],
                }))}
              />
            </article>
          </div>

          <Table
            label="每日活跃与多维产出趋势明细"
            columns={['日期', '活跃人数', '活跃总时长(分)', '新建会话', '对话轮次', '插件调用', 'MCP 调用', '技能加载', '计费 Token', '结算积分']}
            rows={(report?.dailyTrend ?? []).slice().reverse().slice(0, 31).map(d => ({
              id: d.day,
              cells: [
                d.day,
                d.activeUsers,
                d.activeMinutes,
                d.sessions,
                d.turns,
                d.pluginCalls,
                d.mcpCalls,
                d.skillLoads,
                formatTokensCn(d.tokens),
                formatCredits(d.credits),
              ],
            }))}
          />
        </>
      )}

      {inspectingSessionId && (
        <SessionTrajectoryModal
          sessionId={inspectingSessionId}
          tenantId={tenant}
          api={api}
          onError={onAccessError}
          onSwitchSession={setInspectingSessionId}
          close={() => setInspectingSessionId(null)}
        />
      )}
    </Workspace>
  )
}
