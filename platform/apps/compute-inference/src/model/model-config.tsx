import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput } from '@jx/ui-kit'
import type { Capabilities, CreditRates, Credits, CreditWindow, DirectoryModel, Model, ModelInput } from './api.ts'
import { effortLevels, kindFor, logicalId, referenceFor } from './providers.tsx'

const flags = {
  streaming: '流式输出 (Streaming)',
  toolCalling: '工具调用 (Tool Calling)',
  reasoning: '深度思考 (Reasoning)',
  structuredOutput: '结构化输出 (Structured Output)',
  gui: 'GUI 任务处理 (GUI Task Handling)',
} as const
const flagKeys = Object.keys(flags) as (keyof typeof flags)[]
const dayNames = ['一', '二', '三', '四', '五', '六', '日']

export const modalityChoices: Record<string, string> = {
  text: '文本 (Text)',
  image: '图片 (Image)',
  audio: '音频 (Audio)',
  video: '视频 (Video)',
  pdf: 'PDF',
  embedding: '向量 (Embedding)',
}

export const outputModalityChoices: Record<string, string> = {
  text: '文本 (Text)',
  image: '图片 (Image)',
  audio: '音频 (Audio)',
  video: '视频 (Video)',
  embedding: '向量 (Embedding)',
}

export const defaultWindows: CreditWindow[] = [
  { days: [1, 2, 3, 4, 5], start: '09:00', end: '12:00' },
  { days: [1, 2, 3, 4, 5], start: '14:00', end: '18:00' },
]
const metadataKeys = ['input', 'output', 'contextTokens', 'maxInputTokens', 'maxOutputTokens', ...flagKeys, 'efforts'] as const

export interface RateText { input: string; output: string; cache: string }
export interface CreditDraft { mode: 'unified' | 'peak'; unified: RateText; peak: RateText; offPeak: RateText; windows: CreditWindow[] }
export interface BatchPatch {
  metadata?: Capabilities
  credits?: Credits | null
  tpm?: number | null
  access?: { allTenants: boolean; tenants: string[] }
}

function textOf(rates?: CreditRates | null): RateText {
  return {
    input: rates?.input == null ? '' : String(rates.input),
    output: rates?.output == null ? '' : String(rates.output),
    cache: rates?.cache == null ? '' : String(rates.cache),
  }
}

export function creditDraft(credits?: Credits | null): CreditDraft {
  return {
    mode: credits?.mode === 'peak' ? 'peak' : 'unified',
    unified: textOf(credits?.unified),
    peak: textOf(credits?.peak),
    offPeak: textOf(credits?.offPeak),
    windows: credits?.windows?.length
      ? credits.windows.map(window => ({ ...window, days: [...window.days] }))
      : defaultWindows.map(window => ({ ...window, days: [...window.days] })),
  }
}

export function parseRate(raw: string) {
  const text = raw.trim()
  if (!text) return null
  if (!/^(?:0|[1-9]\d{0,3})(?:\.\d{1,3})?$/.test(text) || Number(text) > 5000) return undefined
  return Number(text)
}

export function parseTpm(raw: string) {
  const text = raw.trim()
  if (!text || text === '0') return null
  if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(text)) return undefined
  const value = Number(text)
  return value > 0 && value <= 1_000_000 ? value : undefined
}

function pack(rates: RateText): CreditRates | 'invalid' {
  const input = parseRate(rates.input), output = parseRate(rates.output), cache = parseRate(rates.cache)
  if (input === undefined || output === undefined || cache === undefined) return 'invalid'
  return { input, output, cache }
}

function blank(rates: CreditRates) {
  return rates.input == null && rates.output == null && rates.cache == null
}

export function creditsValue(draft: CreditDraft): Credits | null | 'invalid' {
  const unified = pack(draft.unified), peak = pack(draft.peak), offPeak = pack(draft.offPeak)
  if (unified === 'invalid' || peak === 'invalid' || offPeak === 'invalid') return 'invalid'
  if (draft.mode === 'unified' && blank(unified) && blank(peak) && blank(offPeak)) return null
  const windows = draft.windows.map(window => ({ ...window, start: window.start.slice(0, 5), end: window.end.slice(0, 5) }))
  if (draft.mode === 'peak' && windows.some(window => window.days.length === 0 || !/^\d{2}:\d{2}$/.test(window.start) || !/^\d{2}:\d{2}$/.test(window.end) || window.start >= window.end)) {
    return 'invalid'
  }
  return { mode: draft.mode, unified, peak, offPeak, windows: draft.mode === 'peak' ? windows : null }
}

