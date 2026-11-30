import { useId, useState, type ComponentProps, type FormEvent } from 'react'
import { Button, Input, SegmentedTabs, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Field, FieldDescription, FieldLabel, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit'
import { connectionName, kindNames, previewMail, type Channel, type Connection, type ConnectionKind, type DeliveryTemplate } from './integration-types.ts'

interface Actions { busy: boolean; close(): void }
const choices = (items: Record<string, string>) => Object.entries(items).map(([value, label]) => ({ value, label }))
const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

export function TextField({ label, hint, ...props }: ComponentProps<typeof Input> & { label: string; hint?: string }) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><Input id={id} {...props} />
    {hint && <FieldDescription>{hint}</FieldDescription>}</Field>
}

export function Choice({ label, current, choices: options, change, disabled }: {
  label: string; current: string; choices: { value: string; label: string }[]; change(value: string): void; disabled?: boolean
}) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select items={options} value={current} disabled={disabled} onValueChange={v => { if (v != null) change(v) }}>
      <SelectTrigger id={id} className="jx:w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
    </Select></Field>
}

export function Footer({ busy, close, label }: Actions & { label: string }) {
  return <div className="editor-footer"><Button variant="outline" type="button" onClick={close} disabled={busy}>取消</Button>
    <Button variant="primary" type="submit" disabled={busy}>{busy ? '正在保存…' : label}</Button></div>
}

export function ConnectionForm({ item, channel, busy, close, save }: Actions & {
  item?: Connection; channel: Channel; save(c: Connection, accessId?: string, secret?: string): void
}) {
  const [kind, setKind] = useState<ConnectionKind>(item?.kind ?? (channel === 'sms' ? 'aliyun' : 'smtp'))
  const [usage, setUsage] = useState(item?.usage ?? channel)
  const [security, setSecurity] = useState(item?.security ?? 'SslOnConnect')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const f = new FormData(event.currentTarget)
    const data: Connection = { id: item?.id ?? crypto.randomUUID(), name: field(f, 'name'), kind, usage, purpose: field(f, 'purpose'), port: 587 }
    if (kind === 'smtp') Object.assign(data, { host: field(f, 'host'), port: Number(f.get('port')), security, sender: field(f, 'sender'), username: field(f, 'username') })
    save(data, field(f, 'accessId') || undefined, String(f.get('secret') ?? '') || undefined)
  }
  const secretHint = item ? '留空保留已保存的凭据。更换账户或连接地址时需要重新填写。' : undefined
  return <form className="editor-form" onSubmit={submit}><div className="editor-scroll">
    <TextField name="name" required maxLength={120} label="配置名称" defaultValue={item?.name} placeholder={kind === 'smtp' ? '例如：企业通知邮箱' : '例如：阿里云 · 生产账号'} />
    {channel === 'sms' ? <>
      <Choice label="云厂商" current={kind} change={v => setKind(v as ConnectionKind)} choices={choices({ aliyun: kindNames.aliyun, tencent: kindNames.tencent })} />
      <Choice label="服务用途" current={usage} change={v => setUsage(v as Connection['usage'])} choices={choices({ sms: '短信服务', other: '其他用途' })} />
      <TextField name="purpose" label="用途说明" maxLength={200} defaultValue={item?.purpose} placeholder="例如：生产环境登录验证码" />
      <TextField key={kind + '-id'} name="accessId" label={kind === 'aliyun' ? 'AccessKey ID' : 'SecretId'} autoComplete="off" required={!item || item.kind !== kind} />
    </> : <>
      <TextField name="purpose" label="用途说明" maxLength={200} defaultValue={item?.purpose} placeholder="例如：用户注册与登录" />
      <div className="integration-grid"><TextField label="SMTP 主机" name="host" required defaultValue={item?.host ?? ''} placeholder="smtp.example.com" />
        <TextField label="端口" name="port" type="number" min={1} max={65535} required defaultValue={item?.port ?? 465} /></div>
      <Choice label="传输加密" current={security} choices={choices({ SslOnConnect: 'TLS', StartTls: 'STARTTLS' })} change={setSecurity} />
      <TextField label="发件人" name="sender" required defaultValue={item?.sender ?? ''} placeholder="通知服务 <notice@example.com>" />
      <TextField label="SMTP 用户名" name="username" required defaultValue={item?.username ?? ''} autoComplete="off" />
    </>}
    <TextField label={kind === 'smtp' ? 'SMTP 密码或授权码' : kind === 'aliyun' ? 'AccessKey Secret' : 'SecretKey'} name="secret" type="password"
      autoComplete="new-password" required={!item || item.kind !== kind} hint={secretHint} />
  </div><Footer busy={busy} close={close} label="保存配置" /></form>
}

function BodyField({ label, value, change, hint, required }: { label: string; value: string; change(value: string): void; hint?: string; required?: boolean }) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><Textarea id={id} required={required} value={value} onChange={e => change(e.target.value)} rows={6} />
    {hint && <FieldDescription>{hint}</FieldDescription>}</Field>
}

