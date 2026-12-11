import { useMemo, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Activity, ArrowRight, Coins, Eye, HelpCircle, Layers, RefreshCw, Search } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  AiCallLogItem,
  AiUsageAnalyticsOverview,
  CreditsLedgerResponse,
  Member,
  OperationsApi,
  SessionTrajectoryDetail,
} from '../api'
import {
  Badge, PagingBar, ReadStatus, Segments, SpacePicker, Table,
  useRead, useSpace, Workspace,
} from './workbench'
import { formatCredits, formatDurationCn, formatTokensCn } from './UsageQuotas'

const mainTabs = [
  { id: 'overview', label: '全局用量与上下文分析' },
  { id: 'user-ledger', label: '个人画像与积分历史' },
  { id: 'call-logs', label: '详细调用日志' },
] as const

const dayWindows = [
  { id: '7', label: '近 7 天' },
  { id: '30', label: '近 30 天' },
  { id: '90', label: '近 90 天' },
] as const

const ledgerFilterTabs = [
  { id: 'all', label: '全部收支' },
  { id: 'consume', label: '任务消耗' },
  { id: 'grant', label: '配额与加油包发放' },
] as const

const trajectoryTabs = [
  { id: 'records', label: '执行轨迹（Trajectory）' },
  { id: 'context', label: '上下文演变（Context）' },
  { id: 'fleet', label: '多智能体编队（Fleet）' },
  { id: 'workspace', label: '文件与命令活动' },
] as const

const COMP_COLORS: Record<string, string> = {
  system: '#6366f1',
  tools: '#0ea5e9',
  user: '#10b981',
  inject: '#f59e0b',
  skill: '#a855f7',
  toolCallResult: '#64748b',
  reasoning: '#ec4899',
  answer: '#2563eb',
}

const EFFORT_LABELS: Record<string, string> = {
  none: '标准（无思考）',
  minimal: '极简',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
}

const RUN_MODE_LABELS: Record<string, string> = {
  default: '常规对话（Default）',
  plan: '规划模式（Plan）',
  goal: '长程目标（Goal）',
}

const PRIVACY_LABELS: Record<string, string> = {
  L1: 'L1 仅指标与元数据（已剥离正文）',
  L2: 'L2 脱敏摘要（已掩码敏感项）',
  L3: 'L3 合规审计全文',
  disabled: '已停用客户端轨迹',
}

const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

