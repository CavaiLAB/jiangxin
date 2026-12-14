import { isRequestAborted } from '@jx/platform/contracts'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer, FormInput, PasswordInput } from '@jx/ui-kit'
import { Building2, Check, Clipboard, KeyRound, LockKeyhole, RotateCcw, X } from 'lucide-react'
import { loginUrl, type Session } from './api'
import { createIdentityApi, IdentityApiError } from '../../auth/src/lib/api'
import { backgrounds, colors, defaults, layouts, schemes, tabStyles, type Appearance, type BooleanPreference } from './appearance'
import { formatDate, Segments, SelectBox } from './pages/workbench'
import { useNotifications } from './notifications'

const sections = [{ id: 'appearance', label: '外观' }, { id: 'layout', label: '布局与标签栏' }, { id: 'general', label: '动画与通用' }] as const
type Section = typeof sections[number]['id']
type Update = (patch: Partial<Appearance>) => void

function PreferencesFields({ section, value, update }: { section: Section; value: Appearance; update: Update }) {
  function toggle(key: BooleanPreference, name: string) {
    return <label key={key} className="jx-pref-row"><span>{name}</span>
      <input type="checkbox" role="switch" checked={value[key]} onChange={e => update({ [key]: e.target.checked })} />
    </label>
  }
  function select<K extends keyof Appearance>(key: K, name: string, choices: readonly { id: Appearance[K]; label: string }[]) {
    return <div className="jx-pref-row"><span>{name}</span><div className="jx-pref-choice">
      <SelectBox ariaLabel={name} compact value={String(value[key])}
        items={choices.map(choice => ({ id: String(choice.id), name: choice.label }))}
        change={id => update({ [key]: id })} />
    </div></div>
  }
  function choices<K extends keyof Appearance>(key: K, name: string, options: readonly { id: Appearance[K]; label: string }[]) {
    return <div className="jx-pref-field"><h3>{name}</h3>
      <Segments label={name} options={options.map(option => ({ id: String(option.id), label: option.label }))}
        value={String(value[key])} change={id => update({ [key]: id })} />
    </div>
  }
  function number(key: 'sidebarWidth' | 'maxTabs', name: string, min: number, max: number, step: number) {
    return <label className="jx-pref-row"><span>{name}</span><input type="range" min={min} max={max} step={step} value={value[key]}
      onChange={e => update({ [key]: e.target.valueAsNumber })} /><output>{key === 'maxTabs' ? value[key] || '不限' : value[key] + ' px'}</output></label>
  }
  if (section === 'appearance') return <div className="jx-pref-fields">
    {choices('scheme', '颜色模式', schemes.map(({ value: id, name: label }) => ({ id, label })))}
    <div className="jx-pref-field"><h3>系统背景</h3>
      <div className="jx-bg-choices" role="group" aria-label="系统背景">{backgrounds.map(option => <button key={option.id} type="button" data-bg={option.id}
        aria-pressed={value.background === option.id} onClick={() => update({ background: option.id })}><span />{option.label}</button>)}</div>
    </div>
    <div className="jx-pref-field"><h3>主题色</h3>
      <div className="jx-color-swatches">{colors.map(([name, color]) => <button key={color} type="button" aria-label={name} title={name}
        aria-pressed={value.color.toLowerCase() === color} style={{ backgroundColor: color }} onClick={() => update({ color })}>
        {value.color.toLowerCase() === color && <Check size={16} />}
      </button>)}<label>自定义颜色<input type="color" value={value.color} onChange={e => update({ color: e.target.value })} /></label></div>
    </div>
    {choices('radius', '圆角', (['0', '0.25', '0.5', '0.75', '1'] as const).map(id => ({ id, label: id + ' rem' })))}
    {toggle('semiDarkSidebar', '半深色侧栏')}{toggle('semiDarkHeader', '半深色顶栏')}
    {toggle('colorWeak', '色弱模式')}{toggle('colorGray', '灰色模式')}
  </div>
  if (section === 'layout') return <div className="jx-pref-fields">
    <div className="jx-pref-field"><h3>导航布局</h3>
      <div className="jx-layout-choices" role="group" aria-label="导航布局">{layouts.map(option => <button key={option.id} type="button" data-sample={option.id}
        aria-pressed={value.layout === option.id} onClick={() => update({ layout: option.id })}><span><i /><i /><i /></span>{option.label}</button>)}</div>
    </div>
    {choices('contentWidth', '内容宽度', [{ id: 'wide', label: '流式' }, { id: 'compact', label: '定宽' }])}
    {choices('navStyle', '导航风格', [{ id: 'rounded', label: '圆润' }, { id: 'plain', label: '朴素' }])}
    {toggle('accordion', '手风琴菜单')}{toggle('sidebarVisible', '显示侧栏')}{toggle('collapsed', '收起侧栏')}
    {toggle('hoverExpand', '悬停展开侧栏')}{toggle('collapsedTitle', '折叠时显示标题')}{number('sidebarWidth', '侧栏宽度', 160, 320, 4)}
    {toggle('headerVisible', '显示顶栏')}{select('headerAlign', '顶栏菜单对齐', [{ id: 'start', label: '靠左' }, { id: 'center', label: '居中' }, { id: 'end', label: '靠右' }])}
    {toggle('breadcrumb', '显示面包屑')}{toggle('breadcrumbBg', '面包屑底色')}{toggle('footer', '显示页脚')}
    <div className="jx-pref-field"><h3>Tab页签</h3>
      <Segments label="页签样式" options={tabStyles} value={value.tabStyle} change={tabStyle => update({ tabStyle })} />
    </div>
    {toggle('tabsVisible', '显示页签栏')}{toggle('tabsIcon', '页签图标')}{toggle('tabsMore', '显示更多按钮')}{toggle('tabsMaximize', '显示最大化按钮')}
    {toggle('tabsPersist', '记住打开的页签')}{toggle('tabsDraggable', '拖动排序')}{toggle('tabsWheel', '滚轮横向滚动')}
    {toggle('tabsMiddleClick', '中键关闭')}{toggle('keepAlive', '保留页签内容')}{number('maxTabs', '最多打开页签', 0, 30, 1)}
  </div>
  return <div className="jx-pref-fields">
    {toggle('progress', '顶部过渡进度条')}{toggle('transitionLoading', '页面加载提示')}{toggle('animationEnabled', '启用页面动画')}
    {select('animation', '页面动画', [{ id: 'fade', label: '淡入' }, { id: 'fade-slide', label: '横向滑入' }, { id: 'fade-up', label: '向上滑入' }, { id: 'fade-down', label: '向下滑入' }])}
    <div className="jx-pref-field"><h3>顶栏工具</h3></div>
    {toggle('widgetSearch', '全局搜索（⌘K）')}{toggle('widgetTheme', '颜色模式切换')}{toggle('widgetLanguage', '语言切换')}
    {toggle('widgetFullscreen', '浏览器全屏')}{toggle('widgetBell', '通知铃铛')}{toggle('widgetLock', '锁屏（⌥L）')}
    {toggle('widgetSidebar', '侧栏切换')}{toggle('widgetRefresh', '刷新当前页')}
    {select('prefPosition', '偏好设置入口', [{ id: 'auto', label: '自动' }, { id: 'header', label: '顶栏' }, { id: 'fixed', label: '固定在右侧' }])}
    {toggle('dynamicTitle', '动态页面标题')}{toggle('watermark', '全局安全水印')}
  </div>
}

