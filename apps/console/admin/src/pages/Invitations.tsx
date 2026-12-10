import { useContext, useState, type FormEvent } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import { Link2, Mail, Plus, Trash2 } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { Invitation, JoinApplication, OperationsApi, OrganizationDirectory, Role } from '../api'
import { useNotifications } from '../notifications'
import { MemberTable, PositionPicker } from './Members'
import { Badge, field, formatDate, ReadStatus, required, SelectField, SpacePicker, statusLabels, Table, useAction, useRead, useSpace, Warning, WorkbenchContext, WorkbenchForm, Workspace, type InvitationTarget } from './workbench'

const emptyDirectory = { organizations: [], positions: [], groups: [] }

export function Invitations({ api, onAccessError, route, navigate }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { tenant, items, locked, select, spaces } = useSpace(api, onAccessError)
  return <Workspace title="用户管理与邀请">
    <Warning>邮件及部门链接邀请均需核验邮箱并由管理员审批。审批结果写入审计并通过消息通知。</Warning>
    <div className="jx-work-toolbar"><SpacePicker items={items} tenant={tenant} change={select} disabled={locked} /></div>
    <ReadStatus state={spaces} />
    {tenant ? <InvitationWorkbench key={tenant} api={api} tenant={tenant} spaceName={items.find(item => item.tenantId === tenant)?.name ?? '当前企业空间'}
      route={route} navigate={navigate} onError={onAccessError} /> : !spaces.pending && <p className="jx-empty">暂无企业空间</p>}
  </Workspace>
}

