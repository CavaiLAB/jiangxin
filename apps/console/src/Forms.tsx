import { useId, useState, type ComponentProps, type FormEvent } from 'react'
import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import {
  Button, DialogFooter, Field, FieldDescription, FieldError, FieldLabel, Input, Select, SelectContent,
  SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit/standalone'
import { ProviderModelPicker } from './provider-model-picker'
import { useProviderDirectory } from './use-provider-directory'
import type { Capabilities, ConsoleApi, Model, ModelInput, Upstream, UpstreamInput } from './api'
import { Brand, effortLevels, kindFor, modalities, providers, referenceFor, type ModelRow, type Preset } from './providers'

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
      <SelectTrigger id={id}><SelectValue /></SelectTrigger>
      <SelectContent>{choices.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
    </Select></Field>
}
export function Footer({ busy, close, label }: Actions & { label: string }) {
  return <DialogFooter><Button variant="outline" type="button" onClick={close} disabled={busy}>取消</Button>
    <Button type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button></DialogFooter>
}

interface ProviderDraft {
  label?: string; id?: string; url?: string; credential?: string; selected?: string[]; sourceId?: string
}

export function ProviderForm({ item, preset, choose, readDirectory, connections = [], busy, close, save }: Actions & {
  item?: Upstream; connections?: Upstream[]; preset?: Preset; choose(preset?: Preset): void
  readDirectory: ConsoleApi['directory']; save(input: UpstreamInput): void
}) {
  const [query, setQuery] = useState('')
  const [drafts, setDrafts] = useState<Record<string, ProviderDraft>>({})
  const directory = useProviderDirectory(readDirectory, preset?.group === '自托管' ? undefined : preset?.id)
  const filtered = providers.filter(p => (p.label + p.id + p.group).toLowerCase().includes(query.trim().toLowerCase()))
  if (!preset) return <div className="supplier-picker">
    <div className="model-search"><Search size={15} /><Input type="search" aria-label="搜索供应商" placeholder="搜索名称，例如 DeepSeek、百炼" value={query} onChange={e => setQuery(e.target.value)} /></div>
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
  const baseUrl = draft.url ?? item?.baseUrl ?? deployment?.baseUrl ?? directory.data?.baseUrl ?? preset.url
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    save({ id: item?.id ?? value(form,'id'), label: value(form,'label'), baseUrl: value(form,'url'), credentialRef: value(form,'ref') || null,
      catalogId: preset!.id, provider: preset!.id === 'gpustack' ? 'gpustack' : 'openai-compatible', revision: item?.revision ?? 0,
      candidateModels: selected })
  }
  return <form className="editor-form" onSubmit={submit}><fieldset className="editor-scroll" disabled={busy}>
    <section className="form-section"><div className="supplier-choice"><Brand preset={preset} size={32} /><strong>{preset.label}</strong>
      {!item && <Button type="button" size="sm" variant="ghost" onClick={() => choose()}><ArrowLeft />重新选择</Button>}</div>
      <div className="field-grid"><TextField label="供应商名称" name="label" required maxLength={100} value={draft.label ?? item?.label ?? preset.label} onChange={e => patch({label:e.target.value})} />
        <TextField label="连接编号" name="id" required readOnly={!!item} pattern={idPattern} value={draft.id ?? item?.id ?? suggestedId} onChange={e => patch({id:e.target.value})} /></div>
      {deployments.length > 1 && <Choice label="已有部署" current={deployment?.id ?? ''}
        choices={[{value:'',label:'手动填写'}, ...deployments.map(s => ({value:s.id,label:s.label}))]}
        change={sourceId => patch({sourceId, url:undefined, selected:[]})} />}
      <TextField label="Base URL（API 基础地址）" name="url" type="url" required value={baseUrl} onChange={e => patch({url:e.target.value})}
        placeholder={preset.group === '自托管' ? '输入部署环境的模型 API 地址' : 'https://…'} />
      <TextField label="凭据引用" name="ref" value={draft.credential ?? item?.credentialRef ?? ''} onChange={e => patch({credential:e.target.value})}
        pattern="secretRef://platform/models/.+" placeholder={'secretRef://platform/models/' + preset.id}
        hint="填写该部署中已保存的模型凭据引用。无需认证的本机服务可以留空。" /></section>
    <ProviderModelPicker key={preset.id} preset={preset} directory={directory.data} loading={directory.loading} error={directory.error}
      retry={directory.retry} selected={selected} discovered={item?.baseUrl === baseUrl ? item.discovered : deployment?.baseUrl === baseUrl ? deployment.discovered : undefined} onChange={next => patch({selected:next})} />
  </fieldset><Footer busy={busy} close={close} label="保存供应商" /></form>
}