export function MailPreview({ subject, html }: { subject: string; html: string }) {
  // 预览只保留常用邮件排版元素。模板在惰性文档片段中解析，再放入无脚本、无外部网络的 iframe。
  const inert = document.createElement('template')
  inert.innerHTML = previewMail(html)
  const allowed = new Set('div p span b strong i em u br hr h1 h2 h3 h4 h5 h6 pre code ul ol li table thead tbody tfoot tr td th blockquote section header footer a'.split(' '))
  for (const node of inert.content.querySelectorAll('*')) {
    if (!allowed.has(node.localName)) { node.remove(); continue }
    for (const attr of [...node.attributes]) if (!['style', 'colspan', 'rowspan', 'align', 'dir'].includes(attr.name)) node.removeAttribute(attr.name)
  }
  const doc = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><body style="font:15px/1.65 system-ui;color:#202b40;padding:14px;overflow-wrap:anywhere">' + inert.innerHTML
  return <div className="mail-preview"><strong>{previewMail(subject)}</strong><iframe title="邮件正文预览" sandbox="" srcDoc={doc} /></div>
}

const mailModes: readonly [SegmentedTab<'source' | 'preview'>, ...SegmentedTab<'source' | 'preview'>[]] = [
  { value: 'source', label: '编辑正文', id: 'mail-tab-source', panelId: 'mail-panel-body' },
  { value: 'preview', label: '预览邮件', id: 'mail-tab-preview', panelId: 'mail-panel-body' },
]

export function TemplateForm({ item, channel, connections, busy, close, save }: Actions & {
  item?: DeliveryTemplate; channel: Channel; connections: Connection[]; save(t: DeliveryTemplate): void
}) {
  const eligible = connections.filter(c => c.usage === channel)
  const [connectionId, setConnection] = useState(item?.connectionId ?? eligible[0]?.id ?? '')
  const provider = eligible.find(c => c.id === connectionId)
  const [subject, setSubject] = useState(item?.subject ?? '你的验证码')
  const [html, setHtml] = useState(item?.html ?? '<h2>身份验证</h2><p>你的验证码为 <strong>{{ .Token }}</strong>，有效期为 {{ .ExpiryMinutes }} 分钟。</p>')
  const [plain, setPlain] = useState(item?.text ?? '')
  const [mode, setMode] = useState<'source' | 'preview'>('source')
  const [order, setOrder] = useState(item?.parameterOrder ?? 'token')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!provider) return
    const f = new FormData(event.currentTarget)
    const result: DeliveryTemplate = { id: item?.id ?? crypto.randomUUID(), name: field(f, 'name'), channel, connectionId: provider.id }
    if (channel === 'email') Object.assign(result, { subject, html, text: plain })
    else {
      Object.assign(result, { sign: field(f, 'sign'), templateCode: field(f, 'templateCode') })
      if (provider.kind === 'aliyun') Object.assign(result, { tokenParameter: field(f, 'tokenParameter'), minutesParameter: field(f, 'minutesParameter') })
      else Object.assign(result, { appId: field(f, 'appId'), region: field(f, 'region'), parameterOrder: order })
    }
    save(result)
  }
  return <form className="editor-form" onSubmit={submit}><div className="editor-scroll">
    <TextField label="模板名称" name="name" required maxLength={120} defaultValue={item?.name} placeholder={channel === 'sms' ? '例如：登录验证码短信' : '例如：注册邮箱验证'} />
    <Choice label={channel === 'sms' ? '短信供应商配置' : '发件邮箱服务'} current={connectionId} change={setConnection}
      choices={eligible.map(c => ({ value: c.id, label: connectionName(c) }))} />
    {channel === 'email' ? <>
      <TextField label="邮件主题" required maxLength={160} value={subject} onChange={e => setSubject(e.target.value)} />
      <SegmentedTabs size="sm" label="邮件编辑模式" items={mailModes} value={mode} onChange={setMode} />
      <div id="mail-panel-body">
        {mode === 'preview' ? <MailPreview subject={subject} html={html} /> : <>
          <BodyField label="HTML 正文" value={html} change={setHtml} required hint="支持 {{ .Token }}、{{ .Email }} 和 {{ .ExpiryMinutes }}。正文中须包含验证码。" />
          <BodyField label="纯文本正文（可选）" value={plain} change={setPlain} />
        </>}
      </div>
    </> : <>
      <TextField label="短信签名" name="sign" required defaultValue={item?.sign ?? ''} />
      <TextField label="已审核的模板 ID" name="templateCode" required defaultValue={item?.templateCode ?? ''} hint="填入当前云账号已审核通过的短信模板编号。" />
      {provider?.kind === 'aliyun' ? <>
        <TextField label="验证码变量名" name="tokenParameter" required defaultValue={item?.tokenParameter ?? 'code'} />
        <TextField label="有效分钟数变量名（可选）" name="minutesParameter" defaultValue={item?.minutesParameter ?? ''} />
      </> : provider?.kind === 'tencent' && <>
        <TextField label="短信应用 SDK AppID" name="appId" required defaultValue={item?.appId ?? ''} />
        <TextField label="地域" name="region" required defaultValue={item?.region ?? 'ap-guangzhou'} />
        <Choice label="模板参数顺序" current={order} change={setOrder} choices={choices({ token: '验证码', 'token,minutes': '验证码、有效分钟数', 'minutes,token': '有效分钟数、验证码' })} />
      </>}
    </>}
  </div><Footer busy={busy || !provider} close={close} label="保存模板" /></form>
}
