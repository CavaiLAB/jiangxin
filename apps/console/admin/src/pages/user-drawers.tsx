import { useContext, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import { KeyRound, Link2Off, Plus, Shield, Trash2, UsersRound } from 'lucide-react'
import type {
  IdentityBundle, Member, MemberBatch, OperationsApi,
  OrganizationDirectory, PermissionScopeNode, Role,
} from '../api'
import { AuthorizeMatrixPanel } from './authorize-matrix'
import { AssignmentFields } from './Members'
import {
  Badge, CheckList, DateField, EmptyBox, field, formatDate, PortalContainerProvider,
  ReadStatus, renderRequiredLabel, required, SelectField, Table, useAction, useRead, WorkbenchContext, WorkbenchForm,
} from './workbench'

const BASE_RANK_OPTIONS = [
  { id: '初级', name: '初级' },
  { id: '中级', name: '中级' },
  { id: '高级', name: '高级' },
  { id: '专家', name: '专家' },
  { id: '主管', name: '主管' },
  { id: '经理', name: '经理' },
  { id: '总监', name: '总监' },
] as const

const NATION_OPTIONS = [
  '汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族',
  '布依族', '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族', '哈萨克族', '傣族', '黎族', '其他',
].map(name => ({ id: name, name }))

const CERTIFICATE_OPTIONS = [
  { id: '居民身份证', name: '居民身份证' },
  { id: '护照', name: '护照' },
  { id: '港澳居民来往内地通行证', name: '港澳居民来往内地通行证' },
  { id: '台湾居民来往大陆通行证', name: '台湾居民来往大陆通行证' },
  { id: '其他', name: '其他' },
] as const

const EDUCATION_OPTIONS = [
  { id: '博士研究生', name: '博士研究生' },
  { id: '硕士研究生', name: '硕士研究生' },
  { id: '本科', name: '本科' },
  { id: '大专', name: '大专' },
  { id: '高中及以下', name: '高中及以下' },
  { id: '其他', name: '其他' },
] as const

function withCurrentOption(options: readonly { id: string; name: string }[], current?: string | null) {
  if (!current || options.some(o => o.id === current)) return options
  return [{ id: current, name: current }, ...options]
}

export function UserFormDrawer({
  api, tenant, editing, roles, defaultGroupId, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  editing?: Member
  directory?: OrganizationDirectory
  roles: Role[]
  identities?: IdentityBundle[]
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

  const [gender, setGender] = useState<string>(editing?.gender ?? 'male')
  const [status, setStatus] = useState<Member['status']>(editing?.status ?? 'active')
  const [avatar, setAvatar] = useState<string>('')
  const action = useAction(onError)

  useEffect(() => {
    if (!detailState.data) return
    const s = detailState.data.summary
    const p = detailState.data.profile
    setGender(p.gender || s.gender || 'male')
    setStatus(s.status)
    setAvatar(p.avatar ?? '')
  }, [detailState.data])

  function handleAvatarFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatar(reader.result)
    }
    reader.readAsDataURL(file)
  }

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
        avatar,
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
        const preservedPositions = summary?.positionIds?.length
          ? summary.positionIds
          : (summary?.primaryPositionId ? [summary.primaryPositionId] : [])
        await required(api.updateMember)(tenant, editing.membershipId, {
          ...common,
          positionIds: preservedPositions,
          roleIds: summary?.roleIds ?? [],
          primaryOrgId: summary?.primaryOrgId ?? null,
          primaryPositionId: summary?.primaryPositionId ?? preservedPositions[0] ?? null,
          standingId: profile?.standingId ?? summary?.standingId ?? null,
          appStandingId: profile?.appStandingId ?? summary?.appStandingId ?? null,
        })
      } else {
        const account = field(form, 'account')
        const defaultUserRole = roles.find(r => r.category === 'user' && (r.name === '使用者' || r.code === 'user' || r.code === 'role.user'))
        await required(api.createMember)(tenant, {
          ...common,
          account,
          identifier: account,
          positionIds: [],
          roleIds: defaultUserRole ? [defaultUserRole.id] : [],
          groupIds: defaultGroupId ? [defaultGroupId] : undefined,
        })
      }
      saved()
      close()
    })
  }

  const initialRank = profile?.rank ?? summary?.rank ?? ''
  const initialNation = profile?.nation ?? ''
  const initialCert = profile?.certificateType ?? ''
  const initialEdu = profile?.education ?? ''

  return <Drawer open={active} title={editing ? `编辑用户 · ${editing.displayName}` : '新建用户'} onClose={() => { if (!action.busy) close() }} closeLabel="关闭用户抽屉" width="min(840px, 96vw)">
    {editing && <ReadStatus state={detailState} />}
    <form key={detailState.data ? 'loaded' : 'init'} className="jx-work-form" onSubmit={handleSubmit}>
      <h3 className="jx-section-divider">账户信息</h3>
      <div className="jx-h-grid">
        <label><span className="jx-h-label">账户 <span className="jx-req-star">*</span></span><input name="account" defaultValue={summary?.account ?? ''} readOnly={!!editing} required placeholder="请输入" /></label>
        <label><span className="jx-h-label">姓名 <span className="jx-req-star">*</span></span><input name="displayName" defaultValue={summary?.displayName ?? ''} required placeholder="请输入" /></label>
        <SelectField label="性别 *" value={gender} change={setGender} required items={[
          { id: 'male', name: '男' },
          { id: 'female', name: '女' },
          { id: 'secret', name: '保密' },
        ]} />
        <label><span className="jx-h-label">电子邮箱</span><input type="email" name="email" defaultValue={summary?.email ?? ''} placeholder="请输入" /></label>
        <label><span className="jx-h-label">手机号码</span><input name="phone" defaultValue={summary?.phone ?? ''} placeholder="请输入" /></label>
        <SelectField label="职级" name="rank" defaultValue={initialRank} items={withCurrentOption(BASE_RANK_OPTIONS, initialRank)} placeholder="请选择" clearable />
        <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(profile?.sortOrder ?? summary?.sortOrder ?? 0)} /></label>
        <SelectField label="状态" value={status} change={v => setStatus(v as Member['status'])} items={[
          { id: 'active', name: '启用' },
          { id: 'locked', name: '锁定' },
          { id: 'disabled', name: '禁用' },
        ]} />
        <label className="jx-h-span-2"><span className="jx-h-label">说明</span><textarea name="description" defaultValue={profile?.description ?? summary?.description ?? ''} placeholder="请输入" /></label>
      </div>

      <h3 className="jx-section-divider">个人资料</h3>
      <div className="jx-h-grid">
        <div className="jx-field jx-h-span-2">
          <span className="jx-h-label">头像</span>
          <div className="jx-avatar-field">
            <label className="jx-avatar-tile" title="点击上传头像">
              <input type="file" aria-label="上传头像" accept="image/*" onChange={handleAvatarFile} />
              {avatar ? <img src={avatar} alt="用户头像预览" /> : <Plus size={22} aria-hidden />}
            </label>
            {avatar && (
              <Button type="button" size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => setAvatar('')}>
                移除头像
              </Button>
            )}
          </div>
        </div>
        <SelectField label="民族" name="nation" defaultValue={initialNation} items={withCurrentOption(NATION_OPTIONS, initialNation)} placeholder="请选择" clearable />
        <label><span className="jx-h-label">籍贯</span><input name="nativePlace" defaultValue={profile?.nativePlace ?? ''} placeholder="请输入" /></label>
        <SelectField label="证件类型" name="certificateType" defaultValue={initialCert} items={withCurrentOption(CERTIFICATE_OPTIONS, initialCert)} placeholder="请选择" clearable />
        <DateField label="入职时间" name="entryDate" defaultValue={profile?.entryDate ?? ''} placeholder="请选择" />
        <label><span className="jx-h-label">证件号码</span><input name="certificateNumber" defaultValue={profile?.certificateNumber ?? ''} placeholder="请输入" /></label>
        <SelectField label="文化程度" name="education" defaultValue={initialEdu} items={withCurrentOption(EDUCATION_OPTIONS, initialEdu)} placeholder="请选择" clearable />
        <DateField label="出生年月" name="birthday" defaultValue={profile?.birthday ?? ''} placeholder="请选择" />
        <label><span className="jx-h-label">办公电话</span><input name="officePhone" defaultValue={profile?.officePhone ?? ''} placeholder="请输入" /></label>
        <label><span className="jx-h-label">办公座机</span><input name="landline" defaultValue={profile?.landline ?? ''} placeholder="请输入" /></label>
        <label><span className="jx-h-label">紧急联系</span><input name="emergencyContact" defaultValue={profile?.emergencyContact ?? ''} placeholder="请输入" /></label>
        <label><span className="jx-h-label">紧急电话</span><input name="emergencyPhone" defaultValue={profile?.emergencyPhone ?? ''} placeholder="请输入" /></label>
        <label className="jx-h-span-2"><span className="jx-h-label">通讯地址</span><textarea name="postalAddress" defaultValue={profile?.postalAddress ?? ''} placeholder="请输入" /></label>
      </div>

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
    <div className="jx-h-form">
      <label><span className="jx-h-label">账户</span><input value={`${member.displayName} (${member.account})`} readOnly /></label>
      <label><span className="jx-h-label">{renderRequiredLabel('新密码 *')}</span><input type="password" name="newPassword" minLength={8} required autoComplete="new-password" placeholder="请输入符合系统密码策略的新密码" /></label>
      <label><span className="jx-h-label">{renderRequiredLabel('确认新密码 *')}</span><input type="password" name="validatePassword" minLength={8} required autoComplete="new-password" placeholder="请再次输入新密码" /></label>
    </div>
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
    <PortalContainerProvider>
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
    </PortalContainerProvider>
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
