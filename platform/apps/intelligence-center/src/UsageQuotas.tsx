import { useMemo, useState } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { Activity, BarChart3, Coins, Eye, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserCheck } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  Member, OperationsApi, QuotaPeriod, QuotaTier, QuotasOverview,
  UsageDailyPoint, UsageLeaderboardUser, UsageOverview, UserUsageProfile,
} from '@jx/console-workbench'
import {
  Badge, field, ReadStatus, required, Segments, SpacePicker, Table,
  useAction, useRead, useSpace, WorkbenchForm, Workspace,
} from '@jx/console-workbench'

const tabs = [
  { id: 'overview', label: '全员与个人统计' },
  { id: 'tiers', label: '额度档位管理' },
  { id: 'assignments', label: '成员档位分配与调额' },
] as const

const dayWindows = [
  { id: '7', label: '近 7 天' },
  { id: '30', label: '近 30 天' },
  { id: '90', label: '近 90 天' },
  { id: '365', label: '近 1 年' },
] as const

const periodLabels: Record<QuotaPeriod, string> = {
  daily: '按日重置',
  monthly: '按月重置',
  quarterly: '按季重置',
  total: '总周期不重置',
}

const effortLabels: Record<string, string> = {
  none: '标准（无思考）',
  minimal: '极简',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
}

export function formatTokensCn(n: number | null | undefined): string {
  if (n === null || n === undefined) return '无限制'
  const abs = Math.abs(n)
  if (abs >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, '')}亿`
  if (abs >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, '')}万`
  return n.toLocaleString('zh-CN')
}

export function formatCredits(n: number | null | undefined): string {
  if (n === null || n === undefined) return '无限制'
  return n.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 积分'
}

export function formatDurationCn(ms: number): string {
  if (!ms || ms <= 0) return '0 秒'
  const totalSec = Math.round(ms / 1000)
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hours > 0) return `${hours} 小时 ${mins} 分`
  if (mins > 0) return `${mins} 分 ${secs} 秒`
  return `${secs} 秒`
}

