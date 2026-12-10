// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { RequestError } from '@jx/platform/contracts'
import { emptyEnterpriseProfile, IntegrationCenter, MailPreview, type EnterpriseProfile, type Integrations } from '@jx/integrations'
import { createApi } from '../src/api'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('同厂商的账号按用途区分，短信模板选择具体的账号实例，并自动带入已配置的企业简称作为默认短信签名', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches:false,addEventListener() {},removeEventListener() {} }))
  const user = userEvent.setup()
  const enterprise: EnterpriseProfile = {
    ...emptyEnterpriseProfile,
    revision: 1,
    configured: true,
    name: '奥特曼大本营',
    shortName: '奥特曼',
    contactName: '张工',
    contactPhone: '13800138000',
    contactEmail: 'admin@emergen.cn',
    portalTitle: '奥特曼 · 工作区',
  }
  const data: Integrations = { revision:4, templates:[], routes:{'sms-login':null,'email-register':null,'email-login':null}, connections:[
    {id:'a', name:'账号一', kind:'aliyun', usage:'sms', purpose:'生产', port:587},
    {id:'b', name:'账号二', kind:'aliyun', usage:'sms', purpose:'测试', port:587},
    {id:'c', name:'归档账号', kind:'aliyun', usage:'other', purpose:'归档', port:587},
  ] }
  const api = {...createApi(), integrations:vi.fn(async () => data), saveTemplate:vi.fn(async () => {})}
  render(<IntegrationCenter api={api} data={data} enterprise={enterprise} onChange={vi.fn()} onAccessError={vi.fn()} />)
  expect(screen.getByText('企业签名默认带入：【奥特曼】')).toBeTruthy()
  expect(screen.getByText('账号一')).toBeTruthy()
  await user.click(screen.getByRole('tab',{name:'短信服务'}))
  await user.click(screen.getByRole('button',{name:'添加模板'}))
  const form = within(await screen.findByRole('dialog'))
  expect((form.getByLabelText('短信签名') as HTMLInputElement).value).toBe('奥特曼')
  await user.type(form.getByLabelText('模板名称'),'登录')
  form.getByRole('combobox',{name:'短信供应商配置'}).focus()
  await user.keyboard('{ArrowDown}')
  expect(screen.queryByRole('option',{name:/归档/})).toBeNull()
  await user.click(await screen.findByRole('option',{name:'账号二 · 测试'}))
  await user.type(form.getByLabelText('已审核的模板 ID'),'SMS_TEST')
  await user.click(form.getByRole('button',{name:'保存模板'}))
  expect(api.saveTemplate).toHaveBeenCalledWith(expect.objectContaining({connectionId:'b', sign:'奥特曼', tokenParameter:'code', templateCode:'SMS_TEST'}),4)
})

test('邮件预览替换示例变量，隔离外部内容和事件处理器', () => {
  render(<MailPreview subject="欢迎 {{ .Email }}" html={'<b>{{ .Token }}</b><img src="https://example.test/tracker"><a onclick="evil()">操作</a><meta http-equiv="refresh" content="0;url=https://example.test">'} />)
  expect(screen.getByText('欢迎 reader@example.com')).toBeTruthy()
  const iframe = screen.getByTitle('邮件正文预览')
  expect(iframe.getAttribute('sandbox')).toBe('')
  const doc = iframe.getAttribute('srcdoc')!
  expect(doc).toContain('<b>482619</b>')
  expect(doc).not.toMatch(/tracker|onclick|http-equiv="refresh"/)
})

test('添加邮箱服务支持常见邮箱预设快速填充并保留自定义配置名称', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const user = userEvent.setup()
  const data: Integrations = { revision: 2, templates: [], routes: { 'sms-login': null, 'email-register': null, 'email-login': null }, connections: [] }
  const saveConnection = vi.fn(async () => {})
  const api = { ...createApi(), integrations: vi.fn(async () => data), saveConnection }
  render(<IntegrationCenter api={api} data={data} onChange={vi.fn()} onAccessError={vi.fn()} />)

  await user.click(screen.getByRole('tab', { name: '邮件服务' }))
  await user.click(screen.getByRole('button', { name: '添加邮箱服务' }))
  const form = within(await screen.findByRole('dialog'))

  await user.click(form.getByRole('button', { name: 'Outlook' }))
  expect((form.getByLabelText('配置名称') as HTMLInputElement).value).toBe('Outlook 邮箱')
  expect((form.getByLabelText('SMTP 主机') as HTMLInputElement).value).toBe('smtp-mail.outlook.com')
  expect((form.getByLabelText('端口') as HTMLInputElement).value).toBe('587')
  expect(form.getByRole('button', { name: 'Outlook' }).getAttribute('aria-pressed')).toBe('true')
  expect(form.getByText(/smtp\.office365\.com/)).toBeTruthy()

  await user.click(form.getByRole('button', { name: '谷歌邮箱' }))
  expect((form.getByLabelText('配置名称') as HTMLInputElement).value).toBe('谷歌邮箱 (Gmail)')
  expect((form.getByLabelText('SMTP 主机') as HTMLInputElement).value).toBe('smtp.gmail.com')
  expect((form.getByLabelText('端口') as HTMLInputElement).value).toBe('465')

  const nameInput = form.getByLabelText('配置名称') as HTMLInputElement
  await user.clear(nameInput)
  await user.type(nameInput, '我的通知邮箱')
  await user.click(form.getByRole('button', { name: '163 邮箱' }))
  expect(nameInput.value).toBe('我的通知邮箱')
  expect((form.getByLabelText('SMTP 主机') as HTMLInputElement).value).toBe('smtp.163.com')
  expect((form.getByLabelText('端口') as HTMLInputElement).value).toBe('465')

  await user.type(form.getByLabelText('发件人'), '匠心工业智能体平台')
  await user.type(form.getByLabelText('SMTP 用户名'), 'iclaw@emergen.cn')
  await user.click(form.getByRole('button', { name: /切换为网易企业邮/ }))
  expect((form.getByLabelText('SMTP 主机') as HTMLInputElement).value).toBe('smtp.qiye.163.com')
  await user.type(form.getByLabelText('SMTP 密码或授权码'), '  auth-code-123  ')
  await user.click(form.getByRole('button', { name: '保存配置' }))

  expect(saveConnection).toHaveBeenCalledWith(
    expect.objectContaining({
      name: '我的通知邮箱',
      kind: 'smtp',
      usage: 'email',
      host: 'smtp.qiye.163.com',
      port: 465,
      security: 'SslOnConnect',
      sender: '匠心工业智能体平台 <iclaw@emergen.cn>',
      username: 'iclaw@emergen.cn',
    }),
    2,
    undefined,
    'auth-code-123',
  )
})

