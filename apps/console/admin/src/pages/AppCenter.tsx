import { applicationManifests, englishApps } from '../applications'
import { useContext, useEffect, useId, useMemo, useState } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AppWindow, Boxes, Check, CircleHelp, Copy, Cpu, ExternalLink, Factory, FileCog,
  Kanban, Layers, LayoutGrid, Leaf, PanelTop, Pencil, Pin, Plus, Puzzle, Search,
  ShieldCheck, Trash2, X, type LucideIcon,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  APP_CENTER_UPDATED_EVENT,
  ssoLaunchUrl,
  type AppCenterInput, type AppCenterItem, type ApplicationDeliveryMode,
  type ApplicationKind, type ApplicationOpenMode, type AuthorizedClientApp,
  type EnterpriseSpace, type OidcApplicationsOverview, type OperationsApi,
} from '../api'
import { defaultPluginRouteForApp, standaloneAppUrl } from '../console-route'
import {
  EmptyBox, field, FormValidationError, IconPickerBox,
  ReadStatus, renderMenuIcon, required, SelectBox,
  SpacePicker, useAction, useRead, useSpace, WorkbenchContext,
  WorkbenchForm, Workspace,
} from './workbench'

type ScopeFilter = 'all' | 'enabled' | 'builtin' | 'custom'
type SortMode = 'sort_asc' | 'sort_desc' | 'name_asc'

const PRESET_CATEGORIES: readonly { id: string; label: string; Icon: LucideIcon }[] = [
  { id: 'all', label: '全部分类', Icon: LayoutGrid },
  { id: '制造业', label: '制造业', Icon: Factory },
  { id: '设备运维', label: '设备运维', Icon: Cpu },
  { id: '质量追溯', label: '质量追溯', Icon: ShieldCheck },
  { id: '仓储物流', label: '仓储物流', Icon: Boxes },
  { id: '工程项目', label: '工程项目', Icon: Kanban },
  { id: '能源环保', label: '能源环保', Icon: Leaf },
  { id: '综合协同', label: '综合协同', Icon: Layers },
]

const englishCategories = new Map([
  ['全部分类', 'All categories'], ['制造业', 'Manufacturing'], ['设备运维', 'Maintenance'],
  ['质量追溯', 'Traceability'], ['仓储物流', 'Logistics'], ['工程项目', 'Projects'],
  ['能源环保', 'Energy'], ['综合协同', 'Collaboration'],
])

// 只翻译出厂名称，保留企业为应用设置的名称、标签与说明。
function displayName(app: AppCenterItem, en: boolean) {
  if (en && (applicationManifests.get(app.code)?.name === app.name ||
    (app.code === 'k3s_observability' && app.name === '节点与可观测中心') ||
    (app.code === 'dsh_client' && app.name === 'DSH 客户端') ||
    (app.code === 'prod_collab' && app.name === '生产协同应用'))) return englishApps[app.code] ?? app.name
  return app.name
}

const PRESET_TAGS = PRESET_CATEGORIES.filter(c => c.id !== 'all').map(c => c.label)

const APP_CODE_PATTERN = /^[a-z][a-z0-9._-]{1,47}$/

const CARD_TONES = ['blue', 'emerald', 'indigo', 'cyan', 'amber', 'orange', 'coral', 'navy'] as const
type CardTone = typeof CARD_TONES[number]

function pickCardTone(app: Pick<AppCenterItem, 'code' | 'kind'>): CardTone {
  const tone = applicationManifests.get(app.code)?.tone
  if (tone && CARD_TONES.includes(tone as CardTone)) return tone as CardTone
  if (app.code === 'dsh_client' || app.kind === 'client') return 'navy'
  let hash = 0
  for (let i = 0; i < app.code.length; i++) {
    hash = ((hash << 5) - hash + app.code.charCodeAt(i)) | 0
  }
  return CARD_TONES[Math.abs(hash) % CARD_TONES.length] ?? 'blue'
}

const englishDescriptions = new Map([
  ['面向企业全员默认开放的智能体工作台与桌面协同客户端。', 'AI workspace and desktop collaboration for everyone in the organization.'],
  ['官方应用版本分发、渠道灰度、离线包与终端设备远程运维中心（按企业空间独立开通，不在 DSH 客户端展示）。',
    'Distribute releases, manage staged rollouts and offline packages, and maintain devices remotely. Enabled per workspace, outside the DSH client.'],
  ['K3s 集群节点与单机服务器运行状态监控、Cordon 调度管控及 ELK、Prometheus、Grafana、OTel 全链路与 Aspire 多版本可观测中心。',
    'Monitor K3s nodes and servers, control scheduling and explore metrics, logs and traces with ELK, Prometheus, Grafana, OTel and Aspire.'],
  ['智搭业务应用菜单与数据权限配置', 'Configure application menus and data permissions.'],
])

function formatCardSummary(app: Pick<AppCenterItem, 'code' | 'description' | 'tags'>, en: boolean): string {
  const tagLine = (app.tags ?? []).filter(Boolean).map(tag => en ? englishCategories.get(tag) ?? tag : tag).join(' | ')
  const original = (app.description ?? '').trim()
  const desc = en ? englishDescriptions.get(original) ?? original : original
  if (tagLine && desc) return `${tagLine} · ${desc}`
  return desc || tagLine || (en ? 'No description' : '暂无应用描述')
}