export function UsageQuotas({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const space = useSpace(api, onAccessError)
  const [scope, setScope] = useState<'all' | 'tenant'>('all')
  const [windowDays, setWindowDays] = useState<'7' | '30' | '90' | '365'>('30')
  const [tab, setTab] = useState<typeof tabs[number]['id']>('overview')
  const [search, setSearch] = useState('')
  const [editingTier, setEditingTier] = useState<QuotaTier | 'new' | null>(null)
  const [deletingTier, setDeletingTier] = useState<QuotaTier | null>(null)
  const [editingUser, setEditingUser] = useState<{
    subject: string
    tenantId: string
    displayName?: string | null
    handle?: string | null
    tierId?: string | null
    bonusTokens?: number
    bonusCredits?: number
    customTokenLimit?: number | null
    customCreditLimit?: number | null
    suspended?: boolean
    revision?: number
  } | 'new' | null>(null)
  const [inspectingSubject, setInspectingSubject] = useState<{ subject: string; tenantId?: string; displayName?: string | null } | null>(null)

  const filterTenant = scope === 'tenant' && space.tenant ? space.tenant : undefined

  const usageState = useRead<UsageOverview>(
    `usage:${filterTenant ?? 'all'}:${windowDays}`,
    signal => api.usageOverview?.({ tenantId: filterTenant, days: Number(windowDays) }, signal),
    onAccessError,
  )
  const quotasState = useRead<QuotasOverview>(
    `quotas:${filterTenant ?? 'platform'}`,
    signal => api.quotas?.(filterTenant, signal),
    onAccessError,
  )
  const membersState = useRead(
    space.tenant ? `quota-members:${space.tenant}` : '',
    signal => space.tenant ? api.members?.(space.tenant, { limit: 200 }, signal) : undefined,
    onAccessError,
  )
  const quickAction = useAction(onAccessError)

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>()
    for (const m of membersState.data?.items ?? []) {
      map.set(m.personId, m)
    }
    return map
  }, [membersState.data])

  const usage = usageState.data
  const quotas = quotasState.data
  const tiers = quotas?.tiers ?? []
  const policy = quotas?.policy

  const q = search.trim().toLocaleLowerCase()
  const filteredUsers = useMemo(() => {
    const list = usage?.users ?? []
    if (!q) return list
    return list.filter(u => {
      const m = memberMap.get(u.subject)
      return [u.subject, u.displayName, u.handle, u.tierName, m?.displayName, m?.email]
        .some(text => (text ?? '').toLocaleLowerCase().includes(q))
    })
  }, [usage?.users, memberMap, q])

  function refreshAll() {
    usageState.refresh()
    quotasState.refresh()
  }

  function updatePolicy(nextDefaultTierId: string, nextEnforce: boolean) {
    if (!policy) return
    void quickAction.run(async () => {
      await required(api.saveQuotaPolicy)({
        tenantId: filterTenant ?? null,
        defaultTierId: nextDefaultTierId,
        enforceQuota: nextEnforce,
        revision: policy.revision,
      })
      refreshAll()
    })
  }

  return (
    <Workspace title="用量与额度档位">
      <div className="jx-work-toolbar jx-work-title">
        <div>
          <h2>模型服务 Token 与积分用量大盘及多档位额度中心</h2>
          <p className="jx-muted">
            基于平台统一模型服务实时归集所有人与每个人的 Token 消耗、折算积分、峰值与连续天数，按多档位动态管控个人额度。
          </p>
        </div>
        <div className="jx-tools">
          <Segments
            label="统计与管控范围"
            options={[
              { id: 'all', label: '全平台所有人' },
              { id: 'tenant', label: '按企业空间' },
            ]}
            value={scope}
            change={setScope}
          />
          {scope === 'tenant' && (
            <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />
          )}
          <Segments label="统计时间窗口" options={dayWindows} value={windowDays} change={setWindowDays} />
          <Button size="sm" variant="outline" onClick={() => navigate('data-reports')} icon={<BarChart3 size={14} />}>
            数据报表
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('ai-usage-analytics')} icon={<Activity size={14} />}>
            AI 用量分析
          </Button>
          <Button size="sm" variant="outline" onClick={refreshAll} icon={<RefreshCw size={14} />}>刷新</Button>
        </div>
      </div>

      <div className="jx-kpi-strip" role="region" aria-label="模型用量汇总指标">
        <div className="jx-kpi-card">
          <span>累计 Token 总数</span>
          <strong>{formatTokensCn(usage?.summary.totalTokens ?? 0)}</strong>
          <small>
            输入 {formatTokensCn(usage?.summary.promptTokens ?? 0)} · 输出 {formatTokensCn(usage?.summary.completionTokens ?? 0)}
          </small>
        </div>
        <div className="jx-kpi-card">
          <span>累计结算积分</span>
          <strong>{formatCredits(usage?.summary.totalCredits ?? 0)}</strong>
          <small>共 {usage?.summary.totalRequests ?? 0} 次模型请求</small>
        </div>
        <div className="jx-kpi-card">
          <span>活跃成员 / 已登记</span>
          <strong>{usage?.summary.activeUsers ?? 0} / {usage?.summary.registeredUsers ?? 0}</strong>
          <small>单日峰值 {formatTokensCn(usage?.summary.peakDailyTokens ?? 0)}</small>
        </div>
        <div className="jx-kpi-card">
          <span>推理与速度洞察</span>
          <strong>
            {effortLabels[usage?.summary.topReasoningEffort ?? 'none'] ?? usage?.summary.topReasoningEffort}
            {' · '}
            {usage?.summary.topReasoningPercent ?? 0}%
          </strong>
          <small>快速模式占比 {usage?.summary.fastModePercent ?? 0}%</small>
        </div>
      </div>

      {quickAction.error && <div className="jx-work-status" role="alert">{quickAction.error}</div>}
      <ReadStatus state={usageState} />
      <ReadStatus state={quotasState} />

      <div className="jx-work-toolbar">
        <Segments label="用量与额度视图" options={tabs} value={tab} change={setTab} underline />
        <div className="jx-tools">
          {tab !== 'tiers' && (
            <label className="jx-pill-search">
              <Search size={15} aria-hidden />
              <input
                aria-label="搜索成员或档位"
                placeholder="搜索姓名、句柄、成员 ID 或档位"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </label>
          )}
          {tab === 'tiers' && (
            <Button size="sm" variant="primary" onClick={() => setEditingTier('new')} icon={<Plus size={15} />}>
              新建额度档位
            </Button>
          )}
          {tab === 'assignments' && (
            <Button size="sm" variant="primary" onClick={() => setEditingUser('new')} icon={<UserCheck size={15} />}>
              给成员分配档位与额度
            </Button>
          )}
        </div>
      </div>

      {tab === 'overview' && (
        <>
          {(usage?.models.length ?? 0) > 0 && (
            <div className="jx-split-panels">
              <article className="jx-service-card">
                <h3>按逻辑模型消耗分布</h3>
                <Table
                  label="模型消耗排行"
                  columns={['模型名称', '调用次数', 'Token 总量', '折算积分']}
                  rows={(usage?.models ?? []).map(m => ({
                    id: m.model,
                    cells: [
                      <code key="m">{m.model}</code>,
                      m.requests.toLocaleString('zh-CN'),
                      formatTokensCn(m.tokens),
                      formatCredits(m.credits),
                    ],
                  }))}
                />
              </article>
              <article className="jx-service-card">
                <h3>按推理强度调用分布</h3>
                <Table
                  label="推理强度分布"
                  columns={['推理强度档位', '请求次数', '运行占比']}
                  rows={(usage?.efforts ?? []).map(e => ({
                    id: e.effort,
                    cells: [
                      effortLabels[e.effort] ?? e.effort,
                      e.requests.toLocaleString('zh-CN'),
                      `${e.percent}%`,
                    ],
                  }))}
                />
              </article>
            </div>
          )}

          <Table
            label="每个人模型用量与额度排行"
            empty="当前窗口暂无成员调用记录，可在「成员档位分配与调额」中预先分配档位"
            columns={[
              '成员',
              '额度档位',
              '本周期 Token 用量 / 上限',
              '本周期积分 / 上限',
              '累计总 Token',
              '单日峰值 / 连续活跃',
              '状态',
              '操作',
            ]}
            rows={filteredUsers.map(u => {
              const m = memberMap.get(u.subject)
              const display = u.displayName || m?.displayName || u.subject
              const handle = u.handle || (m?.email ? `@${m.email.split('@')[0]}` : '')
              return {
                id: `${u.tenantId}:${u.subject}`,
                cells: [
                  <div key="who">
                    <strong>{display}</strong>
                    <div className="jx-muted">{handle ? `${handle} · ` : ''}<code>{u.subject}</code></div>
                  </div>,
                  <div key="tier">
                    <Badge tone="blue">{u.tierName}</Badge>
                    <div className="jx-muted">{periodLabels[u.period] ?? u.period}</div>
                  </div>,
                  <div key="tok">
                    <strong>{formatTokensCn(u.cycleTokens)}</strong> / {formatTokensCn(u.tokenLimit)}
                    {u.tokenUsagePercent !== null && <div className="jx-muted">已用 {u.tokenUsagePercent}%</div>}
                  </div>,
                  <div key="cr">
                    <strong>{formatCredits(u.cycleCredits)}</strong> / {formatCredits(u.creditLimit)}
                    {u.creditUsagePercent !== null && <div className="jx-muted">已用 {u.creditUsagePercent}%</div>}
                  </div>,
                  <strong key="cum">{formatTokensCn(u.totalTokens)}</strong>,
                  <div key="pk">
                    <span>峰值 {formatTokensCn(u.peakDailyTokens)}</span>
                    <div className="jx-muted">连续 {u.currentStreakDays} 天（最长 {u.longestStreakDays} 天）</div>
                  </div>,
                  u.suspended
                    ? <Badge key="st" tone="red">已暂停</Badge>
                    : u.alertTriggered
                      ? <Badge key="st" tone="amber">额度预警</Badge>
                      : <Badge key="st" tone="green">正常</Badge>,
                  <div key="ops" className="jx-tools">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`查看 ${display} 的个人画像`}
                      icon={<Eye size={15} />}
                      onClick={() => setInspectingSubject({ subject: u.subject, tenantId: u.tenantId, displayName: display })}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`调整 ${display} 的额度`}
                      icon={<Pencil size={15} />}
                      onClick={() => openEditFromLeaderboard(u, display, handle)}
                    />
                  </div>,
                ],
              }
            })}
          />
        </>
      )}

      {tab === 'tiers' && (
        <>
          {policy && (
            <div className="jx-work-toolbar">
              <div className="jx-tools">
                <ShieldCheck size={16} aria-hidden />
                <label>
                  新成员缺省额度档位：
                  <select
                    aria-label="缺省额度档位"
                    value={policy.defaultTierId}
                    disabled={quickAction.busy}
                    onChange={e => updatePolicy(e.target.value, policy.enforceQuota)}
                  >
                    {tiers.map(t => <option key={t.id} value={t.id}>{t.name}（{t.id}）</option>)}
                  </select>
                </label>
              </div>
              <div className="jx-tools">
                <Switch
                  label="网关超额自动拦截"
                  checked={policy.enforceQuota}
                  disabled={quickAction.busy}
                  onChange={checked => updatePolicy(policy.defaultTierId, checked)}
                />
              </div>
            </div>
          )}

          <Table
            label="多档位额度配置表"
            columns={['档位名称与标识', '重置周期', '周期 Token 上限', '周期积分上限', '预警阈值', '档位说明', '操作']}
            rows={tiers.map(t => ({
              id: t.id,
              cells: [
                <div key="n">
                  <strong>{t.name}</strong>{' '}
                  {t.isDefault && <Badge tone="blue">默认档</Badge>}{' '}
                  {t.isBuiltin && <Badge tone="neutral">预置</Badge>}
                  <div className="jx-muted"><code>{t.id}</code></div>
                </div>,
                periodLabels[t.period] ?? t.period,
                <strong>{formatTokensCn(t.tokenLimit)}</strong>,
                <strong>{formatCredits(t.creditLimit)}</strong>,
                `${t.alertPercent}%`,
                t.description || '—',
                <div key="act" className="jx-tools">
                  <Button size="sm" variant="ghost" aria-label={`编辑档位 ${t.name}`} icon={<Pencil size={15} />} onClick={() => setEditingTier(t)} />
                  {!t.isBuiltin && !t.isDefault && (
                    <Button size="sm" variant="ghost" aria-label={`删除档位 ${t.name}`} icon={<Trash2 size={15} />} onClick={() => setDeletingTier(t)} />
                  )}
                </div>,
              ],
            }))}
          />
        </>
      )}

      {tab === 'assignments' && (
        <Table
          label="成员专属档位分配与调额记录"
          empty="尚未对单个成员设置专属档位或加油包，所有成员默认继承空间缺省档位"
          columns={['成员', '绑定档位', '加油包（Token / 积分）', '个人专属上限覆写', '备注', '状态', '操作']}
          rows={(quotas?.assignments ?? [])
            .filter(a => !q || [a.subject, a.displayName, a.handle, a.tierId, a.note].some(t => (t ?? '').toLocaleLowerCase().includes(q)))
            .map(a => {
              const m = memberMap.get(a.subject)
              const display = a.displayName || m?.displayName || a.subject
              const tierName = tiers.find(t => t.id === a.tierId)?.name ?? '继承默认档位'
              return {
                id: `${a.tenantId}:${a.subject}`,
                cells: [
                  <div key="who">
                    <strong>{display}</strong>
                    <div className="jx-muted">{a.handle ? `${a.handle} · ` : ''}<code>{a.subject}</code></div>
                  </div>,
                  <Badge key="tier" tone="blue">{tierName}</Badge>,
                  <span key="bonus">
                    {a.bonusTokens ? `+${formatTokensCn(a.bonusTokens)}` : '0'} / {a.bonusCredits ? `+${formatCredits(a.bonusCredits)}` : '0 积分'}
                  </span>,
                  <span key="custom">
                    {a.customTokenLimit !== null || a.customCreditLimit !== null
                      ? `${formatTokensCn(a.customTokenLimit)} / ${formatCredits(a.customCreditLimit)}`
                      : '跟随档位上限'}
                  </span>,
                  a.note || '—',
                  a.suspended ? <Badge key="st" tone="red">已暂停</Badge> : <Badge key="st" tone="green">生效中</Badge>,
                  <Button
                    key="edit"
                    size="sm"
                    variant="ghost"
                    aria-label={`编辑成员额度 ${display}`}
                    icon={<Pencil size={15} />}
                    onClick={() => setEditingUser({
                      subject: a.subject,
                      tenantId: a.tenantId,
                      displayName: a.displayName,
                      handle: a.handle,
                      tierId: a.tierId,
                      bonusTokens: a.bonusTokens,
                      bonusCredits: a.bonusCredits,
                      customTokenLimit: a.customTokenLimit,
                      customCreditLimit: a.customCreditLimit,
                      suspended: a.suspended,
                      revision: a.revision,
                    })}
                  />,
                ],
              }
            })}
        />
      )}

      {editingTier && (
        <TierFormModal
          initial={editingTier === 'new' ? null : editingTier}
          close={() => setEditingTier(null)}
          onError={onAccessError}
          save={async input => {
            await required(api.saveQuotaTier)(input, editingTier === 'new' ? undefined : editingTier.id)
            refreshAll()
          }}
        />
      )}

      {deletingTier && (
        <WorkbenchForm
          title="删除自定义额度档位"
          close={() => setDeletingTier(null)}
          onError={onAccessError}
          submitLabel="确认删除"
          submit={async () => {
            await required(api.deleteQuotaTier)(deletingTier.id, deletingTier.revision)
            refreshAll()
          }}
        >
          <p>确认删除额度档位「{deletingTier.name}（{deletingTier.id}）」？使用中的档位无法删除。</p>
        </WorkbenchForm>
      )}

      {editingUser && (
        <UserQuotaFormModal
          initial={editingUser === 'new' ? null : editingUser}
          defaultTenantId={filterTenant || space.tenant}
          tiers={tiers}
          members={membersState.data?.items ?? []}
          close={() => setEditingUser(null)}
          onError={onAccessError}
          save={async (subject, input) => {
            await required(api.saveUserQuota)(subject, input)
            refreshAll()
          }}
        />
      )}

      {inspectingSubject && (
        <UserProfileDrilldownModal
          target={inspectingSubject}
          api={api}
          onError={onAccessError}
          close={() => setInspectingSubject(null)}
        />
      )}
    </Workspace>
  )

  function openEditFromLeaderboard(u: UsageLeaderboardUser, display: string, handle: string) {
    const existing = quotas?.assignments.find(a => a.tenantId === u.tenantId && a.subject === u.subject)
    setEditingUser({
      subject: u.subject,
      tenantId: u.tenantId,
      displayName: existing?.displayName ?? display,
      handle: existing?.handle ?? (handle || null),
      tierId: existing ? existing.tierId : u.tierId,
      bonusTokens: existing?.bonusTokens ?? u.bonusTokens,
      bonusCredits: existing?.bonusCredits ?? u.bonusCredits,
      customTokenLimit: existing?.customTokenLimit ?? u.customTokenLimit,
      customCreditLimit: existing?.customCreditLimit ?? u.customCreditLimit,
      suspended: u.suspended,
      revision: u.quotaRevision,
    })
  }
}

