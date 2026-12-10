import { useContext, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Award, Building2, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, FileX2, IdCard, Network, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, UsersRound, X } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { Member, MemberQuery, OperationsApi, Organization, OrganizationDirectory as Directory, OrgType, Position, Role, RoleCategory } from '../api'
import { AssignmentFields, MemberTable, type ExternalMemberSearch } from './Members'
import { Badge, CheckList, EmptyBox, field, ReadStatus, required, Segments, SelectField, SpacePicker, Table, useAction, useRead, useSpace, Warning, WorkbenchContext, WorkbenchForm } from './workbench'

const order: Record<OrgType, OrgType[]> = { group: ['company', 'sub', 'dept'], company: ['sub', 'dept'], sub: ['dept'], dept: ['dept'] }
const kinds: Record<OrgType, string> = { group: '集团', company: '公司', sub: '子公司', dept: '部门' }
const emptyDirectory: Directory = { organizations: [], positions: [], groups: [] }

type TreeItem = {
  id: string; parent: string | null; name: string; code: string; icon: ReactNode; badges?: ReactNode; isResponsible?: boolean
}

function DirectoryTree({ title, nodes, selected, select, create, createChild, edit, remove, setDuty, wide, toggleWide, hidden, disabled }: {
  title: string; nodes: TreeItem[]; selected: string; select(id: string): void
  create(): void; createChild?(node: TreeItem): void; edit(node: TreeItem): void; remove(node: TreeItem): void
  setDuty?(node: TreeItem): void; wide: boolean; toggleWide(): void; hidden?: boolean; disabled?: boolean
}) {
  const [closed, setClosed] = useState<string[]>([])
  const [filterOpen, setFilterOpen] = useState(false)
  const [query, setQuery] = useState('')
  if (hidden) return null
  const keyword = query.trim().toLocaleLowerCase()
  const children = new Map<string | null, TreeItem[]>()
  const ids = new Set(nodes.map(node => node.id))
  for (const node of nodes) {
    const parent = node.parent && ids.has(node.parent) ? node.parent : null
    children.set(parent, [...(children.get(parent) ?? []), node])
  }
  function renderNode(node: TreeItem, path: string[]): ReactNode {
    if (path.includes(node.id)) return null
    const branches = children.get(node.id) ?? []
    const open = !closed.includes(node.id)
    const active = node.id === selected
    return <li key={node.id}>
      <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': path.length } as CSSProperties}>
        {branches.length > 0
          ? <button type="button" className="jx-tree-expander" aria-label={(open ? '收起 ' : '展开 ') + node.name}
              aria-expanded={open} onClick={() => setClosed(open ? [...closed, node.id] : closed.filter(id => id !== node.id))}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          : <span className="jx-tree-expander" aria-hidden />}
        <button type="button" className="jx-tree-item" title={node.name} aria-pressed={active} onClick={() => select(node.id)}>
          <span className="jx-tree-node-icon" aria-hidden>{node.icon}</span>
          <span className="jx-tree-node-name">{node.name}</span>
          {node.badges}
        </button>
        {active && <div className="jx-tree-row-actions">
          {createChild && <button type="button" className="jx-tree-mini-btn" title={'新建下级' + title} aria-label={'新建下级' + title} onClick={() => createChild(node)}><Plus size={13} /></button>}
          {setDuty && !node.isResponsible && <button type="button" className="jx-tree-mini-btn" title="设为责任岗位" aria-label="设为责任岗位" onClick={() => setDuty(node)}><Award size={13} /></button>}
          <button type="button" className="jx-tree-mini-btn" title={'编辑当前' + title} aria-label={'编辑当前' + title} onClick={() => edit(node)}><Pencil size={12} /></button>
          <button type="button" className="jx-tree-mini-btn danger" title={'删除当前' + title} aria-label={'删除当前' + title} onClick={() => remove(node)}><Trash2 size={12} /></button>
        </div>}
      </div>
      {open && branches.length > 0 && <ul>{branches.map(child => renderNode(child, [...path, node.id]))}</ul>}
    </li>
  }
  const roots = keyword ? nodes.filter(node => (node.name + ' ' + node.code).toLocaleLowerCase().includes(keyword)) : (children.get(null) ?? [])
  return <section className="jx-tree-pane jx-org-tree-pane" data-wide={wide || undefined} aria-label={title + '树'}>
    <header className="jx-tree-header">
      <strong>{title}</strong>
      <div className="jx-tools jx-tree-header-tools">
        <button type="button" className="jx-tree-header-btn" data-active={filterOpen || undefined}
          aria-label={'搜索' + title + '开关'} title={'搜索' + title}
          onClick={() => { setFilterOpen(v => !v); if (filterOpen) setQuery('') }}>
          <Search size={14} />
        </button>
        <button type="button" className="jx-tree-header-btn" disabled={disabled}
          aria-label={'新建' + title} title={'新建' + title} onClick={create}>
          <Plus size={16} />
        </button>
        <button type="button" className="jx-tree-header-btn"
          aria-label={(wide ? '收起' : '展开') + title + '面板'} title={wide ? '恢复双栏宽度' : '展开宽屏视图'}
          aria-expanded={wide} onClick={toggleWide}>
          {wide ? <ChevronsLeft size={15} /> : <ChevronsRight size={15} />}
        </button>
      </div>
    </header>
    {filterOpen && <div className="jx-tree-search-wrap">
      <input className="jx-tree-search" placeholder={'搜索' + title + '名称 / 编码'} aria-label={'搜索' + title}
        value={query} onChange={e => setQuery(e.target.value)} autoFocus />
    </div>}
    {roots.length ? <ul className="jx-org-tree-list">{roots.map(node => keyword
      ? <li key={node.id}>
          <div className="jx-tree-row" data-selected={node.id === selected || undefined}>
            <button type="button" className="jx-tree-item" aria-pressed={node.id === selected} onClick={() => select(node.id)}>
              <span className="jx-tree-node-icon" aria-hidden>{node.icon}</span>
              <span className="jx-tree-node-name">{node.name}</span>
              {node.badges}
            </button>
          </div>
        </li>
      : renderNode(node, []))}</ul> : <EmptyBox label={'暂无' + title} />}
  </section>
}

