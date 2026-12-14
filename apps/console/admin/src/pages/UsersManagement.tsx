import { useContext, useId, useState } from 'react'
import { Button, Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AlignJustify, ArrowRightLeft, Download, Eye, KeyRound, LockOpen, MoreHorizontal,
  PanelLeftOpen, Pencil, Plus, RefreshCw, Search, Share2, Trash2, Upload, UserCheck, UserPlus, UsersRound,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  Invitation, Member, MemberBatch, MemberQuery, OperationsApi,
  OrganizationDirectory, UserGroup,
} from '../api'
import { useNotifications } from '../notifications'
import { Approvals, InvitationList, InvitationManagerView, InviteDrawer } from './Invitations'
import { UserSelectModal } from './OrganizationDirectory'
import { BatchImportModal, FieldExportModal } from './permission-import-export'
import {
  BatchPositionModal, ResetPasswordModal, SocialBindingsDrawer,
  UserFormDrawer, UserPermissionDrawer, WorkHandoverModal,
} from './user-drawers'
import { WeaverQuickSyncModal } from './WeaverConnector'
import {
  Badge, EmptyBox, field, formatDate, genderLabels, PagingBar,
  ReadStatus, required, SelectBox, SpacePicker, statusLabels, Table, TableScope, TableSettings, useRead, useSpace,
  WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const emptyDirectory: OrganizationDirectory = { organizations: [], positions: [], groups: [] }
const pageSize = 50
const batchLabels: Record<Exclude<MemberBatch['action'], 'assign_position' | 'bind_node' | 'unbind_node'>, string> = {
  enable: '启用',
  disable: '禁用',
  lock: '锁定',
  unlock: '解锁',
  remove: '删除',
}

export function UsersManagement({ api, onAccessError, route, navigate }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { tenant, items, locked, select, spaces } = useSpace(api, onAccessError)
  return <Workspace title="用户管理">
    <ReadStatus state={spaces} />
    {tenant ? (
      <UsersWorkbench
        key={tenant}
        api={api}
        tenant={tenant}
        spaces={items}
        locked={locked}
        selectSpace={select}
        spaceName={items.find(item => item.tenantId === tenant)?.name ?? '当前企业空间'}
        route={route}
        navigate={navigate}
        onError={onAccessError}
      />
    ) : !spaces.pending && <EmptyBox label="暂无企业空间" />}
  </Workspace>
}

function UsersWorkbench({
  api, tenant, spaces, locked, selectSpace, spaceName, route, navigate, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  spaces: ReturnType<typeof useSpace>['items']
  locked: boolean
  selectSpace(id: string): void
  spaceName: string
  route: string
  navigate(route: string): void
  onError(error: unknown): void
}) {
  const genderSelectId = useId()
  const statusSelectId = useId()
  const feed = useNotifications()
  const workspace = useContext(WorkbenchContext)
  const [leftHidden, setLeftHidden] = useState(false)
  const [groupId, setGroupId] = useState('')
  const [groupSearch, setGroupSearch] = useState('')
  const [groupEditor, setGroupEditor] = useState<UserGroup | 'new' | null>(null)
  const [deleteGroup, setDeleteGroup] = useState<UserGroup | null>(null)
  const [invite, setInvite] = useState<Invitation['kind'] | null>(null)
  const [inviteTargetOrgId, setInviteTargetOrgId] = useState<string | undefined>(undefined)
  const [revoking, setRevoking] = useState<Invitation | null>(null)

  const [query, setQuery] = useState<{ q: string; gender: string; status: MemberQuery['status']; offset: number }>({
    q: '', gender: '', status: '', offset: 0,
  })
  const [selection, setSelection] = useState<string[]>([])
  const [userForm, setUserForm] = useState<Member | 'new' | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [weaverSyncOpen, setWeaverSyncOpen] = useState(false)
  const [groupPickerOpen, setGroupPickerOpen] = useState(false)
  const [removingFromGroup, setRemovingFromGroup] = useState(false)
  const [deletingSingle, setDeletingSingle] = useState<Member | null>(null)
  const [batchOp, setBatchOp] = useState<{ action: Exclude<MemberBatch['action'], 'assign_position' | 'bind_node' | 'unbind_node'>; ids: string[] } | null>(null)
  const [positionTarget, setPositionTarget] = useState<{ ids: string[]; initialPositionIds?: string[] } | null>(null)
  const [resetPwdMember, setResetPwdMember] = useState<Member | null>(null)
  const [unlockingMember, setUnlockingMember] = useState<Member | null>(null)
  const [socialMember, setSocialMember] = useState<Member | null>(null)
  const [handoverMember, setHandoverMember] = useState<Member | null>(null)
  const [permMember, setPermMember] = useState<Member | null>(null)
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null)

  const mode = route === 'manager-invitation'
    ? 'invite'
    : route === 'join-approvals'
      ? 'approvals'
      : route === 'invitation-history'
        ? 'links'
        : 'users'
  const baseRoute = route === 'invitations' || route === 'manager-invitation' || route === 'join-approvals' || route === 'invitation-history' || route === 'send-invitation'
    ? 'invitations'
    : 'users'

  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)
  const rbac = useRead(tenant, signal => api.rbac?.(tenant, signal), onError)
  const invites = useRead(JSON.stringify([tenant, feed?.sequence ?? 0]), signal => api.invitations?.(tenant, signal), onError)

  const memberQuery: MemberQuery = {
    groupId: groupId || undefined,
    q: query.q || undefined,
    gender: query.gender || undefined,
    status: query.status || undefined,
    offset: query.offset,
    limit: pageSize,
  }
  const membersState = useRead(
    mode === 'users' ? JSON.stringify(['users-mgmt', tenant, memberQuery]) : '',
    signal => api.members?.(tenant, memberQuery, signal),
    onError,
  )

  const data = directory.data ?? emptyDirectory
  const activeGroup = data.groups.find(g => g.id === groupId)
  const pendingApps = invites.data?.applications.filter(item => item.status === 'pending_approval') ?? []
  const items = membersState.data?.items ?? []
  const selectableItems = items.filter(m => !m.isTenantAdministrator)
  const selected = selection.filter(id => selectableItems.some(item => item.membershipId === id))
  const allSelected = selectableItems.length > 0 && selected.length === selectableItems.length

  const selectView = (next: typeof mode, group = '') => {
    setGroupId(group)
    setSelection([])
    setQuery(prev => ({ ...prev, offset: 0 }))
    navigate(
      next === 'invite'
        ? 'manager-invitation'
        : next === 'approvals'
          ? 'join-approvals'
          : next === 'links'
            ? 'invitation-history'
            : baseRoute,
    )
  }

  const drawerKind = route === 'send-invitation' ? invite ?? 'email' : invite
  const target = inviteTargetOrgId
    ? { tenantId: tenant, organizationId: inviteTargetOrgId }
    : (workspace?.invitationTarget?.tenantId === tenant ? workspace.invitationTarget : undefined)

  const refreshAllUsers = () => {
    setSelection([])
    membersState.refresh()
    directory.refresh()
  }

  const inviteActionTools = (
    <Button size="sm" variant="outline" onClick={() => selectView('invite')} disabled={!data.organizations.length} icon={<UserPlus size={14} />}>邀请成员</Button>
  )
  const expandBtn = leftHidden ? (
    <button
      type="button"
      className="jx-plugin-expand-tree-btn"
      aria-label="展开左侧分类"
      title="展开左侧用户组栏"
      onClick={() => setLeftHidden(false)}
    >
      <PanelLeftOpen size={15} />
      <span>用户组</span>
    </button>
  ) : undefined
  const spaceNode = (!locked || spaces.length > 1)
    ? <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
    : undefined

  return <>
    <ReadStatus state={directory} /><ReadStatus state={rbac} /><ReadStatus state={invites} />

    <div className="jx-two-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="用户目录与分组">
          <header className="jx-tree-header">
            <strong>用户组</strong>
            <div className="jx-tools jx-tree-header-tools">
              <button type="button" className="jx-tree-header-btn" aria-label="新建用户组" title="新建用户组" onClick={() => setGroupEditor('new')}>
                <Plus size={16} />
              </button>
              <button type="button" className="jx-tree-header-btn" aria-label="隐藏左侧分类" title="隐藏左侧用户组栏" onClick={() => setLeftHidden(true)}>
                <AlignJustify size={15} />
              </button>
            </div>
          </header>
          <div className="jx-plugin-tree-search">
            <input type="search" aria-label="搜索用户组" placeholder="搜索用户组名称 / 编码…" value={groupSearch} onChange={e => setGroupSearch(e.target.value)} />
            <Search size={14} aria-hidden />
          </div>
          <div className="jx-group-items">
            <div className="jx-tree-row" data-selected={(mode === 'users' && !groupId) || undefined}>
              <button className="jx-tree-item" type="button" aria-pressed={mode === 'users' && !groupId} onClick={() => selectView('users')}>
                <span className="jx-tree-node-icon" aria-hidden><UsersRound size={14} /></span>
                <span className="jx-tree-node-name">全部用户</span>
              </button>
            </div>
            <div className="jx-tree-row" data-selected={(mode === 'invite') || undefined}>
              <button className="jx-tree-item" type="button" aria-pressed={mode === 'invite'} onClick={() => selectView('invite')}>
                <span className="jx-tree-node-icon" aria-hidden><UserPlus size={14} /></span>
                <span className="jx-tree-node-name">邀请成员</span>
              </button>
            </div>
            <div className="jx-tree-row" data-selected={(mode === 'approvals') || undefined}>
              <button className="jx-tree-item" type="button" aria-pressed={mode === 'approvals'} onClick={() => selectView('approvals')}>
                <span className="jx-tree-node-icon" aria-hidden><UserCheck size={14} /></span>
                <span className="jx-tree-node-name">待审批入组申请</span><Badge tone="amber">{pendingApps.length} 待审</Badge>
              </button>
            </div>
            <h2>用户分组</h2>
            {data.groups
              .filter(group => (group.name + ' ' + (group.code ?? '')).toLocaleLowerCase().includes(groupSearch.trim().toLocaleLowerCase()))
              .map(group => {
                const selectedGroup = mode === 'users' && groupId === group.id
                return (
                  <div className="jx-tree-row jx-group-row" key={group.id} data-selected={selectedGroup || undefined}>
                    <button className="jx-tree-item" type="button" aria-pressed={selectedGroup} onClick={() => selectView('users', group.id)}>
                      <span className="jx-tree-node-name">{group.name}</span><Badge tone="neutral">{group.memberCount}</Badge>
                    </button>
                    <div className="jx-tree-row-actions">
                      <button type="button" className="jx-tree-mini-btn" aria-label={'编辑用户组 ' + group.name} title="编辑用户组" onClick={() => setGroupEditor(group)}>
                        <Pencil size={12} />
                      </button>
                      <button type="button" className="jx-tree-mini-btn danger" aria-label={'删除用户组 ' + group.name} title="删除用户组" onClick={() => setDeleteGroup(group)}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                )
              })}
          </div>
        </aside>
      )}

      <section className="jx-work-center" aria-label="用户与邀请列表">
        {mode === 'invite' && (
          <InvitationManagerView
            api={api}
            tenant={tenant}
            spaceName={spaceName}
            currentUserName={workspace?.session.displayName}
            directory={data}
            roles={rbac.data?.roles ?? []}
            invitesData={invites.data}
            reloading={invites.reloading}
            initialOrgId={workspace?.invitationTarget?.tenantId === tenant ? workspace.invitationTarget.organizationId : undefined}
            onBack={() => {
              workspace?.setInvitationTarget(null)
              selectView('users')
            }}
            onOpenEmailInvite={orgId => {
              setInviteTargetOrgId(orgId)
              setInvite('email')
            }}
            onRefresh={invites.refresh}
            onError={onError}
          />
        )}

        {mode === 'users' && <TableScope>
          <form className="jx-work-toolbar jx-search-header" onSubmit={event => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            setSelection([])
            setQuery({
              q: field(form, 'q'),
              gender: field(form, 'gender'),
              status: field(form, 'status') as MemberQuery['status'],
              offset: 0,
            })
          }} onReset={() => {
            setSelection([])
            setQuery({ q: '', gender: '', status: '', offset: 0 })
          }}>
            {expandBtn}
            <label>关键词<input name="q" placeholder="账号、姓名、手机或邮箱" /></label>
            <div className="jx-inline-select-field">
              <label htmlFor={genderSelectId}>性别</label>
              <SelectBox
                id={genderSelectId}
                name="gender"
                defaultValue=""
                placeholder="请选择"
                items={[
                  { id: '', name: '全部' },
                  { id: 'male', name: '男' },
                  { id: 'female', name: '女' },
                  { id: 'secret', name: '保密' },
                ]}
              />
            </div>
            <div className="jx-inline-select-field">
              <label htmlFor={statusSelectId}>状态</label>
              <SelectBox
                id={statusSelectId}
                name="status"
                defaultValue=""
                placeholder="请选择"
                items={[
                  { id: '', name: '全部' },
                  { id: 'active', name: '正常' },
                  { id: 'disabled', name: '已禁用' },
                  { id: 'locked', name: '已锁定' },
                ]}
              />
            </div>
            {spaceNode}
            <Button type="submit" variant="primary" size="sm">查询</Button>
            <Button type="reset" size="sm" variant="outline">重置</Button>
          </form>

          <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
            <div className="jx-tools">
              {groupId ? (
                <>
                  <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setGroupPickerOpen(true)}>添加用户</Button>
                  <button type="button" className="jx-remove-link" disabled={!selected.length} onClick={() => setRemovingFromGroup(true)}>
                    移出用户组
                  </button>
                  {activeGroup && <span className="jx-muted">当前分组：{activeGroup.name}</span>}
                </>
              ) : selected.length > 0 ? (
                <>
                  <Button size="sm" variant="primary" onClick={() => setPositionTarget({ ids: selected })}>调整岗位</Button>
                  <Button size="sm" variant="outline" onClick={() => setBatchOp({ action: 'enable', ids: selected })}>启用</Button>
                  <Button size="sm" variant="outline" onClick={() => setBatchOp({ action: 'disable', ids: selected })}>禁用</Button>
                  <Button size="sm" variant="outline" onClick={() => setBatchOp({ action: 'lock', ids: selected })}>锁定</Button>
                  <Button size="sm" variant="outline" onClick={() => setBatchOp({ action: 'unlock', ids: selected })}>解锁</Button>
                  <Button size="sm" variant="ghost" onClick={() => setBatchOp({ action: 'remove', ids: selected })}>删除</Button>
                </>
              ) : (
                <>
                  <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setUserForm('new')}>新建</Button>
                  <Button size="sm" variant="outline" icon={<Upload size={14} />} onClick={() => setImportOpen(true)}>导入</Button>
                  <Button size="sm" variant="outline" icon={<Download size={14} />} onClick={() => setExportOpen(true)}>导出</Button>
                  <Button size="sm" variant="outline" icon={<RefreshCw size={14} />} onClick={() => setWeaverSyncOpen(true)}>泛微同步</Button>
                </>
              )}
              {selected.length > 0 && <span className="jx-muted">已选 {selected.length} 人</span>}
            </div>
            <div className="jx-tools">
              {inviteActionTools}
              <TableSettings
                label="刷新列表"
                loading={membersState.reloading}
                onRefresh={() => {
                  setSelection([])
                  membersState.refresh()
                }}
              />
            </div>
          </div>

          <ReadStatus state={membersState} />
          <Table label="用户列表" loading={membersState.reloading} columns={[
            <input type="checkbox" aria-label="全选本页用户" checked={allSelected} disabled={!selectableItems.length}
              onChange={e => setSelection(e.target.checked ? selectableItems.map(m => m.membershipId) : [])} />,
            '序号', '账号', '姓名', '性别', '手机 / 邮箱', '所属岗位', '角色', '创建时间', '状态', '操作',
          ]} rows={items.map((member, index) => {
            const isAdmin = Boolean(member.isTenantAdministrator)
            const isDuty = Boolean(member.isDutyUser ?? member.isLeader)
            const posText = member.positionFullNames?.length
              ? member.positionFullNames.join(' ; ')
              : [member.primaryOrgName, member.primaryPositionName].filter(Boolean).join('/') || '—'
            const moreEntries: MenuEntry[] = [
              { id: 'resetPwd', label: '重置密码', icon: <KeyRound size={14} /> },
              ...(member.status === 'locked' ? [{ id: 'unlock', label: '解除锁定', icon: <LockOpen size={14} /> }] : []),
              { id: 'socials', label: '社交账号', icon: <Share2 size={14} /> },
              { id: 'handover', label: member.status === 'disabled' ? '工作交接' : '工作交接（需先禁用）', icon: <ArrowRightLeft size={14} />, disabled: member.status !== 'disabled' },
              { id: 'permissions', label: '查看权限', icon: <Eye size={14} /> },
              { id: 'positions', label: '调整岗位', icon: <UserCheck size={14} /> },
            ]

            return {
              id: member.membershipId,
              cells: [
                <input type="checkbox" aria-label={'选择 ' + member.displayName} disabled={isAdmin}
                  checked={selected.includes(member.membershipId)}
                  onChange={e => setSelection(e.target.checked ? [...selected, member.membershipId] : selected.filter(id => id !== member.membershipId))} />,
                query.offset + index + 1,
                <code>{member.account}</code>,
                <div className="jx-tools">
                  <span>{member.displayName}</span>
                  {isAdmin && <Badge tone="red">超管</Badge>}
                  {isDuty && <Badge tone="amber">负责人</Badge>}
                </div>,
                member.gender ? (genderLabels[member.gender] ?? '—') : '—',
                member.phone || member.email || '—',
                posText,
                member.roleNames.join('、') || '—',
                formatDate(member.createdAt),
                <Badge tone={member.status === 'active' ? 'green' : member.status === 'locked' ? 'amber' : 'red'}>
                  {statusLabels[member.status]}
                </Badge>,
                isAdmin ? <span className="jx-muted">系统保护</span> : (
                  <div className="jx-tools">
                    <button type="button" className="jx-table-link" onClick={() => setUserForm(member)}>编辑</button>
                    <button type="button" className="jx-remove-link" onClick={() => setDeletingSingle(member)}>删除</button>
                    <Menu
                      open={openRowMenuId === member.membershipId}
                      portal
                      align="end"
                      anchor={
                        <button
                          type="button"
                          className="jx-table-link"
                          aria-label={'更多操作 ' + member.displayName}
                          aria-haspopup="menu"
                          aria-expanded={openRowMenuId === member.membershipId}
                          onClick={() => setOpenRowMenuId(cur => cur === member.membershipId ? null : member.membershipId)}
                        >
                          更多 <MoreHorizontal size={13} />
                        </button>
                      }
                      items={moreEntries}
                      onSelect={id => {
                        setOpenRowMenuId(null)
                        if (id === 'resetPwd') setResetPwdMember(member)
                        if (id === 'unlock') setUnlockingMember(member)
                        if (id === 'socials') setSocialMember(member)
                        if (id === 'handover' && member.status === 'disabled') setHandoverMember(member)
                        if (id === 'permissions') setPermMember(member)
                        if (id === 'positions') setPositionTarget({ ids: [member.membershipId], initialPositionIds: member.positionIds })
                      }}
                      onClose={() => setOpenRowMenuId(null)}
                    />
                  </div>
                ),
              ],
            }
          })} />
          <PagingBar total={membersState.data?.total ?? 0} offset={query.offset} limit={pageSize} change={offset => {
            setQuery(prev => ({ ...prev, offset }))
            setSelection([])
          }} />
        </TableScope>}

        {mode === 'approvals' && (
          <>
            <Approvals
              items={invites.data?.applications ?? []}
              api={api}
              tenant={tenant}
              directory={data}
              roles={rbac.data?.roles ?? []}
              leading={expandBtn}
              trailing={<>{spaceNode}{inviteActionTools}</>}
              loading={invites.reloading}
              onError={onError}
              refresh={invites.refresh}
            />
          </>
        )}
        {mode === 'links' && (
          <TableScope>
            <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
              <div className="jx-tools">
                {expandBtn}
                <h2 className="jx-inline-entity-heading">已发邮件与邀请链接</h2>
              </div>
              <div className="jx-tools">
                {spaceNode}
                {inviteActionTools}
                <TableSettings label="刷新邀请列表" loading={invites.reloading} onRefresh={invites.refresh} />
              </div>
            </div>
            <InvitationList title="已发邮件与邀请链接" items={invites.data?.invitations ?? []} loading={invites.reloading} revoke={setRevoking} />
          </TableScope>
        )}
      </section>
    </div>

    {groupEditor && <WorkbenchForm title={groupEditor === 'new' ? '新建用户组' : '编辑用户组'} close={() => setGroupEditor(null)} onError={onError} submit={async form => {
      const name = field(form, 'name')
      const code = field(form, 'code')
      const desc = field(form, 'description')
      const sortRaw = field(form, 'sortOrder')
      if (api.saveGroup) {
        const saved = await api.saveGroup(tenant, {
          name,
          code: code || undefined,
          sortOrder: sortRaw ? Number(sortRaw) : 0,
          description: desc || undefined,
        }, groupEditor === 'new' ? undefined : groupEditor.id)
        selectView('users', saved.id)
      } else {
        const created = await required(api.createGroup)(tenant, {
          name,
          ...(code ? { code } : {}),
          ...(desc ? { description: desc } : {}),
        })
        selectView('users', created.id)
      }
      directory.refresh()
    }}>
      <div className="jx-h-form">
        <label><span className="jx-h-label" data-required>用户组名称</span><input name="name" defaultValue={groupEditor === 'new' ? '' : groupEditor.name} required placeholder="请输入" /></label>
        <label><span className="jx-h-label">用户组编码</span><input name="code" defaultValue={groupEditor === 'new' ? '' : (groupEditor.code ?? '')} placeholder="选填，留空自动生成" /></label>
        <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(groupEditor === 'new' ? 0 : (groupEditor.sortOrder ?? 0))} /></label>
        <label><span className="jx-h-label">说明</span><textarea name="description" defaultValue={groupEditor === 'new' ? '' : (groupEditor.description ?? '')} placeholder="选填，分组用途说明" /></label>
      </div>
    </WorkbenchForm>}

    {deleteGroup && <WorkbenchForm title="删除用户组" close={() => setDeleteGroup(null)} onError={onError} submitLabel="删除" submit={async () => {
      await required(api.deleteGroup)(tenant, deleteGroup.id)
      if (deleteGroup.id === groupId) selectView('users')
      directory.refresh()
    }}><p>确认删除「{deleteGroup.name}」？</p></WorkbenchForm>}

    {userForm && (
      <UserFormDrawer
        api={api}
        tenant={tenant}
        editing={userForm === 'new' ? undefined : userForm}
        directory={data}
        roles={rbac.data?.roles ?? []}
        identities={rbac.data?.identities ?? []}
        defaultGroupId={groupId || undefined}
        close={() => setUserForm(null)}
        saved={refreshAllUsers}
        onError={onError}
      />
    )}

    {importOpen && (
      <BatchImportModal
        type="user"
        tenant={tenant}
        api={api}
        close={() => setImportOpen(false)}
        onImported={refreshAllUsers}
        onError={onError}
      />
    )}

    {exportOpen && (
      <FieldExportModal
        tenant={tenant}
        api={api}
        currentOffset={query.offset}
        pageSize={pageSize}
        close={() => setExportOpen(false)}
        onError={onError}
      />
    )}

    {groupPickerOpen && activeGroup && (
      <UserSelectModal
        api={api}
        tenant={tenant}
        directory={data}
        groupId={activeGroup.id}
        groupName={activeGroup.name}
        close={() => setGroupPickerOpen(false)}
        saved={refreshAllUsers}
        onError={onError}
      />
    )}

    {removingFromGroup && activeGroup && (
      <WorkbenchForm title="移出用户组" close={() => setRemovingFromGroup(false)} onError={onError} submitLabel="移出" submit={async () => {
        if (api.removeGroupMembers) {
          await api.removeGroupMembers(tenant, activeGroup.id, selected)
        } else {
          for (const id of selected) {
            const m = items.find(x => x.membershipId === id)
            if (m) {
              await required(api.assignMember)(tenant, id, {
                groupIds: m.groupIds.filter(gid => gid !== activeGroup.id),
              })
            }
          }
        }
        refreshAllUsers()
      }}>
        <p>确定将选中的 {selected.length} 名用户移出「{activeGroup.name}」？（不会删除用户账号）</p>
      </WorkbenchForm>
    )}

    {deletingSingle && (
      <WorkbenchForm title="删除用户" close={() => setDeletingSingle(null)} onError={onError} submitLabel="删除" submit={async () => {
        if (api.deleteMember) {
          await api.deleteMember(tenant, deletingSingle.membershipId)
        } else {
          await required(api.batchMembers)(tenant, { action: 'remove', membershipIds: [deletingSingle.membershipId] })
        }
        refreshAllUsers()
      }}>
        <p>确认删除用户「{deletingSingle.displayName} ({deletingSingle.account})」？</p>
      </WorkbenchForm>
    )}

    {batchOp && (
      <WorkbenchForm title={batchLabels[batchOp.action] + '用户'} close={() => setBatchOp(null)} onError={onError}
        submitLabel={batchLabels[batchOp.action]} submit={async form => {
          await required(api.batchMembers)(tenant, {
            action: batchOp.action,
            membershipIds: batchOp.ids,
            reason: field(form, 'reason') || undefined,
          })
          refreshAllUsers()
        }}>
        <p>确定对选中的 {batchOp.ids.length} 名用户执行「{batchLabels[batchOp.action]}」操作？</p>
        <label>原因说明（选填）<textarea name="reason" /></label>
      </WorkbenchForm>
    )}

    {positionTarget && (
      <BatchPositionModal
        api={api}
        tenant={tenant}
        directory={data}
        ids={positionTarget.ids}
        initialPositionIds={positionTarget.initialPositionIds}
        close={() => setPositionTarget(null)}
        saved={refreshAllUsers}
        onError={onError}
      />
    )}

    {resetPwdMember && <ResetPasswordModal api={api} tenant={tenant} member={resetPwdMember} close={() => setResetPwdMember(null)} onError={onError} />}

    {unlockingMember && (
      <WorkbenchForm title="解除锁定" close={() => setUnlockingMember(null)} onError={onError} submitLabel="解除锁定" submit={async () => {
        if (api.unlockMember) await api.unlockMember(tenant, unlockingMember.membershipId)
        else await required(api.batchMembers)(tenant, { action: 'unlock', membershipIds: [unlockingMember.membershipId] })
        refreshAllUsers()
      }}>
        <p>确定解除账户「{unlockingMember.displayName} ({unlockingMember.account})」的锁定状态？</p>
      </WorkbenchForm>
    )}

    {socialMember && <SocialBindingsDrawer api={api} tenant={tenant} member={socialMember} close={() => setSocialMember(null)} onError={onError} />}
    {handoverMember && <WorkHandoverModal api={api} tenant={tenant} member={handoverMember} close={() => setHandoverMember(null)} saved={refreshAllUsers} onError={onError} />}
    {permMember && <UserPermissionDrawer api={api} tenant={tenant} member={permMember} close={() => setPermMember(null)} onError={onError} />}

    {drawerKind && <InviteDrawer key={drawerKind + ':' + (inviteTargetOrgId ?? '')} api={api} tenant={tenant} spaceName={spaceName} kind={drawerKind} directory={data} roles={rbac.data?.roles ?? []}
      initial={target} onError={onError} close={() => {
        setInvite(null)
        setInviteTargetOrgId(undefined)
        if (route === 'send-invitation') { workspace?.setInvitationTarget(null); selectView('links') }
      }}
      onCreated={invites.refresh} />}

    {revoking && <WorkbenchForm title="撤销邀请" close={() => setRevoking(null)} onError={onError} submitLabel="撤销" submit={async () => {
      await required(api.revokeInvitation)(tenant, revoking.id); invites.refresh()
    }}><p>确认撤销发往「{revoking.targetEmail || revoking.organizationName}」的邀请？</p></WorkbenchForm>}

    {weaverSyncOpen && <WeaverQuickSyncModal
      api={api}
      tenant={tenant}
      close={() => setWeaverSyncOpen(false)}
      onSynced={refreshAllUsers}
      navigate={navigate}
      onError={onError}
    />}
  </>
}
