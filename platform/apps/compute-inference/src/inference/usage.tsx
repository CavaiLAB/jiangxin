import { useCallback, useState } from 'react'
import { Button, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { DatePicker, zhCN } from '@jx/ui-kit'
import { Download } from 'lucide-react'
import type { ComparedUsage, UsageGroup, UsageRow } from './api'
import { RequestReceipts } from './analysis'
import { count, formatCredits, matches, Metric, ProgressBar, ReadPanel, ResourceTable, SearchBox, segmentedTab, useRead, type ViewProps } from './ui'

function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
const tabs = [segmentedTab('model', '按模型'), segmentedTab('workspace', '按工作空间'), segmentedTab('member', '按成员')] as const
export const balanced = (row: ComparedUsage) => row.kun.requests === row.gpuWorks.requests && row.kun.inputTokens === row.gpuWorks.inputTokens && row.kun.outputTokens === row.gpuWorks.outputTokens

function exportCsv(headers: string[], rows: unknown[][], day: string) {
  const cell = (value: unknown) => {
    const text = String(value ?? '')
    return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"'
  }
  const content = [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = 'inference-usage-' + day + '.csv'; anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function UsageView(props: ViewProps) {
  const { api, upstream, onAccessError } = props
  const [tab, setTab] = useState('model')
  const [day, setDay] = useState(() => dateKey(new Date()))
  const [query, setQuery] = useState('')
  const local = useRead(useCallback((signal: AbortSignal) => api.usage((tab === 'deployment' ? 'model' : tab) as UsageGroup, day, signal), [api, tab, day]))
  const comparison = useRead(useCallback((signal: AbortSignal) => upstream ? api.reconciledUsage(upstream, day, signal) : Promise.resolve({ rows: [] }), [api, upstream, day]))
  const changeDay = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); setDay(dateKey(date)) }
  const group = upstream ? [...tabs, segmentedTab('deployment', '按部署对账')] as const : tabs
  const rows = local.kind === 'ready' ? local.data.items.filter(row => matches(query, row.id)) : []
  const compared = comparison.kind === 'ready' ? comparison.data.rows.filter(row => matches(query, row.servedName)) : []
  const total = (field: 'requests' | 'inputTokens' | 'outputTokens') => local.kind === 'ready' ? local.data.items.reduce((sum, row) => sum + row[field], 0) : null
  const credits = local.kind === 'ready' && local.data.items.some(row => row.credits != null) ? local.data.items.reduce((sum, row) => sum + (row.credits ?? 0), 0) : null
  return <>
    <div className="inference-filter-bar"><SegmentedTabs label="用量分组" items={group} value={tab} onChange={setTab} />
      <DatePicker aria-label="统计日期" value={new Date(day + 'T00:00:00')} locale={zhCN} onValueChange={value => { if (value) setDay(dateKey(value)) }} disabledDates={{ after: new Date() }} />
      <Button variant="ghost" size="sm" onClick={() => changeDay(0)}>今天</Button><Button variant="ghost" size="sm" onClick={() => changeDay(-1)}>昨天</Button>
      <SearchBox label="搜索用量" placeholder="搜索名称或模型路由" value={query} onChange={setQuery} />
      <Button variant="outline" icon={<Download size={14} />} disabled={tab === 'deployment' ? comparison.kind !== 'ready' : local.kind !== 'ready'} onClick={() => {
        if (tab === 'deployment') exportCsv(['路由', 'Kun 请求', 'GPUWorks 请求', 'Kun 输入', 'GPUWorks 输入', 'Kun 输出', 'GPUWorks 输出'], compared.map(row => [row.servedName, row.kun.requests, row.gpuWorks.requests, row.kun.inputTokens, row.gpuWorks.inputTokens, row.kun.outputTokens, row.gpuWorks.outputTokens]), day)
        else exportCsv(['名称', '请求数', '输入 Token', '输出 Token', '积分'], rows.map(row => [row.id, row.requests, row.inputTokens, row.outputTokens, row.credits]), day)
      }}>导出 CSV</Button>
    </div>
    <div className="inference-kpis">
      <Metric label="总请求数" value={count(total('requests'))} detail={day} />
      <Metric label="输入 / 输出 Token" value={count(total('inputTokens')) + ' / ' + count(total('outputTokens'))} detail="按调用结算记录汇总" />
      <Metric label="消耗积分" value={credits == null ? '未计量' : formatCredits(credits)} detail="真实已结算积分" />
      <Metric label="Kun ↔ GPUWorks 对账" value={comparison.kind === 'error' ? '暂不可用' : comparison.kind !== 'ready' ? '正在读取' : !comparison.data.rows.length ? '暂无记录' : comparison.data.rows.every(balanced) ? '一致' : '存在差异'} detail="按上游密钥及服务端自然日核对" />
    </div>
    {tab === 'deployment' ? <ReadPanel state={comparison} permission="usage:read" onAccessError={onAccessError}>{() =>
      <ResourceTable<ComparedUsage> title="部署用量对账" rows={compared} getRowId={row => row.servedName} empty="所选日期暂无对账记录" columns={[
        { id: 'servedName', title: '模型路由', sortable: true, render: row => <code>{row.servedName}</code> },
        { id: 'status', title: '对账状态', render: row => <Tag tone={balanced(row) ? 'success' : 'neutral'}>{balanced(row) ? '一致' : '差异'}</Tag> },
        { id: 'requests', title: 'Kun / GPUWorks 请求', render: row => count(row.kun.requests) + ' / ' + count(row.gpuWorks.requests) },
        { id: 'input', title: '输入 Token 对比', render: row => <CompareBar left={row.kun.inputTokens} right={row.gpuWorks.inputTokens} /> },
        { id: 'output', title: '输出 Token 对比', render: row => <CompareBar left={row.kun.outputTokens} right={row.gpuWorks.outputTokens} /> },
      ]} />}</ReadPanel> : <ReadPanel state={local} permission="usage:read" onAccessError={onAccessError}>{() =>
      <ResourceTable<UsageRow> title="Kun 用量" rows={rows} getRowId={row => row.id} empty="所选日期暂无用量记录" columns={[
        { id: 'id', title: '名称或编号', sortable: true }, { id: 'requests', title: '请求数', sortable: true, render: row => count(row.requests) },
        { id: 'inputTokens', title: '输入 Token', sortable: true, render: row => count(row.inputTokens) },
        { id: 'outputTokens', title: '输出 Token', sortable: true, render: row => count(row.outputTokens) },
        { id: 'credits', title: '积分', sortable: true, render: row => row.credits == null ? '未计量' : formatCredits(row.credits) },
      ]} />}</ReadPanel>}
    {upstream && <RequestReceipts {...props} day={day} query={query} />}
  </>
}
function CompareBar({ left, right }: { left: number; right: number }) {
  const max = Math.max(1, left, right)
  return <div className="inference-compare"><span>Kun {count(left)}</span><ProgressBar label="Kun 用量" value={left / max * 100} />
    <span>GPUWorks {count(right)}</span><ProgressBar label="GPUWorks 用量" value={right / max * 100} /></div>
}
