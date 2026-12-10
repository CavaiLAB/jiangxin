import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Plus } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { BindingInput, DataScope, IdentityBundle, OperationsApi, PlatformModelRole, Role, RoleCategory } from '../api'
import { Badge, CheckList, field, ReadStatus, required, Segments, SelectField, SpacePicker, Table, useAction, useRead, useSpace, Warning, WorkbenchForm, Workspace } from './workbench'

const views = [{ id: 'roles', label: '角色管理' }, { id: 'identities', label: '身份管理' }, { id: 'permissions', label: '权限集合与动作菜单' }] as const
const categories = [{ id: 'user', label: '用户角色' }, { id: 'org', label: '组织角色' }, { id: 'position', label: '岗位角色' }] as const
const scopes = [
  { id: 'all', name: '全部数据' }, { id: 'company', name: '本公司及下属组织' }, { id: 'dept_and_sub', name: '本部门及下级' },
  { id: 'dept', name: '本部门' }, { id: 'self', name: '仅本人' },
] satisfies { id: DataScope; name: string }[]
const menus = [
  { id: 'home', name: '概览' }, { id: 'agent-services', name: '智能服务' }, { id: 'models', name: '模型服务' },
  { id: 'auth-apps', name: '应用接入' }, { id: 'integrations', name: '消息与验证码' }, { id: 'connectors', name: '连接器' },
  { id: 'system-params', name: '系统参数' }, { id: 'system-strategy', name: '系统策略' }, { id: 'org-directory', name: '组织管理' },
  { id: 'invitations', name: '用户管理与邀请' }, { id: 'roles-permissions', name: '角色与身份权限' }, { id: 'audit-notify', name: '日志审计与消息' },
]
const actions = [
  { id: 'org.create', name: '新建组织' }, { id: 'org.edit', name: '编辑组织' }, { id: 'member.invite', name: '邀请用户' },
  { id: 'member.approve', name: '审批入组' }, { id: 'role.assign', name: '分配角色' }, { id: 'audit.export', name: '导出审计' },
]

