import { useId, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { CheckCircle2, CircleAlert, Send } from 'lucide-react'
import { Button, SegmentedTabs, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Field, FieldDescription, FieldLabel, FormInput, Notice, NoticeDescription, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea,
} from '@jx/ui-kit'
import {
  connectionName, kindNames, previewMail,
  type Channel, type Connection, type ConnectionKind, type DeliveryTemplate, type TestEmailInput, type TestEmailResult,
} from './integration-types.ts'

interface Actions { busy: boolean; close(): void }
const choices = (items: Record<string, string>) => Object.entries(items).map(([value, label]) => ({ value, label }))
const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

export function TextField({ label, hint, ...props }: ComponentProps<typeof FormInput> & { label: string; hint?: string }) {
  const id = useId()
  return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><FormInput id={id} {...props} />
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

export interface SmtpPreset {
  id: string
  label: string
  defaultName: string
  host: string
  port: number
  security: 'SslOnConnect' | 'StartTls'
  usernamePlaceholder: string
  senderPlaceholder?: string
  secretHint: string
}

export const smtpPresets: readonly SmtpPreset[] = [
  {
    id: 'outlook',
    label: 'Outlook',
    defaultName: 'Outlook 邮箱',
    host: 'smtp-mail.outlook.com',
    port: 587,
    security: 'StartTls',
    usernamePlaceholder: 'name@outlook.com',
    senderPlaceholder: '通知服务 <name@outlook.com>',
    secretHint: '请填写微软账户密码或应用密码（开启双重验证时需使用应用密码）；Microsoft 365 企业邮可将主机改为 smtp.office365.com。',
  },
  {
    id: 'gmail',
    label: '谷歌邮箱',
    defaultName: '谷歌邮箱 (Gmail)',
    host: 'smtp.gmail.com',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: 'name@gmail.com',
    senderPlaceholder: '通知服务 <name@gmail.com>',
    secretHint: '需先在 Google 账号开启两步验证，并生成 16 位「应用专用密码」填入此处。',
  },
  {
    id: '163',
    label: '163 邮箱',
    defaultName: '163 邮箱',
    host: 'smtp.163.com',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: 'name@163.com',
    senderPlaceholder: '通知服务 <name@163.com>',
    secretHint: '仅适用于 @163.com 个人邮箱；需在网页端「设置 → POP3/SMTP/IMAP」开启 SMTP 服务并填入授权码。自定义企业域名邮箱请选「网易企业邮」。',
  },
  {
    id: 'netease-qiye',
    label: '网易企业邮',
    defaultName: '网易企业邮',
    host: 'smtp.qiye.163.com',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: 'notice@company.com',
    secretHint: '适用于网易企业邮箱（自定义域名）；若账号开启了客户端安全登录或二次验证，请在企业邮网页端「设置 → 客户端设置」生成客户端授权密码。',
  },
  {
    id: 'qq',
    label: 'QQ 邮箱',
    defaultName: 'QQ 邮箱',
    host: 'smtp.qq.com',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: '123456@qq.com',
    senderPlaceholder: '通知服务 <123456@qq.com>',
    secretHint: '仅适用于 @qq.com / @foxmail.com 个人邮箱；需开启 POP3/SMTP 服务并填入 16 位授权码。自定义企业域名请选「腾讯企业邮」。',
  },
  {
    id: 'exmail',
    label: '腾讯企业邮',
    defaultName: '腾讯企业邮',
    host: 'smtp.exmail.qq.com',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: 'notice@company.com',
    secretHint: '请填写企业邮箱密码或客户端专用密码（若开启安全登录需使用客户端专用密码）。',
  },
  {
    id: 'aliyun-mail',
    label: '阿里企业邮',
    defaultName: '阿里企业邮',
    host: 'smtp.qiye.aliyun.com',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: 'notice@company.com',
    secretHint: '请填写阿里企业邮箱账号密码或三方客户端安全密码。',
  },
  {
    id: 'feishu-mail',
    label: '飞书企业邮',
    defaultName: '飞书企业邮',
    host: 'smtp.feishu.cn',
    port: 465,
    security: 'SslOnConnect',
    usernamePlaceholder: 'notice@company.com',
    secretHint: '需在飞书邮箱「设置 → 第三方邮件客户端登录」生成专用密码填入此处。',
  },
]

export interface EmailTemplatePreset {
  id: 'brand-green' | 'brand-blue' | 'simple'
  label: string
  subject: string
  html: string
  text: string
}

function escapeTemplateText(raw: string): string {
  return raw
    .replace(/\{\{/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function brandCardHtml(options: { brand: string; accent: string; contactEmail?: string }): string {
  const brand = escapeTemplateText(options.brand)
  const initial = escapeTemplateText([...options.brand.trim()][0] ?? 'J')
  const year = new Date().getFullYear()
  const safeEmail = options.contactEmail?.includes('@') ? escapeTemplateText(options.contactEmail.trim()) : ''
  const supportLine = safeEmail
    ? `需要帮助？请 <a href="mailto:${safeEmail}" style="color:${options.accent};text-decoration:none;font-weight:600;">点击此处</a> 联系我们的支持团队。`
    : `需要帮助？请 <span style="color:${options.accent};font-weight:600;">联系我们的支持团队</span>。`

  return [
    `<div style="background:${options.accent};padding:28px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;">`,
    `<tr><td style="padding:36px 36px 28px;">`,
    `<div style="margin:0 0 24px;">`,
    `<span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;border-radius:8px;background:${options.accent};color:#ffffff;font-weight:700;font-size:15px;vertical-align:middle;margin-right:8px;">${initial}</span>`,
    `<span style="font-size:18px;font-weight:700;color:#111827;vertical-align:middle;letter-spacing:0.4px;">${brand}</span>`,
    `</div>`,
    `<h2 style="margin:0 0 18px;font-size:22px;font-weight:700;color:#111827;line-height:1.35;">您好！</h2>`,
    `<p style="margin:0 0 10px;font-size:14px;color:#4B5563;line-height:1.6;">您的验证码是：</p>`,
    `<div style="margin:0 0 22px;font-size:32px;font-weight:700;color:${options.accent};letter-spacing:3px;line-height:1.2;">{{ .Token }}</div>`,
    `<p style="margin:0 0 20px;font-size:13px;color:#9CA3AF;line-height:1.6;">该验证码有效期为 {{ .ExpiryMinutes }} 分钟。</p>`,
    `<p style="margin:0 0 28px;font-size:13px;color:#374151;line-height:1.6;">${supportLine}</p>`,
    `<p style="margin:0;padding-top:20px;border-top:1px solid #F3F4F6;font-size:12px;color:#9CA3AF;line-height:1.5;">Copyright ${year} by ${brand}. All Rights Reserved.</p>`,
    `</td></tr></table></div>`,
  ].join('')
}

export function buildEmailTemplatePresets(enterpriseShortName?: string, enterpriseContactEmail?: string): readonly EmailTemplatePreset[] {
  const brand = enterpriseShortName?.trim() || '企业服务'
  const subject = enterpriseShortName?.trim() ? `${enterpriseShortName.trim()}验证码` : '身份验证码'
  const plain = `您好！您的验证码是：{{ .Token }}，该验证码有效期为 {{ .ExpiryMinutes }} 分钟。如非本人操作，请忽略此邮件。`
  return [
    {
      id: 'brand-green',
      label: '绿底品牌卡片',
      subject,
      html: brandCardHtml({ brand, accent: '#4AC866', contactEmail: enterpriseContactEmail }),
      text: plain,
    },
    {
      id: 'brand-blue',
      label: '蓝底商务卡片',
      subject,
      html: brandCardHtml({ brand, accent: '#2563EB', contactEmail: enterpriseContactEmail }),
      text: plain,
    },
    {
      id: 'simple',
      label: '简洁纯文',
      subject: enterpriseShortName?.trim() ? `【${enterpriseShortName.trim()}】身份验证码` : '你的验证码',
      html: enterpriseShortName?.trim()
        ? `<h2>${escapeTemplateText(enterpriseShortName.trim())} · 身份验证</h2><p>你的验证码为 <strong>{{ .Token }}</strong>，有效期为 {{ .ExpiryMinutes }} 分钟。</p>`
        : '<h2>身份验证</h2><p>你的验证码为 <strong>{{ .Token }}</strong>，有效期为 {{ .ExpiryMinutes }} 分钟。</p>',
      text: plain,
    },
  ]
}

export function normalizeSmtpSender(rawSender: string, rawUsername: string): string {
  const sender = rawSender.trim()
  const username = rawUsername.trim()
  if (!sender) return username.includes('@') ? username : ''
  if (!sender.includes('@') && username.includes('@')) {
    return `${sender} <${username}>`
  }
  return sender
}

function detectEnterprisePresetSuggestion(host: string, username: string): SmtpPreset | undefined {
  const cleanHost = host.trim().toLowerCase()
  const atIndex = username.trim().lastIndexOf('@')
  if (atIndex <= 0) return undefined
  const domain = username.trim().slice(atIndex + 1).toLowerCase()
  if (!domain) return undefined
  if ((cleanHost === 'smtp.163.com' || cleanHost === 'smtp.126.com' || cleanHost === 'smtp.yeah.net') &&
      domain !== '163.com' && domain !== '126.com' && domain !== 'yeah.net') {
    return smtpPresets.find(p => p.id === 'netease-qiye')
  }
  if (cleanHost === 'smtp.qq.com' && domain !== 'qq.com' && domain !== 'foxmail.com' && domain !== 'vip.qq.com') {
    return smtpPresets.find(p => p.id === 'exmail')
  }
  return undefined
}

export function ConnectionForm({ item, channel, busy, close, save, onTestEmail, enterpriseShortName, enterpriseContactEmail }: Actions & {
  item?: Connection; channel: Channel; save(c: Connection, accessId?: string, secret?: string): void
  onTestEmail?(input: TestEmailInput): Promise<TestEmailResult>
  enterpriseShortName?: string; enterpriseContactEmail?: string
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [kind, setKind] = useState<ConnectionKind>(item?.kind ?? (channel === 'sms' ? 'aliyun' : 'smtp'))
  const [usage, setUsage] = useState(item?.usage ?? channel)
  const [name, setName] = useState(item?.name ?? '')
  const [host, setHost] = useState(item?.host ?? '')
  const [port, setPort] = useState(String(item?.port ?? 465))
  const [security, setSecurity] = useState(item?.security ?? 'SslOnConnect')
  const [senderInput, setSenderInput] = useState(item?.sender ?? '')
  const [usernameInput, setUsernameInput] = useState(item?.username ?? '')
  const [testRecipient, setTestRecipient] = useState(enterpriseContactEmail ?? '')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestEmailResult | null>(null)
  const matchedPreset = smtpPresets.find(p => p.host.toLowerCase() === host.trim().toLowerCase())
  const suggestedEnterprisePreset = kind === 'smtp' ? detectEnterprisePresetSuggestion(host, usernameInput) : undefined
  const smtpEndpointChanged = Boolean(
    item && kind === 'smtp' && (
      host.trim() !== (item.host ?? '') ||
      Number(port) !== item.port ||
      security !== (item.security ?? '') ||
      usernameInput.trim() !== (item.username ?? '')
    ),
  )
  const requiresSecret = !item || item.kind !== kind || smtpEndpointChanged
  const emailDomain = enterpriseContactEmail?.includes('@') ? enterpriseContactEmail.split('@')[1] : undefined
  const senderPlaceholder = matchedPreset?.senderPlaceholder
    ? (enterpriseShortName ? `${enterpriseShortName} <${matchedPreset.usernamePlaceholder}>` : matchedPreset.senderPlaceholder)
    : enterpriseShortName
      ? `${enterpriseShortName} <notice@${emailDomain || 'company.com'}>`
      : '通知服务 <notice@example.com>'

  function applySmtpPreset(preset?: SmtpPreset) {
    if (!preset) {
      if (matchedPreset && name === matchedPreset.defaultName) setName('')
      setHost('')
      setPort('465')
      setSecurity('SslOnConnect')
      return
    }
    if (!name.trim() || smtpPresets.some(p => p.defaultName === name)) setName(preset.defaultName)
    setHost(preset.host)
    setPort(String(preset.port))
    setSecurity(preset.security)
  }

  async function runConnectionTest() {
    if (!onTestEmail || testing || !formRef.current) return
    const recipient = testRecipient.trim()
    if (!recipient || !recipient.includes('@')) {
      setTestResult({ ok: false, error: '请先输入有效的测试收件邮箱。' })
      return
    }
    const f = new FormData(formRef.current)
    const smtpHost = field(f, 'host')
    const smtpPort = Number(f.get('port'))
    const username = field(f, 'username')
    const sender = normalizeSmtpSender(field(f, 'sender'), username)
    const secret = String(f.get('secret') ?? '').trim()
    if (!smtpHost || !sender || !username || !Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      setTestResult({ ok: false, error: '请先填写完整的 SMTP 主机、端口、发件人和用户名。' })
      return
    }
    if (requiresSecret && !secret) {
      setTestResult({ ok: false, error: item ? '更改了 SMTP 主机、端口或用户名，请重新填写密码或授权码后再测试。' : '请先填写 SMTP 密码或授权码后再测试。' })
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const connection: Connection = {
        id: item?.id ?? crypto.randomUUID(),
        name: field(f, 'name') || '测试邮箱',
        kind: 'smtp',
        usage: 'email',
        purpose: field(f, 'purpose'),
        host: smtpHost,
        port: smtpPort,
        security,
        sender,
        username,
      }
      const res = await onTestEmail({
        recipient,
        connectionId: item?.id,
        connection,
        secret: secret || undefined,
      })
      setTestResult(res)
    } catch (e) {
      setTestResult({ ok: false, error: e instanceof Error ? e.message : '测试发送失败，请稍后重试。' })
    } finally {
      setTesting(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const f = new FormData(event.currentTarget)
    const data: Connection = { id: item?.id ?? crypto.randomUUID(), name: field(f, 'name'), kind, usage, purpose: field(f, 'purpose'), port: 587 }
    if (kind === 'smtp') {
      const username = field(f, 'username')
      const sender = normalizeSmtpSender(field(f, 'sender'), username)
      Object.assign(data, { host: field(f, 'host'), port: Number(f.get('port')), security, sender, username })
    }
    save(data, field(f, 'accessId') || undefined, String(f.get('secret') ?? '').trim() || undefined)
  }
  const secretHint = item && !smtpEndpointChanged
    ? '留空保留已保存的凭据。更换账户或连接地址时需要重新填写。'
    : kind === 'smtp'
      ? (smtpEndpointChanged
        ? `已更改 SMTP 连接参数，请重新填写密码或授权码。${matchedPreset?.secretHint ?? ''}`.trim()
        : matchedPreset?.secretHint)
      : undefined
  return <form ref={formRef} className="editor-form" onSubmit={submit}><div className="editor-scroll">
    {channel === 'email' && (
      <Field>
        <FieldLabel>常用邮箱预设</FieldLabel>
        <div className="mode-switch" role="group" aria-label="常用邮箱预设">
          {smtpPresets.map(preset => (
            <Button key={preset.id} type="button" size="sm" variant="outline"
              aria-pressed={matchedPreset?.id === preset.id}
              onClick={() => applySmtpPreset(preset)}>
              {preset.label}
            </Button>
          ))}
          <Button type="button" size="sm" variant="outline"
            aria-pressed={!matchedPreset}
            onClick={() => applySmtpPreset(undefined)}>
            自定义
          </Button>
        </div>
        <FieldDescription>选择常见邮箱自动填充 SMTP 主机、端口与加密方式，也可手动修改。</FieldDescription>
      </Field>
    )}
    <TextField name="name" required maxLength={120} label="配置名称" value={name} onChange={e => setName(e.target.value)}
      placeholder={kind === 'smtp' ? '例如：企业通知邮箱' : '例如：阿里云 · 生产账号'} />
    {channel === 'sms' ? <>
      <Choice label="云厂商" current={kind} change={v => setKind(v as ConnectionKind)} choices={choices({ aliyun: kindNames.aliyun, tencent: kindNames.tencent })} />
      <Choice label="服务用途" current={usage} change={v => setUsage(v as Connection['usage'])} choices={choices({ sms: '短信服务', other: '其他用途' })} />
      <TextField name="purpose" label="用途说明" maxLength={200} defaultValue={item?.purpose} placeholder="例如：生产环境登录验证码" />
      <TextField key={kind + '-id'} name="accessId" label={kind === 'aliyun' ? 'AccessKey ID' : 'SecretId'} autoComplete="off" required={!item || item.kind !== kind} />
    </> : <>
      <TextField name="purpose" label="用途说明" maxLength={200} defaultValue={item?.purpose} placeholder="例如：用户注册与登录" />
      <div className="integration-grid">
        <TextField label="SMTP 主机" name="host" required value={host} onChange={e => setHost(e.target.value)} placeholder="smtp.example.com" />
        <TextField label="端口" name="port" type="number" min={1} max={65535} required value={port} onChange={e => setPort(e.target.value)} />
      </div>
      <Choice label="传输加密" current={security} choices={choices({ SslOnConnect: 'TLS', StartTls: 'STARTTLS' })} change={setSecurity} />
      <TextField label="发件人" name="sender" required value={senderInput} onChange={e => setSenderInput(e.target.value)} placeholder={senderPlaceholder}
        hint={senderInput.trim() && !senderInput.includes('@') && usernameInput.includes('@')
          ? `仅填写名称时将自动补全发件地址为：${normalizeSmtpSender(senderInput, usernameInput)}`
          : '可填写「显示名称 <邮箱地址>」或仅填写显示名称（自动关联下方登录邮箱）。'} />
      <TextField label="SMTP 用户名" name="username" required value={usernameInput} onChange={e => setUsernameInput(e.target.value)}
        placeholder={matchedPreset?.usernamePlaceholder ?? 'notice@example.com'} autoComplete="off" />
      {suggestedEnterprisePreset && (
        <Notice tone="warning" role="status">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>
            检测到企业域名邮箱 <strong>{usernameInput.trim()}</strong> 当前配置了个人邮箱服务器 <code>{host.trim()}</code>，这会导致 SMTP 认证失败。{' '}
            <Button type="button" size="sm" variant="outline" onClick={() => applySmtpPreset(suggestedEnterprisePreset)}>
              切换为{suggestedEnterprisePreset.label} ({suggestedEnterprisePreset.host})
            </Button>
          </NoticeDescription>
        </Notice>
      )}
    </>}
    <TextField label={kind === 'smtp' ? 'SMTP 密码或授权码' : kind === 'aliyun' ? 'AccessKey Secret' : 'SecretKey'} name="secret" type="password"
      autoComplete="new-password" required={requiresSecret} hint={secretHint} />
    {channel === 'email' && onTestEmail && (
      <div className="test-send-box">
        <div className="test-send-head">
          <strong>快速测试发件配置</strong>
          <small>填写上方参数后可直接发送测试邮件验证连通性与授权码（无需先保存）。</small>
        </div>
        <div className="test-send-row">
          <FormInput type="email" aria-label="测试收件邮箱" value={testRecipient} onChange={e => setTestRecipient(e.target.value)}
            placeholder="输入测试收件邮箱，例如 test@example.com" disabled={busy || testing} />
          <Button type="button" variant="outline" disabled={busy || testing} onClick={() => void runConnectionTest()} icon={<Send size={14} />}>
            {testing ? '正在发送…' : '发送测试'}
          </Button>
        </div>
        {testResult && (
          <Notice tone={testResult.ok ? 'success' : 'danger'} role={testResult.ok ? 'status' : 'alert'}>
            {testResult.ok ? <CheckCircle2 aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
            <NoticeDescription>
              {testResult.ok
                ? `测试邮件已发送至 ${testRecipient.trim()}${testResult.code ? `（测试验证码：${testResult.code}）` : ''}，请查收邮箱。`
                : (testResult.error || '测试邮件发送失败，请检查配置。')}
            </NoticeDescription>
          </Notice>
        )}
      </div>
    )}
  </div><Footer busy={busy || testing} close={close} label="保存配置" /></form>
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
  const hasWrapper = /^\s*<(div|table)\b/i.test(inert.innerHTML)
  const bodyStyle = hasWrapper
    ? 'margin:0;padding:0;font:15px/1.65 system-ui;color:#202b40;overflow-wrap:anywhere'
    : 'margin:0;font:15px/1.65 system-ui;color:#202b40;padding:14px;overflow-wrap:anywhere'
  const doc = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><body style="${bodyStyle}">` + inert.innerHTML
  return <div className="mail-preview"><strong>{previewMail(subject)}</strong><iframe title="邮件正文预览" sandbox="" srcDoc={doc} /></div>
}

const mailModes: readonly [SegmentedTab<'source' | 'preview'>, ...SegmentedTab<'source' | 'preview'>[]] = [
  { value: 'source', label: '编辑正文', id: 'mail-tab-source', panelId: 'mail-panel-body' },
  { value: 'preview', label: '预览邮件', id: 'mail-tab-preview', panelId: 'mail-panel-body' },
]

export function TemplateForm({ item, channel, connections, busy, close, save, onTestEmail, enterpriseShortName, enterpriseContactEmail }: Actions & {
  item?: DeliveryTemplate; channel: Channel; connections: Connection[]; save(t: DeliveryTemplate): void
  onTestEmail?(input: TestEmailInput): Promise<TestEmailResult>
  enterpriseShortName?: string; enterpriseContactEmail?: string
}) {
  const eligible = connections.filter(c => c.usage === channel)
  const [connectionId, setConnection] = useState(item?.connectionId ?? eligible[0]?.id ?? '')
  const provider = eligible.find(c => c.id === connectionId)
  const brandPrefix = enterpriseShortName?.trim()
  const emailPresets = buildEmailTemplatePresets(enterpriseShortName, enterpriseContactEmail)
  const defaultPreset = emailPresets[0]!
  const [subject, setSubject] = useState(item?.subject ?? defaultPreset.subject)
  const [html, setHtml] = useState(item?.html ?? defaultPreset.html)
  const [plain, setPlain] = useState(item?.text ?? (item ? '' : defaultPreset.text))
  const [mode, setMode] = useState<'source' | 'preview'>(channel === 'email' && !item ? 'preview' : 'source')
  const [order, setOrder] = useState(item?.parameterOrder ?? 'token')
  const [testRecipient, setTestRecipient] = useState(enterpriseContactEmail ?? '')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestEmailResult | null>(null)
  const matchedTemplatePreset = emailPresets.find(p => p.html === html)

  function applyEmailTemplatePreset(preset: EmailTemplatePreset) {
    if (!subject.trim() || emailPresets.some(p => p.subject === subject)) setSubject(preset.subject)
    setHtml(preset.html)
    if (!plain.trim() || emailPresets.some(p => p.text === plain)) setPlain(preset.text)
  }

  async function runTemplateTest() {
    if (!onTestEmail || testing || !provider) return
    const recipient = testRecipient.trim()
    if (!recipient || !recipient.includes('@')) {
      setTestResult({ ok: false, error: '请先输入有效的测试收件邮箱。' })
      return
    }
    if (!subject.trim() || !html.trim()) {
      setTestResult({ ok: false, error: '请先填写邮件主题与 HTML 正文。' })
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const res = await onTestEmail({
        recipient,
        connectionId: provider.id,
        subject: subject.trim(),
        html,
        text: plain.trim() || undefined,
      })
      setTestResult(res)
    } catch (e) {
      setTestResult({ ok: false, error: e instanceof Error ? e.message : '测试邮件发送失败，请稍后重试。' })
    } finally {
      setTesting(false)
    }
  }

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
      <Field>
        <FieldLabel>模板样式预设</FieldLabel>
        <div className="mode-switch" role="group" aria-label="模板样式预设">
          {emailPresets.map(preset => (
            <Button key={preset.id} type="button" size="sm" variant="outline"
              aria-pressed={matchedTemplatePreset?.id === preset.id}
              onClick={() => applyEmailTemplatePreset(preset)}>
              {preset.label}
            </Button>
          ))}
        </div>
        <FieldDescription>选择预设样式快速生成带企业品牌的验证码卡片邮件，也可切换到「编辑正文」自由修改 HTML。</FieldDescription>
      </Field>
      <TextField label="邮件主题" required maxLength={160} value={subject} onChange={e => setSubject(e.target.value)} />
      <SegmentedTabs size="sm" label="邮件编辑模式" items={mailModes} value={mode} onChange={setMode} />
      <div id="mail-panel-body">
        {mode === 'preview' ? <MailPreview subject={subject} html={html} /> : <>
          <BodyField label="HTML 正文" value={html} change={setHtml} required hint="支持 {{ .Token }}、{{ .Email }} 和 {{ .ExpiryMinutes }}。正文中须包含验证码。" />
          <BodyField label="纯文本正文（可选）" value={plain} change={setPlain} />
        </>}
      </div>
      {onTestEmail && provider && (
        <div className="test-send-box">
          <div className="test-send-head">
            <strong>发送测试邮件</strong>
            <small>使用上方选中的发件邮箱和当前正文发送测试邮件，便于在真实邮箱中检查排版效果。</small>
          </div>
          <div className="test-send-row">
            <FormInput type="email" aria-label="测试收件邮箱" value={testRecipient} onChange={e => setTestRecipient(e.target.value)}
              placeholder="输入测试收件邮箱，例如 test@example.com" disabled={busy || testing} />
            <Button type="button" variant="outline" disabled={busy || testing} onClick={() => void runTemplateTest()} icon={<Send size={14} />}>
              {testing ? '正在发送…' : '发送测试邮件'}
            </Button>
          </div>
          {testResult && (
            <Notice tone={testResult.ok ? 'success' : 'danger'} role={testResult.ok ? 'status' : 'alert'}>
              {testResult.ok ? <CheckCircle2 aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
              <NoticeDescription>
                {testResult.ok
                  ? `测试邮件已发送至 ${testRecipient.trim()}${testResult.code ? `（测试验证码：${testResult.code}）` : ''}，请查收邮箱。`
                  : (testResult.error || '测试邮件发送失败，请检查配置。')}
              </NoticeDescription>
            </Notice>
          )}
        </div>
      )}
    </> : <>
      <TextField label="短信签名" name="sign" required defaultValue={item?.sign ?? brandPrefix ?? ''} hint={brandPrefix && !item ? `已自动带入企业简称「${brandPrefix}」，需与云厂商已审核签名一致。` : undefined} />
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
  </div><Footer busy={busy || testing || !provider} close={close} label="保存模板" /></form>
}

export function TestEmailForm({ connection, template, templates, defaultRecipient, close, onTestEmail }: {
  connection: Connection
  template?: DeliveryTemplate
  templates: DeliveryTemplate[]
  defaultRecipient?: string
  close(): void
  onTestEmail(input: TestEmailInput): Promise<TestEmailResult>
}) {
  const [recipient, setRecipient] = useState(defaultRecipient ?? '')
  const [templateId, setTemplateId] = useState(template?.id ?? '')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<TestEmailResult | null>(null)
  const selectableTemplates = templates.filter(t => t.channel === 'email')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const target = recipient.trim()
    if (!target || !target.includes('@')) {
      setResult({ ok: false, error: '请填写有效的收件人邮箱地址。' })
      return
    }
    setSending(true)
    setResult(null)
    try {
      const res = await onTestEmail({
        recipient: target,
        connectionId: connection.id,
        templateId: templateId || undefined,
      })
      setResult(res)
    } catch (e) {
      setResult({ ok: false, error: e instanceof Error ? e.message : '测试邮件发送失败，请稍后重试。' })
    } finally {
      setSending(false)
    }
  }

  return <form className="editor-form" onSubmit={submit}><div className="editor-scroll">
    <div className="test-target-summary">
      <strong>{connection.name}</strong>
      <small>{connection.host}:{connection.port} · 发件人：{connection.sender}</small>
    </div>
    {!template && selectableTemplates.length > 0 && (
      <Choice
        label="测试邮件内容"
        current={templateId}
        change={setTemplateId}
        choices={[
          { value: '', label: '默认连通性测试邮件' },
          ...selectableTemplates.map(t => ({ value: t.id, label: `模板：${t.name}` })),
        ]}
      />
    )}
    {template && (
      <div className="test-target-summary">
        <strong>模板：{template.name}</strong>
        <small>主题：{template.subject}</small>
      </div>
    )}
    <TextField
      label="收件人邮箱"
      type="email"
      required
      value={recipient}
      onChange={e => setRecipient(e.target.value)}
      placeholder="例如：test@example.com"
      hint="将生成 6 位随机测试验证码并立即通过该 SMTP 发件邮箱投递。"
    />
    {result && (
      <Notice tone={result.ok ? 'success' : 'danger'} role={result.ok ? 'status' : 'alert'}>
        {result.ok ? <CheckCircle2 aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
        <NoticeDescription>
          {result.ok
            ? `测试邮件已发送至 ${recipient.trim()}${result.code ? `（测试验证码：${result.code}）` : ''}，请查收邮箱。`
            : (result.error || '测试邮件发送失败，请检查配置。')}
        </NoticeDescription>
      </Notice>
    )}
  </div>
  <div className="editor-footer">
    <Button variant="outline" type="button" onClick={close} disabled={sending}>关闭</Button>
    <Button variant="primary" type="submit" disabled={sending} icon={<Send size={14} />}>
      {sending ? '正在发送…' : '发送测试邮件'}
    </Button>
  </div></form>
}
