import { useContext, useId, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import { Activity, Bell, Fingerprint, LogIn, Zap } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { ConsoleNotification, NotificationRule, OperationEvent, OperationsApi } from '../api'
import { notificationCategories, useNotifications } from '../notifications'
import { Badge, field, formatDate, PagingBar, ReadStatus, required, Segments, SelectBox, SpacePicker, statusLabels, Table, useAction, useRead, useSpace, WorkbenchContext, Workspace } from './workbench'

const views = [{ id: 'audit', label: '日志审计中心' }, { id: 'delivery', label: '消息通知与前端推送' }] as const
const logViews = [{ id: 'logins', label: '登录日志' }, { id: 'operations', label: '操作与审批哈希链审计' }] as const
const pageSize = 30

export function AuditNotifications({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const scopeSelectId = useId()
  const space = useSpace(api, onAccessError)
  const [scope, setScope] = useState<'all' | 'tenant'>('all')
  const tenant = space.locked || scope === 'tenant' ? space.tenant : undefined
  const [view, setView] = useState<typeof views[number]['id']>('audit')
  const feed = useNotifications()
  const overview = useRead(JSON.stringify([tenant, feed?.sequence ?? 0]), signal => api.auditOverview?.(tenant, signal), onAccessError)
  const stats = overview.data
  return <Workspace title="日志审计与消息">
    <div className="jx-work-toolbar jx-work-title"><h2>日志审计与实时消息推送</h2>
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
      {(scope === 'tenant' || space.locked) && <SpacePicker items={space.items} tenant={space.tenant} change={space.select} disabled={space.locked} />}
    </div>
    {scope === 'tenant' && <ReadStatus state={space.spaces} />}<ReadStatus state={overview} />
    <div className="jx-audit-kpis">
      <article><Fingerprint /><span>审计链完整性</span><strong>{stats ? stats.chainValid ? '校验通过' : '校验异常' : '—'}</strong><small>{stats ? '最新区块 #' + stats.latestBlock : '暂无校验结果'}</small></article>
      <article><LogIn /><span>今日登录事件</span><strong>{stats?.todayLogins ?? '—'}</strong><small>{stats ? stats.todayFailedLogins + ' 次登录失败' : '暂无统计'}</small></article>
      <article><Activity /><span>在线实时推送连接</span><strong>{stats?.activePushSubscribers ?? '—'}</strong><small>SSE 订阅连接</small></article>
      <article><Bell /><span>消息投递</span><strong>{stats?.todayNotifications ?? '—'}</strong><small>今日通知</small></article>
    </div>
    <div className="jx-work-toolbar jx-underline-toolbar"><Segments underline label="日志与消息工作台" options={views} value={view} change={setView} /></div>
    {view === 'audit' ? <Logs key={tenant ?? 'all'} api={api} tenant={tenant} onError={onAccessError} /> :
      <Delivery api={api} onError={onAccessError} onSimulated={item => { feed?.push(item); overview.refresh() }} />}
  </Workspace>
}

function Logs({ api, tenant, onError }: { api: Partial<OperationsApi>; tenant?: string; onError(error: unknown): void }) {
  const filterSelectId = useId()
  const [view, setView] = useState<typeof logViews[number]['id']>('logins')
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
    <div className="jx-work-toolbar"><Segments label="日志类型" options={logViews} value={view} change={id => { setView(id); setFilters({ q: '', status: '', category: '', offset: 0 }) }} /></div>
    <form key={view} className="jx-work-toolbar" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      setFilters({ q: field(data, 'q'), status: field(data, 'status'), category: field(data, 'category'), offset: 0 })
    }} onReset={() => setFilters({ q: '', status: '', category: '', offset: 0 })}>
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
      <Button type="submit" variant="primary" size="sm">查询</Button><Button type="reset" size="sm" variant="outline">重置</Button>
    </form>
    <ReadStatus state={current} />
    {operation ? <Table label="操作与审批哈希链审计" columns={['操作时间', '操作人', '操作模块', '动作与目标', '状态', '审计链', '操作']}
      rows={(ops.data?.items ?? []).map(item => ({ id: item.id, cells: [
        formatDate(item.occurredAt), item.actor, auditCategories[item.category], <>{item.summary}<small>{item.action}</small></>,
        statusLabels[item.status] ?? item.status, <code className="jx-hash-chip" title={item.entryHash}>{item.entryHash.slice(0, 22)}…</code>,
        <Button size="sm" variant="ghost" onClick={() => setDetail(item)}>查看详情</Button>,
      ] }))} /> :
      <Table label="登录日志" columns={['时间', '用户', '登录入口与方式', 'IP 地址 / 终端环境', '状态', '说明']}
        rows={(logins.data?.items ?? []).map(item => ({ id: item.id, cells: [
          formatDate(item.occurredAt), <>{item.displayName}<small>{item.account}</small></>, <>{item.clientId}<small>{item.channel}</small></>,
          <>{item.ipAddress}<small className="jx-user-agent" title={item.userAgent}>{item.userAgent}</small></>,
          <Badge tone={item.outcome === 'succeeded' ? 'green' : 'red'}>{statusLabels[item.outcome]}</Badge>, item.reason ?? '—',
        ] }))} />}
    <PagingBar total={current.data?.total ?? 0} offset={filters.offset} limit={pageSize} change={offset => setFilters(old => ({ ...old, offset }))} />
    {detail && <Drawer open={active} onClose={() => setDetail(null)} title="审计链详情" closeLabel="关闭审计链详情" width="min(580px, 96vw)">
      <div className="jx-work-form">
        <h3>#{detail.sequence} · {detail.action}</h3><p>{detail.summary}</p>
        <dl className="jx-hash-details"><dt>上一条哈希</dt><dd><code>{detail.previousHash || '—'}</code></dd><dt>当前哈希</dt><dd><code>{detail.entryHash}</code></dd></dl>
        <h3>脱敏载荷（JSON）</h3><pre className="jx-audit-json">{prettyPayload(detail.payloadJson)}</pre>
      </div>
    </Drawer>}
  </>
}