export function RolesPermissions({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  const [section, setSection] = useState<'workspace' | 'platform'>('workspace')
  return <Workspace title="角色与身份权限">
    {api.platformModelRoles && <Segments label="角色范围" options={[
      { id: 'workspace', label: '企业空间角色' }, { id: 'platform', label: '平台推理角色' },
    ] as const} value={section} change={setSection} />}
    {section === 'platform' ? <PlatformInferenceRoles api={api} onError={onAccessError} /> : <>
      <Warning>在企业空间内维护用户、组织及岗位角色，并将常用角色与岗位组合为身份。</Warning>
      <div className="jx-work-toolbar"><SpacePicker items={items} tenant={tenant} change={select} disabled={locked} /></div>
      <ReadStatus state={spaces} />
      {tenant ? <RbacView key={tenant} tenant={tenant} api={api} onError={onAccessError} /> : !spaces.pending && <p className="jx-empty">暂无企业空间</p>}
    </>}
  </Workspace>
}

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

function RbacView({ tenant, api, onError }: { tenant: string; api: Partial<OperationsApi>; onError(error: unknown): void }) {
  const [view, setView] = useState<typeof views[number]['id']>('roles')
  const [category, setCategory] = useState<RoleCategory>('user')
  const [selected, setSelected] = useState('')
  const [roleEdit, setRoleEdit] = useState<Role | 'new' | null>(null)
  const [identityEdit, setIdentityEdit] = useState<IdentityBundle | 'new' | null>(null)
  const [binding, setBinding] = useState(false)
  const [deletion, setDeletion] = useState<{ name: string; run(): Promise<void> } | null>(null)
  const result = useRead(tenant, signal => api.rbac?.(tenant, signal), onError)
  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)
  const roles = result.data?.roles ?? []
  const selectedRoles = roles.filter(role => role.category === category)
  const role = (view === 'roles' ? selectedRoles : roles).find(item => item.id === selected) ?? (view === 'roles' ? selectedRoles : roles)[0]
  const positions = directory.data?.positions ?? []
  const confirmDelete = (name: string, run: () => Promise<void>) => setDeletion({ name, run })
  return <>
    <div className="jx-work-toolbar jx-underline-toolbar"><Segments underline label="权限工作台" options={views} value={view} change={setView} /></div>
    <ReadStatus state={result} /><ReadStatus state={directory} />
    {view === 'roles' && <div className="jx-two-split jx-rbac-split">
      <aside className="jx-tree-pane" aria-label="角色列表">
        <header><strong>角色列表</strong><Button size="sm" variant="ghost" aria-label="新建角色" icon={<Plus size={15} />} onClick={() => setRoleEdit('new')} /></header>
        <Segments label="角色类别" options={categories} value={category} change={setCategory} />
        <div className="jx-group-items">{selectedRoles.map(item => <button type="button" className="jx-tree-item" key={item.id}
          aria-pressed={item.id === role?.id} onClick={() => setSelected(item.id)}><span>{item.name}</span>
          {item.isSystem && <Badge>内置</Badge>}
        </button>)}{!selectedRoles.length && <p className="jx-empty">暂无角色</p>}</div>
      </aside>
      <section className="jx-work-center" aria-label="角色绑定">
        {role ? <>
          <div className="jx-work-toolbar jx-work-title"><div><h2>{role.name}</h2><code>{role.code}</code>{role.description && <small className="jx-role-desc"> · {role.description}</small>}</div>
            <Button variant="primary" size="sm" onClick={() => setBinding(true)}>添加绑定</Button>
            <Button size="sm" variant="outline" onClick={() => setRoleEdit(role)}>编辑角色</Button>
            {!role.isSystem && <Button size="sm" variant="ghost" onClick={() => confirmDelete(role.name, () => required(api.deleteRole)(tenant, role.id))}>删除角色</Button>}
          </div>
          <Table label="角色绑定" columns={['绑定对象', '类型', '操作']} rows={role.bindings.map(item => ({
            id: item.id, cells: [item.targetName, targetNames[item.targetType],
              <Button size="sm" variant="ghost" onClick={() => confirmDelete(item.targetName, () => required(api.deleteRoleBinding)(tenant, role.id, item.id))}>移除绑定</Button>],
          }))} />
        </> : <p className="jx-empty">请选择角色</p>}
      </section>
    </div>}
    {view === 'identities' && <>
      <div className="jx-work-toolbar"><Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setIdentityEdit('new')}>新建身份</Button></div>
      <Table label="标准化身份" columns={['身份名称 / 编码', '描述', '角色', '岗位', '操作']} rows={(result.data?.identities ?? []).map(item => ({
        id: item.id, cells: [<>{item.name}<small>{item.code}</small></>, item.description,
          item.roleIds.map(id => roles.find(r => r.id === id)?.name ?? id).join('、') || '—',
          item.positionIds.map(id => positions.find(p => p.id === id)?.name ?? id).join('、') || '—',
          <div className="jx-tools"><Button size="sm" variant="ghost" onClick={() => setIdentityEdit(item)}>编辑身份</Button>
            <Button size="sm" variant="ghost" onClick={() => confirmDelete(item.name, () => required(api.deleteIdentity)(tenant, item.id))}>删除身份</Button></div>],
      }))} />
    </>}
    {view === 'permissions' && <>
      <div className="jx-work-toolbar"><SelectField label="配置角色" items={roles} value={role?.id ?? ''} change={setSelected} empty={roles.length ? undefined : '暂无角色'} /></div>
      {role && <Permissions key={JSON.stringify([role.id, role.dataScope, role.menuIds, role.actionCodes])} role={role} api={api} tenant={tenant} onError={onError} refresh={result.refresh} />}
    </>}
    {roleEdit && <RoleForm role={roleEdit === 'new' ? undefined : roleEdit} category={category} api={api} tenant={tenant}
      close={() => setRoleEdit(null)} onError={onError} saved={id => { setSelected(id); result.refresh() }} />}
    {identityEdit && <IdentityForm value={identityEdit === 'new' ? undefined : identityEdit} roles={roles} positions={positions} api={api} tenant={tenant}
      close={() => setIdentityEdit(null)} onError={onError} refresh={result.refresh} />}
    {binding && role && <BindingForm api={api} tenant={tenant} role={role} organizations={directory.data?.organizations ?? []}
      positions={positions} close={() => setBinding(false)} onError={onError} refresh={result.refresh} />}
    {deletion && <WorkbenchForm title="确认移除" close={() => setDeletion(null)} onError={onError} submitLabel="移除" submit={async () => { await deletion.run(); result.refresh() }}>
      <p>确认移除「{deletion.name}」？</p>
    </WorkbenchForm>}
  </>
}

const targetNames = { member: '用户', org: '组织', position: '岗位' } satisfies Record<BindingInput['targetType'], string>
type Named = { id: string; name: string }
function BindingForm({ api, tenant, role, organizations, positions, close, onError, refresh }: {
  api: Partial<OperationsApi>; tenant: string; role: Role; organizations: Named[]; positions: Named[]; close(): void; onError(error: unknown): void; refresh(): void
}) {
  const targetType = role.category === 'user' ? 'member' : role.category
  const [query, setQuery] = useState('')
  const [id, setId] = useState('')
  const members = useRead(targetType === 'member' ? JSON.stringify([tenant, query]) : '', signal => api.members?.(tenant, { q: query.trim(), limit: 50 }, signal), onError)
  const candidates = targetType === 'org' ? organizations : targetType === 'position' ? positions : (members.data?.items ?? [])
    .map(member => ({ id: member.membershipId, name: member.displayName + ' · ' + member.account, displayName: member.displayName }))
  const list = candidates.filter(item => !role.bindings.some(binding => binding.targetType === targetType && binding.targetId === item.id))
  const target = list.find(item => item.id === id)
  return <WorkbenchForm title="添加角色绑定" close={close} onError={onError} submit={async () => {
    if (!target) throw new Error('请选择对象')
    await required(api.createRoleBinding)(tenant, role.id, { targetType, targetId: target.id, targetName: 'displayName' in target ? String(target.displayName) : target.name })
    refresh()
  }}>
    {targetType === 'member' && <><label>搜索用户<input value={query} onChange={e => { setId(''); setQuery(e.target.value) }} /></label><ReadStatus state={members} /></>}
    <SelectField label={targetNames[targetType]} items={list} value={id} change={setId} empty="请选择绑定对象" required />
  </WorkbenchForm>
}

