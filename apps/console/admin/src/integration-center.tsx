import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Cloud, FileText, Mail, MessageSquare, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsList, TabsTrigger } from '@jx/ui-kit/standalone'
import { Choice, Footer } from './Forms'
import { ConnectionForm, TemplateForm } from './integration-forms'
import { RequestError, type ConsoleApi } from './api'
import type { IntegrationTab } from './console-route'
import { connectionName, kindNames, sceneNames, type Channel, type Connection, type DeliveryTemplate, type Integrations, type Scene } from './integration-types'

type Editor = { kind: 'connection'; channel: Channel; item?: Connection } | { kind: 'template'; channel: Channel; item?: DeliveryTemplate } |
  { kind: 'route'; scene: Scene } | { kind: 'remove'; section: 'connections' | 'templates'; id: string; name: string }
const labels: Record<IntegrationTab, string> = { providers: '供应商配置', sms: '短信服务', email: '邮件服务' }

export function integrationError(e: unknown): string {
  if (!(e instanceof RequestError)) return '连接失败，请检查网络后重试。'
  const fields: Record<string,string> = { revision:'配置已被其他管理员修改，请关闭编辑并刷新后再修改。', name:'配置名称已存在。', credentials:'请填写完整凭据。更改账户、SMTP 地址或端口时需重新填写。', smtp:'请核对 SMTP 主机、发件人、登录名及加密端口。', connectionInUse:'此连接正被模板使用，请先变更模板的投递连接。', templateInUse:'此模板正在使用，请先更改对应场景。', templateConnection:'请为模板选择同一渠道的有效连接。', variables:'请检查模板变量，并在正文中保留 {{ .Token }}。', smsParameters:'请核对当前厂商所需的短信参数。', smsTemplate:'请填写短信签名与已审核的模板 ID。', emailTemplate:'请核对邮件主题和正文。' }
  const hint = fields[e.pointer.slice(2)]
  if (hint) return hint
  if (e.status === 401) return '会话已过期，请重新登录。'
  if (e.status === 403) return '此账号没有平台管理权限。'
  if (e.status === 404) return '当前平台尚未启用集成中心。'
  return e.status === 400 ? '请核对填写的配置。' : '集成中心暂时不可用，请稍后重试。'
}

function SceneForm({ scene, data, busy, close, save }: { scene: Scene; data: Integrations; busy: boolean; close(): void; save(id: string | null): void }) {
  const [value, set] = useState(data.routes[scene] ?? '')
  const templates = data.templates.filter(t => scene.startsWith(t.channel + '-') && data.connections.some(c => c.id === t.connectionId))
  return <form className="editor-form" onSubmit={e => { e.preventDefault(); save(value || null) }}>
    <div className="editor-scroll"><Choice label="使用模板" current={value} change={set} choices={[
      { value: '', label: '停用此场景' }, ...templates.map(t => ({ value:t.id, label:t.name + ' · ' + (data.connections.find(c => c.id === t.connectionId)?.name ?? '') }))]} /></div>
    <Footer busy={busy} close={close} label="保存场景" /></form>
}

