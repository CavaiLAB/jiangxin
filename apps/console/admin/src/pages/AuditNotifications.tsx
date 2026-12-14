import { useContext, useId, useState, type CSSProperties } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import {
  Activity, AlignJustify, Bell, ChevronDown, ChevronRight, FileText, Fingerprint,
  LogIn, PanelLeftOpen, RefreshCw, ShieldCheck, Zap,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { ConsoleNotification, NotificationRule, OperationEvent, OperationsApi, RuntimeLogRecord } from '../api'
import { notificationCategories, useNotifications } from '../notifications'
import {
  Badge, field, formatDate, PagingBar, ReadStatus, required, SelectBox,
  SpacePicker, statusLabels, Table, TableScope, TableSettings, useAction, useRead, useSpace, WorkbenchContext, Workspace,
} from './workbench'

type AuditTreeMode = 'logins' | 'operations' | 'runtime' | 'delivery'
const pageSize = 30

export function AuditNotifications({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const scopeSelectId = useId()
  const space = useSpace(api, onAccessError)
  const [leftHidden, setLeftHidden] = useState(false)
  const [closedGroups, setClosedGroups] = useState<string[]>([])
  const [scope, setScope] = useState<'all' | 'tenant'>('all')
  const tenant = space.locked || scope === 'tenant' ? space.tenant : undefined
  const [mode, setMode] = useState<AuditTreeMode>('logins')
  const feed = useNotifications()
  const overview = useRead(JSON.stringify([tenant, feed?.sequence ?? 0]), signal => api.auditOverview?.(tenant, signal), onAccessError)
  const stats = overview.data

  function toggleGroup(id: string) {
    setClosedGroups(prev => prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id])
  }

  const scopeControls = (
    <>
      {!space.locked && (
        <div className="jx-inline-select-field">
          <label htmlFor={scopeSelectId}>审计范围</label>
          <SelectBox
            id={scopeSelectId}
            compact
            value={scope}
            change={v => setScope(v as typeof scope)}
            items={[
              { id: 'all', name: '全部企业空间' },
              { id: 'tenant', name: '指定企业空间' },
            ]}
          />
        </div>
      )}
      {(scope === 'tenant' || space.locked) && (
        <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />
      )}
    </>
  )

  const metricsStrip = (
    <div className="jx-tools" style={{ gap: 10, fontSize: 12.5 }}>
      <span className="jx-muted">
        <Fingerprint size={13} aria-hidden />
        审计链：
        <Badge tone={stats?.chainValid !== false ? 'green' : 'red'}>
          {stats ? (stats.chainValid ? '校验通过' : '校验异常') : '—'}
        </Badge>
        {stats ? ` #${stats.latestBlock}` : ''}
      </span>
      <span className="jx-muted">
        <LogIn size={13} aria-hidden />
        今日登录 <strong>{stats?.todayLogins ?? '—'}</strong>
        {stats ? `（失败 ${stats.todayFailedLogins}）` : ''}
      </span>
      <span className="jx-muted">
        <Activity size={13} aria-hidden />
        SSE 在线 <strong>{stats?.activePushSubscribers ?? '—'}</strong>
      </span>
      <span className="jx-muted">
        <Bell size={13} aria-hidden />
        今日通知 <strong>{stats?.todayNotifications ?? '—'}</strong>
      </span>
    </div>
  )

  return (
    <Workspace title="日志审计与消息">
      <div className="jx-directory-split jx-plugin-jnpf-split">
        {!leftHidden && (
          <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="审计与消息分类">
            <header className="jx-tree-header">
              <strong>审计与消息</strong>
              <button
                type="button"
                className="jx-tree-header-btn"
                aria-label="隐藏左侧分类"
                title="隐藏左侧分类"
                onClick={() => setLeftHidden(true)}
              >
                <AlignJustify size={15} />
              </button>
            </header>

            <ul className="jx-org-tree-list jx-plugin-tree-list" aria-label="审计与消息分类树">
              <li>
                <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                  <button
                    type="button"
                    className="jx-tree-expander"
                    aria-label={closedGroups.includes('audit') ? '展开 日志审计中心' : '收起 日志审计中心'}
                    aria-expanded={!closedGroups.includes('audit')}
                    onClick={() => toggleGroup('audit')}
                  >
                    {closedGroups.includes('audit') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  </button>
                  <button type="button" className="jx-tree-item jx-plugin-tree-group-btn" onClick={() => toggleGroup('audit')}>
                    <span className="jx-tree-node-name">日志审计中心</span>
                  </button>
                </div>
                {!closedGroups.includes('audit') && (
                  <ul>
                    <li>
                      <div className="jx-tree-row" data-selected={mode === 'logins' || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-pressed={mode === 'logins'}
                          onClick={() => setMode('logins')}
                        >
                          <span className="jx-tree-node-icon" aria-hidden><LogIn size={14} /></span>
                          <span className="jx-tree-node-name">登录日志</span>
                        </button>
                      </div>
                    </li>
                    <li>
                      <div className="jx-tree-row" data-selected={mode === 'operations' || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-pressed={mode === 'operations'}
                          onClick={() => setMode('operations')}
                        >
                          <span className="jx-tree-node-icon" aria-hidden><ShieldCheck size={14} /></span>
                          <span className="jx-tree-node-name">操作与审批哈希链审计</span>
                        </button>
                      </div>
                    </li>
                    <li>
                      <div className="jx-tree-row" data-selected={mode === 'runtime' || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-pressed={mode === 'runtime'}
                          onClick={() => setMode('runtime')}
                        >
                          <span className="jx-tree-node-icon" aria-hidden><FileText size={14} /></span>
                          <span className="jx-tree-node-name">单机运行日志</span>
                        </button>
                      </div>
                    </li>
                  </ul>
                )}
              </li>

              <li>
                <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                  <button
                    type="button"
                    className="jx-tree-expander"
                    aria-label={closedGroups.includes('notify') ? '展开 消息与实时推送' : '收起 消息与实时推送'}
                    aria-expanded={!closedGroups.includes('notify')}
                    onClick={() => toggleGroup('notify')}
                  >
                    {closedGroups.includes('notify') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  </button>
                  <button type="button" className="jx-tree-item jx-plugin-tree-group-btn" onClick={() => toggleGroup('notify')}>
                    <span className="jx-tree-node-name">消息与实时推送</span>
                  </button>
                </div>
                {!closedGroups.includes('notify') && (
                  <ul>
                    <li>
                      <div className="jx-tree-row" data-selected={mode === 'delivery' || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-pressed={mode === 'delivery'}
                          onClick={() => setMode('delivery')}
                        >
                          <span className="jx-tree-node-icon" aria-hidden><Bell size={14} /></span>
                          <span className="jx-tree-node-name">消息通知与前端推送</span>
                        </button>
                      </div>
                    </li>
                  </ul>
                )}
              </li>
            </ul>
          </aside>
        )}

        <section className="jx-work-center" aria-label="日志审计与消息工作区">
          {scope === 'tenant' && <ReadStatus state={space.spaces} />}
          <ReadStatus state={overview} />
          {mode === 'runtime' ? (
            <StandaloneRuntimeLogs
              api={api}
              leftHidden={leftHidden}
              onExpandLeft={() => setLeftHidden(false)}
              metricsStrip={metricsStrip}
              onError={onAccessError}
            />
          ) : mode !== 'delivery' ? (
            <Logs
              key={`${tenant ?? 'all'}:${mode}`}
              view={mode}
              api={api}
              tenant={tenant}
              leftHidden={leftHidden}
              onExpandLeft={() => setLeftHidden(false)}
              scopeControls={scopeControls}
              metricsStrip={metricsStrip}
              onRefreshOverview={overview.refresh}
              onError={onAccessError}
            />
          ) : (
            <Delivery
              api={api}
              leftHidden={leftHidden}
              onExpandLeft={() => setLeftHidden(false)}
              scopeControls={scopeControls}
              metricsStrip={metricsStrip}
              onError={onAccessError}
              onSimulated={item => { feed?.push(item); overview.refresh() }}
            />
          )}
        </section>
      </div>
    </Workspace>
  )
}

function Logs({
  view,
  api,
  tenant,
  leftHidden,
  onExpandLeft,
  scopeControls,
  metricsStrip,
  onRefreshOverview,
  onError,
}: {
  view: 'logins' | 'operations'
  api: Partial<OperationsApi>
  tenant?: string
  leftHidden: boolean
  onExpandLeft(): void
  scopeControls: React.ReactNode
  metricsStrip: React.ReactNode
  onRefreshOverview(): void
  onError(error: unknown): void
}) {
  const filterSelectId = useId()
  const [filters, setFilters] = useState({ q: '', status: '', category: '', offset: 0 })
  const [detail, setDetail] = useState<OperationEvent | null>(null)
  const active = useContext(WorkbenchContext)?.active ?? true
  const query = { tenantId: tenant, q: filters.q, offset: filters.offset, limit: pageSize }
  const logins = useRead(view === 'logins' ? JSON.stringify([query, filters.status]) : '', signal => api.auditLogins?.({ ...query, status: filters.status }, signal), onError)
  const ops = useRead(view === 'operations' ? JSON.stringify([query, filters.category]) : '', signal => api.auditOperations?.({ ...query, category: filters.category }, signal), onError)
  const operation = view === 'operations'
  const current = operation ? ops : logins
  const auditCategories = { org: '组织', invitation: '邀请', approval: '审批', rbac: '权限', security: '安全', agent_service: '智能服务' }

  return <>
    <form
      className="jx-work-toolbar jx-search-header"
      onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        setFilters({ q: field(data, 'q'), status: field(data, 'status'), category: field(data, 'category'), offset: 0 })
      }}
      onReset={() => setFilters({ q: '', status: '', category: '', offset: 0 })}
    >
      {leftHidden && (
        <button
          type="button"
          className="jx-plugin-expand-tree-btn"
          aria-label="展开左侧分类"
          title="展开左侧分类"
          onClick={onExpandLeft}
        >
          <PanelLeftOpen size={15} />
          <span>分类</span>
        </button>
      )}
      <label>关键词<input name="q" placeholder="搜索日志" /></label>
      {operation ? (
        <div className="jx-inline-select-field">
          <label htmlFor={filterSelectId}>类别</label>
          <SelectBox
            id={filterSelectId}
            name="category"
            defaultValue=""
            items={[
              { id: '', name: '全部' },
              ...Object.entries(auditCategories).map(([id, title]) => ({ id, name: title })),
            ]}
          />
        </div>
      ) : (
        <div className="jx-inline-select-field">
          <label htmlFor={filterSelectId}>状态</label>
          <SelectBox
            id={filterSelectId}
            name="status"
            defaultValue=""
            items={[
              { id: '', name: '全部' },
              { id: 'succeeded', name: '成功' },
              { id: 'failed', name: '失败' },
              { id: 'blocked', name: '拦截' },
            ]}
          />
        </div>
      )}
      {scopeControls}
      <Button type="submit" variant="primary" size="sm">查询</Button>
      <Button type="reset" size="sm" variant="outline">重置</Button>
    </form>

    <TableScope>
    <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
      {metricsStrip}
      <div className="jx-tools">
        <TableSettings label="刷新审计日志" loading={current.reloading} onRefresh={() => current.refresh()} />
      </div>
    </div>

    <ReadStatus state={current} />
    {operation ? (
      <Table
        label="操作与审批哈希链审计"
        loading={ops.reloading}
        columns={['操作时间', '操作人', '操作模块', '动作与目标', '状态', '审计链', '操作']}
        rows={(ops.data?.items ?? []).map(item => ({
          id: item.id,
          cells: [
            formatDate(item.occurredAt),
            item.actor,
            auditCategories[item.category],
            <>{item.summary}<small>{item.action}</small></>,
            statusLabels[item.status] ?? item.status,
            <code className="jx-hash-chip" title={item.entryHash}>{item.entryHash.slice(0, 22)}…</code>,
            <Button size="sm" variant="ghost" onClick={() => setDetail(item)}>查看详情</Button>,
          ],
        }))}
      />
    ) : (
      <Table
        label="登录日志"
        loading={logins.reloading}
        columns={['时间', '用户', '登录入口与方式', 'IP 地址 / 终端环境', '状态', '说明']}
        rows={(logins.data?.items ?? []).map(item => ({
          id: item.id,
          cells: [
            formatDate(item.occurredAt),
            <>{item.displayName}<small>{item.account}</small></>,
            <>{item.clientId}<small>{item.channel}</small></>,
            <>{item.ipAddress}<small className="jx-user-agent" title={item.userAgent}>{item.userAgent}</small></>,
            <Badge tone={item.outcome === 'succeeded' ? 'green' : 'red'}>{statusLabels[item.outcome]}</Badge>,
            item.reason ?? '—',
          ],
        }))}
      />
    )}
    </TableScope>
    <PagingBar total={current.data?.total ?? 0} offset={filters.offset} limit={pageSize} change={offset => setFilters(old => ({ ...old, offset }))} />
    {detail && (
      <Drawer open={active} onClose={() => setDetail(null)} title="审计链详情" closeLabel="关闭审计链详情" width="min(580px, 96vw)">
        <div className="jx-work-form">
          <h3>#{detail.sequence} · {detail.action}</h3>
          <p>{detail.summary}</p>
          <dl className="jx-hash-details">
            <dt>上一条哈希</dt>
            <dd><code>{detail.previousHash || '—'}</code></dd>
            <dt>当前哈希</dt>
            <dd><code>{detail.entryHash}</code></dd>
          </dl>
          <h3>脱敏载荷（JSON）</h3>
          <pre className="jx-audit-json">{prettyPayload(detail.payloadJson)}</pre>
        </div>
      </Drawer>
    )}
  </>
}

function prettyPayload(payload: string) {
  try { return JSON.stringify(JSON.parse(payload), null, 2) }
  catch { return '载荷不可用' }
}

function Delivery({
  api,
  leftHidden,
  onExpandLeft,
  scopeControls,
  metricsStrip,
  onError,
  onSimulated,
}: {
  api: Partial<OperationsApi>
  leftHidden: boolean
  onExpandLeft(): void
  scopeControls: React.ReactNode
  metricsStrip: React.ReactNode
  onError(error: unknown): void
  onSimulated(item: ConsoleNotification): void
}) {
  const feed = useNotifications()
  const action = useAction(onError)
  const rules = feed?.data.rules ?? []

  return <>
    <div className="jx-work-toolbar jx-search-header">
      {leftHidden && (
        <button
          type="button"
          className="jx-plugin-expand-tree-btn"
          aria-label="展开左侧分类"
          title="展开左侧分类"
          onClick={onExpandLeft}
        >
          <PanelLeftOpen size={15} />
          <span>分类</span>
        </button>
      )}
      {scopeControls}
      {metricsStrip}
    </div>

    <TableScope>
    <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
      <div className="jx-tools">
        <Button
          variant="primary"
          size="sm"
          icon={<Zap size={14} />}
          disabled={action.busy}
          onClick={() => void action.run(async () => {
            onSimulated(await required(api.simulateNotification)({ category: 'approval' }))
          })}
        >
          模拟推送一条新入组消息到前端
        </Button>
      </div>
      <div className="jx-tools">
        <TableSettings label="刷新消息列表" onRefresh={() => void feed?.refresh()} />
      </div>
    </div>

    {(action.error || feed?.error) && <p className="jx-work-status" role="alert">{action.error || feed?.error}</p>}
    <Table
      label="消息投递"
      columns={['业务类别', '消息标题', '前端状态', 'SMTP', '时间']}
      rows={(feed?.data.items ?? []).map(item => ({
        id: item.id,
        cells: [
          notificationCategories[item.category],
          item.title,
          item.isRead ? '已读' : '未读',
          <Badge tone={item.emailStatus === 'sent' ? 'green' : item.emailStatus === 'failed' ? 'red' : 'neutral'}>
            {statusLabels[item.emailStatus] ?? '—'}
          </Badge>,
          formatDate(item.createdAt),
        ],
      }))}
    />
    </TableScope>
    <Rules key={JSON.stringify(rules)} items={rules} save={async next => { await required(api.saveNotificationRules)(next); await feed?.refresh() }} onError={onError} />
  </>
}

function Rules({ items, onError, save }: { items: NotificationRule[]; onError(error: unknown): void; save(items: NotificationRule[]): Promise<void> }) {
  const [rules, setRules] = useState(items)
  const action = useAction(onError)
  const change = (id: string, key: 'sseEnabled' | 'emailEnabled', checked: boolean) =>
    setRules(previous => previous.map(rule => rule.category === id ? { ...rule, [key]: checked } : rule))
  return (
    <section className="jx-work-form jx-rule-box" aria-label="消息订阅规则">
      <h2>消息订阅规则</h2>
      <div className="jx-rule-grid">
        {rules.map(rule => (
          <fieldset key={rule.category}>
            <legend>{rule.label}</legend>
            <label><input type="checkbox" checked={rule.sseEnabled} onChange={e => change(rule.category, 'sseEnabled', e.target.checked)} />SSE 实时推送</label>
            <label><input type="checkbox" checked={rule.emailEnabled} onChange={e => change(rule.category, 'emailEnabled', e.target.checked)} />SMTP 邮件通知</label>
          </fieldset>
        ))}
      </div>
      {!rules.length && <p>暂无订阅规则</p>}
      {action.error && <p role="alert">{action.error}</p>}
      <div>
        <Button
          variant="primary"
          size="sm"
          disabled={action.busy || JSON.stringify(rules) === JSON.stringify(items)}
          onClick={() => void action.run(() => save(rules))}
        >
          保存订阅规则
        </Button>
      </div>
    </section>
  )
}

function StandaloneRuntimeLogs({
  api,
  leftHidden,
  onExpandLeft,
  metricsStrip,
  onError,
}: {
  api: Partial<OperationsApi>
  leftHidden: boolean
  onExpandLeft(): void
  metricsStrip: React.ReactNode
  onError(error: unknown): void
}) {
  const levelSelectId = useId()
  const [filters, setFilters] = useState({ level: '', service: '', q: '', traceId: '' })
  const [selected, setSelected] = useState<RuntimeLogRecord | null>(null)
  const active = useContext(WorkbenchContext)?.active ?? true
  const logs = useRead(
    JSON.stringify(['standalone-runtime-logs', filters]),
    signal => api.auditRuntimeLogs?.({ ...filters, limit: 100 }, signal),
    onError,
  )

  const levelTone = (lvl: string) => {
    const upper = lvl.toUpperCase()
    if (upper.startsWith('ERR') || upper.startsWith('CRIT') || upper.startsWith('FAT')) return 'red' as const
    if (upper.startsWith('WARN')) return 'amber' as const
    return 'blue' as const
  }

  return (
    <>
      <form
        className="jx-work-toolbar jx-search-header"
        onSubmit={event => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          setFilters(prev => ({
            ...prev,
            service: field(data, 'service'),
            q: field(data, 'q'),
            traceId: field(data, 'traceId'),
          }))
        }}
      >
        <div className="jx-search-fields">
          <div className="jx-inline-select-field">
            <label htmlFor={levelSelectId}>日志级别</label>
            <SelectBox
              id={levelSelectId}
              compact
              value={filters.level}
              change={v => setFilters(prev => ({ ...prev, level: v }))}
              items={[
                { id: '', name: '全部级别' },
                { id: 'Information', name: 'Information' },
                { id: 'Warning', name: 'Warning' },
                { id: 'Error', name: 'Error' },
                { id: 'Critical', name: 'Critical' },
              ]}
            />
          </div>
          <label className="jx-inline-input-field">
            <span>服务名</span>
            <input name="service" defaultValue={filters.service} placeholder="如 kun-platform" />
          </label>
          <label className="jx-inline-input-field">
            <span>关键词</span>
            <input name="q" defaultValue={filters.q} placeholder="搜索日志消息或异常" />
          </label>
          <label className="jx-inline-input-field">
            <span>TraceId</span>
            <input name="traceId" defaultValue={filters.traceId} placeholder="关联追踪 ID" />
          </label>
        </div>
        <div className="jx-tools">
          <Button type="submit" variant="primary" size="sm">查询</Button>
          <Button
            type="reset"
            variant="outline"
            size="sm"
            onClick={() => setFilters({ level: '', service: '', q: '', traceId: '' })}
          >
            重置
          </Button>
        </div>
      </form>

      <TableScope>
        <div className="jx-work-toolbar jx-table-action-bar">
          <div className="jx-tools">
            {leftHidden && (
              <Button variant="ghost" size="sm" aria-label="展开左侧分类" onClick={onExpandLeft} icon={<PanelLeftOpen size={14} />} />
            )}
            <strong>单机服务运行日志</strong>
            <Badge tone="neutral">
              {logs.data?.host ? `主机 ${logs.data.host}` : '进程内结构化环形缓冲'}
            </Badge>
            {metricsStrip}
          </div>
          <div className="jx-tools">
            <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} onClick={logs.refresh}>刷新</Button>
            <TableSettings onRefresh={logs.refresh} />
          </div>
        </div>

        <ReadStatus state={logs} />
        <Table
          label="单机运行日志列表"
          columns={['时间', '级别', '服务 / 模块', '消息内容', 'TraceId', '操作']}
          rows={(logs.data?.items ?? []).map((item, index) => ({
            id: `${item.timestamp}-${item.spanId ?? index}`,
            cells: [
              formatDate(item.timestamp),
              <Badge tone={levelTone(item.level)}>{item.level}</Badge>,
              <div>
                <strong>{item.service}</strong>
                {item.category && <div className="jx-muted" style={{ fontSize: 12 }}>{item.category}</div>}
              </div>,
              <div>
                <div>{item.message}</div>
                {item.exceptionMessage && (
                  <small style={{ color: 'var(--dsw-alias-danger-text, #dc2626)' }}>
                    {item.exceptionType ? `${item.exceptionType}: ` : ''}{item.exceptionMessage}
                  </small>
                )}
              </div>,
              item.traceId ? <code>{item.traceId.slice(0, 12)}…</code> : '—',
              <Button variant="ghost" size="sm" onClick={() => setSelected(item)}>详情</Button>,
            ],
          }))}
        />
      </TableScope>

      <Drawer
        open={Boolean(active && selected)}
        title="运行日志详情"
        closeLabel="关闭日志详情"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="jx-audit-detail" style={{ display: 'grid', gap: 12 }}>
            <dl className="jx-detail-dl">
              <div><dt>时间</dt><dd>{formatDate(selected.timestamp)}</dd></div>
              <div><dt>级别</dt><dd><Badge tone={levelTone(selected.level)}>{selected.level}</Badge></dd></div>
              <div><dt>服务</dt><dd>{selected.service}</dd></div>
              <div><dt>日志类别</dt><dd><code>{selected.category || '—'}</code></dd></div>
              <div><dt>主机</dt><dd>{selected.host || '—'}</dd></div>
              <div><dt>TraceId</dt><dd><code>{selected.traceId || '—'}</code></dd></div>
              <div><dt>SpanId</dt><dd><code>{selected.spanId || '—'}</code></dd></div>
            </dl>
            <div>
              <strong>日志正文</strong>
              <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 6 }}>{selected.message}</pre>
            </div>
            {(selected.exceptionType || selected.exceptionMessage) && (
              <div>
                <strong>异常信息</strong>
                <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 6 }}>
                  {selected.exceptionType ? `${selected.exceptionType}\n` : ''}
                  {selected.exceptionMessage ?? ''}
                </pre>
              </div>
            )}
            {selected.attributes && Object.keys(selected.attributes).length > 0 && (
              <div>
                <strong>结构化属性</strong>
                <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 6 }}>
                  {JSON.stringify(selected.attributes, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </>
  )
}
