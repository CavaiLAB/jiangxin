import { useEffect, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { Boxes, CheckCircle2, CircleAlert, Cloud, CloudCog, FileText, LogIn, Mail, MessageSquare, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button, Modal, SegmentedTabs, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import { RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Drawer, Notice, NoticeDescription, PortalContainerProvider, Spinner } from '@jx/ui-kit'
import { Choice, ConnectionForm, Footer, TemplateForm } from './integration-forms.tsx'
import { createLoginMethodsRoute } from './login-methods.tsx'
import {
  connectionName, kindNames, sceneNames,
  type Channel, type Connection, type DeliveryTemplate, type Integrations, type IntegrationsApi, type IntegrationTab, type Scene,
} from './integration-types.ts'

type Editor =
  | { kind: 'connection'; channel: Channel; item?: Connection }
  | { kind: 'template'; channel: Channel; item?: DeliveryTemplate }
  | { kind: 'route'; scene: Scene }
  | { kind: 'remove'; section: 'connections' | 'templates'; id: string; name: string }

const labels: Record<IntegrationTab, string> = { providers: '供应商配置', sms: '短信服务', email: '邮件服务' }

export function integrationError(e: unknown): string {
  if (!(e instanceof RequestError)) return '连接失败，请检查网络后重试。'
  const fields: Record<string, string> = {
    revision: '配置已被其他管理员修改，请关闭编辑并刷新后再修改。',
    name: '配置名称已存在。',
    credentials: '请填写完整凭据。更改账户、SMTP 地址或端口时需重新填写。',
    smtp: '请核对 SMTP 主机、发件人、登录名及加密端口。',
    connectionInUse: '此连接正被模板使用，请先变更模板的投递连接。',
    templateInUse: '此模板正在使用，请先更改对应场景。',
    templateConnection: '请为模板选择同一渠道的有效连接。',
    variables: '请检查模板变量，并在正文中保留 {{ .Token }}。',
    smsParameters: '请核对当前厂商所需的短信参数。',
    smsTemplate: '请填写短信签名与已审核的模板 ID。',
    emailTemplate: '请核对邮件主题和正文。',
  }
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
      { value: '', label: '停用此场景' }, ...templates.map(t => ({ value: t.id, label: t.name + ' · ' + (data.connections.find(c => c.id === t.connectionId)?.name ?? '') }))]} /></div>
    <Footer busy={busy} close={close} label="保存场景" /></form>
}