function TierFormModal({
  initial, close, onError, save,
}: {
  initial: QuotaTier | null
  close(): void
  onError(error: unknown): void
  save(input: {
    id: string; name: string; description: string; period: QuotaPeriod
    tokenLimit: number | null; creditLimit: number | null; alertPercent: number
    maxReasoningEffort: string | null; isDefault: boolean; sortOrder: number; revision: number
  }): Promise<void>
}) {
  return (
    <WorkbenchForm
      title={initial ? `编辑额度档位：${initial.name}` : '新建额度档位'}
      close={close}
      onError={onError}
      submit={async data => {
        const tokenRaw = field(data, 'tokenLimitWan')
        const creditRaw = field(data, 'creditLimit')
        await save({
          id: field(data, 'id'),
          name: field(data, 'name'),
          description: field(data, 'description'),
          period: field(data, 'period') as QuotaPeriod,
          tokenLimit: tokenRaw ? Math.round(Number(tokenRaw) * 10_000) : null,
          creditLimit: creditRaw ? Number(creditRaw) : null,
          alertPercent: Number(field(data, 'alertPercent') || 80),
          maxReasoningEffort: field(data, 'maxReasoningEffort') || null,
          isDefault: data.get('isDefault') === 'on',
          sortOrder: Number(field(data, 'sortOrder') || 25),
          revision: initial?.revision ?? 0,
        })
      }}
    >
      <label>档位编码<input name="id" defaultValue={initial?.id ?? ''} readOnly={!!initial} placeholder="如 team-plus" required /></label>
      <label>档位名称<input name="name" defaultValue={initial?.name ?? ''} placeholder="如 团队进阶档" required /></label>
      <label>
        额度重置周期
        <select name="period" defaultValue={initial?.period ?? 'monthly'}>
          <option value="monthly">按月重置（自然月）</option>
          <option value="quarterly">按季重置</option>
          <option value="daily">按日重置</option>
          <option value="total">总周期不重置</option>
        </select>
      </label>
      <label>
        周期 Token 上限（单位：万 Token，留空或 0 表示不限制）
        <input
          name="tokenLimitWan"
          type="number"
          min={0}
          step="1"
          defaultValue={initial?.tokenLimit ? Math.round(initial.tokenLimit / 10_000) : ''}
          placeholder="例如 5000 表示 5,000万 Token"
        />
      </label>
      <label>
        周期积分（Credits）上限（留空或 0 表示不限制）
        <input
          name="creditLimit"
          type="number"
          min={0}
          step="0.01"
          defaultValue={initial?.creditLimit ?? ''}
          placeholder="例如 5000"
        />
      </label>
      <label>
        额度预警阈值（%）
        <input name="alertPercent" type="number" min={1} max={100} defaultValue={initial?.alertPercent ?? 80} required />
      </label>
      <label>
        最高允许推理强度
        <select name="maxReasoningEffort" defaultValue={initial?.maxReasoningEffort ?? ''}>
          <option value="">不限制（允许模型全部思考档位）</option>
          <option value="low">低（low）</option>
          <option value="medium">中（medium）</option>
          <option value="high">高（high）</option>
          <option value="xhigh">极高（xhigh）</option>
        </select>
      </label>
      <label>排序权重<input name="sortOrder" type="number" min={0} max={10000} defaultValue={initial?.sortOrder ?? 25} /></label>
      <label>档位说明<textarea name="description" defaultValue={initial?.description ?? ''} /></label>
      <label className="jx-inline-check">
        <input name="isDefault" type="checkbox" defaultChecked={initial?.isDefault ?? false} />
        设为平台默认额度档位
      </label>
    </WorkbenchForm>
  )
}

