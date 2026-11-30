import { useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react'
import { Button, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@jx/ui-kit/standalone'
import type { Capabilities, Directory, DirectoryModel } from './api'
import { creditSummary } from './model-config'
import { Brand, modalities, type Preset } from './providers'
import './provider-model-picker.css'

interface Props {
  preset: Preset
  directory?: Directory
  loading: boolean
  error?: string
  retry(): void
  selected: string[]
  onChange(next: string[]): void
  discovered?: string[]
  configurations?: Record<string, Capabilities | null | undefined>
  onConfigure?(id: string): void
  onBatch?(): void
}

const pageSize = 5
const remoteId = /^[A-Za-z0-9~][A-Za-z0-9_./:@~+\-]{0,199}$/
const emptyIds: string[] = []
const emptyConfigurations: Record<string, Capabilities | null | undefined> = {}

function modalityNames(values?: string[]) {
  return values?.map(value => modalities[value] ?? value).join('、') || '—'
}

function capabilityNames(model?: DirectoryModel) {
  return [
    model?.reasoning && '推理',
    model?.toolCalling && '工具调用',
    model?.structuredOutput && '结构化输出',
  ].filter(Boolean).join(' · ')
}

export function ProviderModelPicker({ preset, directory, loading, error, retry, selected, onChange, discovered = emptyIds, configurations = emptyConfigurations, onConfigure, onBatch }: Props) {
  const [query, setQuery] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  const [page, setPage] = useState(0)
  const [manual, setManual] = useState('')
  const [manualError, setManualError] = useState('')
  const errorId = useId()
  const [manualRows, setManualRows] = useState<string[]>([])
  const chosen = useMemo(() => new Set(selected), [selected])
  const accountIds = useMemo(() => new Set(discovered), [discovered])
  const reference = useMemo(() => new Map(directory?.models.map(model => [model.id, model])), [directory])
  const ids = useMemo(() => [...new Set([...accountIds, ...reference.keys(), ...manualRows, ...selected])],
    [accountIds, reference, manualRows, selected])
  const needle = query.trim().toLowerCase()
  const filtered = ids.filter(id => (!onlySelected || chosen.has(id)) &&
    (id.toLowerCase().includes(needle) || reference.get(id)?.name?.toLowerCase().includes(needle)))
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pages - 1)
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const selectedOnPage = visible.filter(id => chosen.has(id)).length
  const selfHosted = preset.group === '自托管'

  function toggle(idsToChange: string[], add: boolean) {
    const next = new Set(selected)
    for (const id of idsToChange) {
      if (add) next.add(id)
      else next.delete(id)
    }
    onChange([...next])
  }
  function addManual() {
    const id = manual.trim()
    if (!remoteId.test(id)) {
      setManualError('请输入有效的模型 ID，长度最多 200 个字符。')
      return
    }
    if (!accountIds.has(id) && !reference.has(id) && !manualRows.includes(id)) {
      setManualRows([...manualRows, id])
    }
    if (!chosen.has(id)) toggle([id], true)
    setManual('')
    setManualError('')
    setQuery(id)
    setPage(0)
  }

  const date = directory?.fetchedAt ? new Date(directory.fetchedAt).toLocaleDateString('zh-CN') : ''
  let source = ''
  if (selfHosted) source = accountIds.size ? '模型来自本部署的同步结果，也可以手动添加 ID。' : '可手动添加已部署的模型 ID，或在连接生效后同步。'
  else if (error) source = '公开目录读取失败，可手动添加模型 ID。' + error
  else if (loading) source = '正在读取公开模型目录…'
  else if (directory) source = 'Models.dev' + (directory.stale ? ' · 目录缓存' : ' · 参考目录') + (date ? ' · ' + date : '')
  let empty = '暂无目录模型，可手动添加模型 ID。'
  if (onlySelected) empty = '没有符合条件的已选模型。'
  else if (needle) empty = '没有匹配的模型。'
  else if (selfHosted) empty = '暂无已同步的模型。'
  else if (loading) empty = '正在加载模型…'

  return <section className="form-section provider-model-picker" aria-label="模型配置">
    <div className="picker-heading"><h3>模型配置</h3><span>已选 <strong>{chosen.size}</strong> / {ids.length}</span>
      {onBatch && <Button type="button" variant="outline" size="sm" disabled={!chosen.size} onClick={onBatch}>批量配置</Button>}</div>
    <div className="picker-tools">
      <div className="model-search"><Search size={15} /><Input type="search" aria-label="搜索供应商模型" placeholder="搜索模型名称或 ID" value={query}
        onChange={e => { setQuery(e.target.value); setPage(0) }} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} /></div>
      <Button type="button" variant="outline" size="sm" aria-pressed={onlySelected} onClick={() => { setOnlySelected(!onlySelected); setPage(0) }}>仅看已选</Button>
    </div>
    <div className="picker-grid">
      <div className="picker-table-scroll"><Table aria-label="供应商模型配置">
        <colgroup><col className="picker-check-col" /><col className="picker-name-col" /><col className="picker-capability-col" /><col className="picker-credit-col" /><col className="picker-tpm-col" />{onConfigure && <col className="picker-action-col" />}</colgroup>
        <TableHeader><TableRow><TableHead><input type="checkbox" aria-label="选中本页模型" disabled={!visible.length}
          checked={visible.length > 0 && selectedOnPage === visible.length}
          ref={input => { if (input) input.indeterminate = selectedOnPage > 0 && selectedOnPage < visible.length }}
          onChange={e => toggle(visible, e.target.checked)} /></TableHead>
          <TableHead>模型</TableHead><TableHead>模型能力</TableHead><TableHead>Credit 倍率<small>输入 / 输出 / 缓存</small></TableHead><TableHead>TPM（百万）</TableHead>
          {onConfigure && <TableHead>操作</TableHead>}
        </TableRow></TableHeader>
        <TableBody>{visible.map(id => {
          const model = reference.get(id)
          const capabilities = capabilityNames(model)
          const hasConfiguration = Object.prototype.hasOwnProperty.call(configurations, id)
          const configuration = configurations[id]
          return <TableRow key={id} data-selected={chosen.has(id)}>
            <TableCell><input type="checkbox" aria-label={'选择 ' + id} checked={chosen.has(id)} onChange={e => toggle([id], e.target.checked)} /></TableCell>
            <TableCell><div className="picker-model"><Brand preset={preset} modelId={id} size={22} /><div>
              <strong>{model?.name || id}</strong>{model?.name && model.name !== id && <code>{id}</code>}
              {accountIds.has(id) && <small>{selfHosted ? '部署已同步' : '账号可用'}</small>}
            </div></div></TableCell>
            <TableCell><span>{modalityNames(model?.modalities?.input)}</span><small>输出 · {modalityNames(model?.modalities?.output)}</small>
              <small>{model?.limit?.context ? model.limit.context.toLocaleString('zh-CN') + ' tokens' : '上下文未配置'}</small>
              {capabilities && <small>{capabilities}</small>}</TableCell>
            <TableCell><span>{hasConfiguration ? creditSummary(configuration?.credits) : '未配置'}</span></TableCell>
            <TableCell><span>{configuration?.tpm == null ? '无限制' : configuration.tpm.toLocaleString('zh-CN')}</span></TableCell>
            {onConfigure && <TableCell><Button type="button" size="sm" variant="link" className="picker-configure" aria-label={'配置 ' + id} onClick={() => onConfigure(id)}>配置</Button>
              {hasConfiguration && <small>已填写</small>}</TableCell>}
          </TableRow>
        })}
          {!visible.length && <TableRow><TableCell colSpan={onConfigure ? 6 : 5} className="picker-empty">{empty}</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <div className="picker-pagination"><span>共 {filtered.length} 项</span><div>
        <Button type="button" size="icon-sm" variant="ghost" aria-label="上一页模型" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft /></Button>
        <span>{currentPage + 1} / {pages}</span>
        <Button type="button" size="icon-sm" variant="ghost" aria-label="下一页模型" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}><ChevronRight /></Button>
      </div></div>
    </div>
    {source && <div className="picker-source"><span role="status">{source}</span>
      {!selfHosted && (error || directory?.stale) && <Button type="button" size="sm" variant="link" disabled={loading} onClick={retry}>重试</Button>}</div>}
    <div className="picker-manual"><Input aria-label="手动输入供应商模型 ID" placeholder="手动输入供应商模型 ID" autoComplete="off" dir="ltr" maxLength={200}
      value={manual} aria-invalid={!!manualError} aria-describedby={manualError ? errorId : undefined}
      onChange={e => { setManual(e.target.value); setManualError('') }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing) addManual() } }} />
      <Button type="button" size="sm" variant="outline" disabled={!manual.trim()} onClick={addManual}><Plus />添加 ID</Button>
    </div>
    {manualError && <p id={errorId} className="picker-error" role="alert">{manualError}</p>}
  </section>
}