export function IntegrationCenter({ api, data, onChange, onAccessError, tab: controlledTab, onTabChange }: {
  api: IntegrationsApi; data: Integrations; onChange(v: Integrations): void; onAccessError(e: unknown): void
  tab?: IntegrationTab; onTabChange?(tab: IntegrationTab): void
}) {
  const [localTab, setLocalTab] = useState<IntegrationTab>('providers')
  const tab = controlledTab ?? localTab
  const [editor, setEditor] = useState<Editor>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => { setEditor(undefined); setError(''); setNotice('') }, [tab])
  function open(e: Editor) { setError(''); setNotice(''); setEditor(e) }
  function close() { if (!busy) { setEditor(undefined); setError('') } }
  async function update(action?: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      if (action) { await action(); setEditor(undefined); setNotice('配置已保存。') }
      onChange(await api.integrations())
    } catch (e) { onAccessError(e); setError(integrationError(e)) } finally { setBusy(false) }
  }
  const channel = tab === 'sms' ? 'sms' : 'email'
  const profiles = data.connections.filter(c => tab === 'providers' ? c.kind !== 'smtp' : c.kind === 'smtp')
  const currentTemplates = data.templates.filter(t => t.channel === channel)
  const eligible = data.connections.some(c => c.usage === channel)
  const failure = error && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{error}</NoticeDescription></Notice>
  const title = !editor ? '' : editor.kind === 'remove' ? '确认移除' : editor.kind === 'route' ? sceneNames[editor.scene]
    : (editor.item ? '编辑' : '添加') + (editor.kind === 'template' ? (editor.channel === 'email' ? '邮件模板' : '短信模板') : editor.channel === 'sms' ? '云供应商配置' : '邮箱服务')
  const description = !editor ? '' : editor.kind === 'remove' ? '移除「' + editor.name + '」。正在使用的配置须先解除关联。'
    : editor.kind === 'template' ? '选择投递连接并编辑模板内容。'
      : editor.kind === 'route' ? '选择本场景使用的模板及其投递连接。' : '凭据保存后仅供服务端投递使用。'

  const tabItems: readonly [SegmentedTab<IntegrationTab>, ...SegmentedTab<IntegrationTab>[]] = [
    { value: 'providers', label: <span className="tab-inline"><Cloud size={15} aria-hidden="true" />{labels.providers}</span>, id: 'int-tab-providers', panelId: 'int-panel' },
    { value: 'sms', label: <span className="tab-inline"><MessageSquare size={15} aria-hidden="true" />{labels.sms}</span>, id: 'int-tab-sms', panelId: 'int-panel' },
    { value: 'email', label: <span className="tab-inline"><Mail size={15} aria-hidden="true" />{labels.email}</span>, id: 'int-tab-email', panelId: 'int-panel' },
  ]

  function connectionsTable() {
    const cloud = tab === 'providers'
    return <section className="integration-panel"><div className="section-heading"><div><h2>{cloud ? '云供应商账号' : '发件邮箱'}</h2>
      <p>{cloud ? '用配置名称和用途区分同一厂商的多个账号。' : '模板可分别指定发件邮箱和 SMTP 连接。'}</p></div>
      <Button variant="primary" onClick={() => open({ kind: 'connection', channel: cloud ? 'sms' : 'email' })} icon={<Plus size={15} />}>{cloud ? '添加供应商' : '添加邮箱服务'}</Button></div>
      <div className="console-table-wrap"><table className="console-table"><thead><tr>{(cloud ? ['配置名称', '云厂商', '服务用途', '配置来源', '操作'] : ['邮箱服务', 'SMTP 主机', '发件人', '配置来源', '操作']).map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{profiles.map(c => <tr key={c.id}><td><strong>{c.name}</strong>{c.purpose && <small>{c.purpose}</small>}</td>
          <td>{cloud ? kindNames[c.kind] : c.host + ':' + c.port}</td>
          <td>{cloud ? c.usage === 'sms' ? '短信服务' : '其他用途' : c.sender}</td>
          <td>{c.fromDeployment ? '部署配置' : '集成中心'}</td><td>{c.fromDeployment ? <span className="muted-copy">由部署管理</span> : <div className="row-actions">
            <Button size="sm" variant="ghost" onClick={() => open({ kind: 'connection', channel: cloud ? 'sms' : 'email', item: c })} icon={<Pencil size={14} />}>编辑</Button>
            <Button size="sm" variant="ghost" aria-label={'移除 ' + c.name} onClick={() => open({ kind: 'remove', section: 'connections', id: c.id, name: c.name })} icon={<Trash2 size={14} />} /></div>}</td></tr>)}
          {!profiles.length && <tr><td colSpan={5} className="models-empty">{cloud ? '尚未添加云供应商账号' : '尚未配置发件邮箱'}</td></tr>}</tbody></table></div></section>
  }

  const editorBody = !editor ? null : <>
    {failure && <div className="editor-error">{failure}</div>}
    {editor.kind === 'connection' && <ConnectionForm channel={editor.channel} item={editor.item} busy={busy} close={close}
      save={(c, id, secret) => void update(() => api.saveConnection(c, data.revision, id, secret))} />}
    {editor.kind === 'template' && <TemplateForm channel={editor.channel} item={editor.item} connections={data.connections} busy={busy} close={close}
      save={t => void update(() => api.saveTemplate(t, data.revision))} />}
    {editor.kind === 'route' && <SceneForm data={data} scene={editor.scene} busy={busy} close={close}
      save={id => void update(() => api.bindTemplate(editor.scene, id, data.revision))} />}
  </>

  return <section className="model-page integration-page" id="int-panel"><header className="model-heading"><div>
    <h1>集成中心</h1><p>管理云账号、短信与邮件投递，以及注册和登录使用的模板。</p></div>
    <Button variant="outline" disabled={busy} onClick={() => void update()} icon={<RefreshCw size={14} />}>刷新</Button></header>
    <div className="integration-tabs">
      <SegmentedTabs size="sm" label="集成服务" items={tabItems} value={tab} onChange={v => (onTabChange ?? setLocalTab)(v)} />
    </div>
    {!editor && failure}{notice && <Notice tone="neutral" role="status"><CheckCircle2 aria-hidden="true" /><NoticeDescription>{notice}</NoticeDescription></Notice>}
    {tab !== 'sms' && connectionsTable()}
    {tab !== 'providers' && <>
      <section className="integration-panel"><div className="section-heading"><div><h2>投递场景</h2><p>保存后，下次发送验证码时使用所选模板。</p></div></div>
        {(Object.keys(sceneNames) as Scene[]).filter(key => key.startsWith(channel + '-')).map(scene => {
          const t = data.templates.find(x => x.id === data.routes[scene]), c = data.connections.find(x => x.id === t?.connectionId)
          return <div key={scene} className="scene-line"><div><strong>{sceneNames[scene]}</strong>
            <small>{t ? t.name + ' · ' + (c ? connectionName(c) : '连接不可用') : '已停用'}</small></div>
            <Button variant="outline" size="sm" onClick={() => open({ kind: 'route', scene })}>选择模板</Button></div>
        })}</section>
      <section className="integration-panel"><div className="section-heading"><div><h2>{tab === 'sms' ? '短信模板' : '邮件模板'}</h2>
        {!eligible && <p>{tab === 'sms' ? '先在供应商配置中添加用于短信的账号。' : '先添加发件邮箱，再配置模板。'}</p>}</div>
        <Button variant="outline" disabled={!eligible} onClick={() => open({ kind: 'template', channel })} icon={<Plus size={14} />}>添加模板</Button></div>
        <div className="console-table-wrap"><table className="console-table"><thead><tr>{['模板名称', tab === 'sms' ? '配置账号' : '发件邮箱', tab === 'sms' ? '签名 / 模板 ID' : '邮件主题', '使用场景', '操作'].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{currentTemplates.map(t => <tr key={t.id}><td><span className="template-name"><FileText size={16} />{t.name}</span></td>
            <td>{data.connections.find(c => c.id === t.connectionId)?.name ?? '待配置'}</td>
            <td>{tab === 'sms' ? t.sign + ' / ' + t.templateCode : t.subject}</td>
            <td>{(Object.keys(sceneNames) as Scene[]).filter(k => data.routes[k] === t.id).map(k => sceneNames[k]).join('、') || '未使用'}</td>
            <td><div className="row-actions"><Button variant="ghost" size="sm" onClick={() => open({ kind: 'template', channel, item: t })} icon={<Pencil size={14} />}>编辑</Button>
              <Button variant="ghost" size="sm" aria-label={'移除 ' + t.name} onClick={() => open({ kind: 'remove', section: 'templates', id: t.id, name: t.name })} icon={<Trash2 size={14} />} /></div></td>
          </tr>)}{!currentTemplates.length && <tr><td colSpan={5} className="models-empty">暂无模板</td></tr>}</tbody></table></div></section>
    </>}
    {editor?.kind === 'template' ? (
      <Drawer open onClose={close} title={title} closeLabel="关闭" width="min(880px, 96vw)" className="model-sheet">
        <p className="sheet-subtitle">{description}</p>
        {editorBody}
      </Drawer>
    ) : (
      <Modal
        open={!!editor}
        onClose={close}
        title={title}
        description={description}
        closeLabel="关闭"
        className="provider-dialog"
        contentClassName="provider-dialog-content"
        footer={editor?.kind === 'remove' ? (
          <div className="editor-footer">
            <Button variant="outline" onClick={close} disabled={busy}>取消</Button>
            <Button variant="primary" className="jx-btn-danger" disabled={busy} onClick={() => void update(() => api.removeIntegration(editor.section, editor.id, data.revision))}>确认移除</Button>
          </div>
        ) : undefined}
      >
        <PortalContainerProvider>{editorBody}</PortalContainerProvider>
      </Modal>
    )}
  </section>
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; data: Integrations }
  | { mode: 'forbidden' | 'failed'; error: string }

function createIntegrationsRoute(api: IntegrationsApi) {
  return function IntegrationsRoute({ route, navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)
    const tab: IntegrationTab = route === 'sms' || route === 'email' ? route : 'providers'

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void api.integrations(abort.signal).then(
        (data) => { if (!abort.signal.aborted) setState({ mode: 'ready', data }) },
        (error) => {
          if (abort.signal.aborted) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: integrationError(error) })
        },
      )
      return () => { abort.abort() }
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return (
        <IntegrationCenter
          api={api}
          data={state.data}
          tab={tab}
          onTabChange={next => navigate(next)}
          onChange={data => setState({ mode: 'ready', data })}
          onAccessError={(error) => {
            onAccessError(error)
            if (error instanceof RequestError && error.status === 403) {
              setState({ mode: 'forbidden', error: integrationError(error) })
            }
          }}
        />
      )
    }

    return (
      <section className="console-status" aria-busy={state.mode === 'loading'}>
        {state.mode === 'loading' ? <Spinner /> : <Boxes aria-hidden="true" />}
        <h1>{state.mode === 'loading' ? '正在加载' : state.mode === 'forbidden' ? '需要平台管理权限' : '暂时无法加载'}</h1>
        {state.mode !== 'loading' && <p role="alert">{state.error}</p>}
        {state.mode === 'failed' && <Button variant="outline" onClick={() => retry(n => n + 1)} icon={<RefreshCw size={14} />}>重试</Button>}
      </section>
    )
  }
}

export const integrationsPlugin = {
  name: 'jx.integrations',
  inject: ['jx.pages', 'jx.integrationsApi'] as const,
  apply(ctx: Context) {
    const api = ctx['jx.integrationsApi']
    ctx.effect(() => ctx['jx.pages'].register({
      id: 'integrations',
      routes: ['providers', 'sms', 'email'],
      group: '服务管理',
      label: '集成中心',
      order: 20,
      icon: () => <CloudCog aria-hidden="true" />,
      Component: createIntegrationsRoute(api),
    }), 'jx.integrations: page')
    // 登录方式的设置也在集成中心的运营接口下，同一个插件登记，排在集成中心后面。
    ctx.effect(() => ctx['jx.pages'].register({
      id: 'login-methods',
      routes: ['login-methods'],
      group: '服务管理',
      label: '登录方式',
      order: 30,
      icon: () => <LogIn aria-hidden="true" />,
      Component: createLoginMethodsRoute(api),
    }), 'jx.integrations: login methods page')
  },
}