const switches = { streaming: '流式输出', toolCalling: '工具调用', reasoning: '深度思考', structuredOutput: '结构化输出', gui: 'GUI 任务处理' } as const
const tristate = [{ value: '', label: '未声明' }, { value: 'yes', label: '支持' }, { value: 'no', label: '不支持' }]
function Checks({ label, choices, selected, change }: { label:string; choices: Record<string,string>; selected?:string[] | null; change(values:string[]):void }) {
  return <fieldset className="check-field"><legend>{label}</legend><div>{Object.entries(choices).map(([k,v]) =>
    <label key={k}><input type="checkbox" checked={selected?.includes(k) ?? false} onChange={e => change(e.target.checked ? [...(selected ?? []),k] : (selected ?? []).filter(x => x !== k))} />{v}</label>)}</div></fieldset>
}
export function ModelForm({ row, supplier, busy, close, save }: Actions & {
  row: ModelRow; supplier: Upstream; save(input: ModelInput): void
}) {
  const item = row.registered
  const ref = row.reference ? referenceFor(row.reference) : undefined
  const [caps,setCaps] = useState<Capabilities>({ ...(item ? item.capabilities : ref), contextTokens: item?.capabilities?.contextTokens ?? (item?.kind === 'chat' ? item.capacity : item ? null : ref?.contextTokens) })
  const [kind,setKind] = useState<Model['kind']>(kindFor(row))
  const [scope,setScope] = useState(item?.allTenants ? 'all' : 'selected')
  const [validation,setValidation] = useState('')
  const [dimension,setDimension] = useState(item?.kind === 'embedding' ? String(item.capacity) : '')
  const logical = (row.remote.toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^[^a-z0-9]+/,'') || supplier.id).slice(0,96)
  const set = <K extends keyof Capabilities>(key: K, next: Capabilities[K]) => setCaps(c => ({ ...c, [key]:next, ...(key === 'reasoning' && next === false ? { efforts: [] } : {}) }))
  const cost = row.reference?.cost
  const textScope = useId()
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget), all = scope === 'all'
    const tenants = all ? [] : Array.from(new Set(value(form,'tenants').split(/[\s,，]+/).filter(Boolean)))
    if (!all && (!tenants.length || tenants.some(t => !tenantId.test(t)))) { setValidation('请填写有效的租户 UUID，多个租户用逗号或换行分隔。'); return }
    if (caps.contextTokens && [caps.maxInputTokens, caps.maxOutputTokens].some(n => n && n > caps.contextTokens!)) { setValidation('最大输入和输出 Token 均不能超过上下文窗口。'); return }
    setValidation('')
    save({ name: item?.name ?? value(form,'name'), label: value(form,'label'), remoteName: row.remote, upstreamId: supplier.id, revision: item?.revision ?? 0,
      allTenants: all, tenants, kind, capacity: kind === 'embedding' ? Number(dimension) : Number(caps.contextTokens), capabilities: caps })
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
      </section>
      <section className="form-section"><div className="section-heading"><div><h3>能力元数据</h3><p>{ref ? '可采用 Models.dev 的参考值，也可以逐项调整。' : '该模型暂无参考规格，可按供应商文档填写。'}</p></div>
        {ref && <Button variant="outline" type="button" size="sm" onClick={() => setCaps(c => ({ ...c, ...Object.fromEntries(Object.entries(ref).filter(([,v]) => v != null)) }))}>采用参考配置</Button>}</div>
        <div className="field-grid"><Checks label="输入模态" choices={modalities} selected={caps.input} change={v => set('input',v)} /><Checks label="输出模态" choices={modalities} selected={caps.output} change={v => set('output',v)} /></div>
        <div className="field-grid three">{([['contextTokens','上下文窗口'],['maxInputTokens','最大输入 Token'],['maxOutputTokens','最大输出 Token']] as const).map(([k,label]) =>
          <TextField key={k} label={label} type="number" required={k === 'contextTokens' && kind === 'chat'} min={1} max={100000000} value={caps[k] ?? ''} placeholder="未配置" onChange={e => set(k,e.target.value ? Number(e.target.value) : null)} />)}</div>
        <div className="field-grid three">{(Object.keys(switches) as (keyof typeof switches)[]).map(k => <Choice key={k} label={switches[k]} choices={tristate} current={caps[k] == null ? '' : caps[k] ? 'yes' : 'no'} change={v => set(k,v === '' ? null : v === 'yes')} />)}</div>
        {caps.reasoning !== false && <Checks label="支持的思考档位" choices={Object.fromEntries(effortLevels.map(v => [v,v]))} selected={caps.efforts} change={v => set('efforts',v)} />}
      </section>
      {cost && <section className="form-section"><h3>参考价格</h3><p>Models.dev · 美元 / 百万 Token</p><dl className="pricing">{([['input','输入'],['output','输出'],['cache_read','缓存命中']] as const).map(([k,l]) => <div key={k}><dt>{l}</dt><dd>{cost[k] == null ? '未提供' : '$' + cost[k]}</dd></div>)}</dl></section>}
      {validation && <FieldError role="alert">{validation}</FieldError>}
    </fieldset><Footer busy={busy} close={close} label="保存模型配置" />
  </form>
}