export function IntegrationCenter({ api, data, onChange, onAccessError, tab: controlledTab, onTabChange }: {
  api: ConsoleApi; data: Integrations; onChange(v: Integrations): void; onAccessError(e: unknown): void
  tab?: IntegrationTab; onTabChange?(tab: IntegrationTab): void
}) {
  const [localTab, setLocalTab] = useState<IntegrationTab>('providers')
  const tab = controlledTab ?? localTab
  const [editor, setEditor] = useState<Editor>()
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  useEffect(() => { setEditor(undefined); setError(''); setNotice('') }, [tab])
  function open(e: Editor) { setError(''); setNotice(''); setEditor(e) }
  function close() { if (!busy) { setEditor(undefined); setError('') } }
  async function update(action?: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      if (action) { await action(); setEditor(undefined); setNotice('配置已保存。') }
      onChange(await api.integrations())
    } catch (e) { onAccessError(e); setError(integrationError(e)) }
    finally { setBusy(false) }
  }
  const channel = tab === 'sms' ? 'sms' : 'email'
  const profiles = data.connections.filter(c => tab === 'providers' ? c.kind !== 'smtp' : c.kind === 'smtp')
  const currentTemplates = data.templates.filter(t => t.channel === channel)
  const eligible = data.connections.some(c => c.usage === channel)
  const failure = error && <Alert variant="danger" role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
  const title = !editor ? '' : editor.kind === 'remove' ? '确认移除' : editor.kind === 'route' ? sceneNames[editor.scene] :
    (editor.item ? '编辑' : '添加') + (editor.kind === 'template' ? (editor.channel === 'email' ? '邮件模板' : '短信模板') : editor.channel === 'sms' ? '云供应商配置' : '邮箱服务')
  function connectionsTable() {
    const cloud = tab === 'providers'
    return <section className="integration-panel"><div className="section-heading"><div><h2>{cloud ? '云供应商账号' : '发件邮箱'}</h2>
      <p>{cloud ? '用配置名称和用途区分同一厂商的多个账号。' : '模板可分别指定发件邮箱和 SMTP 连接。'}</p></div>
      <Button onClick={() => open({kind:'connection',channel:cloud ? 'sms' : 'email'})}><Plus />{cloud ? '添加供应商' : '添加邮箱服务'}</Button></div>
      <Table><TableHeader><TableRow>{(cloud ? ['配置名称','云厂商','服务用途','配置来源','操作'] : ['邮箱服务','SMTP 主机','发件人','配置来源','操作']).map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{profiles.map(c => <TableRow key={c.id}><TableCell><strong>{c.name}</strong>{c.purpose && <small>{c.purpose}</small>}</TableCell>
          <TableCell>{cloud ? kindNames[c.kind] : c.host + ':' + c.port}</TableCell>
          <TableCell>{cloud ? c.usage === 'sms' ? '短信服务' : '其他用途' : c.sender}</TableCell>
          <TableCell>{c.fromDeployment ? '部署配置' : '集成中心'}</TableCell><TableCell>{c.fromDeployment ? <span className="text-muted-foreground">由部署管理</span> : <div className="row-actions">
            <Button size="sm" variant="ghost" onClick={() => open({kind:'connection',channel:cloud ? 'sms' : 'email',item:c})}><Pencil />编辑</Button>
            <Button size="icon-sm" variant="ghost" aria-label={'移除 ' + c.name} onClick={() => open({kind:'remove',section:'connections',id:c.id,name:c.name})}><Trash2 /></Button></div>}</TableCell></TableRow>)}
          {!profiles.length && <TableRow><TableCell colSpan={5} className="models-empty">{cloud ? '尚未添加云供应商账号' : '尚未配置发件邮箱'}</TableCell></TableRow>}</TableBody></Table></section>
  }
  return <section className="model-page integration-page"><header className="model-heading"><div>
    <h1>集成中心</h1><p>管理云账号、短信与邮件投递，以及注册和登录使用的模板。</p></div>
    <Button variant="outline" disabled={busy} onClick={() => void update()}><RefreshCw />刷新</Button></header>
    <Tabs value={tab} onValueChange={v => (onTabChange ?? setLocalTab)(v as IntegrationTab)}><TabsList aria-label="集成服务">
      <TabsTrigger value="providers"><Cloud />{labels.providers}</TabsTrigger><TabsTrigger value="sms"><MessageSquare />{labels.sms}</TabsTrigger>
      <TabsTrigger value="email"><Mail />{labels.email}</TabsTrigger></TabsList></Tabs>
    {!editor && failure}{notice && <Alert role="status"><CheckCircle2 /><AlertDescription>{notice}</AlertDescription></Alert>}
    {tab !== 'sms' && connectionsTable()}
    {tab !== 'providers' && <>
      <section className="integration-panel"><div className="section-heading"><div><h2>投递场景</h2><p>保存后，下次发送验证码时使用所选模板。</p></div></div>
        {(Object.keys(sceneNames) as Scene[]).filter(key => key.startsWith(channel + '-')).map(scene => {
          const t = data.templates.find(x => x.id === data.routes[scene]), c = data.connections.find(x => x.id === t?.connectionId)
          return <div key={scene} className="scene-line"><div><strong>{sceneNames[scene]}</strong>
            <small>{t ? t.name + ' · ' + (c ? connectionName(c) : '连接不可用') : '已停用'}</small></div>
            <Button variant="outline" size="sm" onClick={() => open({kind:'route', scene})}>选择模板</Button></div>
        })}</section>
      <section className="integration-panel"><div className="section-heading"><div><h2>{tab === 'sms' ? '短信模板' : '邮件模板'}</h2>
        {!eligible && <p>{tab === 'sms' ? '先在供应商配置中添加用于短信的账号。' : '先添加发件邮箱，再配置模板。'}</p>}</div>
        <Button variant="outline" disabled={!eligible} onClick={() => open({kind:'template',channel})}><Plus />添加模板</Button></div>
        <Table><TableHeader><TableRow>{['模板名称',tab === 'sms' ? '配置账号' : '发件邮箱',tab === 'sms' ? '签名 / 模板 ID' : '邮件主题','使用场景','操作'].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{currentTemplates.map(t => <TableRow key={t.id}><TableCell><span className="template-name"><FileText />{t.name}</span></TableCell>
            <TableCell>{data.connections.find(c => c.id === t.connectionId)?.name ?? '待配置'}</TableCell>
            <TableCell>{tab === 'sms' ? t.sign + ' / ' + t.templateCode : t.subject}</TableCell>
            <TableCell>{(Object.keys(sceneNames) as Scene[]).filter(k => data.routes[k] === t.id).map(k => sceneNames[k]).join('、') || '未使用'}</TableCell>
            <TableCell><div className="row-actions"><Button variant="ghost" size="sm" onClick={() => open({kind:'template',channel,item:t})}><Pencil />编辑</Button>
              <Button variant="ghost" size="icon-sm" aria-label={'移除 ' + t.name} onClick={() => open({kind:'remove',section:'templates',id:t.id,name:t.name})}><Trash2 /></Button></div></TableCell>
          </TableRow>)}{!currentTemplates.length && <TableRow><TableCell colSpan={5} className="models-empty">暂无模板</TableCell></TableRow>}</TableBody></Table></section>
    </>}
    <Dialog open={!!editor} onOpenChange={v => { if (!v) close() }}><DialogContent closeLabel="关闭" closeDisabled={busy}
      placement={editor?.kind === 'template' ? 'right' : 'center'} className={editor?.kind === 'template' ? 'model-sheet' : 'provider-dialog'}>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{editor?.kind === 'remove' ? '移除「' + editor.name + '」。正在使用的配置须先解除关联。' :
        editor?.kind === 'template' ? '选择投递连接并编辑模板内容。' : editor?.kind === 'route' ? '选择本场景使用的模板及其投递连接。' : '凭据保存后仅供服务端投递使用。'}</DialogDescription></DialogHeader>
      {failure && <div className="editor-error">{failure}</div>}
      {editor?.kind === 'connection' && <ConnectionForm channel={editor.channel} item={editor.item} busy={busy} close={close}
        save={(c,id,secret) => void update(() => api.saveConnection(c,data.revision,id,secret))} />}
      {editor?.kind === 'template' && <TemplateForm channel={editor.channel} item={editor.item} connections={data.connections} busy={busy} close={close}
        save={t => void update(() => api.saveTemplate(t,data.revision))} />}
      {editor?.kind === 'route' && <SceneForm data={data} scene={editor.scene} busy={busy} close={close}
        save={id => void update(() => api.bindTemplate(editor.scene,id,data.revision))} />}
      {editor?.kind === 'remove' && <DialogFooter><Button variant="outline" onClick={close} disabled={busy}>取消</Button>
        <Button variant="destructive" disabled={busy} onClick={() => void update(() => api.removeIntegration(editor.section,editor.id,data.revision))}>确认移除</Button></DialogFooter>}
    </DialogContent></Dialog></section>
}
