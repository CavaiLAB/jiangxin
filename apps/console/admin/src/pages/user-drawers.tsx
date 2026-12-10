import { useContext, useEffect, useState, type FormEvent } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import { KeyRound, Link2Off, Shield, UsersRound } from 'lucide-react'
import type {
  IdentityBundle, Member, MemberBatch, OperationsApi,
  OrganizationDirectory, PermissionScopeNode, Role,
} from '../api'
import { AuthorizeMatrixPanel } from './authorize-matrix'
import { AssignmentFields } from './Members'
import {
  Badge, CheckList, EmptyBox, field, formatDate, ReadStatus,
  required, SelectField, Table, useAction, useRead, WorkbenchContext, WorkbenchForm,
} from './workbench'

export function UserFormDrawer({
  api, tenant, editing, directory, roles, identities, defaultGroupId, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  editing?: Member
  directory: OrganizationDirectory
  roles: Role[]
  identities: IdentityBundle[]
  defaultGroupId?: string
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const detailState = useRead(
    editing && api.memberDetail ? `member-detail:${tenant}:${editing.membershipId}` : '',
    signal => editing ? api.memberDetail?.(tenant, editing.membershipId, signal) : undefined,
    onError,
  )
  const summary = detailState.data?.summary ?? editing
  const profile = detailState.data?.profile

  const [orgId, setOrgId] = useState(editing?.primaryOrgId ?? directory.organizations[0]?.id ?? '')
  const [positionIds, setPositionIds] = useState<string[]>(() =>
    editing?.positionIds?.length ? editing.positionIds : (editing?.primaryPositionId ? [editing.primaryPositionId] : []))
  const [roleIds, setRoleIds] = useState<string[]>(() => editing?.roleIds ?? [])
  const [gender, setGender] = useState<string>(editing?.gender ?? 'secret')
  const [status, setStatus] = useState<Member['status']>(editing?.status ?? 'active')
  const [standingId, setStandingId] = useState<string>(editing?.standingId ?? '')
  const [appStandingId, setAppStandingId] = useState<string>(editing?.appStandingId ?? '')
  const action = useAction(onError)

  useEffect(() => {
    if (!detailState.data) return
    const s = detailState.data.summary
    const p = detailState.data.profile
    if (s.primaryOrgId) setOrgId(s.primaryOrgId)
    if (s.positionIds?.length) setPositionIds(s.positionIds)
    if (s.roleIds?.length) setRoleIds(s.roleIds)
    setGender(p.gender || s.gender || 'secret')
    setStatus(s.status)
    setStandingId(p.standingId ?? s.standingId ?? '')
    setAppStandingId(p.appStandingId ?? s.appStandingId ?? '')
  }, [detailState.data])

  const userRoles = roles.filter(r => r.category === 'user')
  const positionOptions = directory.positions.map(p => ({
    id: p.id,
    name: p.fullNamePath ?? `${directory.organizations.find(o => o.id === p.organizationId)?.name ?? ''}/${p.name}`,
  }))
  const candidateIdentityIds = new Set(
    identities
      .filter(i => i.roleIds.some(rid => roleIds.includes(rid)) || i.positionIds.some(pid => positionIds.includes(pid)) || i.isSystem)
      .map(i => i.id),
  )
  const availableIdentities = identities.filter(i => candidateIdentityIds.has(i.id))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void action.run(async () => {
      const common = {
        displayName: field(form, 'displayName'),
        email: field(form, 'email') || undefined,
        phone: field(form, 'phone') || undefined,
        gender,
        rank: field(form, 'rank'),
        sortOrder: Number(field(form, 'sortOrder') || '0'),
        status,
        description: field(form, 'description'),
        positionIds,
        roleIds,
        avatar: field(form, 'avatar'),
        nation: field(form, 'nation'),
        nativePlace: field(form, 'nativePlace'),
        certificateType: field(form, 'certificateType'),
        certificateNumber: field(form, 'certificateNumber'),
        entryDate: field(form, 'entryDate') || undefined,
        education: field(form, 'education'),
        birthday: field(form, 'birthday') || undefined,
        officePhone: field(form, 'officePhone'),
        landline: field(form, 'landline'),
        emergencyContact: field(form, 'emergencyContact'),
        emergencyPhone: field(form, 'emergencyPhone'),
        postalAddress: field(form, 'postalAddress'),
      }
      if (editing) {
        await required(api.updateMember)(tenant, editing.membershipId, {
          ...common,
          primaryOrgId: orgId || null,
          primaryPositionId: positionIds[0] ?? null,
          standingId: standingId || null,
          appStandingId: appStandingId || null,
        })
      } else {
        const account = field(form, 'account')
        await required(api.createMember)(tenant, {
          ...common,
          account,
          identifier: account,
          initialPassword: String(form.get('initialPassword') || '') || undefined,
          organizationId: orgId || undefined,
          positionId: positionIds[0] || undefined,
          groupIds: defaultGroupId ? [defaultGroupId] : undefined,
        })
      }
      saved()
      close()
    })
  }

  return <Drawer open={active} title={editing ? `编辑用户 · ${editing.displayName}` : '新建用户'} onClose={() => { if (!action.busy) close() }} closeLabel="关闭用户抽屉" width="min(760px, 96vw)">
    {editing && <ReadStatus state={detailState} />}
    <form key={detailState.data ? 'loaded' : 'init'} className="jx-work-form" onSubmit={handleSubmit}>
      <h3 className="jx-section-divider">账户信息</h3>
      <div className="jx-two-col-form">
        <label>账户 *<input name="account" defaultValue={summary?.account ?? ''} readOnly={!!editing} required placeholder="登录账号或邮箱" /></label>
        <label>姓名 *<input name="displayName" defaultValue={summary?.displayName ?? ''} required placeholder="请输入真实姓名" /></label>
        <label>性别 *<select value={gender} onChange={e => setGender(e.target.value)} required>
          <option value="male">男</option>
          <option value="female">女</option>
          <option value="secret">保密</option>
        </select></label>
        <label>电子邮箱<input type="email" name="email" defaultValue={summary?.email ?? ''} placeholder="name@company.com" /></label>
        <SelectField label="主归属组织" items={directory.organizations} value={orgId} change={setOrgId} empty="不指定" />
        <label>职级<input name="rank" defaultValue={profile?.rank ?? summary?.rank ?? ''} placeholder="如 P7 / 资深工程师" /></label>
        <label>排序<input type="number" name="sortOrder" defaultValue={String(profile?.sortOrder ?? summary?.sortOrder ?? 0)} /></label>
        <label>状态<select value={status} onChange={e => setStatus(e.target.value as Member['status'])}>
          <option value="active">正常（启用）</option>
          <option value="locked">锁定</option>
          <option value="disabled">禁用</option>
        </select></label>
        {!editing && (
          <label>初始密码<input type="password" name="initialPassword" autoComplete="new-password" placeholder="留空则使用系统密码策略默认密码" /></label>
        )}
        {editing && availableIdentities.length > 0 && <>
          <SelectField label="PC 端当前身份" items={availableIdentities} value={standingId} change={setStandingId} empty="自动匹配" />
          <SelectField label="App 端当前身份" items={availableIdentities} value={appStandingId} change={setAppStandingId} empty="自动匹配" />
        </>}
      </div>

      {positionOptions.length > 0 && (
        <CheckList label="所属岗位（支持一人多岗，受岗位互斥/基数/先决约束校验）" items={positionOptions} values={positionIds} change={setPositionIds} />
      )}
      {userRoles.length > 0 && (
        <CheckList label="用户角色（受角色互斥/基数/先决约束校验）" items={userRoles} values={roleIds} change={setRoleIds} />
      )}
      <label>说明<textarea name="description" defaultValue={profile?.description ?? summary?.description ?? ''} placeholder="选填，账户职责或备注说明" /></label>

      <h3 className="jx-section-divider">个人资料</h3>
      <div className="jx-two-col-form">
        <label>手机号码<input name="phone" defaultValue={summary?.phone ?? ''} placeholder="11 位手机号" /></label>
        <label>头像地址<input name="avatar" defaultValue={profile?.avatar ?? ''} placeholder="头像 URL（选填）" /></label>
        <label>民族<input name="nation" defaultValue={profile?.nation ?? ''} placeholder="如：汉族" /></label>
        <label>籍贯<input name="nativePlace" defaultValue={profile?.nativePlace ?? ''} placeholder="如：江苏苏州" /></label>
        <label>证件类型<select name="certificateType" defaultValue={profile?.certificateType ?? ''}>
          <option value="">请选择</option>
          <option value="身份证">身份证</option>
          <option value="护照">护照</option>
          <option value="港澳通行证">港澳通行证</option>
          <option value="其他">其他</option>
        </select></label>
        <label>证件号码<input name="certificateNumber" defaultValue={profile?.certificateNumber ?? ''} /></label>
        <label>入职时间<input type="date" name="entryDate" defaultValue={profile?.entryDate ?? ''} /></label>
        <label>出生年月<input type="date" name="birthday" defaultValue={profile?.birthday ?? ''} /></label>
        <label>文化程度<select name="education" defaultValue={profile?.education ?? ''}>
          <option value="">请选择</option>
          <option value="博士">博士</option>
          <option value="硕士">硕士</option>
          <option value="本科">本科</option>
          <option value="大专">大专</option>
          <option value="高中及以下">高中及以下</option>
          <option value="其他">其他</option>
        </select></label>
        <label>办公电话<input name="officePhone" defaultValue={profile?.officePhone ?? ''} /></label>
        <label>办公座机<input name="landline" defaultValue={profile?.landline ?? ''} /></label>
        <label>紧急联系人<input name="emergencyContact" defaultValue={profile?.emergencyContact ?? ''} /></label>
        <label>紧急联系电话<input name="emergencyPhone" defaultValue={profile?.emergencyPhone ?? ''} /></label>
      </div>
      <label>通讯地址<textarea name="postalAddress" defaultValue={profile?.postalAddress ?? ''} /></label>

      {action.error && <p role="alert">{action.error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
        <Button type="submit" variant="primary" disabled={action.busy}>{action.busy ? '正在保存…' : '保存'}</Button>
      </div>
    </form>
  </Drawer>
}

export function ResetPasswordModal({ api, tenant, member, close, onError }: {
  api: Partial<OperationsApi>
  tenant: string
  member: Member
  close(): void
  onError(error: unknown): void
}) {
  const [mismatch, setMismatch] = useState('')
  return <WorkbenchForm title="重置密码" close={close} onError={onError} submitLabel="确定重置" submit={async data => {
    const pwd = String(data.get('newPassword') ?? '')
    const confirm = String(data.get('validatePassword') ?? '')
    if (pwd !== confirm) {
      setMismatch('两次输入的新密码不一致，请重新核对。')
      throw new Error('密码不一致')
    }
    setMismatch('')
    await required(api.resetMemberPassword)(tenant, member.membershipId, {
      newPassword: pwd,
      confirmPassword: confirm,
    })
  }}>
    <label>账户<input value={`${member.displayName} (${member.account})`} readOnly /></label>
    <label>新密码 *<input type="password" name="newPassword" minLength={8} required autoComplete="new-password" placeholder="请输入符合系统密码策略的新密码" /></label>
    <label>确认新密码 *<input type="password" name="validatePassword" minLength={8} required autoComplete="new-password" placeholder="请再次输入新密码" /></label>
    {mismatch && <p role="alert">{mismatch}</p>}
  </WorkbenchForm>
}

export function SocialBindingsDrawer({ api, tenant, member, close, onError }: {
  api: Partial<OperationsApi>
  tenant: string
  member: Member
  close(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const socials = useRead(`socials:${tenant}:${member.membershipId}`, signal => api.memberSocials?.(tenant, member.membershipId, signal), onError)
  const action = useAction(onError)

  return <Drawer open={active} title={`社交账号绑定 · ${member.displayName}`} onClose={close} closeLabel="关闭社交账号抽屉" width="min(560px, 95vw)">
    <ReadStatus state={socials} />
    <div className="jx-work-form">
      <Table label="第三方社交与身份绑定" columns={['渠道平台', '绑定标识', '绑定时间', '状态与操作']} rows={(socials.data?.items ?? []).map(item => ({
        id: item.connectorId,
        cells: [
          <><strong>{item.name}</strong><small>{item.description}</small></>,
          item.subject || '—',
          formatDate(item.boundAt),
          item.bound && item.bindingId
            ? <Button size="sm" variant="outline" disabled={action.busy} icon={<Link2Off size={13} />}
                onClick={() => void action.run(async () => {
                  await required(api.unbindMemberSocial)(tenant, member.membershipId, item.bindingId!)
                  socials.refresh()
                })}>
                解绑
              </Button>
            : <Badge tone="neutral">未绑定</Badge>,
        ],
      }))} />
      {action.error && <p role="alert">{action.error}</p>}
    </div>
  </Drawer>
}

export function WorkHandoverModal({ api, tenant, member, close, saved, onError }: {
  api: Partial<OperationsApi>
  tenant: string
  member: Member
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const preview = useRead(`handover:${tenant}:${member.membershipId}`, signal => api.handoverPreview?.(tenant, member.membershipId, signal), onError)
  const [tab, setTab] = useState<'flows' | 'tasks' | 'apps'>('flows')
  const [flowIds, setFlowIds] = useState<string[]>([])
  const [taskIds, setTaskIds] = useState<string[]>([])
  const [appIds, setAppIds] = useState<string[]>([])
  const [toMemberId, setToMemberId] = useState('')
  const [appToMemberId, setAppToMemberId] = useState('')
  const [localError, setLocalError] = useState('')
  const action = useAction(onError)

  useEffect(() => {
    if (!preview.data) return
    setFlowIds(preview.data.flows.map(f => f.id))
    setTaskIds(preview.data.tasks.map(t => t.id))
    setAppIds(preview.data.apps.map(a => a.id))
    if (preview.data.samePositionCandidates[0]) setToMemberId(preview.data.samePositionCandidates[0].membershipId)
    if (preview.data.developerCandidates[0]) setAppToMemberId(preview.data.developerCandidates[0].membershipId)
  }, [preview.data])

  const data = preview.data

  function submitHandover() {
    if (!toMemberId) {
      setLocalError('请选择流程与待办事项交接人。')
      return
    }
    if (!flowIds.length && !taskIds.length && (!data?.isAppShow || !appIds.length)) {
      setLocalError('请至少勾选一项需要交接的流程、实例或应用。')
      return
    }
    if (data?.isAppShow && appIds.length > 0 && !appToMemberId) {
      setLocalError('交接应用资产时必须指定具备开发者角色的应用交接人。')
      return
    }
    setLocalError('')
    void action.run(async () => {
      await required(api.executeHandover)(tenant, member.membershipId, {
        handoverMemberId: toMemberId,
        appHandoverMemberId: data?.isAppShow && appIds.length ? appToMemberId : null,
        flowIds,
        taskIds,
        appIds: data?.isAppShow ? appIds : [],
      })
      saved()
      close()
    })
  }

  return <Modal open={active} title="工作交接" closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <ReadStatus state={preview} />
    {data && <div className="jx-work-form">
      <div className="jx-two-col-form">
        <label>原负责人（已禁用）<input value={`${data.transferName} (${data.transferAccount})`} readOnly /></label>
        <SelectField
          label="交接人（同岗位启用成员） *"
          items={data.samePositionCandidates.map(c => ({ id: c.membershipId, name: `${c.displayName} (${c.account})` }))}
          value={toMemberId}
          change={setToMemberId}
          empty="请选择交接人"
          required
        />
      </div>

      {data.isAppShow && (
        <SelectField
          label="应用交接人（具备开发者角色） *"
          items={data.developerCandidates.map(c => ({ id: c.membershipId, name: `${c.displayName} (${c.account})` }))}
          value={appToMemberId}
          change={setAppToMemberId}
          empty="请选择应用交接人"
        />
      )}

      <div className="jx-auth-steps" role="tablist" aria-label="交接内容维度">
        <button type="button" role="tab" aria-selected={tab === 'flows'} className="jx-auth-step-tab" data-active={tab === 'flows' || undefined} onClick={() => setTab('flows')}>
          流程列表（{flowIds.length}/{data.flows.length}）
        </button>
        <button type="button" role="tab" aria-selected={tab === 'tasks'} className="jx-auth-step-tab" data-active={tab === 'tasks' || undefined} onClick={() => setTab('tasks')}>
          流程实例（{taskIds.length}/{data.tasks.length}）
        </button>
        {data.isAppShow && (
          <button type="button" role="tab" aria-selected={tab === 'apps'} className="jx-auth-step-tab" data-active={tab === 'apps' || undefined} onClick={() => setTab('apps')}>
            我的应用（{appIds.length}/{data.apps.length}）
          </button>
        )}
      </div>

      {tab === 'flows' && <CheckList label="待交接流程模板" items={data.flows} values={flowIds} change={setFlowIds} />}
      {tab === 'tasks' && <CheckList label="待办与审批中流程实例" items={data.tasks} values={taskIds} change={setTaskIds} />}
      {tab === 'apps' && data.isAppShow && <CheckList label="负责的智能体与低代码应用" items={data.apps} values={appIds} change={setAppIds} />}

      {(localError || action.error) && <p role="alert">{localError || action.error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={action.busy} onClick={submitHandover}>
          {action.busy ? '正在交接…' : '确认交接'}
        </Button>
      </div>
    </div>}
  </Modal>
}

export function UserPermissionDrawer({ api, tenant, member, close, onError }: {
  api: Partial<OperationsApi>
  tenant: string
  member: Member
  close(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [scope, setScope] = useState<{ scopeType: string; scopeId: string }>({ scopeType: 'all', scopeId: '' })
  const perms = useRead(
    `member-perms:${tenant}:${member.membershipId}:${scope.scopeType}:${scope.scopeId}`,
    signal => api.memberPermissions?.(tenant, member.membershipId, {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId || undefined,
    }, signal),
    onError,
  )

  function renderScopeNodes(nodes: PermissionScopeNode[]) {
    return nodes.map(node => {
      const selectable = node.scopeType !== 'group'
      const isSelected = selectable && scope.scopeType === node.scopeType && (scope.scopeId || '') === (node.scopeId || '')
      return <li key={node.id}>
        {selectable ? (
          <button
            type="button"
            className="jx-tree-item"
            aria-pressed={isSelected}
            onClick={() => setScope({ scopeType: node.scopeType, scopeId: node.scopeId ?? '' })}
          >
            <span className="jx-tree-node-icon" aria-hidden>
              {node.scopeType === 'identity' ? <KeyRound size={14} /> : node.scopeType === 'position' ? <UsersRound size={14} /> : <Shield size={14} />}
            </span>
            <span className="jx-tree-node-name">{node.label}</span>
            {node.tags.map(tag => <Badge key={tag} tone={tag === 'PC' ? 'blue' : 'green'}>{tag}</Badge>)}
          </button>
        ) : (
          <div className="jx-scope-group-heading">{node.label}</div>
        )}
        {node.children.length > 0 && <ul className="jx-scope-sublist">{renderScopeNodes(node.children)}</ul>}
      </li>
    })
  }

  const data = perms.data

  return <Drawer open={active} title={`${member.displayName}的权限`} onClose={close} closeLabel="关闭权限明细抽屉" width="min(1080px, 96vw)">
    <ReadStatus state={perms} />
    {data && (
      <div className="jx-two-split jx-perm-inspector">
        <aside className="jx-tree-pane" aria-label="权限来源范围">
          <header className="jx-tree-header"><strong>权限来源</strong></header>
          <ul className="jx-group-items">
            {renderScopeNodes(data.scopes)}
          </ul>
        </aside>
        <section className="jx-work-center" aria-label="用户有效权限明细">
          <AuthorizeMatrixPanel
            subjectLabel={`${data.displayName}（${scope.scopeType === 'all' ? '全部合并权限' : scope.scopeType}）`}
            menus={data.menus}
            agentServices={data.agentServices}
            grant={data.effective}
            dataScopePlans={data.dataScopePlans}
            readOnly
          />
        </section>
      </div>
    )}
    {!perms.pending && !data && <EmptyBox label="暂未获取到该成员的权限数据" />}
  </Drawer>
}

export function BatchPositionModal({ api, tenant, directory, ids, initialPositionIds, close, saved, onError }: {
  api: Partial<OperationsApi>
  tenant: string
  directory: OrganizationDirectory
  ids: string[]
  initialPositionIds?: string[]
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const [extraPosIds, setExtraPosIds] = useState<string[]>(initialPositionIds ?? [])
  const posItems = directory.positions.map(p => ({
    id: p.id,
    name: p.fullNamePath ?? `${directory.organizations.find(o => o.id === p.organizationId)?.name ?? ''}/${p.name}`,
  }))

  return <WorkbenchForm title="调整岗位用户" close={close} onError={onError} submitLabel="调整岗位" submit={async data => {
    const organizationId = field(data, 'organizationId') || undefined
    const positionId = field(data, 'positionId') || undefined
    const reason = field(data, 'reason') || undefined
    const mergedPos = [...new Set([...(positionId ? [positionId] : []), ...extraPosIds])]
    const payload: MemberBatch = {
      action: 'assign_position',
      membershipIds: ids,
      organizationId,
      positionId,
      ...(extraPosIds.length ? { positionIds: mergedPos } : {}),
      reason,
    }
    await required(api.batchMembers)(tenant, payload)
    saved()
  }}>
    <p>将处理 {ids.length} 名用户。</p>
    <AssignmentFields directory={directory} />
    {posItems.length > 1 && (
      <CheckList label="兼任岗位（可选，支持一人多岗）" items={posItems} values={extraPosIds} change={setExtraPosIds} />
    )}
    <label>原因<textarea name="reason" /></label>
  </WorkbenchForm>
}
