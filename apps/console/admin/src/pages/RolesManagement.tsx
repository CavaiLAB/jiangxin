import { useContext, useState } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AlignJustify, Building2, FileX2, IdCard, Lock, PanelLeftOpen, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, UsersRound, X,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  BindingInput, ConstraintKind, EnterpriseSpace, Member, OperationsApi,
  Organization, OrganizationDirectory, PlatformModelRole, Position, Role, RoleCategory,
} from '../api'
import { orgTypeLabels } from './OrganizationDirectory'
import {
  Badge, CheckList, EmptyBox, field, genderLabels,
  ReadStatus, renderRequiredLabel, required, Segments, SpacePicker, statusLabels, Table, TableScope, TableSettings, useAction,
  useRead, useSpace, WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const categories: readonly { id: RoleCategory; label: string }[] = [
  { id: 'user', label: '用户角色' },
  { id: 'org', label: '组织角色' },
  { id: 'position', label: '岗位角色' },
]

const constraintOptions: { id: ConstraintKind; name: string }[] = [
  { id: 'mutex', name: '互斥约束' },
  { id: 'cardinality', name: '基数约束' },
  { id: 'prerequisite', name: '先决约束' },
]

const emptyDir: OrganizationDirectory = { organizations: [], positions: [], groups: [] }

const platformPermissionLabels: Record<string, string> = {
  'compute:read': '查看概览、监控与计算资源', 'compute:manage': '暂停与恢复节点调度',
  'deployment:read': '查看推理服务、实例与调度', 'deployment:write': '创建部署与调整副本',
  'deployment:retire': '停止与删除部署', 'deployment:logs': '查看部署日志',
  'model-file:read': '查看模型文件', 'model-file:write': '下载模型与登记目录',
  'usage:read': '查看用量分析', 'trace:read': '查看请求追踪',
  'limit:read': '查看积分额度', 'limit:write': '配置积分额度',
  'model:read': '查看模型目录', 'model:write': '配置模型与登记候选', 'model:publish': '开放与停用模型',
  'upstream:read': '查看模型供应商', 'upstream:write': '配置模型供应商', 'upstream:test': '检查模型供应商',
}

function PlatformInferenceRoles({ api, onError }: { api: Partial<OperationsApi>; onError(error: unknown): void }) {
  const result = useRead('platform-model-roles', signal => api.platformModelRoles?.(signal), onError)
  const [edit, setEdit] = useState<PlatformModelRole | 'new'>()
  const roles = result.data?.roles ?? []
  return <>
    <ReadStatus state={result} />
    {result.data && <>
      <div className="jx-work-toolbar"><Button variant="primary" size="sm" onClick={() => setEdit('new')}>新建平台推理角色</Button></div>
      <Table label="平台推理角色" columns={['角色编码', '权限点数', '成员数', '操作']} rows={roles.map(role => ({
        id: role.code,
        cells: [role.code, role.permissions.length, role.members.length, <Button size="sm" variant="ghost" onClick={() => setEdit(role)}>编辑授权</Button>],
      }))} />
      {edit && <WorkbenchForm title={edit === 'new' ? '新建平台推理角色' : '编辑平台推理角色'} close={() => setEdit(undefined)}
        onError={onError} submit={async data => {
          await required(api.savePlatformModelRole)({
            code: field(data, 'code'),
            permissions: data.getAll('permission').map(String),
            members: field(data, 'members').split(/\s+/).filter(Boolean),
          })
          result.refresh()
        }}>
        <label>角色编码<input name="code" defaultValue={edit === 'new' ? '' : edit.code} placeholder="platform.inference" readOnly={edit !== 'new'} required /></label>
        <label>平台用户标识<textarea name="members" defaultValue={edit === 'new' ? '' : edit.members.join('\n')} placeholder="一行一个用户标识" /></label>
        <fieldset>
          <legend>算力与推理权限</legend>
          {result.data.permissions.map(code => <label key={code}>
            <input type="checkbox" name="permission" value={code} defaultChecked={edit !== 'new' && edit.permissions.includes(code)} />
            {platformPermissionLabels[code.replace(/^qian\.model-gateway:/, '')] ?? code}
          </label>)}
        </fieldset>
      </WorkbenchForm>}
    </>}
  </>
}

export function RolesManagement({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  const [section, setSection] = useState<'workspace' | 'platform'>('workspace')
  return <Workspace title="角色管理">
    {!locked && api.platformModelRoles && (
      <div className="jx-work-toolbar jx-space-topbar">
        <Segments label="角色范围" options={[
          { id: 'workspace', label: '企业空间角色' }, { id: 'platform', label: '平台推理角色' },
        ] as const} value={section} change={setSection} />
      </div>
    )}
    {section === 'platform' && !locked && api.platformModelRoles ? (
      <PlatformInferenceRoles api={api} onError={onAccessError} />
    ) : <>
      <ReadStatus state={spaces} />
      {tenant ? (
        <RolesWorkbench
          key={tenant}
          tenant={tenant}
          spaces={items}
          locked={locked}
          selectSpace={select}
          api={api}
          navigate={navigate}
          onError={onAccessError}
        />
      ) : !spaces.pending && <EmptyBox label="暂无企业空间" />}
    </>}
  </Workspace>
}

function RolesWorkbench({ tenant, spaces, locked, selectSpace, api, navigate, onError }: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  navigate(route: string): void
  onError(error: unknown): void
}) {
  const [leftHidden, setLeftHidden] = useState(false)
  const [category, setCategory] = useState<RoleCategory>('user')
  const [roleKeyword, setRoleKeyword] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [bindingKeyword, setBindingKeyword] = useState('')
  const [checkedBindingIds, setCheckedBindingIds] = useState<string[]>([])
  const [roleEditor, setRoleEditor] = useState<Role | 'new' | null>(null)
  const [deletingRole, setDeletingRole] = useState<Role | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [removingBindingIds, setRemovingBindingIds] = useState<string[] | null>(null)

  const rbac = useRead(tenant, signal => api.rbac?.(tenant, signal), onError)
  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)
  const members = useRead(category === 'user' ? `role-members:${tenant}` : '', signal => api.members?.(tenant, { limit: 200 }, signal), onError)

  const allRoles = rbac.data?.roles ?? []
  const dirData = directory.data ?? emptyDir
  const memberMap = new Map((members.data?.items ?? []).map(m => [m.membershipId, m]))
  const orgMap = new Map(dirData.organizations.map(o => [o.id, o]))
  const posMap = new Map(dirData.positions.map(p => [p.id, p]))

  const categoryRoles = allRoles
    .filter(r => r.category === category)
    .filter(r => {
      const kw = roleKeyword.trim().toLocaleLowerCase()
      return !kw || (r.name + ' ' + r.code).toLocaleLowerCase().includes(kw)
    })
  const activeRole = categoryRoles.find(r => r.id === selectedId) ?? categoryRoles[0]
  const targetType: BindingInput['targetType'] = category === 'user' ? 'member' : category
  const addBtnLabel = category === 'user' ? '添加用户' : category === 'org' ? '添加组织' : '添加岗位'

  const filteredBindings = (activeRole?.bindings ?? [])
    .filter(b => b.targetType === targetType)
    .filter(b => {
      const kw = bindingKeyword.trim().toLocaleLowerCase()
      if (!kw) return true
      if (b.targetName.toLocaleLowerCase().includes(kw)) return true
      if (targetType === 'member') {
        const m = memberMap.get(b.targetId)
        return Boolean(m && (m.account + ' ' + m.displayName + ' ' + (m.phone ?? '')).toLocaleLowerCase().includes(kw))
      }
      if (targetType === 'org') {
        const o = orgMap.get(b.targetId)
        return Boolean(o && (o.code + ' ' + o.name).toLocaleLowerCase().includes(kw))
      }
      const p = posMap.get(b.targetId)
      return Boolean(p && (p.code + ' ' + p.name).toLocaleLowerCase().includes(kw))
    })

  const validChecked = checkedBindingIds.filter(id => filteredBindings.some(b => b.id === id))
  const allChecked = filteredBindings.length > 0 && validChecked.length === filteredBindings.length

  return <>
    <ReadStatus state={rbac} /><ReadStatus state={directory} />
    <div className="jx-two-split jx-rbac-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="角色列表">
          <header className="jx-tree-header">
            <strong>角色</strong>
            <div className="jx-tools jx-tree-header-tools">
              <button type="button" className="jx-tree-header-btn" aria-label="新建角色" title="新建角色" onClick={() => setRoleEditor('new')}>
                <Plus size={16} />
              </button>
              <button type="button" className="jx-tree-header-btn" aria-label="隐藏左侧分类" title="隐藏左侧角色栏" onClick={() => setLeftHidden(true)}>
                <AlignJustify size={15} />
              </button>
            </div>
          </header>
          <div className="jx-role-cat-tabs">
            <Segments label="角色类别" options={categories} value={category} change={next => {
              setCategory(next)
              setCheckedBindingIds([])
            }} />
            {category === 'org' && <p className="jx-tree-hint">组织角色用于给组织附加权限</p>}
            {category === 'position' && <p className="jx-tree-hint">岗位角色用于给岗位附加权限</p>}
          </div>
          <div className="jx-plugin-tree-search">
            <input type="search" aria-label="搜索角色" placeholder="搜索角色名称 / 编码…" value={roleKeyword} onChange={e => setRoleKeyword(e.target.value)} />
            <Search size={14} aria-hidden />
          </div>
          {categoryRoles.length ? (
            <ul className="jx-org-tree-list jx-plugin-tree-list">
              {categoryRoles.map(item => {
                const selected = item.id === activeRole?.id
                return <li key={item.id}>
                  <div className="jx-tree-row" data-selected={selected || undefined}>
                    <button type="button" className="jx-tree-item" aria-pressed={selected} onClick={() => { setSelectedId(item.id); setCheckedBindingIds([]) }}>
                      <span className="jx-tree-node-icon" aria-hidden><ShieldCheck size={15} /></span>
                      <span className="jx-tree-node-name">{item.name}</span>
                      {item.isCondition && <Badge tone="amber">约束</Badge>}
                      {item.isSystem && <Badge tone="neutral">内置</Badge>}
                    </button>
                    {selected && !item.isSystem && (
                      <div className="jx-tree-row-actions">
                        <button type="button" className="jx-tree-mini-btn" aria-label={'编辑角色 ' + item.name} title="编辑角色" onClick={() => setRoleEditor(item)}>
                          <Pencil size={12} />
                        </button>
                        <button type="button" className="jx-tree-mini-btn danger" aria-label={'删除角色 ' + item.name} title="删除角色" onClick={() => setDeletingRole(item)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              })}
            </ul>
          ) : <EmptyBox label="暂无角色" />}
        </aside>
      )}

      <section className="jx-work-center" aria-label="角色绑定">
        {activeRole ? <>
          <form className="jx-work-toolbar jx-search-header" onSubmit={e => {
            e.preventDefault()
            setBindingKeyword(field(new FormData(e.currentTarget), 'q'))
          }} onReset={() => setBindingKeyword('')}>
            {leftHidden && (
              <button
                type="button"
                className="jx-plugin-expand-tree-btn"
                aria-label="展开左侧分类"
                title="展开左侧角色栏"
                onClick={() => setLeftHidden(false)}
              >
                <PanelLeftOpen size={15} />
                <span>角色</span>
              </button>
            )}
            <label>关键词<input name="q" placeholder="请输入名称或编码关键词" /></label>
            {(!locked || spaces.length > 1) && (
              <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
            )}
            <Button type="submit" variant="primary" size="sm">查询</Button>
            <Button type="reset" size="sm" variant="outline">重置</Button>
          </form>

          <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
            <div className="jx-tools">
              <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setPickerOpen(true)}>{addBtnLabel}</Button>
              <button type="button" className="jx-remove-link" disabled={!validChecked.length} onClick={() => setRemovingBindingIds(validChecked)}>
                <FileX2 size={14} aria-hidden />移除
              </button>
              {validChecked.length > 0 && <span className="jx-muted">已选 {validChecked.length} 项</span>}
              <span className="jx-entity-pill-divider" aria-hidden />
              <h2 className="jx-inline-entity-heading">{activeRole.name}</h2>
              <code className="jx-inline-entity-code">{activeRole.code}</code>
              {activeRole.description && <small className="jx-role-desc">· {activeRole.description}</small>}
            </div>
            <div className="jx-tools">
              <Button size="sm" variant="outline" icon={<Lock size={14} />} onClick={() => navigate('permissions')}>配置权限</Button>
              {!activeRole.isSystem && <>
                <Button size="sm" variant="outline" onClick={() => setRoleEditor(activeRole)}>编辑角色</Button>
                <Button size="sm" variant="ghost" onClick={() => setDeletingRole(activeRole)}>删除角色</Button>
              </>}
              <TableSettings
                label="刷新角色绑定"
                loading={rbac.reloading || (category === 'user' && members.reloading)}
                onRefresh={() => {
                  setCheckedBindingIds([])
                  rbac.refresh()
                  if (category === 'user') members.refresh()
                }}
              />
            </div>
          </div>

          {category === 'user' && (
            <Table label="角色成员列表" loading={rbac.reloading || members.reloading} columns={[
              <input type="checkbox" aria-label="全选绑定对象" checked={allChecked} disabled={!filteredBindings.length}
                onChange={e => setCheckedBindingIds(e.target.checked ? filteredBindings.map(b => b.id) : [])} />,
              '序号', '账号', '姓名', '性别', '手机', '所属岗位', '状态', '操作',
            ]} rows={filteredBindings.map((b, idx) => {
              const m = memberMap.get(b.targetId)
              const posText = m?.positionFullNames?.join(' ; ') || [m?.primaryOrgName, m?.primaryPositionName].filter(Boolean).join('/') || '—'
              return {
                id: b.id,
                cells: [
                  <input type="checkbox" aria-label={'选择绑定 ' + b.targetName} checked={validChecked.includes(b.id)}
                    onChange={e => setCheckedBindingIds(e.target.checked ? [...validChecked, b.id] : validChecked.filter(x => x !== b.id))} />,
                  idx + 1,
                  <code>{m?.account ?? b.targetId}</code>,
                  m?.displayName ?? b.targetName,
                  m?.gender ? (genderLabels[m.gender] ?? '—') : '—',
                  m?.phone || m?.email || '—',
                  posText,
                  m ? <Badge tone={m.status === 'active' ? 'green' : 'neutral'}>{statusLabels[m.status]}</Badge> : '—',
                  <button type="button" className="jx-remove-link" onClick={() => setRemovingBindingIds([b.id])}>移除</button>,
                ],
              }
            })} />
          )}

          {category === 'org' && (
            <Table label="角色组织列表" loading={rbac.reloading} columns={[
              <input type="checkbox" aria-label="全选绑定对象" checked={allChecked} disabled={!filteredBindings.length}
                onChange={e => setCheckedBindingIds(e.target.checked ? filteredBindings.map(b => b.id) : [])} />,
              '序号', '编码', '名称', '类型', '上级组织', '排序', '操作',
            ]} rows={filteredBindings.map((b, idx) => {
              const o = orgMap.get(b.targetId)
              const parentOrg = o?.parentId ? orgMap.get(o.parentId) : undefined
              return {
                id: b.id,
                cells: [
                  <input type="checkbox" aria-label={'选择绑定 ' + b.targetName} checked={validChecked.includes(b.id)}
                    onChange={e => setCheckedBindingIds(e.target.checked ? [...validChecked, b.id] : validChecked.filter(x => x !== b.id))} />,
                  idx + 1,
                  <code>{o?.code ?? '—'}</code>,
                  o?.name ?? b.targetName,
                  o ? orgTypeLabels[o.orgType] : '—',
                  parentOrg?.fullNamePath ?? parentOrg?.name ?? '—',
                  o?.sortOrder ?? 0,
                  <button type="button" className="jx-remove-link" onClick={() => setRemovingBindingIds([b.id])}>移除</button>,
                ],
              }
            })} />
          )}

          {category === 'position' && (
            <Table label="角色岗位列表" loading={rbac.reloading} columns={[
              <input type="checkbox" aria-label="全选绑定对象" checked={allChecked} disabled={!filteredBindings.length}
                onChange={e => setCheckedBindingIds(e.target.checked ? filteredBindings.map(b => b.id) : [])} />,
              '序号', '编码', '名称', '所属组织', '排序', '操作',
            ]} rows={filteredBindings.map((b, idx) => {
              const p = posMap.get(b.targetId)
              const org = p ? orgMap.get(p.organizationId) : undefined
              return {
                id: b.id,
                cells: [
                  <input type="checkbox" aria-label={'选择绑定 ' + b.targetName} checked={validChecked.includes(b.id)}
                    onChange={e => setCheckedBindingIds(e.target.checked ? [...validChecked, b.id] : validChecked.filter(x => x !== b.id))} />,
                  idx + 1,
                  <code>{p?.code ?? '—'}</code>,
                  p?.name ?? b.targetName,
                  org?.fullNamePath ?? org?.name ?? p?.organizationName ?? '—',
                  p?.sortOrder ?? 0,
                  <button type="button" className="jx-remove-link" onClick={() => setRemovingBindingIds([b.id])}>移除</button>,
                ],
              }
            })} />
          )}
        </> : <>
          {(leftHidden || !locked || spaces.length > 1) && (
            <div className="jx-work-toolbar jx-search-header">
              {leftHidden && (
                <button type="button" className="jx-plugin-expand-tree-btn" aria-label="展开左侧分类" onClick={() => setLeftHidden(false)}>
                  <PanelLeftOpen size={15} /><span>角色</span>
                </button>
              )}
              {(!locked || spaces.length > 1) && (
                <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
              )}
            </div>
          )}
          <EmptyBox label="请在左侧选择或新建一个角色" />
        </>}
      </section>
    </div>

    {roleEditor && (
      <RoleFormModal
        role={roleEditor === 'new' ? undefined : roleEditor}
        category={category}
        allUserRoles={allRoles.filter(r => r.category === 'user' && !r.isSystem)}
        api={api}
        tenant={tenant}
        close={() => setRoleEditor(null)}
        onError={onError}
        saved={id => { setSelectedId(id); rbac.refresh() }}
      />
    )}

    {deletingRole && (
      <WorkbenchForm title="删除角色" close={() => setDeletingRole(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteRole)(tenant, deletingRole.id)
        rbac.refresh()
      }}>
        <p>确认删除角色「{deletingRole.name}」？（关联绑定与授权记录将一并清理）</p>
      </WorkbenchForm>
    )}

    {pickerOpen && activeRole && (
      <RoleTargetPickerModal
        api={api}
        tenant={tenant}
        role={activeRole}
        organizations={dirData.organizations}
        positions={dirData.positions}
        members={members.data?.items ?? []}
        close={() => setPickerOpen(false)}
        saved={() => rbac.refresh()}
        onError={onError}
      />
    )}

    {removingBindingIds && activeRole && (
      <WorkbenchForm title="移除角色绑定" close={() => setRemovingBindingIds(null)} onError={onError} submitLabel="移除" submit={async () => {
        if (api.removeRoleBindings) {
          await api.removeRoleBindings(tenant, activeRole.id, { bindingIds: removingBindingIds })
        } else {
          for (const bid of removingBindingIds) {
            await required(api.deleteRoleBinding)(tenant, activeRole.id, bid)
          }
        }
        setCheckedBindingIds([])
        rbac.refresh()
      }}>
        <p>确定从角色「{activeRole.name}」中移除选中的 {removingBindingIds.length} 项关联对象？</p>
      </WorkbenchForm>
    )}
  </>
}

