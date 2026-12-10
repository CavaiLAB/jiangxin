import { useContext, useId, useMemo, useState } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Boxes, Check, CircleHelp, Copy, Cpu, ExternalLink, Factory, FileCog,
  Kanban, Layers, LayoutGrid, Leaf, LogIn, Pencil, Pin, Plus, Search,
  ShieldCheck, Trash2, X, type LucideIcon,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import {
  ssoLaunchUrl,
  type AppCenterInput, type AppCenterItem, type ApplicationKind,
  type EnterpriseSpace, type OidcApplicationsOverview, type OperationsApi,
} from '../api'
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

  // 排除平台宿主自身（mainSystem 仍在菜单管理与权限矩阵中维护），应用中心聚焦客户端、官方与业务应用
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

  function openAppMenus(app: AppCenterItem) {
    ctx?.setFocusedAppCode?.(app.code)
    navigate('menus')
  }

  async function togglePin(app: AppCenterItem) {
    await cardAction.run(async () => {
      await required(api.saveApp)(tenant, { name: app.name, pinned: !app.pinned }, app.code)
      appsState.refresh()
    })
  }

  async function toggleSpaceProvision(app: AppCenterItem) {
    await cardAction.run(async () => {
      await required(api.saveApp)(tenant, { name: app.name, enabled: !app.enabled }, app.code)
      appsState.refresh()
    })
  }

  return (
    <section className="jx-appcenter-surface" aria-label="应用目录">
      <header className="jx-appcenter-topbar">
        <div className="jx-appcenter-topbar-left">
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={15} />}
            onClick={() => setEditor({ mode: 'create' })}
          >
            创建应用
          </Button>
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
        </div>
      </header>

      <nav className="jx-appcenter-tabs" aria-label="应用分类标签">
        {categoryTabs.map(({ id, label, Icon }) => {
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
              <Icon size={15} aria-hidden />
              <span>{label}</span>
            </button>
          )
        })}
      </nav>

      <ReadStatus state={appsState} />
      {cardAction.error && <p className="jx-work-status" role="alert">{cardAction.error}</p>}

      {filteredApps.length === 0 && !appsState.pending ? (
        <div className="jx-appcenter-empty">
          <EmptyBox label="暂无数据" />
        </div>
      ) : (
        <div className="jx-appcenter-grid" role="list" aria-label="应用列表">
          {filteredApps.map(app => {
            const isCoreClient = app.code === 'dsh_client'
            const canEdit = !isCoreClient && (!app.operatorControlled || isPlatformOperator)
            const canToggleProvision = !isCoreClient && (!app.operatorControlled || isPlatformOperator)
            const isCustom = !app.isBuiltin && !app.operatorControlled
            const hasMenus = (app.totalNodeCount ?? app.menuCount ?? 0) > 0
            const canDelete = isCustom && !hasMenus
            const canLaunch = app.enabled && Boolean(app.entryUrl)
            const launchHref = app.entryUrl ? ssoLaunchUrl(app.entryUrl) : ''

            const launchDisabledReason = !app.enabled
              ? (app.kind === 'official' ? '当前企业空间尚未开通该应用' : '该应用当前已停用')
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
                <button
                  type="button"
                  className="jx-app-pin-btn"
                  data-pinned={app.pinned || undefined}
                  disabled={cardAction.busy}
                  aria-label={app.pinned ? '取消置顶' : '置顶'}
                  title={app.pinned ? '取消置顶' : '置顶'}
                  onClick={() => void togglePin(app)}
                >
                  <Pin size={14} aria-hidden />
                </button>

                <div
                  className="jx-appcenter-card-body"
                  onClick={() => {
                    if (canLaunch && launchHref) {
                      window.open(launchHref, '_blank', 'noopener,noreferrer')
                    } else {
                      openAppMenus(app)
                    }
                  }}
                >
                  <div className="jx-appcenter-icon-tile" aria-hidden>
                    {renderMenuIcon(app.icon || 'bi:grid-1x2-fill', 28)}
                  </div>

                  <div className="jx-appcenter-card-copy">
                    <div className="jx-appcenter-card-title-row">
                      <h3 title={app.name}>{app.name}</h3>
                      {!app.enabled && (
                        canToggleProvision ? (
                          <button
                            type="button"
                            className="jx-appcenter-provision-pill"
                            disabled={cardAction.busy}
                            title="点击为当前企业空间开通该应用"
                            onClick={e => {
                              e.stopPropagation()
                              void toggleSpaceProvision(app)
                            }}
                          >
                            为本空间开通
                          </button>
                        ) : (
                          <span className="jx-appcenter-status-pill">未开通</span>
                        )
                      )}
                    </div>
                    <p className="jx-appcenter-card-code" title={app.code}>{app.code}</p>
                  </div>
                </div>

                <div className="jx-appcenter-card-actions" aria-label={`${app.name} 操作栏`}>
                  {canLaunch ? (
                    <a
                      className="jx-appcenter-act"
                      href={launchHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="访问应用"
                      title="访问应用"
                    >
                      <LogIn size={15} aria-hidden />
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="jx-appcenter-act"
                      disabled
                      aria-label="访问应用"
                      title={launchDisabledReason}
                    >
                      <LogIn size={15} aria-hidden />
                    </button>
                  )}

                  <button
                    type="button"
                    className="jx-appcenter-act"
                    aria-label="菜单与权限"
                    title="菜单与权限"
                    onClick={() => openAppMenus(app)}
                  >
                    <FileCog size={15} aria-hidden />
                  </button>

                  <button
                    type="button"
                    className="jx-appcenter-act"
                    disabled={!canEdit}
                    aria-label="编辑应用"
                    title={canEdit ? '编辑应用' : '当前应用配置受平台保护'}
                    onClick={() => setEditor({ mode: 'edit', target: app })}
                  >
                    <Pencil size={14} aria-hidden />
                  </button>

                  <button
                    type="button"
                    className="jx-appcenter-act jx-appcenter-act-danger"
                    disabled={!canDelete}
                    aria-label="删除"
                    title={deleteTitle}
                    onClick={() => setDeleting(app)}
                  >
                    <Trash2 size={14} aria-hidden />
                  </button>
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
  const [kind] = useState<ApplicationKind>(editing?.kind ?? 'external')
  const [icon, setIcon] = useState<string>(editing?.icon ?? 'bi:box-seam-fill')
  const [tags, setTags] = useState<string[]>(() => editing?.tags ?? [])
  const [tagDraft, setTagDraft] = useState('')
  const [entryUrl, setEntryUrl] = useState<string>(editing?.entryUrl ?? '')
  const [copied, setCopied] = useState(false)
  const [oidcClientId, setOidcClientId] = useState<string>(editing?.oidcClientId ?? '')
  const [enabled, setEnabled] = useState<boolean>(editing?.enabled ?? true)

  const oidcState = useRead(
    isPlatformOperator && oidcApplications ? 'app-center-oidc-clients' : '',
    signal => (isPlatformOperator && oidcApplications ? oidcApplications(signal) : Promise.resolve(undefined)),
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
  const canPreviewUrl = Boolean(trimmedUrl) && (trimmedUrl.startsWith('/') || /^https?:\/\//i.test(trimmedUrl))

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
      if (trimmedUrl && !trimmedUrl.startsWith('/') && !/^https?:\/\//i.test(trimmedUrl)) {
        throw new FormValidationError('应用URL须以 https://、http:// 或 / 开头。')
      }
      const manualOidc = field(form, 'manualOidcClientId')
      const finalOidc = (manualOidc || oidcClientId).trim() || null
      const payload: AppCenterInput = {
        ...(rawCode ? { code: rawCode } : {}),
        name,
        kind: editing?.isBuiltin ? editing.kind : kind,
        icon,
        accessPolicy: editing?.accessPolicy ?? 'role_granted',
        oidcClientId: finalOidc,
        entryUrl: trimmedUrl || null,
        enabled,
        sortOrder: Number(field(form, 'sortOrder') || '0'),
        description: editing?.description ?? '',
        tags,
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

      <div className="jx-field">
        <label htmlFor="jx-app-url-input" className="jx-appcenter-url-label">
          <span>应用URL</span>
          <span
            className="jx-appcenter-help-tip"
            title="填写外部 Web 应用入口地址（如 https://ota.example.com）。从应用中心点击访问时将自动携带当前身份完成单点登录，无需二次登录。"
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
              if (canPreviewUrl) window.open(ssoLaunchUrl(trimmedUrl), '_blank', 'noopener,noreferrer')
            }}
          >
            <ExternalLink size={13} aria-hidden />
            <span>打开</span>
          </button>
          <button
            type="button"
            className="jx-appcenter-url-btn"
            disabled={!trimmedUrl}
            onClick={() => {
              if (!trimmedUrl) return
              void navigator.clipboard?.writeText(trimmedUrl)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>

      {oidcState.data ? (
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
            placeholder="可选填写单点登录 Client ID（如 ota-market）"
          />
        </label>
      )}

      <label>
        <span className="jx-h-label">排序</span>
        <input type="number" name="sortOrder" min={0} max={999999} defaultValue={String(editing?.sortOrder ?? 0)} />
      </label>

      {editing && (
        <div className="jx-h-row">
          <span className="jx-h-label">{editing.kind === 'official' ? '空间开通' : '启用状态'}</span>
          <div><Switch checked={enabled} onChange={setEnabled} label="启用状态" /></div>
        </div>
      )}
    </div>
  </WorkbenchForm>
}
