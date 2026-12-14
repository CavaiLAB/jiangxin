import { useEffect, useState, type FormEvent } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Building2, Check, Copy, ExternalLink, KeyRound, Network, RefreshCw, ShieldCheck, Unplug,
} from 'lucide-react'
import { RequestError, type JxPageProps } from '@jx/platform/contracts'
import type {
  OperationsApi, WeaverAccountMatchRule, WeaverConnectorConfig, WeaverConnectorInput,
  WeaverProbeResult, WeaverSsoMode, WeaverSubjectField, WeaverSyncSummary,
} from '../api'
import {
  Badge, EmptyBox, formatDate, PortalContainerProvider, ReadStatus, required, Segments,
  SelectBox, SpacePicker, useAction, useRead, useSpace, Workspace,
} from './workbench'

const tabs = [
  { id: 'config', label: '连接与组织同步' },
  { id: 'sso', label: '泛微单点登录 (SSO)' },
  { id: 'guide', label: 'OA 管理员开通指引' },
] as const

const defaultOAuthAuthorizePath = '/papi/sso/oauth2.0/authorize'
const defaultOAuthTokenPath = '/papi/sso/oauth2.0/accessToken'
const defaultOAuthProfilePath = '/papi/sso/oauth2.0/profile'
const defaultE9AuthorizePath = '/wui/index.html'
const defaultE9TokenPath = '/ssologin/checkToken'

const matchRuleLabels: Record<WeaverAccountMatchRule, string> = {
  loginid: '按登录名 (loginid)',
  workcode: '按工号 (workcode)',
  email: '按邮箱 (email)',
}

const syncStatusLabels: Record<string, { label: string; tone: 'green' | 'red' | 'neutral' }> = {
  succeeded: { label: '同步成功', tone: 'green' },
  failed: { label: '同步失败', tone: 'red' },
  never: { label: '尚未同步', tone: 'neutral' },
}

interface DraftFormState {
  enabled: boolean
  displayName: string
  baseUrl: string
  allowHttp: boolean
  allowedInternalIpsText: string
  directorySyncEnabled: boolean
  syncAppId: string
  spk: string
  secrit: string
  clearSyncRegistration: boolean
  subcompanyPath: string
  departmentPath: string
  jobTitlePath: string
  userPath: string
  accountMatchRule: WeaverAccountMatchRule
  autoSyncIntervalMinutes: number
  ssoEnabled: boolean
  ssoMode: WeaverSsoMode
  ssoClientId: string
  ssoClientSecret: string
  clearSsoSecret: boolean
  authorizePath: string
  tokenPath: string
  profilePath: string
  subjectField: WeaverSubjectField
}

function toDraft(config: WeaverConnectorConfig): DraftFormState {
  return {
    enabled: config.enabled,
    displayName: config.displayName || '泛微 OA',
    baseUrl: config.baseUrl || '',
    allowHttp: config.allowHttp,
    allowedInternalIpsText: (config.allowedInternalIps ?? []).join(', '),
    directorySyncEnabled: config.directorySyncEnabled,
    syncAppId: config.syncAppId ?? '',
    spk: '',
    secrit: '',
    clearSyncRegistration: false,
    subcompanyPath: config.subcompanyPath || '/api/hrm/resful/getHrmsubcompanyWithPage',
    departmentPath: config.departmentPath || '/api/hrm/resful/getHrmdepartmentWithPage',
    jobTitlePath: config.jobTitlePath || '/api/hrm/resful/getHrmJobtitleInfoWithPage',
    userPath: config.userPath || '/api/hrm/resful/getHrmUserInfoWithPage',
    accountMatchRule: config.accountMatchRule || 'loginid',
    autoSyncIntervalMinutes: config.autoSyncIntervalMinutes ?? 0,
    ssoEnabled: config.ssoEnabled,
    ssoMode: config.ssoMode || 'oauth2',
    ssoClientId: config.ssoClientId ?? '',
    ssoClientSecret: '',
    clearSsoSecret: false,
    authorizePath: config.authorizePath || defaultOAuthAuthorizePath,
    tokenPath: config.tokenPath || defaultOAuthTokenPath,
    profilePath: config.profilePath || defaultOAuthProfilePath,
    subjectField: config.subjectField || 'loginid',
  }
}

