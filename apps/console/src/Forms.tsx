import { useId, useState, type ComponentProps, type FormEvent } from 'react'
import {
  Button, ComboboxInput, DialogFooter, Field, FieldDescription, FieldError, FieldLabel, Input,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit/standalone'
import type { Model, ModelInput, Provider, Upstream, UpstreamInput } from './api'

const identifierPattern = '[a-z0-9][a-z0-9._\\-]{0,95}'
const fieldsetClass = 'grid min-w-0 gap-4 px-6 py-5'

function fieldValue(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim()
}

function TextField({ label, hint, ...props }: ComponentProps<typeof Input> & { label: string; hint?: string }) {
  const id = useId()
  const hintId = hint ? id + '-hint' : undefined
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} aria-describedby={hintId} {...props} />
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
    </Field>
  )
}

type Choice<Value extends string> = { value: Value; label: string }
function ChoiceField<Value extends string>({ label, items, name, value, defaultValue, onChange, disabled, required }: {
  label: string
  items: Choice<Value>[]
  name?: string
  value?: Value
  defaultValue?: Value
  onChange?: (value: Value) => void
  disabled?: boolean
  required?: boolean
}) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select<Value> name={name} items={items} value={value} defaultValue={defaultValue}
        disabled={disabled} required={required} onValueChange={next => { if (next !== null) onChange?.(next) }}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>{items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  )
}

interface FormActions { busy: boolean; close(): void }
function Actions({ busy, close, label }: FormActions & { label: string }) {
  return <DialogFooter>
    <Button variant="outline" type="button" disabled={busy} onClick={close}>取消</Button>
    <Button type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button>
  </DialogFooter>
}

export function UpstreamForm({ item, busy, save, close }: FormActions & { item?: Upstream; save(input: UpstreamInput): void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    save({
      id: item?.id ?? fieldValue(data, 'id'), label: fieldValue(data, 'label'),
      provider: fieldValue(data, 'provider') as Provider, baseUrl: fieldValue(data, 'baseUrl'),
      credentialRef: fieldValue(data, 'credentialRef') || null, revision: item?.revision ?? 0,
    })
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy} className={fieldsetClass}>
      <TextField label="显示名称" name="label" defaultValue={item?.label} maxLength={100} required autoFocus placeholder="例如，企业模型服务" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="上游编号" name="id" defaultValue={item?.id} readOnly={!!item} pattern={identifierPattern} required placeholder="enterprise-ai" />
        <ChoiceField<Provider> label="服务类型" name="provider" defaultValue={item?.provider ?? 'openai-compatible'} disabled={busy}
          items={[{ value: 'openai-compatible', label: 'OpenAI 兼容接口' }, { value: 'gpustack', label: 'GPUStack' }]} />
      </div>
      <TextField label="API 基础地址" type="url" name="baseUrl" defaultValue={item?.baseUrl} maxLength={1024} required placeholder="https://models.example.com/v1" />
      <TextField label="凭据引用（选填）" name="credentialRef" defaultValue={item?.credentialRef ?? ''} maxLength={200}
        pattern="secretRef://platform/models/.+" placeholder="secretRef://platform/models/provider-key" hint="填写平台密钥的引用。地址和凭据须经过出口评审才能生效。" />
    </fieldset>
    <Actions busy={busy} close={close} label="保存上游" />
  </form>
}

export function ModelForm({ item, upstreams, busy, save, close }: FormActions & {
  item?: Model; upstreams: Upstream[]; save(input: ModelInput): void
}) {
  const [source, setSource] = useState(item?.upstreamId ?? upstreams[0]?.id ?? '')
  const [kind, setKind] = useState<Model['kind']>(item?.kind ?? 'chat')
  const [scope, setScope] = useState<'all' | 'selected'>(item && !item.allTenants ? 'selected' : 'all')
  const [validation, setValidation] = useState('')
  const remoteId = useId()
  const tenantsId = useId()
  const upstream = upstreams.find(candidate => candidate.id === source)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const allTenants = scope === 'all'
    const tenants = allTenants ? [] : [...new Set(fieldValue(data, 'tenants').split(/[\s,，]+/).filter(Boolean))]
    if (!allTenants && (!tenants.length || tenants.some(id => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))) {
      setValidation('请填写有效的租户 UUID，多个租户用逗号或换行分隔。')
      return
    }
    setValidation('')
    save({
      name: item?.name ?? fieldValue(data, 'name'), label: fieldValue(data, 'label'), upstreamId: source,
      remoteName: fieldValue(data, 'remoteName'), kind, capacity: Number(fieldValue(data, 'capacity')),
      allTenants, tenants, revision: item?.revision ?? 0,
    })
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy} className={fieldsetClass}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="显示名称" name="label" defaultValue={item?.label} required maxLength={100} autoFocus placeholder="工作区中显示的名称" />
        <TextField label="逻辑模型名" name="name" defaultValue={item?.name} readOnly={!!item} pattern={identifierPattern} required placeholder="production-chat" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ChoiceField label="上游服务" value={source} onChange={setSource} disabled={busy || !!item} required items={upstreams.map(u => ({ value: u.id, label: u.label }))} />
        <Field>
          <FieldLabel htmlFor={remoteId}>上游模型 ID</FieldLabel>
          {item || !upstream?.discovered.length
            ? <Input key={source} id={remoteId} name="remoteName" defaultValue={item?.remoteName ?? ''} readOnly={!!item} required maxLength={200} placeholder="输入模型 ID" />
            : <ComboboxInput key={source} id={remoteId} name="remoteName" items={upstream.discovered} required disabled={busy} maxLength={200}
                placeholder="输入或选择模型" emptyText="可直接使用输入的模型 ID" />}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ChoiceField<Model['kind']> label="模型用途" value={kind} onChange={setKind} disabled={busy || !!item?.enabled}
          items={[{ value: 'chat', label: '对话' }, { value: 'embedding', label: '向量嵌入' }]} />
        <TextField label={kind === 'chat' ? '上下文长度（tokens）' : '向量维度'} type="number" name="capacity" min={1} max={100000000} defaultValue={item?.capacity} required />
      </div>
      <ChoiceField<'all' | 'selected'> label="开放范围" value={scope} onChange={next => { setScope(next); setValidation('') }} disabled={busy}
        items={[{ value: 'all', label: '全部租户' }, { value: 'selected', label: '指定租户' }]} />
      {scope === 'selected' && <Field>
        <FieldLabel htmlFor={tenantsId}>租户 UUID</FieldLabel>
        <Textarea id={tenantsId} name="tenants" required rows={2} defaultValue={item?.tenants.join('\n')} onChange={() => setValidation('')}
          aria-invalid={!!validation} aria-describedby={validation ? tenantsId + '-error' : undefined} placeholder="多个租户用逗号或换行分隔" />
        <FieldError id={tenantsId + '-error'}>{validation}</FieldError>
      </Field>}
    </fieldset>
    <Actions busy={busy} close={close} label="保存模型" />
  </form>
}