function UserQuotaFormModal({
  initial, defaultTenantId, tiers, members, close, onError, save,
}: {
  initial: {
    subject: string; tenantId: string; displayName?: string | null; handle?: string | null
    tierId?: string | null; bonusTokens?: number; bonusCredits?: number
    customTokenLimit?: number | null; customCreditLimit?: number | null
    suspended?: boolean; revision?: number
  } | null
  defaultTenantId: string
  tiers: QuotaTier[]
  members: Member[]
  close(): void
  onError(error: unknown): void
  save(subject: string, input: {
    tenantId: string; displayName: string | null; handle: string | null; tierId: string | null
    bonusTokens: number; bonusCredits: number; customTokenLimit: number | null; customCreditLimit: number | null
    suspended: boolean; note: string | null; resetCycle: boolean; revision: number
  }): Promise<void>
}) {
  const [pickedSubject, setPickedSubject] = useState(initial?.subject ?? '')
  const [pickedName, setPickedName] = useState(initial?.displayName ?? '')
  const [pickedHandle, setPickedHandle] = useState(initial?.handle ?? '')

  function selectRosterMember(personId: string) {
    setPickedSubject(personId)
    const found = members.find(m => m.personId === personId)
    if (found) {
      setPickedName(found.displayName)
      if (found.email) setPickedHandle('@' + found.email.split('@')[0])
    }
  }

  return (
    <WorkbenchForm
      title={initial ? `调整成员额度：${initial.displayName || initial.subject}` : '分配成员档位与额外额度'}
      close={close}
      onError={onError}
      submit={async data => {
        const subject = field(data, 'subject')
        const bonusWan = field(data, 'bonusTokensWan')
        const customWan = field(data, 'customTokenLimitWan')
        const customCr = field(data, 'customCreditLimit')
        await save(subject, {
          tenantId: field(data, 'tenantId'),
          displayName: field(data, 'displayName') || null,
          handle: field(data, 'handle') || null,
          tierId: field(data, 'tierId') || null,
          bonusTokens: bonusWan ? Math.round(Number(bonusWan) * 10_000) : 0,
          bonusCredits: Number(field(data, 'bonusCredits') || 0),
          customTokenLimit: customWan ? Math.round(Number(customWan) * 10_000) : null,
          customCreditLimit: customCr ? Number(customCr) : null,
          suspended: data.get('suspended') === 'on',
          note: field(data, 'note') || null,
          resetCycle: data.get('resetCycle') === 'on',
          revision: initial?.revision ?? 0,
        })
      }}
    >
      {!initial && members.length > 0 && (
        <label>
          从当前空间成员名册快速选择
          <select value={pickedSubject} onChange={e => selectRosterMember(e.target.value)}>
            <option value="">手动输入或选择成员…</option>
            {members.map(m => <option key={m.personId} value={m.personId}>{m.displayName}（{m.email}）</option>)}
          </select>
        </label>
      )}
      <label>成员唯一标识（Subject）<input name="subject" value={pickedSubject} onChange={e => setPickedSubject(e.target.value)} readOnly={!!initial} required /></label>
      <label>所属企业空间 ID<input name="tenantId" defaultValue={initial?.tenantId || defaultTenantId} readOnly={!!initial} required /></label>
      <label>显示姓名<input name="displayName" value={pickedName} onChange={e => setPickedName(e.target.value)} placeholder="如 DAWNLEE" /></label>
      <label>个人句柄<input name="handle" value={pickedHandle} onChange={e => setPickedHandle(e.target.value)} placeholder="如 @idadawn" /></label>
      <label>
        所属额度档位
        <select name="tierId" defaultValue={initial?.tierId ?? ''}>
          <option value="">跟随企业空间默认档位</option>
          {tiers.map(t => (
            <option key={t.id} value={t.id}>
              {t.name}（{formatTokensCn(t.tokenLimit)} / {formatCredits(t.creditLimit)}）
            </option>
          ))}
        </select>
      </label>
      <label>
        追加 Token 加油包（单位：万 Token，可填负数扣减）
        <input
          name="bonusTokensWan"
          type="number"
          step="1"
          defaultValue={initial?.bonusTokens ? Math.round(initial.bonusTokens / 10_000) : 0}
        />
      </label>
      <label>
        追加积分（Credits）加油包
        <input name="bonusCredits" type="number" step="0.01" defaultValue={initial?.bonusCredits ?? 0} />
      </label>
      <label>
        个人专属 Token 上限覆写（单位：万 Token，留空则采用档位上限）
        <input
          name="customTokenLimitWan"
          type="number"
          min={0}
          step="1"
          defaultValue={initial?.customTokenLimit ? Math.round(initial.customTokenLimit / 10_000) : ''}
        />
      </label>
      <label>
        个人专属积分上限覆写（留空则采用档位上限）
        <input name="customCreditLimit" type="number" min={0} step="0.01" defaultValue={initial?.customCreditLimit ?? ''} />
      </label>
      <label>调额说明<input name="note" placeholder="如 项目冲刺临时提额" /></label>
      <label className="jx-inline-check">
        <input name="resetCycle" type="checkbox" />
        立即清零并重新起算本周期已用额度
      </label>
      <label className="jx-inline-check">
        <input name="suspended" type="checkbox" defaultChecked={initial?.suspended ?? false} />
        暂停该成员的模型服务调用权限
      </label>
    </WorkbenchForm>
  )
}