function InvitationWorkbench({ api, tenant, spaceName, route, navigate, onError }: {
  api: Partial<OperationsApi>; tenant: string; spaceName: string; route: string; navigate(route: string): void; onError(error: unknown): void
}) {
  const feed = useNotifications()
  const workspace = useContext(WorkbenchContext)
  const [groupId, setGroupId] = useState('')
  const [search, setSearch] = useState('')
  const [editingGroup, setEditingGroup] = useState(false)
  const [deleteGroup, setDeleteGroup] = useState<{ id: string; name: string } | null>(null)
  const [invite, setInvite] = useState<Invitation['kind'] | null>(null)
  const [revoking, setRevoking] = useState<Invitation | null>(null)
  const mode = route === 'join-approvals' ? 'approvals' : route === 'invitation-history' ? 'links' : 'users'
  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)
  const rbac = useRead(tenant, signal => api.rbac?.(tenant, signal), onError)
  const result = useRead(JSON.stringify([tenant, feed?.sequence ?? 0]), signal => api.invitations?.(tenant, signal), onError)
  const data = directory.data ?? emptyDirectory
  const pending = result.data?.applications.filter(item => item.status === 'pending_approval') ?? []
  const selectView = (next: typeof mode, group = '') => {
    setGroupId(group)
    navigate(next === 'approvals' ? 'join-approvals' : next === 'links' ? 'invitation-history' : 'invitations')
  }
  const drawerKind = route === 'send-invitation' ? invite ?? 'email' : invite
  const target = route === 'send-invitation' && workspace?.invitationTarget?.tenantId === tenant ? workspace.invitationTarget : undefined
  return <>
    <div className="jx-work-toolbar jx-justify-end">
      <Button size="sm" variant="outline" onClick={() => setInvite('link')} disabled={!data.organizations.length} icon={<Link2 size={15} />}>生成部门邀请链接</Button>
      <Button variant="primary" size="sm" onClick={() => setInvite('email')} disabled={!data.organizations.length} icon={<Mail size={15} />}>发送邮件邀请</Button>
    </div>
    <ReadStatus state={directory} /><ReadStatus state={rbac} /><ReadStatus state={result} />
    <div className="jx-two-split">
      <aside className="jx-tree-pane" aria-label="用户目录与分组">
        <header><strong>用户目录与分组</strong><Button size="sm" variant="ghost" aria-label="新建用户组" icon={<Plus size={14} />} onClick={() => setEditingGroup(true)} /></header>
        <input className="jx-tree-search" type="search" aria-label="搜索用户组" placeholder="搜索用户组…" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="jx-group-items">
          <button className="jx-tree-item" type="button" aria-pressed={mode === 'users' && !groupId} onClick={() => selectView('users')}>全部用户</button>
          <button className="jx-tree-item" type="button" aria-pressed={mode === 'approvals'} onClick={() => selectView('approvals')}>待审批入组申请 <Badge tone="amber">{pending.length} 待审</Badge></button>
          <button className="jx-tree-item" type="button" aria-pressed={mode === 'links'} onClick={() => selectView('links')}>已发邮件与邀请链接 <Badge>{result.data?.invitations.length ?? 0}</Badge></button>
          <h2>用户组</h2>
          {data.groups.filter(group => group.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(group => <div className="jx-tree-row" key={group.id}>
            <button className="jx-tree-item" type="button" aria-pressed={mode === 'users' && groupId === group.id} onClick={() => selectView('users', group.id)}>
              <span>{group.name}</span><Badge tone="neutral">{group.memberCount}</Badge>
            </button>
            <Button size="sm" variant="ghost" aria-label={'删除用户组 ' + group.name} icon={<Trash2 size={13} />} onClick={() => setDeleteGroup(group)} />
          </div>)}
        </div>
      </aside>
      <section className="jx-work-center" aria-label="用户与邀请列表">
        {mode === 'users' && <MemberTable key={groupId} api={api} tenant={tenant} directory={data} filter={{ groupId: groupId || undefined }} management onError={onError} />}
        {mode === 'approvals' && <Approvals items={result.data?.applications ?? []} api={api} tenant={tenant} directory={data}
          roles={rbac.data?.roles ?? []} onError={onError} refresh={result.refresh} />}
        {mode === 'links' && <InvitationList title="已发邮件与邀请链接" items={result.data?.invitations ?? []} revoke={setRevoking} />}
      </section>
    </div>
    {editingGroup && <WorkbenchForm title="新建用户组" close={() => setEditingGroup(false)} onError={onError} submit={async data => {
      const group = await required(api.createGroup)(tenant, { name: field(data, 'name') })
      selectView('users', group.id); directory.refresh()
    }}><label>用户组名称<input name="name" required /></label></WorkbenchForm>}
    {deleteGroup && <WorkbenchForm title="删除用户组" close={() => setDeleteGroup(null)} onError={onError} submitLabel="删除" submit={async () => {
      await required(api.deleteGroup)(tenant, deleteGroup.id)
      if (deleteGroup.id === groupId) selectView('users')
      directory.refresh()
    }}><p>确认删除「{deleteGroup.name}」？</p></WorkbenchForm>}
    {drawerKind && <InviteDrawer key={drawerKind} api={api} tenant={tenant} spaceName={spaceName} kind={drawerKind} directory={data} roles={rbac.data?.roles ?? []}
      initial={target} onError={onError} close={() => {
        setInvite(null)
        if (route === 'send-invitation') { workspace?.setInvitationTarget(null); selectView('links') }
      }}
      onCreated={result.refresh} />}
    {revoking && <WorkbenchForm title="撤销邀请" close={() => setRevoking(null)} onError={onError} submitLabel="撤销" submit={async () => {
      await required(api.revokeInvitation)(tenant, revoking.id); result.refresh()
    }}><p>确认撤销发往「{revoking.targetEmail || revoking.organizationName}」的邀请？</p></WorkbenchForm>}
  </>
}

function CopyLink({ url }: { url: string }) {
  const [message, setMessage] = useState('')
  return <>{url && <Button variant="outline" size="sm" onClick={async () => {
    try { await navigator.clipboard.writeText(url); setMessage('链接已复制') }
    catch { setMessage('复制失败，请手动复制下方链接') }
  }}>复制邀请链接</Button>}
    {message && <small role="status">{message}</small>}
    {url && <input className="jx-invite-url" aria-label="邀请链接" readOnly value={url} onFocus={e => e.target.select()} />}
  </>
}