function resolveDeliveryMode(app: Pick<AppCenterItem, 'code' | 'deliveryMode'>): ApplicationDeliveryMode {
  if (app.deliveryMode === 'builtin_plugin' || app.deliveryMode === 'remote_plugin' || app.deliveryMode === 'external_sso') {
    return app.deliveryMode
  }
  return applicationManifests.has(app.code) || app.code === 'mainSystem' ? 'builtin_plugin' : 'external_sso'
}

function resolveOpenMode(app: Pick<AppCenterItem, 'code' | 'deliveryMode' | 'openMode'>): ApplicationOpenMode {
  if (app.openMode === 'embed_menu' || app.openMode === 'new_tab') return app.openMode
  return resolveDeliveryMode(app) === 'external_sso' ? 'new_tab' : 'embed_menu'
}

// OrgApplicationInput 的可空构造参数也要显式提交。仅写入可编辑字段，不回传统计和授权标记。
function applicationUpdate(app: AppCenterItem, patch: Pick<AppCenterInput, 'enabled' | 'openMode' | 'pinned'>): Required<AppCenterInput> {
  return {
    code: app.code, name: app.name, kind: app.kind, icon: app.icon,
    entryUrl: app.entryUrl ?? null, oidcClientId: app.oidcClientId ?? null, accessPolicy: app.accessPolicy,
    description: app.description ?? '', tags: app.tags ?? [], sortOrder: app.sortOrder,
    enabled: app.enabled, pinned: app.pinned ?? false, deliveryMode: resolveDeliveryMode(app),
    openMode: resolveOpenMode(app), remoteEntry: app.remoteEntry ?? null, ...patch,
  }
}

function toAuthorizedBroadcast(items: readonly AppCenterItem[]): AuthorizedClientApp[] {
  return items
    .filter(a => a.code !== 'mainSystem')
    .map(a => ({
      code: a.code,
      name: a.name,
      kind: a.kind,
      icon: a.icon,
      entryUrl: a.entryUrl,
      description: a.description,
      enabled: a.enabled,
      deliveryMode: resolveDeliveryMode(a),
      openMode: resolveOpenMode(a),
      remoteEntry: a.remoteEntry ?? null,
    }))
}

export function AppCenter({
  api,
  oidcApplications,
  navigate,
  onAccessError,
}: JxPageProps & {
  api: Partial<OperationsApi>
  oidcApplications?(signal?: AbortSignal): Promise<OidcApplicationsOverview>
}) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)

  const en = useContext(WorkbenchContext)?.locale === 'en'
  return <Workspace title={en ? 'App Center' : '应用中心'}>
    <ReadStatus state={spaces} />
    {tenant ? (
      <AppCenterWorkbench
        key={tenant}
        tenant={tenant}
        spaces={items}
        locked={locked}
        selectSpace={select}
        isPlatformOperator={!locked}
        api={api}
        oidcApplications={oidcApplications}
        navigate={navigate}
        onError={onAccessError}
      />
    ) : !spaces.pending && <EmptyBox label={en ? 'No workspaces' : '暂无企业空间'} />}
  </Workspace>
}

