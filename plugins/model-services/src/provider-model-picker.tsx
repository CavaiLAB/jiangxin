import { useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { FormInput } from '@jx/ui-kit'
import type { Capabilities, Directory, DirectoryModel } from './api.ts'
import { creditSummary, referenceCredits } from './model-config.tsx'
import { Brand, modalities, type Preset } from './providers.tsx'
import './provider-model-picker.css'

interface Props {
  preset: Preset
  directory?: Directory
  loading: boolean
  refreshingDirectory?: boolean
  error?: string
  retry(): void
  onRefreshDirectory?(): void
  selected: string[]
  onChange(next: string[]): void
  discovered?: string[]
  discoveringUpstream?: boolean
  discoverNotice?: string
  discoverError?: string
  onDiscoverUpstream?(): void
  configurations?: Record<string, Capabilities | null | undefined>
  onConfigure?(id: string): void
  onBatch?(): void
}

const pageSize = 5
const remoteId = /^[A-Za-z0-9~][A-Za-z0-9_./:@~+\-]{0,199}$/
const emptyIds: string[] = []
const emptyConfigurations: Record<string, Capabilities | null | undefined> = {}

function formatContextCompact(tokens?: number | null) {
  if (!tokens) return null
  if (tokens >= 1_048_576 && tokens % 1_048_576 === 0) return `上下文 ${tokens / 1_048_576}M Token`
  if (tokens >= 1_000_000 && tokens % 1_000_000 === 0) return `上下文 ${tokens / 1_000_000}M Token`
  if (tokens >= 1024 && tokens % 1024 === 0) return `上下文 ${tokens / 1024}K Token`
  return `上下文 ${tokens.toLocaleString('zh-CN')} tokens`
}

function capabilityNames(model?: DirectoryModel, configured?: Capabilities | null) {
  const effortsCount = configured?.efforts?.length ?? model?.reasoningOptions?.find(x => x.type === 'effort')?.values?.length
  const reasoning = configured?.reasoning ?? model?.reasoning
  const toolCalling = configured?.toolCalling ?? model?.toolCalling
  const structured = configured?.structuredOutput ?? model?.structuredOutput
  return [
    reasoning && (effortsCount ? `思考 ${effortsCount} 档` : '推理'),
    toolCalling && '工具调用',
    structured && '结构化输出',
  ].filter(Boolean).join(' · ')
}

export function ProviderModelPicker({
  preset,
  directory,
  loading,
  refreshingDirectory = false,
  error,
  retry,
  onRefreshDirectory,
  selected,
  onChange,
  discovered = emptyIds,
  discoveringUpstream = false,
  discoverNotice,
  discoverError,
  onDiscoverUpstream,
  configurations = emptyConfigurations,
  onConfigure,
  onBatch,
}: Props) {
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
  const selfHosted = preset.id === 'gpuworks'
  const noCatalog = selfHosted || preset.id === 'custom'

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

  const date = directory?.fetchedAt ? new Date(directory.fetchedAt).toLocaleString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  let source = ''
  if (noCatalog) source = accountIds.size ? '模型来自本部署的同步结果，也可以手动添加 ID。' : '可从接口直接拉取最新模型，也可手动添加模型 ID。'
  else if (error) source = '公开目录读取失败，可手动添加模型 ID。' + error
  else if (loading) source = '正在读取公开模型目录…'
  else if (directory) source = 'Models.dev' + (directory.stale ? ' · 目录缓存' : ' · 实时参考目录') + (date ? ' · ' + date : '')
  let empty = '暂无目录模型，请在下方输入供应商模型 ID 添加。'
  if (onlySelected) empty = '没有符合条件的已选模型。'
  else if (needle) empty = '没有匹配的模型。'
  else if (noCatalog) empty = '暂无已同步的模型，可点上方「从接口获取最新模型」或在下方输入模型 ID 直接添加。'
  else if (loading) empty = '正在加载模型…'

  return (
    <section className="form-section provider-model-picker" aria-label="具体模型配置">
      <div className="picker-heading">
        <h3>具体模型配置（启用 <strong>{chosen.size}</strong>/{ids.length}）</h3>
        <span>勾选即随供应商保存自动登记并上线</span>
      </div>
      <div className="picker-tools">
        {onBatch && <Button type="button" variant="outline" size="sm" disabled={!chosen.size} onClick={onBatch}>批量配置</Button>}
        <Button type="button" variant="outline" size="sm" aria-pressed={onlySelected} onClick={() => { setOnlySelected(!onlySelected); setPage(0) }}>仅看已选</Button>
        {onDiscoverUpstream && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={discoveringUpstream}
            icon={<RefreshCw size={13} />}
            onClick={() => { setPage(0); onDiscoverUpstream() }}
          >
            {discoveringUpstream ? '正在获取…' : '从接口获取最新模型'}
          </Button>
        )}
        <div className="model-search">
          <FormInput
            type="search"
            leadingIcon={<Search size={15} />}
            aria-label="搜索供应商模型"
            placeholder="搜索模型名称或 ID"
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(0) }}
            onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
          />
        </div>
      </div>
      {(discoverError || discoverNotice) && (
        <p className="picker-discover-feedback" data-error={Boolean(discoverError)}>
          {discoverError || discoverNotice}
        </p>
      )}
      <div className="picker-grid">
        <div className="picker-table-scroll">
          <table aria-label="供应商模型配置">
            <colgroup>
              <col className="picker-check-col" />
              <col className="picker-name-col" />
              <col className="picker-capability-col" />
              <col className="picker-credit-col" />
              <col className="picker-tpm-col" />
              {onConfigure && <col className="picker-action-col" />}
            </colgroup>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="选中本页模型"
                    disabled={!visible.length}
                    checked={visible.length > 0 && selectedOnPage === visible.length}
                    ref={input => { if (input) input.indeterminate = selectedOnPage > 0 && selectedOnPage < visible.length }}
                    onChange={e => toggle(visible, e.target.checked)}
                  />
                </th>
                <th>模型</th>
                <th>模型能力</th>
                <th>Credit 倍率<small>输入 / 输出 / 缓存</small></th>
                <th>TPM（百万）</th>
                {onConfigure && <th>操作</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map(id => {
                const model = reference.get(id)
                const hasConfiguration = Object.prototype.hasOwnProperty.call(configurations, id)
                const configuration = configurations[id]
                const inputModes = configuration?.input ?? model?.modalities?.input ?? []
                const contextVal = configuration?.contextTokens ?? model?.limit?.context
                const contextLabel = formatContextCompact(contextVal)
                const capabilities = capabilityNames(model, configuration)
                const effectiveCredits = hasConfiguration ? configuration?.credits : referenceCredits(model?.cost)

                return (
                  <tr key={id} data-selected={chosen.has(id)}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={'选择 ' + id}
                        checked={chosen.has(id)}
                        onChange={e => toggle([id], e.target.checked)}
                      />
                    </td>
                    <td>
                      <div className="picker-model">
                        <Brand preset={preset} modelId={id} size={22} />
                        <div>
                          <strong>{model?.name || id}</strong>
                          {model?.name && model.name !== id && <code>{id}</code>}
                          {accountIds.has(id) && <small>{selfHosted ? '部署已同步' : '账号可用'}</small>}
                        </div>
                      </div>
                    </td>
                    <td>
                      {inputModes.length > 0 ? (
                        <div className="picker-modality-tags">
                          {inputModes.map(m => <span key={m} className="picker-tag">{modalities[m] ?? m}</span>)}
                        </div>
                      ) : <span className="picker-muted">未配置</span>}
                      {(contextLabel || capabilities) && (
                        <small>{[contextLabel, capabilities].filter(Boolean).join(' · ')}</small>
                      )}
                    </td>
                    <td>
                      <span>{effectiveCredits ? creditSummary(effectiveCredits) : '未配置'}</span>
                    </td>
                    <td>
                      <span>{configuration?.tpm == null ? '无限制' : configuration.tpm.toLocaleString('zh-CN')}</span>
                    </td>
                    {onConfigure && (
                      <td>
                        <Button type="button" size="sm" variant="ghost" className="picker-configure" aria-label={'配置 ' + id} onClick={() => onConfigure(id)}>配置</Button>
                        {hasConfiguration && <small>已填写</small>}
                      </td>
                    )}
                  </tr>
                )
              })}
              {!visible.length && <tr><td colSpan={onConfigure ? 6 : 5} className="picker-empty">{empty}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="picker-pagination">
          <span>共 {filtered.length} 项</span>
          <div>
            <Button type="button" size="sm" variant="ghost" aria-label="上一页模型" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} icon={<ChevronLeft size={14} />} />
            <span>{currentPage + 1} / {pages}</span>
            <Button type="button" size="sm" variant="ghost" aria-label="下一页模型" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)} icon={<ChevronRight size={14} />} />
          </div>
        </div>
      </div>
      <div className="picker-manual">
        <FormInput
          aria-label="手动输入供应商模型 ID"
          placeholder="请输入供应商模型 ID"
          autoComplete="off"
          dir="ltr"
          maxLength={200}
          value={manual}
          aria-invalid={!!manualError}
          aria-describedby={manualError ? errorId : undefined}
          onChange={e => { setManual(e.target.value); setManualError('') }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing) addManual() } }}
        />
        <Button type="button" size="sm" variant="outline" disabled={!manual.trim()} onClick={addManual} icon={<Plus size={14} />}>添加</Button>
      </div>
      {manualError && <p id={errorId} className="picker-error" role="alert">{manualError}</p>}
      {source && (
        <div className="picker-source">
          <span role="status">{source}</span>
          {!noCatalog && (error || directory?.stale) && (
            <Button type="button" size="sm" variant="ghost" disabled={loading || refreshingDirectory} onClick={onRefreshDirectory ?? retry}>
              重试
            </Button>
          )}
          {!noCatalog && !error && !directory?.stale && onRefreshDirectory && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={loading || refreshingDirectory}
              icon={<RefreshCw size={12} />}
              onClick={onRefreshDirectory}
            >
              {refreshingDirectory ? '正在同步…' : '刷新公开目录'}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