function toPayload(draft: DraftFormState, revision: number): WeaverConnectorInput {
  const allowedInternalIps = draft.allowedInternalIpsText
    .split(/[\s,，;；]+/)
    .map(ip => ip.trim())
    .filter(Boolean)

  return {
    revision,
    enabled: draft.enabled,
    displayName: draft.displayName.trim() || '泛微 OA',
    baseUrl: draft.baseUrl.trim(),
    allowHttp: draft.allowHttp,
    allowedInternalIps,
    directorySyncEnabled: draft.directorySyncEnabled,
    syncAppId: draft.syncAppId.trim() || null,
    spk: draft.spk.trim() || null,
    secrit: draft.secrit.trim() || null,
    clearSyncRegistration: draft.clearSyncRegistration,
    subcompanyPath: draft.subcompanyPath.trim(),
    departmentPath: draft.departmentPath.trim(),
    jobTitlePath: draft.jobTitlePath.trim(),
    userPath: draft.userPath.trim(),
    accountMatchRule: draft.accountMatchRule,
    autoSyncIntervalMinutes: draft.autoSyncIntervalMinutes,
    ssoEnabled: draft.ssoEnabled,
    ssoMode: draft.ssoMode,
    ssoClientId: draft.ssoClientId.trim() || null,
    ssoClientSecret: draft.ssoClientSecret.trim() || null,
    clearSsoSecret: draft.clearSsoSecret,
    authorizePath: draft.authorizePath.trim(),
    tokenPath: draft.tokenPath.trim(),
    profilePath: draft.profilePath.trim(),
    subjectField: draft.subjectField,
  }
}

// 未安装连接器接口的身份服务仍可使用组织管理。只处理读取时的缺失，权限、网络及写入错误照常上报。
function useWeaverConfig(api: Partial<OperationsApi>, tenant: string, onError: (error: unknown) => void) {
  return useRead('weaver-connector:' + tenant, async signal => {
    if (!api.weaverConnector) return null
    try {
      return await api.weaverConnector(tenant, signal)
    } catch (error) {
      if (error instanceof RequestError && error.status === 404) return null
      throw error
    }
  }, onError)
}

function WeaverReadStatus({ state }: { state: ReturnType<typeof useWeaverConfig> }) {
  if (state.data !== null) return <ReadStatus state={state} />
  return <div role="status" className="jx-weaver-unavailable">
    <Unplug size={26} aria-hidden />
    <strong>当前空间暂时无法使用泛微 OA 连接器</strong>
    <p>请核对企业空间，并联系管理员确认泛微 E9 接口已开通。<br />开通后即可配置单点登录，同步组织和人员。</p>
    <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} disabled={state.pending}
      onClick={state.refresh}>{state.pending ? '正在检查…' : '重新检查'}</Button>
  </div>
}

export function WeaverConnector({ api, onAccessError, navigate }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { tenant, items, locked, select, spaces } = useSpace(api, onAccessError)
  return (
    <Workspace title="泛微 OA 连接器">
      <ReadStatus state={spaces} />
      {tenant ? (
        <WeaverConnectorWorkbench
          key={tenant}
          api={api}
          tenant={tenant}
          spaces={items}
          locked={locked}
          selectSpace={select}
          navigate={navigate}
          onError={onAccessError}
        />
      ) : !spaces.pending && <EmptyBox label="暂无企业空间，请先在组织管理中创建企业空间" />}
    </Workspace>
  )
}

