import { useState } from 'react'
import { ArrowLeft, Building2, ChevronRight, CircleHelp, KeyRound, Mail, QrCode, Smartphone } from 'lucide-react'
import { EnterpriseLogoCanvas } from './enterprise-info.tsx'
import type { LoginMethodId, LoginSurface, OidcAudienceMode } from './integration-types.ts'

export type PreviewCardMode = 'signin' | 'organization'

export interface AuthCardPreviewProps {
  mode?: PreviewCardMode
  surface?: LoginSurface
  isExternalApp?: boolean
  appName: string
  brandName?: string
  logoDataUrl?: string | null
  welcomeMessage?: string | null
  enabledMethods: readonly LoginMethodId[]
  registrationEnabled?: boolean
  audienceMode?: OidcAudienceMode
  enterpriseOnlyEmail?: boolean
  allowedEmailDomains?: readonly string[]
  hasServiceTerms?: boolean
  hasPrivacyTerms?: boolean
  caption?: string
}

const clientMethodLabels: Record<LoginMethodId, string> = {
  wechat: '微信扫码',
  sms: '手机号',
  email: '邮箱',
  sso: '企业 SSO',
  password: '账号密码',
}

function ClientMethodIcon({ id }: { id: LoginMethodId }) {
  switch (id) {
    case 'wechat': return <QrCode size={16} aria-hidden="true" />
    case 'sms': return <Smartphone size={16} aria-hidden="true" />
    case 'email': return <Mail size={16} aria-hidden="true" />
    case 'sso': return <Building2 size={16} aria-hidden="true" />
    case 'password': return <KeyRound size={16} aria-hidden="true" />
  }
}

