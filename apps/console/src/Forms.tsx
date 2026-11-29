import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { Button, Input } from '@jx/ui-kit/standalone'
import { X } from 'lucide-react'
import { useState } from 'react'
import type { Model, ModelInput, Provider, Upstream, UpstreamInput } from './api'

export function Dialog({ title, busy, close, children }: { title: string; busy: boolean; close(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close() }, [])
  return <dialog ref={ref} aria-labelledby="form-title" onCancel={e => { e.preventDefault(); if (!busy) close() }}>
    <header><h2 id="form-title">{title}</h2><button className="quiet" aria-label="关闭" onClick={close} disabled={busy}><X size={20}/></button></header>
    {children}
  </dialog>
}
const slug = '[a-z0-9][a-z0-9._\\-]{0,95}'
function entry(form: FormData, name: string) { return String(form.get(name) ?? '').trim() }
function Actions({ busy, close, label }: { busy: boolean; close(): void; label: string }) {
  return <footer><Button variant="outline" type="button" disabled={busy} onClick={close}>取消</Button><Button type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button></footer>
}
export function UpstreamForm({ item, busy, save, close }: { item?: Upstream; busy: boolean; save(input: UpstreamInput): void; close(): void }) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget)
    save({ id: item?.id ?? entry(form, 'id'), label: entry(form, 'label'), provider: entry(form, 'provider') as Provider,
      baseUrl: entry(form, 'baseUrl'), credentialRef: entry(form, 'credentialRef') || null, revision: item?.revision ?? 0 })
  }
  return <form onSubmit={submit}><fieldset disabled={busy}>
    <label>显示名称<Input name="label" defaultValue={item?.label} maxLength={100} required autoFocus placeholder="例如，企业模型服务"/></label>
    <div className="pair"><label>上游编号<Input name="id" defaultValue={item?.id} readOnly={!!item} pattern={slug} required placeholder="enterprise-ai"/></label>
    <label>服务类型<select name="provider" defaultValue={item?.provider ?? 'openai-compatible'}><option value="openai-compatible">OpenAI 兼容接口</option><option value="gpustack">GPUStack</option></select></label></div>
    <label>API 基础地址<Input type="url" required maxLength={1024} name="baseUrl" defaultValue={item?.baseUrl} placeholder="https://models.example.com/v1"/></label>
    <label>凭据引用<span className="optional">选填</span><Input name="credentialRef" maxLength={200} pattern="secretRef://platform/models/.+" defaultValue={item?.credentialRef ?? ''} placeholder="secretRef://platform/models/provider-key"/></label>
    <p className="form-hint">地址和凭据引用须与部署中已评审的出口一致。密钥由运维挂载。</p>
  </fieldset><Actions busy={busy} close={close} label="保存上游"/></form>
}

export function ModelForm({ item, upstreams, busy, save, close }: { item?: Model; upstreams: Upstream[]; busy: boolean; save(input: ModelInput): void; close(): void }) {
  const [source, setSource] = useState(item?.upstreamId ?? upstreams[0]?.id ?? '')
  const [kind, setKind] = useState<Model['kind']>(item?.kind ?? 'chat')
  const [all, setAll] = useState(item?.allTenants ?? true)
  const [validation, setValidation] = useState('')
  const upstream = upstreams.find(x => x.id === source)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget)
    const tenants = all ? [] : [...new Set(entry(f, 'tenants').split(/[\s,，]+/).filter(Boolean))]
    if (!all && (!tenants.length || tenants.some(x => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x)))) {
      setValidation('请填写有效的租户 UUID，多个租户用逗号或换行分隔。'); return
    }
    setValidation('')
    save({ name: item?.name ?? entry(f, 'name'), label: entry(f, 'label'), upstreamId: source, remoteName: entry(f, 'remoteName'),
      kind, capacity: Number(entry(f, 'capacity')), allTenants: all, tenants, revision: item?.revision ?? 0 })
  }
  return <form onSubmit={submit}><fieldset disabled={busy}>
    <label>显示名称<Input name="label" defaultValue={item?.label} required maxLength={100} autoFocus placeholder="用户选择模型时看到的名称"/></label>
    <label>逻辑模型名<Input name="name" defaultValue={item?.name} readOnly={!!item} required pattern={slug} placeholder="production-chat"/></label>
    <div className="pair"><label>上游服务<select value={source} onChange={e => setSource(e.target.value)} disabled={!!item} required>{upstreams.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
    <label>上游模型 ID<Input key={source} name="remoteName" list="discovered" defaultValue={item?.remoteName ?? ''} required readOnly={!!item} maxLength={200} placeholder="输入或选择模型"/><datalist id="discovered">{upstream?.discovered.map(id => <option key={id} value={id}/>)}</datalist></label></div>
    <div className="pair"><label>模型用途<select value={kind} disabled={item?.enabled} onChange={e => setKind(e.target.value as Model['kind'])}><option value="chat">对话</option><option value="embedding">向量嵌入</option></select></label>
    <label>{kind === 'chat' ? '上下文长度（tokens）' : '向量维度'}<Input type="number" min={1} max={100000000} name="capacity" defaultValue={item?.capacity} required/></label></div>
    <label>开放范围<select value={all ? 'all' : 'selected'} onChange={e => setAll(e.target.value === 'all')}><option value="all">全部租户</option><option value="selected">指定租户</option></select></label>
    {!all && <label>租户 UUID<textarea name="tenants" required rows={2} defaultValue={item?.tenants.join('\n')} placeholder="多个租户用逗号或换行分隔"/></label>}
    {validation && <p className="notice error" role="alert">{validation}</p>}
  </fieldset><Actions busy={busy} close={close} label="保存模型"/></form>
}