function WeaverConnectorWorkbench({
  api, tenant, spaces, locked, selectSpace, navigate, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  spaces: ReturnType<typeof useSpace>['items']
  locked: boolean
  selectSpace(id: string): void
  navigate(route: string): void
  onError(error: unknown): void
}) {
  const [tab, setTab] = useState<typeof tabs[number]['id']>('config')
  const [showManualSpk, setShowManualSpk] = useState(false)
  const [showCustomHrmPaths, setShowCustomHrmPaths] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [probeResult, setProbeResult] = useState<WeaverProbeResult | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const state = useWeaverConfig(api, tenant, onError)
  const action = useAction(onError)

  const config = state.data
  const [draft, setDraft] = useState<DraftFormState | null>(null)

  useEffect(() => {
    if (config) {
      setDraft(toDraft(config))
    }
  }, [config?.tenantId, config?.revision])

  async function copyText(key: string, value: string) {
    if (!value || !navigator.clipboard) return
    await navigator.clipboard.writeText(value)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 1800)
  }

  function switchSsoMode(nextMode: WeaverSsoMode) {
    setDraft(prev => {
      if (!prev) return prev
      let authorizePath = prev.authorizePath
      let tokenPath = prev.tokenPath
      if (nextMode === 'e9_token') {
        if (!authorizePath || authorizePath === defaultOAuthAuthorizePath) authorizePath = defaultE9AuthorizePath
        if (!tokenPath || tokenPath === defaultOAuthTokenPath) tokenPath = defaultE9TokenPath
      } else {
        if (!authorizePath || authorizePath === defaultE9AuthorizePath) authorizePath = defaultOAuthAuthorizePath
        if (!tokenPath || tokenPath === defaultE9TokenPath) tokenPath = defaultOAuthTokenPath
      }
      return { ...prev, ssoMode: nextMode, authorizePath, tokenPath }
    })
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!config || !draft) return
    setNotice(null)
    void action.run(async () => {
      const saved = await required(api.saveWeaverConnector)(tenant, toPayload(draft, config.revision))
      setDraft(toDraft(saved))
      setShowManualSpk(false)
      state.refresh()
      setNotice({ tone: 'ok', text: '泛微 OA 连接器配置已保存并即时生效。' })
    })
  }

  function handleProbe() {
    setNotice(null)
    void action.run(async () => {
      const res = await required(api.probeWeaverConnector)(tenant)
      setProbeResult(res)
      setNotice({
        tone: res.ok ? 'ok' : 'warn',
        text: res.sampleSubcompanyCount != null
          ? `${res.message}（首批读取到 ${res.sampleSubcompanyCount} 个分部节点）`
          : res.message,
      })
    })
  }

  function handleRegister() {
    setNotice(null)
    void action.run(async () => {
      const res = await required(api.registerWeaverConnector)(tenant)
      setDraft(toDraft(res.connector))
      state.refresh()
      setNotice({ tone: res.ok ? 'ok' : 'warn', text: res.message })
    })
  }

  function handleSync() {
    setNotice(null)
    void action.run(async () => {
      const res = await required(api.syncWeaverDirectory)(tenant)
      setDraft(toDraft(res.connector))
      state.refresh()
      const s = res.summary
      setNotice({
        tone: res.ok ? 'ok' : 'warn',
        text: res.ok
          ? `增量同步完成：分部 ${s.subcompanies} 个、部门 ${s.departments} 个、岗位 ${s.positions} 个、在职人员 ${s.activeMembers} 人（离职禁用 ${s.disabledMembers} 人，预绑定登录身份 ${s.preboundIdentities} 人）。`
          : (s.errorMessage || '泛微组织目录同步未完成，请检查连接参数与白名单。'),
      })
    })
  }

  const syncMeta = syncStatusLabels[config?.lastSyncStatus ?? 'never'] ?? syncStatusLabels.never!
  const sampleAppId = (draft?.syncAppId.trim() || config?.syncAppId || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx')
  const registSql = `INSERT INTO ECOLOGY_BIZ_EC (APPID, NAME) VALUES ('${sampleAppId}', '匠心平台连接器');`

  return (
    <>
      <div className="jx-work-toolbar jx-work-title jx-weaver-title">
        <div>
          <h2>泛微 OA 连接器（Ecology 9）</h2>
          <p className="jx-muted">
            同步分部、部门、岗位与人员，配置企业空间单点登录。
          </p>
        </div>
        <div className="jx-tools">
          {(!locked || spaces.length > 1) && (
            <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
          )}
          {config && <>
            <Button
              size="sm"
              variant="outline"
              disabled={action.busy || !config?.baseUrl}
              onClick={handleProbe}
              icon={<Network size={14} />}
            >
              测试连通性
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={action.busy || !config?.baseUrl || !config?.syncAppId}
              onClick={handleRegister}
              icon={<KeyRound size={14} />}
            >
              RSA 注册握手
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={action.busy || !config?.baseUrl || !config?.syncAppId}
              onClick={handleSync}
              icon={<RefreshCw size={14} />}
            >
              立即同步组织与人员
            </Button>
          </>}
        </div>
      </div>

      {config && (
        <div className="jx-kpi-strip" role="region" aria-label="泛微连接器状态概览">
          <div className="jx-kpi-card">
            <span>连接与单点登录</span>
            <strong>{config.enabled ? (config.ssoEnabled ? '目录 + SSO 已启用' : '仅目录同步启用') : '未启用'}</strong>
            <small>
              {config.ssoEnabled
                ? (config.ssoMode === 'e9_token' ? 'E9 统一认证 Token 校验' : 'OAuth 2.0 授权码模式')
                : '保存并开启后自动挂载至登录页'}
            </small>
          </div>
          <div className="jx-kpi-card">
            <span>已映射组织架构</span>
            <strong>{config.mappedCounts.subcompanies + config.mappedCounts.departments} 组织 · {config.mappedCounts.positions} 岗位</strong>
            <small>分部 {config.mappedCounts.subcompanies} 个 · 部门 {config.mappedCounts.departments} 个</small>
          </div>
          <div className="jx-kpi-card">
            <span>已同步泛微成员</span>
            <strong>{config.mappedCounts.members} 人</strong>
            <small>匹配规则：{matchRuleLabels[config.accountMatchRule] ?? config.accountMatchRule}</small>
          </div>
          <div className="jx-kpi-card">
            <span>最近一次目录同步</span>
            <strong>
              <Badge tone={syncMeta.tone}>{syncMeta.label}</Badge>
            </strong>
            <small>
              {config.lastSyncedAt ? formatDate(config.lastSyncedAt) : '配置许可证后可手动或定时拉取'}
            </small>
          </div>
        </div>
      )}

      {action.error && <div className="jx-work-status" role="alert">{action.error}</div>}
      {notice && (
        <div className="jx-work-status" role={notice.tone === 'warn' ? 'alert' : 'status'}>
          {notice.text}
        </div>
      )}
      {probeResult && (
        <div className="jx-work-status" role="status">
          最近探测阶段：<code>{probeResult.stage}</code> — {probeResult.message}
        </div>
      )}
      {config?.lastSyncStatus === 'failed' && config.lastSyncSummary?.errorMessage && !notice && (
        <div className="jx-work-status" role="alert">
          上次同步异常：{config.lastSyncSummary.errorMessage}
        </div>
      )}
      <WeaverReadStatus state={state} />

      {config && draft && (
        <>
          <div className="jx-work-toolbar">
            <Segments label="泛微连接器配置分栏" options={tabs} value={tab} change={setTab} underline />
            <div className="jx-tools">
              <Button size="sm" variant="outline" onClick={() => navigate('org-directory')} icon={<Building2 size={14} />}>
                查看组织架构
              </Button>
              <Button size="sm" variant="outline" onClick={() => navigate('login-methods')} icon={<ExternalLink size={14} />}>
                前往登录方式
              </Button>
            </div>
          </div>

          {tab === 'config' && (
            <form className="jx-work-form jx-weaver-form" onSubmit={handleSave} aria-label="泛微连接与组织同步配置">
              <div className="jx-split-panels">
                <article className="jx-service-card">
                  <h3><Building2 size={16} aria-hidden /> 基础连接与出网白名单</h3>
                  <label className="jx-inline-check">
                    <input
                      type="checkbox"
                      checked={draft.enabled}
                      onChange={e => setDraft({ ...draft, enabled: e.target.checked })}
                    />
                    启用当前企业空间的泛微 Ecology 9 连接器
                  </label>
                  <label>
                    登录页与连接器显示名称
                    <input
                      value={draft.displayName}
                      onChange={e => setDraft({ ...draft, displayName: e.target.value })}
                      placeholder="泛微 OA"
                      maxLength={64}
                    />
                  </label>
                  <label>
                    泛微 Ecology 9 根地址
                    <input
                      value={draft.baseUrl}
                      onChange={e => setDraft({ ...draft, baseUrl: e.target.value })}
                      placeholder="https://oa.example.com"
                    />
                  </label>
                  <label className="jx-inline-check">
                    <input
                      type="checkbox"
                      checked={draft.allowHttp}
                      onChange={e => setDraft({ ...draft, allowHttp: e.target.checked })}
                    />
                    允许 HTTP 明文地址（仅用于暂未配置 TLS 证书的专线或历史 OA 实例）
                  </label>
                  <label>
                    内网 IP 放行白名单（多个 IP 用逗号分隔，公网地址可留空）
                    <input
                      value={draft.allowedInternalIpsText}
                      onChange={e => setDraft({ ...draft, allowedInternalIpsText: e.target.value })}
                      placeholder="例如 10.10.20.15"
                    />
                  </label>
                  <p className="jx-muted">
                    平台默认拦截面向私网与云元数据网段的 SSRF 请求；若泛微部署在企业内网，请在此显式填入该 OA 服务器的私网 IP。
                  </p>
                </article>

                <article className="jx-service-card">
                  <h3><ShieldCheck size={16} aria-hidden /> 组织机构与人员增量同步</h3>
                  <label className="jx-inline-check">
                    <input
                      type="checkbox"
                      checked={draft.directorySyncEnabled}
                      onChange={e => setDraft({ ...draft, directorySyncEnabled: e.target.checked })}
                    />
                    启用泛微组织架构（分部 / 部门 / 岗位）与人员同步
                  </label>
                  <label>
                    接口调用许可证 (APPID)
                    <input
                      value={draft.syncAppId}
                      onChange={e => setDraft({ ...draft, syncAppId: e.target.value })}
                      placeholder="由泛微管理员在 ECOLOGY_BIZ_EC 表登记的 APPID"
                    />
                  </label>
                  <div className="jx-tools">
                    <span>RSA 握手凭据状态：</span>
                    {config.hasSyncRegistration ? (
                      <Badge tone="green">已完成 RSA 公钥与秘钥协商</Badge>
                    ) : (
                      <Badge tone="amber">待保存后点击「RSA 注册握手」</Badge>
                    )}
                    <button
                      type="button"
                      className="jx-table-link"
                      onClick={() => setShowManualSpk(v => !v)}
                    >
                      {showManualSpk ? '收起手动凭据' : '手动填入或重置凭据'}
                    </button>
                  </div>

                  {showManualSpk && (
                    <>
                      <label>
                        泛微系统公钥 (SPK，选填，通常由「RSA 注册握手」自动协商保存)
                        <input
                          value={draft.spk}
                          onChange={e => setDraft({ ...draft, spk: e.target.value })}
                          placeholder="留空则保持现有加密存储状态"
                        />
                      </label>
                      <label>
                        泛微协商秘钥 (Secret / Secrit，选填)
                        <input
                          type="password"
                          value={draft.secrit}
                          onChange={e => setDraft({ ...draft, secrit: e.target.value })}
                          placeholder="留空则保持现有加密存储状态"
                        />
                      </label>
                      {config.hasSyncRegistration && (
                        <label className="jx-inline-check">
                          <input
                            type="checkbox"
                            checked={draft.clearSyncRegistration}
                            onChange={e => setDraft({ ...draft, clearSyncRegistration: e.target.checked })}
                          />
                          清除已保存的 RSA 注册凭据（下次同步时重新握手）
                        </label>
                      )}
                    </>
                  )}

                  <label>
                    存量成员匹配规则
                    <SelectBox ariaLabel="存量成员匹配规则"
                      value={draft.accountMatchRule}
                      change={v => setDraft({ ...draft, accountMatchRule: v as WeaverAccountMatchRule })}
                      items={[
                        { id: 'loginid', name: '按泛微登录账号 (loginid) 匹配并预绑定身份' },
                        { id: 'workcode', name: '按员工工号 (workcode) 匹配并预绑定身份' },
                        { id: 'email', name: '按企业邮箱 (email) 匹配并预绑定身份' },
                      ]}
                    />
                  </label>

                  <label>
                    定时自动增量同步周期
                    <SelectBox ariaLabel="定时自动增量同步周期"
                      value={String(draft.autoSyncIntervalMinutes)}
                      change={v => setDraft({ ...draft, autoSyncIntervalMinutes: Number(v) })}
                      items={[
                        { id: '0', name: '关闭定时同步（仅手动触发）' },
                        { id: '15', name: '每 15 分钟自动增量同步' },
                        { id: '30', name: '每 30 分钟自动增量同步' },
                        { id: '60', name: '每 1 小时自动增量同步' },
                        { id: '360', name: '每 6 小时自动增量同步' },
                        { id: '1440', name: '每 24 小时自动增量同步' },
                      ]}
                    />
                  </label>

                  <div>
                    <button
                      type="button"
                      className="jx-table-link"
                      onClick={() => setShowCustomHrmPaths(v => !v)}
                    >
                      {showCustomHrmPaths ? '收起 HR 接口路径设置' : '高级：自定义泛微 HR 分页接口路径'}
                    </button>
                  </div>

                  {showCustomHrmPaths && (
                    <>
                      <label>
                        分部分页接口路径
                        <input
                          value={draft.subcompanyPath}
                          onChange={e => setDraft({ ...draft, subcompanyPath: e.target.value })}
                        />
                      </label>
                      <label>
                        部门分页接口路径
                        <input
                          value={draft.departmentPath}
                          onChange={e => setDraft({ ...draft, departmentPath: e.target.value })}
                        />
                      </label>
                      <label>
                        岗位分页接口路径
                        <input
                          value={draft.jobTitlePath}
                          onChange={e => setDraft({ ...draft, jobTitlePath: e.target.value })}
                        />
                      </label>
                      <label>
                        人员分页接口路径
                        <input
                          value={draft.userPath}
                          onChange={e => setDraft({ ...draft, userPath: e.target.value })}
                        />
                      </label>
                    </>
                  )}
                </article>
              </div>

              <div className="jx-form-actions">
                <Button type="submit" variant="primary" disabled={action.busy}>
                  {action.busy ? '正在保存…' : '保存连接与同步配置'}
                </Button>
              </div>
            </form>
          )}

          {tab === 'sso' && (
            <form className="jx-work-form jx-weaver-form" onSubmit={handleSave} aria-label="泛微单点登录配置">
              <div className="jx-split-panels">
                <article className="jx-service-card">
                  <h3><KeyRound size={16} aria-hidden /> 泛微单点登录协议与凭据</h3>
                  <label className="jx-inline-check">
                    <input
                      type="checkbox"
                      checked={draft.ssoEnabled}
                      onChange={e => setDraft({ ...draft, ssoEnabled: e.target.checked })}
                    />
                    启用「通过泛微 OA 登录」（开启并启用总开关后自动在企业登录页展示按钮）
                  </label>

                  <label>
                    单点登录协议模式
                    <SelectBox ariaLabel="单点登录协议模式"
                      value={draft.ssoMode}
                      change={v => switchSsoMode(v as WeaverSsoMode)}
                      items={[
                        { id: 'oauth2', name: '泛微统一认证中心 OAuth 2.0 授权码模式（推荐）' },
                        { id: 'e9_token', name: '泛微 E9 统一认证 Token 校验模式（/ssologin/checkToken）' },
                      ]}
                    />
                  </label>

                  <label>
                    认证应用标识 (Client ID / 系统标识)
                    <input
                      value={draft.ssoClientId}
                      onChange={e => setDraft({ ...draft, ssoClientId: e.target.value })}
                      placeholder="例如 jiangxin"
                    />
                  </label>

                  <label>
                    认证应用密钥 (Client Secret)
                    <input
                      type="password"
                      value={draft.ssoClientSecret}
                      onChange={e => setDraft({ ...draft, ssoClientSecret: e.target.value })}
                      placeholder={config.hasSsoSecret ? '已加密保存，留空保持原密钥不变' : '输入认证密钥（E9 Token 免密钥模式可留空）'}
                    />
                  </label>

                  {config.hasSsoSecret && (
                    <label className="jx-inline-check">
                      <input
                        type="checkbox"
                        checked={draft.clearSsoSecret}
                        onChange={e => setDraft({ ...draft, clearSsoSecret: e.target.checked })}
                      />
                      清除已保存的单点登录密钥
                    </label>
                  )}

                  <label>
                    泛微身份唯一标识字段
                    <SelectBox ariaLabel="泛微身份唯一标识字段"
                      value={draft.subjectField}
                      change={v => setDraft({ ...draft, subjectField: v as WeaverSubjectField })}
                      items={[
                        { id: 'loginid', name: '泛微登录账号 (loginid，推荐，与组织同步自动对齐)' },
                        { id: 'userid', name: '泛微内部人员 ID (userid)' },
                        { id: 'workcode', name: '员工工号 (workcode)' },
                      ]}
                    />
                  </label>

                  <label>
                    泛微授权跳转路径
                    <input
                      value={draft.authorizePath}
                      onChange={e => setDraft({ ...draft, authorizePath: e.target.value })}
                    />
                  </label>

                  <label>
                    {draft.ssoMode === 'e9_token' ? '泛微 SSO 令牌核验路径' : '泛微 Access Token 换取路径'}
                    <input
                      value={draft.tokenPath}
                      onChange={e => setDraft({ ...draft, tokenPath: e.target.value })}
                    />
                  </label>

                  {draft.ssoMode === 'oauth2' && (
                    <label>
                      泛微用户信息接口路径
                      <input
                        value={draft.profilePath}
                        onChange={e => setDraft({ ...draft, profilePath: e.target.value })}
                      />
                    </label>
                  )}
                </article>

                <article className="jx-service-card">
                  <h3><Unplug size={16} aria-hidden /> 登录回调地址与空间入口核对</h3>
                  <p className="jx-muted">
                    请将下方回调地址完整提供给泛微管理员，填入泛微「集成中心 → 统一认证中心 → 应用管理」的白名单回调地址中：
                  </p>
                  <div className="jx-work-toolbar">
                    <code>{config.callbackUri}</code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void copyText('callback', config.callbackUri)}
                      icon={copiedKey === 'callback' ? <Check size={14} /> : <Copy size={14} />}
                    >
                      {copiedKey === 'callback' ? '已复制' : '复制回调地址'}
                    </Button>
                  </div>
                  <div>
                    当前企业空间编码：<code>{config.tenantCode || '—'}</code>（空间名称：{config.spaceName || '—'}）
                  </div>
                  <p className="jx-muted">
                    员工在登录页切换到「企业 SSO」、输入企业空间编码 <code>{config.tenantCode || 'default'}</code>（或在「系统策略 → 登录方式」中将该空间设为默认企业域名）后，即可直接点击「{draft.displayName || '泛微 OA'}」按钮完成单点登录。
                  </p>
                  <p className="jx-muted">
                    已通过组织同步拉取入库的在职员工会自动预绑定泛微身份，首次点击「泛微 OA」即免注册直接进入对应组织岗位；离职人员（泛微状态 4–7）在同步时会自动禁用并实时吊销平台在线会话。
                  </p>
                </article>
              </div>

              <div className="jx-form-actions">
                <Button type="submit" variant="primary" disabled={action.busy}>
                  {action.busy ? '正在保存…' : '保存单点登录配置'}
                </Button>
              </div>
            </form>
          )}

          {tab === 'guide' && (
            <div className="jx-split-panels jx-weaver-guide">
              <article className="jx-service-card">
                <div className="jx-work-toolbar">
                  <h3><ShieldCheck size={16} aria-hidden /> 一、组织同步许可证与 IP 白名单（交由泛微 DBA / 运维）</h3>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void copyText('sql', registSql)}
                    icon={copiedKey === 'sql' ? <Check size={14} /> : <Copy size={14} />}
                  >
                    {copiedKey === 'sql' ? '已复制 SQL' : '复制建证 SQL'}
                  </Button>
                </div>
                <p className="jx-muted">
                  1. 在泛微 Ecology 9 数据库登记接口调用许可证 <code>APPID</code>（若后台无界面，由 DBA 执行以下语句）：
                </p>
                <pre className="jx-code-preview" aria-label="泛微许可证 SQL">{registSql}</pre>
                <p className="jx-muted">
                  2. 在泛微 <code>WEB-INF/prop/weaver_rest_token.properties</code> 或安全会话过滤器中确认 <code>/api/ec/dev/auth/regist</code>、<code>/api/ec/dev/auth/applytoken</code> 与 <code>/api/hrm/resful/*</code> 已开放接口鉴权。
                </p>
                <p className="jx-muted">
                  3. 在泛微后台「集成中心 → 组织人员同步 / HR RESTful 接口白名单」中，将匠心服务器出口公网/专网 IP 加入允许访问范围。
                </p>
              </article>

              <article className="jx-service-card">
                <h3><KeyRound size={16} aria-hidden /> 二、泛微单点登录接入参数（交由泛微 sysadmin）</h3>
                <p className="jx-muted">
                  请在泛微 E9 后台「后端应用中心 → 集成中心 → 统一认证中心（SSO）」登记第三方接入应用，将生成的凭据回填到本页「泛微单点登录 (SSO)」分栏：
                </p>
                <div>应用名称：<strong>匠心工业智能体平台</strong></div>
                <div>回调地址 (Redirect URI)：<code>{config.callbackUri}</code></div>
                <div>推荐协议：<strong>OAuth 2.0 授权码模式</strong>（或泛微 E9 <code>/ssologin/checkToken</code> 统一认证令牌模式）</div>
                <div>账号标识字段：<code>loginid</code>（与组织机构同步保持一致，实现零手工绑号）</div>
              </article>
            </div>
          )}
        </>
      )}
    </>
  )
}

export function WeaverQuickSyncModal({
  api, tenant, close, onSynced, navigate, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  close(): void
  onSynced(): void
  navigate(route: string): void
  onError(error: unknown): void
}) {
  const state = useWeaverConfig(api, tenant, onError)
  const action = useAction(onError)
  const [summary, setSummary] = useState<WeaverSyncSummary | null>(null)

  const config = state.data
  const ready = Boolean(config?.baseUrl && config?.syncAppId)

  function runSync() {
    setSummary(null)
    void action.run(async () => {
      const res = await required(api.syncWeaverDirectory)(tenant)
      setSummary(res.summary)
      state.refresh()
      if (res.ok) {
        onSynced()
      }
    })
  }

  return (
    <Modal open title="从泛微 OA 同步组织与人员" closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal">
      <PortalContainerProvider>
        <div className="jx-work-form">
          <WeaverReadStatus state={state} />
          {config && !ready && (
            <p>
              当前企业空间尚未完成泛微 Ecology 9 连接器配置（需填写泛微 OA 地址与组织同步许可证 <code>APPID</code>）。
            </p>
          )}
          {config && ready && (
            <>
              <div>泛微 OA 地址：<code>{config.baseUrl}</code></div>
              <div>
                当前已映射：分部 <strong>{config.mappedCounts.subcompanies}</strong> 个 · 部门 <strong>{config.mappedCounts.departments}</strong> 个 · 岗位 <strong>{config.mappedCounts.positions}</strong> 个 · 成员 <strong>{config.mappedCounts.members}</strong> 人
              </div>
              <div>
                上次同步时间：{config.lastSyncedAt ? formatDate(config.lastSyncedAt) : '尚未同步'}
              </div>
              <p className="jx-muted">
                同步将按拓扑顺序增量更新分部、部门、岗位及主次兼职人员，在职人员自动预绑定泛微单点登录身份，离职人员自动禁用并吊销在线会话。
              </p>
            </>
          )}
          {summary && (
            <div className="jx-work-status" role={summary.errorMessage ? 'alert' : 'status'}>
              {summary.errorMessage
                ? `同步失败：${summary.errorMessage}`
                : `同步完成：分部 ${summary.subcompanies} 个、部门 ${summary.departments} 个、岗位 ${summary.positions} 个、在职人员 ${summary.activeMembers} 人（离职禁用 ${summary.disabledMembers} 人，预绑定登录身份 ${summary.preboundIdentities} 人）。`}
            </div>
          )}
          {action.error && <p role="alert">{action.error}</p>}
          <div className="jx-form-actions">
            <Button type="button" variant="outline" disabled={action.busy} onClick={close}>关闭</Button>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => {
                close()
                navigate('weaver-connector')
              }}
            >
              连接器设置
            </Button>
            {ready && (
              <Button type="button" variant="primary" disabled={action.busy} onClick={runSync} icon={<RefreshCw size={14} />}>
                {action.busy ? '正在同步…' : '立即增量同步'}
              </Button>
            )}
          </div>
        </div>
      </PortalContainerProvider>
    </Modal>
  )
}
