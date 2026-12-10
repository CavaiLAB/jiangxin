import { useContext, useId, useState } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  ExternalLink, FileCog, KeyRound, LockKeyhole, Pencil,
  Plus, Power, RefreshCw, Trash2,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  AppCenterInput, AppCenterItem, ApplicationAccessPolicy,
  ApplicationKind, OidcApplicationsOverview, OperationsApi,
} from '../api'
import {
  Badge, EmptyBox, field, FormValidationError, IconPickerBox,
  PermissionSpaceBar, ReadStatus, renderMenuIcon, required,
  Segments, SelectBox, SelectField, useAction, useRead, useSpace,
  WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

type FilterTab = 'all' | 'core' | 'official' | 'external' | 'lowcode'

const FILTER_TABS: readonly { id: FilterTab; label: string }[] = [
  { id: 'all', label: '全部应用' },
  { id: 'core', label: '内置核心端' },
  { id: 'official', label: '官方上架应用' },
  { id: 'external', label: '外部业务应用' },
  { id: 'lowcode', label: '智搭原生应用' },
]

const KIND_LABELS: Record<ApplicationKind, string> = {
  console: '核心管理端',
  client: '核心客户端',
  official: '官方应用',
  external: '外部业务应用',
  lowcode: '智搭原生应用',
}

const POLICY_LABELS: Record<ApplicationAccessPolicy, { text: string; tone: 'amber' | 'green' | 'blue' }> = {
  admin_only: { text: '仅管理员准入', tone: 'amber' },
  all_members_default: { text: '全员默认开通', tone: 'green' },
  role_granted: { text: '按权限矩阵授权', tone: 'blue' },
}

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
    <PermissionSpaceBar items={items} tenant={tenant} locked={locked} select={select} />
    <ReadStatus state={spaces} />
    {tenant ? (
      <AppCenterWorkbench
        key={tenant}
        tenant={tenant}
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
  isPlatformOperator,
  api,
  oidcApplications,
  navigate,
  onError,
}: {
  tenant: string
  isPlatformOperator: boolean
  api: Partial<OperationsApi>
  oidcApplications?(signal?: AbortSignal): Promise<OidcApplicationsOverview>
  navigate(route: string): void
  onError(error: unknown): void
}) {
  const ctx = useContext(WorkbenchContext)
  const [tab, setTab] = useState<FilterTab>('all')
  const [keyword, setKeyword] = useState('')
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; target?: AppCenterItem } | null>(null)
  const [deleting, setDeleting] = useState<AppCenterItem | null>(null)
  const toggleAction = useAction(onError)

  const appsState = useRead(
    JSON.stringify(['app-center', tenant]),
    signal => api.apps?.(tenant, signal),
    onError,
  )

  const allApps = appsState.data?.items ?? []
  const kw = keyword.trim().toLocaleLowerCase()
  const filteredApps = allApps.filter(app => {
    if (tab === 'core' && app.kind !== 'console' && app.kind !== 'client') return false
    if (tab === 'official' && app.kind !== 'official') return false
    if (tab === 'external' && app.kind !== 'external') return false
    if (tab === 'lowcode' && app.kind !== 'lowcode') return false
    if (kw && !(app.name + ' ' + app.code + ' ' + (app.oidcClientId ?? '') + ' ' + app.description).toLocaleLowerCase().includes(kw)) {
      return false
    }
    return true
  })

  function openAppMenus(app: AppCenterItem) {
    ctx?.setFocusedAppCode?.(app.code)
    navigate('menus')
  }

  async function toggleSpaceProvision(app: AppCenterItem) {
    await toggleAction.run(async () => {
      await required(api.saveApp)(tenant, { name: app.name, enabled: !app.enabled }, app.code)
      appsState.refresh()
    })
  }

  return <>
    <div className="jx-work-toolbar jx-app-center-toolbar">
      <div className="jx-tools">
        <Segments label="应用分类" options={FILTER_TABS} value={tab} change={setTab} />
      </div>
      <div className="jx-tools">
        <input
          type="search"
          className="jx-app-search-input"
          aria-label="搜索应用"
          value={keyword}
          onChange={e => setKeyword(e.target.value)}
          placeholder="搜索应用名称、编码或 Client ID"
        />
        <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setEditor({ mode: 'create' })}>
          新建应用
        </Button>
        <Button size="sm" variant="ghost" aria-label="刷新应用列表" title="刷新应用列表" onClick={appsState.refresh} icon={<RefreshCw size={14} />} />
      </div>
    </div>

    <ReadStatus state={appsState} />
    {toggleAction.error && <p className="jx-work-status" role="alert">{toggleAction.error}</p>}

    {filteredApps.length === 0 && !appsState.pending ? (
      <EmptyBox label={kw ? '未找到匹配的应用' : '当前分类下暂无应用'} />
    ) : (
      <div className="jx-app-center-grid" role="list" aria-label="应用列表">
        {filteredApps.map(app => {
          const policy = POLICY_LABELS[app.accessPolicy] ?? POLICY_LABELS.role_granted
          const isCore = app.code === 'mainSystem' || app.code === 'dsh_client'
          const operatorLocked = Boolean(app.operatorControlled) && !isPlatformOperator
          const canEdit = !isCore && (!app.operatorControlled || isPlatformOperator)
          const canToggleProvision = !isCore && (!app.operatorControlled || isPlatformOperator)
          const canDelete = !app.isBuiltin && !app.operatorControlled && (app.totalNodeCount ?? app.menuCount ?? 0) === 0
          const canOpenEntry = app.enabled && Boolean(app.entryUrl) && app.code !== 'mainSystem'

          return <article key={app.code} role="listitem" className="jx-app-card" data-disabled={!app.enabled || undefined}>
            <div className="jx-app-card-head">
              <div className="jx-app-card-icon" aria-hidden>
                {renderMenuIcon(app.icon || 'AppWindow', 20)}
              </div>
              <div className="jx-app-card-title-wrap">
                <div className="jx-app-card-title-row">
                  <h3>{app.name}</h3>
                  <code>{app.code}</code>
                </div>
                <div className="jx-app-card-badges">
                  <Badge tone={isCore || app.kind === 'official' ? 'blue' : 'neutral'}>{KIND_LABELS[app.kind] ?? app.kind}</Badge>
                  <Badge tone={policy.tone}>{policy.text}</Badge>
                  {app.operatorControlled && app.kind === 'official' && (
                    <Badge tone={app.enabled ? 'green' : 'neutral'}>
                      {app.enabled ? '当前空间已开通' : '当前空间未开通'}
                    </Badge>
                  )}
                  {(!app.operatorControlled || isCore) && (
                    <Badge tone={app.enabled ? 'green' : 'red'}>{app.enabled ? '已启用' : '已停用'}</Badge>
                  )}
                </div>
              </div>
            </div>

            <p className="jx-app-card-desc">{app.description || '统一纳管该应用的菜单树、按钮功能与行级数据权限。'}</p>

            <dl className="jx-app-card-meta">
              <div>
                <dt>权限资源</dt>
                <dd>{app.menuCount ?? 0} 个页面 · {app.buttonCount ?? 0} 个按钮</dd>
              </div>
              <div>
                <dt>OIDC 客户端</dt>
                <dd>{app.oidcClientId ? <code>{app.oidcClientId}</code> : '未绑定'}</dd>
              </div>
              <div>
                <dt>访问入口</dt>
                <dd className="jx-app-entry-text" title={app.entryUrl ?? undefined}>
                  {app.entryUrl || (app.kind === 'client' ? '桌面与工作区客户端' : '未配置外部入口')}
                </dd>
              </div>
            </dl>

            <div className="jx-app-card-footer">
              <div className="jx-tools">
                {canOpenEntry && app.entryUrl && (
                  <a
                    className="jx-app-launch-link"
                    href={app.entryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={13} aria-hidden />进入应用
                  </a>
                )}
                <button type="button" className="jx-table-link" onClick={() => openAppMenus(app)}>
                  <FileCog size={13} aria-hidden />菜单与权限
                </button>
                <button type="button" className="jx-table-link" onClick={() => navigate('permissions')}>
                  <LockKeyhole size={13} aria-hidden />授权分配
                </button>
                {isPlatformOperator && (
                  <button type="button" className="jx-table-link" onClick={() => navigate('auth-apps')}>
                    <KeyRound size={13} aria-hidden />OIDC 凭据
                  </button>
                )}
              </div>

              <div className="jx-tools">
                {canToggleProvision && (
                  <button
                    type="button"
                    className="jx-table-link"
                    disabled={toggleAction.busy}
                    onClick={() => void toggleSpaceProvision(app)}
                  >
                    <Power size={13} aria-hidden />
                    {app.kind === 'official'
                      ? (app.enabled ? '停用本空间' : '为本空间开通')
                      : (app.enabled ? '停用' : '启用')}
                  </button>
                )}
                {operatorLocked && app.kind === 'official' && !app.enabled && (
                  <span className="jx-muted jx-app-lock-hint">仅平台运营方可开通</span>
                )}
                {canEdit && (
                  <button type="button" className="jx-table-link" onClick={() => setEditor({ mode: 'edit', target: app })}>
                    <Pencil size={12} aria-hidden />编辑
                  </button>
                )}
                {!app.isBuiltin && !app.operatorControlled && (
                  <button
                    type="button"
                    className="jx-remove-link"
                    disabled={!canDelete}
                    title={canDelete ? '删除该应用' : '请先在菜单管理中清空该应用下的菜单节点后再删除'}
                    onClick={() => setDeleting(app)}
                  >
                    <Trash2 size={12} aria-hidden />删除
                  </button>
                )}
              </div>
            </div>
          </article>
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
  </>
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
  const [kind, setKind] = useState<ApplicationKind>(editing?.kind ?? 'external')
  const [icon, setIcon] = useState<string>(editing?.icon ?? 'bi:box-seam-fill')
  const [accessPolicy, setAccessPolicy] = useState<ApplicationAccessPolicy>(editing?.accessPolicy ?? 'role_granted')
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

  return <WorkbenchForm
    title={editing ? `编辑应用 · ${editing.name}` : '新建应用'}
    submitLabel="确定"
    close={close}
    onError={onError}
    submit={async form => {
      const name = field(form, 'name')
      if (!name) throw new FormValidationError('请输入应用名称。')
      const code = editing ? editing.code : field(form, 'code').toLowerCase()
      if (!editing && !APP_CODE_PATTERN.test(code)) {
        throw new FormValidationError('应用编码须以小写字母开头（2-48 位），仅允许小写字母、数字、点、下划线或连字符。')
      }
      if (!icon) throw new FormValidationError('请选择应用图标。')
      const entryUrl = field(form, 'entryUrl')
      if (entryUrl && !entryUrl.startsWith('/') && !/^https?:\/\//i.test(entryUrl)) {
        throw new FormValidationError('访问入口地址须以 https://、http:// 或 / 开头。')
      }
      const manualOidc = field(form, 'manualOidcClientId')
      const finalOidc = (manualOidc || oidcClientId).trim() || null
      const payload: AppCenterInput = {
        code,
        name,
        kind: editing?.isBuiltin ? editing.kind : kind,
        icon,
        accessPolicy: editing?.isBuiltin ? editing.accessPolicy : accessPolicy,
        oidcClientId: finalOidc,
        entryUrl: entryUrl || null,
        enabled,
        sortOrder: Number(field(form, 'sortOrder') || '20'),
        description: field(form, 'description'),
      }
      await required(api.saveApp)(tenant, payload, editing?.code)
      saved()
    }}
  >
    <div className="jx-h-form">
      <label>
        <span className="jx-h-label" data-required>应用名称</span>
        <input name="name" defaultValue={editing?.name ?? ''} maxLength={50} required placeholder="例如：MES 制造执行系统" />
      </label>
      <label>
        <span className="jx-h-label" data-required>应用编码</span>
        <input
          name="code"
          defaultValue={editing?.code ?? ''}
          disabled={Boolean(editing)}
          maxLength={48}
          required={!editing}
          placeholder="例如：mes_prod"
        />
      </label>

      {!editing?.isBuiltin && (
        <SelectField
          label="应用类型"
          required
          value={kind}
          change={v => setKind(v as ApplicationKind)}
          items={[
            { id: 'external', name: '外部独立业务应用（单点登录 + 统一权限）' },
            { id: 'lowcode', name: '智搭原生应用（表单 / 流程 / 看板）' },
          ]}
        />
      )}

      <div className="jx-field">
        <label htmlFor={iconFieldId} data-required>应用图标</label>
        <IconPickerBox id={iconFieldId} value={icon} change={setIcon} placeholder="请选择图标" />
      </div>

      {!editing?.isBuiltin && (
        <SelectField
          label="准入策略"
          value={accessPolicy}
          change={v => setAccessPolicy(v as ApplicationAccessPolicy)}
          items={[
            { id: 'role_granted', name: '按权限矩阵授权（角色 / 岗位 / 权限集合）' },
            { id: 'all_members_default', name: '空间全员默认开通' },
            { id: 'admin_only', name: '仅空间管理员可访问' },
          ]}
        />
      )}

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
            placeholder="可选填写 OIDC Client ID（如 mes-web）"
          />
        </label>
      )}

      <label>
        <span className="jx-h-label">访问入口</span>
        <input
          name="entryUrl"
          defaultValue={editing?.entryUrl ?? ''}
          maxLength={500}
          placeholder="例如：https://mes.example.com"
        />
      </label>

      <label>
        <span className="jx-h-label">排序</span>
        <input type="number" name="sortOrder" min={0} max={999999} defaultValue={String(editing?.sortOrder ?? 20)} />
      </label>

      <div className="jx-h-row">
        <span className="jx-h-label">{editing?.kind === 'official' ? '空间开通' : '启用状态'}</span>
        <div><Switch checked={enabled} onChange={setEnabled} label="启用状态" /></div>
      </div>

      <label>
        <span className="jx-h-label">说明</span>
        <textarea name="description" rows={3} defaultValue={editing?.description ?? ''} placeholder="请输入应用职责与适用范围说明" />
      </label>
    </div>
  </WorkbenchForm>
}