export function OrganizationDirectory({ api, navigate, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, tenant, items, locked, select, refresh } = useSpace(api, onAccessError)
  const [creatingSpace, setCreatingSpace] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const pendingCount = items.find(item => item.tenantId === tenant)?.pendingApprovalCount ?? 0

  return <section className="jx-org-outside" aria-label="组织管理">
    <h1 className="jx-visually-hidden">组织管理</h1>
    <Warning extra={<div className="jx-tools jx-org-space-tools">
      {(!locked || items.length > 1) && <SpacePicker items={items} tenant={tenant} change={select} disabled={locked} />}
      {!locked && <Button size="sm" variant="outline" onClick={() => setCreatingSpace(true)} icon={<Plus size={14} />}>新建企业空间</Button>}
      <Button size="sm" variant="outline" onClick={() => navigate('join-approvals')}>
        邮件邀请与入组审批{tenant ? `（${pendingCount}）` : ''}
      </Button>
    </div>}>
      组织、权限模块的详细说明介绍，请查阅使用帮助，
      <button type="button" className="jx-alert-link" onClick={() => setHelpOpen(true)}>点击查看</button>
    </Warning>
    <div className="jx-content-wrapper vertical jx-org-card">
      <ReadStatus state={spaces} />
      {tenant ? <DirectoryView key={tenant} api={api} tenant={tenant} navigate={navigate} onError={onAccessError} /> :
        !spaces.pending && <EmptyBox label="暂无企业空间" />}
    </div>
    {creatingSpace && <WorkbenchForm title="新建企业空间" close={() => setCreatingSpace(false)} onError={onAccessError} submit={async data => {
      const space = await required(api.createSpace)({ code: field(data, 'code'), name: field(data, 'name') })
      select(space.tenantId)
      refresh()
    }}>
      <label>企业空间名称<input name="name" required /></label><label>企业空间编码<input name="code" required /></label>
    </WorkbenchForm>}
    {helpOpen && <Modal open title="组织与权限配置说明" closeLabel="关闭" onClose={() => setHelpOpen(false)} className="jx-work-modal">
      <div className="jx-work-form">
        <p><strong>1. 组织与岗位层级：</strong>支持「集团 / 公司 / 子公司 / 部门」多级组织树；每个组织下可设置默认岗位与唯一责任岗位。</p>
        <p><strong>2. 添加用户与兼岗归属：</strong>点击「添加用户」可从企业现有成员中批量勾选加入当前部门或岗位，也可直接新建成员账号并自动定岗。</p>
        <p><strong>3. 组织角色与岗位角色：</strong>切换到「组织角色 / 岗位角色」页签，可为当前组织节点或岗位节点附加额外角色权限，节点下所有成员自动继承。</p>
        <div className="jx-form-actions"><Button type="button" variant="primary" onClick={() => setHelpOpen(false)}>我知道了</Button></div>
      </div>
    </Modal>}
  </section>
}