function formatLedgerDayHeading(isoDay: string, todayIso: string): string {
  if (isoDay === todayIso) return `今天（${isoDay}）`
  const d = new Date(`${isoDay}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return isoDay
  const t = new Date(`${todayIso}T00:00:00Z`)
  const diff = !Number.isNaN(t.getTime()) ? Math.round((t.getTime() - d.getTime()) / 86_400_000) : 999
  if (diff > 0 && diff <= 6) {
    return `${WEEKDAYS_CN[d.getUTCDay()]}（${d.getUTCMonth() + 1}月${d.getUTCDate()}日）`
  }
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
}

function formatSignedCreditsValue(delta: number): string {
  if (!delta || Object.is(delta, -0)) return '0'
  const sign = delta > 0 ? '+' : '-'
  const abs = Math.abs(delta)
  return sign + abs.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

export function AiUsageAnalytics({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const [scope, setScope] = useState<'all' | 'tenant'>('all')
  const [windowDays, setWindowDays] = useState<'7' | '30' | '90'>('30')
  const [tab, setTab] = useState<typeof mainTabs[number]['id']>('overview')
  const [hostFilter, setHostFilter] = useState<string>('')
  const [modelFilter, setModelFilter] = useState<string>('')

  // 个人画像与积分历史状态
  const [selectedSubject, setSelectedSubject] = useState<string>('')
  const [ledgerKind, setLedgerKind] = useState<'all' | 'consume' | 'grant'>('all')
  const [ledgerSearch, setLedgerSearch] = useState('')

  // 详细调用日志筛选状态
  const [callStatus, setCallStatus] = useState<string>('')
  const [callRole, setCallRole] = useState<string>('')
  const [callMinTtft, setCallMinTtft] = useState<string>('')
  const [callSearch, setCallSearch] = useState<string>('')
  const [callOffset, setCallOffset] = useState(0)
  const callLimit = 30

  // 会话轨迹抽屉弹窗
  const [trajectoryTarget, setTrajectoryTarget] = useState<{ sessionId: string; tenantId?: string } | null>(null)

  const filterTenant = scope === 'tenant' && space.tenant ? space.tenant : undefined

  const analyticsState = useRead<AiUsageAnalyticsOverview>(
    `ai-usage:${filterTenant ?? 'all'}:${windowDays}:${hostFilter}:${modelFilter}`,
    signal => api.aiUsageAnalytics?.({
      tenantId: filterTenant,
      days: Number(windowDays),
      runtimeHost: hostFilter || undefined,
      model: modelFilter || undefined,
    }, signal),
    onAccessError,
  )

  const membersState = useRead(
    space.tenant ? `ai-members:${space.tenant}` : '',
    signal => space.tenant ? api.members?.(space.tenant, { limit: 300 }, signal) : undefined,
    onAccessError,
  )

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>()
    for (const m of membersState.data?.items ?? []) map.set(m.personId, m)
    return map
  }, [membersState.data])

  const analytics = analyticsState.data
  const usersList = analytics?.users ?? []
  const effectiveSubject = selectedSubject || usersList[0]?.subject || membersState.data?.items[0]?.personId || ''

  const userAnalyticsState = useRead<AiUsageAnalyticsOverview>(
    tab === 'user-ledger' && effectiveSubject ? `ai-user:${filterTenant ?? 'all'}:${effectiveSubject}:${windowDays}` : '',
    signal => (tab === 'user-ledger' && effectiveSubject)
      ? api.aiUsageAnalytics?.({ tenantId: filterTenant, subject: effectiveSubject, days: Number(windowDays) }, signal)
      : undefined,
    onAccessError,
  )

  const creditsLedgerState = useRead<CreditsLedgerResponse>(
    tab === 'user-ledger' && effectiveSubject
      ? `credits-ledger:${filterTenant ?? 'all'}:${effectiveSubject}:${ledgerKind}:${ledgerSearch.trim()}`
      : '',
    signal => (tab === 'user-ledger' && effectiveSubject)
      ? api.userCreditsLedger?.(effectiveSubject, {
        tenantId: filterTenant,
        days: 90,
        kind: ledgerKind,
        q: ledgerSearch.trim() || undefined,
      }, signal)
      : undefined,
    onAccessError,
  )

  const callLogsState = useRead(
    tab === 'call-logs'
      ? `call-logs:${filterTenant ?? 'all'}:${windowDays}:${hostFilter}:${modelFilter}:${callStatus}:${callRole}:${callMinTtft}:${callSearch.trim()}:${callOffset}`
      : '',
    signal => tab === 'call-logs'
      ? api.aiCallLogs?.({
        tenantId: filterTenant,
        days: Number(windowDays),
        runtimeHost: hostFilter || undefined,
        model: modelFilter || undefined,
        status: callStatus || undefined,
        agentRole: callRole || undefined,
        minTtftMs: callMinTtft ? Number(callMinTtft) : undefined,
        q: callSearch.trim() || undefined,
        offset: callOffset,
        limit: callLimit,
      }, signal)
      : undefined,
    onAccessError,
  )

  function refreshCurrent() {
    analyticsState.refresh()
    if (tab === 'user-ledger') {
      userAnalyticsState.refresh()
      creditsLedgerState.refresh()
    }
    if (tab === 'call-logs') {
      callLogsState.refresh()
    }
  }

  function inspectUser(subject: string) {
    setSelectedSubject(subject)
    setTab('user-ledger')
  }

  const summary = analytics?.summary
  const timing = analytics?.timingBreakdown
  const totalTimingMs = Math.max(1, timing?.totalMs ?? 0)

  return (
    <Workspace title="AI 用量分析">
      <div className="jx-work-toolbar jx-work-title">
        <div>
          <h2>AI 用量深度分析、积分历史与会话调用轨迹中心</h2>
          <p className="jx-muted">
            融合平台网关权威计量、会话轨迹计时与 8 类上下文构成拆解，支持从全员大盘穿透到每个人积分流水与每次 LLM / 工具调用步骤。
          </p>
        </div>
        <div className="jx-tools">
          <Button size="sm" variant="outline" onClick={() => navigate('data-reports')} icon={<ArrowRight size={14} />}>
            查看数据报表
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('usage-quotas')} icon={<Coins size={14} />}>
            额度档位管理
          </Button>
          <Button size="sm" variant="outline" onClick={refreshCurrent} icon={<RefreshCw size={14} />}>
            刷新
          </Button>
        </div>
      </div>

      <div className="jx-report-filters" role="region" aria-label="AI 用量全局筛选栏">
        <Segments
          label="分析范围"
          options={[
            { id: 'all', label: '全平台' },
            { id: 'tenant', label: '指定企业空间' },
          ]}
          value={scope}
          change={setScope}
        />
        {scope === 'tenant' && (
          <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />
        )}
        <Segments label="时间窗口" options={dayWindows} value={windowDays} change={setWindowDays} />
        <label>
          运行载体
          <select aria-label="运行载体筛选" value={hostFilter} onChange={e => { setHostFilter(e.target.value); setCallOffset(0) }}>
            <option value="">全部载体（桌面 + 沙箱）</option>
            <option value="desktop">桌面客户端（Desktop）</option>
            <option value="jx-sandbox">云端沙箱（Jx-Sandbox）</option>
          </select>
        </label>
        <label>
          逻辑模型
          <select aria-label="逻辑模型筛选" value={modelFilter} onChange={e => { setModelFilter(e.target.value); setCallOffset(0) }}>
            <option value="">全部模型</option>
            {(analytics?.models ?? []).map(m => (
              <option key={`${m.model}:${m.upstreamId}`} value={m.model}>{m.model}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="jx-kpi-strip" role="region" aria-label="AI 用量深度指标卡">
        <div className="jx-kpi-card">
          <span>计费总 Token</span>
          <strong>{formatTokensCn(summary?.totalTokens ?? 0)}</strong>
          <small>
            输入 {formatTokensCn(summary?.inputTokens ?? 0)} · 输出 {formatTokensCn(summary?.outputTokens ?? 0)} · 思考 {formatTokensCn(summary?.reasoningTokens ?? 0)}
          </small>
        </div>
        <div className="jx-kpi-card">
          <span>KV 缓存命中率</span>
          <strong>{summary?.cacheHitPercent ?? 0}%</strong>
          <small>
            命中 {formatTokensCn(summary?.cacheReadTokens ?? 0)} · 约省 {formatCredits(summary?.estimatedSavedCredits ?? 0)}
          </small>
        </div>
        <div className="jx-kpi-card">
          <span>结算消耗积分</span>
          <strong>{formatCredits(summary?.totalCredits ?? 0)}</strong>
          <small>同期额度池配额 {formatCredits(summary?.grantedPoolCredits ?? 0)}</small>
        </div>
        <div className="jx-kpi-card">
          <span>请求数与成功率</span>
          <strong>{(summary?.totalRequests ?? 0).toLocaleString('zh-CN')} · {summary?.successRatePercent ?? 100}%</strong>
          <small>
            限流 {summary?.rateLimitedRequests ?? 0} · 失败 {summary?.failedRequests ?? 0} · 取消 {summary?.cancelledRequests ?? 0}
          </small>
        </div>
        <div className="jx-kpi-card">
          <span>首字延迟 TTFT / 吞吐</span>
          <strong>{summary?.avgTtftMs ?? 0} ms · {summary?.avgDecodeTokensPerSec ?? 0} tok/s</strong>
          <small>P50 {summary?.p50TtftMs ?? 0} ms · P95 {summary?.p95TtftMs ?? 0} ms</small>
        </div>
      </div>

      <ReadStatus state={analyticsState} />

      <div className="jx-work-toolbar">
        <Segments label="AI 用量分析视图" options={mainTabs} value={tab} change={setTab} underline />
      </div>

      {tab === 'overview' && (
        <>
          {analytics && (
            <div className="jx-comp-panel" role="region" aria-label="8 类上下文 Token 去向构成">
              <div className="jx-tools" style={{ justifyContent: 'space-between' }}>
                <strong>计费 Token 8 类上下文构成拆解（定位有效产出 vs 工具 Schema 与历史重放开销）</strong>
                <span className="jx-muted">活跃会话 {summary?.activeSessions ?? 0} 个 · 活跃员工 {summary?.activeUsers ?? 0} 人</span>
              </div>
              <div className="jx-comp-track">
                {analytics.contextComposition.categories.map(cat => cat.tokens > 0 ? (
                  <div
                    key={cat.key}
                    title={`${cat.label}：${formatTokensCn(cat.tokens)} Token (${cat.percent}%)`}
                    style={{ width: `${Math.max(1.5, cat.percent)}%`, backgroundColor: COMP_COLORS[cat.key] ?? '#64748b' }}
                  />
                ) : null)}
              </div>
              <div className="jx-comp-legend">
                {analytics.contextComposition.categories.map(cat => (
                  <div key={cat.key} className="jx-comp-legend-item">
                    <span className="jx-tools">
                      <span className="jx-comp-swatch" style={{ backgroundColor: COMP_COLORS[cat.key] ?? '#64748b' }} />
                      <span>{cat.label}</span>
                    </span>
                    <strong>{formatTokensCn(cat.tokens)} ({cat.percent}%)</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {timing && timing.totalMs > 0 && (
            <div className="jx-comp-panel" role="region" aria-label="端到端活跃时间分配">
              <div className="jx-tools" style={{ justifyContent: 'space-between' }}>
                <strong>任务活跃时间分配（首字等待 TTFT vs 模型流式解码 vs 本地/沙箱工具执行）</strong>
                <span className="jx-muted">总活跃耗时 {formatDurationCn(timing.totalMs)}</span>
              </div>
              <div className="jx-comp-track">
                <div
                  title={`首字等待 TTFT：${formatDurationCn(timing.ttftMs)}`}
                  style={{ width: `${(timing.ttftMs / totalTimingMs) * 100}%`, backgroundColor: '#f59e0b' }}
                />
                <div
                  title={`模型解码耗时：${formatDurationCn(timing.decodeMs)}`}
                  style={{ width: `${(timing.decodeMs / totalTimingMs) * 100}%`, backgroundColor: '#2563eb' }}
                />
                <div
                  title={`工具与沙箱执行：${formatDurationCn(timing.toolMs)}`}
                  style={{ width: `${(timing.toolMs / totalTimingMs) * 100}%`, backgroundColor: '#10b981' }}
                />
              </div>
              <div className="jx-tools">
                <Badge tone="amber">首字等待 TTFT：{formatDurationCn(timing.ttftMs)} ({Math.round((timing.ttftMs * 100) / totalTimingMs)}%)</Badge>
                <Badge tone="blue">模型流式解码：{formatDurationCn(timing.decodeMs)} ({Math.round((timing.decodeMs * 100) / totalTimingMs)}%)</Badge>
                <Badge tone="green">工具与沙箱执行：{formatDurationCn(timing.toolMs)} ({Math.round((timing.toolMs * 100) / totalTimingMs)}%)</Badge>
              </div>
            </div>
          )}

          <div className="jx-split-panels">
            <article className="jx-service-card">
              <h3>逻辑模型与上游服务效率矩阵</h3>
              <Table
                label="模型与上游性能矩阵"
                columns={['逻辑模型 / 上游', '请求数', '计费 Token', '缓存命中', '平均 / P95 TTFT', '吞吐', '结算积分', '错误率']}
                rows={(analytics?.models ?? []).map(m => ({
                  id: `${m.model}:${m.upstreamId}`,
                  cells: [
                    <div key="m">
                      <code>{m.model}</code>
                      <div className="jx-muted">上游：{m.upstreamId}</div>
                    </div>,
                    m.requests.toLocaleString('zh-CN'),
                    formatTokensCn(m.tokens),
                    `${m.cacheHitPercent}%`,
                    `${m.avgTtftMs} / ${m.p95TtftMs} ms`,
                    m.tokensPerSec > 0 ? `${m.tokensPerSec} tok/s` : '—',
                    formatCredits(m.credits),
                    m.errorRatePercent > 0 ? <Badge tone="red">{m.errorRatePercent}%</Badge> : <Badge tone="green">0%</Badge>,
                  ],
                }))}
              />
            </article>

            <article className="jx-service-card">
              <h3>推理强度与运行模式分布</h3>
              <Table
                label="推理强度与运行模式"
                columns={['维度 / 档位', '请求次数', '计费 Token', '消耗积分']}
                rows={[
                  ...(analytics?.efforts ?? []).map(e => ({
                    id: `eff:${e.effort}`,
                    cells: [
                      <span key="l">思考强度：{EFFORT_LABELS[e.effort] ?? e.effort}（{e.percent}%）</span>,
                      e.requests.toLocaleString('zh-CN'),
                      formatTokensCn(e.tokens),
                      formatCredits(e.credits),
                    ],
                  })),
                  ...(analytics?.runModes ?? []).map(rm => ({
                    id: `mode:${rm.mode}`,
                    cells: [
                      <span key="m">{RUN_MODE_LABELS[rm.mode] ?? rm.mode}</span>,
                      rm.requests.toLocaleString('zh-CN'),
                      formatTokensCn(rm.tokens),
                      formatCredits(rm.credits),
                    ],
                  })),
                ]}
              />
            </article>
          </div>

          <Table
            label="每个人 AI 用量与效率明细表"
            empty="所选时间范围内暂无员工 AI 调用记录"
            columns={[
              '员工',
              '额度档位',
              '会话 / 轮次 / 工具',
              '请求次数',
              '总 Token（含思考）',
              '缓存命中率',
              '平均 TTFT',
              '版本与载体',
              '消耗积分',
              '穿透分析',
            ]}
            rows={usersList.map(u => {
              const m = memberMap.get(u.subject)
              const display = u.displayName || m?.displayName || u.subject
              const dept = m?.primaryOrgName ? ` · ${m.primaryOrgName}` : ''
              return {
                id: `${u.tenantId}:${u.subject}`,
                cells: [
                  <div key="who">
                    <strong>{display}</strong>
                    <div className="jx-muted"><code>{u.subject}</code>{dept}</div>
                  </div>,
                  <Badge key="tier" tone="blue">{u.tierName}</Badge>,
                  `${u.sessions} 会话 / ${u.turns} 轮 / ${u.toolCalls} 工具`,
                  u.requests.toLocaleString('zh-CN'),
                  <div>
                    <strong>{formatTokensCn(u.totalTokens)}</strong>
                    {u.reasoningTokens > 0 && <div className="jx-muted">思考 {formatTokensCn(u.reasoningTokens)}</div>}
                  </div>,
                  `${u.cacheHitPercent}%`,
                  `${u.avgTtftMs} ms`,
                  <div>
                    <code>{u.dshVersion}</code>
                    <div className="jx-muted">{u.runtimeHost === 'jx-sandbox' ? 'Jx-Sandbox 沙箱' : '桌面端'}</div>
                  </div>,
                  <strong key="cr">{formatCredits(u.totalCredits)}</strong>,
                  <Button
                    key="act"
                    size="sm"
                    variant="outline"
                    aria-label={`查看 ${display} 的积分历史与画像`}
                    icon={<Eye size={14} />}
                    onClick={() => inspectUser(u.subject)}
                  >
                    积分历史与画像
                  </Button>,
                ],
              }
            })}
          />
        </>
      )}

      {tab === 'user-ledger' && (
        <>
          <div className="jx-work-toolbar">
            <div className="jx-tools">
              <label>
                选择员工：
                <select
                  aria-label="选择分析员工"
                  value={effectiveSubject}
                  onChange={e => setSelectedSubject(e.target.value)}
                >
                  {usersList.length === 0 && (membersState.data?.items.length ?? 0) === 0 && (
                    <option value="">暂无成员记录</option>
                  )}
                  {usersList.map(u => {
                    const m = memberMap.get(u.subject)
                    const label = u.displayName || m?.displayName || u.subject
                    return <option key={u.subject} value={u.subject}>{label}（{u.subject}）</option>
                  })}
                  {(membersState.data?.items ?? [])
                    .filter(m => !usersList.some(u => u.subject === m.personId))
                    .map(m => (
                      <option key={m.personId} value={m.personId}>{m.displayName}（{m.personId}）</option>
                    ))}
                </select>
              </label>
              <Segments label="积分收支类型" options={ledgerFilterTabs} value={ledgerKind} change={setLedgerKind} />
            </div>
            <label className="jx-pill-search">
              <Search size={15} aria-hidden />
              <input
                aria-label="搜索会话标题或记录"
                placeholder="搜索任务会话标题或模型…"
                value={ledgerSearch}
                onChange={e => setLedgerSearch(e.target.value)}
              />
            </label>
          </div>

          <ReadStatus state={creditsLedgerState} />

          {creditsLedgerState.data && (
            <>
              <div className="jx-kpi-strip" role="region" aria-label="员工积分账户概览">
                <div className="jx-kpi-card">
                  <span>当前绑定档位</span>
                  <strong>{creditsLedgerState.data.balance.tierName}</strong>
                  <small>起算日 {creditsLedgerState.data.balance.cycleStartDay}</small>
                </div>
                <div className="jx-kpi-card">
                  <span>本周期可用总额度</span>
                  <strong>{formatCredits(creditsLedgerState.data.balance.creditLimit)}</strong>
                  <small>含加油包 +{creditsLedgerState.data.balance.bonusCredits.toLocaleString('zh-CN')} 积分</small>
                </div>
                <div className="jx-kpi-card">
                  <span>本周期已用 / 剩余</span>
                  <strong>{formatCredits(creditsLedgerState.data.balance.usedCycleCredits)}</strong>
                  <small>剩余 {formatCredits(creditsLedgerState.data.balance.remainingCycleCredits)}</small>
                </div>
                <div className="jx-kpi-card">
                  <span>个人缓存命中 / 平均首字</span>
                  <strong>
                    {userAnalyticsState.data?.summary.cacheHitPercent ?? 0}% · {userAnalyticsState.data?.summary.avgTtftMs ?? 0} ms
                  </strong>
                  <small>近 {windowDays} 天共 {userAnalyticsState.data?.summary.totalRequests ?? 0} 次请求</small>
                </div>
              </div>

              {userAnalyticsState.data && userAnalyticsState.data.contextComposition.total > 0 && (
                <div className="jx-comp-panel" role="region" aria-label="个人上下文使用习惯">
                  <strong>个人 Token 8 类上下文构成习惯</strong>
                  <div className="jx-comp-track">
                    {userAnalyticsState.data.contextComposition.categories.map(cat => cat.tokens > 0 ? (
                      <div
                        key={cat.key}
                        title={`${cat.label}：${formatTokensCn(cat.tokens)} (${cat.percent}%)`}
                        style={{ width: `${Math.max(1.5, cat.percent)}%`, backgroundColor: COMP_COLORS[cat.key] ?? '#64748b' }}
                      />
                    ) : null)}
                  </div>
                  <div className="jx-comp-legend">
                    {userAnalyticsState.data.contextComposition.categories.map(cat => (
                      <div key={cat.key} className="jx-comp-legend-item">
                        <span className="jx-tools">
                          <span className="jx-comp-swatch" style={{ backgroundColor: COMP_COLORS[cat.key] ?? '#64748b' }} />
                          <span>{cat.label}</span>
                        </span>
                        <strong>{formatTokensCn(cat.tokens)} ({cat.percent}%)</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="jx-credits-ledger-card" role="region" aria-label="积分历史">
                <div className="jx-tools" style={{ justifyContent: 'space-between' }}>
                  <div className="jx-tools">
                    <h3 style={{ fontSize: '16px' }}>积分历史</h3>
                    <span
                      title="同一自然日内同一会话的多次模型请求自动聚合展示净扣减积分；点击任意会话行可下钻查看完整调用轨迹。"
                      aria-label="积分历史说明"
                    >
                      <HelpCircle size={15} className="jx-muted" />
                    </span>
                  </div>
                  <span className="jx-muted">
                    近 90 天累计发放 +{creditsLedgerState.data.balance.cumulativeGrantedCredits.toLocaleString('zh-CN')} · 累计消耗 -{creditsLedgerState.data.balance.cumulativeConsumedCredits.toLocaleString('zh-CN')}
                  </span>
                </div>

                {creditsLedgerState.data.days.length === 0 ? (
                  <p className="jx-empty">所选筛选条件下暂无积分收支流水</p>
                ) : (
                  creditsLedgerState.data.days.map(dayBlock => (
                    <div key={dayBlock.day} className="jx-credits-day-block">
                      <div className="jx-credits-day-head">
                        <span>{formatLedgerDayHeading(dayBlock.day, creditsLedgerState.data?.today ?? '')}</span>
                        <span>当日净变动：{formatSignedCreditsValue(dayBlock.netDeltaCredits)}</span>
                      </div>
                      {dayBlock.items.map(item => {
                        const positive = item.deltaCredits > 0
                        const hasSession = Boolean(item.sessionId)
                        return (
                          <div
                            key={item.id}
                            className={hasSession ? 'jx-credits-row jx-credits-row-clickable' : 'jx-credits-row'}
                            onClick={() => {
                              if (item.sessionId) setTrajectoryTarget({ sessionId: item.sessionId, tenantId: filterTenant })
                            }}
                          >
                            <div>
                              <div className="jx-credits-row-title">{item.title || '-'}</div>
                              <div className="jx-credits-row-meta">
                                {item.entryKind === 'session_consume'
                                  ? `${item.turns} 轮 · ${item.requests} 次模型调用${item.toolCalls > 0 ? ` · ${item.toolCalls} 次工具执行` : ''}${item.primaryModel ? ` · ${item.primaryModel}` : ''}${item.cacheHitPercent > 0 ? ` · 缓存命中 ${item.cacheHitPercent}%` : ''}`
                                  : (item.subtitle || '配额变动')}
                              </div>
                            </div>
                            <div className="jx-tools">
                              {hasSession && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={e => {
                                    e.stopPropagation()
                                    if (item.sessionId) setTrajectoryTarget({ sessionId: item.sessionId, tenantId: filterTenant })
                                  }}
                                >
                                  查看轨迹
                                </Button>
                              )}
                              <span className={positive ? 'jx-credits-delta positive' : 'jx-credits-delta'}>
                                {formatSignedCreditsValue(item.deltaCredits)}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'call-logs' && (
        <>
          <div className="jx-work-toolbar">
            <div className="jx-tools">
              <label>
                状态
                <select value={callStatus} onChange={e => { setCallStatus(e.target.value); setCallOffset(0) }}>
                  <option value="">全部状态</option>
                  <option value="ok">200 成功</option>
                  <option value="rate_limited">429 额度/速率拦截</option>
                  <option value="error">上游异常</option>
                  <option value="cancelled">客户端取消</option>
                </select>
              </label>
              <label>
                智能体角色
                <select value={callRole} onChange={e => { setCallRole(e.target.value); setCallOffset(0) }}>
                  <option value="">全部角色</option>
                  <option value="main">主智能体（main）</option>
                  <option value="subagent">子智能体（subagent）</option>
                  <option value="compaction">上下文压缩</option>
                  <option value="title">标题生成</option>
                </select>
              </label>
              <label>
                慢首字过滤
                <select value={callMinTtft} onChange={e => { setCallMinTtft(e.target.value); setCallOffset(0) }}>
                  <option value="">不限 TTFT</option>
                  <option value="1000">TTFT ≥ 1,000 ms</option>
                  <option value="3000">TTFT ≥ 3,000 ms</option>
                  <option value="8000">TTFT ≥ 8,000 ms</option>
                </select>
              </label>
            </div>
            <label className="jx-pill-search">
              <Search size={15} aria-hidden />
              <input
                aria-label="搜索调用记录"
                placeholder="搜索成员、会话 ID、RequestId 或模型…"
                value={callSearch}
                onChange={e => { setCallSearch(e.target.value); setCallOffset(0) }}
              />
            </label>
          </div>

          <ReadStatus state={callLogsState} />

          <Table
            label="请求级详细调用日志"
            empty="当前筛选条件下暂无模型调用日志"
            columns={[
              '发生时间 / RequestId',
              '员工与载体',
              '所属会话与轮次',
              '模型路由与配置',
              '精细 Token（入 / 缓 / 思 / 出）',
              'TTFT / 解码 / 吞吐',
              '扣减积分',
              '状态',
              '轨迹',
            ]}
            rows={(callLogsState.data?.items ?? []).map((item: AiCallLogItem) => {
              const m = memberMap.get(item.subject)
              const display = item.displayName || m?.displayName || item.subject
              return {
                id: item.id,
                cells: [
                  <div key="t">
                    <span>{new Date(item.occurredAt).toLocaleString('zh-CN', { hour12: false })}</span>
                    <div className="jx-muted"><code>{item.requestId.slice(0, 16)}</code></div>
                  </div>,
                  <div key="u">
                    <strong>{display}</strong>
                    <div className="jx-muted">
                      <code>{item.subject}</code> · {item.runtimeHost === 'jx-sandbox' ? '沙箱' : '桌面'}
                    </div>
                  </div>,
                  <div key="s">
                    <span>{item.sessionTitle || (item.sessionId ? `会话 #${item.sessionId.slice(0, 8)}` : '直接 API 调用')}</span>
                    <div className="jx-muted">
                      {item.sessionId ? `Turn ${item.turnNumber || 1} · Step ${item.stepNumber || 1} · ` : ''}
                      <Badge tone={item.agentRole === 'subagent' ? 'amber' : 'neutral'}>{item.agentRole}</Badge>
                    </div>
                  </div>,
                  <div key="m">
                    <code>{item.logicalModel}</code>
                    <div className="jx-muted">
                      {item.upstreamId} · {EFFORT_LABELS[item.reasoningEffort] ?? item.reasoningEffort}
                      {item.toolsCount > 0 ? ` · ${item.toolsCount} 工具` : ''}
                    </div>
                  </div>,
                  <div key="tok">
                    <strong>{formatTokensCn(item.totalTokens)}</strong>
                    <div className="jx-muted">
                      入 {formatTokensCn(item.promptTokens)} / 缓 {formatTokensCn(item.cacheReadTokens)} ({item.cacheHitPercent}%) / 思 {formatTokensCn(item.reasoningTokens)} / 出 {formatTokensCn(item.completionTokens)}
                    </div>
                  </div>,
                  <div key="lat">
                    <span>TTFT {item.ttftMs} ms · 总 {item.durationMs} ms</span>
                    <div className="jx-muted">
                      解码 {item.decodeMs} ms{item.tokensPerSec > 0 ? ` · ${item.tokensPerSec} tok/s` : ''}
                      {item.retryCount > 0 ? ` · 重试 ${item.retryCount}` : ''}
                    </div>
                  </div>,
                  <strong key="cr">-{item.credits.toLocaleString('zh-CN', { maximumFractionDigits: 4 })}</strong>,
                  item.httpStatus === 429
                    ? <Badge key="st" tone="amber">429 限流</Badge>
                    : item.httpStatus >= 400
                      ? <Badge key="st" tone="red">{item.httpStatus} 异常</Badge>
                      : item.finishReason === 'cancelled'
                        ? <Badge key="st" tone="neutral">已取消</Badge>
                        : <Badge key="st" tone="green">200 ({item.finishReason})</Badge>,
                  item.sessionId ? (
                    <Button
                      key="go"
                      size="sm"
                      variant="ghost"
                      aria-label={`查看会话 ${item.sessionId} 轨迹`}
                      icon={<Layers size={14} />}
                      onClick={() => setTrajectoryTarget({ sessionId: item.sessionId!, tenantId: item.tenantId })}
                    >
                      轨迹
                    </Button>
                  ) : '—',
                ],
              }
            })}
          />

          <PagingBar
            total={callLogsState.data?.total ?? 0}
            offset={callOffset}
            limit={callLimit}
            change={setCallOffset}
          />
        </>
      )}

      {trajectoryTarget && (
        <SessionTrajectoryModal
          sessionId={trajectoryTarget.sessionId}
          tenantId={trajectoryTarget.tenantId}
          api={api}
          onError={onAccessError}
          onSwitchSession={nextId => setTrajectoryTarget({ sessionId: nextId, tenantId: trajectoryTarget.tenantId })}
          close={() => setTrajectoryTarget(null)}
        />
      )}
    </Workspace>
  )
}