export function PreferencesDrawer({ open, close, value, update }: { open: boolean; close(): void; value: Appearance; update: Update }) {
  const [feedback, setFeedback] = useState('')
  async function copyConfig() {
    try { await navigator.clipboard.writeText(JSON.stringify(value, null, 2)); setFeedback('已复制偏好设置') }
    catch { setFeedback('复制失败，请检查浏览器的剪贴板权限。') }
  }
  return <Drawer open={open} onClose={() => { setFeedback(''); close() }} title="偏好设置" closeLabel="关闭偏好设置" width="min(470px, 96vw)"
    footer={<><Button variant="outline" icon={<RotateCcw size={15} />} onClick={() => { update(defaults); setFeedback('已恢复默认设置') }}>恢复默认</Button>
      <Button variant="outline" icon={<Clipboard size={15} />} onClick={() => void copyConfig()}>复制 JSON 配置</Button></>}>
    <PreferencesPanel value={value} update={update} />
    {feedback && <p role="status">{feedback}</p>}
  </Drawer>
}

function PreferencesPanel({ value, update }: { value: Appearance; update: Update }) {
  const [section, setSection] = useState<Section>('appearance')
  return <div className="jx-pref-drawer">
    <div className="jx-pref-heading">
      <Segments label="偏好设置分类" options={sections} value={section} change={setSection} />
      <p>更改即时生效，并保存在当前浏览器中。</p>
    </div>
    <PreferencesFields section={section} value={value} update={update} />
  </div>
}

