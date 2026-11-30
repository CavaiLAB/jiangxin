import { useId, useState, type ComponentProps, type FormEvent } from 'react'
import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Field, FieldDescription, FieldError, FieldLabel, Select, SelectContent,
  SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit'
import { ProviderModelPicker } from './provider-model-picker.tsx'
import { ProviderEndpoint } from './provider-endpoint.tsx'
import { useProviderDirectory } from './use-provider-directory.ts'
import { BatchForm, CapabilityFields, CreditFields, TpmInput, baseModel, creditDraft, creditsValue, overlayModel, parseTpm } from './model-config.tsx'
import type { Capabilities, Model, ModelGatewayApi, ModelInput, Upstream, UpstreamWrite } from './api.ts'
import { Brand, kindFor, logicalId, providers, referenceFor, type ModelRow, type Preset } from './providers.tsx'

interface Actions { busy: boolean; close(): void }
const idPattern = '[a-z0-9][a-z0-9._\\-]{0,95}'
const tenantId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function value(data: FormData, name: string) { return String(data.get(name) ?? '').trim() }

export function TextField({ label, hint, ...props }: ComponentProps<typeof Input> & { label: string; hint?: string }) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><Input id={id} {...props} />
    {hint && <FieldDescription>{hint}</FieldDescription>}</Field>
}
export function Choice({ label, current, choices, change, disabled }: {
  label: string; current: string; choices: { value: string; label: string }[]; change(value: string): void; disabled?: boolean
}) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select items={choices} value={current} disabled={disabled} onValueChange={v => { if (v != null) change(v) }}>
      <SelectTrigger id={id} className="jx:w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{choices.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
    </Select></Field>
}
export function Footer({ busy, close, label }: Actions & { label: string }) {
  return <div className="editor-footer"><Button variant="outline" type="button" onClick={close} disabled={busy}>取消</Button>
    <Button variant="primary" type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button></div>
}

interface ProviderDraft {
  label?: string; id?: string; url?: string; credential?: string; selected?: string[]; sourceId?: string
  models?: Record<string, ModelInput>
}