export function AuthCardPreviewCanvas({
  mode = 'signin',
  surface = 'desktop',
  isExternalApp = false,
  appName,
  brandName,
  logoDataUrl = null,
  welcomeMessage,
  enabledMethods,
  registrationEnabled = false,
  audienceMode = 'b2b',
  enterpriseOnlyEmail = false,
  allowedEmailDomains = [],
  hasServiceTerms = true,
  hasPrivacyTerms = true,
  caption,
}: AuthCardPreviewProps) {
  const safeMethods: readonly LoginMethodId[] = enabledMethods.length > 0 ? enabledMethods : ['password']
  const [selectedDesktopMethod, setSelectedDesktopMethod] = useState<LoginMethodId | null>(null)
  const [selectedWebTab, setSelectedWebTab] = useState<LoginMethodId | null>(null)

  const displayApp = appName.trim() || 'Jx'
  const portalBrand = (brandName ?? '').trim() || '匠心工业智能体平台'
  const brandInitial = Array.from(portalBrand)[0]?.toUpperCase() ?? '匠'
  const emailDomainPlaceholder = enterpriseOnlyEmail && allowedEmailDomains.length > 0
    ? `name@${allowedEmailDomains[0]}`
    : 'name@company.com'

  const renderLegalLine = () => {
    if (!hasServiceTerms && !hasPrivacyTerms) return null
    return (
      <p className="mockup-legal-line">
        登录即表示已阅读并同意{' '}
        {hasServiceTerms && <span>服务条款</span>}
        {hasServiceTerms && hasPrivacyTerms && ' 和 '}
        {hasPrivacyTerms && <span>隐私政策</span>}
      </p>
    )
  }

  // ==================== 1. 多组织身份选择布局（04-SelectOrg 规范） ====================
  if (mode === 'organization') {
    return (
      <div className="mockup-preview-wrap" aria-label="多组织身份选择布局实时预览">
        <div className="mockup-window mockup-browser-window" data-testid="auth-preview-org-card">
          <div className="mockup-window-bar">
            <span className="mockup-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="mockup-window-title">{isExternalApp ? `${displayApp} · 登录身份选择` : `${portalBrand} · 组织空间切换`}</span>
            <span className="mockup-window-tag">{audienceMode === 'b2b' ? '多组织空间' : '个人单账号'}</span>
          </div>

          <div className="mockup-org-stage">
            {audienceMode === 'b2b' ? (
              <div className="mockup-org-box">
                <div className="mockup-org-head">
                  <div className="mockup-org-title-row">
                    <h4>请选择登录身份</h4>
                    <span className="mockup-org-legend">
                      标签说明 <CircleHelp size={13} aria-hidden="true" />
                    </span>
                  </div>
                  <p>
                    当前登录方式已关联 <b>2</b> 个所属组织，请选择
                  </p>
                </div>

                <div className="mockup-org-group">
                  <span className="mockup-org-group-title">所属组织</span>
                  <div className="mockup-org-list">
                    <div className="mockup-org-card is-selected">
                      <strong>{portalBrand} (ID: 2128698079)</strong>
                      <div className="mockup-org-tags">
                        <span className="is-recent">最近登录</span>
                        <span className="is-role">企业管理员</span>
                      </div>
                    </div>
                    <div className="mockup-org-card">
                      <strong>研发协同工作区 (ID: 2101296537)</strong>
                      <div className="mockup-org-tags">
                        <span className="is-role">成员</span>
                      </div>
                    </div>
                  </div>
                </div>

                {renderLegalLine()}
                <div className="mockup-fake-primary-btn">登录</div>
                <div className="mockup-org-back-link">使用其他账号登录</div>
              </div>
            ) : (
              <div className="mockup-org-box">
                <div className="mockup-org-head">
                  <div className="mockup-org-title-row">
                    <h4>个人单账号直连模式</h4>
                  </div>
                  <p>
                    验证身份后直接进入 <strong>{displayApp}</strong>，跳过多组织工作空间选择步骤。
                  </p>
                </div>

                <div className="mockup-org-card is-selected">
                  <strong>个人独立空间 · member@{allowedEmailDomains[0] || 'company.com'}</strong>
                  <div className="mockup-org-tags">
                    <span className="is-recent">单账号会话直达</span>
                  </div>
                </div>

                {renderLegalLine()}
                <div className="mockup-fake-primary-btn">进入应用</div>
              </div>
            )}
          </div>
        </div>
        {caption && <p className="mockup-preview-caption">{caption}</p>}
      </div>
    )
  }

  // ==================== 2. 管理端双栏分屏登录布局（02-LoginAccount 规范） ====================
  if (surface === 'web') {
    const tabCandidates = (['password', 'sms'] as const).filter(id => safeMethods.includes(id))
    const webTabs: readonly LoginMethodId[] = tabCandidates.length > 0 ? tabCandidates : [safeMethods[0]!]
    const activeWebTab = selectedWebTab && webTabs.includes(selectedWebTab) ? selectedWebTab : webTabs[0]!
    const hasSso = safeMethods.includes('sso') && activeWebTab !== 'sso'
    const duoMethods = (['wechat', 'email'] as const).filter(id => safeMethods.includes(id) && id !== activeWebTab)

    return (
      <div className="mockup-preview-wrap" aria-label="管理端双栏分屏登录实时预览">
        <div className="mockup-window mockup-browser-window" data-testid="auth-preview-signin-card">
          <div className="mockup-window-bar">
            <span className="mockup-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="mockup-address-bar">https://console.enterprise.local/admin/</span>
            <span className="mockup-window-tag">管理端双栏布局</span>
          </div>

          <div className="mockup-split-login">
            <div className="mockup-split-left" aria-hidden="true">
              <div className="mockup-split-brand">
                <span className="brand-mock-logo">
                  <EnterpriseLogoCanvas dataUrl={logoDataUrl} fallbackText={brandInitial} />
                </span>
                <strong>{appName.trim() && !isExternalApp ? appName.trim() : portalBrand}</strong>
              </div>

              <div className="mockup-split-hero">
                <h3>企业级的<br /><span>AI 原生平台。</span></h3>
                <p>把生产现场的问题交给智能体，让模型、工具和团队在同一个工作区协作。</p>
                <div className="mockup-feature-grid">
                  <div><strong>模型服务</strong><small>接入企业可用的模型，按需调用。</small></div>
                  <div><strong>智能体工作区</strong><small>用自然语言发起任务，查看处理结果。</small></div>
                  <div><strong>多租户空间</strong><small>在已授权的企业身份之间切换。</small></div>
                  <div><strong>统一身份</strong><small>用企业账号登录，按角色访问资源。</small></div>
                </div>
              </div>
            </div>

            <div className="mockup-split-right">
              <div className="mockup-lang-pill" aria-hidden="true">中文 ▾</div>
              <div className="mockup-login-box">
                <h4>{isExternalApp ? `登录到 ${displayApp}` : `欢迎登录${portalBrand}`}</h4>
                <p className="mockup-admin-sub">{welcomeMessage?.trim() || '登录企业账号，进入你的工作空间。'}</p>

                <div className="mockup-tabs-bar" role="tablist" aria-label="管理端登录方式预览标签">
                  {webTabs.map(id => {
                    const label = id === 'password' ? '账号登录' : id === 'sms' ? '手机号登录' : clientMethodLabels[id]
                    const active = id === activeWebTab
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={active ? 'is-active' : undefined}
                        onClick={() => setSelectedWebTab(id)}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>

                {activeWebTab === 'wechat' ? (
                  <div className="mockup-client-qr-wrap">
                    <div className="mockup-client-qr">
                      <span className="mockup-qr-corner is-tl" />
                      <span className="mockup-qr-corner is-tr" />
                      <span className="mockup-qr-corner is-bl" />
                      <span className="mockup-qr-corner is-br" />
                      <QrCode size={52} strokeWidth={1.5} />
                      <small>打开微信扫一扫登录</small>
                    </div>
                  </div>
                ) : (
                  <div className="mockup-form-fields">
                    {activeWebTab === 'sms' ? (
                      <>
                        <label>手机号</label>
                        <div className="mockup-admin-input">+86 请输入手机号码</div>
                        <label>短信验证码</label>
                        <div className="mockup-admin-code-row">
                          <div className="mockup-admin-input">请输入 6 位验证码</div>
                          <span className="mockup-admin-code-btn">获取验证码</span>
                        </div>
                      </>
                    ) : activeWebTab === 'email' ? (
                      <>
                        <label>企业邮箱</label>
                        <div className="mockup-admin-input">{emailDomainPlaceholder}</div>
                        {enterpriseOnlyEmail && allowedEmailDomains.length > 0 && (
                          <small className="mockup-domain-hint">
                            仅限企业邮箱：{allowedEmailDomains.slice(0, 2).map(d => '@' + d).join('、')}
                          </small>
                        )}
                        <label>邮箱验证码</label>
                        <div className="mockup-admin-code-row">
                          <div className="mockup-admin-input">请输入 6 位验证码</div>
                          <span className="mockup-admin-code-btn">获取验证码</span>
                        </div>
                      </>
                    ) : activeWebTab === 'sso' ? (
                      <>
                        <label>企业标识</label>
                        <div className="mockup-admin-input">请输入企业域名或编码</div>
                      </>
                    ) : (
                      <>
                        <label>账号</label>
                        <div className="mockup-admin-input">请输入用户名或邮箱</div>
                        <label>密码</label>
                        <div className="mockup-admin-input">请输入登录密码</div>
                      </>
                    )}
                    <div className="mockup-fake-primary-btn">登录</div>
                  </div>
                )}

                {hasSso && (
                  <div className="mockup-sso-entry">
                    企业单点登录 <ChevronRight size={13} aria-hidden="true" />
                  </div>
                )}

                {duoMethods.length > 0 && (
                  <div className="mockup-other-block">
                    <div className="mockup-line-divider"><span>其他登录方式</span></div>
                    <div className="mockup-duo-grid" data-single={duoMethods.length === 1 || undefined}>
                      {duoMethods.map(id => (
                        <div key={id} className="mockup-duo-btn">
                          <ClientMethodIcon id={id} />
                          <span>{id === 'wechat' ? '微信' : '邮箱'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {registrationEnabled && (
                  <p className="mockup-register-line">
                    还没有账号？ <span>注册账号</span>
                  </p>
                )}

                {renderLegalLine()}
              </div>
            </div>
          </div>
        </div>
        {caption && <p className="mockup-preview-caption">{caption}</p>}
      </div>
    )
  }

  // ==================== 3. 客户端紧凑卡片登录布局（desktop-login 规范） ====================
  const defaultDesktopMethod = safeMethods[0]!
  const activeDesktopMethod = selectedDesktopMethod && safeMethods.includes(selectedDesktopMethod)
    ? selectedDesktopMethod
    : defaultDesktopMethod
  const otherDesktopMethods = safeMethods.filter(m => m !== activeDesktopMethod)
  const canGoBackToPrimary = activeDesktopMethod !== defaultDesktopMethod

  return (
    <div className="mockup-preview-wrap" aria-label="客户端紧凑卡片登录实时预览">
      <div className="mockup-window mockup-desktop-window" data-testid="auth-preview-signin-card">
        <div className="mockup-window-bar">
          <span className="mockup-dots" aria-hidden="true"><i /><i /><i /></span>
          <span className="mockup-window-title">{isExternalApp ? `${displayApp} · 统一认证登录` : '匠心客户端 · 登录工作空间'}</span>
          <span className="mockup-window-tag">客户端卡片布局</span>
        </div>

        <div className="mockup-desktop-backdrop">
          <div className="mockup-client-card">
            <div className="mockup-client-header">
              <div className="mockup-client-brand-row">
                <span className="brand-mock-logo">
                  <EnterpriseLogoCanvas dataUrl={logoDataUrl} fallbackText={brandInitial} />
                </span>
                <strong>{isExternalApp ? portalBrand : (appName.trim() || portalBrand)}</strong>
              </div>
              <span className="mockup-client-context">
                {isExternalApp ? `登录到 ${displayApp}` : '登录匠心客户端'}
              </span>
            </div>

            {activeDesktopMethod === 'wechat' ? (
              <div className="mockup-client-main">
                <h4>微信扫码登录</h4>
                <p className="mockup-client-sub">{welcomeMessage?.trim() || '打开微信，扫一扫登录'}</p>
                <div className="mockup-client-qr-wrap">
                  <div className="mockup-client-qr">
                    <span className="mockup-qr-corner is-tl" />
                    <span className="mockup-qr-corner is-tr" />
                    <span className="mockup-qr-corner is-bl" />
                    <span className="mockup-qr-corner is-br" />
                    <QrCode size={56} strokeWidth={1.5} className="mockup-qr-svg" />
                    <small>微信小程序扫码一键登录</small>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mockup-client-main">
                <div className="mockup-client-form-head">
                  {canGoBackToPrimary && (
                    <button
                      type="button"
                      className="mockup-client-back"
                      aria-label="返回默认登录方式"
                      onClick={() => setSelectedDesktopMethod(defaultDesktopMethod)}
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                    </button>
                  )}
                  <h4>
                    {activeDesktopMethod === 'sms'
                      ? '手机号登录'
                      : activeDesktopMethod === 'email'
                        ? '邮箱登录'
                        : activeDesktopMethod === 'sso'
                          ? '企业单点登录'
                          : '账号密码登录'}
                  </h4>
                </div>
                <p className="mockup-client-sub">
                  {welcomeMessage?.trim()
                    || (activeDesktopMethod === 'sms'
                      ? '验证已绑定企业账号的手机号码'
                      : activeDesktopMethod === 'email'
                        ? '发送 6 位一次性验证码到你的邮箱'
                        : activeDesktopMethod === 'sso'
                          ? '跳转至企业统一身份源完成认证'
                          : '使用企业用户名、邮箱或手机号登录')}
                </p>

                <div className="mockup-client-fields">
                  {activeDesktopMethod === 'sms' ? (
                    <>
                      <div className="mockup-client-input">
                        <span className="mockup-cc">+86</span>
                        <span>请输入手机号码</span>
                      </div>
                      <div className="mockup-client-code-row">
                        <div className="mockup-client-input">6 位验证码</div>
                        <span className="mockup-client-code-btn">获取验证码</span>
                      </div>
                    </>
                  ) : activeDesktopMethod === 'email' ? (
                    <>
                      <div className="mockup-client-input">{emailDomainPlaceholder}</div>
                      {enterpriseOnlyEmail && allowedEmailDomains.length > 0 && (
                        <small className="mockup-domain-hint">
                          仅限企业邮箱：{allowedEmailDomains.slice(0, 3).map(d => '@' + d).join('、')}
                        </small>
                      )}
                      <div className="mockup-client-code-row">
                        <div className="mockup-client-input">6 位邮件验证码</div>
                        <span className="mockup-client-code-btn">获取验证码</span>
                      </div>
                    </>
                  ) : activeDesktopMethod === 'sso' ? (
                    <div className="mockup-client-input">输入企业域名或租户标识</div>
                  ) : (
                    <>
                      <div className="mockup-client-input">请输入用户名 / 邮箱 / 手机号</div>
                      <div className="mockup-client-input">请输入登录密码</div>
                    </>
                  )}
                  <div className="mockup-client-submit">
                    {activeDesktopMethod === 'sso' ? '前往企业身份源登录' : '登录'}
                  </div>
                </div>
              </div>
            )}

            {otherDesktopMethods.length > 0 && (
              <div className="mockup-other-block">
                <div className="mockup-line-divider"><span>其他登录方式</span></div>
                <div className="mockup-circle-methods">
                  {otherDesktopMethods.map(id => (
                    <button
                      key={id}
                      type="button"
                      className="mockup-circle-method"
                      onClick={() => setSelectedDesktopMethod(id)}
                    >
                      <span className="mockup-circle-icon">
                        <ClientMethodIcon id={id} />
                      </span>
                      <span className="mockup-circle-label">{clientMethodLabels[id]}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {registrationEnabled && (
              <p className="mockup-register-line">
                还没有账号？ <span>注册账号</span>
              </p>
            )}

            {renderLegalLine()}

            <div className="mockup-return-hint">
              在浏览器完成登录后，请返回匠心继续使用。
            </div>
          </div>
        </div>
      </div>
      {caption && <p className="mockup-preview-caption">{caption}</p>}
    </div>
  )
}
