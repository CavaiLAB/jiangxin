import { useCallback, useState, type FormEvent } from 'react'
import { Button, Modal, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { PortalContainerProvider } from '@jx/ui-kit'
import { Plus } from 'lucide-react'
import type { CreditPeriod, LimitRule } from './api'
import { count, errorText, Feedback, formatCredits, InputField, matches, Metric, ReadPanel, ResourceTable, SearchBox, SelectField, useRead, type ViewProps } from './ui'

const periods = { day: '每日', week: '每周一', month: '每月一日' }
const empty: LimitRule = { scope: 'platform', actor: '', modelGroup: '', enabled: null, period: null, credits: null, defaultMemberCredits: null, tokensPerMinute: null }
const scopeLabel = (rule: LimitRule) => rule.actor ? rule.actor.startsWith('service/') ? '应用定向' : '成员定向' : rule.scope === 'platform' ? '平台默认' : '工作空间'

export function LimitsView({ api, allowed, onAccessError }: ViewProps) {
  const [editing, setEditing] = useState<LimitRule>()
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [enabled, setEnabled] = useState('inherit')
  const [period, setPeriod] = useState('inherit')
  const [query, setQuery] = useState('')
  const [scopeFilter, setScopeFilter] = useState('all')
  const state = useRead(useCallback((signal: AbortSignal) => api.limits(signal), [api]), revision)
  const writable = allowed('limit:write')
  function edit(rule: LimitRule) {
    setEditing(rule); setEnabled(rule.enabled == null ? 'inherit' : rule.enabled ? 'on' : 'off'); setPeriod(rule.period ?? 'inherit'); setError(undefined)
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const value = (name: string) => String(fields.get(name) ?? '').trim()
    const numeric = (name: string) => value(name) ? Number(value(name)) : null
    const actor = value('actor'), modelGroup = value('modelGroup')
    const scoped = !!(actor || modelGroup)
    setBusy(true); setError(undefined)
    try {
      await api.saveLimit(value('scope'), {
        actor, modelGroup, enabled: scoped || enabled === 'inherit' ? null : enabled === 'on',
        period: scoped || period === 'inherit' ? null : period as CreditPeriod,
        credits: numeric('credits'), defaultMemberCredits: numeric('defaultMemberCredits'), tokensPerMinute: numeric('tokensPerMinute'),
      })
      setEditing(undefined); refresh(version => version + 1)
    } catch (reason) { setError(reason); onAccessError(reason) }
    finally { setBusy(false) }
  }
  return <>
    <ReadPanel state={state} permission="limit:read" onAccessError={onAccessError}>{data => {
      const platform = data.items.find(row => row.scope === 'platform' && !row.actor && !row.modelGroup)
      const rules = data.items.filter(row => matches(query, row.scope, row.actor, row.modelGroup) && (scopeFilter === 'all' || scopeLabel(row) === scopeFilter))
      return <>
        <div className="inference-kpis">
          <Metric label="平台默认策略" value={platform?.enabled === true ? '启用拦截' : platform?.enabled === false ? '仅结算' : '继承策略'} detail="关闭时持续计算真实积分" />
          <Metric label="工作空间规则" value={data.items.filter(row => row.scope !== 'platform' && !row.actor).length} detail="本租户范围与模型组" />
          <Metric label="成员与应用定向规则" value={data.items.filter(row => row.actor).length} detail="按主体独立计量" />
          <Metric label="默认重置周期" value={periods[platform?.period ?? 'week']} detail="按北京时间重置" />
        </div>
        <div className="inference-filter-bar"><SearchBox label="搜索额度规则" placeholder="搜索范围、主体或模型组" value={query} onChange={setQuery} />
          <SelectField label="规则范围" value={scopeFilter} onChange={setScopeFilter} options={[{ value: 'all', label: '全部范围' }, ...['平台默认', '工作空间', '成员定向', '应用定向'].map(value => ({ value, label: value }))]} />
          <div className="inference-toolbar-end">{writable && <Button variant="primary" icon={<Plus size={14} />} onClick={() => edit(empty)}>配置额度</Button>}</div>
        </div>
        <ResourceTable<LimitRule> title="积分额度" rows={rules} getRowId={row => [row.scope, row.actor, row.modelGroup].join(':')} empty="还未设置匹配的积分额度" columns={[
          { id: 'scope', title: '规则范围', sortable: true, render: row => <div className="inference-cell-stack"><Tag tone="neutral">{scopeLabel(row)}</Tag><span>{row.scope === 'platform' ? '平台默认' : row.scope}</span></div> },
          { id: 'actor', title: '主体与模型组', render: row => <div className="inference-cell-stack"><strong>{row.actor || '全部主体'}</strong><span>{row.modelGroup || '全部模型组'}</span></div> },
          { id: 'enabled', title: '积分拦截', render: row => <Tag tone={row.enabled ? 'success' : 'neutral'}>{row.enabled == null ? '继承' : row.enabled ? '启用' : '关闭'}</Tag> },
          { id: 'period', title: '重置周期', render: row => row.period ? periods[row.period] : '继承' },
          { id: 'credits', title: '积分上限', sortable: true, render: row => row.credits == null ? '继承' : formatCredits(row.credits) },
          { id: 'defaultMemberCredits', title: '成员默认积分', sortable: true, render: row => row.defaultMemberCredits == null ? '继承' : formatCredits(row.defaultMemberCredits) },
          { id: 'tokensPerMinute', title: '每分钟 Token', sortable: true, render: row => count(row.tokensPerMinute) },
          ...(writable ? [{ id: 'actions', title: '操作', render: (row: LimitRule) => <Button variant="ghost" size="sm" onClick={() => edit(row)}>编辑</Button> }] : []),
        ]} />
      </>
    }}</ReadPanel>
    {editing && <Modal open title="配置积分额度" closeLabel="关闭额度配置" onClose={() => { if (!busy) setEditing(undefined) }} className="jx-work-modal jx-work-modal-wide">
      <PortalContainerProvider><form aria-label="配置积分额度" onSubmit={event => void save(event)}>
        <div className="jx-two-col-form">
          <InputField label="范围" name="scope" placeholder="租户 UUID 或 platform" defaultValue={editing.scope} readOnly={editing !== empty} required description="租户封顶与平台默认策略由平台管理。" />
          <InputField label="成员或应用标识" name="actor" defaultValue={editing.actor} readOnly={editing !== empty} maxLength={200} description="应用使用 service/ 前缀，留空配置范围默认值。" />
          <InputField label="模型组" name="modelGroup" defaultValue={editing.modelGroup} readOnly={editing !== empty} maxLength={96} />
          <SelectField label="积分拦截" value={enabled} onChange={setEnabled} options={[{ value: 'inherit', label: '继承' }, { value: 'on', label: '启用' }, { value: 'off', label: '关闭，继续结算' }]} />
          <SelectField label="重置周期" value={period} onChange={setPeriod} options={[{ value: 'inherit', label: '继承，缺省每周一' }, ...Object.entries(periods).map(([value, label]) => ({ value, label }))]} />
          <InputField label="积分上限" type="number" name="credits" min={0} max={1e12} step="any" defaultValue={editing.credits ?? ''} />
          <InputField label="成员默认积分" type="number" name="defaultMemberCredits" min={0} max={1e12} step="any" defaultValue={editing.defaultMemberCredits ?? ''} />
          <InputField label="每分钟 Token 上限" type="number" name="tokensPerMinute" min={1} max={1e12} step={1} defaultValue={editing.tokensPerMinute ?? ''} />
        </div>
        {error !== undefined && <Feedback danger>{errorText(error, 'limit:write')}</Feedback>}
        <div className="jx-form-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(undefined)}>取消</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? '正在保存' : '保存额度'}</Button></div>
      </form></PortalContainerProvider>
    </Modal>}
  </>
}