function PasswordChange({ session, cancel }: { session: Session; cancel(): void }) {
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)
  useEffect(() => () => active.current?.abort(), [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || active.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const current = String(fields.get('current') ?? '')
    const next = String(fields.get('next') ?? '')
    if (next !== fields.get('confirm')) { setError('两次输入的新密码不一致。'); return }
    if (next === current) { setError('新密码不能与当前密码相同。'); return }
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      await createIdentityApi().changeOwnPassword({
        subject: session.subject, membershipId: session.membershipId, identifier: String(fields.get('identifier') ?? '').trim(), current, next,
      }, controller.signal)
      if (!controller.signal.aborted) { form.reset(); setChanged(true) }
    } catch (err) {
      if (isRequestAborted(err, controller.signal)) return
      const code = err instanceof IdentityApiError ? err.code : null
      setError(code === 'ACCOUNT_CHANGED' ? '当前账号与验证身份不一致，请核对登录账号。'
        : code === 'PASSWORD_POLICY_VIOLATION' ? '新密码未满足当前工作空间的密码策略。'
        : code === 'LOGIN_REQUIRED' ? '请先在登录页完成首次修改密码。'
        : err instanceof IdentityApiError && err.status === 429 ? '操作过于频繁，请稍后再试。'
        : err instanceof IdentityApiError && err.status < 500 ? '无法验证身份，请核对登录账号和当前密码。'
        : '无法连接身份服务，请稍后再试。')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  if (changed) return <div role="status">密码已修改，原有会话已失效。<a href={loginUrl}>使用新密码重新登录</a></div>
  return <form className="jx-account-password" onSubmit={submit}>
    <h3>修改密码</h3><p>修改成功后，所有设备都需要重新登录。</p>
    <label>登录账号<FormInput name="identifier" autoComplete="username" placeholder="用户名或登录邮箱" required disabled={busy} /></label>
    <label>当前密码<PasswordInput name="current" aria-label="当前密码" autoComplete="current-password" showLabel="显示当前密码" required disabled={busy} /></label>
    <label>新密码<PasswordInput name="next" aria-label="新密码" autoComplete="new-password" showLabel="显示新密码" required disabled={busy} /></label>
    <label>确认新密码<PasswordInput name="confirm" aria-label="确认新密码" autoComplete="new-password" showLabel="显示确认密码" required disabled={busy} /></label>
    {error && <p role="alert">{error}</p>}
    <div className="jx-tools"><Button type="button" variant="outline" onClick={cancel} disabled={busy}>取消</Button>
      <Button type="submit" variant="primary" disabled={busy}>{busy ? '正在验证…' : '确认修改'}</Button></div>
  </form>
}

const allProfileSections = ['个人资料', '账号安全', '偏好设置', '保险库', '我的身份', '我的组织', '消息接收', '登录日志'] as const
export type ProfileSection = typeof allProfileSections[number]
export function ProfilePreferences({ initial, value, session, workspace, close, update, lock, switchWorkspace, openLogs, openMessages, vaultSlot }: {
  initial: ProfileSection; value: Appearance; session: Session; workspace: string; close(): void; update: Update
  lock(): void; switchWorkspace(): void; openLogs(): void; openMessages(): void; vaultSlot?: ReactNode
}) {
  const visibleProfileSections = vaultSlot ? allProfileSections : allProfileSections.filter(item => item !== '保险库')
  const [section, setSection] = useState<ProfileSection>(initial === '保险库' && !vaultSlot ? '个人资料' : initial)
  const [changing, setChanging] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')
  async function copyId() {
    try { await navigator.clipboard.writeText(session.subject); setCopyMessage('账号 ID 已复制') }
    catch { setCopyMessage('请选中账号 ID 手动复制。') }
  }
  const feed = useNotifications()
  const name = session.displayName || session.subject
  const summary: Partial<Record<ProfileSection, ReactNode>> = {
    个人资料: <>
      <div className="jx-profile-overview">
        <span className="console-avatar" data-initial={Array.from(name)[0]} aria-hidden />
        <div><h3>{name}</h3><p>{session.membershipId ? '工作空间成员' : '平台身份'} · {workspace}</p></div>
      </div>
      <dl><dt>用户名</dt><dd>{name}</dd><dt>账号 ID</dt><dd className="jx-profile-id"><span>{session.subject}</span>
        <Button size="sm" variant="outline" aria-label="复制账号 ID" onClick={() => void copyId()} icon={<Clipboard size={14} />}>复制</Button>
        {copyMessage && <small role="status">{copyMessage}</small>}</dd>
        <dt>当前身份</dt><dd>{session.membershipId ? '工作空间成员' : '平台身份'}</dd><dt>工作空间</dt><dd>{workspace}</dd>
      </dl></>,
    账号安全: changing ? <PasswordChange session={session} cancel={() => setChanging(false)} /> :
      <div className="jx-profile-security">{[
        { title: '修改密码', text: '验证当前身份后更新登录密码。', Icon: KeyRound, run: () => setChanging(true) },
        { title: '锁定工作区', text: '暂时离开时使用锁屏码保护当前页面。', Icon: LockKeyhole, run: lock },
        { title: '切换工作空间', text: '在可用的企业或平台身份之间切换。', Icon: Building2, run: switchWorkspace },
      ].map(({ title, text, Icon, run }) => <div key={title}><Icon size={20} aria-hidden />
        <div><strong>{title}</strong><p>{text}</p></div><Button variant="outline" onClick={run}>{title}</Button></div>)}</div>,
    我的身份: <dl><dt>当前身份</dt><dd>{workspace}</dd>{session.membershipId && <><dt>成员标识</dt><dd>{session.membershipId}</dd></>}</dl>,
    我的组织: <dl><dt>当前工作空间</dt><dd>{workspace}</dd></dl>,
    消息接收: <><p>{feed?.data.unreadCount ?? 0} 条未读消息</p><Button variant="outline" onClick={openMessages}>查看消息</Button>
      <ul>{(feed?.data.items ?? []).slice(0, 3).map(item => <li key={item.id}>{item.title} · {formatDate(item.createdAt)}</li>)}</ul></>,
    登录日志: <Button variant="outline" onClick={openLogs}>打开登录日志</Button>,
  }
  return <Modal open headless title={`个人中心 · ${section}`} onClose={close} className="jx-profile-modal">
    <div className="jx-profile-frame">
      <aside aria-label="个人中心导航"><div className="jx-profile-user"><span className="console-avatar" data-initial={Array.from(name)[0]} aria-hidden /><strong>{name}</strong></div>
        {visibleProfileSections.map(item => <button key={item} type="button" aria-current={item === section ? 'page' : undefined} onClick={() => { setSection(item); setChanging(false); setCopyMessage('') }}>{item}</button>)}
      </aside>
      <section><header><h2>个人中心 · {section}</h2>
        <Button variant="ghost" aria-label="关闭" title="关闭" icon={<X size={18} />} onClick={close} />
      </header>
        <div className="jx-profile-scroll" key={section}>
          {section === '偏好设置' ? (
            <section className="jx-profile-section">
              <PreferencesPanel value={value} update={update} />
            </section>
          ) : section === '保险库' && vaultSlot ? (
            <section className="jx-profile-section">
              {vaultSlot}
            </section>
          ) : <section className="jx-profile-section">{summary[section]}</section>}
        </div>
      </section>
    </div>
  </Modal>
}