function DirectoryView({ api, tenant, navigate, onError }: { api: Partial<OperationsApi>; tenant: string; navigate(route: string): void; onError(error: unknown): void }) {
  const workspace = useContext(WorkbenchContext)
  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)
  const data = directory.data ?? emptyDirectory
  const [orgId, setOrg] = useState('')
  const [positionId, setPosition] = useState('')
  const [widePane, setWidePane] = useState<'org' | 'position' | null>(null)
  const [descendants, setDescendants] = useState(true)
  const [mode, setMode] = useState<'users' | 'roles'>('users')
  const [search, setSearch] = useState<ExternalMemberSearch>({ q: '', status: '' })
  const [orgEditor, setOrgEditor] = useState<{ mode: 'create' | 'edit'; target?: Organization; parentId?: string } | null>(null)
  const [posEditor, setPosEditor] = useState<{ mode: 'create' | 'edit'; target?: Position } | null>(null)
  const [dutyPosition, setDutyPosition] = useState<Position | null>(null)
  const [userPickerOpen, setUserPickerOpen] = useState(false)
  const [rolePickerOpen, setRolePickerOpen] = useState(false)
  const [selectedRoleBindings, setSelectedRoleBindings] = useState<string[]>([])
  const [removingRoles, setRemovingRoles] = useState(false)
  const [deletion, setDeletion] = useState<{ id: string; name: string; kind: 'org' | 'position' } | null>(null)
  const [memberVersion, updateMembers] = useState(0)

  const organization = data.organizations.find(item => item.id === orgId) ?? data.organizations[0]
  const positions = data.positions.filter(item => item.organizationId === organization?.id)
  const position = positions.find(item => item.id === positionId)
  const roles = useRead(mode === 'roles' || rolePickerOpen ? tenant : '', signal => api.rbac?.(tenant, signal), onError)
  const roleLabel = position ? '岗位角色' : '组织角色'
  const targetType = position ? 'position' : 'org'
  const targetId = position ? position.id : organization?.id ?? ''
  const targetName = position ? position.name : organization?.name ?? ''

  const setOrganization = (id: string) => {
    setOrg(id)
    setPosition('')
    setSelectedRoleBindings([])
  }
  const selectPosition = (id: string) => {
    setPosition(current => current === id ? '' : id)
    setSelectedRoleBindings([])
  }

  const boundRoles = (roles.data?.roles ?? []).flatMap(role => {
    const binding = role.bindings.find(b => b.targetType === targetType && b.targetId === targetId)
    if (!binding) return []
    return [{ role, binding }]
  }).filter(({ role }) => {
    const kw = search.q.trim().toLocaleLowerCase()
    if (!kw) return true
    return [role.code, role.name, role.description ?? ''].some(text => text.toLocaleLowerCase().includes(kw))
  })
  const checkedBindings = selectedRoleBindings.filter(id => boundRoles.some(item => item.binding.id === id))
  const allRolesChecked = boundRoles.length > 0 && checkedBindings.length === boundRoles.length
  const hasChildren = deletion?.kind === 'org' && data.organizations.some(item => item.parentId === deletion.id)

  const tabsToolbar = <div className="jx-work-toolbar jx-underline-toolbar">
    <Segments underline label="组织成员与角色" options={[{ id: 'users', label: '用户列表' }, { id: 'roles', label: roleLabel }] as const}
      value={mode} change={next => { setMode(next); setSelectedRoleBindings([]) }} />
    <div className="jx-tools">
      {mode === 'users' && !position && <label className="jx-muted jx-inline-check">
        <input type="checkbox" checked={descendants} onChange={e => setDescendants(e.target.checked)} />包含下级组织成员
      </label>}
      {organization && <span className="jx-muted"><Building2 size={13} />{organization.name}{position && ' › ' + position.name}</span>}
    </div>
  </div>

  return <>
    <ReadStatus state={directory} />
    <div className="jx-directory-split">
      <DirectoryTree title="组织" selected={organization?.id ?? ''} select={setOrganization}
        wide={widePane === 'org'} hidden={widePane === 'position'}
        toggleWide={() => setWidePane(current => current === 'org' ? null : 'org')}
        create={() => setOrgEditor({ mode: 'create', parentId: organization?.id })}
        createChild={item => setOrgEditor({ mode: 'create', parentId: item.id })}
        edit={item => {
          const found = data.organizations.find(o => o.id === item.id)
          if (found) setOrgEditor({ mode: 'edit', target: found })
        }}
        remove={item => setDeletion({ id: item.id, name: item.name, kind: 'org' })}
        nodes={[...data.organizations].sort((a, b) => a.sortOrder - b.sortOrder).map(item => ({
          ...item,
          parent: item.parentId,
          icon: item.parentId === null || item.orgType !== 'dept' ? <Building2 size={15} /> : <Network size={15} />,
        }))} />
      <DirectoryTree title="岗位" selected={position?.id ?? ''} select={selectPosition}
        wide={widePane === 'position'} hidden={widePane === 'org'}
        toggleWide={() => setWidePane(current => current === 'position' ? null : 'position')}
        create={() => setPosEditor({ mode: 'create' })}
        disabled={!organization}
        edit={item => {
          const found = positions.find(p => p.id === item.id)
          if (found) setPosEditor({ mode: 'edit', target: found })
        }}
        setDuty={item => {
          const found = positions.find(p => p.id === item.id)
          if (found) setDutyPosition(found)
        }}
        remove={item => setDeletion({ id: item.id, name: item.name, kind: 'position' })}
        nodes={positions.map(item => ({
          ...item,
          parent: item.parentPositionId,
          isResponsible: item.isResponsible,
          icon: <IdCard size={15} />,
          badges: <>
            {item.isResponsible && <Badge tone="red">责任岗位</Badge>}
            {!item.isResponsible && item.isDefault && <Badge tone="neutral">默认</Badge>}
          </>,
        }))} />
      <section className="jx-work-center" aria-label="组织成员与角色">
        <form className="jx-work-toolbar jx-search-header" onSubmit={event => {
          event.preventDefault()
          const formData = new FormData(event.currentTarget)
          setSearch({ q: field(formData, 'q'), status: (mode === 'users' ? field(formData, 'status') : '') as MemberQuery['status'] })
        }} onReset={() => setSearch({ q: '', status: '' })}>
          <label>关键词<input name="q" placeholder="请输入关键词" /></label>
          {mode === 'users' && <label>状态<select name="status" defaultValue="">
            <option value="">请选择</option>
            <option value="active">启用</option>
            <option value="locked">锁定</option>
            <option value="disabled">禁用</option>
          </select></label>}
          <Button type="submit" variant="primary" size="sm">查 询</Button>
          <Button type="reset" size="sm" variant="outline">重 置</Button>
        </form>
        {tabsToolbar}
        {mode === 'users'
          ? <MemberTable key={JSON.stringify([organization?.id, position?.id, descendants, memberVersion])}
              api={api} tenant={tenant} directory={data} onError={onError}
              externalSearch={search}
              nodeContext={{ orgId: organization?.id, orgName: organization?.name, positionId: position?.id, positionName: position?.name }}
              filter={{ orgId: organization?.id, positionId: position?.id, descendants: position ? false : descendants }}
              tools={<>
                <Button variant="primary" size="sm" disabled={!organization} onClick={() => setUserPickerOpen(true)} icon={<Plus size={15} />}>添加用户</Button>
                <Button size="sm" variant="outline" disabled={!organization} onClick={() => {
                  if (!organization) return
                  workspace?.setInvitationTarget({ tenantId: tenant, organizationId: organization.id, positionId: position?.id })
                  navigate('send-invitation')
                }}>发送邮件邀请</Button>
              </>} />
          : <>
              <Warning compact>给当前{position ? '岗位' : '组织'}节点附加额外权限</Warning>
              <div className="jx-work-toolbar jx-table-action-bar">
                <div className="jx-tools">
                  <Button variant="primary" size="sm" disabled={!targetId} onClick={() => setRolePickerOpen(true)} icon={<Plus size={15} />}>
                    {'添加' + roleLabel}
                  </Button>
                  <button type="button" className="jx-remove-link" disabled={!checkedBindings.length} onClick={() => setRemovingRoles(true)}>
                    <FileX2 size={14} aria-hidden />移除
                  </button>
                  {checkedBindings.length > 0 && <span className="jx-muted">已选 {checkedBindings.length} 项</span>}
                </div>
                <div className="jx-tools">
                  <Button size="sm" variant="ghost" aria-label="刷新角色列表" title="刷新角色列表" onClick={roles.refresh} icon={<RefreshCw size={14} />} />
                </div>
              </div>
              <ReadStatus state={roles} />
              <Table label={roleLabel} columns={[
                <input type="checkbox" aria-label={'全选' + roleLabel} checked={allRolesChecked} disabled={!boundRoles.length}
                  onChange={e => setSelectedRoleBindings(e.target.checked ? boundRoles.map(item => item.binding.id) : [])} />,
                '序号', '角色编码', '角色名称', '角色说明',
              ]} rows={boundRoles.map(({ role, binding }, index) => ({
                id: binding.id,
                cells: [
                  <input type="checkbox" aria-label={'选择角色 ' + role.name} checked={checkedBindings.includes(binding.id)}
                    onChange={e => setSelectedRoleBindings(e.target.checked ? [...checkedBindings, binding.id] : checkedBindings.filter(id => id !== binding.id))} />,
                  index + 1,
                  <code>{role.code}</code>,
                  <div className="jx-tools"><span>{role.name}</span>{role.isSystem && <Badge tone="neutral">内置</Badge>}</div>,
                  role.description || '—',
                ],
              }))} />
            </>}
      </section>
    </div>

    {orgEditor && <OrganizationForm api={api} tenant={tenant} editing={orgEditor.target} defaultParentId={orgEditor.parentId}
      items={data.organizations} onError={onError} close={() => setOrgEditor(null)}
      saved={id => { setOrganization(id); directory.refresh() }} />}

    {posEditor && organization && <PositionForm api={api} tenant={tenant} organization={organization}
      editing={posEditor.target} selectedParent={posEditor.mode === 'create' ? position : undefined}
      positions={positions} allPositions={data.positions}
      close={() => setPosEditor(null)} onError={onError} saved={id => { setPosition(id); directory.refresh() }} />}

    {dutyPosition && organization && <WorkbenchForm title="设为责任岗位" close={() => setDutyPosition(null)} onError={onError} submitLabel="确定"
      submit={async () => {
        await required(api.savePosition)(tenant, {
          organizationId: dutyPosition.organizationId,
          parentPositionId: dutyPosition.parentPositionId,
          name: dutyPosition.name,
          code: dutyPosition.code,
          isResponsible: true,
          isDefault: dutyPosition.isDefault,
          mutexPositionIds: dutyPosition.mutexPositionIds,
          maxHolders: dutyPosition.maxHolders,
          prerequisitePositionIds: dutyPosition.prerequisitePositionIds,
        }, dutyPosition.id)
        directory.refresh()
      }}>
      <p>确定将岗位「{dutyPosition.name}」设置为「{organization.name}」的责任岗位？</p>
    </WorkbenchForm>}

    {userPickerOpen && organization && <UserSelectModal api={api} tenant={tenant} directory={data}
      organization={organization} position={position} onError={onError}
      close={() => setUserPickerOpen(false)}
      saved={() => updateMembers(value => value + 1)} />}

    {rolePickerOpen && targetId && <RoleSelectModal api={api} tenant={tenant}
      roleType={position ? 'position' : 'org'} roleLabel={roleLabel}
      targetId={targetId} targetName={targetName}
      roles={roles.data?.roles ?? []} loading={!!roles.pending}
      onError={onError} close={() => setRolePickerOpen(false)}
      saved={() => roles.refresh()} />}

    {removingRoles && <WorkbenchForm title={'移除' + roleLabel} close={() => setRemovingRoles(false)} onError={onError} submitLabel="移除"
      submit={async () => {
        for (const bindingId of checkedBindings) {
          const match = boundRoles.find(item => item.binding.id === bindingId)
          if (match) await required(api.deleteRoleBinding)(tenant, match.role.id, match.binding.id)
        }
        setSelectedRoleBindings([])
        roles.refresh()
      }}>
      <p>此操作将从当前{position ? '岗位' : '组织'}「{targetName}」中移除选中的 {checkedBindings.length} 个{roleLabel}，是否继续？</p>
    </WorkbenchForm>}

    {deletion && <WorkbenchForm title={deletion.kind === 'org' ? '删除组织' : '删除岗位'} close={() => setDeletion(null)} onError={onError}
      submitLabel={hasChildren ? '关闭' : '删除'} submit={async () => {
        if (hasChildren) return
        await (deletion.kind === 'org' ? required(api.deleteOrganization) : required(api.deletePosition))(tenant, deletion.id)
        if (deletion.kind === 'position' && deletion.id === positionId) setPosition('')
        directory.refresh()
      }}>
      <p>{hasChildren ? '该组织仍有下级组织，请先处理下级组织。' : '确认删除「' + deletion.name + '」？'}</p>
    </WorkbenchForm>}
  </>
}