test('邮件模板默认提供绿底品牌卡片预设，并支持发件邮箱与模板测试发送', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const user = userEvent.setup()
  const enterprise: EnterpriseProfile = {
    ...emptyEnterpriseProfile,
    revision: 1,
    configured: true,
    name: 'Infini Tech',
    shortName: 'Infini',
    contactName: '李工',
    contactPhone: '13900139000',
    contactEmail: 'support@infini.test',
    portalTitle: 'Infini 工作台',
  }
  const conn = {
    id: '11111111-1111-1111-1111-111111111111',
    name: '163 邮箱',
    kind: 'smtp' as const,
    usage: 'email' as const,
    purpose: '验证码',
    host: 'smtp.163.com',
    port: 465,
    security: 'SslOnConnect',
    sender: 'Infini <bot@163.com>',
    username: 'bot@163.com',
  }
  const data: Integrations = {
    revision: 3,
    connections: [conn],
    templates: [],
    routes: { 'sms-login': null, 'email-register': null, 'email-login': null },
  }
  const testEmail = vi.fn(async () => ({ ok: true, code: '655726' }))
  const saveTemplate = vi.fn(async () => {})
  const api = { ...createApi(), integrations: vi.fn(async () => data), testEmail, saveTemplate }
  render(<IntegrationCenter api={api} data={data} enterprise={enterprise} onChange={vi.fn()} onAccessError={vi.fn()} />)

  await user.click(screen.getByRole('tab', { name: '邮件服务' }))

  // 1. 测试已保存的发件邮箱
  await user.click(screen.getByRole('button', { name: '测试' }))
  const testModal = within(await screen.findByRole('dialog'))
  expect((testModal.getByLabelText('收件人邮箱') as HTMLInputElement).value).toBe('support@infini.test')
  await user.click(testModal.getByRole('button', { name: '发送测试邮件' }))
  expect(testEmail).toHaveBeenCalledWith({
    recipient: 'support@infini.test',
    connectionId: conn.id,
    templateId: undefined,
  })
  expect(await testModal.findByText(/655726/)).toBeTruthy()
  testEmail.mockRejectedValueOnce(new RequestError(404))
  await user.click(testModal.getByRole('button', { name: '发送测试邮件' }))
  expect(await testModal.findByText(/尚未加载邮件测试发送接口/)).toBeTruthy()
  await user.click(testModal.getAllByRole('button', { name: '关闭' }).at(-1)!)

  // 2. 添加邮件模板：默认绿底品牌卡片预览 + 草稿测试发送 + 切换预设
  await user.click(screen.getByRole('button', { name: '添加模板' }))
  const drawer = within(await screen.findByRole('dialog'))
  expect(drawer.getByRole('button', { name: '绿底品牌卡片' }).getAttribute('aria-pressed')).toBe('true')
  const previewFrame = drawer.getByTitle('邮件正文预览')
  const previewDoc = previewFrame.getAttribute('srcdoc')!
  expect(previewDoc).toContain('#4AC866')
  expect(previewDoc).toContain('您好！')
  expect(previewDoc).toContain('482619')
  expect(previewDoc).toContain('Infini')

  await user.click(drawer.getByRole('button', { name: '发送测试邮件' }))
  expect(testEmail).toHaveBeenLastCalledWith(expect.objectContaining({
    recipient: 'support@infini.test',
    connectionId: conn.id,
    subject: 'Infini验证码',
    html: expect.stringContaining('#4AC866'),
  }))

  await user.click(drawer.getByRole('button', { name: '蓝底商务卡片' }))
  expect(drawer.getByTitle('邮件正文预览').getAttribute('srcdoc')).toContain('#2563EB')

  await user.type(drawer.getByLabelText('模板名称'), '品牌验证码模板')
  await user.click(drawer.getByRole('button', { name: '保存模板' }))
  expect(saveTemplate).toHaveBeenCalledWith(expect.objectContaining({
    name: '品牌验证码模板',
    channel: 'email',
    connectionId: conn.id,
    html: expect.stringContaining('{{ .Token }}'),
  }), 3)
})