export function SessionTrajectoryModal({
  sessionId,
  tenantId,
  api,
  onError,
  onSwitchSession,
  close,
}: {
  sessionId: string
  tenantId?: string
  api: Partial<OperationsApi>
  onError(error: unknown): void
  onSwitchSession(nextSessionId: string): void
  close(): void
}) {
  const [subTab, setSubTab] = useState<typeof trajectoryTabs[number]['id']>('records')
  const state = useRead<SessionTrajectoryDetail>(
    `session-trajectory:${tenantId ?? 'all'}:${sessionId}`,
    signal => api.sessionTrajectory?.(sessionId, { tenantId }, signal),
    onError,
  )
  const detail = state.data
  const totalSpanMs = Math.max(
    1,
    ...(detail?.records ?? []).map(r => r.durationMs ?? 20),
  )

  return (
    <Modal
      open
      title={`会话调用轨迹与上下文检查器 · ${detail?.session.title || sessionId}`}
      closeLabel="关闭"
      onClose={close}
      className="jx-work-modal jx-work-modal-xl"
    >
      <ReadStatus state={state} />
      {detail && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="jx-tools" style={{ justifyContent: 'space-between' }}>
            <div className="jx-tools">
              <Badge tone="blue">{detail.session.runtimeHost === 'jx-sandbox' ? 'Jx-Sandbox 沙箱' : '桌面端'} · DSH {detail.session.dshVersion}</Badge>
              <Badge tone="neutral">{RUN_MODE_LABELS[detail.session.runMode] ?? detail.session.runMode}</Badge>
              <Badge tone="green">{PRIVACY_LABELS[detail.session.privacyLevel] ?? detail.session.privacyLevel}</Badge>
            </div>
            <span className="jx-muted">
              成员：<strong>{detail.session.displayName || detail.session.subject}</strong> · SessionId：<code>{detail.session.sessionId}</code>
            </span>
          </div>

          <div className="jx-kpi-strip">
            <div className="jx-kpi-card">
              <span>轮次 / 步骤 / 工具</span>
              <strong>{detail.session.turns} 轮 / {detail.session.steps} 步 / {detail.session.toolCalls} 工具</strong>
              <small>技能加载 {detail.session.skillLoads} 次 · 压缩 {detail.session.compactions} 次</small>
            </div>
            <div className="jx-kpi-card">
              <span>会话总计费 Token</span>
              <strong>{formatTokensCn(detail.session.totalTokens)}</strong>
              <small>缓存命中 {formatTokensCn(detail.session.cachedTokens)} ({detail.session.cacheHitPercent}%)</small>
            </div>
            <div className="jx-kpi-card">
              <span>会话累计结算积分</span>
              <strong>{formatCredits(detail.session.totalCredits)}</strong>
              <small>编队节点 {detail.fleet.length} 个</small>
            </div>
            <div className="jx-kpi-card">
              <span>耗时拆解（模型 / 工具）</span>
              <strong>{formatDurationCn(detail.session.llmMs)} / {formatDurationCn(detail.session.toolMs)}</strong>
              <small>累计 TTFT {detail.session.ttftMs} ms · 解码 {detail.session.decodeMs} ms</small>
            </div>
          </div>

          <Segments label="会话轨迹子视图" options={trajectoryTabs} value={subTab} change={setSubTab} underline />

          {subTab === 'records' && (
            <>
              {detail.records.length > 0 && (
                <div className="jx-traj-overview" role="region" aria-label="步骤耗时水平概览条">
                  <div className="jx-tools" style={{ justifyContent: 'space-between', fontSize: '12px' }}>
                    <span>时间概览（蓝=模型解码 · 橙=首字TTFT · 绿=工具执行 · 红=异常步骤）</span>
                    <span className="jx-muted">共 {detail.records.length} 条轨迹事件</span>
                  </div>
                  <div className="jx-traj-gantt">
                    {detail.records.map(r => {
                      const dur = Math.max(15, r.durationMs ?? 25)
                      const color = r.isError
                        ? '#ef4444'
                        : r.kind === 'tool' || r.kind === 'subtool'
                          ? '#10b981'
                          : r.kind === 'compacted'
                            ? '#a855f7'
                            : r.kind === 'message'
                              ? '#2563eb'
                              : '#94a3b8'
                      return (
                        <div
                          key={r.index}
                          className="jx-traj-seg"
                          title={`#${r.index} [Turn ${r.turn}/Step ${r.step}] ${r.kind}${r.toolName ? ` (${r.toolName})` : ''} · ${r.durationMs ?? 0}ms`}
                          style={{ flexGrow: Math.max(1, Math.round((dur / totalSpanMs) * 20)), backgroundColor: color }}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              <Table
                label="会话轨迹步骤账本"
                empty="该会话暂无详细步骤记录"
                columns={['#', '轮次 / 步骤', '记录类型', '模型或工具归属', 'Token 与积分明细', 'TTFT / 耗时', '状态与摘要']}
                rows={detail.records.map(r => ({
                  id: String(r.index),
                  cells: [
                    <code key="i">#{r.index}</code>,
                    `T${r.turn} · S${r.step}`,
                    <Badge
                      key="k"
                      tone={r.kind === 'message' ? 'blue' : r.kind === 'tool' ? 'green' : r.kind === 'compacted' ? 'amber' : 'neutral'}
                    >
                      {r.kind}
                    </Badge>,
                    r.kind === 'message'
                      ? <div key="src"><code>{r.model || 'chat-model'}</code>{r.upstreamId ? <div className="jx-muted">{r.upstreamId}</div> : null}</div>
                      : r.toolName
                        ? <div key="src"><code>{r.toolName}</code><div className="jx-muted">{r.sourceKind}: {r.sourceId}</div></div>
                        : '—',
                    r.inputTokens != null || r.outputTokens != null
                      ? (
                        <div key="tok">
                          <span>入 {formatTokensCn(r.inputTokens ?? 0)} · 出 {formatTokensCn(r.outputTokens ?? 0)}</span>
                          <div className="jx-muted">
                            缓 {formatTokensCn(r.cacheReadTokens ?? 0)} · 思 {formatTokensCn(r.reasoningTokens ?? 0)}
                            {r.credits != null ? ` · -${r.credits} 积分` : ''}
                          </div>
                        </div>
                      )
                      : '—',
                    r.durationMs != null
                      ? (
                        <div key="d">
                          <span>{r.durationMs} ms</span>
                          {r.ttftMs != null && <div className="jx-muted">TTFT {r.ttftMs} ms / 解码 {r.decodeMs ?? 0} ms</div>}
                        </div>
                      )
                      : '—',
                    <div key="st">
                      {r.isError
                        ? <Badge tone="red">失败 {r.errorCode || ''}</Badge>
                        : <Badge tone="green">正常</Badge>}
                      {r.summaryText && <div className="jx-muted" style={{ marginTop: '3px' }}>{r.summaryText}</div>}
                    </div>,
                  ],
                }))}
              />
            </>
          )}

          {subTab === 'context' && (
            <>
              {detail.composition && (
                <div className="jx-traj-overview">
                  <strong>当前会话上下文窗口构成</strong>
                  <div className="jx-tools">
                    <span>系统 {formatTokensCn(detail.composition.system)}</span> ·
                    <span>工具定义 {formatTokensCn(detail.composition.tools)}</span> ·
                    <span>用户 {formatTokensCn(detail.composition.user)}</span> ·
                    <span>注入 {formatTokensCn(detail.composition.inject)}</span> ·
                    <span>技能 {formatTokensCn(detail.composition.skill)}</span> ·
                    <span>工具结果 {formatTokensCn(detail.composition.toolCallResult)}</span> ·
                    <span>思考 {formatTokensCn(detail.composition.reasoning)}</span> ·
                    <span>回答 {formatTokensCn(detail.composition.answer)}</span>
                  </div>
                </div>
              )}
              <Table
                label="逐步骤上下文窗口演变"
                empty="暂无步骤级上下文水位快照"
                columns={['轮次 / 步骤', '当步输入上下文 Token', '单步增减（Delta）', '当步输出 Token', '关键里程碑']}
                rows={detail.contextTimeline.map((pt, idx) => ({
                  id: `${pt.turn}:${pt.step}:${idx}`,
                  cells: [
                    `Turn ${pt.turn} · Step ${pt.step}`,
                    <strong>{formatTokensCn(pt.promptTokens)}</strong>,
                    <span key="d" style={{ color: pt.deltaTokens < 0 ? '#0d9488' : undefined }}>
                      {pt.deltaTokens >= 0 ? `+${formatTokensCn(pt.deltaTokens)}` : formatTokensCn(pt.deltaTokens)}
                    </span>,
                    formatTokensCn(pt.outputTokens),
                    pt.milestones.length > 0
                      ? <div key="m" className="jx-tools">{pt.milestones.map(ms => <Badge key={ms} tone="amber">{ms}</Badge>)}</div>
                      : '—',
                  ],
                }))}
              />
            </>
          )}

          {subTab === 'fleet' && (
            <div className="jx-fleet-grid" role="region" aria-label="多智能体编队家族">
              {detail.fleet.map(node => (
                <article key={node.sessionId} className="jx-fleet-card">
                  <div className="jx-tools" style={{ justifyContent: 'space-between' }}>
                    <Badge tone={node.role === 'current' ? 'blue' : node.role === 'subagent' ? 'amber' : 'green'}>
                      {node.role === 'current' ? '当前查看会话' : node.role === 'root' ? '根主智能体' : node.role === 'parent' ? '父级会话' : '派生子智能体'}
                    </Badge>
                    <code>{node.sessionId.slice(0, 10)}</code>
                  </div>
                  <strong>{node.title}</strong>
                  <span className="jx-muted">
                    {node.turns} 轮 · {node.steps} 步 · {node.toolCalls} 次工具
                  </span>
                  <span className="jx-muted">
                    计费 {formatTokensCn(node.totalTokens)} Token · {formatCredits(node.totalCredits)}
                  </span>
                  {node.sessionId !== sessionId && (
                    <Button size="sm" variant="outline" onClick={() => onSwitchSession(node.sessionId)} icon={<Activity size={13} />}>
                      切换查看该智能体轨迹
                    </Button>
                  )}
                </article>
              ))}
            </div>
          )}

          {subTab === 'workspace' && (
            <div className="jx-split-panels">
              <article className="jx-service-card">
                <h3>
                  文件活动（读 {detail.workspaceActivity.filesRead} · 写 {detail.workspaceActivity.filesWritten} · +{detail.workspaceActivity.linesAdded}/-{detail.workspaceActivity.linesRemoved} 行）
                </h3>
                <Table
                  label="会话文件读写明细"
                  empty="该会话未记录文件读写"
                  columns={['文件路径', '读取 / 搜索', '写入次数', '净增删行']}
                  rows={detail.workspaceActivity.files.map(f => ({
                    id: f.path,
                    cells: [
                      <code key="p">{f.path}</code>,
                      `${f.reads} / ${f.searches}`,
                      String(f.writes),
                      `+${f.addedLines} / -${f.removedLines}`,
                    ],
                  }))}
                />
              </article>
              <article className="jx-service-card">
                <h3>
                  命令执行（共 {detail.workspaceActivity.commandsRun} 次 · 失败 {detail.workspaceActivity.commandsFailed} 次）
                </h3>
                <Table
                  label="会话命令执行摘要"
                  empty="该会话未记录终端命令执行"
                  columns={['程序', '命令（按隐私策略脱敏）', '耗时', '状态']}
                  rows={detail.workspaceActivity.commands.map((c, i) => ({
                    id: `${c.program}:${i}`,
                    cells: [
                      <code key="pr">{c.program}</code>,
                      <code key="cmd">{c.command}</code>,
                      `${c.durationMs} ms`,
                      c.ok ? <Badge tone="green">成功</Badge> : <Badge tone="red">失败</Badge>,
                    ],
                  }))}
                />
              </article>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