function buildYearDotGrid(year: number, points: UsageDailyPoint[]) {
  const byDay = new Map(points.map(p => [p.day, p.tokens]))
  const maxTokens = Math.max(1, ...points.map(p => p.tokens))
  const start = new Date(Date.UTC(year, 0, 1))
  const startDow = (start.getUTCDay() + 6) % 7 // 周一为第 0 行
  const weeks: { day: string | null; tokens: number; level: number }[][] = []
  const cursor = new Date(Date.UTC(year, 0, 1 - startDow))
  for (let w = 0; w < 53; w++) {
    const col: { day: string | null; tokens: number; level: number }[] = []
    for (let r = 0; r < 7; r++) {
      const inYear = cursor.getUTCFullYear() === year
      const iso = cursor.toISOString().slice(0, 10)
      const tokens = inYear ? (byDay.get(iso) ?? 0) : 0
      const ratio = tokens / maxTokens
      const level = !inYear ? -1 : tokens <= 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 0.78 ? 3 : 4
      col.push({ day: inYear ? iso : null, tokens, level })
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    weeks.push(col)
  }
  return weeks
}

function UserProfileDrilldownModal({
  target, api, onError, close,
}: {
  target: { subject: string; tenantId?: string; displayName?: string | null }
  api: Partial<OperationsApi>
  onError(error: unknown): void
  close(): void
}) {
  const currentYear = new Date().getFullYear()
  const profileState = useRead<UserUsageProfile>(
    `user-profile:${target.tenantId ?? 'all'}:${target.subject}:${currentYear}`,
    signal => api.userUsageProfile?.(target.subject, { tenantId: target.tenantId, year: currentYear }, signal),
    onError,
  )
  const p = profileState.data
  const weeks = useMemo(() => buildYearDotGrid(p?.year ?? currentYear, p?.heatmapDays ?? []), [p?.year, p?.heatmapDays, currentYear])

  return (
    <Modal
      open
      title={`成员模型用量画像 · ${p?.displayName || target.displayName || target.subject}`}
      closeLabel="关闭"
      onClose={close}
      className="jx-work-modal jx-work-modal-wide"
    >
      <ReadStatus state={profileState} />
      {p && (
        <div className="jx-user-drilldown">
          <div className="jx-kpi-strip">
            <div className="jx-kpi-card">
              <span>累计 Token 数</span>
              <strong>{formatTokensCn(p.stats.cumulativeTokens)}</strong>
              <small>累计积分 {formatCredits(p.stats.cumulativeCredits)}</small>
            </div>
            <div className="jx-kpi-card">
              <span>Token 使用峰值</span>
              <strong>{formatTokensCn(p.stats.peakDailyTokens)}</strong>
              <small>{p.stats.peakDay || '暂无峰值日'}</small>
            </div>
            <div className="jx-kpi-card">
              <span>最长单次耗时</span>
              <strong>{formatDurationCn(p.stats.longestTaskDurationMs)}</strong>
              <small>快速模式占 {p.stats.fastModePercent}%</small>
            </div>
            <div className="jx-kpi-card">
              <span>连续活跃天数</span>
              <strong>{p.stats.currentStreakDays} 天</strong>
              <small>历史最长连续 {p.stats.longestStreakDays} 天</small>
            </div>
          </div>

          <article className="jx-service-card">
            <div className="jx-work-toolbar">
              <strong>当前档位：{p.quota.tierName}（{periodLabels[p.quota.period]}）</strong>
              <span>
                剩余 Token：{formatTokensCn(p.quota.remainingTokens)} · 剩余积分：{formatCredits(p.quota.remainingCredits)}
              </span>
            </div>
          </article>

          <article className="jx-service-card">
            <h3>{p.year} 年 Token 活动热力图（1月 – 12月）</h3>
            <div
              role="img"
              aria-label={`${p.year} 年全年 Token 活跃圆点热力图`}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(53, minmax(0, 1fr))', gap: '4px', padding: '8px 0' }}
            >
              {weeks.map((col, wi) => (
                <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {col.map((cell, ri) => (
                    <span
                      key={ri}
                      title={cell.day ? `${cell.day}：${formatTokensCn(cell.tokens)} Token` : ''}
                      style={{
                        width: '9px',
                        height: '9px',
                        borderRadius: '999px',
                        visibility: cell.level < 0 ? 'hidden' : 'visible',
                        backgroundColor:
                          cell.level <= 0 ? 'var(--dsw-color-bg-tertiary, #ebedf0)'
                            : cell.level === 1 ? '#9ec5fe'
                              : cell.level === 2 ? '#5ea1fd'
                                : cell.level === 3 ? '#1e78f0'
                                  : '#0b4fb3',
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', opacity: 0.72 }}>
              {['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'].map(m => (
                <span key={m}>{m}</span>
              ))}
            </div>
          </article>
        </div>
      )}
    </Modal>
  )
}
