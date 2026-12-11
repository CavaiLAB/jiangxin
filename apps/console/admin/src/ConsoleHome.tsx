import { useContext, useEffect, useState } from 'react'
import { ConnectorWorkspace } from '@jx/connections/admin'
import {
  emptyEnterpriseProfile, EnterpriseLogoCanvas, loginMethodNames, preferred, toDraft,
  type EnterpriseProfile, type LoginMethodSettings,
} from '@jx/integrations'
import { ArrowRight, Boxes, Building2, CheckCircle2, CloudCog, KeyRound, Laptop, LogIn, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { RequestError, type JxPageProps } from '@jx/platform/contracts'
import { Spinner } from '@jx/ui-kit'
import type { Catalog, ConsoleApi, Session } from './api'
import { WorkbenchContext } from './pages/workbench'

interface HomeSnapshot {
  enterprise: EnterpriseProfile
  loginMethods: LoginMethodSettings | null
  catalog: Catalog | null
}

export function createConsoleHomeRoute(api: ConsoleApi) {
  return function ConsoleHomeRoute({ navigate, onAccessError }: JxPageProps) {
    const session = useContext(ConnectorWorkspace)
    const active = useContext(WorkbenchContext)?.active ?? true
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
        api.catalog(abort.signal),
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
    }, [active, attempt, onAccessError, session?.tenantId])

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
    const supplierCount = catalog?.upstreams.length ?? 0
    const enabledModelsCount = catalog?.models.filter(m => m.enabled).length ?? 0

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
                ? `${enterprise.name} · 企业品牌、认证策略与模型推理总览`
                : '建议先完善企业基础参数，并确认管理端与员工客户端的登录方式'}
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
                    <h2>快速开始：完成当前公司的初始化配置</h2>
                    <p>依次完成以下三步，员工即可通过专属品牌的客户端登录并使用智能体工作区。</p>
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
                      <strong>接入本地模型服务</strong>
                      <Tag tone={supplierCount > 0 ? 'success' : 'neutral'}>{supplierCount > 0 ? `已接入 ${supplierCount} 个` : '按需接入'}</Tag>
                    </div>
                    <p>连接企业内网部署的模型推理节点，为 DSH 智能体工作区提供模型能力。</p>
                    <Button variant="outline" size="sm" onClick={() => navigate('models')} icon={<Boxes size={14} />}>
                      配置模型服务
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

                    {loginMethods && (
                      <div className="home-policy-pills">
                        <Tag tone={loginMethods.email?.enterpriseOnly ? 'info' : 'neutral'}>
                          {loginMethods.email?.enterpriseOnly
                            ? `邮箱登录：仅限企业邮箱（${loginMethods.email.allowedDomains.map(d => '@' + d).join('、')}）`
                            : '邮箱登录：不限邮箱后缀'}
                        </Tag>
                        <Tag tone={loginMethods.wechat?.quickLoginEnabled !== false ? 'success' : 'neutral'}>
                          {loginMethods.wechat?.quickLoginEnabled !== false ? '微信：支持已绑定一键快登' : '微信：每次验证手机号'}
                        </Tag>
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
                      <Button variant="ghost" size="sm" onClick={() => navigate('providers')} icon={<CloudCog size={14} />}>
                        消息与验证码通道
                      </Button>
                    </div>
                  </div>
                </section>
              )}

              <section className="integration-panel home-card">
                <div className="section-heading">
                  <div>
                    <h2 className="panel-title-inline"><Boxes size={18} aria-hidden="true" />本地模型推理服务</h2>
                    <p>接入企业本地或内网自建的模型推理节点，供 DSH 智能体运行时统一调度。</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => navigate('models')}>
                    管理模型服务
                  </Button>
                </div>
                <div className="home-card-body">
                  <dl className="home-metrics">
                    <div>
                      <dt>已接入模型供应商</dt>
                      <dd>{supplierCount}</dd>
                    </div>
                    <div>
                      <dt>已启用模型</dt>
                      <dd>{enabledModelsCount}</dd>
                    </div>
                  </dl>
                  <p className="muted-copy">
                    平台不绑定公有云专有模型；你可以直接接入企业内网部署的 GPUWorks、Ollama、vLLM 或其他 OpenAI 兼容推理服务，并按模块与组织授权开放。
                  </p>
                  <div className="home-card-actions">
                    <Button variant="outline" size="sm" onClick={() => navigate('models')} icon={<ArrowRight size={14} />}>
                      前往模型服务工作台
                    </Button>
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