function deriveRoleConstraintTypes(role?: Role): ConstraintKind[] {
  if (role?.constraintTypes?.length) return role.constraintTypes
  const inferred: ConstraintKind[] = []
  if (role?.mutexRoleIds?.length) inferred.push('mutex')
  if (role?.maxUsers != null || role?.maxPermissions != null) inferred.push('cardinality')
  if (role?.prerequisiteRoleIds?.length) inferred.push('prerequisite')
  return inferred.length ? inferred : ['mutex', 'cardinality', 'prerequisite']
}

function RoleFormModal({
  role, category, allUserRoles, api, tenant, close, onError, saved,
}: {
  role?: Role
  category: RoleCategory
  allUserRoles: Role[]
  api: Partial<OperationsApi>
  tenant: string
  close(): void
  onError(error: unknown): void
  saved(id: string): void
}) {
  const effectiveCategory = role?.category ?? category
  const catLabel = categories.find(c => c.id === effectiveCategory)?.label ?? '角色'
  const [isCondition, setIsCondition] = useState<boolean>(() =>
    Boolean(role?.isCondition || role?.mutexRoleIds?.length || role?.maxUsers != null || role?.maxPermissions != null || role?.prerequisiteRoleIds?.length))
  const [constraintTypes, setConstraintTypes] = useState<ConstraintKind[]>(() => deriveRoleConstraintTypes(role))
  const [mutexIds, setMutexIds] = useState<string[]>(role?.mutexRoleIds ?? [])
  const [prereqIds, setPrereqIds] = useState<string[]>(role?.prerequisiteRoleIds ?? [])

  const candidatePool = allUserRoles.filter(r => r.id !== role?.id).map(r => ({ id: r.id, name: r.name }))
  const isUserRole = effectiveCategory === 'user'
  const hasMutex = isUserRole && isCondition && constraintTypes.includes('mutex')
  const hasCard = isUserRole && isCondition && constraintTypes.includes('cardinality')
  const hasPrereq = isUserRole && isCondition && constraintTypes.includes('prerequisite')

  return <WorkbenchForm title={role ? `编辑${catLabel}` : `新建${catLabel}`} wide={isUserRole} close={close} onError={onError} submit={async form => {
    const maxUsersRaw = hasCard ? field(form, 'maxUsers') : ''
    const maxPermsRaw = hasCard ? field(form, 'maxPermissions') : ''
    const result = await required(api.saveRole)(tenant, {
      name: field(form, 'name'),
      code: field(form, 'code'),
      category: effectiveCategory,
      dataScope: role?.dataScope ?? 'self',
      menuIds: role?.menuIds ?? [],
      actionCodes: role?.actionCodes ?? [],
      sortOrder: Number(field(form, 'sortOrder') || '0'),
      description: field(form, 'description'),
      isCondition: isUserRole ? isCondition : false,
      constraintTypes: isUserRole && isCondition ? constraintTypes : [],
      mutexRoleIds: hasMutex ? mutexIds : [],
      maxUsers: maxUsersRaw ? Number(maxUsersRaw) : null,
      maxPermissions: maxPermsRaw ? Number(maxPermsRaw) : null,
      prerequisiteRoleIds: hasPrereq ? prereqIds : [],
    }, role?.id)
    saved(result.id)
  }}>
    {isUserRole ? (
      <div className="jx-h-grid">
        <label><span className="jx-h-label">{renderRequiredLabel('角色名称 *')}</span><input name="name" defaultValue={role?.name ?? ''} required placeholder={`请输入${catLabel}名称`} /></label>
        <label><span className="jx-h-label">角色编码</span><input name="code" defaultValue={role?.code ?? ''} placeholder="选填，留空自动生成" /></label>
      </div>
    ) : (
      <div className="jx-h-form">
        <label><span className="jx-h-label">{renderRequiredLabel('角色名称 *')}</span><input name="name" defaultValue={role?.name ?? ''} required placeholder={`请输入${catLabel}名称`} /></label>
        <label><span className="jx-h-label">角色编码</span><input name="code" defaultValue={role?.code ?? ''} placeholder="选填，留空自动生成" /></label>
        <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(role?.sortOrder ?? 0)} /></label>
        <label><span className="jx-h-label">角色说明</span><textarea name="description" defaultValue={role?.description ?? ''} placeholder="选填，说明该角色的职责与授权范围" /></label>
      </div>
    )}

    {isUserRole && (
      <div className="jx-tools">
        <Switch checked={isCondition} onChange={setIsCondition} label="角色约束" />
      </div>
    )}

    {isUserRole && isCondition && <>
      <CheckList
        label="约束类型"
        items={constraintOptions}
        values={constraintTypes}
        disabledIds={role?.isPreRole ? ['prerequisite'] : undefined}
        change={vals => setConstraintTypes(vals as ConstraintKind[])}
      />
      {role?.isPreRole && <small className="jx-muted">当前角色已被其他角色设为先决角色，先决约束项已锁定。</small>}
      {hasMutex && (
        <CheckList
          label="互斥角色（同一用户不可同时持有，保存后双向同步）"
          items={candidatePool.filter(item => !prereqIds.includes(item.id))}
          values={mutexIds}
          change={setMutexIds}
        />
      )}
      {hasCard && (
        <div className="jx-two-col-form">
          <label>用户基数（可绑定人数上限）<input name="maxUsers" type="number" min="1" step="1" defaultValue={role?.maxUsers ?? ''} placeholder="正整数，留空不限" /></label>
          <label>权限基数（可授权功能菜单上限）<input name="maxPermissions" type="number" min="1" step="1" defaultValue={role?.maxPermissions ?? ''} placeholder="正整数，留空不限" /></label>
        </div>
      )}
      {hasPrereq && (
        <CheckList
          label="先决角色（用户须先持有全部先决角色才可分配本角色）"
          items={candidatePool.filter(item => !mutexIds.includes(item.id))}
          values={prereqIds}
          change={setPrereqIds}
        />
      )}
    </>}

    {isUserRole && (
      <div className="jx-h-grid">
        <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(role?.sortOrder ?? 0)} /></label>
        <label className="jx-h-span-2"><span className="jx-h-label">角色说明</span><textarea name="description" defaultValue={role?.description ?? ''} placeholder="选填，说明该角色的职责与授权范围" /></label>
      </div>
    )}
  </WorkbenchForm>
}