export function ProviderForm({ item, preset, choose, readDirectory, connections = [], models = [], onTitle, busy, close, save }: Actions & {
  item?: Upstream; connections?: Upstream[]; models?: Model[]; preset?: Preset; choose(preset?: Preset): void
  onTitle?(title: string | null): void
  readDirectory: ModelGatewayApi['directory']; save(input: UpstreamWrite): void
}) {
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<string | null>(null)
  const [batchOpen, setBatchOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const [drafts, setDrafts] = useState<Record<string, ProviderDraft>>({})
  const directory = useProviderDirectory(readDirectory, preset?.group === '自托管' ? undefined : preset?.id)
  const filtered = providers.filter(p => (p.label + p.id + p.group).toLowerCase().includes(query.trim().toLowerCase()))
  if (!preset) return <div className="supplier-picker">
    <div className="model-search"><Input type="search" icon={<Search size={15} />} aria-label="搜索供应商" placeholder="搜索名称，例如 DeepSeek、百炼" value={query} onChange={e => setQuery(e.target.value)} /></div>
    <div className="supplier-options">{filtered.map(p => <Button key={p.id} variant="outline" className="supplier-pick" onClick={() => choose(p)}>
      <Brand preset={p} /><span>{p.label}<small>{p.group}</small></span><ChevronRight size={15} /></Button>)}</div>
    {!filtered.length && <p role="status">没有匹配的供应商。</p>}
  </div>
  const draft = drafts[preset.id] ?? {}
  const patch = (change: ProviderDraft) => setDrafts(previous => ({
    ...previous, [preset.id]: { ...previous[preset.id], ...change },
  }))
  const deployments = !item && preset.id === 'gpustack' ? connections.filter(s => s.provider === 'gpustack' && s.reviewed) : []
  const deployment = draft.sourceId !== undefined ? deployments.find(s => s.id === draft.sourceId) :
    deployments.length === 1 ? deployments[0] : undefined
  let suggestedId = preset.id
  for (let suffix = 2; connections.some(s => s.id === suggestedId); suffix++) suggestedId = preset.id + '-' + suffix
  const selected = draft.selected ?? item?.candidateModels ?? []
  // 连接地址由当前供应商预设或管理员草稿决定，目录异步刷新只更新模型参考信息。
  const baseUrl = draft.url ?? item?.baseUrl ?? deployment?.baseUrl ?? preset.url
  const upstreamId = item?.id ?? draft.id ?? suggestedId
  const supplier: Upstream = item ?? { id: upstreamId, label: draft.label ?? preset.label, provider: preset.id === 'gpustack' ? 'gpustack' : 'openai-compatible',
    baseUrl, credentialRef: draft.credential ?? null, revision: 0, active: null, reviewed: false, health: 'unknown', checkedAt: null, discovered: [] }
  const configurations: Record<string, Capabilities | null | undefined> = {}
  for (const model of models) if (model.upstreamId === item?.id) configurations[model.remoteName] = model.capabilities
  for (const [remote, model] of Object.entries(draft.models ?? {})) configurations[remote] = model.capabilities
  function registeredFor(remote: string) { return models.find(model => model.upstreamId === item?.id && model.remoteName === remote) }
  function openModel(remote: string) { setFocus(remote); setFormError(''); onTitle?.('配置模型 · ' + remote) }
  function leaveModel() { setFocus(null); setBatchOpen(false); onTitle?.(null) }
  if (focus) {
    const stored = draft.models?.[focus]
    const registered = registeredFor(focus)
    return <ModelForm row={{ remote: focus, reference: directory.data?.models.find(model => model.id === focus), registered: stored ? { ...stored, enabled: registered?.enabled ?? false } : registered }}
      supplier={supplier} draftNote busy={busy} close={leaveModel} save={input => { patch({ models: { ...draft.models, [focus]: input } }); leaveModel() }} />
  }
  if (batchOpen) return <BatchForm count={selected.length} allowAccess busy={busy} close={leaveModel} submit={change => {
    const next = { ...draft.models }
    for (const remote of selected) next[remote] = overlayModel(next[remote] ?? baseModel(remote, preset.id, upstreamId, registeredFor(remote), directory.data?.models.find(model => model.id === remote)), change)
    patch({ models: next }); leaveModel()
  }} />
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!preset) return
    const form = new FormData(e.currentTarget)
    const id = item?.id ?? value(form,'id')
    const configuredModels = selected.flatMap(remote => draft.models?.[remote] ? [{ ...draft.models[remote]!, upstreamId: id }] : [])
    if (configuredModels.some(model => !model.allTenants && model.tenants.length === 0)) { setFormError('有模型已填写参数，但还没有开放范围。请打开配置补全，或在批量配置里选择开放范围。'); return }
    if (new Set(configuredModels.map(model => model.name)).size !== configuredModels.length) { setFormError('工作区模型 ID 重复，请分别打开模型配置修改。'); return }
    setFormError('')
    const payload: UpstreamWrite = { id, label: value(form,'label'), baseUrl: value(form,'url'), credentialRef: value(form,'ref') || null,
      catalogId: preset.id, provider: preset.id === 'gpustack' ? 'gpustack' : 'openai-compatible', revision: item?.revision ?? 0, candidateModels: selected }
    save(configuredModels.length ? { ...payload, configuredModels } : payload)
  }
  return <form className="editor-form" onSubmit={submit}><fieldset className="editor-scroll" disabled={busy}>
    <section className="form-section"><div className="supplier-choice"><Brand preset={preset} size={32} /><strong>{preset.label}</strong>
      {!item && <Button type="button" size="sm" variant="ghost" onClick={() => choose()}><ArrowLeft />重新选择</Button>}</div>
      <div className="field-grid"><TextField label="供应商名称" name="label" required maxLength={100} value={draft.label ?? item?.label ?? preset.label} onChange={e => patch({label:e.target.value})} />
        <TextField label="连接编号" name="id" required readOnly={!!item} pattern={idPattern} value={draft.id ?? item?.id ?? suggestedId} onChange={e => patch({id:e.target.value})} /></div>
      {deployments.length > 1 && <Choice label="已有部署" current={deployment?.id ?? ''}
        choices={[{value:'',label:'手动填写'}, ...deployments.map(s => ({value:s.id,label:s.label}))]}
        change={sourceId => patch({sourceId, url:undefined, selected:[]})} />}
      <ProviderEndpoint key={preset.id} preset={preset} value={baseUrl} change={url => patch({url})} />
      <TextField label="凭据引用" name="ref" value={draft.credential ?? item?.credentialRef ?? ''} onChange={e => patch({credential:e.target.value})}
        pattern="secretRef://platform/models/.+" placeholder={'secretRef://platform/models/' + preset.id}
        hint="填写该部署中已保存的模型凭据引用。无需认证的本机服务可以留空。" /></section>
    <ProviderModelPicker key={preset.id} preset={preset} directory={directory.data} loading={directory.loading} error={directory.error}
      retry={directory.retry} selected={selected} configurations={configurations} onConfigure={openModel} onBatch={() => { if (selected.length) { setBatchOpen(true); onTitle?.('批量配置') } }}
      discovered={item?.baseUrl === baseUrl ? item.discovered : deployment?.baseUrl === baseUrl ? deployment.discovered : undefined} onChange={next => patch({selected:next})} />
    {formError && <FieldError role="alert">{formError}</FieldError>}
  </fieldset><Footer busy={busy} close={close} label="保存供应商" /></form>
}

