import { useMemo, useRef, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Activity, AlertTriangle, ArrowRight, Coins, Cpu, Eye, Gauge,
  HelpCircle, Layers, RefreshCw, Search, ShieldCheck, Zap,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  AiCallLogItem,
  AiUsageAnalyticsOverview,
  AiUsageTimeBucket,
  AnalyticsGranularity,
  CreditsLedgerResponse,
  Member,
  OperationsApi,
  PromptCachingOverview,
  RateLimitsOverview,
  SessionTrajectoryDetail,
} from '@jx/console-workbench'
import {
  Badge, PagingBar, QuerySelect, ReadStatus, Segments, SpacePicker, Table,
  useRead, useSpace, Workspace,
} from '@jx/console-workbench'
import {
  AnalyticsTimeBar,
  computeWindowBounds,
  InteractiveTimeChart,
  QuotaWatermarkCell,
  Sparkline,
} from './AnalyticsWidgets'
import { formatCredits, formatDurationCn, formatTokensCn } from './UsageQuotas'

type DashboardTabId =
  | 'overview'
  | 'usage'
  | 'prompt-caching'
  | 'rate-limits'
  | 'compactions'
  | 'health-errors'
  | 'user-ledger'
  | 'call-logs'

const dashboardNavItems: readonly { id: DashboardTabId; label: string; shortLabel: string }[] = [
  { id: 'overview', label: '概览', shortLabel: '概览' },
  { id: 'usage', label: '使用情况与时序', shortLabel: '使用情况' },
  { id: 'prompt-caching', label: '提示缓存诊断', shortLabel: '提示缓存' },
  { id: 'rate-limits', label: '速率限制与配额', shortLabel: '速率限制' },
  { id: 'compactions', label: '上下文压缩与裁剪', shortLabel: '上下文压缩' },
  { id: 'health-errors', label: 'API 错误与健康度', shortLabel: '错误与健康' },
  { id: 'user-ledger', label: '个人画像与积分历史', shortLabel: '积分历史' },
  { id: 'call-logs', label: '详细调用日志', shortLabel: '详细调用日志' },
]

const comparePaneDashboards: readonly { id: string; name: string }[] = [
  { id: 'usage', name: '使用情况与时序' },
  { id: 'prompt-caching', name: '提示缓存诊断' },
  { id: 'rate-limits', name: '速率限制与配额' },
  { id: 'compactions', name: '上下文压缩与裁剪' },
  { id: 'health-errors', name: 'API 错误与服务健康' },
]

const dayWindows = [
  { id: '1', label: '近 1 天' },
  { id: '7', label: '近 7 天' },
  { id: '30', label: '近 30 天' },
  { id: '90', label: '近 90 天' },
] as const

const RUNTIME_HOST_OPTIONS = [
  { id: 'desktop', name: '桌面客户端（Desktop）' },
  { id: 'jx-sandbox', name: '云端沙箱（Jx-Sandbox）' },
]

const CALL_STATUS_OPTIONS = [
  { id: 'ok', name: '200 成功' },
  { id: 'rate_limited', name: '429 额度/速率拦截' },
  { id: 'error', name: '上游异常' },
  { id: 'cancelled', name: '客户端取消' },
]

const CALL_ROLE_OPTIONS = [
  { id: 'main', name: '主智能体（main）' },
  { id: 'subagent', name: '子智能体（subagent）' },
  { id: 'compaction', name: '上下文压缩' },
  { id: 'title', name: '标题生成' },
]

const CALL_TTFT_OPTIONS = [
  { id: '1000', name: 'TTFT ≥ 1,000 ms' },
  { id: '3000', name: 'TTFT ≥ 3,000 ms' },
  { id: '8000', name: 'TTFT ≥ 8,000 ms' },
]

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

function normalizeTimeSeries(analytics: AiUsageAnalyticsOverview | undefined): AiUsageTimeBucket[] {
  if (!analytics) return []
  if (analytics.timeSeries && analytics.timeSeries.length > 0) return analytics.timeSeries
  return (analytics.dailySeries ?? []).map(d => ({
    bucket: d.day,
    label: d.day.length >= 10 ? d.day.slice(5) : d.day,
    requests: d.requests,
    succeededRequests: d.requests,
    failedRequests: 0,
    rateLimitedRequests: 0,
    tokens: d.tokens,
    inputTokens: d.inputTokens,
    outputTokens: d.outputTokens,
    cacheReadTokens: d.cachedTokens,
    cacheWriteTokens: 0,
    uncachedInputTokens: Math.max(0, d.inputTokens - d.cachedTokens),
    reasoningTokens: d.reasoningTokens,
    credits: d.credits,
    avgTtftMs: d.avgTtftMs,
    p95TtftMs: d.avgTtftMs,
    tokensPerSec: 0,
    peakTpm: 0,
    tpmUtilizationPercent: 0,
    activeUsers: d.activeUsers,
  }))
}

function derivePromptCaching(analytics: AiUsageAnalyticsOverview | undefined): PromptCachingOverview | null {
  if (!analytics) return null
  if (analytics.promptCaching) return analytics.promptCaching
  const s = analytics.summary
  const uncached = Math.max(0, s.inputTokens - s.cacheReadTokens - s.cacheWriteTokens)
  const effWrites = s.cacheWriteTokens > 0 ? s.cacheWriteTokens : Math.max(1, s.inputTokens - s.cacheReadTokens)
  const rpw = s.cacheReadTokens > 0 ? Math.round((s.cacheReadTokens / effWrites) * 100) / 100 : 0
  return {
    cacheHitPercent: s.cacheHitPercent,
    readsPerWrite: rpw,
    inputTokens: s.inputTokens,
    cacheReadTokens: s.cacheReadTokens,
    cacheWriteTokens: s.cacheWriteTokens,
    uncachedInputTokens: uncached,
    estimatedSavedCredits: s.estimatedSavedCredits,
    byModel: analytics.models.map(m => {
      const mEffW = Math.max(1, m.inputTokens - m.cachedTokens)
      return {
        model: m.model,
        upstreamId: m.upstreamId,
        inputTokens: m.inputTokens,
        cacheReadTokens: m.cachedTokens,
        cacheWriteTokens: 0,
        uncachedTokens: Math.max(0, m.inputTokens - m.cachedTokens),
        hitPercent: m.cacheHitPercent,
        readsPerWrite: m.cachedTokens > 0 ? Math.round((m.cachedTokens / mEffW) * 100) / 100 : 0,
        savedCredits: 0,
      }
    }),
    diagnostics: [
      {
        code: 'prefix_reuse_health',
        severity: s.cacheHitPercent >= 60 ? 'good' : 'info',
        affectedCount: s.totalRequests,
        title: s.cacheHitPercent >= 60 ? '提示缓存前缀复用表现良好' : '提示缓存命中率仍有优化空间',
        detail: `当前输入缓存命中率 ${s.cacheHitPercent}%，平均每次缓存写入可支撑 ${rpw}× 缓存读取。`,
        recommendation: '保持系统提示词与 MCP 工具 Schema 顺序固定，避免在提示词头部注入动态时间戳。',
      },
    ],
  }
}