function RoleTargetPickerModal({
  api, tenant, role, organizations, positions, members, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  role: Role
  organizations: Organization[]
  positions: Position[]
  members: Member[]
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const targetType: BindingInput['targetType'] = role.category === 'user' ? 'member' : role.category
  const title = targetType === 'member' ? '选择用户' : targetType === 'org' ? '选择组织' : '选择岗位'
  const [keyword, setKeyword] = useState('')
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([])
  const action = useAction(onError)

  const boundIds = new Set(role.bindings.filter(b => b.targetType === targetType).map(b => b.targetId))
  const candidates = (
    targetType === 'member'
      ? members.filter(m => !m.isTenantAdministrator).map(m => ({ id: m.membershipId, name: m.displayName, sub: `${m.account} · ${m.primaryOrgName ?? '未分配'}` }))
      : targetType === 'org'
        ? organizations.map(o => ({ id: o.id, name: o.name, sub: `${o.code} · ${orgTypeLabels[o.orgType]}` }))
        : positions.map(p => ({ id: p.id, name: p.name, sub: p.fullNamePath ?? p.code }))
  ).filter(c => {
    const kw = keyword.trim().toLocaleLowerCase()
    return !kw || (c.name + ' ' + c.sub).toLocaleLowerCase().includes(kw)
  })

  function toggleItem(item: { id: string; name: string }) {
    if (boundIds.has(item.id)) return
    setPicked(prev => prev.some(x => x.id === item.id) ? prev.filter(x => x.id !== item.id) : [...prev, item])
  }

  function submit() {
    if (!picked.length) return
    void action.run(async () => {
      if (api.batchRoleBindings) {
        await api.batchRoleBindings(tenant, role.id, {
          targetType,
          targetIds: picked.map(p => p.id),
        })
      } else {
        for (const p of picked) {
          await required(api.createRoleBinding)(tenant, role.id, {
            targetType,
            targetId: p.id,
            targetName: p.name,
          })
        }
      }
      saved()
      close()
    })
  }

  return <Modal open={active} title={title} closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-picker-shell">
      <div className="jx-picker-selected-pane" aria-label="已选绑定对象">
        {picked.length > 0 ? picked.map(item => (
          <span className="jx-picker-tag" key={item.id}>
            <span>{item.name}</span>
            <button type="button" aria-label={'移除已选 ' + item.name} onClick={() => toggleItem(item)}><X size={13} /></button>
          </span>
        )) : <span className="jx-picker-placeholder">请在下方候选列表中勾选需要绑定到「{role.name}」的对象</span>}
      </div>

      <div className="jx-picker-box">
        <div className="jx-picker-box-header">
          <span className="jx-picker-box-tab">{title}候选列表</span>
          <input type="search" aria-label="搜索候选对象" placeholder="请输入名称或编码搜索" value={keyword} onChange={e => setKeyword(e.target.value)} />
        </div>
        <div className="jx-picker-list jx-picker-role-list" aria-label="候选对象列表">
          {candidates.map(c => {
            const bound = boundIds.has(c.id)
            const checked = bound || picked.some(x => x.id === c.id)
            return <label key={c.id} className="jx-picker-list-item" data-disabled={bound || undefined}>
              <div className="jx-picker-item-info">
                <span className="jx-picker-role-icon" aria-hidden>
                  {targetType === 'member' ? <UsersRound size={15} /> : targetType === 'org' ? <Building2 size={15} /> : <IdCard size={15} />}
                </span>
                <div className="jx-picker-item-copy">
                  <strong>{c.name}</strong>
                  <small>{c.sub}</small>
                </div>
              </div>
              <div className="jx-tools">
                {bound && <Badge tone="green">已绑定</Badge>}
                <input type="checkbox" checked={checked} disabled={bound} onChange={() => toggleItem({ id: c.id, name: c.name })} />
              </div>
            </label>
          })}
          {!candidates.length && <EmptyBox label="暂无匹配候选对象" />}
        </div>
      </div>

      {action.error && <p role="alert" className="jx-picker-error">{action.error}</p>}
      <div className="jx-picker-footer">
        <div className="jx-tools">
          <span>已选（{picked.length}）</span>
          {picked.length > 0 && <button type="button" className="jx-clear-link" onClick={() => setPicked([])}>清空</button>}
        </div>
        <div className="jx-tools">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="button" variant="primary" disabled={action.busy || !picked.length} onClick={submit}>
            {action.busy ? '正在提交…' : '确定'}
          </Button>
        </div>
      </div>
    </div>
  </Modal>
}
