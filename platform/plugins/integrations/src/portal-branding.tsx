import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import {
  ArrowRight, Boxes, Building2, CheckCircle2, CircleAlert, ImagePlus, KeyRound,
  Laptop, LayoutDashboard, Mail, Monitor, QrCode, RefreshCw, Smartphone, Trash2,
} from 'lucide-react'
import { Button, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { isRequestAborted, defaultWebLoginMethod, RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Field, FieldDescription, FieldError, FieldLabel, FormInput, Notice, NoticeDescription, Spinner } from '@jx/ui-kit'
import {
  emptyEnterpriseProfile, ENTERPRISE_UPDATED_EVENT, enterpriseError, EnterpriseLogoCanvas,
  MAX_LOGO_BYTES, toEnterpriseDraft, toEnterpriseInput, type EnterpriseDraft,
} from './enterprise-info.tsx'
import { loginMethodNames, type EnterpriseProfile, type IntegrationsApi, type LoginMethodId, type LoginMethodSettings } from './integration-types.ts'

type PreviewScene = 'desktop-login' | 'admin-login' | 'admin-shell'
type ActiveSpot = 'logo' | 'title' | 'welcome' | null

const clsx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ')

function SpotBadge({ num, active }: { num: '①' | '②' | '③'; active?: boolean }) {
  return <span className={clsx('brand-spot-badge', active && 'is-active')} aria-hidden="true">{num}</span>
}

function activeMethodsFor(settings: LoginMethodSettings | null, surface: 'web' | 'desktop'): LoginMethodId[] {
  if (!settings) return surface === 'desktop' ? ['wechat', 'email', 'sms', 'sso'] : ['password', 'sms', 'wechat', 'email']
  const list = settings.methods.filter(m => m[surface] && m.available).map(m => m.id)
  if (list.length === 0) return ['password']
  if (surface === 'web') {
    const preferred = defaultWebLoginMethod(list)
    return preferred ? [preferred, ...list.filter(id => id !== preferred)] : list
  }
  return list
}

export function PortalBrandingSettings({
  api,
  data,
  loginMethods = null,
  embedded = false,
  onChange,
  onAccessError,
  onNavigateEnterprise,
  onNavigateLoginMethods,
}: {
  api: IntegrationsApi
  data: EnterpriseProfile
  loginMethods?: LoginMethodSettings | null
  embedded?: boolean
  onChange(next: EnterpriseProfile): void
  onAccessError(e: unknown): void
  onNavigateEnterprise?(): void
  onNavigateLoginMethods?(): void
}) {
  const [draft, setDraft] = useState<EnterpriseDraft>(() => toEnterpriseDraft(data))
  const [revision, setRevision] = useState(data.revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState<{ logoDataUrl?: string; portalTitle?: string; welcomeMessage?: string }>({})
  const [scene, setScene] = useState<PreviewScene>('desktop-login')
  const [activeSpot, setActiveSpot] = useState<ActiveSpot>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const welcomeId = useId()

  if (revision !== data.revision) {
    setRevision(data.revision)
    setDraft(toEnterpriseDraft(data))
    setInvalid({})
  }

  const baseProfileReady = Boolean(
    data.name.trim().length >= 2 &&
    data.shortName.trim().length >= 1 &&
    data.contactName.trim() &&
    data.contactPhone.trim() &&
    data.contactEmail.trim(),
  )

  const saved = JSON.stringify(toEnterpriseInput(toEnterpriseDraft(data), 0))
  const dirty = JSON.stringify(toEnterpriseInput(draft, 0)) !== saved

  function update<K extends 'logoDataUrl' | 'portalTitle' | 'welcomeMessage'>(key: K, value: EnterpriseDraft[K]) {
    setDraft(prev => ({ ...prev, [key]: value }))
    if (key in invalid) setInvalid(prev => ({ ...prev, [key]: undefined }))
  }

  function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setInvalid(prev => ({ ...prev, logoDataUrl: '仅支持 PNG、JPEG 或 WEBP 格式图片。' }))
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setInvalid(prev => ({ ...prev, logoDataUrl: '图片大小不能超过 256 KB。' }))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        update('logoDataUrl', reader.result)
        setActiveSpot('logo')
      }
    }
    reader.readAsDataURL(file)
  }

  function validate(): boolean {
    const next: { logoDataUrl?: string; portalTitle?: string; welcomeMessage?: string } = {}
    const portalTitle = draft.portalTitle.trim()
    if (!portalTitle || portalTitle.length > 80) {
      next.portalTitle = '请填写客户端与登录页展示名称（1–80 个字符）。'
    }
    if (draft.welcomeMessage.trim().length > 200) {
      next.welcomeMessage = '欢迎语最多 200 个字符。'
    }
    setInvalid(next)
    return Object.keys(next).length === 0
  }

  async function reload() {
    if (busy || !api.enterprise) return
    setBusy(true); setError(''); setNotice('')
    try {
      const fresh = await api.enterprise()
      onChange(fresh)
      window.dispatchEvent(new CustomEvent(ENTERPRISE_UPDATED_EVENT, { detail: fresh }))
    } catch (e) {
      onAccessError(e)
      setError(enterpriseError(e))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (busy || !api.saveEnterprise || !api.enterprise) return
    setError(''); setNotice('')
    if (!baseProfileReady) {
      setError('请先在「企业信息」中填写并保存企业全称、简称与管理员联系人，再发布门户品牌展示。')
      return
    }
    if (!validate()) return
    setBusy(true)
    try {
      await api.saveEnterprise(toEnterpriseInput(draft, data.revision))
      const fresh = await api.enterprise()
      setNotice('门户与品牌展示已保存，客户端登录窗口与管理端登录页已同步更新。')
      onChange(fresh)
      window.dispatchEvent(new CustomEvent(ENTERPRISE_UPDATED_EVENT, { detail: fresh }))
    } catch (e) {
      onAccessError(e)
      setError(enterpriseError(e))
    } finally {
      setBusy(false)
    }
  }

  function discard() {
    setDraft(toEnterpriseDraft(data))
    setInvalid({})
    setError('')
    setNotice('')
  }

  const conflict = error === enterpriseError(new RequestError(409, '#/revision'))
  const previewShort = draft.shortName.trim() || '华辰智造'
  const previewFullName = draft.name.trim() || '华辰精密制造股份有限公司'
  const previewInitial = Array.from(previewShort)[0]?.toUpperCase() ?? '企'
  const previewTitle = draft.portalTitle.trim() || `${previewShort} · 匠心工作区`
  const previewCode = draft.code.trim().toLowerCase()
  const previewDesktopWelcome = draft.welcomeMessage.trim() || '登录企业账号，进入你的智能体工作空间。'
  const previewAdminWelcome = draft.welcomeMessage.trim() || '登录企业管理控制台，管理模型、插件与身份策略。'

  const desktopMethods = activeMethodsFor(loginMethods, 'desktop')
  const webMethods = activeMethodsFor(loginMethods, 'web')
  const primaryDesktop = desktopMethods[0] ?? 'wechat'
  const otherDesktop = desktopMethods.slice(1)

  const content = (
    <>
      {!embedded && (
        <header className="model-heading">
          <div>
            <div className="heading-with-tag">
              <h1>门户与品牌</h1>
              <Tag tone={data.configured ? 'success' : 'warning'}>{data.configured ? '已生效' : '预览模式'}</Tag>
            </div>
            <p>左侧设置企业标志、门户标题与欢迎语，右侧实时查看客户端登录窗、管理端双栏登录页及管理后台侧栏的真实效果图。</p>
          </div>
          <div className="row-actions">
            {onNavigateEnterprise && (
              <Button variant="outline" disabled={busy} onClick={onNavigateEnterprise} icon={<Building2 size={14} />}>
                基础参数
              </Button>
            )}
            {onNavigateLoginMethods && (
              <Button variant="outline" disabled={busy} onClick={onNavigateLoginMethods} icon={<ArrowRight size={14} />}>
                配置登录方式
              </Button>
            )}
            <Button variant="outline" disabled={busy} onClick={() => void reload()} icon={<RefreshCw size={14} />}>刷新</Button>
          </div>
        </header>
      )}

      {!baseProfileReady && (
        <Notice tone="neutral" role="status">
          <Building2 aria-hidden="true" />
          <NoticeDescription>
            尚未完成企业基础资料登记：你可先在下方实时体验修改效果图，首次发布前请先完成企业全称、简称与运维联系人设置。
            {onNavigateEnterprise && (
              <> <Button size="sm" variant="outline" onClick={onNavigateEnterprise}>去完善企业信息</Button></>
            )}
          </NoticeDescription>
        </Notice>
      )}

      {error && (
        <Notice tone="danger" role="alert">
          <CircleAlert aria-hidden="true" />
          <NoticeDescription>
            {error}
            {conflict && <> <Button size="sm" variant="outline" disabled={busy} onClick={() => void reload()}>刷新最新信息</Button></>}
          </NoticeDescription>
        </Notice>
      )}
      {notice && (
        <Notice tone="neutral" role="status">
          <CheckCircle2 aria-hidden="true" />
          <NoticeDescription>{notice}</NoticeDescription>
        </Notice>
      )}

      <div className="portal-branding-workbench">
        <div className="portal-branding-settings">
          <section className="integration-panel">
            <div className="section-heading">
              <div>
                <h2>品牌视觉与文案设置</h2>
                <p>编号 ① ② ③ 与右侧效果图中的高亮区域一一对应，点击输入框可高亮预览对应修改位置。</p>
              </div>
            </div>

            <div className="settings-body">
              <div
                className={clsx('enterprise-logo-row portal-setting-card', activeSpot === 'logo' && 'is-focused')}
                onMouseEnter={() => setActiveSpot('logo')}
                onMouseLeave={() => setActiveSpot(prev => (prev === 'logo' ? null : prev))}
              >
                <div className="enterprise-logo-box" aria-hidden="true">
                  <EnterpriseLogoCanvas dataUrl={draft.logoDataUrl} fallbackText={previewInitial} />
                </div>
                <div className="enterprise-logo-meta">
                  <div className="portal-field-label-line">
                    <SpotBadge num="①" active={activeSpot === 'logo'} />
                    <strong>企业标志（Logo）</strong>
                  </div>
                  <p>展示在客户端登录窗顶部、管理端登录页左上角及控制台侧栏左上角（PNG / JPEG / WEBP，≤ 256 KB）。</p>
                  <div className="row-actions enterprise-logo-actions">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="jx-sr-only"
                      aria-label="上传门户企业标志图片"
                      onChange={handleLogoChange}
                      disabled={busy}
                    />
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()} icon={<ImagePlus size={14} />}>
                      上传标志
                    </Button>
                    {draft.logoDataUrl && (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => update('logoDataUrl', null)} icon={<Trash2 size={14} />}>
                        移除标志
                      </Button>
                    )}
                  </div>
                  {invalid.logoDataUrl && <p className="enterprise-inline-error" role="alert">{invalid.logoDataUrl}</p>}
                </div>
              </div>

              <div
                className={clsx('portal-setting-card', activeSpot === 'title' && 'is-focused')}
                onMouseEnter={() => setActiveSpot('title')}
                onMouseLeave={() => setActiveSpot(prev => (prev === 'title' ? null : prev))}
              >
                <Field data-invalid={invalid.portalTitle ? true : undefined}>
                  <FieldLabel htmlFor={titleId}>
                    <span className="portal-field-label-line">
                      <SpotBadge num="②" active={activeSpot === 'title'} />
                      <span>客户端与登录页展示名称<span className="jx-req-star"> *</span></span>
                    </span>
                  </FieldLabel>
                  <FormInput
                    id={titleId}
                    value={draft.portalTitle}
                    disabled={busy}
                    maxLength={80}
                    placeholder={`${previewShort} · 匠心工作区`}
                    aria-invalid={invalid.portalTitle ? true : undefined}
                    onFocus={() => setActiveSpot('title')}
                    onBlur={() => setActiveSpot(prev => (prev === 'title' ? null : prev))}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => update('portalTitle', e.target.value)}
                  />
                  <FieldDescription>对应效果图 ②：客户端登录弹窗主标题、管理端双栏登录页左上角品牌标题。</FieldDescription>
                  <FieldError>{invalid.portalTitle}</FieldError>
                </Field>
              </div>

              <div
                className={clsx('portal-setting-card', activeSpot === 'welcome' && 'is-focused')}
                onMouseEnter={() => setActiveSpot('welcome')}
                onMouseLeave={() => setActiveSpot(prev => (prev === 'welcome' ? null : prev))}
              >
                <Field data-invalid={invalid.welcomeMessage ? true : undefined}>
                  <FieldLabel htmlFor={welcomeId}>
                    <span className="portal-field-label-line">
                      <SpotBadge num="③" active={activeSpot === 'welcome'} />
                      <span>登录与工作区欢迎语</span>
                    </span>
                  </FieldLabel>
                  <textarea
                    id={welcomeId}
                    className="enterprise-textarea"
                    rows={3}
                    maxLength={200}
                    disabled={busy}
                    value={draft.welcomeMessage}
                    placeholder="例如：请使用公司统一账号或企业邮箱登录智能体工作空间。"
                    onFocus={() => setActiveSpot('welcome')}
                    onBlur={() => setActiveSpot(prev => (prev === 'welcome' ? null : prev))}
                    onChange={e => update('welcomeMessage', e.target.value)}
                  />
                  <FieldDescription>对应效果图 ③：客户端登录卡片顶部引导语、管理端右侧登录面板副标题（留空使用标准文案）。</FieldDescription>
                  <FieldError>{invalid.welcomeMessage}</FieldError>
                </Field>
              </div>

              <div className="portal-linked-summary">
                <div>
                  <strong>当前关联的登录渠道与协议状态</strong>
                  <p>
                    客户端已开：{desktopMethods.map(id => loginMethodNames[id]).join('、')}；
                    管理端已开：{webMethods.map(id => loginMethodNames[id]).join('、')}。
                  </p>
                </div>
                {onNavigateLoginMethods && (
                  <Button size="sm" variant="ghost" onClick={onNavigateLoginMethods}>
                    调整渠道与协议 <ArrowRight size={13} />
                  </Button>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="portal-branding-stage" aria-label="客户端与管理端页面效果图">
          <section className="integration-panel portal-stage-panel">
            <div className="portal-stage-header">
              <div>
                <h2>页面真实效果图预览</h2>
                <p>切换查看本次修改在员工桌面客户端、管理端登录页与控制台外壳中的实际呈现位置。</p>
              </div>
              <SegmentedTabs
                size="sm"
                label="效果图页面切换"
                value={scene}
                onChange={setScene}
                items={[
                  {
                    value: 'desktop-login',
                    label: <span className="tab-inline"><Laptop size={14} aria-hidden="true" />客户端登录窗口</span>,
                    id: 'pb-tab-desktop',
                    panelId: 'pb-stage-body',
                  },
                  {
                    value: 'admin-login',
                    label: <span className="tab-inline"><Monitor size={14} aria-hidden="true" />管理端登录页</span>,
                    id: 'pb-tab-admin-login',
                    panelId: 'pb-stage-body',
                  },
                  {
                    value: 'admin-shell',
                    label: <span className="tab-inline"><LayoutDashboard size={14} aria-hidden="true" />管理端控制台侧栏</span>,
                    id: 'pb-tab-admin-shell',
                    panelId: 'pb-stage-body',
                  },
                ]}
              />
            </div>

            <div id="pb-stage-body" className="portal-stage-canvas" data-scene={scene}>
              {scene === 'desktop-login' && (
                <div className="mockup-window mockup-desktop-window" data-testid="mockup-desktop-login">
                  <div className="mockup-window-bar">
                    <span className="mockup-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span className="mockup-window-title">匠心桌面客户端 · 登录工作空间（紧凑窗口）</span>
                    <span className="mockup-window-tag">员工侧</span>
                  </div>
                  <div className="mockup-desktop-backdrop">
                    <div className="mockup-compact-card">
                      <div className="mockup-compact-brand">
                        <div className={clsx('mockup-spot-region mockup-logo-wrap', activeSpot === 'logo' && 'is-highlighted')}>
                          <span className="brand-mock-logo" aria-hidden="true">
                            <EnterpriseLogoCanvas dataUrl={draft.logoDataUrl} fallbackText={previewInitial} />
                          </span>
                          <SpotBadge num="①" active={activeSpot === 'logo'} />
                        </div>
                        <div className={clsx('mockup-spot-region mockup-title-wrap', activeSpot === 'title' && 'is-highlighted')}>
                          <strong>{previewTitle}</strong>
                          <SpotBadge num="②" active={activeSpot === 'title'} />
                        </div>
                        {previewCode && <span className="mockup-code-pill">企业标识：{previewCode}</span>}
                      </div>

                      <div className={clsx('mockup-spot-region mockup-welcome-box', activeSpot === 'welcome' && 'is-highlighted')}>
                        <p>{previewDesktopWelcome}</p>
                        <SpotBadge num="③" active={activeSpot === 'welcome'} />
                      </div>

                      {primaryDesktop === 'wechat' ? (
                        <div className="mockup-qr-stage" aria-hidden="true">
                          <div className="mockup-qr-frame">
                            <QrCode size={58} strokeWidth={1.5} />
                          </div>
                          <span>微信扫码一键快速登录</span>
                        </div>
                      ) : (
                        <div className="mockup-form-fields" aria-hidden="true">
                          <div className="mockup-fake-input">{primaryDesktop === 'email' ? '输入企业邮箱获取验证码' : primaryDesktop === 'sms' ? '输入手机号获取验证码' : '输入账号或企业域名'}</div>
                          <div className="mockup-fake-primary-btn">登录进入工作区</div>
                        </div>
                      )}

                      {otherDesktop.length > 0 && (
                        <div className="mockup-other-channels" aria-hidden="true">
                          <span className="mockup-divider-label">其他登录方式</span>
                          <div className="mockup-channel-pills">
                            {otherDesktop.map(id => (
                              <span key={id} className="mockup-channel-pill">
                                {id === 'email' ? <Mail size={12} /> : id === 'sms' ? <Smartphone size={12} /> : <KeyRound size={12} />}
                                {loginMethodNames[id]}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <p className="mockup-legal-line">
                        登录即表示已阅读并同意 <span>用户服务协议</span> 和 <span>隐私政策</span>
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {scene === 'admin-login' && (
                <div className="mockup-window mockup-browser-window" data-testid="mockup-admin-login">
                  <div className="mockup-window-bar">
                    <span className="mockup-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span className="mockup-address-bar">https://console.enterprise.local/admin/</span>
                    <span className="mockup-window-tag">管理端登录页</span>
                  </div>
                  <div className="mockup-split-login">
                    <div className="mockup-split-left">
                      <div className="mockup-split-brand">
                        <div className={clsx('mockup-spot-region mockup-logo-wrap', activeSpot === 'logo' && 'is-highlighted')}>
                          <span className="brand-mock-logo" aria-hidden="true">
                            <EnterpriseLogoCanvas dataUrl={draft.logoDataUrl} fallbackText={previewInitial} />
                          </span>
                          <SpotBadge num="①" active={activeSpot === 'logo'} />
                        </div>
                        <div className={clsx('mockup-spot-region mockup-title-wrap', activeSpot === 'title' && 'is-highlighted')}>
                          <strong>{previewTitle}</strong>
                          <SpotBadge num="②" active={activeSpot === 'title'} />
                        </div>
                      </div>
                      <div className="mockup-split-hero" aria-hidden="true">
                        <h3>企业级的<br /><span>AI 原生平台。</span></h3>
                        <p>把生产现场的问题交给智能体，让模型、工具和团队在同一个工作区协作。</p>
                        <div className="mockup-feature-grid">
                          <div><strong>模型服务</strong><small>接入企业本地与云端模型</small></div>
                          <div><strong>智能体工作区</strong><small>自然语言发起协同任务</small></div>
                          <div><strong>多租户空间</strong><small>已授权身份间无缝切换</small></div>
                          <div><strong>统一身份</strong><small>按角色细粒度访问资源</small></div>
                        </div>
                      </div>
                    </div>

                    <div className="mockup-split-right">
                      <div className="mockup-lang-pill" aria-hidden="true">中文 ▾</div>
                      <div className="mockup-login-box">
                        <h4>欢迎登录匠心</h4>
                        <div className={clsx('mockup-spot-region mockup-welcome-box', activeSpot === 'welcome' && 'is-highlighted')}>
                          <p>{previewAdminWelcome}</p>
                          <SpotBadge num="③" active={activeSpot === 'welcome'} />
                        </div>
                        <div className="mockup-tabs-bar" aria-hidden="true">
                          <span className="is-active">{loginMethodNames[webMethods[0] ?? 'password']}</span>
                          {webMethods[1] && <span>{loginMethodNames[webMethods[1]]}</span>}
                        </div>
                        <div className="mockup-form-fields" aria-hidden="true">
                          <label>账号</label>
                          <div className="mockup-fake-input">请输入管理员用户名或邮箱</div>
                          <label>密码</label>
                          <div className="mockup-fake-input">请输入登录密码</div>
                          <div className="mockup-fake-primary-btn">登录</div>
                        </div>
                        <p className="mockup-legal-line">
                          登录即表示已阅读并同意 <span>用户服务协议</span> 和 <span>隐私政策</span>
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {scene === 'admin-shell' && (
                <div className="mockup-window mockup-browser-window" data-testid="mockup-admin-shell">
                  <div className="mockup-window-bar">
                    <span className="mockup-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span className="mockup-address-bar">https://console.enterprise.local/admin/?section=home</span>
                    <span className="mockup-window-tag">管理端工作台</span>
                  </div>
                  <div className="mockup-console-shell">
                    <div className="mockup-console-sidebar">
                      <div className={clsx('mockup-spot-region mockup-sidebar-brand', activeSpot === 'logo' && 'is-highlighted')}>
                        <span className="brand-mock-logo is-sm" aria-hidden="true">
                          <EnterpriseLogoCanvas dataUrl={draft.logoDataUrl} fallbackText={previewInitial} />
                        </span>
                        <strong>{previewShort}</strong>
                        <SpotBadge num="①" active={activeSpot === 'logo'} />
                      </div>
                      <div className="mockup-sidebar-nav" aria-hidden="true">
                        <small>工作台</small>
                        <span className="is-active">概览</span>
                        <small>系统设置</small>
                        <span>系统参数</span>
                        <span>系统策略</span>
                        <span>应用接入</span>
                        <span>消息与验证码</span>
                        <small>服务管理</small>
                        <span>模型服务</span>
                      </div>
                    </div>
                    <div className="mockup-console-main">
                      <div className="mockup-console-hero">
                        <div>
                          <h4>你好，超级管理员</h4>
                          <p>{previewFullName} · 统一管控企业身份、本地模型服务与插件。</p>
                        </div>
                        <Tag tone="success">运行正常</Tag>
                      </div>
                      <div className="mockup-console-cards">
                        <div className="mockup-console-card">
                          <small>当前门户品牌展示</small>
                          <div className={clsx('mockup-spot-region mockup-title-wrap', activeSpot === 'title' && 'is-highlighted')}>
                            <strong>{previewTitle}</strong>
                            <SpotBadge num="②" active={activeSpot === 'title'} />
                          </div>
                          <div className={clsx('mockup-spot-region mockup-welcome-inline', activeSpot === 'welcome' && 'is-highlighted')}>
                            <span>{previewDesktopWelcome}</span>
                            <SpotBadge num="③" active={activeSpot === 'welcome'} />
                          </div>
                        </div>
                        <div className="mockup-console-card" aria-hidden="true">
                          <small>双端登录策略</small>
                          <strong>管理端 {webMethods.length} 种 · 客户端 {desktopMethods.length} 种</strong>
                          <span>协议链接已启用，切换工作空间保留当前会话</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      <footer className="settings-footer" aria-label="页面保存操作栏">
        <span className="settings-footer-status" data-dirty={dirty || undefined}>
          {dirty ? '有未保存的修改' : '修改上方任意品牌设置后可直接在此保存'}
        </span>
        <Button variant="outline" disabled={busy || !dirty} onClick={discard}>放弃修改</Button>
        <Button variant="primary" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? '正在保存…' : '保存品牌展示'}
        </Button>
      </footer>
    </>
  )

  return embedded ? content : (
    <section className="model-page integration-page portal-branding-page">
      {content}
    </section>
  )
}

type LoadState =
  | { mode: 'loading' }
  | { mode: 'ready'; data: EnterpriseProfile; loginMethods: LoginMethodSettings | null }
  | { mode: 'forbidden' | 'failed'; error: string }

export function createPortalBrandingRoute(api: IntegrationsApi) {
  return function PortalBrandingRoute({ navigate, onAccessError }: JxPageProps) {
    const [state, setState] = useState<LoadState>({ mode: 'loading' })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      if (!api.enterprise) {
        setState({ mode: 'ready', data: emptyEnterpriseProfile, loginMethods: null })
        return
      }
      const abort = new AbortController()
      setState({ mode: 'loading' })
      void Promise.all([
        api.enterprise(abort.signal),
        api.loginMethods(abort.signal).catch(() => null),
      ]).then(
        ([data, loginMethods]) => {
          if (!abort.signal.aborted) setState({ mode: 'ready', data, loginMethods })
        },
        error => {
          if (isRequestAborted(error, abort.signal)) return
          if (error instanceof RequestError && error.status === 401) { onAccessError(error); return }
          const forbidden = error instanceof RequestError && error.status === 403
          setState({ mode: forbidden ? 'forbidden' : 'failed', error: enterpriseError(error) })
        },
      )
      return () => abort.abort()
    }, [attempt, onAccessError])

    if (state.mode === 'ready') {
      return (
        <PortalBrandingSettings
          api={api}
          data={state.data}
          loginMethods={state.loginMethods}
          onChange={data => setState(prev => ({
            mode: 'ready',
            data,
            loginMethods: prev.mode === 'ready' ? prev.loginMethods : null,
          }))}
          onNavigateEnterprise={() => navigate('enterprise')}
          onNavigateLoginMethods={() => navigate('login-methods')}
          onAccessError={error => {
            onAccessError(error)
            if (error instanceof RequestError && error.status === 403) {
              setState({ mode: 'forbidden', error: enterpriseError(error) })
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
