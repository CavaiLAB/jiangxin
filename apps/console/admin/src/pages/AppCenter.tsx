import { applicationManifests } from '../applications'
import { useContext, useEffect, useId, useMemo, useState } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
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
  { id: 'all', label: '全部应用', Icon: LayoutGrid },
  { id: '制造业', label: '制造业', Icon: Factory },
  { id: '设备运维', label: '设备运维', Icon: Cpu },
  { id: '质量追溯', label: '质量追溯', Icon: ShieldCheck },
  { id: '仓储物流', label: '仓储物流', Icon: Boxes },
  { id: '工程项目', label: '工程项目', Icon: Kanban },
  { id: '能源环保', label: '能源环保', Icon: Leaf },
  { id: '综合协同', label: '综合协同', Icon: Layers },
]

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

function formatCardSummary(app: Pick<AppCenterItem, 'code' | 'description' | 'tags'>): string {
  const tagLine = (app.tags ?? []).filter(Boolean).join(' | ')
  const desc = (app.description ?? '').trim()
  if (tagLine && desc) return `${tagLine} · ${desc}`
  return desc || tagLine || app.code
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

  return <Workspace title="应用中心">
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
    ) : !spaces.pending && <EmptyBox label="暂无企业空间" />}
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
  const scopeSelectId = useId()
  const sortSelectId = useId()
  const [categoryTab, setCategoryTab] = useState<string>('all')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [sortMode, setSortMode] = useState<SortMode>('sort_asc')
  const [keyword, setKeyword] = useState('')
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; target?: AppCenterItem } | null>(null)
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
        const hay = `${app.name} ${app.code} ${app.oidcClientId ?? ''} ${(app.tags ?? []).join(' ')} ${app.description}`.toLocaleLowerCase()
        if (!hay.includes(kw)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      if (pinDiff !== 0) return pinDiff
      if (sortMode === 'sort_desc') return (b.sortOrder ?? 0) - (a.sortOrder ?? 0) || a.code.localeCompare(b.code)
      if (sortMode === 'name_asc') return a.name.localeCompare(b.name, 'zh-CN')
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.code.localeCompare(b.code)
    })
  }, [visibleApps, categoryTab, scopeFilter, sortMode, kw])

  function appSelfAuthSection(code: string): string | null {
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

  async function togglePin(app: AppCenterItem) {
    await cardAction.run(async () => {
      await required(api.saveApp)(tenant, { name: app.name, pinned: !app.pinned }, app.code)
      appsState.refresh()
    })
  }

  async function toggleInstall(app: AppCenterItem, openAfterInstall = false) {
    await cardAction.run(async () => {
      const nextEnabled = !app.enabled
      const saved = await required(api.saveApp)(
        tenant,
        { name: app.name, enabled: nextEnabled, openMode: resolveOpenMode(app) },
        app.code,
      )
      const merged = (appsState.data?.items ?? []).map(item => item.code === app.code ? { ...item, ...saved, enabled: nextEnabled } : item)
      window.dispatchEvent(new CustomEvent(APP_CENTER_UPDATED_EVENT, {
        detail: { tenantId: tenant, apps: toAuthorizedBroadcast(merged) },
      }))
      appsState.refresh()
      if (openAfterInstall && nextEnabled && resolveDeliveryMode(app) !== 'external_sso' && resolveOpenMode(app) === 'embed_menu') {
        navigate(defaultPluginRouteForApp(app.code))
      }
    })
  }

  async function switchOpenMode(app: AppCenterItem) {
    const current = resolveOpenMode(app)
    const nextMode: ApplicationOpenMode = current === 'embed_menu' ? 'new_tab' : 'embed_menu'
    await cardAction.run(async () => {
      const saved = await required(api.saveApp)(tenant, { name: app.name, openMode: nextMode }, app.code)
      const merged = (appsState.data?.items ?? []).map(item => item.code === app.code ? { ...item, ...saved, openMode: nextMode } : item)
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
        navigate(defaultPluginRouteForApp(app.code))
      } else {
        window.open(standaloneAppUrl(app.code), '_blank', 'noopener,noreferrer')
      }
      return
    }
    if (app.entryUrl) {
      window.open(ssoLaunchUrl(app.entryUrl), '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <section className="jx-appcenter-surface" aria-label="应用目录">
      <div className="jx-appcenter-chipbar">
        <nav className="jx-appcenter-tabs" aria-label="应用分类标签">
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
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      <header className="jx-appcenter-topbar">
        <div className="jx-appcenter-topbar-left">
          <div className="jx-appcenter-section-heading">
            <h2 className="jx-appcenter-section-title">应用</h2>
            <span className="jx-appcenter-section-sep" aria-hidden />
            <span className="jx-appcenter-section-sub">通过业务应用提升企业效能</span>
          </div>
          {(!locked || spaces.length > 1) && (
            <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
          )}
        </div>

        <div className="jx-appcenter-topbar-right">
          <div className="jx-appcenter-filter-select">
            <label className="jx-sr-only" htmlFor={scopeSelectId}>应用范围筛选</label>
            <SelectBox
              id={scopeSelectId}
              compact
              value={scopeFilter}
              change={val => setScopeFilter((val || 'all') as ScopeFilter)}
              items={[
                { id: 'all', name: '全部应用' },
                { id: 'enabled', name: '已开通应用' },
                { id: 'builtin', name: '官方与内置' },
                { id: 'custom', name: '自建应用' },
              ]}
            />
          </div>

          <div className="jx-appcenter-filter-select">
            <label className="jx-sr-only" htmlFor={sortSelectId}>应用排序方式</label>
            <SelectBox
              id={sortSelectId}
              compact
              value={sortMode}
              change={val => setSortMode((val || 'sort_asc') as SortMode)}
              items={[
                { id: 'sort_asc', name: '按排序升序' },
                { id: 'sort_desc', name: '按排序降序' },
                { id: 'name_asc', name: '按名称排序' },
              ]}
            />
          </div>

          <label className="jx-appcenter-search-pill">
            <input
              type="search"
              aria-label="搜索应用"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="搜索应用"
            />
            <Search size={14} aria-hidden />
          </label>

          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={15} />}
            onClick={() => setEditor({ mode: 'create' })}
          >
            创建应用
          </Button>
        </div>
      </header>

      <ReadStatus state={appsState} />
      {cardAction.error && <p className="jx-work-status" role="alert">{cardAction.error}</p>}

      {filteredApps.length === 0 && !appsState.pending ? (
        <div className="jx-appcenter-empty">
          <EmptyBox label="暂无数据" />
        </div>
      ) : (
        <div className="jx-appcenter-grid" role="list" aria-label="应用列表">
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
            const pluginNewTabHref = isPluginApp ? standaloneAppUrl(app.code) : ''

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
                  <div
                    className="jx-appcenter-icon-tile"
                    data-tone={pickCardTone(app)}
                    aria-hidden
                    onClick={() => {
                      if (canLaunch) launchApp(app)
                      else openAppMenus(app)
                    }}
                  >
                    {renderMenuIcon(app.icon || 'bi:grid-1x2-fill', 22)}
                  </div>

                  <div className="jx-appcenter-card-top-right">
                    <div className="jx-appcenter-hover-tools" aria-label={`${app.name} 管理操作`}>
                      <button
                        type="button"
                        className="jx-appcenter-tool-btn"
                        data-pinned={app.pinned || undefined}
                        disabled={cardAction.busy}
                        aria-label={app.pinned ? '取消置顶' : '置顶'}
                        title={app.pinned ? '取消置顶' : '置顶'}
                        onClick={() => void togglePin(app)}
                      >
                        <Pin size={13} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="jx-appcenter-tool-btn"
                        disabled={applicationManifests.has(app.code) && !app.enabled}
                        aria-label={applicationManifests.has(app.code) ? '应用内授权' : '菜单与权限'}
                        title={
                          applicationManifests.has(app.code)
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
                          onClick={() => void toggleInstall(app, false)}
                        >
                          {isPluginApp ? '安装' : '为本空间开通'}
                        </button>
                      ) : (
                        <span className="jx-appcenter-cta-btn is-muted">未安装</span>
                      )
                    ) : canLaunch && isPluginApp && openMode === 'embed_menu' ? (
                      <button
                        type="button"
                        className="jx-appcenter-cta-btn"
                        aria-label="访问应用"
                        title="在系统菜单中直接打开（免登录）"
                        onClick={() => navigate(defaultPluginRouteForApp(app.code))}
                      >
                        打开
                      </button>
                    ) : canLaunch && isPluginApp && openMode === 'new_tab' ? (
                      <a
                        className="jx-appcenter-cta-btn"
                        href={pluginNewTabHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="访问应用"
                        title="在新标签页独立工作区打开（免登录）"
                      >
                        打开
                      </a>
                    ) : canLaunch && externalHref ? (
                      <a
                        className="jx-appcenter-cta-btn"
                        href={externalHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="访问应用"
                        title="单点登录访问应用"
                      >
                        打开
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="jx-appcenter-cta-btn is-muted"
                        disabled
                        aria-label="访问应用"
                        title={launchDisabledReason}
                      >
                        {app.kind === 'client' ? '桌面端' : '不可用'}
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className="jx-appcenter-card-body"
                  onClick={() => {
                    if (canLaunch) {
                      launchApp(app)
                    } else {
                      openAppMenus(app)
                    }
                  }}
                >
                  <div className="jx-appcenter-card-title-row">
                    <h3 title={app.name}>{app.name}</h3>
                    {app.isBuiltin && app.kind === 'official' && (
                      <span className="jx-appcenter-badge is-gold">官方</span>
                    )}
                    {app.enabled && isPluginApp && (
                      <button
                        type="button"
                        className="jx-appcenter-mode-pill"
                        disabled={cardAction.busy}
                        title="点击切换「嵌入系统菜单」或「新页面打开」"
                        onClick={e => {
                          e.stopPropagation()
                          void switchOpenMode(app)
                        }}
                      >
                        {openMode === 'embed_menu' ? '嵌入菜单' : '新页面打开'}
                      </button>
                    )}
                  </div>
                  <p className="jx-appcenter-card-desc" title={formatCardSummary(app)}>
                    {formatCardSummary(app)}
                  </p>
                </div>
              </article>
            )
          })}
        </div>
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
        ...(rawCode ? { code: rawCode } : {}),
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
                <small>类 DSH 插件包，同源免登录</small>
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
                <small>独立站点 URL + SSO 桥接</small>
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
                <small>作为顶栏模块与左侧菜单直接使用</small>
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
                <small>{isPlugin ? '新标签页打开专属工作区（同源免登）' : '新标签页单点登录进入应用'}</small>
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
                placeholder={tags.length === 0 ? '请选择或输入标签回车添加' : '添加标签…'}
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
