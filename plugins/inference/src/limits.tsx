import { useCallback, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { CreditPeriod, LimitRule } from './api'
import { count, errorText, Feedback, formatCredits, ReadPanel, Table, useRead, type ViewProps } from './ui'

const periods = { day: '每日', week: '每周一', month: '每月一日' }
const empty: LimitRule = { scope: 'platform', actor: '', modelGroup: '', enabled: null, period: null,
  credits: null, defaultMemberCredits: null, tokensPerMinute: null }

export function LimitsView({ api, allowed, onAccessError }: ViewProps) {
  const [editing, setEditing] = useState<LimitRule>()
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const read = useCallback((signal: AbortSignal) => api.limits(signal), [api])
  const state = useRead(read, revision)
  const writable = allowed('limit:write')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (name: string) => String(fields.get(name) ?? '').trim()
    const numeric = (name: string) => value(name) ? Number(value(name)) : null
    const scope = value('scope')
    const actor = value('actor')
    const modelGroup = value('modelGroup')
    const scoped = !!(actor || modelGroup)
    const mode = value('enabled')
    setBusy(true)
    setError(undefined)
    try {
      await api.saveLimit(scope, {
        actor, modelGroup, enabled: scoped || mode === '' ? null : mode === 'on',
        period: scoped ? null : (value('period') || null) as CreditPeriod | null,
        credits: numeric('credits'), defaultMemberCredits: numeric('defaultMemberCredits'), tokensPerMinute: numeric('tokensPerMinute'),
      })
      setEditing(undefined)
      refresh(version => version + 1)
    } catch (reason) { setError(reason); onAccessError(reason) }
    finally { setBusy(false) }
  }

  return <>
    {writable && !editing && <Button variant="primary" onClick={() => { setError(undefined); setEditing(empty) }}>配置额度</Button>}
    {editing && <form className="inference-form" aria-label="配置积分额度" onSubmit={event => void save(event)}>
      <label>范围<input name="scope" placeholder="租户 UUID 或 platform" defaultValue={editing.scope} readOnly={editing !== empty} required /></label>
      <label>成员或应用标识<input name="actor" defaultValue={editing.actor} readOnly={editing !== empty} maxLength={200} /></label>
      <label>模型组<input name="modelGroup" defaultValue={editing.modelGroup} readOnly={editing !== empty} maxLength={96} /></label>
      <label>积分拦截<select name="enabled" defaultValue={editing.enabled == null ? '' : editing.enabled ? 'on' : 'off'}>
        <option value="">继承</option><option value="on">启用</option><option value="off">关闭，继续结算</option>
      </select></label>
      <label>重置周期<select name="period" defaultValue={editing.period ?? ''}>
        <option value="">继承，缺省每周一</option>
        {Object.entries(periods).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <label>积分上限<input type="number" name="credits" min="0" max="1000000000000" step="any" defaultValue={editing.credits ?? ''} /></label>
      <label>成员默认积分<input type="number" name="defaultMemberCredits" min="0" max="1000000000000" step="any" defaultValue={editing.defaultMemberCredits ?? ''} /></label>
      <label>每分钟 Token 上限<input type="number" name="tokensPerMinute" min="1" max="1000000000000" step="1" defaultValue={editing.tokensPerMinute ?? ''} /></label>
      <div className="inference-toolbar">
        <Button type="submit" variant="primary" disabled={busy}>{busy ? '正在保存' : '保存额度'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => { setEditing(undefined); setError(undefined) }}>取消</Button>
      </div>
    </form>}
    {error !== undefined && <Feedback danger>{errorText(error, 'limit:write')}</Feedback>}
    <ReadPanel state={state} permission="limit:read" onAccessError={onAccessError}>{data => <Table title="积分额度"
      columns={['范围', '主体', '模型组', '拦截', '重置', '积分上限', '成员默认积分', '每分钟 Token', ...(writable ? ['操作'] : [])]}
      empty={data.items.length ? undefined : '还未设置积分额度。'}>
      {data.items.map(rule => <tr key={[rule.scope, rule.actor, rule.modelGroup].join(':')}>
        <td>{rule.scope === 'platform' ? '平台默认' : rule.scope}</td>
        <td>{rule.actor || '默认'}</td><td>{rule.modelGroup || '全部'}</td>
        <td>{rule.enabled == null ? '继承' : rule.enabled ? '启用' : '关闭'}</td>
        <td>{rule.period ? periods[rule.period] : '继承'}</td>
        <td>{rule.credits == null ? '—' : formatCredits(rule.credits)}</td>
        <td>{rule.defaultMemberCredits == null ? '—' : formatCredits(rule.defaultMemberCredits)}</td>
        <td>{count(rule.tokensPerMinute)}</td>
        {writable && <td><Button size="sm" variant="ghost" disabled={!!editing} onClick={() => { setError(undefined); setEditing(rule) }}>编辑</Button></td>}
      </tr>)}
    </Table>}</ReadPanel>
  </>
}