export function referenceRates(cost?: { input?: number; output?: number; cache_read?: number }): RateText {
  const money = (value?: number) => value == null ? '' : String(Math.min(5000, Math.max(0, Math.round(value * 1000) / 1000)))
  return { input: money(cost?.input), output: money(cost?.output), cache: money(cost?.cache_read) }
}

export function referenceCredits(cost?: { input?: number; output?: number; cache_read?: number }): Credits | null {
  if (!cost || (cost.input == null && cost.output == null && cost.cache_read == null)) return null
  const priced = creditsValue({ ...creditDraft(null), unified: referenceRates(cost) })
  return priced === 'invalid' ? null : priced
}

function rateSummary(rates?: CreditRates | null) {
  const values = [rates?.input, rates?.output, rates?.cache]
  return values.every(value => value == null) ? '' : values.map(value => value ?? '—').join(' / ')
}

export function creditSummary(credits?: Credits | null) {
  if (credits?.mode === 'peak') {
    const peak = rateSummary(credits.peak), offPeak = rateSummary(credits.offPeak)
    return peak || offPeak ? `峰时 ${peak || '—'} · 闲时 ${offPeak || '—'}` : '未配置'
  }
  const unified = rateSummary(credits?.unified)
  return unified ? `统一倍率：${unified}` : '未配置'
}

function scale(raw: string, factor: number) {
  const value = parseRate(raw)
  if (value == null) return raw
  return String(Math.min(5000, Math.round(value * factor * 1000) / 1000))
}

export function metadataOf(caps: Capabilities): Capabilities {
  return Object.fromEntries(metadataKeys.map(key => [key, caps[key] ?? null]))
}

export function baseModel(
  remote: string,
  catalogId: string,
  upstreamId: string,
  registered?: Model,
  reference?: DirectoryModel,
  defaultFallback?: string,
): ModelInput {
  if (registered) {
    return { ...registered }
  }
  const caps: Capabilities = reference ? { ...referenceFor(reference) } : {}
  const kind = kindFor({ remote, reference })
  if (kind === 'chat' && caps.streaming == null) caps.streaming = true
  if (!caps.credits) {
    const autoCredits = referenceCredits(reference?.cost)
    if (autoCredits) caps.credits = autoCredits
  }
  const name = logicalId(remote, catalogId)
  if (defaultFallback && defaultFallback !== name && !caps.fallback) {
    caps.fallback = defaultFallback
  }
  return {
    name,
    label: reference?.name ?? remote,
    remoteName: remote,
    upstreamId,
    revision: 0,
    kind,
    capacity: kind === 'embedding' ? 1024 : caps.contextTokens || 4096,
    allTenants: true,
    tenants: [],
    enabled: true,
    capabilities: caps,
  }
}

export function overlayModel(base: ModelInput, patch: BatchPatch): ModelInput {
  const capabilities = { ...(base.capabilities ?? {}) }
  if (patch.metadata) Object.assign(capabilities, patch.metadata)
  if (patch.credits !== undefined) capabilities.credits = patch.credits
  if (patch.tpm !== undefined) capabilities.tpm = patch.tpm
  return {
    ...base,
    capabilities,
    capacity: patch.metadata && base.kind === 'chat' && patch.metadata.contextTokens ? patch.metadata.contextTokens : base.capacity,
    allTenants: patch.access?.allTenants ?? base.allTenants,
    tenants: patch.access ? patch.access.tenants : base.tenants,
  }
}

