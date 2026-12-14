import { useContext, useEffect, useState } from 'react'
import { ConnectorWorkspace } from '@jx/connections/admin'
import {
  emptyEnterpriseProfile, EnterpriseLogoCanvas, loginMethodNames, preferred, toDraft,
  type EnterpriseProfile, type LoginMethodSettings,
} from '@jx/integrations'
import { AppWindow, ArrowRight, Boxes, Building2, CheckCircle2, CloudCog, ExternalLink, KeyRound, Laptop, LogIn, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Spinner } from '@jx/ui-kit'
import { ssoLaunchUrl, type Catalog, type ConsoleApi, type Session } from './api'
import { applicationManifests } from './applications'
import { defaultPluginRouteForApp, standaloneAppUrl } from './console-route'
import { renderMenuIcon, WorkbenchContext } from './pages/workbench'

interface HomeSnapshot {
  enterprise: EnterpriseProfile
  loginMethods: LoginMethodSettings | null
  catalog: Catalog | null
}

export function createConsoleHomeRoute(api: ConsoleApi) {
  return function ConsoleHomeRoute({ navigate, onAccessError }: JxPageProps) {
    const session = useContext(ConnectorWorkspace)
    const workbench = useContext(WorkbenchContext)
    const active = workbench?.active ?? true
    const authorizedApps = (workbench?.authorizedApps ?? []).filter(a => a.enabled !== false && a.code !== 'mainSystem')
    const inferenceEnabled = authorizedApps.some(a => a.code === 'compute_inference')
    const [loading, setLoading] = useState(true)
    const [snapshot, setSnapshot] = useState<HomeSnapshot>({
      enterprise: emptyEnterpriseProfile,
      loginMethods: null,
      catalog: null,
    })
    const [attempt, retry] = useState(0)

    useEffect(() => {
      if (!active) return
      const abort = new AbortController()
      setLoading(true)
      const isPlatformOperator = !session?.tenantId
      void Promise.allSettled([
        isPlatformOperator && api.enterprise ? api.enterprise(abort.signal) : Promise.resolve(emptyEnterpriseProfile),
        isPlatformOperator ? api.loginMethods(abort.signal) : Promise.resolve(null),
        inferenceEnabled ? api.catalog(abort.signal) : Promise.resolve(null),
      ]).then(([entRes, loginRes, catRes]) => {
        if (abort.signal.aborted) return
        for (const r of [entRes, loginRes, catRes]) {
          if (r.status === 'rejected' && r.reason instanceof RequestError && r.reason.status === 401) {
            onAccessError(r.reason)
            return
          }
        }
        setSnapshot({
          enterprise: entRes.status === 'fulfilled' && entRes.value ? entRes.value : emptyEnterpriseProfile,
          loginMethods: loginRes.status === 'fulfilled' ? loginRes.value : null,
          catalog: catRes.status === 'fulfilled' ? catRes.value : null,
        })
        setLoading(false)
      })
      return () => abort.abort()
    }, [active, attempt, inferenceEnabled, onAccessError, session?.tenantId])

    const currentSession = session as Session | null
    const displayName = currentSession?.displayName || currentSession?.subject || '管理员'
    const isPlatform = !currentSession?.tenantId
    const { enterprise, loginMethods, catalog } = snapshot
    const draft = loginMethods ? toDraft(loginMethods) : null
    const webPrimary = loginMethods && draft ? preferred(draft, loginMethods, 'web') : undefined
    const desktopPrimary = loginMethods && draft ? preferred(draft, loginMethods, 'desktop') : undefined
    const webActiveList = loginMethods
      ? loginMethods.methods.filter(m => m.web && m.available).map(m => loginMethodNames[m.id])
      : []
    const desktopActiveList = loginMethods
      ? loginMethods.methods.filter(m => m.desktop && m.available).map(m => loginMethodNames[m.id])
      : []
    const readyOnEitherSurface = (id: 'email' | 'wechat') =>
      loginMethods?.methods.some(method => method.id === id && method.available && (method.web || method.desktop))
    const supplierCount = catalog?.upstreams.length ?? 0
    const enabledModelsCount = catalog?.models.filter(m => m.enabled).length ?? 0
    const pluginApps = authorizedApps.filter(a => a.code !== 'dsh_client')

    return (
      <section className="jx-content-wrapper vertical home-page">
        <header className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-tools">
            <h1 className="jx-inline-entity-heading" style={{ fontSize: 15 }}>你好，{displayName}</h1>
            <Tag tone="info">{isPlatform ? '平台超级管理员' : '组织管理员'}</Tag>
            {isPlatform && (
              <Tag tone={enterprise.configured ? 'success' : 'warning'}>
                {enterprise.configured ? enterprise.shortName : '待设置企业信息'}
              </Tag>
            )}
            <span className="jx-entity-pill-divider" aria-hidden />
            <span className="jx-muted">
              {enterprise.configured
                ? `${enterprise.name} · 匠心工业平台底座（身份权限、集成中心与应用插拔总览）`
                : '建议先完善企业基础参数，确认登录策略，并按需从应用中心启用功能插件'}
            </span>
          </div>
          <div className="jx-tools">
            <Button size="sm" variant="outline" disabled={loading} onClick={() => retry(n => n + 1)} icon={<RefreshCw size={14} />}>
              刷新概览
            </Button>
          </div>
        </header>

        <div className="jx-plugin-catalog-scroll" style={{ display: 'grid', gap: 16 }}>
        {loading ? (
          <div className="home-loading" role="status" aria-busy="true">
            <Spinner />
            <span>正在汇总控制台状态…</span>
          </div>
        ) : (
          <>
            {isPlatform && !enterprise.configured && (
              <section className="integration-panel home-onboarding-panel" aria-label="企业初始化引导">
                <div className="section-heading">
                  <div>
                    <h2>快速开始：完成匠心工业平台底座初始化</h2>
                    <p>最底层为统一身份认证与基础权限底座，算力与推理、OTA 软件市场、智能中心等应用均可按需插拔并各自独立授权。</p>
                  </div>
                </div>
                <div className="home-steps-grid">
                  <div className="home-step-card" data-highlight="true">
                    <div className="home-step-head">
                      <span className="home-step-num">1</span>
                      <strong>完善基础参数与企业信息</strong>
                      <Tag tone="warning">待设置</Tag>
                    </div>
                    <p>配置系统名称、企业全称、简称、标志 Logo、组织身份层级与运维联系人。</p>
                    <Button variant="primary" size="sm" onClick={() => navigate('system-params')} icon={<Building2 size={14} />}>
                      去设置基础参数
                    </Button>
                  </div>

                  <div className="home-step-card">
                    <div className="home-step-head">
                      <span className="home-step-num">2</span>
                      <strong>配置系统登录与密码策略</strong>
                      <Tag tone="info">可定制</Tag>
                    </div>
                    <p>设置会话并发、错误锁定、密码强度规则，并区分管理端与客户端开放的登录渠道。</p>
                    <Button variant="outline" size="sm" onClick={() => navigate('system-strategy')} icon={<LogIn size={14} />}>
                      配置系统策略
                    </Button>
                  </div>

                  <div className="home-step-card">
                    <div className="home-step-head">
                      <span className="home-step-num">3</span>
                      <strong>按需安装启用应用插件</strong>
                      <Tag tone={pluginApps.length > 0 ? 'success' : 'neutral'}>
                        {pluginApps.length > 0 ? `已启用 ${pluginApps.length} 个` : '最低配置'}
                      </Tag>
                    </div>
                    <p>通过应用中心一键安装「算力与推理」「OTA 软件市场」「智能中心」或「K3s 节点可观测」，各应用独立管理自身权限。</p>
                    <Button variant="outline" size="sm" onClick={() => navigate('app-center')} icon={<AppWindow size={14} />}>
                      前往应用中心
                    </Button>
                  </div>
                </div>
              </section>
            )}

            <div className="home-workbench-grid">
              {isPlatform && (
                <section className="integration-panel home-card">
                  <div className="section-heading">
                    <div>
                      <h2 className="panel-title-inline"><KeyRound size={18} aria-hidden="true" />系统设置与身份安全</h2>
                      <p>当前公司基础参数、品牌门户、登录与密码安全策略概览。</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => navigate('system-params')}>
                      {enterprise.configured ? '管理基础参数' : '设置基础参数'}
                    </Button>
                  </div>

                  <div className="home-card-body">
                    <div className="home-company-strip">
                      <span className="brand-mock-logo" aria-hidden="true">
                        <EnterpriseLogoCanvas
                          dataUrl={enterprise.logoDataUrl}
                          fallbackText={Array.from(enterprise.shortName || '匠')[0]?.toUpperCase() ?? '匠'}
                        />
                      </span>
                      <div className="home-company-meta">
                        <strong>{enterprise.configured ? enterprise.name : '尚未设置企业名称'}</strong>
                        <small>
                          {enterprise.configured
                            ? `门户展示名：${enterprise.portalTitle}${enterprise.code ? ` · 组织代码：${enterprise.code}` : ''}`
                            : '设置后将同步展示在管理端与员工客户端登录页'}
                        </small>
                      </div>
                      {enterprise.configured && <CheckCircle2 size={18} className="home-ok-icon" aria-hidden="true" />}
                    </div>

                    <div className="home-surface-rows">
                      <div className="home-surface-item">
                        <div className="home-surface-title">
                          <ShieldCheck size={15} aria-hidden="true" />
                          <strong>管理端（控制台）</strong>
                          {webPrimary && <Tag tone="info">首选：{loginMethodNames[webPrimary]}</Tag>}
                        </div>
                        <small>{webActiveList.length > 0 ? '已就绪：' + webActiveList.join('、') : '默认使用账号密码'}</small>
                      </div>

                      <div className="home-surface-item">
                        <div className="home-surface-title">
                          <Laptop size={15} aria-hidden="true" />
                          <strong>客户端（工作区）</strong>
                          {desktopPrimary && <Tag tone="info">首选：{loginMethodNames[desktopPrimary]}</Tag>}
                        </div>
                        <small>{desktopActiveList.length > 0 ? '已就绪：' + desktopActiveList.join('、') : '尚未启用外部渠道，回退账号密码'}</small>
                      </div>
                    </div>

                    {loginMethods && (readyOnEitherSurface('email') || readyOnEitherSurface('wechat')) && (
                      <div className="home-policy-pills">
                        {readyOnEitherSurface('email') && <Tag tone={loginMethods.email?.enterpriseOnly ? 'info' : 'neutral'}>
                          {loginMethods.email?.enterpriseOnly
                            ? `邮箱登录：仅限企业邮箱（${loginMethods.email.allowedDomains.map(d => '@' + d).join('、')}）`
                            : '邮箱登录：不限邮箱后缀'}
                        </Tag>}
                        {readyOnEitherSurface('wechat') && <Tag tone={loginMethods.wechat?.quickLoginEnabled !== false ? 'success' : 'neutral'}>
                          {loginMethods.wechat?.quickLoginEnabled !== false ? '微信：支持已绑定一键快登' : '微信：每次验证手机号'}
                        </Tag>}
                      </div>
                    )}

                    <div className="home-card-actions">
                      <Button variant="primary" size="sm" onClick={() => navigate('auth-apps')} icon={<ArrowRight size={14} />}>
                        快速接入其他应用
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate('system-strategy')}>
                        登录与密码策略
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate('portal-branding')}>
                        门户与品牌展示
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate('login-methods')}>
                        管理登录方式
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate('providers')} icon={<CloudCog size={14} />}>
                        消息与验证码通道
                      </Button>
                    </div>
                  </div>
                </section>
              )}

              <section className="integration-panel home-card">
                <div className="section-heading">
                  <div>
                    <h2 className="panel-title-inline"><AppWindow size={18} aria-hidden="true" />应用中心与已启用插件</h2>
                    <p>查看可用应用和模型，按需安装插件或管理授权。</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => navigate('app-center')}>
                    打开应用中心
                  </Button>
                </div>
                <div className="home-card-body">
                  <dl className="home-metrics">
                    <div>
                      <dt>已启用应用插件</dt>
                      <dd>{pluginApps.length}</dd>
                    </div>
                    {inferenceEnabled && (
                      <>
                        <div>
                          <dt>已接入模型供应商</dt>
                          <dd>{supplierCount}</dd>
                        </div>
                        <div>
                          <dt>已启用模型</dt>
                          <dd>{enabledModelsCount}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {pluginApps.length > 0 ? (
                    <div className="home-surface-rows">
                      {pluginApps.map(app => {
                        const manifest = applicationManifests.get(app.code)
                        const isExternal = app.deliveryMode === 'external_sso' || (!app.deliveryMode && !manifest)
                        const openInNewTab = isExternal || app.openMode === 'new_tab'
                        const href = isExternal ? (app.entryUrl ? ssoLaunchUrl(app.entryUrl) : null) : standaloneAppUrl(app.code)
                        const summary = app.description?.trim() || manifest?.description || '暂无应用描述'
                        return (
                          <div key={app.code} className="home-surface-item home-app-item">
                            <div className="home-surface-title">
                              <span aria-hidden>{renderMenuIcon(app.icon || 'AppWindow', 15)}</span>
                              <strong>{app.name}</strong>
                              <Tag tone={href ? 'success' : 'neutral'}>{!href ? '未配置地址' : openInNewTab ? '独立页面' : '嵌入菜单'}</Tag>
                            </div>
                            <div className="home-app-summary">
                              <small title={summary}>{summary}</small>
                              {openInNewTab ? (
                                href && <a className="jx-app-launch-link" href={href} target="_blank" rel="noopener noreferrer">
                                  <ExternalLink size={13} aria-hidden />打开
                                </a>
                              ) : (
                                <Button variant="outline" size="sm" onClick={() => navigate(defaultPluginRouteForApp(app.code))}>
                                  进入
                                </Button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="muted-copy">
                      当前处于最低配置底座状态（仅含基础身份权限系统、集成中心与单机版日志）。可前往应用中心按需安装启用「算力与推理」「OTA 软件市场」「智能中心」或 K8s 版「K3s 节点与可观测中心」。
                    </p>
                  )}
                  <div className="home-card-actions">
                    <Button variant="outline" size="sm" onClick={() => navigate('app-center')} icon={<ArrowRight size={14} />}>
                      管理与安装插件应用
                    </Button>
                    {inferenceEnabled && (
                      <Button variant="outline" size="sm" onClick={() => navigate('models')} icon={<Boxes size={14} />}>
                        前往算力与推理
                      </Button>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </>
        )}
        </div>
      </section>
    )
  }
}