export function ModelForm({ row, supplier, busy, close, save, draftNote = false }: Actions & {
  row: ModelRow; supplier: Upstream; draftNote?: boolean; save(input: ModelInput): void
}) {
  const item = row.registered
  const ref = row.reference ? referenceFor(row.reference) : undefined
  const [caps,setCaps] = useState<Capabilities>({ ...(item ? item.capabilities : ref), contextTokens: item?.capabilities?.contextTokens ?? (item?.kind === 'chat' ? item.capacity : item ? null : ref?.contextTokens) })
  const [credits,setCredits] = useState(() => creditDraft(item?.capabilities?.credits))
  const [tpm,setTpm] = useState(item?.capabilities?.tpm == null ? '' : String(item.capabilities.tpm))
  const [fallback,setFallback] = useState(item?.capabilities?.fallback ?? '')
  const [kind,setKind] = useState<Model['kind']>(kindFor(row))
  const [scope,setScope] = useState(item?.allTenants ? 'all' : 'selected')
  const [validation,setValidation] = useState('')
  const [dimension,setDimension] = useState(item?.kind === 'embedding' ? String(item.capacity) : '')
  const logical = logicalId(row.remote, supplier.id)
  const textScope = useId()
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget), all = scope === 'all'
    const tenants = all ? [] : Array.from(new Set(value(form,'tenants').split(/[\s,，]+/).filter(Boolean)))
    const priced = creditsValue(credits)
    const limit = parseTpm(tpm)
    const spare = fallback.trim()
    if (!all && (!tenants.length || tenants.some(t => !tenantId.test(t)))) { setValidation('请填写有效的租户 UUID，多个租户用逗号或换行分隔。'); return }
    if (caps.contextTokens && [caps.maxInputTokens, caps.maxOutputTokens].some(n => n && n > caps.contextTokens!)) { setValidation('最大输入和输出 Token 均不能超过上下文窗口。'); return }
    if (caps.efforts?.length === 1 && caps.efforts[0] === 'none') { setValidation('思考档位不能只选择 none。'); return }
    if (priced === 'invalid') { setValidation('积分倍率需为 0 到 5000，最多两位小数；峰时时段需有星期且开始早于结束。'); return }
    if (limit === undefined) { setValidation('TPM 需大于 0，或留空表示不限制。单位是百万 Token / 分钟。'); return }
    if (spare && !/^[a-z0-9][a-z0-9._-]{0,95}$/.test(spare)) { setValidation('备用模型请填写工作区模型 ID。'); return }
    const name = item?.name ?? value(form,'name')
    if (spare === name) { setValidation('备用模型不能是当前模型。'); return }
    setValidation('')
    save({ name, label: value(form,'label'), remoteName: row.remote, upstreamId: supplier.id, revision: item?.revision ?? 0,
      allTenants: all, tenants, kind, capacity: kind === 'embedding' ? Number(dimension) : Number(caps.contextTokens),
      capabilities: { ...caps, credits: priced, tpm: limit, fallback: spare || null } })
  }
  return <form className="editor-form" onSubmit={submit}>
    <fieldset className="editor-scroll" disabled={busy}>
      <section className="form-section"><h3>模型与开放范围</h3>
        <div className="field-grid"><TextField label="显示名称" name="label" required maxLength={100} defaultValue={item?.label ?? row.reference?.name ?? row.remote} />
          <TextField label="工作区模型 ID" name="name" required readOnly={!!item} pattern={idPattern} defaultValue={item?.name ?? logical} />
          <Choice label="用途" current={kind} disabled={item?.enabled} choices={[{value:'chat',label:'对话'},{value:'embedding',label:'嵌入'}]} change={v => setKind(v as Model['kind'])} />
          <Choice label="开放范围" current={scope} choices={[{value:'selected',label:'指定租户'},{value:'all',label:'全部租户'}]} change={setScope} /></div>
        {scope === 'selected' && <Field><FieldLabel htmlFor={textScope}>租户 UUID</FieldLabel><Textarea id={textScope} name="tenants" required rows={2} defaultValue={item?.tenants.join(', ')} placeholder="多个租户用逗号或换行分隔" /></Field>}
        {kind === 'embedding' && <TextField label="嵌入维度" type="number" min={1} max={100000000} required value={dimension} onChange={e => setDimension(e.target.value)} />}
        <TextField label="备用模型" name="fallback" value={fallback} onChange={e => setFallback(e.target.value)} placeholder="工作区模型 ID，可留空" hint="当前模型不可用时打算改用的模型。需已向同一调用方开放。" />
        {draftNote && <p>这次先留在供应商草稿里，保存供应商时一并写入。</p>}
      </section>
      <CapabilityFields caps={caps} set={setCaps} reference={ref} requireContext={kind === 'chat'} adopt={ref ? () => setCaps(current => ({ ...current, ...Object.fromEntries(Object.entries(ref).filter(([, entry]) => entry != null)) })) : undefined} />
      <CreditFields draft={credits} set={setCredits} cost={row.reference?.cost} />
      <section className="form-section"><h3>TPM 上限</h3><TpmInput value={tpm} change={setTpm} /></section>
      {validation && <FieldError role="alert">{validation}</FieldError>}
    </fieldset><Footer busy={busy} close={close} label="保存模型配置" />
  </form>
}