function UserSelectModal({ api, tenant, directory, organization, position, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; directory: Directory
  organization: Organization; position?: Position; close(): void; saved(): void; onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [tab, setTab] = useState<'select' | 'create'>('select')
  const [scope, setScope] = useState<{ kind: 'all' | 'org' | 'group'; id: string }>({ kind: 'all', id: '' })
  const [keyword, setKeyword] = useState('')
  const [picked, setPicked] = useState<Member[]>([])
  const action = useAction(onError)

  const candidateQuery: MemberQuery = {
    limit: 100,
    q: keyword.trim() || undefined,
    orgId: scope.kind === 'org' && scope.id ? scope.id : undefined,
    groupId: scope.kind === 'group' && scope.id ? scope.id : undefined,
    descendants: scope.kind === 'org' ? true : undefined,
  }
  const candidates = useRead(tab === 'select' ? JSON.stringify(['picker-members', tenant, candidateQuery]) : '',
    signal => api.members?.(tenant, candidateQuery, signal), onError)
  const currentNodeMembers = useRead(tab === 'select' ? JSON.stringify(['picker-existing', tenant, organization.id, position?.id ?? '']) : '',
    signal => api.members?.(tenant, { orgId: organization.id, positionId: position?.id, descendants: false, limit: 200 }, signal), onError)
  const existingIds = new Set((currentNodeMembers.data?.items ?? []).map(m => m.membershipId))
  const list = candidates.data?.items ?? []

  function toggleMember(member: Member) {
    if (existingIds.has(member.membershipId)) return
    setPicked(prev => prev.some(item => item.membershipId === member.membershipId)
      ? prev.filter(item => item.membershipId !== member.membershipId)
      : [...prev, member])
  }

  function submitExisting() {
    if (!picked.length) return
    void action.run(async () => {
      const ids = picked.map(m => m.membershipId)
      if (api.batchMembers) {
        try {
          await api.batchMembers(tenant, {
            action: 'bind_node',
            membershipIds: ids,
            organizationId: organization.id,
            positionId: position?.id,
          })
          saved()
          close()
          return
        } catch (err) {
          if (!(err instanceof Error && 'status' in err && (err as { status?: number }).status === 400 && api.assignMember)) throw err
        }
      }
      for (const member of picked) {
        await required(api.assignMember)(tenant, member.membershipId, {
          primaryOrgId: organization.id,
          primaryPositionId: position?.id ?? null,
        })
      }
      saved()
      close()
    })
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void action.run(async () => {
      await required(api.createMember)(tenant, {
        identifier: field(form, 'identifier'),
        displayName: field(form, 'displayName'),
        initialPassword: String(form.get('initialPassword') || '') || undefined,
        organizationId: field(form, 'organizationId'),
        positionId: field(form, 'positionId') || undefined,
      })
      saved()
      close()
    })
  }

  return <Modal open={active} title="选择用户" closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-picker-shell">
      <div className="jx-picker-top-bar">
        <Segments label="添加用户方式" options={[
          { id: 'select', label: '从现有用户选择' },
          { id: 'create', label: '新建账号并加入' },
        ] as const} value={tab} change={setTab} />
        <span className="jx-muted">归属节点：{organization.name}{position ? ' / ' + position.name : ''}</span>
      </div>

      {tab === 'select' ? <>
        <div className="jx-picker-selected-pane" aria-label="已选用户">
          {picked.length > 0 ? picked.map(member => <span className="jx-picker-tag" key={member.membershipId}>
            <span>{member.displayName}（{member.account}）</span>
            <button type="button" aria-label={'移除已选 ' + member.displayName} onClick={() => toggleMember(member)}><X size={13} /></button>
          </span>) : <span className="jx-picker-placeholder">请在下方候选列表中勾选需要加入当前{position ? '岗位' : '组织'}的用户</span>}
        </div>

        <div className="jx-picker-box">
          <div className="jx-picker-box-header">
            <span className="jx-picker-box-tab">企业成员目录</span>
            <input type="search" aria-label="搜索候选用户" placeholder="请输入关键词（姓名、账号、邮箱）"
              value={keyword} onChange={e => setKeyword(e.target.value)} />
          </div>
          <div className="jx-picker-split">
            <aside className="jx-picker-nav" aria-label="按组织或分组筛选">
              <button type="button" className="jx-picker-nav-item" aria-pressed={scope.kind === 'all'}
                onClick={() => setScope({ kind: 'all', id: '' })}>
                <UsersRound size={14} /><span>全部用户</span>
              </button>
              <div className="jx-picker-nav-group">按组织架构</div>
              {[...directory.organizations].sort((a, b) => a.sortOrder - b.sortOrder).map(org => (
                <button type="button" key={org.id} className="jx-picker-nav-item"
                  style={{ paddingInlineStart: `${12 + Math.min(org.depth, 4) * 10}px` }}
                  aria-pressed={scope.kind === 'org' && scope.id === org.id}
                  onClick={() => setScope({ kind: 'org', id: org.id })}>
                  {org.orgType === 'dept' ? <Network size={14} /> : <Building2 size={14} />}
                  <span>{org.name}</span>
                </button>
              ))}
              {directory.groups.length > 0 && <>
                <div className="jx-picker-nav-group">按用户组</div>
                {directory.groups.map(g => (
                  <button type="button" key={g.id} className="jx-picker-nav-item"
                    aria-pressed={scope.kind === 'group' && scope.id === g.id}
                    onClick={() => setScope({ kind: 'group', id: g.id })}>
                    <UsersRound size={14} /><span>{g.name}</span>
                  </button>
                ))}
              </>}
            </aside>
            <div className="jx-picker-list" aria-label="候选用户列表">
              <ReadStatus state={candidates} />
              {list.map(member => {
                const alreadyIn = existingIds.has(member.membershipId)
                const checked = alreadyIn || picked.some(item => item.membershipId === member.membershipId)
                const initial = Array.from(member.displayName || member.account)[0]?.toUpperCase() ?? 'U'
                return <label key={member.membershipId} className="jx-picker-list-item" data-disabled={alreadyIn || undefined}>
                  <div className="jx-picker-item-info">
                    <span className="jx-picker-avatar" aria-hidden>{initial}</span>
                    <div className="jx-picker-item-copy">
                      <strong>{member.displayName} <small>({member.account})</small></strong>
                      <small>{[member.primaryOrgName, member.primaryPositionName].filter(Boolean).join(' / ') || member.email || '未分配组织'}</small>
                    </div>
                  </div>
                  <div className="jx-tools">
                    {alreadyIn && <Badge tone="neutral">已加入</Badge>}
                    <input type="checkbox" checked={checked} disabled={alreadyIn} onChange={() => toggleMember(member)} />
                  </div>
                </label>
              })}
              {!candidates.pending && !list.length && <EmptyBox label="暂无可选用户，可切换至「新建账号并加入」" />}
            </div>
          </div>
        </div>

        {action.error && <p className="jx-picker-error" role="alert">{action.error}</p>}
        <div className="jx-picker-footer">
          <div className="jx-tools">
            <span>已选（{picked.length}）</span>
            {picked.length > 0 && <button type="button" className="jx-clear-link" onClick={() => setPicked([])}>清空</button>}
          </div>
          <div className="jx-tools">
            <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
            <Button type="button" variant="primary" disabled={action.busy || !picked.length} onClick={submitExisting}>
              {action.busy ? '正在提交…' : '确定'}
            </Button>
          </div>
        </div>
      </> : <form className="jx-work-form" onSubmit={submitCreate}>
        <label>邮箱或用户名<input name="identifier" required placeholder="例如 zhangsan 或 zhangsan@company.com" /></label>
        <label>姓名<input name="displayName" required placeholder="请输入成员真实姓名" /></label>
        <label>初始密码<input type="password" name="initialPassword" autoComplete="new-password" placeholder="选填，留空则通过验证码或邀请激活" /></label>
        <AssignmentFields directory={directory} orgId={organization.id} positionId={position?.id} />
        {action.error && <p role="alert">{action.error}</p>}
        <div className="jx-form-actions">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="submit" variant="primary" disabled={action.busy}>{action.busy ? '正在提交…' : '创建并加入'}</Button>
        </div>
      </form>}
    </div>
  </Modal>
}

function RoleSelectModal({ api, tenant, roleType, roleLabel, targetId, targetName, roles, loading, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; roleType: 'org' | 'position'; roleLabel: string
  targetId: string; targetName: string; roles: Role[]; loading: boolean
  close(): void; saved(): void; onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [scopeTab, setScopeTab] = useState<'matched' | 'all'>('matched')
  const [keyword, setKeyword] = useState('')
  const [picked, setPicked] = useState<Role[]>([])
  const [quickCreate, setQuickCreate] = useState(false)
  const [createdRoles, setCreatedRoles] = useState<Role[]>([])
  const action = useAction(onError)

  const mergedRoles = [...roles, ...createdRoles.filter(created => !roles.some(r => r.id === created.id))]
  const alreadyBoundIds = new Set(
    mergedRoles.filter(role => role.bindings.some(b => b.targetType === roleType && b.targetId === targetId)).map(r => r.id),
  )
  const filtered = mergedRoles.filter(role => {
    if (scopeTab === 'matched' && role.category !== roleType) return false
    const kw = keyword.trim().toLocaleLowerCase()
    if (!kw) return true
    return [role.name, role.code, role.description ?? ''].some(text => text.toLocaleLowerCase().includes(kw))
  })

  function toggleRole(role: Role) {
    if (alreadyBoundIds.has(role.id)) return
    setPicked(prev => prev.some(item => item.id === role.id)
      ? prev.filter(item => item.id !== role.id)
      : [...prev, role])
  }

  function submitBindings() {
    if (!picked.length) return
    void action.run(async () => {
      for (const role of picked) {
        await required(api.createRoleBinding)(tenant, role.id, {
          targetType: roleType,
          targetId,
          targetName,
        })
      }
      saved()
      close()
    })
  }

  function handleQuickCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void action.run(async () => {
      const created = await required(api.saveRole)(tenant, {
        name: field(form, 'name'),
        code: field(form, 'code'),
        category: roleType as RoleCategory,
        dataScope: roleType === 'org' ? 'dept_and_sub' : 'dept',
        menuIds: ['home', 'agent-services'],
        actionCodes: [],
        description: field(form, 'description'),
      })
      setCreatedRoles(prev => [...prev, created])
      setPicked(prev => [...prev, created])
      setQuickCreate(false)
    })
  }

  return <Modal open={active} title={'选择' + roleLabel} closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-picker-shell">
      <div className="jx-picker-selected-pane" aria-label={'已选' + roleLabel}>
        {picked.length > 0 ? picked.map(role => <span className="jx-picker-tag" key={role.id}>
          <span>{role.name}（{role.code}）</span>
          <button type="button" aria-label={'移除已选 ' + role.name} onClick={() => toggleRole(role)}><X size={13} /></button>
        </span>) : <span className="jx-picker-placeholder">请在下方角色列表中勾选要附加给「{targetName}」的角色</span>}
      </div>

      <div className="jx-picker-box">
        <div className="jx-picker-box-header">
          <Segments underline label="角色范围" options={[
            { id: 'matched', label: roleLabel },
            { id: 'all', label: '全部角色（含系统）' },
          ] as const} value={scopeTab} change={setScopeTab} />
          <div className="jx-tools">
            <input type="search" aria-label="搜索候选角色" placeholder="请输入关键词"
              value={keyword} onChange={e => setKeyword(e.target.value)} />
            {api.saveRole && <Button size="sm" variant="outline" onClick={() => setQuickCreate(v => !v)} icon={<Plus size={14} />}>
              {'新建' + roleLabel}
            </Button>}
          </div>
        </div>

        {quickCreate && <form className="jx-picker-quick-create" onSubmit={handleQuickCreate}>
          <input name="name" aria-label="新角色名称" placeholder="角色名称（如：工艺审核角色）" required />
          <input name="code" aria-label="新角色编码" placeholder="角色编码（如：role.pos.review）" required />
          <input name="description" aria-label="新角色说明" placeholder="角色说明（选填）" />
          <Button type="submit" size="sm" variant="primary" disabled={action.busy}>创建并选中</Button>
        </form>}

        <div className="jx-picker-list jx-picker-role-list" aria-label="候选角色列表">
          {loading && <div className="jx-work-status">正在加载…</div>}
          {filtered.map(role => {
            const bound = alreadyBoundIds.has(role.id)
            const checked = bound || picked.some(item => item.id === role.id)
            return <label key={role.id} className="jx-picker-list-item" data-disabled={bound || undefined}>
              <div className="jx-picker-item-info">
                <span className="jx-picker-role-icon" aria-hidden><ShieldCheck size={16} /></span>
                <div className="jx-picker-item-copy">
                  <strong>{role.name} <code>{role.code}</code></strong>
                  <small>{role.description || (role.isSystem ? '系统预置角色' : '自定义权限角色')}</small>
                </div>
              </div>
              <div className="jx-tools">
                {role.isSystem && <Badge tone="neutral">内置</Badge>}
                {bound && <Badge tone="green">已绑定</Badge>}
                <input type="checkbox" checked={checked} disabled={bound} onChange={() => toggleRole(role)} />
              </div>
            </label>
          })}
          {!loading && !filtered.length && <EmptyBox label={'暂无匹配的' + roleLabel} />}
        </div>
      </div>

      {action.error && <p className="jx-picker-error" role="alert">{action.error}</p>}
      <div className="jx-picker-footer">
        <div className="jx-tools">
          <span>已选（{picked.length}）</span>
          {picked.length > 0 && <button type="button" className="jx-clear-link" onClick={() => setPicked([])}>清空</button>}
        </div>
        <div className="jx-tools">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="button" variant="primary" disabled={action.busy || !picked.length} onClick={submitBindings}>
            {action.busy ? '正在提交…' : '确定'}
          </Button>
        </div>
      </div>
    </div>
  </Modal>
}

function OrganizationForm({ api, tenant, editing, defaultParentId, items, saved, close, onError }: {
  api: Partial<OperationsApi>; tenant: string; editing?: Organization; defaultParentId?: string; items: Organization[]
  saved(id: string): void; close(): void; onError(error: unknown): void
}) {
  const availableParents = editing ? items.filter(item => item.id !== editing.id) : items
  const initialParent = editing ? (editing.parentId ?? '') : (defaultParentId ?? '')
  const [parent, setParent] = useState(initialParent)
  const parentOrg = availableParents.find(item => item.id === parent)
  const allowed: OrgType[] = parentOrg ? order[parentOrg.orgType] : ['group', 'company']
  const [type, setType] = useState<OrgType>(() => {
    if (editing && allowed.includes(editing.orgType)) return editing.orgType
    return allowed[0]!
  })
  return <WorkbenchForm title={editing ? '编辑组织' : '新建组织'} close={close} onError={onError} submit={async data => {
    if (!allowed.includes(type)) throw new Error('组织类型无效')
    const payload = {
      parentId: parent || null, orgType: type, name: field(data, 'name'), code: field(data, 'code'), sortOrder: Number(field(data, 'sortOrder')),
    }
    const result = editing
      ? await required(api.saveOrganization)(tenant, payload, editing.id)
      : await required(api.saveOrganization)(tenant, payload)
    saved(result.id)
  }}>
    <SelectField label="上级组织" items={availableParents} value={parent} empty="根节点" change={id => {
      setParent(id)
      const next = availableParents.find(item => item.id === id)
      const options = next ? order[next.orgType] : ['group', 'company'] as const
      setType(current => options.some(option => option === current) ? current : options[0]!)
    }} />
    <SelectField label="组织类型" items={allowed.map(id => ({ id, name: kinds[id] }))} value={type} change={id => setType(id as OrgType)} required />
    <label>组织名称<input name="name" defaultValue={editing?.name ?? ''} required /></label>
    <label>组织编码<input name="code" defaultValue={editing?.code ?? ''} required /></label>
    <label>排序<input type="number" name="sortOrder" defaultValue={String(editing?.sortOrder ?? 10)} required /></label>
  </WorkbenchForm>
}

function PositionForm({ api, tenant, organization, editing, selectedParent, positions, allPositions, saved, close, onError }: {
  api: Partial<OperationsApi>; tenant: string; organization: Organization; editing?: Position; selectedParent?: Position
  positions: Position[]; allPositions: Position[]; saved(id: string): void; close(): void; onError(error: unknown): void
}) {
  const [parent, setParent] = useState(editing ? (editing.parentPositionId ?? '') : (selectedParent?.id ?? ''))
  const [mutex, setMutex] = useState<string[]>(editing?.mutexPositionIds ?? [])
  const [prerequisites, setPrerequisites] = useState<string[]>(editing?.prerequisitePositionIds ?? [])
  const candidatePositions = editing ? positions.filter(p => p.id !== editing.id) : positions
  const constraintPool = editing ? allPositions.filter(p => p.id !== editing.id) : allPositions
  return <WorkbenchForm title={editing ? '编辑岗位' : '新建岗位'} close={close} onError={onError} submit={async data => {
    const payload = {
      organizationId: organization.id, parentPositionId: parent || null, name: field(data, 'name'), code: field(data, 'code'),
      isResponsible: data.has('responsible'), isDefault: data.has('default'), mutexPositionIds: mutex,
      maxHolders: field(data, 'maxHolders') ? Number(field(data, 'maxHolders')) : null, prerequisitePositionIds: prerequisites,
    }
    const result = editing
      ? await required(api.savePosition)(tenant, payload, editing.id)
      : await required(api.savePosition)(tenant, payload)
    saved(result.id)
  }}>
    <p>归属组织 · {organization.name}</p>
    <SelectField label="上级岗位" items={candidatePositions} value={parent} change={setParent} empty="无" />
    <label>岗位名称<input name="name" defaultValue={editing?.name ?? ''} required /></label>
    <label>岗位编码<input name="code" defaultValue={editing?.code ?? ''} required /></label>
    <label className="jx-tools"><input type="checkbox" name="responsible" defaultChecked={editing?.isResponsible} />责任岗位</label>
    <label className="jx-tools"><input type="checkbox" name="default" defaultChecked={editing?.isDefault} />默认岗位</label>
    <label>任职人数上限<input name="maxHolders" type="number" min="1" step="1" defaultValue={editing?.maxHolders ?? ''} placeholder="不限" /></label>
    <CheckList label="互斥岗位" items={constraintPool.filter(item => !prerequisites.includes(item.id))} values={mutex} change={setMutex} />
    <CheckList label="前置岗位" items={constraintPool.filter(item => !mutex.includes(item.id))} values={prerequisites} change={setPrerequisites} />
  </WorkbenchForm>
}