function deriveRateLimits(analytics: AiUsageAnalyticsOverview | undefined): RateLimitsOverview | null {
  if (!analytics) return null
  if (analytics.rateLimits) return analytics.rateLimits
  const s = analytics.summary
  return {
    configuredTpm: 200_000,
    recentTpm: 0,
    recentUtilizationPercent: 0,
    peakTpm: 0,
    peakUtilizationPercent: s.peakTpmUtilizationPercent ?? 0,
    minutesAtLimit: s.minutesAtRateLimit ?? (s.rateLimitedRequests > 0 ? 1 : 0),
    totalThrottledRequests: s.rateLimitedRequests,
    reasons: [
      { reason: 'tpm_rate_limit', label: '模型/网关 TPM 速率限流', count: 0, percent: 0 },
      { reason: 'member_quota_exhausted', label: '员工周期积分/Token 额度耗尽', count: s.rateLimitedRequests, percent: s.rateLimitedRequests > 0 ? 100 : 0 },
      { reason: 'upstream_rate_limit', label: '上游供应商 429 限流', count: 0, percent: 0 },
    ],
    byModel: analytics.models.map(m => ({
      model: m.model,
      configuredTpm: 200_000,
      hasExplicitLimit: false,
      peakTpm: 0,
      peakPercent: 0,
      throttledRequests: 0,
      totalRequests: m.requests,
    })),
    topThrottledEntities: [],
  }
}