function InvitationList({ title, items, revoke }: { title: string; items: Invitation[]; revoke?(item: Invitation): void }) {
  return <Table label={title} columns={['类型 / 收件人', '组织与岗位', '状态', '有效期', '操作']} rows={items.map(item => ({
    id: item.id, cells: [
      <>{item.kind === 'email' ? item.targetEmail : '部门链接'}<small>{formatDate(item.createdAt)}</small></>,
      <>{item.organizationName}<small>{item.positionName || '—'}</small></>,
      <><Badge tone={item.status === 'active' ? 'green' : 'neutral'}>{statusLabels[item.status]}</Badge>
        {item.kind === 'email' && <small>{item.emailDelivered ? 'SMTP 已投递' : 'SMTP 未投递' + (item.emailError ? ' · ' + item.emailError : '')}</small>}</>,
      formatDate(item.expiresAt),
      item.status === 'active' ? <><CopyLink url={item.inviteUrl} />{revoke && <Button size="sm" variant="ghost" onClick={() => revoke(item)}>撤销</Button>}</> : '—',
    ],
  }))} />
}

function InviteDrawer({ kind, api, tenant, spaceName, directory, roles, initial, close, onError, onCreated }: {
  kind: Invitation['kind']; api: Partial<OperationsApi>; tenant: string; spaceName: string; directory: OrganizationDirectory
  roles: Role[]; initial?: InvitationTarget; close(): void; onError(error: unknown): void; onCreated(): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [orgEdit, setOrg] = useState<string | null>(null)
  const org = orgEdit ?? directory.organizations.find(item => item.id === initial?.organizationId)?.id ?? directory.organizations[0]?.id ?? ''
  const [positionEdit, setPosition] = useState<string | null>(null)
  const position = positionEdit ?? directory.positions.find(item => item.id === initial?.positionId && item.organizationId === org)?.id ?? ''
  const [role, setRole] = useState('')
  const [emails, setEmails] = useState('')
  const [note, setNote] = useState('')
  const [hours, setHours] = useState('168')
  const [created, setCreated] = useState<Invitation[]>([])
  const [invalid, setInvalid] = useState('')
  const action = useAction(onError)
  const title = kind === 'email' ? '发送邮件邀请' : '生成部门邀请链接'
  async function submit(event: FormEvent) {
    event.preventDefault()
    const recipients = [...new Set(emails.trim().split(/[\s,，;；]+/).filter(Boolean))]
    if (kind === 'email' && (!recipients.length || recipients.some(address => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)))) {
      setInvalid('请输入有效的邮箱地址。'); return
    }
    setInvalid('')
    await action.run(async () => {
      const result = await required(api.createInvitations)(tenant, {
        kind, emails: kind === 'email' ? recipients : undefined, organizationId: org, positionId: position || null,
        roleId: role || null, expiresInHours: Number(hours), customMessage: note.trim() || undefined,
      })
      setCreated(result.items)
      onCreated()
    })
  }
  return <Drawer open={active} title={title} onClose={() => { if (!action.busy) close() }} closeLabel="关闭邀请抽屉" width="min(560px, 96vw)">
    {created.length ? <div className="jx-work-form"><p role="status">已创建 {created.length} 条邀请</p>
      {created.map(item => <article className="jx-invite-preview" key={item.id}>
        <strong>{item.targetEmail ?? item.organizationName}</strong>
        {item.kind === 'email' && <p>{item.emailDelivered ? 'SMTP 已投递' : 'SMTP 未投递' + (item.emailError ? ' · ' + item.emailError : '')}</p>}
        <CopyLink url={item.inviteUrl} />
      </article>)}
      <Button variant="primary" onClick={close}>完成</Button>
    </div> : <form className="jx-work-form" onSubmit={event => void submit(event)}>
      <p>目标企业空间 · {spaceName}</p>
      <PositionPicker mandatory directory={directory} org={org} position={position} setOrg={setOrg} setPosition={setPosition} />
      <SelectField label="预设角色" items={roles} value={role} change={setRole} empty="不指定" />
      {kind === 'email' && <label>受邀人邮箱<textarea required placeholder="多个邮箱用逗号或换行分隔" value={emails} onChange={e => setEmails(e.target.value)} /></label>}
      <label>有效期<select value={hours} onChange={e => setHours(e.target.value)}>
        <option value="24">24 小时</option><option value="72">3 天</option><option value="168">7 天</option>
      </select></label>
      <label>邀请附言<textarea value={note} onChange={e => setNote(e.target.value)} /></label>
      <div className="jx-invite-preview"><strong>{kind === 'email' ? 'SMTP 邀请信预览' : '邀请预览'}</strong><Badge tone="amber">提交后需审批</Badge>
        <p>邀请你加入「{spaceName} · {directory.organizations.find(item => item.id === org)?.name ?? '请选择组织'}」</p>
        <p>请在 {hours} 小时内验证邮箱并提交入组申请。</p>{note && <p>{note}</p>}
      </div>
      {(invalid || action.error) && <p role="alert">{invalid || action.error}</p>}
      <div className="jx-form-actions"><Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
        <Button type="submit" variant="primary" disabled={action.busy || !org}>{title}</Button></div>
    </form>}
  </Drawer>
}