function prettyPayload(payload: string) {
  try { return JSON.stringify(JSON.parse(payload), null, 2) }
  catch { return '载荷不可用' }
}

function Delivery({ api, onError, onSimulated }: { api: Partial<OperationsApi>; onError(error: unknown): void; onSimulated(item: ConsoleNotification): void }) {
  const feed = useNotifications()
  const action = useAction(onError)
  const rules = feed?.data.rules ?? []
  return <>
    <div className="jx-work-toolbar jx-work-title"><h2>实时消息投递</h2>
      <Button variant="primary" size="sm" icon={<Zap size={15} />} disabled={action.busy} onClick={() => void action.run(async () => {
        onSimulated(await required(api.simulateNotification)({ category: 'approval' }))
      })}>模拟推送一条新入组消息到前端</Button></div>
    {(action.error || feed?.error) && <p className="jx-work-status" role="alert">{action.error || feed?.error}</p>}
    <Table label="消息投递" columns={['业务类别', '消息标题', '前端状态', 'SMTP', '时间']} rows={(feed?.data.items ?? []).map(item => ({
      id: item.id, cells: [notificationCategories[item.category], item.title, item.isRead ? '已读' : '未读',
        <Badge tone={item.emailStatus === 'sent' ? 'green' : item.emailStatus === 'failed' ? 'red' : 'neutral'}>{statusLabels[item.emailStatus] ?? '—'}</Badge>, formatDate(item.createdAt)],
    }))} />
    <Rules key={JSON.stringify(rules)} items={rules} save={async next => { await required(api.saveNotificationRules)(next); await feed?.refresh() }} onError={onError} />
  </>
}

function Rules({ items, onError, save }: { items: NotificationRule[]; onError(error: unknown): void; save(items: NotificationRule[]): Promise<void> }) {
  const [rules, setRules] = useState(items)
  const action = useAction(onError)
  const change = (id: string, key: 'sseEnabled' | 'emailEnabled', checked: boolean) =>
    setRules(previous => previous.map(rule => rule.category === id ? { ...rule, [key]: checked } : rule))
  return <section className="jx-work-form jx-rule-box" aria-label="消息订阅规则">
    <h2>消息订阅规则</h2>
    <div className="jx-rule-grid">{rules.map(rule => <fieldset key={rule.category}>
      <legend>{rule.label}</legend>
      <label><input type="checkbox" checked={rule.sseEnabled} onChange={e => change(rule.category, 'sseEnabled', e.target.checked)} />SSE 实时推送</label>
      <label><input type="checkbox" checked={rule.emailEnabled} onChange={e => change(rule.category, 'emailEnabled', e.target.checked)} />SMTP 邮件通知</label>
    </fieldset>)}</div>
    {!rules.length && <p>暂无订阅规则</p>}{action.error && <p role="alert">{action.error}</p>}
    <div><Button variant="primary" size="sm" disabled={action.busy || JSON.stringify(rules) === JSON.stringify(items)} onClick={() => void action.run(() => save(rules))}>保存订阅规则</Button></div>
  </section>
}