function CompareDashboardPane({
  sideLabel,
  api,
  onAccessError,
  filterTenant,
  windowDays,
  cutoffDate,
  granularity,
  globalHost,
  globalModel,
  modelOptions,
}: {
  sideLabel: string
  api: Partial<OperationsApi>
  onAccessError(err: unknown): void
  filterTenant?: string
  windowDays: string
  cutoffDate: string
  granularity: AnalyticsGranularity
  globalHost: string
  globalModel: string
  modelOptions: { id: string; name: string }[]
}) {
  const [paneView, setPaneView] = useState<string>(sideLabel.includes('左') ? 'usage' : 'prompt-caching')
  const [sliceMode, setSliceMode] = useState<string>('')

  const effectiveHost = sliceMode === 'host:desktop' ? 'desktop' : sliceMode === 'host:jx-sandbox' ? 'jx-sandbox' : globalHost
  const effectiveModel = sliceMode.startsWith('model:') ? sliceMode.slice(6) : globalModel
  const bounds = cutoffDate ? computeWindowBounds(cutoffDate, Number(windowDays)) : undefined

  const paneState = useRead<AiUsageAnalyticsOverview>(
    `ai-compare:${sideLabel}:${filterTenant ?? 'all'}:${windowDays}:${cutoffDate}:${granularity}:${effectiveHost}:${effectiveModel}`,
    signal => api.aiUsageAnalytics?.({
      tenantId: filterTenant,
      days: Number(windowDays),
      from: bounds?.from,
      to: bounds?.to,
      granularity,
      runtimeHost: effectiveHost || undefined,
      model: effectiveModel || undefined,
    }, signal),
    onAccessError,
  )

  const data = paneState.data
  const buckets = useMemo(() => normalizeTimeSeries(data), [data])
  const caching = useMemo(() => derivePromptCaching(data), [data])
  const limits = useMemo(() => deriveRateLimits(data), [data])

  const sliceOptions = useMemo(() => [
    { id: 'host:desktop', name: '仅桌面端 (Desktop)' },
    { id: 'host:jx-sandbox', name: '仅云沙箱 (Jx-Sandbox)' },
    ...modelOptions.map(m => ({ id: `model:${m.id}`, name: `模型：${m.name}` })),
  ], [modelOptions])

  return (
    <section className="jx-compare-pane" aria-label={sideLabel}>
      <div className="jx-compare-pane-head">
        <strong>{sideLabel}</strong>
        <div className="jx-tools">
          <QuerySelect
            label="看板"
            ariaLabel={`${sideLabel}视图选择`}
            value={paneView}
            change={v => setPaneView(v || 'usage')}
            items={comparePaneDashboards.map(d => ({ id: d.id, name: d.name }))}
          />
          <QuerySelect
            label="切片"
            ariaLabel={`${sideLabel}对比切片`}
            value={sliceMode}
            change={setSliceMode}
            empty="继承全局筛选"
            items={sliceOptions}
          />
        </div>
      </div>

      <ReadStatus state={paneState} />

      {data && paneView === 'usage' && (
        <>
          <InteractiveTimeChart
            title={`${sideLabel} · Token 消耗时序`}
            headline={formatTokensCn(data.summary.totalTokens)}
            subtitle={`请求 ${data.summary.totalRequests.toLocaleString('zh-CN')} 次 · 积分 ${formatCredits(data.summary.totalCredits)}`}
            buckets={buckets}
            metric="tokens"
            formatValue={v => formatTokensCn(Math.round(v))}
          />
          <div style={{ padding: '0 16px 16px' }}>
            <Table
              label={`${sideLabel}模型明细`}
              columns={['模型', '请求', '计费 Token', '缓存命中', '结算积分']}
              rows={data.models.map(m => ({
                id: `${m.model}:${m.upstreamId}`,
                cells: [
                  <code key="m">{m.model}</code>,
                  m.requests.toLocaleString('zh-CN'),
                  formatTokensCn(m.tokens),
                  `${m.cacheHitPercent}%`,
                  formatCredits(m.credits),
                ],
              }))}
            />
          </div>
        </>
      )}

      {data && paneView === 'prompt-caching' && caching && (
        <>
          <InteractiveTimeChart
            title={`${sideLabel} · 缓存读取 Token`}
            headline={`${caching.readsPerWrite}× 读写复用`}
            subtitle={`缓存命中率 ${caching.cacheHitPercent}% · 约省 ${formatCredits(caching.estimatedSavedCredits)}`}
            buckets={buckets}
            metric="cacheReadTokens"
            primaryColor="#0d9488"
            formatValue={v => formatTokensCn(Math.round(v))}
          />
          <div className="jx-diag-list">
            {caching.diagnostics.map(d => (
              <div key={d.code} className="jx-diag-card" data-severity={d.severity}>
                <div className="jx-diag-title"><span>{d.title}</span></div>
                <div className="jx-diag-detail">{d.detail}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {data && paneView === 'rate-limits' && limits && (
        <InteractiveTimeChart
          title={`${sideLabel} · TPM 峰值利用率`}
          headline={`${limits.peakUtilizationPercent}%`}
          subtitle={`触顶时长 ${limits.minutesAtLimit} 分钟 · 限流 ${limits.totalThrottledRequests} 次`}
          buckets={buckets}
          metric="tpmUtilizationPercent"
          defaultChartType="line"
          allowGroupBy={false}
          ceilingValue={100}
          ceilingLabel="100% 容量上限"
          primaryColor="#f59e0b"
          formatValue={v => `${Math.round(v * 10) / 10}%`}
        />
      )}

      {data && paneView === 'compactions' && (
        <div className="jx-comp-panel">
          <strong>上下文自动压缩与裁剪概览</strong>
          <div className="jx-muted">
            压缩触发 {data.compactionAnalytics?.totalCompactions ?? 0} 次 · 受影响会话 {data.compactionAnalytics?.affectedSessionPercent ?? 0}% ·
            估算释放 {formatTokensCn(data.compactionAnalytics?.estimatedPrunedTokens ?? 0)} Token
          </div>
        </div>
      )}

      {data && paneView === 'health-errors' && (
        <InteractiveTimeChart
          title={`${sideLabel} · 异常与限流请求`}
          headline={`可用率 ${data.serviceHealth?.availabilityPercent ?? 100}%`}
          subtitle={`限流 ${data.summary.rateLimitedRequests} · 错误 ${data.summary.failedRequests} · 平均 TTFT ${data.summary.avgTtftMs} ms`}
          buckets={buckets}
          metric="failedAndThrottled"
          defaultGroupBy="status"
          primaryColor="#dc2626"
          formatValue={v => `${Math.round(v)}`}
        />
      )}
    </section>
  )
}

export function AiUsageAnalytics({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const [scope, setScope] = useState<'all' | 'tenant'>('all')
  const [windowDays, setWindowDays] = useState<'1' | '7' | '30' | '90'>('30')
  const [cutoffDate, setCutoffDate] = useState<string>('')
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('auto')
  const [tab, setTab] = useState<DashboardTabId>('overview')
  const [railOpen, setRailOpen] = useState(true)
  const [compareMode, setCompareMode] = useState(false)

  // 左轨持久上下文筛选器
  const [hostFilter, setHostFilter] = useState<string>('')
  const [modelFilter, setModelFilter] = useState<string>('')
  const [upstreamFilter, setUpstreamFilter] = useState<string>('')
  const [versionFilter, setVersionFilter] = useState<string>('')
  const [httpStatusFilter, setHttpStatusFilter] = useState<string>('')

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
  const dateBounds = useMemo(
    () => (cutoffDate ? computeWindowBounds(cutoffDate, Number(windowDays)) : undefined),
    [cutoffDate, windowDays],
  )

  const activeFilterCount = [
    scope === 'tenant' ? 'tenant' : '',
    hostFilter,
    modelFilter,
    upstreamFilter,
    versionFilter,
    httpStatusFilter,
  ].filter(Boolean).length

  function clearAllFilters() {
    setScope('all')
    setHostFilter('')
    setModelFilter('')
    setUpstreamFilter('')
    setVersionFilter('')
    setHttpStatusFilter('')
    setCallOffset(0)
  }

  const analyticsState = useRead<AiUsageAnalyticsOverview>(
    `ai-usage:${filterTenant ?? 'all'}:${windowDays}:${cutoffDate}:${granularity}:${hostFilter}:${modelFilter}:${upstreamFilter}:${versionFilter}:${httpStatusFilter}`,
    signal => api.aiUsageAnalytics?.({
      tenantId: filterTenant,
      days: Number(windowDays),
      from: dateBounds?.from,
      to: dateBounds?.to,
      granularity: granularity === 'auto' ? undefined : granularity,
      runtimeHost: hostFilter || undefined,
      model: modelFilter || undefined,
      upstreamId: upstreamFilter || undefined,
      dshVersion: versionFilter || undefined,
      httpStatus: httpStatusFilter ? Number(httpStatusFilter) : undefined,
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

  const lastModelOptions = useRef<{ id: string; name: string }[]>([])
  const lastUpstreamOptions = useRef<{ id: string; name: string }[]>([])
  const lastVersionOptions = useRef<{ id: string; name: string }[]>([])
  const lastStatusOptions = useRef<{ id: string; name: string }[]>([])

  if (analytics) {
    const modelsSrc = analytics.filterOptions?.models ?? [...new Set(analytics.models.map(m => m.model))]
    lastModelOptions.current = modelsSrc.map(m => ({ id: m, name: m }))
    const upSrc = analytics.filterOptions?.upstreams ?? [...new Set(analytics.models.map(m => m.upstreamId).filter(Boolean))]
    lastUpstreamOptions.current = upSrc.map(u => ({ id: u, name: u }))
    const verSrc = analytics.filterOptions?.dshVersions ?? [...new Set(analytics.users.map(u => u.dshVersion).filter(Boolean))]
    lastVersionOptions.current = verSrc.map(v => ({ id: v, name: `DSH ${v}` }))
    const stSrc = analytics.filterOptions?.httpStatuses ?? [200, 400, 401, 429, 500, 502]
    lastStatusOptions.current = stSrc.map(s => ({ id: String(s), name: `HTTP ${s}` }))
  }

  const modelOptions = lastModelOptions.current
  const upstreamOptions = lastUpstreamOptions.current
  const versionOptions = lastVersionOptions.current
  const statusOptions = lastStatusOptions.current

  const usersList = analytics?.users ?? []
  const effectiveSubject = selectedSubject || usersList[0]?.subject || membersState.data?.items[0]?.personId || ''

  const userAnalyticsState = useRead<AiUsageAnalyticsOverview>(
    tab === 'user-ledger' && effectiveSubject ? `ai-user:${filterTenant ?? 'all'}:${effectiveSubject}:${windowDays}:${cutoffDate}` : '',
    signal => (tab === 'user-ledger' && effectiveSubject)
      ? api.aiUsageAnalytics?.({
        tenantId: filterTenant,
        subject: effectiveSubject,
        days: Number(windowDays),
        from: dateBounds?.from,
        to: dateBounds?.to,
      }, signal)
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
      ? `call-logs:${filterTenant ?? 'all'}:${windowDays}:${cutoffDate}:${hostFilter}:${modelFilter}:${upstreamFilter}:${httpStatusFilter}:${callStatus}:${callRole}:${callMinTtft}:${callSearch.trim()}:${callOffset}`
      : '',
    signal => tab === 'call-logs'
      ? api.aiCallLogs?.({
        tenantId: filterTenant,
        days: Number(windowDays),
        from: dateBounds?.from,
        to: dateBounds?.to,
        runtimeHost: hostFilter || undefined,
        model: modelFilter || undefined,
        upstreamId: upstreamFilter || undefined,
        httpStatus: httpStatusFilter ? Number(httpStatusFilter) : undefined,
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
    setCompareMode(false)
    setTab('user-ledger')
  }

  function drillToCallLogsByStatus(httpCode?: number, statusKey?: string) {
    setCompareMode(false)
    if (httpCode) setHttpStatusFilter(String(httpCode))
    if (statusKey !== undefined) setCallStatus(statusKey)
    setCallOffset(0)
    setTab('call-logs')
  }

  const summary = analytics?.summary
  const timing = analytics?.timingBreakdown
  const totalTimingMs = Math.max(1, timing?.totalMs ?? 0)
  const timeBuckets = useMemo(() => normalizeTimeSeries(analytics), [analytics])
  const caching = useMemo(() => derivePromptCaching(analytics), [analytics])
  const rateLimits = useMemo(() => deriveRateLimits(analytics), [analytics])
  const compactions = analytics?.compactionAnalytics
  const apiErrors = analytics?.apiErrors
  const serviceHealth = analytics?.serviceHealth
  const agentSplit = analytics?.agentAndSandboxSplit

  const tokenSparkValues = useMemo(() => timeBuckets.map(b => b.tokens), [timeBuckets])
  const creditSparkValues = useMemo(() => timeBuckets.map(b => b.credits), [timeBuckets])
  const cacheSparkValues = useMemo(() => timeBuckets.map(b => b.cacheReadTokens), [timeBuckets])
  const tpmSparkValues = useMemo(() => timeBuckets.map(b => b.tpmUtilizationPercent), [timeBuckets])
  const errorSparkValues = useMemo(() => timeBuckets.map(b => b.failedRequests + b.rateLimitedRequests), [timeBuckets])
  const ttftSparkValues = useMemo(() => timeBuckets.map(b => b.avgTtftMs), [timeBuckets])

  const showStatusFacet = tab === 'health-errors' || tab === 'call-logs' || Boolean(httpStatusFilter)

  return (
    <Workspace title="AI 用量分析">
      <div className="jx-work-toolbar jx-work-title">
        <div>
          <h2>AI 用量深度分析、积分历史与会话调用轨迹中心</h2>
          <p className="jx-muted">
            融合平台网关多粒度时序、提示缓存复用诊断、速率水位与 8 类上下文拆解，支持同屏对比与穿透至单次调用轨迹。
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

      <AnalyticsTimeBar
        windowOptions={dayWindows}
        windowDays={windowDays}
        onWindowDaysChange={v => setWindowDays(v as '1' | '7' | '30' | '90')}
        cutoffDate={cutoffDate}
        onCutoffDateChange={setCutoffDate}
        granularity={granularity}
        onGranularityChange={setGranularity}
        compareActive={compareMode}
        onToggleCompare={() => setCompareMode(v => !v)}
        activeFilterCount={activeFilterCount}
        railOpen={railOpen}
        onToggleRail={() => setRailOpen(v => !v)}
      />

      {compareMode ? (
        <div className="jx-compare-split" role="region" aria-label="对比仪表板分屏视图">
          <CompareDashboardPane
            sideLabel="左侧仪表板"
            api={api}
            onAccessError={onAccessError}
            filterTenant={filterTenant}
            windowDays={windowDays}
            cutoffDate={cutoffDate}
            granularity={granularity === 'auto' ? '1d' : granularity}
            globalHost={hostFilter}
            globalModel={modelFilter}
            modelOptions={modelOptions}
          />
          <CompareDashboardPane
            sideLabel="右侧仪表板"
            api={api}
            onAccessError={onAccessError}
            filterTenant={filterTenant}
            windowDays={windowDays}
            cutoffDate={cutoffDate}
            granularity={granularity === 'auto' ? '1d' : granularity}
            globalHost={hostFilter}
            globalModel={modelFilter}
            modelOptions={modelOptions}
          />
        </div>
      ) : (
        <div className={railOpen ? 'jx-analytics-shell' : 'jx-analytics-shell rail-collapsed'}>
          {railOpen && (
            <aside className="jx-analytics-rail" aria-label="分析仪表板和筛选条件">
              <nav className="jx-analytics-rail-section" aria-label="AI 分析专项仪表板">
                <div className="jx-analytics-rail-head">
                  <span>仪表板</span>
                  {analytics?.effectiveGranularity && (
                    <Badge tone="neutral">{analytics.effectiveGranularity}</Badge>
                  )}
                </div>
                {dashboardNavItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className={tab === item.id ? 'jx-analytics-nav-btn active' : 'jx-analytics-nav-btn'}
                    aria-current={tab === item.id ? 'page' : undefined}
                    onClick={() => setTab(item.id)}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>

              <div className="jx-analytics-rail-section" role="region" aria-label="AI 用量全局筛选栏">
                <div className="jx-analytics-rail-head">
                  <span>筛选条件{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                  {activeFilterCount > 0 && (
                    <button type="button" className="jx-analytics-clear-btn" onClick={clearAllFilters}>
                      清除筛选
                    </button>
                  )}
                </div>

                <div className="jx-analytics-facets">
                  <Segments
                    label="分析范围"
                    options={[
                      { id: 'all', label: '全平台' },
                      { id: 'tenant', label: '指定空间' },
                    ]}
                    value={scope}
                    change={setScope}
                  />
                  {scope === 'tenant' && (
                    <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />
                  )}
                  <QuerySelect
                    label="运行载体"
                    ariaLabel="运行载体筛选"
                    value={hostFilter}
                    change={v => { setHostFilter(v); setCallOffset(0) }}
                    empty="全部载体"
                    items={RUNTIME_HOST_OPTIONS}
                  />
                  <QuerySelect
                    label="逻辑模型"
                    ariaLabel="逻辑模型筛选"
                    value={modelFilter}
                    change={v => { setModelFilter(v); setCallOffset(0) }}
                    empty="全部模型"
                    items={modelOptions}
                  />
                  {upstreamOptions.length > 0 && (
                    <QuerySelect
                      label="推理上游"
                      ariaLabel="推理上游筛选"
                      value={upstreamFilter}
                      change={v => { setUpstreamFilter(v); setCallOffset(0) }}
                      empty="全部上游"
                      items={upstreamOptions}
                    />
                  )}
                  {versionOptions.length > 0 && (
                    <QuerySelect
                      label="DSH 版本"
                      ariaLabel="DSH 版本筛选"
                      value={versionFilter}
                      change={v => { setVersionFilter(v); setCallOffset(0) }}
                      empty="全部版本"
                      items={versionOptions}
                    />
                  )}
                  {showStatusFacet && (
                    <QuerySelect
                      label="HTTP 状态码"
                      ariaLabel="HTTP 状态码筛选"
                      value={httpStatusFilter}
                      change={v => { setHttpStatusFilter(v); setCallOffset(0) }}
                      empty="全部状态码"
                      items={statusOptions}
                    />
                  )}
                </div>
              </div>
            </aside>
          )}

          <div className="jx-analytics-main">
            <ReadStatus state={analyticsState} />

            {/* ── 1. 概览（双列细线火花线 Bento 钻取网格 + 8 类上下文构成 + 时间分配 + 个人水位榜） ── */}
            {tab === 'overview' && (
              <>
                <div className="jx-bento-grid" role="region" aria-label="AI 用量深度指标卡">
                  <button type="button" className="jx-bento-card" onClick={() => setTab('usage')}>
                    <div className="jx-bento-top">
                      <div>
                        <span className="jx-bento-label">计费总 Token</span>
                        <div className="jx-bento-value">{formatTokensCn(summary?.totalTokens ?? 0)}</div>
                      </div>
                      <Badge tone="blue">查看时序</Badge>
                    </div>
                    <div className="jx-bento-spark-row">
                      <span className="jx-bento-sub">
                        输入 {formatTokensCn(summary?.inputTokens ?? 0)} · 输出 {formatTokensCn(summary?.outputTokens ?? 0)} · 思考 {formatTokensCn(summary?.reasoningTokens ?? 0)}
                      </span>
                      <Sparkline values={tokenSparkValues} color="#2563eb" width={116} height={32} />
                    </div>
                  </button>

                  <button type="button" className="jx-bento-card" onClick={() => setTab('usage')}>
                    <div className="jx-bento-top">
                      <div>
                        <span className="jx-bento-label">结算消耗积分与配额池</span>
                        <div className="jx-bento-value">{formatCredits(summary?.totalCredits ?? 0)}</div>
                      </div>
                      <Badge tone="neutral">活跃 {summary?.activeUsers ?? 0} 人</Badge>
                    </div>
                    <div className="jx-bento-spark-row">
                      <span className="jx-bento-sub">
                        同期额度池配额 {formatCredits(summary?.grantedPoolCredits ?? 0)}
                        {(summary?.sandboxContainerMinutes ?? 0) > 0 ? ` · 沙箱 ${summary?.sandboxContainerMinutes} 分钟` : ''}
                      </span>
                      <Sparkline values={creditSparkValues} color="#7c3aed" width={116} height={32} />
                    </div>
                  </button>

                  <button type="button" className="jx-bento-card" onClick={() => setTab('prompt-caching')}>
                    <div className="jx-bento-top">
                      <div>
                        <span className="jx-bento-label">提示缓存命中率与读写倍数</span>
                        <div className="jx-bento-value">
                          {summary?.cacheHitPercent ?? 0}% · {caching?.readsPerWrite ?? 0}×
                        </div>
                      </div>
                      <Badge tone="green">缓存诊断</Badge>
                    </div>
                    <div className="jx-bento-spark-row">
                      <span className="jx-bento-sub">
                        命中 {formatTokensCn(summary?.cacheReadTokens ?? 0)} · 约省 {formatCredits(summary?.estimatedSavedCredits ?? 0)}
                      </span>
                      <Sparkline values={cacheSparkValues} color="#0d9488" width={116} height={32} />
                    </div>
                  </button>

                  <button type="button" className="jx-bento-card" onClick={() => setTab('rate-limits')}>
                    <div className="jx-bento-top">
                      <div>
                        <span className="jx-bento-label">速率限制峰值利用率 (TPM)</span>
                        <div className="jx-bento-value">
                          {rateLimits?.peakUtilizationPercent ?? 0}% · 触顶 {rateLimits?.minutesAtLimit ?? 0} 分钟
                        </div>
                      </div>
                      <Badge tone={(rateLimits?.totalThrottledRequests ?? 0) > 0 ? 'amber' : 'neutral'}>
                        限流 {summary?.rateLimitedRequests ?? 0}
                      </Badge>
                    </div>
                    <div className="jx-bento-spark-row">
                      <span className="jx-bento-sub">
                        配置总容量 {formatTokensCn(rateLimits?.configuredTpm ?? 0)}/分 · 点击查看 429 归因
                      </span>
                      <Sparkline values={tpmSparkValues} color="#f59e0b" ceilingValue={100} width={116} height={32} />
                    </div>
                  </button>

                  <button type="button" className="jx-bento-card" onClick={() => setTab('health-errors')}>
                    <div className="jx-bento-top">
                      <div>
                        <span className="jx-bento-label">请求数、成功率与 API 错误</span>
                        <div className="jx-bento-value">
                          {(summary?.totalRequests ?? 0).toLocaleString('zh-CN')} · {summary?.successRatePercent ?? 100}%
                        </div>
                      </div>
                      <Badge tone={(summary?.failedRequests ?? 0) > 0 ? 'red' : 'green'}>
                        失败 {summary?.failedRequests ?? 0}
                      </Badge>
                    </div>
                    <div className="jx-bento-spark-row">
                      <span className="jx-bento-sub">
                        限流 {summary?.rateLimitedRequests ?? 0} · 失败 {summary?.failedRequests ?? 0} · 取消 {summary?.cancelledRequests ?? 0}
                      </span>
                      <Sparkline values={errorSparkValues} variant="bar" color="#dc2626" width={116} height={32} />
                    </div>
                  </button>

                  <button type="button" className="jx-bento-card" onClick={() => setTab('health-errors')}>
                    <div className="jx-bento-top">
                      <div>
                        <span className="jx-bento-label">服务可用率与首字延迟 TTFT / 吞吐</span>
                        <div className="jx-bento-value">
                          {summary?.avgTtftMs ?? 0} ms · {summary?.avgDecodeTokensPerSec ?? 0} tok/s
                        </div>
                      </div>
                      <Badge tone="green">可用率 {serviceHealth?.availabilityPercent ?? 100}%</Badge>
                    </div>
                    <div className="jx-bento-spark-row">
                      <span className="jx-bento-sub">
                        P50 {summary?.p50TtftMs ?? 0} ms · P95 {summary?.p95TtftMs ?? 0} ms · 压缩会话 {compactions?.affectedSessions ?? 0} 个
                      </span>
                      <Sparkline values={ttftSparkValues} color="#0284c7" width={116} height={32} />
                    </div>
                  </button>
                </div>

                {analytics && (
                  <div className="jx-comp-panel" role="region" aria-label="8 类上下文 Token 去向构成">
                    <div className="jx-tools" style={{ justifyContent: 'space-between' }}>
                      <strong>计费 Token 8 类上下文构成拆解（定位有效产出 vs 工具 Schema 与历史重放开销）</strong>
                      <div className="jx-tools">
                        <span className="jx-muted">活跃会话 {summary?.activeSessions ?? 0} 个 · 活跃员工 {summary?.activeUsers ?? 0} 人</span>
                        <Button size="sm" variant="ghost" onClick={() => setTab('compactions')}>
                          压缩与裁剪详情 ({compactions?.totalCompactions ?? 0})
                        </Button>
                      </div>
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
                    '趋势',
                    '会话 / 轮次 / 工具',
                    '请求次数',
                    '总 Token（含思考）',
                    '缓存命中 / 复用',
                    '期间消耗积分',
                    '本周期已用 / 限额',
                    '版本与载体',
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
                        <Sparkline key="sp" values={u.dailySparkline ?? tokenSparkValues} color="#2563eb" width={78} height={24} />,
                        `${u.sessions} 会话 / ${u.turns} 轮 / ${u.toolCalls} 工具`,
                        <div>
                          <span>{u.requests.toLocaleString('zh-CN')}</span>
                          {(u.rateLimitedRequests ?? 0) > 0 && <div className="jx-muted">限流 {u.rateLimitedRequests}</div>}
                        </div>,
                        <div>
                          <strong>{formatTokensCn(u.totalTokens)}</strong>
                          {u.reasoningTokens > 0 && <div className="jx-muted">思考 {formatTokensCn(u.reasoningTokens)}</div>}
                        </div>,
                        <div>
                          <span>{u.cacheHitPercent}%</span>
                          {u.cacheReadsPerWrite !== undefined && <div className="jx-muted">{u.cacheReadsPerWrite}× 复用</div>}
                        </div>,
                        <strong key="cr">{formatCredits(u.totalCredits)}</strong>,
                        <QuotaWatermarkCell
                          key="wm"
                          used={u.usedCycleCredits ?? u.totalCredits}
                          limit={u.cycleCreditLimit}
                          formatAmount={formatCredits}
                        />,
                        <div>
                          <code>{u.dshVersion}</code>
                          <div className="jx-muted">{u.runtimeHost === 'jx-sandbox' ? 'Jx-Sandbox 沙箱' : '桌面端'} · {u.avgTtftMs} ms</div>
                        </div>,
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

            {/* ── 2. 使用情况与时序（多粒度分组图表 + 智能体循环 vs 直连 API / 沙箱容器时长） ── */}
            {tab === 'usage' && (
              <>
                <div className="jx-kpi-strip" role="region" aria-label="智能体与载体流量拆分">
                  <div className="jx-kpi-card">
                    <span>智能体会话循环请求</span>
                    <strong>{(agentSplit?.agentRequests ?? summary?.totalRequests ?? 0).toLocaleString('zh-CN')}</strong>
                    <small>派生子智能体请求 {agentSplit?.subagentRequests ?? 0} 次 · 携带工具 {agentSplit?.toolBearingRequests ?? 0} 次</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>直接无状态 API 调用</span>
                    <strong>{(agentSplit?.directApiRequests ?? 0).toLocaleString('zh-CN')}</strong>
                    <small>单轮直连补全或嵌入请求</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>Jx-Sandbox 托管容器活跃时长</span>
                    <strong>{agentSplit?.sandboxContainerMinutes ?? summary?.sandboxContainerMinutes ?? 0} 分钟</strong>
                    <small>沙箱请求 {agentSplit?.sandboxRequests ?? 0} 次 · 桌面端请求 {agentSplit?.desktopRequests ?? 0} 次</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>期间结算总积分</span>
                    <strong>{formatCredits(summary?.totalCredits ?? 0)}</strong>
                    <small>缓存累计节省 {formatCredits(summary?.estimatedSavedCredits ?? 0)}</small>
                  </div>
                </div>

                <InteractiveTimeChart
                  title="Token 用量时序分析"
                  headline={formatTokensCn(summary?.totalTokens ?? 0)}
                  subtitle={`输入 ${formatTokensCn(summary?.inputTokens ?? 0)} · 输出 ${formatTokensCn(summary?.outputTokens ?? 0)} · 思考 ${formatTokensCn(summary?.reasoningTokens ?? 0)}`}
                  buckets={timeBuckets}
                  metric="tokens"
                  defaultGroupBy="model"
                  formatValue={v => formatTokensCn(Math.round(v))}
                />

                <InteractiveTimeChart
                  title="结算积分消耗趋势"
                  headline={formatCredits(summary?.totalCredits ?? 0)}
                  subtitle="支持切换按逻辑模型或运行载体分组对比"
                  buckets={timeBuckets}
                  metric="credits"
                  defaultChartType="line"
                  primaryColor="#7c3aed"
                  formatValue={v => formatCredits(Math.round(v * 100) / 100)}
                />
              </>
            )}

            {/* ── 3. 提示缓存诊断（对标 OpenAI Prompt Caching：读写复用倍数 Reads/Write × + 失效根因诊断） ── */}
            {tab === 'prompt-caching' && caching && (
              <>
                <div className="jx-kpi-strip" role="region" aria-label="提示缓存核心指标">
                  <div className="jx-kpi-card">
                    <span>每次写入对应的缓存读取次数</span>
                    <strong>{caching.readsPerWrite}×</strong>
                    <small>衡量固定前缀在多轮 Agent 循环中的真实复用回报倍数</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>缓存读取占比（命中率）</span>
                    <strong>{caching.cacheHitPercent}%</strong>
                    <small>缓存读取 {formatTokensCn(caching.cacheReadTokens)}</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>缓存写入 / 未缓存输入</span>
                    <strong>{formatTokensCn(caching.cacheWriteTokens)} / {formatTokensCn(caching.uncachedInputTokens)}</strong>
                    <small>总输入 {formatTokensCn(caching.inputTokens)}</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>缓存净节省结算积分</span>
                    <strong>{formatCredits(caching.estimatedSavedCredits)}</strong>
                    <small>按缓存读取折扣率折算</small>
                  </div>
                </div>

                <InteractiveTimeChart
                  title="提示缓存读取 Token 时序"
                  headline={formatTokensCn(caching.cacheReadTokens)}
                  subtitle={`读写复用倍数 ${caching.readsPerWrite}× · 未缓存输入 ${formatTokensCn(caching.uncachedInputTokens)}`}
                  buckets={timeBuckets}
                  metric="cacheReadTokens"
                  primaryColor="#0d9488"
                  formatValue={v => formatTokensCn(Math.round(v))}
                />

                <div style={{ padding: '4px 20px 8px' }}>
                  <h3><Zap size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />提示缓存失效与前缀健康诊断</h3>
                </div>
                <div className="jx-diag-list" role="region" aria-label="提示缓存诊断建议">
                  {caching.diagnostics.map(diag => (
                    <article key={diag.code} className="jx-diag-card" data-severity={diag.severity}>
                      <div className="jx-diag-title">
                        <span>{diag.title}</span>
                        <Badge tone={diag.severity === 'good' ? 'green' : diag.severity === 'warn' ? 'amber' : 'blue'}>
                          涉及 {diag.affectedCount} 项
                        </Badge>
                      </div>
                      <p className="jx-diag-detail">{diag.detail}</p>
                      <div className="jx-diag-rec">调优建议：{diag.recommendation}</div>
                    </article>
                  ))}
                </div>

                <Table
                  label="各逻辑模型提示缓存复用回报明细"
                  empty="所选周期内暂无模型输入缓存数据"
                  columns={['逻辑模型 / 上游', '总输入 Token', '缓存读取 Token', '缓存写入 Token', '未缓存输入', '命中率', '读写复用倍数', '约省积分']}
                  rows={caching.byModel.map(m => ({
                    id: `${m.model}:${m.upstreamId}`,
                    cells: [
                      <div key="m"><code>{m.model}</code><div className="jx-muted">{m.upstreamId}</div></div>,
                      formatTokensCn(m.inputTokens),
                      <strong>{formatTokensCn(m.cacheReadTokens)}</strong>,
                      formatTokensCn(m.cacheWriteTokens),
                      formatTokensCn(m.uncachedTokens),
                      `${m.hitPercent}%`,
                      <Badge key="rpw" tone={m.readsPerWrite >= 2 ? 'green' : 'neutral'}>{m.readsPerWrite}×</Badge>,
                      formatCredits(m.savedCredits),
                    ],
                  }))}
                />
              </>
            )}

            {/* ── 4. 速率限制与配额（对标 OpenAI Rate Limits：TPM 水位 100% 虚线 + 触顶时长 + 429 双源归因） ── */}
            {tab === 'rate-limits' && rateLimits && (
              <>
                <div className="jx-kpi-strip" role="region" aria-label="速率限制与容量水位">
                  <div className="jx-kpi-card">
                    <span>最近观测到的用量 (TPM)</span>
                    <strong>{rateLimits.recentUtilizationPercent}%</strong>
                    <small>{formatTokensCn(rateLimits.recentTpm)} / {formatTokensCn(rateLimits.configuredTpm)} Token/分</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>峰值用量 (TPM)</span>
                    <strong>{rateLimits.peakUtilizationPercent}%</strong>
                    <small>峰值吞吐 {formatTokensCn(rateLimits.peakTpm)} Token/分</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>达到限额的时长 (TPM)</span>
                    <strong>{rateLimits.minutesAtLimit} 分钟</strong>
                    <small>利用率 ≥ 90% 或发生 429 拦截的分钟桶数</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>受速率或配额限制请求</span>
                    <strong>{rateLimits.totalThrottledRequests.toLocaleString('zh-CN')}</strong>
                    <small>
                      <button
                        type="button"
                        className="jx-analytics-clear-btn"
                        onClick={() => drillToCallLogsByStatus(429, 'rate_limited')}
                      >
                        穿透查看全部 429 调用日志 →
                      </button>
                    </small>
                  </div>
                </div>

                <InteractiveTimeChart
                  title="已用 Token 容量水位 (TPM %)"
                  headline={`峰值 ${rateLimits.peakUtilizationPercent}%`}
                  subtitle="红色虚线代表 100% 配置容量上限；建议切换至 1 小时或 1 分钟粒度排查瞬时尖峰"
                  buckets={timeBuckets}
                  metric="tpmUtilizationPercent"
                  defaultChartType="line"
                  allowGroupBy={false}
                  ceilingValue={100}
                  ceilingLabel="100% 容量上限"
                  primaryColor="#f59e0b"
                  formatValue={v => `${Math.round(v * 10) / 10}%`}
                />

                <div className="jx-split-panels">
                  <article className="jx-service-card">
                    <h3><Gauge size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />请求受限的原因（429 双源归因）</h3>
                    <Table
                      label="429 限流原因归因"
                      columns={['限流拦截来源', '受限请求数', '占比', '治理动作建议']}
                      rows={rateLimits.reasons.map(r => ({
                        id: r.reason,
                        cells: [
                          <strong key="l">{r.label}</strong>,
                          r.count.toLocaleString('zh-CN'),
                          `${r.percent}%`,
                          r.reason === 'member_quota_exhausted'
                            ? '前往「额度档位管理」提档或发放积分加油包'
                            : r.reason === 'tpm_rate_limit'
                              ? '调高模型组每分钟 Token 限额 (TPM)'
                              : '增加同逻辑模型备用上游轮询密钥',
                        ],
                      }))}
                    />
                  </article>

                  <article className="jx-service-card">
                    <h3>超限最多的对象（员工与模型）</h3>
                    <Table
                      label="超限最多的对象"
                      empty="所选时间范围内无受限对象"
                      columns={['对象类型', '对象名称', '429 拦截次数', '受限占比']}
                      rows={rateLimits.topThrottledEntities.map(ent => ({
                        id: `${ent.kind}:${ent.id}`,
                        cells: [
                          <Badge key="k" tone={ent.kind === 'user' ? 'blue' : 'amber'}>{ent.kind === 'user' ? '员工' : '模型'}</Badge>,
                          <strong key="n">{ent.label}</strong>,
                          ent.count.toLocaleString('zh-CN'),
                          `${ent.percent}%`,
                        ],
                      }))}
                    />
                  </article>
                </div>

                <Table
                  label="各逻辑模型每分钟 Token 容量水位明细"
                  empty="暂无模型容量观测记录"
                  columns={['逻辑模型', '限额来源', '峰值 TPM / 上限容量', '受限请求数']}
                  rows={rateLimits.byModel.map(m => ({
                    id: m.model,
                    cells: [
                      <code key="m">{m.model}</code>,
                      m.hasExplicitLimit ? <Badge tone="blue">管理员显式配置</Badge> : <Badge tone="neutral">按模型规格推导</Badge>,
                      <QuotaWatermarkCell
                        key="bar"
                        used={m.peakTpm}
                        limit={m.configuredTpm}
                        formatAmount={v => formatTokensCn(Math.round(v))}
                      />,
                      m.throttledRequests > 0 ? <Badge tone="amber">{m.throttledRequests} 次受限</Badge> : '0',
                    ],
                  }))}
                />
              </>
            )}

            {/* ── 5. 上下文压缩与裁剪（对标 OpenAI Reasoning Removals：DSH Compaction + 跨轮思考裁剪） ── */}
            {tab === 'compactions' && (
              <>
                <div className="jx-kpi-strip" role="region" aria-label="上下文压缩与推理裁剪概览">
                  <div className="jx-kpi-card">
                    <span>受影响会话占比</span>
                    <strong>{compactions?.affectedSessionPercent ?? 0}%</strong>
                    <small>{compactions?.affectedSessions ?? 0} / {compactions?.totalSessions ?? summary?.activeSessions ?? 0} 个活跃会话触发压缩</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>累计自动压缩次数</span>
                    <strong>{(compactions?.totalCompactions ?? 0).toLocaleString('zh-CN')}</strong>
                    <small>DSH 运行时上下文窗口自动折叠摘要</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>平均首次触发压缩轮次</span>
                    <strong>{(compactions?.avgFirstCompactionTurn ?? 0) > 0 ? `第 ${compactions?.avgFirstCompactionTurn} 轮` : '—'}</strong>
                    <small>过早压缩会重置前缀缓存，建议保持 ≥ 6 轮</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>压缩与跨轮推理裁剪释放</span>
                    <strong>{formatTokensCn(compactions?.estimatedPrunedTokens ?? 0)}</strong>
                    <small>含跨轮历史思考块移除 {formatTokensCn(compactions?.prunedReasoningTokens ?? 0)}</small>
                  </div>
                </div>

                <div className="jx-diag-list">
                  <article className="jx-diag-card" data-severity="info">
                    <div className="jx-diag-title">
                      <span><Cpu size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />保持请求前缀不变以兼顾压缩与提示缓存</span>
                      <Badge tone="blue">最佳实践</Badge>
                    </div>
                    <p className="jx-diag-detail">
                      多轮智能体循环中，跨轮移除旧的深度思考块（Reasoning）只裁剪助手历史输出尾部，不会破坏头部系统与工具前缀；而全量上下文压缩（Compaction）会生成新摘要前缀。
                    </p>
                    <div className="jx-diag-rec">
                      建议：优先折叠早期超大工具返回结果（Tool Results），在窗口达到 80% 水位时集中执行一次 Compaction，避免每轮微调历史消息。
                    </div>
                  </article>
                </div>

                <Table
                  label="上下文压缩与历史内容移除原因分布"
                  columns={['触发机制 / 移除原因', '触发次数 / 会话数', '信号占比']}
                  rows={(compactions?.reasons ?? []).map(r => ({
                    id: r.reason,
                    cells: [
                      <strong key="l">{r.label}</strong>,
                      r.count.toLocaleString('zh-CN'),
                      `${r.percent}%`,
                    ],
                  }))}
                />

                <Table
                  label="触发上下文压缩的长链路会话（点击穿透检查轨迹压缩点）"
                  empty="所选时间范围内暂无触发自动压缩的会话"
                  columns={['任务会话标题', '员工 / 载体', '总轮次', '压缩次数 / 首压轮次', '估算释放 Token', '会话总 Token / 积分', '轨迹检查']}
                  rows={(compactions?.sessions ?? []).map(s => ({
                    id: s.sessionId,
                    cells: [
                      <strong key="t">{s.title}</strong>,
                      <div key="u">
                        <span>{s.displayName || s.subject}</span>
                        <div className="jx-muted">{s.runtimeHost === 'jx-sandbox' ? 'Jx-Sandbox' : '桌面端'}</div>
                      </div>,
                      `${s.turns} 轮`,
                      <Badge key="c" tone="amber">{s.compactions} 次（Turn {s.firstCompactionTurn}）</Badge>,
                      formatTokensCn(s.estimatedPrunedTokens),
                      `${formatTokensCn(s.totalTokens)} / ${formatCredits(s.totalCredits)}`,
                      <Button
                        key="go"
                        size="sm"
                        variant="outline"
                        icon={<Layers size={14} />}
                        onClick={() => setTrajectoryTarget({ sessionId: s.sessionId, tenantId: s.tenantId })}
                      >
                        查看轨迹
                      </Button>,
                    ],
                  }))}
                />
              </>
            )}

            {/* ── 6. API 错误与健康度（对标 OpenAI API Errors + Service Health） ── */}
            {tab === 'health-errors' && (
              <>
                <div className="jx-kpi-strip" role="region" aria-label="服务运行状况与错误汇总">
                  <div className="jx-kpi-card">
                    <span>组织网关正常运行可用率</span>
                    <strong>{serviceHealth?.availabilityPercent ?? 100}%</strong>
                    <small>服务端 5xx 错误 {serviceHealth?.server5xxCount ?? 0} 次</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>API 错误与限流总数</span>
                    <strong>{apiErrors?.totalErrors ?? ((summary?.failedRequests ?? 0) + (summary?.rateLimitedRequests ?? 0))}</strong>
                    <small>占总请求 {apiErrors?.errorRatePercent ?? 0}%（客户端 4xx：{serviceHealth?.client4xxCount ?? 0} · 限流 429：{serviceHealth?.rateLimited429Count ?? 0}）</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>首个 Token 响应时间 (TTFT)</span>
                    <strong>{summary?.avgTtftMs ?? 0} ms</strong>
                    <small>P50 {summary?.p50TtftMs ?? 0} ms · P95 {summary?.p95TtftMs ?? 0} ms</small>
                  </div>
                  <div className="jx-kpi-card">
                    <span>流式 Token 生成速率</span>
                    <strong>{summary?.avgDecodeTokensPerSec ?? 0} tok/s</strong>
                    <small>平均吞吐速率</small>
                  </div>
                </div>

                <InteractiveTimeChart
                  title="API 错误与限流时序分布"
                  headline={`${apiErrors?.totalErrors ?? 0} 次异常响应`}
                  subtitle="默认按 HTTP 状态码堆叠展示；可在左侧筛选栏按特定 HTTP 状态码过滤"
                  buckets={timeBuckets}
                  metric="failedAndThrottled"
                  defaultGroupBy="status"
                  primaryColor="#dc2626"
                  formatValue={v => `${Math.round(v)}`}
                />

                <div className="jx-split-panels">
                  <article className="jx-service-card">
                    <h3><AlertTriangle size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />按 HTTP 状态码拆解</h3>
                    <Table
                      label="HTTP 错误状态码分布"
                      empty="所选周期内无 HTTP 4xx/5xx 异常响应"
                      columns={['状态码', '分类说明', '次数', '占比', '日志下钻']}
                      rows={(apiErrors?.byStatusCode ?? []).map(st => ({
                        id: String(st.httpStatus),
                        cells: [
                          <Badge key="c" tone={st.httpStatus === 429 ? 'amber' : 'red'}>HTTP {st.httpStatus}</Badge>,
                          st.category,
                          st.count.toLocaleString('zh-CN'),
                          `${st.percent}%`,
                          <Button
                            key="d"
                            size="sm"
                            variant="ghost"
                            onClick={() => drillToCallLogsByStatus(st.httpStatus, st.httpStatus === 429 ? 'rate_limited' : 'error')}
                          >
                            查看日志
                          </Button>,
                        ],
                      }))}
                    />
                  </article>

                  <article className="jx-service-card">
                    <h3>错误最多的对象（模型上游与员工）</h3>
                    <Table
                      label="Top 错误源排行"
                      empty="所选周期内无错误贡献对象"
                      columns={['类型', '对象', '主状态码', '错误次数', '错误占比']}
                      rows={(apiErrors?.topContributors ?? []).map(c => ({
                        id: `${c.kind}:${c.id}`,
                        cells: [
                          <Badge key="k" tone="neutral">{c.kind === 'model' ? '模型/上游' : '员工'}</Badge>,
                          <strong key="l">{c.label}</strong>,
                          <code>HTTP {c.primaryStatus}</code>,
                          c.count.toLocaleString('zh-CN'),
                          `${c.percent}%`,
                        ],
                      }))}
                    />
                  </article>
                </div>

                <div style={{ padding: '4px 20px 0' }}>
                  <h3><ShieldCheck size={15} style={{ verticalAlign: 'text-bottom', marginRight: '6px' }} />多推理上游服务健康度矩阵</h3>
                </div>
                <Table
                  label="推理上游可用率与延迟健康矩阵"
                  empty="暂无活跃推理上游记录"
                  columns={['推理上游', '适配协议', '探针状态', '总请求数', '可用率 (非 5xx)', '5xx / 429', '平均 / P95 TTFT', '生成速率', '缓存命中']}
                  rows={(serviceHealth?.upstreams ?? []).map(up => ({
                    id: up.upstreamId,
                    cells: [
                      <div key="u"><strong>{up.label}</strong><div className="jx-muted"><code>{up.upstreamId}</code></div></div>,
                      <code>{up.provider}</code>,
                      <Badge key="p" tone={up.probeHealth === 'unhealthy' ? 'red' : 'green'}>{up.probeHealth}</Badge>,
                      up.requests.toLocaleString('zh-CN'),
                      <Badge key="av" tone={up.availabilityPercent >= 99 ? 'green' : 'amber'}>{up.availabilityPercent}%</Badge>,
                      `${up.error5xxCount} / ${up.rateLimitedCount}`,
                      `${up.avgTtftMs} / ${up.p95TtftMs} ms`,
                      up.tokensPerSec > 0 ? `${up.tokensPerSec} tok/s` : '—',
                      `${up.cacheHitPercent}%`,
                    ],
                  }))}
                />

                {(apiErrors?.recentErrors?.length ?? 0) > 0 && (
                  <Table
                    label="最近异常与限流请求流"
                    columns={['时间', '状态码 / 错误码', '逻辑模型 / 上游', '员工', '轨迹或日志']}
                    rows={(apiErrors?.recentErrors ?? []).map(err => ({
                      id: err.id,
                      cells: [
                        new Date(err.occurredAt).toLocaleString('zh-CN', { hour12: false }),
                        <div key="s">
                          <Badge tone={err.httpStatus === 429 ? 'amber' : 'red'}>HTTP {err.httpStatus}</Badge>
                          {err.errorCode && <div className="jx-muted"><code>{err.errorCode}</code></div>}
                        </div>,
                        <div key="m"><code>{err.logicalModel}</code><div className="jx-muted">{err.upstreamId}</div></div>,
                        err.displayName || err.subject,
                        err.sessionId ? (
                          <Button
                            key="tr"
                            size="sm"
                            variant="ghost"
                            onClick={() => setTrajectoryTarget({ sessionId: err.sessionId!, tenantId: filterTenant })}
                          >
                            轨迹
                          </Button>
                        ) : (
                          <Button
                            key="lg"
                            size="sm"
                            variant="ghost"
                            onClick={() => drillToCallLogsByStatus(err.httpStatus)}
                          >
                            调用日志
                          </Button>
                        ),
                      ],
                    }))}
                  />
                )}
              </>
            )}

            {/* ── 7. 个人画像与积分历史 ── */}
            {tab === 'user-ledger' && (
              <>
                <div className="jx-work-toolbar">
                  <div className="jx-tools">
                    <QuerySelect
                      label="选择员工"
                      ariaLabel="选择分析员工"
                      value={effectiveSubject}
                      change={setSelectedSubject}
                      empty={usersList.length === 0 && (membersState.data?.items.length ?? 0) === 0 ? '暂无成员记录' : undefined}
                      items={[
                        ...usersList.map(u => {
                          const m = memberMap.get(u.subject)
                          return { id: u.subject, name: `${u.displayName || m?.displayName || u.subject}（${u.subject}）` }
                        }),
                        ...(membersState.data?.items ?? [])
                          .filter(m => !usersList.some(u => u.subject === m.personId))
                          .map(m => ({ id: m.personId, name: `${m.displayName}（${m.personId}）` })),
                      ]}
                    />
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

            {/* ── 8. 详细调用日志 ── */}
            {tab === 'call-logs' && (
              <>
                <div className="jx-work-toolbar">
                  <div className="jx-tools">
                    <QuerySelect
                      label="状态"
                      value={callStatus}
                      change={v => { setCallStatus(v); setCallOffset(0) }}
                      empty="全部状态"
                      items={CALL_STATUS_OPTIONS}
                    />
                    <QuerySelect
                      label="智能体角色"
                      value={callRole}
                      change={v => { setCallRole(v); setCallOffset(0) }}
                      empty="全部角色"
                      items={CALL_ROLE_OPTIONS}
                    />
                    <QuerySelect
                      label="慢首字过滤"
                      value={callMinTtft}
                      change={v => { setCallMinTtft(v); setCallOffset(0) }}
                      empty="不限 TTFT"
                      items={CALL_TTFT_OPTIONS}
                    />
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
          </div>
        </div>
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
                    <span>时间概览（蓝=模型解码 · 橙=首字TTFT · 绿=工具执行 · 紫=上下文压缩 · 红=异常步骤）</span>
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
