import { useEffect, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import {
  AppWindow, ArrowRight, Boxes, CheckCircle2, CircleAlert, Cloud,
  FileText, LogIn, Mail, MessageSquare, PanelLeftClose, PanelLeftOpen, Pencil, Plus, RefreshCw, Search, Send, ShieldCheck, SlidersHorizontal, Smartphone, Trash2,
} from 'lucide-react'
import { Button, Modal, SegmentedTabs, Tag, type SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRequestAborted, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Drawer, FormInput, Notice, NoticeDescription, PortalContainerProvider, Spinner } from '@jx/ui-kit'
import { createAuthApplicationsRoute } from './auth-apps.tsx'
import { Choice, ConnectionForm, Footer, TemplateForm, TestEmailForm } from './integration-forms.tsx'
import { createSystemParamsRoute } from './system-params.tsx'
import { createSystemStrategyRoute } from './system-strategy.tsx'
import {
  connectionName, kindNames, sceneNames,
  type Channel, type Connection, type DeliveryTemplate, type EnterpriseProfile,
  type Integrations, type IntegrationsApi, type IntegrationTab, type LoginMethodSettings, type Scene,
  type TestEmailInput, type TestEmailResult,
} from './integration-types.ts'

type Editor =
  | { kind: 'connection'; channel: Channel; item?: Connection }
  | { kind: 'template'; channel: Channel; item?: DeliveryTemplate }
  | { kind: 'test-email'; connection: Connection; template?: DeliveryTemplate }
  | { kind: 'route'; scene: Scene }
  | { kind: 'remove'; section: 'connections' | 'templates'; id: string; name: string }

const labels: Record<IntegrationTab, string> = { providers: '云短信凭据', sms: '短信服务', email: '邮件服务' }

export function integrationError(e: unknown): string {
  if (!(e instanceof RequestError)) return '连接失败，请检查网络后重试。'
  const fields: Record<string, string> = {
    revision: '配置已被其他管理员修改，请关闭编辑并刷新后再修改。',
    name: '配置名称已存在。',
    credentials: '请填写完整凭据。更改账户、SMTP 地址或端口时需重新填写。',
    smtp: '请核对 SMTP 主机、发件人、登录名及加密端口。',
    connectionInUse: '此连接正被模板使用，请先变更模板的投递连接。',
    templateInUse: '此模板已绑定投递场景，请先停用该场景。',
    connectionId: '所选投递连接不存在或用途不匹配。',
    recipient: '请填写有效的收件人邮箱地址。',
    template: '所选邮件模板不存在。',
    emailTemplate: '请填写完整的邮件主题与 HTML 正文，并确保内容未超出长度限制。',
    variables: '邮件内容中包含不支持的模板变量，或缺少验证码变量 {{ .Token }}。',
    html: '邮件正文需包含验证码变量 {{ .Token }}，且不能超过长度限制。',
    text: '纯文本正文需包含验证码变量 {{ .Token }}。',
  }
  const hint = fields[e.pointer.slice(2)]
  if (hint) return hint
  if (e.status === 401) return '会话已过期，请重新登录。'
  if (e.status === 403) return '此账号没有平台管理权限。'
  if (e.status === 404) return '当前平台尚未启用消息与验证码通道。'
  return e.status === 400 ? '请核对填写的配置。' : '消息与验证码服务暂时不可用，请稍后重试。'
}

function SceneForm({ scene, data, busy, close, save }: { scene: Scene; data: Integrations; busy: boolean; close(): void; save(id: string | null): void }) {
  const [value, set] = useState(data.routes[scene] ?? '')
  const templates = data.templates.filter(t => scene.startsWith(t.channel + '-') && data.connections.some(c => c.id === t.connectionId))
  return <form className="editor-form" onSubmit={e => { e.preventDefault(); save(value || null) }}>
    <div className="editor-scroll"><Choice label="使用模板" current={value} change={set} choices={[
      { value: '', label: '停用此场景' }, ...templates.map(t => ({ value: t.id, label: t.name + ' · ' + (data.connections.find(c => c.id === t.connectionId)?.name ?? '') }))]} /></div>
    <Footer busy={busy} close={close} label="保存场景" /></form>
}

export function IntegrationCenter({
  api, data, enterprise = null, loginMethods = null,
  onChange, onAccessError, tab: controlledTab, onTabChange,
  onNavigateLoginMethods, onNavigateEnterprise,
}: {
  api: IntegrationsApi
  data: Integrations
  enterprise?: EnterpriseProfile | null
  loginMethods?: LoginMethodSettings | null
  onChange(v: Integrations): void
  onAccessError(e: unknown): void
  tab?: IntegrationTab
  onTabChange?(tab: IntegrationTab): void
  onNavigateLoginMethods?(): void
  onNavigateEnterprise?(): void
}) {
  const [localTab, setLocalTab] = useState<IntegrationTab>('providers')
  const tab = controlledTab ?? localTab
  const switchTab = (next: IntegrationTab) => (onTabChange ?? setLocalTab)(next)
  const [leftHidden, setLeftHidden] = useState(false)
  const [channelSearch, setChannelSearch] = useState('')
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
  const hasSmsConnection = data.connections.some(c => c.usage === 'sms')
  const hasEmailConnection = data.connections.some(c => c.usage === 'email')
  const smsLoginTemplate = data.templates.find(t => t.id === data.routes['sms-login'])
  const emailLoginTemplate = data.templates.find(t => t.id === data.routes['email-login'])
  const emailRegisterTemplate = data.templates.find(t => t.id === data.routes['email-register'])
  const smsMethod = loginMethods?.methods.find(m => m.id === 'sms')
  const emailMethod = loginMethods?.methods.find(m => m.id === 'email')
  const enterpriseShortName = enterprise?.configured ? enterprise.shortName : undefined
  const enterpriseContactEmail = enterprise?.configured ? enterprise.contactEmail : undefined

  const failure = error && <Notice tone="danger" role="alert"><CircleAlert aria-hidden="true" /><NoticeDescription>{error}</NoticeDescription></Notice>
  const runTestEmail = api.testEmail
    ? async (input: TestEmailInput): Promise<TestEmailResult> => {
      try {
        return await api.testEmail!(input)
      } catch (e) {
        onAccessError(e)
        if (e instanceof RequestError && e.status === 404) {
          return { ok: false, error: '当前运行中的平台宿主尚未加载邮件测试发送接口，请重启平台宿主服务后再试。' }
        }
        return { ok: false, error: integrationError(e) }
      }
    }
    : undefined
  const title = !editor ? '' : editor.kind === 'remove' ? '确认移除' : editor.kind === 'route' ? sceneNames[editor.scene]
    : editor.kind === 'test-email' ? (editor.template ? '测试邮件模板' : '测试发件邮箱')
      : (editor.item ? '编辑' : '添加') + (editor.kind === 'template' ? (editor.channel === 'email' ? '邮件模板' : '短信模板') : editor.channel === 'sms' ? '云供应商配置' : '邮箱服务')
  const description = !editor ? '' : editor.kind === 'remove' ? '移除「' + editor.name + '」。正在使用的配置须先解除关联。'
    : editor.kind === 'test-email' ? '向指定邮箱发送一封真实的验证码测试邮件，检查 SMTP 连通性与模板排版效果。'
      : editor.kind === 'template' ? '选择投递连接并编辑模板内容。'
        : editor.kind === 'route' ? '选择本场景使用的模板及其投递连接。' : '凭据保存后仅供服务端投递使用。'

  const tabItems: readonly [SegmentedTab<IntegrationTab>, ...SegmentedTab<IntegrationTab>[]] = [
    { value: 'providers', label: <span className="tab-inline"><Cloud size={15} aria-hidden="true" />供应商配置</span>, id: 'int-tab-providers', panelId: 'int-panel' },
    { value: 'sms', label: <span className="tab-inline"><MessageSquare size={15} aria-hidden="true" />{labels.sms}</span>, id: 'int-tab-sms', panelId: 'int-panel' },
    { value: 'email', label: <span className="tab-inline"><Mail size={15} aria-hidden="true" />{labels.email}</span>, id: 'int-tab-email', panelId: 'int-panel' },
  ]

  function connectionsTable() {
    const cloud = tab === 'providers'
    return <section className="integration-panel"><div className="section-heading"><div><h2>{cloud ? '云供应商账号' : '发件邮箱'}</h2>
      <p>{cloud ? '用配置名称和用途区分同一厂商的多个账号，供「短信服务」验证码模板选用。' : '配置企业 SMTP 发件邮箱，供邮箱验证码登录与注册投递使用。'}</p></div>
      <Button variant="primary" onClick={() => open({ kind: 'connection', channel: cloud ? 'sms' : 'email' })} icon={<Plus size={15} />}>{cloud ? '添加供应商' : '添加邮箱服务'}</Button></div>
      <div className="console-table-wrap"><table className="console-table"><thead><tr>{(cloud ? ['配置名称', '云厂商', '服务用途', '配置来源', '操作'] : ['邮箱服务', 'SMTP 主机', '发件人', '配置来源', '操作']).map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{profiles.map(c => <tr key={c.id}><td><strong>{c.name}</strong>{c.purpose && <small>{c.purpose}</small>}</td>
          <td>{cloud ? kindNames[c.kind] : c.host + ':' + c.port}</td>
          <td>{cloud ? c.usage === 'sms' ? '短信服务' : '其他用途' : c.sender}</td>
          <td>{c.fromDeployment ? '部署配置' : '后台配置'}</td><td><div className="row-actions">
            {!cloud && runTestEmail && (
              <Button size="sm" variant="ghost" onClick={() => open({ kind: 'test-email', connection: c })} icon={<Send size={14} />}>测试</Button>
            )}
            {c.fromDeployment ? <span className="muted-copy">由部署管理</span> : <>
              <Button size="sm" variant="ghost" onClick={() => open({ kind: 'connection', channel: cloud ? 'sms' : 'email', item: c })} icon={<Pencil size={14} />}>编辑</Button>
              <Button size="sm" variant="ghost" aria-label={'移除 ' + c.name} onClick={() => open({ kind: 'remove', section: 'connections', id: c.id, name: c.name })} icon={<Trash2 size={14} />} /></>}
          </div></td></tr>)}
          {!profiles.length && <tr><td colSpan={5} className="models-empty">{cloud ? '尚未添加云供应商账号' : '尚未配置发件邮箱'}</td></tr>}</tbody></table></div></section>
  }

  const editorBody = !editor ? null : <>
    {failure && <div className="editor-error">{failure}</div>}
    {editor.kind === 'connection' && <ConnectionForm channel={editor.channel} item={editor.item} busy={busy} close={close}
      onTestEmail={editor.channel === 'email' ? runTestEmail : undefined}
      enterpriseShortName={enterpriseShortName} enterpriseContactEmail={enterpriseContactEmail}
      save={(c, id, secret) => void update(() => api.saveConnection(c, data.revision, id, secret))} />}
    {editor.kind === 'template' && <TemplateForm channel={editor.channel} item={editor.item} connections={data.connections} busy={busy} close={close}
      onTestEmail={editor.channel === 'email' ? runTestEmail : undefined}
      enterpriseShortName={enterpriseShortName} enterpriseContactEmail={enterpriseContactEmail}
      save={t => void update(() => api.saveTemplate(t, data.revision))} />}
    {editor.kind === 'test-email' && runTestEmail && <TestEmailForm connection={editor.connection} template={editor.template}
      templates={data.templates} defaultRecipient={enterpriseContactEmail} close={close} onTestEmail={runTestEmail} />}
    {editor.kind === 'route' && <SceneForm data={data} scene={editor.scene} busy={busy} close={close}
      save={id => void update(() => api.bindTemplate(editor.scene, id, data.revision))} />}
  </>

  const channelNavItems: ReadonlyArray<{ id: IntegrationTab; text: string; Icon: typeof Cloud }> = [
    { id: 'providers', text: '供应商配置', Icon: Cloud },
    { id: 'sms', text: labels.sms, Icon: MessageSquare },
    { id: 'email', text: labels.email, Icon: Mail },
  ]
  const visibleChannels = channelNavItems.filter(item =>
    !channelSearch.trim() || item.text.toLowerCase().includes(channelSearch.trim().toLowerCase()),
  )

  return <section className="jx-content-wrapper vertical integration-page" id="int-panel">
    <h1 className="jx-visually-hidden">消息与验证码</h1>
    <div className="jx-directory-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="消息与验证码通道分类">
          <div className="jx-tree-header jx-plugin-tree-header">
            <strong>通道分类</strong>
            <button
              type="button"
              className="jx-tree-collapse-btn"
              aria-label="隐藏左侧分类"
              title="隐藏左侧分类"
              onClick={() => setLeftHidden(true)}
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
          <div className="jx-tree-search">
            <div className="jx-search-input jx-search-input-compact">
              <FormInput
                leadingIcon={<Search size={13} />}
                value={channelSearch}
                onChange={e => setChannelSearch(e.target.value)}
                placeholder="请输入关键词"
                aria-label="搜索通道分类"
              />
            </div>
          </div>
          <div className="jx-tree-scroll jx-plugin-tree-list" role="tablist" aria-label="集成服务">
            {visibleChannels.map(item => {
              const Icon = item.Icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  id={`int-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="int-panel"
                  className={`jx-tree-node jx-plugin-tree-item${active ? ' is-active' : ''}`}
                  onClick={() => switchTab(item.id)}
                >
                  <Icon size={14} className="jx-tree-folder" aria-hidden="true" />
                  <span className="jx-tree-node-name">{item.text}</span>
                </button>
              )
            })}
          </div>
        </aside>
      )}

      <div className="jx-work-center">
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-toolbar-group">
            {leftHidden && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<PanelLeftOpen size={14} />}
                  aria-label="展开左侧分类"
                  onClick={() => setLeftHidden(false)}
                >
                  分类
                </Button>
                <SegmentedTabs size="sm" label="集成服务" items={tabItems} value={tab} onChange={switchTab} />
              </>
            )}
            <strong className="jx-inline-entity-heading">{tab === 'providers' ? '供应商配置' : labels[tab]}</strong>
            {enterpriseShortName ? (
              <Tag tone="info">企业签名默认带入：【{enterpriseShortName}】</Tag>
            ) : onNavigateEnterprise ? (
              <Button size="sm" variant="ghost" onClick={onNavigateEnterprise}>设置企业简称以自动带入签名 →</Button>
            ) : null}
          </div>
          <div className="jx-toolbar-group">
            {onNavigateLoginMethods && (
              <Button size="sm" variant="outline" disabled={busy} onClick={onNavigateLoginMethods} icon={<LogIn size={14} />}>
                前往登录方式
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void update()} icon={<RefreshCw size={14} />}>刷新</Button>
          </div>
        </div>

        <div className="jx-plugin-catalog-scroll jx-settings-scroll">
          <div className="delivery-linkage-grid" aria-label="企业身份与登录方式联动状态">
            <div className="surface-summary-card delivery-linkage-card">
              <div className="surface-summary-head">
                <span className="surface-summary-icon"><Smartphone size={16} aria-hidden="true" /></span>
                <div>
                  <strong>手机号验证码登录联动</strong>
                  <small>
                    {smsMethod
                      ? `登录方式开关：管理端${smsMethod.web ? '已开' : '已关'} · 客户端${smsMethod.desktop ? '已开' : '已关'}`
                      : '用于管理端与客户端 6 位短信验证码登录'}
                  </small>
                </div>
                <Tag tone={smsLoginTemplate ? 'success' : 'warning'}>
                  {smsLoginTemplate ? `已绑定：${smsLoginTemplate.name}` : '待绑定模板'}
                </Tag>
              </div>
              <div className="delivery-linkage-footer">
                <span>
                  {!hasSmsConnection
                    ? '第 1 步：先在「供应商配置」添加阿里云或腾讯云短信账号'
                    : !smsLoginTemplate
                      ? '第 2 步：在「短信服务」创建短信模板并绑定到登录场景'
                      : '短信验证码通道已就绪，可在「登录方式」随时启停或调整优先级'}
                </span>
                {!hasSmsConnection ? (
                  <Button size="sm" variant="outline" onClick={() => { switchTab('providers'); open({ kind: 'connection', channel: 'sms' }) }}>
                    添加云短信账号
                  </Button>
                ) : !smsLoginTemplate ? tab === 'sms' ? null : (
                  <Button size="sm" variant="outline" onClick={() => switchTab('sms')}>
                    去配置短信模板
                  </Button>
                ) : onNavigateLoginMethods ? (
                  <Button size="sm" variant="outline" onClick={onNavigateLoginMethods}>
                    调整登录开关 <ArrowRight size={13} />
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="surface-summary-card delivery-linkage-card">
              <div className="surface-summary-head">
                <span className="surface-summary-icon"><Mail size={16} aria-hidden="true" /></span>
                <div>
                  <strong>企业邮箱验证码登录联动</strong>
                  <small>
                    {loginMethods?.email?.enterpriseOnly && loginMethods.email.allowedDomains.length > 0
                      ? `仅允许企业邮箱：${loginMethods.email.allowedDomains.map(d => '@' + d).join('、')}`
                      : emailMethod
                        ? `登录方式开关：管理端${emailMethod.web ? '已开' : '已关'} · 客户端${emailMethod.desktop ? '已开' : '已关'}（不限邮箱后缀）`
                        : '用于企业工作邮箱或个人邮箱验证码登录与注册'}
                  </small>
                </div>
                <Tag tone={emailLoginTemplate ? 'success' : 'warning'}>
                  {emailLoginTemplate ? `已绑定：${emailLoginTemplate.name}` : '待绑定模板'}
                </Tag>
              </div>
              <div className="delivery-linkage-footer">
                <span>
                  {!hasEmailConnection
                    ? '第 1 步：先在「邮件服务」添加企业发件 SMTP 邮箱'
                    : !emailLoginTemplate
                      ? '第 2 步：创建邮件验证码模板并绑定至「邮箱验证码登录」'
                      : `登录模板已就绪（注册模板：${emailRegisterTemplate ? emailRegisterTemplate.name : '未绑定'}）`}
                </span>
                {tab === 'email' && (!hasEmailConnection || !emailLoginTemplate) ? null : !hasEmailConnection ? (
                  <Button size="sm" variant="outline" onClick={() => switchTab('email')}>
                    配置发件邮箱
                  </Button>
                ) : !emailLoginTemplate ? (
                  <Button size="sm" variant="outline" onClick={() => switchTab('email')}>
                    去绑定邮件模板
                  </Button>
                ) : onNavigateLoginMethods ? (
                  <Button size="sm" variant="outline" onClick={onNavigateLoginMethods}>
                    企业邮箱后缀策略 <ArrowRight size={13} />
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          {!editor && failure}{notice && <Notice tone="neutral" role="status"><CheckCircle2 aria-hidden="true" /><NoticeDescription>{notice}</NoticeDescription></Notice>}
          {tab !== 'sms' && connectionsTable()}
          {tab !== 'providers' && <>
            <section className="integration-panel"><div className="section-heading"><div><h2>投递场景</h2><p>绑定后立即在「登录方式」中变为可用状态，下次发送验证码时使用所选模板。</p></div></div>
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
                <tbody>{currentTemplates.map(t => {
                  const conn = data.connections.find(c => c.id === t.connectionId)
                  return <tr key={t.id}><td><span className="template-name"><FileText size={16} />{t.name}</span></td>
                    <td>{conn?.name ?? '待配置'}</td>
                    <td>{tab === 'sms' ? t.sign + ' / ' + t.templateCode : t.subject}</td>
                    <td>{(Object.keys(sceneNames) as Scene[]).filter(k => data.routes[k] === t.id).map(k => sceneNames[k]).join('、') || '未使用'}</td>
                    <td><div className="row-actions">
                      {tab === 'email' && conn && runTestEmail && (
                        <Button variant="ghost" size="sm" onClick={() => open({ kind: 'test-email', connection: conn, template: t })} icon={<Send size={14} />}>测试</Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => open({ kind: 'template', channel, item: t })} icon={<Pencil size={14} />}>编辑</Button>
                      <Button variant="ghost" size="sm" aria-label={'移除 ' + t.name} onClick={() => open({ kind: 'remove', section: 'templates', id: t.id, name: t.name })} icon={<Trash2 size={14} />} /></div></td>
                  </tr>
                })}{!currentTemplates.length && <tr><td colSpan={5} className="models-empty">暂无模板</td></tr>}</tbody></table></div></section>
          </>}
        </div>
      </div>
    </div>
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
  | { mode: 'ready'; data: Integrations; enterprise: EnterpriseProfile | null; loginMethods: LoginMethodSettings | null }
  | { mode: 'forbidden' | 'failed'; error: string }

function createIntegrationsRoute(api: IntegrationsApi) {
  return function IntegrationsRoute({ route, navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)
    const tab: IntegrationTab = route === 'sms' || route === 'email' ? route : 'providers'

    useEffect(() => {
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void Promise.all([
        api.integrations(abort.signal),
        api.enterprise ? api.enterprise(abort.signal).catch(() => null) : Promise.resolve(null),
        api.loginMethods(abort.signal).catch(() => null),
      ]).then(
        ([data, enterprise, loginMethods]) => {
          if (!abort.signal.aborted) setState({ mode: 'ready', data, enterprise, loginMethods })
        },
        (error) => {
          if (isRequestAborted(error, abort.signal)) return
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
          enterprise={state.enterprise}
          loginMethods={state.loginMethods}
          tab={tab}
          onTabChange={next => navigate(next)}
          onNavigateLoginMethods={() => navigate('login-methods')}
          onNavigateEnterprise={() => navigate('system-params')}
          onChange={data => setState(prev => ({
            mode: 'ready',
            data,
            enterprise: prev.mode === 'ready' ? prev.enterprise : null,
            loginMethods: prev.mode === 'ready' ? prev.loginMethods : null,
          }))}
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
      id: 'system-params',
      routes: ['system-params', 'enterprise', 'portal-branding', 'schedule-settings', 'log-settings'],
      group: '系统设置',
      label: '系统参数',
      order: 6,
      icon: () => <SlidersHorizontal aria-hidden="true" />,
      Component: createSystemParamsRoute(api),
    }), 'jx.integrations: system params page')
    ctx.effect(() => ctx['jx.pages'].register({
      id: 'system-strategy',
      routes: ['system-strategy', 'password-policy', 'login-methods'],
      group: '系统设置',
      label: '系统策略',
      order: 7,
      icon: () => <ShieldCheck aria-hidden="true" />,
      Component: createSystemStrategyRoute(api),
    }), 'jx.integrations: system strategy page')
    ctx.effect(() => ctx['jx.pages'].register({
      id: 'auth-apps',
      routes: ['auth-apps'],
      group: '系统设置',
      label: '应用接入',
      order: 7.5,
      icon: () => <AppWindow aria-hidden="true" />,
      Component: createAuthApplicationsRoute(api),
    }), 'jx.integrations: auth applications page')
    ctx.effect(() => ctx['jx.pages'].register({
      id: 'integrations',
      routes: ['providers', 'sms', 'email'],
      group: '系统设置',
      label: '消息与验证码',
      order: 8,
      icon: () => <MessageSquare aria-hidden="true" />,
      Component: createIntegrationsRoute(api),
    }), 'jx.integrations: delivery & verification page')
  },
}