function RoleForm({ role, category, api, tenant, close, onError, saved }: {
  role?: Role; category: RoleCategory; api: Partial<OperationsApi>; tenant: string; close(): void; onError(error: unknown): void; saved(id: string): void
}) {
  return <WorkbenchForm title={role ? '编辑角色' : '新建角色'} close={close} onError={onError} submit={async data => {
    const result = await required(api.saveRole)(tenant, {
      code: field(data, 'code'), name: field(data, 'name'), category: role?.category ?? category,
      dataScope: role?.dataScope ?? 'self', menuIds: role?.menuIds ?? [], actionCodes: role?.actionCodes ?? [],
      description: field(data, 'description'),
    }, role?.id)
    saved(result.id)
  }}>
    <p>{categories.find(item => item.id === (role?.category ?? category))?.label}</p>
    <label>角色名称<input name="name" defaultValue={role?.name} required /></label>
    <label>角色编码<input name="code" defaultValue={role?.code} readOnly={role?.isSystem} required /></label>
    <label>角色说明<textarea name="description" defaultValue={role?.description ?? ''} placeholder="选填，说明该角色的授权用途" /></label>
  </WorkbenchForm>
}

function IdentityForm({ value, roles, positions, api, tenant, close, onError, refresh }: {
  value?: IdentityBundle; roles: Role[]; positions: Named[]; api: Partial<OperationsApi>; tenant: string; close(): void; onError(error: unknown): void; refresh(): void
}) {
  const [roleIds, setRoleIds] = useState(value?.roleIds ?? [])
  const [positionIds, setPositionIds] = useState(value?.positionIds ?? [])
  return <WorkbenchForm title={value ? '编辑身份' : '新建身份'} close={close} onError={onError} submit={async data => {
    await required(api.saveIdentity)(tenant, { code: field(data, 'code'), name: field(data, 'name'), description: field(data, 'description'), roleIds, positionIds }, value?.id)
    refresh()
  }}>
    <label>身份名称<input name="name" defaultValue={value?.name} required /></label>
    <label>身份编码<input name="code" defaultValue={value?.code} required /></label>
    <label>身份描述<textarea name="description" defaultValue={value?.description} /></label>
    <CheckList label="包含角色" items={roles} values={roleIds} change={setRoleIds} />
    <CheckList label="包含岗位" items={positions} values={positionIds} change={setPositionIds} />
  </WorkbenchForm>
}

function Permissions({ role, api, tenant, onError, refresh }: { role: Role; api: Partial<OperationsApi>; tenant: string; onError(error: unknown): void; refresh(): void }) {
  const [scope, setScope] = useState(role.dataScope)
  const [menuIds, setMenuIds] = useState(role.menuIds)
  const [actionCodes, setActionCodes] = useState(role.actionCodes)
  const [saved, setSaved] = useState(false)
  const action = useAction(onError)
  const withExisting = (known: Named[], current: string[]) => [...known, ...current.filter(id => !known.some(item => item.id === id)).map(id => ({ id, name: id }))]
  return <form className="jx-work-form jx-permission-form" onSubmit={event => {
    event.preventDefault()
    void action.run(async () => {
      await required(api.saveRole)(tenant, { code: role.code, name: role.name, category: role.category, dataScope: scope, menuIds, actionCodes, description: role.description }, role.id)
      setSaved(true); refresh()
    })
  }}>
    <SelectField label="数据权限范围" items={scopes} value={scope} change={id => { setSaved(false); setScope(id as DataScope) }} />
    <CheckList label="菜单可见范围" items={withExisting(menus, role.menuIds)} values={menuIds} change={ids => { setSaved(false); setMenuIds(ids) }} />
    <CheckList label="动作权限" items={withExisting(actions, role.actionCodes)} values={actionCodes} change={ids => { setSaved(false); setActionCodes(ids) }} />
    {action.error && <p role="alert">{action.error}</p>}{saved && <p role="status">权限设置已保存。</p>}
    <div><Button type="submit" variant="primary" disabled={action.busy}>保存权限</Button></div>
  </form>
}