function AppCenterWorkbench({
  tenant,
  spaces,
  locked,
  selectSpace,
  isPlatformOperator,
  api,
  oidcApplications,
  navigate,
  onError,
}: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  isPlatformOperator: boolean
  api: Partial<OperationsApi>
  oidcApplications?(signal?: AbortSignal): Promise<OidcApplicationsOverview>
  navigate(route: string): void
  onError(error: unknown): void
}) {
  const ctx = useContext(WorkbenchContext)
  const en = ctx?.locale === 'en'
  const scopeSelectId = useId()
  const sortSelectId = useId()
  const [categoryTab, setCategoryTab] = useState<string>('all')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [sortMode, setSortMode] = useState<SortMode>('sort_asc')
  const [keyword, setKeyword] = useState('')
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; target?: AppCenterItem } | null>(null)
  const [details, setDetails] = useState<AppCenterItem | null>(null)
  const [deleting, setDeleting] = useState<AppCenterItem | null>(null)
  const cardAction = useAction(onError)

  const appsState = useRead(
    JSON.stringify(['app-center', tenant]),
    signal => api.apps?.(tenant, signal),
    onError,
  )

  // 将当前空间最新应用安装态与打开方式实时广播给 ConsoleShell，实现一键安装即挂载为系统菜单
  useEffect(() => {
    if (!appsState.data?.items) return
    window.dispatchEvent(new CustomEvent(APP_CENTER_UPDATED_EVENT, {
      detail: { tenantId: tenant, apps: toAuthorizedBroadcast(appsState.data.items) },
    }))
  }, [tenant, appsState.data?.items])

  const visibleApps = useMemo(
    () => (appsState.data?.items ?? []).filter(a => a.code !== 'mainSystem'),
    [appsState.data?.items],
  )

  const categoryTabs = useMemo(() => {
    const known = new Set(PRESET_CATEGORIES.map(c => c.id))
    const extras: { id: string; label: string; Icon: LucideIcon }[] = []
    for (const app of visibleApps) {
      for (const tag of app.tags ?? []) {
        if (tag && !known.has(tag)) {
          known.add(tag)
          extras.push({ id: tag, label: tag, Icon: Layers })
        }
      }
    }
    return [...PRESET_CATEGORIES, ...extras]
  }, [visibleApps])

  const kw = keyword.trim().toLocaleLowerCase()

  const filteredApps = useMemo(() => {
    const list = visibleApps.filter(app => {
      if (categoryTab !== 'all' && !(app.tags ?? []).includes(categoryTab)) return false
      if (scopeFilter === 'enabled' && !app.enabled) return false
      if (scopeFilter === 'builtin' && !app.isBuiltin) return false
      if (scopeFilter === 'custom' && app.isBuiltin) return false
      if (kw) {
        const hay = `${displayName(app, en)} ${formatCardSummary(app, en)} ${app.name} ${app.code} ${app.oidcClientId ?? ''} ${(app.tags ?? []).join(' ')} ${app.description}`.toLocaleLowerCase()
        if (!hay.includes(kw)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      if (pinDiff !== 0) return pinDiff
      if (sortMode === 'sort_desc') return (b.sortOrder ?? 0) - (a.sortOrder ?? 0) || a.code.localeCompare(b.code)
      if (sortMode === 'name_asc') return displayName(a, en).localeCompare(displayName(b, en), en ? 'en' : 'zh-CN')
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.code.localeCompare(b.code)
    })
  }, [visibleApps, categoryTab, scopeFilter, sortMode, kw, en])

  function appSelfAuthSection(code: string): string | null {
    if (code === 'ai_gateway' && applicationManifests.has('compute_inference')) return defaultPluginRouteForApp(code)
    const manifest = applicationManifests.get(code)
    if (!manifest) return null
    const authMenu = manifest.menus.find(m => m.id.endsWith('-permissions') || m.id.endsWith('-settings'))
    return authMenu?.id ?? manifest.entryRoute
  }

  function openAppMenus(app: AppCenterItem) {
    const selfAuth = appSelfAuthSection(app.code)
    if (selfAuth) {
      if (resolveOpenMode(app) === 'new_tab') {
        window.open(standaloneAppUrl(app.code, selfAuth), '_blank', 'noopener,noreferrer')
      } else {
        navigate(selfAuth)
      }
      return
    }
    ctx?.setFocusedAppCode?.(app.code)
    navigate('menus')
  }

  function updateApp(app: AppCenterItem, patch: Pick<AppCenterInput, 'enabled' | 'openMode' | 'pinned'>) {
    return cardAction.run(async () => {
      const input = applicationUpdate(app, patch)
      const saved = await required(api.saveApp)(tenant, input, app.code)
      const merged = (appsState.data?.items ?? []).map(item => item.code === app.code ? { ...item, ...input, ...saved } : item)
      window.dispatchEvent(new CustomEvent(APP_CENTER_UPDATED_EVENT, {
        detail: { tenantId: tenant, apps: toAuthorizedBroadcast(merged) },
      }))
      appsState.refresh()
    })
  }

  function launchApp(app: AppCenterItem) {
    const delivery = resolveDeliveryMode(app)
    const openMode = resolveOpenMode(app)
    if (delivery === 'builtin_plugin' || delivery === 'remote_plugin') {
      if (openMode === 'embed_menu') {
        navigate(defaultPluginRouteForApp(app.code, app.entryUrl))
      } else {
        window.open(standaloneAppUrl(app.code, defaultPluginRouteForApp(app.code, app.entryUrl)), '_blank', 'noopener,noreferrer')
      }
      return
    }
    if (app.entryUrl) {
      window.open(ssoLaunchUrl(app.entryUrl), '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <section className="jx-appcenter-surface" aria-label={en ? 'App catalog' : '应用目录'}>
      <div className="jx-appcenter-chipbar">
        <nav className="jx-appcenter-tabs" aria-label={en ? 'App categories' : '应用分类标签'}>
          {categoryTabs.map(({ id, label }) => {
            const active = categoryTab === id
            return (
              <button
                key={id}
                type="button"
                className="jx-appcenter-tab"
                data-active={active || undefined}
                aria-pressed={active}
                onClick={() => setCategoryTab(id)}
              >
                <span>{en ? englishCategories.get(label) ?? label : label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      <header className="jx-appcenter-topbar">
        <div className="jx-appcenter-topbar-left">
          <div className="jx-appcenter-section-heading">
            <h2 className="jx-appcenter-section-title">{en ? 'Apps' : '应用'}</h2>
            <span className="jx-appcenter-section-sep" aria-hidden />
            <span className="jx-appcenter-section-sub">{en ? 'Business applications' : '通过业务应用提升企业效能'}</span>
          </div>
          {(!locked || spaces.length > 1) && (
            <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
          )}
        </div>

        <div className="jx-appcenter-topbar-right">
          <div className="jx-appcenter-filter-select">
            <label className="jx-sr-only" htmlFor={scopeSelectId}>{en ? 'App source' : '应用来源筛选'}</label>
            <SelectBox
              id={scopeSelectId}
              compact
              value={scopeFilter}
              change={val => setScopeFilter((val || 'all') as ScopeFilter)}
              items={[
                { id: 'all', name: en ? 'All sources' : '全部来源' },
                { id: 'enabled', name: en ? 'Enabled' : '已启用' },
                { id: 'builtin', name: en ? 'Built-in' : '官方内置' },
                { id: 'custom', name: en ? 'Custom' : '自定义接入' },
              ]}
            />
          </div>

          <div className="jx-appcenter-filter-select">
            <label className="jx-sr-only" htmlFor={sortSelectId}>{en ? 'Sort apps' : '应用排序方式'}</label>
            <SelectBox
              id={sortSelectId}
              compact
              value={sortMode}
              change={val => setSortMode((val || 'sort_asc') as SortMode)}
              items={[
                { id: 'sort_asc', name: en ? 'Ascending' : '按排序升序' },
                { id: 'sort_desc', name: en ? 'Descending' : '按排序降序' },
                { id: 'name_asc', name: en ? 'By name' : '按名称排序' },
              ]}
            />
          </div>

          <label className="jx-appcenter-search-pill">
            <input
              type="search"
              aria-label={en ? 'Search apps' : '搜索应用'}
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder={en ? 'Search apps' : '搜索应用'}
            />
            <Search size={14} aria-hidden />
          </label>

          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={15} />}
            onClick={() => setEditor({ mode: 'create' })}
          >
            {en ? 'Create app' : '创建应用'}
          </Button>
        </div>
      </header>

      <ReadStatus state={appsState} />
      {cardAction.error && <p className="jx-work-status" role="alert">{cardAction.error}</p>}

      {filteredApps.length === 0 && !appsState.pending ? (
        <div className="jx-appcenter-empty">
          <EmptyBox label={en ? 'No apps found' : '暂无数据'} />
        </div>
      ) : (
        <div className="jx-appcenter-grid" role="list" aria-label={en ? 'App list' : '应用列表'}>
          {filteredApps.map(app => {
            const delivery = resolveDeliveryMode(app)
            const openMode = resolveOpenMode(app)
            const isPluginApp = delivery === 'builtin_plugin' || delivery === 'remote_plugin'
            const isCoreClient = app.code === 'dsh_client'
            const canEdit = !isCoreClient && (!app.operatorControlled || isPlatformOperator)
            const canToggleProvision = !isCoreClient && (!app.operatorControlled || isPlatformOperator)
            const isCustom = !app.isBuiltin && !app.operatorControlled
            const hasMenus = (app.totalNodeCount ?? app.menuCount ?? 0) > 0
            const canDelete = isCustom && !hasMenus
            const canLaunch = app.enabled && (isPluginApp || Boolean(app.entryUrl))
            const externalHref = !isPluginApp && app.entryUrl ? ssoLaunchUrl(app.entryUrl) : ''
            const pluginNewTabHref = isPluginApp ? standaloneAppUrl(app.code, defaultPluginRouteForApp(app.code, app.entryUrl)) : ''

            const launchDisabledReason = !app.enabled
              ? (isPluginApp ? '请先点击「安装」启用该应用插件' : '该应用当前未开通或已停用')
              : (app.kind === 'client' ? '桌面客户端应用，请从桌面端启动' : '尚未配置应用URL')

            const deleteTitle = !isCustom
              ? '系统内置或官方应用不可删除'
              : hasMenus
                ? '请先在菜单与权限中清空该应用下的菜单节点后再删除'
                : '删除应用'

            return (
              <article
                key={app.code}
                role="listitem"
                className="jx-appcenter-card"
                data-disabled={!app.enabled || undefined}
                data-pinned={app.pinned || undefined}
              >
                <div className="jx-appcenter-card-head">
                  <button type="button" className="jx-appcenter-icon-tile" data-tone={pickCardTone(app)}
                    aria-label={en ? `${displayName(app, en)} details` : `${app.name} 详情`} onClick={() => setDetails(app)}>
                    {renderMenuIcon(app.icon || 'bi:grid-1x2-fill', 22)}
                  </button>

                  <div className="jx-appcenter-card-top-right">
                    <div className="jx-appcenter-hover-tools" aria-label={`${app.name} 管理操作`}>
                      <button
                        type="button"
                        className="jx-appcenter-tool-btn"
                        data-pinned={app.pinned || undefined}
                        disabled={cardAction.busy}
                        aria-label={en ? (app.pinned ? 'Unpin' : 'Pin') : (app.pinned ? '取消置顶' : '置顶')}
                        title={en ? (app.pinned ? 'Unpin' : 'Pin') : (app.pinned ? '取消置顶' : '置顶')}
                        onClick={() => void updateApp(app, { pinned: !app.pinned })}
                      >
                        <Pin size={13} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="jx-appcenter-tool-btn"
                        disabled={appSelfAuthSection(app.code) !== null && !app.enabled}
                        aria-label={appSelfAuthSection(app.code) ? '应用内授权' : '菜单与权限'}
                        title={
                          appSelfAuthSection(app.code)
                            ? (app.enabled ? '前往该应用内部独立管理角色与功能授权' : '请先安装启用该应用后再进入应用内授权')
                            : '菜单与权限'
                        }
                        onClick={() => openAppMenus(app)}
                      >
                        <FileCog size={13} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="jx-appcenter-tool-btn"
                        disabled={!canEdit}
                        aria-label="编辑应用"
                        title={canEdit ? '编辑应用（打开方式 / 标签 / 状态）' : '当前应用配置受平台保护'}
                        onClick={() => setEditor({ mode: 'edit', target: app })}
                      >
                        <Pencil size={13} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="jx-appcenter-tool-btn is-danger"
                        disabled={!canDelete}
                        aria-label="删除"
                        title={deleteTitle}
                        onClick={() => setDeleting(app)}
                      >
                        <Trash2 size={13} aria-hidden />
                      </button>
                    </div>

                    {!app.enabled ? (
                      canToggleProvision ? (
                        <button
                          type="button"
                          className="jx-appcenter-cta-btn is-provision"
                          disabled={cardAction.busy}
                          title={isPluginApp ? '一键安装并挂载为系统菜单（免二次登录）' : '点击为当前企业空间开通该应用'}
                          onClick={() => void updateApp(app, { enabled: true })}
                        >
                          {en ? (isPluginApp ? 'Install' : 'Enable') : (isPluginApp ? '安装' : '为本空间开通')}
                        </button>
                      ) : (
                        <span className="jx-appcenter-cta-btn is-muted">{en ? 'Not installed' : '未安装'}</span>
                      )
                    ) : canLaunch && isPluginApp && openMode === 'embed_menu' ? (
                      <button
                        type="button"
                        className="jx-appcenter-cta-btn"
                        aria-label={en ? 'Open app' : '访问应用'}
                        title="在系统菜单中直接打开（免登录）"
                        onClick={() => navigate(defaultPluginRouteForApp(app.code, app.entryUrl))}
                      >
                        {en ? 'Open' : '打开'}
                      </button>
                    ) : canLaunch && isPluginApp && openMode === 'new_tab' ? (
                      <a
                        className="jx-appcenter-cta-btn"
                        href={pluginNewTabHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={en ? 'Open app' : '访问应用'}
                        title="在新标签页独立工作区打开（免登录）"
                      >
                        {en ? 'Open' : '打开'}
                      </a>
                    ) : canLaunch && externalHref ? (
                      <a
                        className="jx-appcenter-cta-btn"
                        href={externalHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={en ? 'Open app' : '访问应用'}
                        title="单点登录访问应用"
                      >
                        {en ? 'Open' : '打开'}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="jx-appcenter-cta-btn is-muted"
                        disabled
                        aria-label={en ? 'Open app' : '访问应用'}
                        title={launchDisabledReason}
                      >
                        {en ? (app.kind === 'client' ? 'Desktop' : 'Unavailable') : (app.kind === 'client' ? '桌面端' : '不可用')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="jx-appcenter-card-body">
                  <div className="jx-appcenter-card-title-row">
                    <h3 title={displayName(app, en)}><button type="button" className="jx-appcenter-title-button"
                      onClick={() => setDetails(app)}>{displayName(app, en)}</button></h3>
                    {app.isBuiltin && app.kind === 'official' && (
                      <span className="jx-appcenter-badge is-gold">{en ? 'Official' : '官方'}</span>
                    )}
                    {app.enabled && isPluginApp && (
                      <button
                        type="button"
                        className="jx-appcenter-mode-pill"
                        disabled={cardAction.busy}
                        title={en ? 'Toggle between menu and new tab' : '点击切换「嵌入系统菜单」或「新页面打开」'}
                        onClick={e => {
                          e.stopPropagation()
                          void updateApp(app, { openMode: openMode === 'embed_menu' ? 'new_tab' : 'embed_menu' })
                        }}
                      >
                        {en ? (openMode === 'embed_menu' ? 'In menu' : 'New tab') : (openMode === 'embed_menu' ? '嵌入菜单' : '新页面打开')}
                      </button>
                    )}
                  </div>
                  <p className="jx-appcenter-card-desc" title={formatCardSummary(app, en)}>
                    {formatCardSummary(app, en)}
                  </p>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {details && (
        <Modal open title={`应用详情 · ${details.name}`} className="jx-work-modal jx-appcenter-modal"
          closeLabel="关闭" onClose={() => setDetails(null)}>
          <div className="jx-app-details">
            <div className="jx-app-details-head">
              <span className="jx-appcenter-icon-tile" data-tone={pickCardTone(details)}>{renderMenuIcon(details.icon, 24)}</span>
              <div><strong>{details.name}</strong><p>{details.description || '暂无应用描述'}</p></div>
            </div>
            <dl>
              <dt>开通状态</dt><dd>{details.enabled ? '已启用' : '未启用'}</dd>
              <dt>分类标签</dt><dd>{details.tags?.join(' · ') || '未分类'}</dd>
              <dt>接入方式</dt><dd>{details.kind === 'client' ? '桌面客户端'
                : ({ builtin_plugin: '平台内置插件', remote_plugin: '远程插件', external_sso: '外部应用' })[resolveDeliveryMode(details)]}</dd>
              <dt>打开方式</dt><dd>{details.kind === 'client' ? '从桌面端启动'
                : resolveOpenMode(details) === 'embed_menu' ? '嵌入菜单' : '新页面打开'}</dd>
              <dt>访问范围</dt><dd>{({ admin_only: '仅管理员', all_members_default: '全部成员', role_granted: '授权角色' })[details.accessPolicy]}</dd>
              {details.kind !== 'client' && resolveDeliveryMode(details) === 'external_sso' &&
                <><dt>应用地址</dt><dd>{details.entryUrl || '尚未配置'}</dd></>}
            </dl>
            <div className="jx-form-actions">
              <Button variant="outline" disabled={appSelfAuthSection(details.code) !== null && !details.enabled}
                onClick={() => { setDetails(null); openAppMenus(details) }}>
                {appSelfAuthSection(details.code) ? '应用内授权' : '菜单与权限'}
              </Button>
              {details.code !== 'dsh_client' && (!details.operatorControlled || isPlatformOperator) &&
                <Button variant="outline" onClick={() => { setEditor({ mode: 'edit', target: details }); setDetails(null) }}>编辑应用</Button>}
              {details.enabled && (resolveDeliveryMode(details) !== 'external_sso' || details.entryUrl) &&
                <Button variant="primary" onClick={() => { setDetails(null); launchApp(details) }}>访问应用</Button>}
            </div>
          </div>
        </Modal>
      )}

      {editor && (
        <AppFormModal
          api={api}
          tenant={tenant}
          isPlatformOperator={isPlatformOperator}
          oidcApplications={oidcApplications}
          editing={editor.target}
          close={() => setEditor(null)}
          saved={() => appsState.refresh()}
          onError={onError}
        />
      )}

      {deleting && (
        <WorkbenchForm
          title="删除应用"
          close={() => setDeleting(null)}
          onError={onError}
          submitLabel="删除"
          submit={async () => {
            await required(api.deleteApp)(tenant, deleting.code)
            appsState.refresh()
          }}
        >
          <p>确认从当前企业空间移除应用「{deleting.name} ({deleting.code})」？</p>
        </WorkbenchForm>
      )}
    </section>
  )
}

function AppFormModal({
  api,
  tenant,
  isPlatformOperator,
  oidcApplications,
  editing,
  close,
  saved,
  onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  isPlatformOperator: boolean
  oidcApplications?(signal?: AbortSignal): Promise<OidcApplicationsOverview>
  editing?: AppCenterItem
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const iconFieldId = useId()
  const oidcSelectId = useId()
  const initialDelivery = editing ? resolveDeliveryMode(editing) : 'external_sso'
  const [kind] = useState<ApplicationKind>(editing?.kind ?? 'external')
  const [deliveryMode, setDeliveryMode] = useState<ApplicationDeliveryMode>(initialDelivery)
  const [openMode, setOpenMode] = useState<ApplicationOpenMode>(() =>
    editing ? resolveOpenMode(editing) : 'new_tab',
  )
  const [remoteEntry, setRemoteEntry] = useState<string>(editing?.remoteEntry ?? '')
  const [icon, setIcon] = useState<string>(editing?.icon ?? 'bi:box-seam-fill')
  const [tags, setTags] = useState<string[]>(() => editing?.tags ?? [])
  const [tagDraft, setTagDraft] = useState('')
  const [entryUrl, setEntryUrl] = useState<string>(editing?.entryUrl ?? '')
  const [copied, setCopied] = useState(false)
  const [oidcClientId, setOidcClientId] = useState<string>(editing?.oidcClientId ?? '')
  const [enabled, setEnabled] = useState<boolean>(editing?.enabled ?? true)

  const isPlugin = deliveryMode === 'builtin_plugin' || deliveryMode === 'remote_plugin'

  const oidcState = useRead(
    !isPlugin && isPlatformOperator && oidcApplications ? 'app-center-oidc-clients' : '',
    signal => (!isPlugin && isPlatformOperator && oidcApplications ? oidcApplications(signal) : Promise.resolve(undefined)),
    () => { /* 非平台超管无法读取全局 OIDC 客户端列表时允许直接手动填写 client_id */ },
  )

  const oidcOptions = [
    { id: '', name: '暂不绑定 OIDC 客户端' },
    ...(oidcState.data?.applications ?? []).map(c => ({
      id: c.clientId,
      name: `${c.displayName} (${c.clientId})`,
    })),
    ...(oidcClientId && !(oidcState.data?.applications ?? []).some(c => c.clientId === oidcClientId)
      ? [{ id: oidcClientId, name: oidcClientId }]
      : []),
  ]

  function toggleTag(tag: string) {
    const clean = tag.trim()
    if (!clean) return
    setTags(prev =>
      prev.includes(clean)
        ? prev.filter(t => t !== clean)
        : prev.length >= 8
          ? prev
          : [...prev, clean],
    )
  }

  function addDraftTag() {
    const clean = tagDraft.trim()
    if (!clean) return
    if (!tags.includes(clean) && tags.length < 8) {
      setTags(prev => [...prev, clean])
    }
    setTagDraft('')
  }

  const trimmedUrl = entryUrl.trim()
  const previewUrl = isPlugin && editing
    ? standaloneAppUrl(editing.code)
    : trimmedUrl
  const canPreviewUrl = Boolean(previewUrl) && (previewUrl.startsWith('/') || /^https?:\/\//i.test(previewUrl))

  return <WorkbenchForm
    title={editing ? '编辑应用' : '创建应用'}
    submitLabel="确定"
    modalClassName="jx-appcenter-modal"
    close={close}
    onError={onError}
    submit={async form => {
      const name = field(form, 'name')
      if (!name) throw new FormValidationError('请输入应用名称。')
      const rawCode = editing ? editing.code : field(form, 'code').toLowerCase()
      if (!editing && rawCode && !APP_CODE_PATTERN.test(rawCode)) {
        throw new FormValidationError('应用编码须以小写字母开头（2-48 位），仅允许小写字母、数字、点、下划线或连字符。')
      }
      if (!icon) throw new FormValidationError('请选择应用图标。')
      if (!isPlugin && trimmedUrl && !trimmedUrl.startsWith('/') && !/^https?:\/\//i.test(trimmedUrl)) {
        throw new FormValidationError('应用URL须以 https://、http:// 或 / 开头。')
      }
      const cleanRemote = remoteEntry.trim()
      if (deliveryMode === 'remote_plugin' && cleanRemote && !cleanRemote.startsWith('/remotes/')) {
        throw new FormValidationError('远程插件包入口须以 /remotes/ 开头（如 /remotes/mes/client.js）。')
      }
      const manualOidc = field(form, 'manualOidcClientId')
      const finalOidc = isPlugin ? (editing?.oidcClientId ?? null) : ((manualOidc || oidcClientId).trim() || null)
      const payload: AppCenterInput = {
        code: rawCode,
        pinned: editing?.pinned ?? false,
        name,
        kind: editing?.isBuiltin ? editing.kind : kind,
        icon,
        accessPolicy: editing?.accessPolicy ?? 'role_granted',
        oidcClientId: finalOidc,
        entryUrl: isPlugin ? (editing?.entryUrl ?? null) : (trimmedUrl || null),
        enabled,
        sortOrder: Number(field(form, 'sortOrder') || '0'),
        description: editing?.description ?? '',
        tags,
        deliveryMode: editing?.isBuiltin ? initialDelivery : deliveryMode,
        openMode,
        remoteEntry: deliveryMode === 'remote_plugin' ? (cleanRemote || null) : null,
      }
      await required(api.saveApp)(tenant, payload, editing?.code)
      saved()
    }}
  >
    <div className="jx-h-form jx-appcenter-form">
      <label>
        <span className="jx-h-label" data-required>应用名称</span>
        <input name="name" defaultValue={editing?.name ?? ''} maxLength={50} required placeholder="请输入" />
      </label>

      <label>
        <span className="jx-h-label">应用编码</span>
        <input
          name="code"
          defaultValue={editing?.code ?? ''}
          disabled={Boolean(editing)}
          maxLength={48}
          placeholder="请输入，留空自动生成"
        />
      </label>

      {!editing?.isBuiltin && (
        <div className="jx-field jx-appcenter-mode-field">
          <label>接入形态</label>
          <div className="jx-appcenter-openmode-cards" role="radiogroup" aria-label="接入形态">
            <button
              type="button"
              role="radio"
              aria-checked={deliveryMode === 'remote_plugin'}
              className="jx-appcenter-openmode-card"
              onClick={() => {
                setDeliveryMode('remote_plugin')
                setOpenMode('embed_menu')
              }}
            >
              <Puzzle size={15} aria-hidden />
              <div>
                <strong>平台原生插件</strong>
                <small>同源插件，免登录</small>
              </div>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={deliveryMode === 'external_sso'}
              className="jx-appcenter-openmode-card"
              onClick={() => {
                setDeliveryMode('external_sso')
                setOpenMode('new_tab')
              }}
            >
              <ExternalLink size={15} aria-hidden />
              <div>
                <strong>外链单点应用</strong>
                <small>通过单点登录访问独立站点</small>
              </div>
            </button>
          </div>
        </div>
      )}

      {(isPlugin || deliveryMode === 'external_sso') && (
        <div className="jx-field jx-appcenter-mode-field">
          <label>打开方式</label>
          <div className="jx-appcenter-openmode-cards" role="radiogroup" aria-label="打开方式">
            <button
              type="button"
              role="radio"
              aria-checked={openMode === 'embed_menu'}
              disabled={!isPlugin}
              className="jx-appcenter-openmode-card"
              title={!isPlugin ? '外链独立站点仅支持新页面打开；切换为平台原生插件后可嵌入系统菜单' : undefined}
              onClick={() => setOpenMode('embed_menu')}
            >
              <PanelTop size={15} aria-hidden />
              <div>
                <strong>嵌入系统菜单</strong>
                <small>从顶栏和侧栏进入</small>
              </div>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={openMode === 'new_tab'}
              className="jx-appcenter-openmode-card"
              onClick={() => setOpenMode('new_tab')}
            >
              <AppWindow size={15} aria-hidden />
              <div>
                <strong>新页面打开</strong>
                <small>{isPlugin ? '独立工作区，免登录' : '新标签页单点登录'}</small>
              </div>
            </button>
          </div>
        </div>
      )}

      <div className="jx-field jx-appcenter-tag-field">
        <label>应用标签</label>
        <div className="jx-appcenter-tag-editor">
          <div className="jx-appcenter-tag-selected">
            {tags.map(tag => (
              <span key={tag} className="jx-appcenter-tag-chip">
                {tag}
                <button type="button" aria-label={`移除标签 ${tag}`} onClick={() => toggleTag(tag)}>
                  <X size={12} aria-hidden />
                </button>
              </span>
            ))}
            <span className="jx-appcenter-tag-input-wrap">
              <input
                type="text"
                aria-label="应用标签"
                value={tagDraft}
                maxLength={24}
                placeholder={tags.length === 0 ? '输入标签，回车添加' : '添加标签…'}
                onChange={e => setTagDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addDraftTag()
                  }
                }}
              />
            </span>
          </div>
          <div className="jx-appcenter-tag-suggestions">
            {PRESET_TAGS.map(tag => {
              const selected = tags.includes(tag)
              return (
                <button
                  key={tag}
                  type="button"
                  className="jx-appcenter-tag-suggest"
                  data-selected={selected || undefined}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="jx-field jx-appcenter-icon-field">
        <label htmlFor={iconFieldId} data-required>应用图标</label>
        <IconPickerBox id={iconFieldId} variant="tile" value={icon} change={setIcon} placeholder="请选择图标" />
      </div>

      {deliveryMode === 'remote_plugin' && (
        <label>
          <span className="jx-h-label">插件包路径</span>
          <input
            name="remoteEntry"
            aria-label="插件包路径"
            value={remoteEntry}
            onChange={e => setRemoteEntry(e.target.value)}
            maxLength={300}
            placeholder="留空默认 /remotes/{应用编码}/client.js"
          />
        </label>
      )}

      {!isPlugin ? (
        <div className="jx-field">
          <label htmlFor="jx-app-url-input" className="jx-appcenter-url-label">
            <span>应用URL</span>
            <span
              className="jx-appcenter-help-tip"
              title="填写外部 Web 应用入口地址（如 https://mes.example.com）。从应用中心点击访问时将自动携带当前身份完成单点登录。"
            >
              <CircleHelp size={13} aria-hidden />
            </span>
          </label>
          <div className="jx-appcenter-url-row">
            <input
              id="jx-app-url-input"
              name="entryUrl"
              aria-label="应用URL"
              value={entryUrl}
              onChange={e => setEntryUrl(e.target.value)}
              maxLength={500}
              placeholder="请输入"
            />
            <button
              type="button"
              className="jx-appcenter-url-btn"
              disabled={!canPreviewUrl}
              onClick={() => {
                if (canPreviewUrl) window.open(ssoLaunchUrl(previewUrl), '_blank', 'noopener,noreferrer')
              }}
            >
              <ExternalLink size={13} aria-hidden />
              <span>打开</span>
            </button>
            <button
              type="button"
              className="jx-appcenter-url-btn"
              disabled={!previewUrl}
              onClick={() => {
                if (!previewUrl) return
                void navigator.clipboard?.writeText(previewUrl)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          </div>
        </div>
      ) : editing && (
        <div className="jx-field">
          <label className="jx-appcenter-url-label">
            <span>独立工作区</span>
          </label>
          <div className="jx-appcenter-url-row">
            <input
              readOnly
              aria-label="应用URL"
              value={previewUrl}
            />
            <button
              type="button"
              className="jx-appcenter-url-btn"
              onClick={() => window.open(previewUrl, '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink size={13} aria-hidden />
              <span>打开</span>
            </button>
            <button
              type="button"
              className="jx-appcenter-url-btn"
              onClick={() => {
                void navigator.clipboard?.writeText(location.origin + previewUrl)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          </div>
        </div>
      )}

      {!isPlugin && (oidcState.data ? (
        <div className="jx-field">
          <label htmlFor={oidcSelectId}>关联 OIDC</label>
          <SelectBox
            id={oidcSelectId}
            value={oidcClientId}
            change={setOidcClientId}
            items={oidcOptions}
            placeholder="可选绑定单点登录 Client ID"
          />
        </div>
      ) : (
        <label>
          <span className="jx-h-label">关联 OIDC</span>
          <input
            name="manualOidcClientId"
            defaultValue={editing?.oidcClientId ?? ''}
            maxLength={64}
            placeholder="可选填写单点登录 Client ID"
          />
        </label>
      ))}

      <label>
        <span className="jx-h-label">排序</span>
        <input type="number" name="sortOrder" min={0} max={999999} defaultValue={String(editing?.sortOrder ?? 0)} />
      </label>

      {editing && (
        <div className="jx-h-row">
          <span className="jx-h-label">{isPlugin ? '安装启用' : '启用状态'}</span>
          <div><Switch checked={enabled} onChange={setEnabled} label="启用状态" /></div>
        </div>
      )}
    </div>
  </WorkbenchForm>
}