function Approvals({ items, api, tenant, directory, roles, onError, refresh }: {
  items: JoinApplication[]; api: Partial<OperationsApi>; tenant: string; directory: OrganizationDirectory
  roles: Role[]; onError(error: unknown): void; refresh(): void
}) {
  const [reviewed, setReviewed] = useState(false)
  return <>
    <div className="jx-work-toolbar jx-work-title"><h2>待审批入组申请</h2>
      <label><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />包含已处理申请</label></div>
    <Table label="入组申请" columns={['申请人', '组织 / 岗位 / 角色', '提交时间 / 备注', '状态与操作']} rows={items
      .filter(item => reviewed || item.status === 'pending_approval').map(item => ({
        id: item.id, cells: [<>{item.displayName}<small>{item.email}</small></>,
          <ReviewFields key={item.id} item={item} directory={directory} roles={roles} api={api} tenant={tenant} refresh={refresh} onError={onError} />,
          <>{formatDate(item.submittedAt)}<small>{item.remark || '—'}</small></>,
          <><Badge tone={item.status === 'pending_approval' ? 'amber' : 'neutral'}>{statusLabels[item.status]}</Badge><small>{item.reviewNote}</small></>],
      }))} />
  </>
}

function ReviewFields({ item, api, tenant, directory, roles, refresh, onError }: {
  item: JoinApplication; api: Partial<OperationsApi>; tenant: string; directory: OrganizationDirectory
  roles: Role[]; refresh(): void; onError(error: unknown): void
}) {
  const [org, setOrg] = useState(item.organizationId)
  const [position, setPosition] = useState(item.positionId ?? '')
  const [role, setRole] = useState(item.roleId ?? '')
  const [note, setNote] = useState('')
  const [reject, confirmReject] = useState(false)
  const action = useAction(onError)
  const feed = useNotifications()
  if (item.status !== 'pending_approval') return <>{item.organizationName} / {item.positionName || '—'}</>
  return <div className="jx-inline-review jx-work-form">
    <PositionPicker directory={directory} org={org} position={position} setOrg={setOrg} setPosition={setPosition} />
    <SelectField label="预设角色" items={roles} value={role} change={setRole} empty="不指定" />
    <label>审批备注<input value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="jx-tools">
      <Button variant="primary" size="sm" disabled={action.busy || !org} onClick={() => void action.run(async () => {
        await required(api.approveApplication)(tenant, item.id, { organizationId: org, positionId: position || null, roleId: role || null, reviewNote: note.trim() || undefined })
        refresh(); void feed?.refresh()
      })}>审批通过</Button>
      <Button size="sm" variant="outline" disabled={action.busy} onClick={() => confirmReject(true)}>驳回</Button>
    </div>
    {action.error && <p role="alert">{action.error}</p>}
    {reject && <WorkbenchForm title="驳回入组申请" onError={onError} close={() => confirmReject(false)} submitLabel="确认驳回" submit={async data => {
      await required(api.rejectApplication)(tenant, item.id, { reviewNote: field(data, 'note') || undefined })
      refresh(); void feed?.refresh()
    }}><label>驳回原因<textarea name="note" defaultValue={note} /></label></WorkbenchForm>}
  </div>
}