export function batchBody(models: { name: string; revision: number }[], patch: BatchPatch) {
  const modules: string[] = []
  const capabilities: Capabilities = {}
  if (patch.metadata) { modules.push('metadata'); Object.assign(capabilities, patch.metadata) }
  if (patch.credits !== undefined) { modules.push('credits'); capabilities.credits = patch.credits }
  if (patch.tpm !== undefined) { modules.push('tpm'); capabilities.tpm = patch.tpm }
  if (patch.access) modules.push('access')
  return {
    models,
    modules,
    capabilities: modules.some(item => item !== 'access') ? capabilities : null,
    allTenants: patch.access?.allTenants,
    tenants: patch.access?.tenants,
  }
}

export function MultiTagSelect({ label, hint, choices, selected, change, placeholder = '点击选择' }: {
  label: string
  hint?: string
  choices: Record<string, string>
  selected?: string[] | null
  change(values: string[]): void
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const values = selected ?? []

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function toggleValue(key: string, checked: boolean) {
    const next = checked ? [...new Set([...values, key])] : values.filter(item => item !== key)
    change(next)
  }

  return (
    <div className="multi-tag-field" ref={boxRef}>
      <div className="multi-tag-label">{label}</div>
      {hint && <div className="multi-tag-hint">{hint}</div>}
      <div
        className="multi-tag-control"
        data-open={open || undefined}
        onClick={() => setOpen(v => !v)}
      >
        <div className="multi-tag-chips">
          {values.length > 0 ? values.map(key => (
            <span key={key} className="multi-tag-chip" onClick={e => e.stopPropagation()}>
              <span>{choices[key] ?? key}</span>
              <button
                type="button"
                aria-label={`移除 ${choices[key] ?? key}`}
                onClick={() => toggleValue(key, false)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          )) : <span className="multi-tag-placeholder">{placeholder}</span>}
        </div>
        <button
          type="button"
          className="multi-tag-trigger"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          onClick={e => { e.stopPropagation(); setOpen(v => !v) }}
        >
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div id={listId} className="multi-tag-menu" role="group" aria-label={label + '选项'}>
          {Object.entries(choices).map(([key, name]) => (
            <label key={key} className="multi-tag-option">
              <input
                type="checkbox"
                checked={values.includes(key)}
                onChange={event => toggleValue(key, event.target.checked)}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

function TriStateFlag({ label, value, change }: { label: string; value?: boolean | null; change(next: boolean | null): void }) {
  const options = [{ value: true, label: '支持' }, { value: false, label: '不支持' }, { value: null, label: '未声明' }] as const
  return (
    <div className="flag-field" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {options.map(option => (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={(value ?? null) === option.value}
            onClick={() => change(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function CapabilityFields({ caps, set, reference, adopt, requireContext = false, triState = false }: {
  caps: Capabilities
  set(next: Capabilities): void
  reference?: Capabilities
  adopt?(): void
  requireContext?: boolean
  triState?: boolean
}) {
  const setKey = <K extends keyof Capabilities>(key: K, next: Capabilities[K]) =>
    set({ ...caps, [key]: next, ...(key === 'reasoning' && next === false ? { efforts: [] } : {}) })

  return (
    <section className="form-section">
      {reference && adopt && (
        <div className="ref-banner">
          <div>
            <strong>参考配置可用</strong>
            <span>可直接采用参考配置，也可在下方逐项修改。</span>
          </div>
          <Button variant="outline" type="button" size="sm" onClick={adopt}>采用参考配置</Button>
        </div>
      )}
      <div className="section-heading">
        <div>
          <h3>模态与运行限制</h3>
          <p>{reference ? '支持多模态输入输出、上下文窗口及推理思考能力声明。' : '配置模型输入输出模态、Token 限制与核心能力开关。'}</p>
        </div>
      </div>
      <div className="field-grid">
        <MultiTagSelect
          label="输入模态（Input Modality）"
          choices={modalityChoices}
          selected={caps.input}
          change={value => setKey('input', value)}
        />
        <MultiTagSelect
          label="输出模态（Output Modality）"
          choices={outputModalityChoices}
          selected={caps.output}
          change={value => setKey('output', value)}
        />
      </div>
      <div className="field-grid three">
        {([
          ['contextTokens', '上下文窗口'],
          ['maxInputTokens', '最大输入 Token'],
          ['maxOutputTokens', '最大输出 Token'],
        ] as const).map(([key, label]) => (
          <NumberField
            key={key}
            label={label}
            value={caps[key] ?? ''}
            required={requireContext && key === 'contextTokens'}
            change={value => setKey(key, value)}
          />
        ))}
      </div>
      <div className="capability-subheading">核心能力</div>
      {triState ? (
        <div className="flag-grid">
          {flagKeys.map(key => (
            <TriStateFlag key={key} label={flags[key]} value={caps[key]} change={value => setKey(key, value)} />
          ))}
        </div>
      ) : (
        <div className="capability-switch-grid">
          {flagKeys.map(key => (
            <div className="capability-switch-card" key={key}>
              <span>{flags[key]}</span>
              <Switch
                checked={Boolean(caps[key])}
                label={flags[key]}
                onChange={on => setKey(key, on)}
              />
            </div>
          ))}
        </div>
      )}
      {caps.reasoning !== false && (
        <MultiTagSelect
          label="支持的思考档位（Reasoning Effort）"
          hint="不填写表示支持深度思考，但思考档位不可配置。"
          choices={Object.fromEntries(effortLevels.map(level => [level, level]))}
          selected={caps.efforts}
          change={value => setKey('efforts', value)}
          placeholder="未限制档位（点击选择）"
        />
      )}
    </section>
  )
}

function NumberField({ label, value, change, required }: { label: string; value: number | ''; required?: boolean; change(value: number | null): void }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <FormInput
        id={id}
        type="number"
        required={required}
        min={1}
        max={100000000}
        value={value}
        placeholder="未配置"
        onChange={event => change(event.target.value ? Number(event.target.value) : null)}
      />
      <FieldDescription>Token</FieldDescription>
    </Field>
  )
}

function RateRow({ prefix, title, rates, change }: { prefix: string; title: string; rates: RateText; change(next: RateText): void }) {
  const fields = [['input', '输入'], ['output', '输出'], ['cache', '缓存命中']] as const
  return (
    <tr>
      <th scope="row" className="credit-rule-label">{title}</th>
      {fields.map(([key, label]) => {
        const aria = prefix + label + ' Token'
        return (
          <td key={key}>
            <FormInput
              aria-label={aria}
              inputMode="decimal"
              value={rates[key]}
              placeholder="不计入"
              onChange={event => change({ ...rates, [key]: event.target.value })}
            />
          </td>
        )
      })}
    </tr>
  )
}

export function CreditFields({ draft, set, cost }: { draft: CreditDraft; set(next: CreditDraft): void; cost?: { input?: number; output?: number; cache_read?: number } }) {
  const [factor, setFactor] = useState('1')
  const [factorError, setFactorError] = useState('')
  const active = draft.mode === 'peak'

  function applyFactor() {
    if (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/.test(factor) || Number(factor) <= 0) {
      setFactorError('系数需大于 0，最多三位小数。')
      return
    }
    const multiplier = Number(factor)
    const apply = (rates: RateText): RateText => ({
      input: scale(rates.input, multiplier),
      output: scale(rates.output, multiplier),
      cache: scale(rates.cache, multiplier),
    })
    set({ ...draft, unified: apply(draft.unified), peak: apply(draft.peak), offPeak: apply(draft.offPeak) })
    setFactorError('')
  }

  return (
    <section className="form-section">
      <div className="section-heading">
        <div>
          <h3>Credit 倍率</h3>
          <p>设置不同用量对应的 Credits，用于消费者用量统计、额度限制与成本换算。</p>
        </div>
      </div>
      {cost && (
        <div className="ref-banner">
          <div>
            <strong>参考值可用</strong>
            <span>参考值：输入 {cost.input ?? '—'} / 输出 {cost.output ?? '—'} / 缓存 {cost.cache_read ?? '—'}（填入后可在下方直接修改）。</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const next = referenceRates(cost)
              set({ ...draft, unified: next, peak: next, offPeak: next })
            }}
          >
            填入参考报价
          </Button>
        </div>
      )}
      <div className="credit-toolbar">
        <div className="mode-switch" role="group" aria-label="换算模式">
          <span className="credit-mode-caption">换算模式</span>
          <Button type="button" size="sm" variant="outline" aria-pressed={draft.mode === 'unified'} onClick={() => set({ ...draft, mode: 'unified' })}>统一倍率</Button>
          <Button type="button" size="sm" variant="outline" aria-pressed={active} onClick={() => set({ ...draft, mode: 'peak' })}>峰谷倍率</Button>
        </div>
        <div className="factor-line">
          <FormInput aria-label="积分系数" inputMode="decimal" value={factor} onChange={event => { setFactor(event.target.value); setFactorError('') }} />
          <Button type="button" variant="outline" size="sm" onClick={applyFactor}>按系数调整</Button>
        </div>
      </div>
      <p className="muted-copy">所有倍率均为选填，单项支持 0–5000，最多 3 位小数；空白表示该用量不扣减 Credits。</p>
      <div className="credit-table-wrap">
        <table className="credit-rule-table">
          <thead>
            <tr>
              <th>倍率区间</th>
              <th>输入 Token<small>Credits / 1M Token</small></th>
              <th>输出 Token<small>Credits / 1M Token</small></th>
              <th>缓存命中<small>Credits / 1M Token</small></th>
            </tr>
          </thead>
          <tbody>
            {!active ? (
              <RateRow prefix="统一" title="统一倍率" rates={draft.unified} change={unified => set({ ...draft, unified })} />
            ) : (
              <>
                <RateRow prefix="峰时" title="峰时倍率" rates={draft.peak} change={peak => set({ ...draft, peak })} />
                <RateRow prefix="闲时" title="闲时倍率" rates={draft.offPeak} change={offPeak => set({ ...draft, offPeak })} />
              </>
            )}
          </tbody>
        </table>
      </div>
      {active && <Windows windows={draft.windows} change={windows => set({ ...draft, windows })} />}
      {factorError && <FieldError role="alert">{factorError}</FieldError>}
    </section>
  )
}

function Windows({ windows, change }: { windows: CreditWindow[]; change(next: CreditWindow[]): void }) {
  return (
    <div className="window-list">
      <p>时区固定 UTC+8。未落入下列时段的时间按闲时。</p>
      {windows.map((window, index) => (
        <div className="window-line" key={index}>
          {dayNames.map((name, day) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={window.days.includes(day + 1)}
                aria-label={'时段 ' + (index + 1) + ' 周' + name}
                onChange={event => change(windows.map((item, itemIndex) =>
                  itemIndex === index
                    ? { ...item, days: event.target.checked ? [...item.days, day + 1].sort() : item.days.filter(value => value !== day + 1) }
                    : item))}
              />
              {name}
            </label>
          ))}
          <FormInput
            aria-label={'时段 ' + (index + 1) + ' 开始'}
            type="time"
            value={window.start}
            onChange={event => change(windows.map((item, itemIndex) => itemIndex === index ? { ...item, start: event.target.value } : item))}
          />
          <FormInput
            aria-label={'时段 ' + (index + 1) + ' 结束'}
            type="time"
            value={window.end}
            onChange={event => change(windows.map((item, itemIndex) => itemIndex === index ? { ...item, end: event.target.value } : item))}
          />
          <Button type="button" size="sm" variant="ghost" disabled={windows.length === 1} onClick={() => change(windows.filter((_, itemIndex) => itemIndex !== index))}>移除</Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" disabled={windows.length >= 8} onClick={() => change([...windows, { days: [1, 2, 3, 4, 5], start: '09:00', end: '12:00' }])}>添加时段</Button>
    </div>
  )
}

export function BatchForm({ count, allowAccess, busy, close, submit }: {
  count: number; allowAccess: boolean; busy: boolean; close(): void; submit(patch: BatchPatch): void
}) {
  const [modules, setModules] = useState<string[]>([])
  const [caps, setCaps] = useState<Capabilities>({})
  const [credits, setCredits] = useState<CreditDraft>(creditDraft(null))
  const [tpm, setTpm] = useState('')
  const [scope, setScope] = useState('all')
  const [tenants, setTenants] = useState('')
  const [error, setError] = useState('')
  const choices = [['metadata', '能力元数据'], ['credits', '积分倍率'], ['tpm', 'TPM'], ...(allowAccess ? [['access', '开放范围']] : [])]
  function toggle(module: string) { setModules(current => current.includes(module) ? current.filter(item => item !== module) : [...current, module]) }
  function apply(event: FormEvent) {
    event.preventDefault()
    if (!modules.length) { setError('请选择要批量修改的模块。'); return }
    const patch: BatchPatch = {}
    if (modules.includes('metadata')) {
      if (caps.contextTokens && [caps.maxInputTokens, caps.maxOutputTokens].some(value => value && value > caps.contextTokens!)) {
        setError('最大输入和输出 Token 均不能超过上下文窗口。')
        return
      }
      if (caps.efforts?.length === 1 && caps.efforts[0] === 'none') { setError('思考档位不能只选择 none。'); return }
      patch.metadata = metadataOf(caps)
    }
    if (modules.includes('credits')) {
      const value = creditsValue(credits)
      if (value === 'invalid') { setError('积分倍率需为 0 到 5000，最多三位小数；峰时时段需有星期且开始早于结束。'); return }
      patch.credits = value
    }
    if (modules.includes('tpm')) {
      const value = parseTpm(tpm)
      if (value === undefined) { setError('TPM 需大于 0，或留空表示不限制。单位是百万 Token / 分钟。'); return }
      patch.tpm = value
    }
    if (modules.includes('access')) {
      const all = scope === 'all'
      const list = all ? [] : Array.from(new Set(tenants.split(/[\s,，]+/).filter(Boolean)))
      if (!all && (!list.length || list.some(item => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item)))) {
        setError('请填写有效的租户 UUID。')
        return
      }
      patch.access = { allTenants: all, tenants: list }
    }
    setError('')
    submit(patch)
  }
  return (
    <form className="editor-form" onSubmit={apply}>
      <fieldset className="editor-scroll" disabled={busy}>
        <section className="form-section">
          <h3>选择要覆盖的模块</h3>
          <p>将覆盖 {count} 个模型。未勾选的模块保持不变。</p>
          <div className="batch-modules">
            {choices.map(([value, label]) => (
              <label key={value}><input type="checkbox" checked={modules.includes(value!)} onChange={() => toggle(value!)} />{label}</label>
            ))}
          </div>
        </section>
        {modules.includes('metadata') && (
          <>
            <CapabilityFields caps={caps} set={setCaps} triState />
            <p className="batch-note">勾选后，能力声明会整段替换。留在「未声明」或空白会清空原来的值。</p>
          </>
        )}
        {modules.includes('credits') && <CreditFields draft={credits} set={setCredits} />}
        {modules.includes('tpm') && <section className="form-section"><h3>每分钟 Token 上限 (TPM)</h3><TpmInput value={tpm} change={setTpm} /></section>}
        {modules.includes('access') && (
          <section className="form-section">
            <h3>开放范围</h3>
            <div className="mode-switch">
              <Button type="button" size="sm" variant="outline" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>全部租户</Button>
              <Button type="button" size="sm" variant="outline" aria-pressed={scope === 'selected'} onClick={() => setScope('selected')}>指定租户</Button>
            </div>
            {scope === 'selected' && (
              <Field>
                <FieldLabel>租户 UUID</FieldLabel>
                <FormInput aria-label="批量租户 UUID" value={tenants} onChange={event => setTenants(event.target.value)} placeholder="多个租户用逗号或换行分隔" />
              </Field>
            )}
          </section>
        )}
        {error && <FieldError role="alert">{error}</FieldError>}
      </fieldset>
      <div className="editor-footer">
        <Button variant="outline" type="button" onClick={close} disabled={busy}>取消</Button>
        <Button variant="primary" type="submit" disabled={busy}>{busy ? '正在保存…' : '应用批量配置'}</Button>
      </div>
    </form>
  )
}

export function TpmInput({ value, change }: { value: string; change(next: string): void }) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>TPM（百万 Token / 分钟）</FieldLabel>
      <FormInput id={id} inputMode="decimal" value={value} placeholder="无限制（0 或留空表示不限制）" onChange={event => change(event.target.value)} />
      <FieldDescription>限制该模型每分钟可处理的 Token 数量；0 或留空表示不限制。单位：百万 Token / 分钟。</FieldDescription>
    </Field>
  )
}
