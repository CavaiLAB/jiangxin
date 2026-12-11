import { useContext, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import {
  ArrowLeft, Building2, Check, Copy, Download, Mail, Pencil, Plus,
  RotateCw, Search, X,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  DepartmentInvitationSettings, GlobalInvitationSettings, Invitation,
  InvitationDirectory, JoinApplication, OperationsApi, OrganizationDirectory, Role,
} from '../api'
import { useNotifications } from '../notifications'
import { PositionPicker } from './Members'
import { downloadQrCodePng, encodeQrMatrix } from './qr-code'
import { UsersManagement } from './UsersManagement'
import {
  Badge, collectSubtreeIds, EmptyBox, field, formatDate, HelpTip, PortalContainerProvider,
  required, SelectBox, SelectField, statusLabels, Table, TableScope, TableSettings,
  TreeSelectBox, useAction, WorkbenchContext, WorkbenchForm,
  type InvitationTarget, type TreeOptionNode,
} from './workbench'

const EXPIRY_DAY_OPTIONS = [
  { id: '3', name: '3 天后过期' },
  { id: '7', name: '7 天后过期' },
  { id: '14', name: '14 天后过期' },
  { id: '42', name: '42 天后过期' },
  { id: '180', name: '180 天后过期' },
  { id: '365', name: '365 天后过期' },
] as const

const FALLBACK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function deriveFallbackInviteCode(seed: string): string {
  if (!seed) return 'JXIN 2026'
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < seed.length; i += 1) {
    const ch = seed.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0
  }
  const chars: string[] = []
  for (let i = 0; i < 8; i += 1) {
    const val = i < 4 ? (h1 >>> (i * 8)) : (h2 >>> ((i - 4) * 8))
    chars.push(FALLBACK_ALPHABET[val & 31]!)
  }
  return `${chars.slice(0, 4).join('')} ${chars.slice(4).join('')}`
}

function formatExpiryDateTime(iso: string | null | undefined, fallbackDays: number): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + fallbackDays * 86400_000)
  if (Number.isNaN(date.getTime())) return `${fallbackDays} 天内有效`
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function QrCodeSvg({ url, badgeChar }: { url: string; badgeChar: string }) {
  const matrix = useMemo(() => encodeQrMatrix(url || 'https://jiangxin.local/login/invite'), [url])
  const count = matrix.length
  const quiet = 2
  const total = count + quiet * 2
  const badgeSize = Math.max(5, Math.round(total * 0.21))
  const badgeOffset = (total - badgeSize) / 2

  return (
    <svg
      className="jx-invite-qr-svg"
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label="部门邀请二维码"
    >
      <rect width={total} height={total} rx={1.6} fill="#ffffff" />
      {matrix.map((row, y) =>
        row.map((dark, x) =>
          dark ? (
            <rect
              key={`${x}-${y}`}
              x={x + quiet}
              y={y + quiet}
              width={1.03}
              height={1.03}
              fill="#1f2329"
            />
          ) : null,
        ),
      )}
      <rect
        x={badgeOffset - 0.7}
        y={badgeOffset - 0.7}
        width={badgeSize + 1.4}
        height={badgeSize + 1.4}
        rx={1.5}
        fill="#ffffff"
      />
      <rect
        x={badgeOffset}
        y={badgeOffset}
        width={badgeSize}
        height={badgeSize}
        rx={1.2}
        fill="#3370ff"
      />
      <text
        x={total / 2}
        y={total / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#ffffff"
        fontSize={badgeSize * 0.56}
        fontWeight="600"
      >
        {badgeChar || '企'}
      </text>
    </svg>
  )
}

export function Invitations(props: JxPageProps & { api: Partial<OperationsApi> }) {
  return <UsersManagement {...props} />
}

function CopyLink({ url }: { url: string }) {
  const [message, setMessage] = useState('')
  return <>
    {url && <Button variant="outline" size="sm" onClick={async () => {
      try { await navigator.clipboard.writeText(url); setMessage('链接已复制') }
      catch { setMessage('复制失败，请手动复制下方链接') }
    }}>复制邀请链接</Button>}
    {message && <small role="status">{message}</small>}
    {url && <input className="jx-invite-url" aria-label="邀请链接" readOnly value={url} onFocus={e => e.target.select()} />}
  </>
}

export function InvitationList({ title, items, loading = false, revoke }: {
  title: string; items: Invitation[]; loading?: boolean; revoke?(item: Invitation): void
}) {
  return <Table label={title} loading={loading} columns={['类型 / 收件人', '组织与岗位', '邀请码', '状态', '有效期', '操作']} rows={items.map(item => ({
    id: item.id, cells: [
      <>{item.kind === 'email' ? item.targetEmail : '部门链接'}<small>{formatDate(item.createdAt)}</small></>,
      <>{item.organizationName}<small>{item.positionName || '—'}</small></>,
      item.kind === 'link' ? <code>{item.inviteCode || deriveFallbackInviteCode(item.inviteUrl)}</code> : '—',
      <><Badge tone={item.status === 'active' ? 'green' : 'neutral'}>{statusLabels[item.status]}</Badge>
        {item.kind === 'email' && <small>{item.emailDelivered ? 'SMTP 已投递' : 'SMTP 未投递' + (item.emailError ? ' · ' + item.emailError : '')}</small>}</>,
      formatDate(item.expiresAt),
      item.status === 'active' ? <><CopyLink url={item.inviteUrl} />{revoke && <Button size="sm" variant="ghost" onClick={() => revoke(item)}>撤销</Button>}</> : '—',
    ],
  }))} />
}

export function InviteDrawer({ kind, api, tenant, spaceName, directory, roles, initial, close, onError, onCreated }: {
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
      setInvalid('请输入有效的邮箱地址。')
      return
    }
    setInvalid('')
    await action.run(async () => {
      const result = await required(api.createInvitations)(tenant, {
        kind,
        emails: kind === 'email' ? recipients : undefined,
        organizationId: org,
        positionId: position || null,
        roleId: role || null,
        expiresInHours: Number(hours),
        customMessage: note.trim() || undefined,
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
      <SelectField label="有效期" value={hours} change={setHours} items={[
        { id: '24', name: '24 小时' },
        { id: '72', name: '3 天' },
        { id: '168', name: '7 天' },
      ]} />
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

export function Approvals({ items, api, tenant, directory, roles, leading, trailing, loading = false, onError, refresh }: {
  items: JoinApplication[]; api: Partial<OperationsApi>; tenant: string; directory: OrganizationDirectory
  roles: Role[]; leading?: ReactNode; trailing?: ReactNode; loading?: boolean; onError(error: unknown): void; refresh(): void
}) {
  const [reviewed, setReviewed] = useState(false)
  return <TableScope>
    <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
      <div className="jx-tools">
        {leading}
        <h2 className="jx-inline-entity-heading">待审批入组申请</h2>
        <label className="jx-inline-check"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />包含已处理申请</label>
      </div>
      <div className="jx-tools">
        {trailing}
        <TableSettings label="刷新入组申请" loading={loading} onRefresh={refresh} />
      </div>
    </div>
    <Table label="入组申请" loading={loading} columns={['申请人', '组织 / 岗位 / 角色', '提交时间 / 备注', '状态与操作']} rows={items
      .filter(item => reviewed || item.status === 'pending_approval').map(item => ({
        id: item.id, cells: [<>{item.displayName}<small>{item.email}</small></>,
          <ReviewFields key={item.id} item={item} directory={directory} roles={roles} api={api} tenant={tenant} refresh={refresh} onError={onError} />,
          <>{formatDate(item.submittedAt)}<small>{item.remark || '—'}</small></>,
          <><Badge tone={item.status === 'pending_approval' ? 'amber' : 'neutral'}>{statusLabels[item.status]}</Badge><small>{item.reviewNote}</small></>],
      }))} />
  </TableScope>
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

/* ──────────────── 匠心企业组织「邀请成员」工作台（当前配置 + 三卡邀请方式 + 全局设置 + 申请列表） ──────────────── */

export function InvitationManagerView({
  api,
  tenant,
  spaceName,
  currentUserName,
  directory,
  roles,
  invitesData,
  reloading = false,
  initialOrgId,
  onBack,
  onRefresh,
  onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  spaceName: string
  currentUserName?: string | null
  directory: OrganizationDirectory
  roles: Role[]
  invitesData?: InvitationDirectory
  reloading?: boolean
  initialOrgId?: string
  onBack(): void
  onOpenEmailInvite?(orgId: string): void
  onRefresh(): void
  onError(error: unknown): void
}) {
  const [subView, setSubView] = useState<'overview' | 'global' | 'applications'>('overview')
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    () => initialOrgId ?? directory.organizations[0]?.id ?? '',
  )
  useEffect(() => {
    if (initialOrgId) setSelectedOrgId(initialOrgId)
  }, [initialOrgId])
  const [editDeptOpen, setEditDeptOpen] = useState(false)
  const [editGlobalOpen, setEditGlobalOpen] = useState(false)
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null)
  const [localDeptMap, setLocalDeptMap] = useState<Record<string, DepartmentInvitationSettings>>({})
  const [localGlobal, setLocalGlobal] = useState<GlobalInvitationSettings | null>(null)
  const rotateAction = useAction(onError)
  const autoSeededRef = useRef<Set<string>>(new Set())

  const sortedOrgs = useMemo(
    () => [...directory.organizations].sort((a, b) => a.sortOrder - b.sortOrder),
    [directory.organizations],
  )
  const orgTreeNodes = useMemo<TreeOptionNode[]>(
    () => sortedOrgs.map(o => ({ id: o.id, parentId: o.parentId, name: o.name })),
    [sortedOrgs],
  )

  const currentOrg = sortedOrgs.find(o => o.id === selectedOrgId) ?? sortedOrgs[0]
  const effectiveOrgId = currentOrg?.id ?? ''
  const subDeptCount = useMemo(() => {
    if (!effectiveOrgId) return 0
    return Math.max(0, collectSubtreeIds(sortedOrgs, effectiveOrgId).size - 1)
  }, [sortedOrgs, effectiveOrgId])

  const serverDept = invitesData?.departmentSettings?.find(d => d.organizationId === effectiveOrgId)
  const activeLinkRow = invitesData?.invitations.find(
    i => i.kind === 'link' && i.organizationId === effectiveOrgId && i.status === 'active',
  )
  const deptConfig: DepartmentInvitationSettings = localDeptMap[effectiveOrgId] ?? serverDept ?? {
    organizationId: effectiveOrgId,
    enabled: true,
    expiresDays: 42,
    requireApproval: true,
    activeInvitationId: activeLinkRow?.id ?? null,
    inviteUrl: activeLinkRow?.inviteUrl ?? null,
    inviteCode: activeLinkRow?.inviteCode ?? (activeLinkRow ? deriveFallbackInviteCode(activeLinkRow.inviteUrl) : null),
    expiresAt: activeLinkRow?.expiresAt ?? null,
  }

  const globalConfig: GlobalInvitationSettings = localGlobal ?? invitesData?.globalSettings ?? {
    enabled: true,
    allowAllMembers: false,
    nonAdminScope: 'own_dept',
    specifiedOrgIds: effectiveOrgId ? [effectiveOrgId] : [],
    nonAdminExpiresDays: 3,
    nonAdminRequireApproval: true,
  }

  const inviteUrl = deptConfig.inviteUrl || activeLinkRow?.inviteUrl || ''
  const inviteCode = deptConfig.inviteCode
    || activeLinkRow?.inviteCode
    || (inviteUrl ? deriveFallbackInviteCode(inviteUrl) : '')

  // 首次打开某部门且处于开启状态但尚无有效链接时，自动初始化一条有效部门邀请链接与邀请码
  useEffect(() => {
    if (!effectiveOrgId || !deptConfig.enabled || inviteUrl || autoSeededRef.current.has(effectiveOrgId)) return
    autoSeededRef.current.add(effectiveOrgId)
    void (async () => {
      try {
        if (api.saveDepartmentInvitationSettings) {
          const saved = await api.saveDepartmentInvitationSettings(tenant, {
            organizationId: effectiveOrgId,
            enabled: true,
            expiresDays: deptConfig.expiresDays,
            requireApproval: deptConfig.requireApproval,
          })
          setLocalDeptMap(prev => ({ ...prev, [effectiveOrgId]: saved }))
          onRefresh()
        } else if (api.createInvitations) {
          const res = await api.createInvitations(tenant, {
            kind: 'link',
            organizationId: effectiveOrgId,
            expiresInHours: deptConfig.expiresDays * 24,
          })
          const first = res.items[0]
          if (first) {
            setLocalDeptMap(prev => ({
              ...prev,
              [effectiveOrgId]: {
                organizationId: effectiveOrgId,
                enabled: true,
                expiresDays: deptConfig.expiresDays,
                requireApproval: deptConfig.requireApproval,
                activeInvitationId: first.id,
                inviteUrl: first.inviteUrl,
                inviteCode: first.inviteCode ?? deriveFallbackInviteCode(first.inviteUrl),
                expiresAt: first.expiresAt,
              },
            }))
            onRefresh()
          }
        }
      } catch {
        // 静默回退，允许管理员手动点击「刷新」生成。
      }
    })()
  }, [api, deptConfig.enabled, deptConfig.expiresDays, deptConfig.requireApproval, effectiveOrgId, inviteUrl, onRefresh, tenant])

  async function handleRotate() {
    if (!effectiveOrgId) return
    await rotateAction.run(async () => {
      if (api.saveDepartmentInvitationSettings) {
        const saved = await api.saveDepartmentInvitationSettings(tenant, {
          organizationId: effectiveOrgId,
          enabled: true,
          expiresDays: deptConfig.expiresDays,
          requireApproval: deptConfig.requireApproval,
          rotate: true,
        })
        setLocalDeptMap(prev => ({ ...prev, [effectiveOrgId]: saved }))
      } else if (api.createInvitations) {
        const res = await api.createInvitations(tenant, {
          kind: 'link',
          organizationId: effectiveOrgId,
          expiresInHours: deptConfig.expiresDays * 24,
        })
        const first = res.items[0]
        if (first) {
          setLocalDeptMap(prev => ({
            ...prev,
            [effectiveOrgId]: {
              ...deptConfig,
              enabled: true,
              activeInvitationId: first.id,
              inviteUrl: first.inviteUrl,
              inviteCode: first.inviteCode ?? deriveFallbackInviteCode(first.inviteUrl),
              expiresAt: first.expiresAt,
            },
          }))
        }
      }
      onRefresh()
    })
  }

  async function copyText(kind: 'code' | 'link', value: string) {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKind(kind)
      window.setTimeout(() => setCopiedKind(cur => (cur === kind ? null : cur)), 1800)
    } catch {
      // 忽略剪贴板受限环境
    }
  }

  const pendingCount = (invitesData?.applications ?? []).filter(a => a.status === 'pending_approval').length
  const orgDisplayName = currentOrg?.name ?? spaceName
  const badgeChar = Array.from(orgDisplayName.trim())[0] ?? '企'
  const shareCopyText = inviteUrl
    ? `我和“${orgDisplayName}”的小伙伴都在匠心等你，用这个专属链接加入我们吧\n${inviteUrl}`
    : ''

  if (subView === 'global') {
    return (
      <GlobalInviteSettingsPanel
        api={api}
        tenant={tenant}
        settings={globalConfig}
        organizations={sortedOrgs}
        orgTreeNodes={orgTreeNodes}
        editingOpen={editGlobalOpen}
        setEditingOpen={setEditGlobalOpen}
        onBack={() => setSubView('overview')}
        onSaved={next => {
          setLocalGlobal(next)
          onRefresh()
        }}
        onError={onError}
      />
    )
  }

  if (subView === 'applications') {
    return (
      <InviteApplicationsPanel
        api={api}
        tenant={tenant}
        currentUserName={currentUserName}
        applications={invitesData?.applications ?? []}
        directory={directory}
        roles={roles}
        reloading={reloading}
        onBack={() => setSubView('overview')}
        onRefresh={onRefresh}
        onError={onError}
      />
    )
  }

  return (
    <div className="jx-doubao-invite-shell" aria-label="邀请成员管理">
      <div className="jx-doubao-breadcrumb">
        <button type="button" className="jx-doubao-crumb-link" onClick={onBack}>成员与部门</button>
        <span aria-hidden="true">›</span>
        <span>邀请成员</span>
      </div>

      <header className="jx-doubao-header">
        <div className="jx-doubao-header-left">
          <button
            type="button"
            className="jx-doubao-back-btn"
            aria-label="返回成员列表"
            onClick={onBack}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2>邀请成员</h2>
            <p>管理邀请加入该部门的设置，可在右上角“全局设置”调整全局邀请规则</p>
          </div>
        </div>
        <div className="jx-doubao-header-actions">
          <Button size="sm" variant="outline" onClick={() => setSubView('global')}>
            全局设置
          </Button>
          <button
            type="button"
            className="jx-doubao-outline-primary-btn"
            onClick={() => setSubView('applications')}
          >
            <span>申请列表</span>
            {pendingCount > 0 && <span className="jx-doubao-count-dot">{pendingCount}</span>}
          </button>
        </div>
      </header>

      <div className="jx-doubao-body">
        <div className="jx-doubao-container">
          {/* 第一块：当前配置 */}
          <section className="jx-doubao-block" aria-label="当前配置">
            <div className="jx-doubao-block-head">
              <div className="jx-doubao-block-title">
                <span className="jx-doubao-accent-bar" aria-hidden="true" />
                <strong>当前配置</strong>
                <HelpTip
                  label="当前配置说明"
                  text="开启后可通过邀请码、专属链接或二维码邀请新成员；若所选公司或上级组织包含下级部门，受邀人可在加入页面自行选择所属下级部门；若下方没有下级部门，则直接加入当前部门。"
                />
              </div>
              <button
                type="button"
                className="jx-doubao-text-action"
                disabled={!currentOrg}
                onClick={() => setEditDeptOpen(true)}
              >
                <Pencil size={13} aria-hidden="true" />
                <span>编辑</span>
              </button>
            </div>

            <div className="jx-doubao-config-card">
              <ul className="jx-doubao-config-list">
                <li>
                  <span className="jx-doubao-bullet" aria-hidden="true" />
                  <span className="jx-doubao-config-key">邀请加入部门：</span>
                  {currentOrg ? (
                    <button
                      type="button"
                      className="jx-doubao-dept-pill"
                      title="点击切换或编辑邀请部门"
                      onClick={() => setEditDeptOpen(true)}
                    >
                      <span className="jx-doubao-dept-avatar">{badgeChar}</span>
                      <span>{currentOrg.name}</span>
                    </button>
                  ) : (
                    <span className="jx-muted">暂无可选组织</span>
                  )}
                  {subDeptCount > 0 && (
                    <span className="jx-doubao-subdept-hint">
                      含 {subDeptCount} 个下级部门，受邀人可选择所属部门
                    </span>
                  )}
                </li>
                <li>
                  <span className="jx-doubao-bullet" aria-hidden="true" />
                  <span className="jx-doubao-config-key">功能开启状态：</span>
                  <span className={`jx-doubao-state-tag ${deptConfig.enabled && globalConfig.enabled ? 'is-on' : 'is-off'}`}>
                    {!globalConfig.enabled ? '全局已关闭' : deptConfig.enabled ? '已开启' : '已关闭'}
                  </span>
                </li>
                <li>
                  <span className="jx-doubao-bullet" aria-hidden="true" />
                  <span className="jx-doubao-config-key jx-label-with-help">
                    <span>邀请有效期及审批设置</span>
                    <HelpTip
                      label="有效期及审批说明"
                      text="超过有效期或点击下方“刷新”后，旧邀请码、链接与二维码将立即失效。"
                    />
                    <span>：</span>
                  </span>
                  <span className="jx-doubao-config-val">
                    有效期至 {formatExpiryDateTime(deptConfig.expiresAt, deptConfig.expiresDays)}，
                    {deptConfig.requireApproval ? '需管理员审批通过才可加入' : '不需要管理员审批，验证后直接加入'}
                  </span>
                </li>
              </ul>
            </div>
          </section>

          {/* 第二块：邀请方式（三卡并排：邀请码 / 邀请链接 / 邀请二维码） */}
          <section className="jx-doubao-block" aria-label="邀请方式">
            <div className="jx-doubao-block-head">
              <div className="jx-doubao-block-title">
                <span className="jx-doubao-accent-bar" aria-hidden="true" />
                <strong>邀请方式</strong>
              </div>
              {deptConfig.enabled && globalConfig.enabled && (
                <button
                  type="button"
                  className="jx-doubao-text-action"
                  disabled={rotateAction.busy || !currentOrg}
                  onClick={() => void handleRotate()}
                >
                  <RotateCw size={13} className={rotateAction.busy ? 'jx-spin' : undefined} aria-hidden="true" />
                  <span>刷新</span>
                </button>
              )}
            </div>

            {rotateAction.error && <p className="jx-work-status" role="alert">{rotateAction.error}</p>}

            {!globalConfig.enabled || !deptConfig.enabled ? (
              <div className="jx-doubao-disabled-box">
                <p>{!globalConfig.enabled ? '全局邀请功能当前已关闭，请前往右上角「全局设置」开启。' : '当前部门尚未开启链接与二维码邀请，点击上方「编辑」即可开启。'}</p>
              </div>
            ) : (
              <div className="jx-doubao-methods-box">
                {/* 卡片 1：邀请码 */}
                <article className="jx-doubao-method-card">
                  <div className="jx-doubao-method-head">
                    <h3>邀请码</h3>
                    <p>输入邀请码申请加入</p>
                  </div>
                  <div className="jx-doubao-method-Well jx-doubao-code-well">
                    <strong className="jx-doubao-invite-code" aria-label="当前部门邀请码">
                      {inviteCode || '正在生成…'}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="jx-doubao-card-btn"
                    disabled={!inviteCode}
                    onClick={() => void copyText('code', inviteCode)}
                  >
                    {copiedKind === 'code' ? <><Check size={14} /> 已复制邀请码</> : <><Copy size={14} /> 复制邀请码</>}
                  </button>
                </article>

                {/* 卡片 2：邀请链接 */}
                <article className="jx-doubao-method-card">
                  <div className="jx-doubao-method-head">
                    <h3>邀请链接</h3>
                    <p>访问链接申请加入</p>
                  </div>
                  <div className="jx-doubao-method-Well jx-doubao-link-well">
                    {inviteUrl ? (
                      <p>
                        我和“{orgDisplayName}”的小伙伴都在匠心等你，用这个专属链接加入我们吧
                        <br />
                        <span className="jx-doubao-link-url">{inviteUrl}</span>
                      </p>
                    ) : (
                      <p className="jx-muted">点击右上角“刷新”生成部门专属邀请链接</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="jx-doubao-card-btn"
                    disabled={!inviteUrl}
                    onClick={() => void copyText('link', shareCopyText)}
                  >
                    {copiedKind === 'link' ? <><Check size={14} /> 已复制邀请链接</> : <><Copy size={14} /> 复制邀请链接</>}
                  </button>
                </article>

                {/* 卡片 3：邀请二维码 */}
                <article className="jx-doubao-method-card">
                  <div className="jx-doubao-method-head">
                    <h3>邀请二维码</h3>
                    <p>扫描二维码申请加入</p>
                  </div>
                  <div className="jx-doubao-method-Well jx-doubao-qr-well">
                    {inviteUrl ? (
                      <QrCodeSvg url={inviteUrl} badgeChar={badgeChar} />
                    ) : (
                      <span className="jx-muted">待生成二维码</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="jx-doubao-card-btn"
                    disabled={!inviteUrl}
                    onClick={() => downloadQrCodePng(inviteUrl, badgeChar, `邀请二维码-${orgDisplayName}.png`)}
                  >
                    <Download size={14} /> 下载二维码
                  </button>
                </article>
              </div>
            )}
          </section>
        </div>
      </div>

      {editDeptOpen && currentOrg && (
        <EditDepartmentInviteModal
          api={api}
          tenant={tenant}
          orgId={effectiveOrgId}
          organizations={sortedOrgs}
          orgTreeNodes={orgTreeNodes}
          allDeptSettings={invitesData?.departmentSettings ?? []}
          localDeptMap={localDeptMap}
          initialSetting={deptConfig}
          close={() => setEditDeptOpen(false)}
          onSaved={(nextOrgId, saved) => {
            setSelectedOrgId(nextOrgId)
            setLocalDeptMap(prev => ({ ...prev, [nextOrgId]: saved }))
            onRefresh()
          }}
          onError={onError}
        />
      )}
    </div>
  )
}

function EditDepartmentInviteModal({
  api,
  tenant,
  orgId,
  organizations,
  orgTreeNodes,
  allDeptSettings,
  localDeptMap,
  initialSetting,
  close,
  onSaved,
  onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  orgId: string
  organizations: OrganizationDirectory['organizations']
  orgTreeNodes: readonly TreeOptionNode[]
  allDeptSettings: DepartmentInvitationSettings[]
  localDeptMap: Record<string, DepartmentInvitationSettings>
  initialSetting: DepartmentInvitationSettings
  close(): void
  onSaved(orgId: string, saved: DepartmentInvitationSettings): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const deptSelectId = useId()
  const expirySelectId = useId()
  const [targetOrgId, setTargetOrgId] = useState(orgId)
  const [pickingDept, setPickingDept] = useState(false)
  const [enabled, setEnabled] = useState(initialSetting.enabled)
  const [expiresDays, setExpiresDays] = useState(String(initialSetting.expiresDays || 42))
  const [requireApproval, setRequireApproval] = useState(initialSetting.requireApproval)
  const action = useAction(onError)

  function switchTargetOrg(nextId: string) {
    if (!nextId) return
    setTargetOrgId(nextId)
    setPickingDept(false)
    const matched = localDeptMap[nextId] ?? allDeptSettings.find(d => d.organizationId === nextId)
    if (matched) {
      setEnabled(matched.enabled)
      setExpiresDays(String(matched.expiresDays || 42))
      setRequireApproval(matched.requireApproval)
    }
  }

  const targetOrg = organizations.find(o => o.id === targetOrgId) ?? organizations[0]
  const badgeChar = Array.from((targetOrg?.name ?? '企').trim())[0] ?? '企'

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!targetOrgId) return
    await action.run(async () => {
      const days = Number(expiresDays) || 42
      if (api.saveDepartmentInvitationSettings) {
        const saved = await api.saveDepartmentInvitationSettings(tenant, {
          organizationId: targetOrgId,
          enabled,
          expiresDays: days,
          requireApproval,
        })
        onSaved(targetOrgId, saved)
      } else {
        onSaved(targetOrgId, {
          ...initialSetting,
          organizationId: targetOrgId,
          enabled,
          expiresDays: days,
          requireApproval,
        })
      }
      close()
    })
  }

  return (
    <Modal
      open={active}
      title="编辑邀请设置"
      closeLabel="关闭"
      onClose={() => { if (!action.busy) close() }}
      className="jx-work-modal jx-doubao-edit-modal"
    >
      <PortalContainerProvider>
        <form className="jx-work-form jx-doubao-modal-form" onSubmit={e => void save(e)}>
          <p className="jx-doubao-modal-desc">
            设置邀请新成员加入当前部门的规则，可切换部门，完成更多部门的设置。
          </p>

          <div className="jx-field">
            <label htmlFor={deptSelectId} data-required>部门</label>
            {!pickingDept && targetOrg ? (
              <div className="jx-doubao-dept-input-box" onClick={() => setPickingDept(true)}>
                <span className="jx-doubao-dept-pill">
                  <span className="jx-doubao-dept-avatar">{badgeChar}</span>
                  <span>{targetOrg.name}</span>
                  <X size={12} aria-hidden="true" />
                </span>
                <button
                  type="button"
                  className="jx-doubao-dept-plus"
                  aria-label="切换邀请部门"
                  onClick={e => { e.stopPropagation(); setPickingDept(true) }}
                >
                  <Plus size={15} />
                </button>
              </div>
            ) : (
              <TreeSelectBox
                id={deptSelectId}
                nodes={orgTreeNodes}
                value={targetOrgId}
                change={switchTargetOrg}
                placeholder="请选择公司或部门"
              />
            )}
          </div>

          <div className="jx-field">
            <label data-required>功能开启状态</label>
            <div>
              <Switch checked={enabled} onChange={setEnabled} label="功能开启状态" />
            </div>
          </div>

          <div className="jx-field">
            <label htmlFor={expirySelectId} className="jx-label-with-help" data-required>
              <span>邀请有效期</span>
              <HelpTip label="邀请有效期" text="超过所设天数后，当前部门邀请码、邀请链接与二维码自动过期失效。" />
            </label>
            <SelectBox
              id={expirySelectId}
              value={expiresDays}
              change={val => setExpiresDays(val || '42')}
              items={EXPIRY_DAY_OPTIONS}
            />
          </div>

          <div className="jx-field">
            <label className="jx-label-with-help">
              <span>邀请审批设置</span>
              <HelpTip label="邀请审批设置" text="勾选后受邀人提交的申请将进入“申请列表”由管理员审核；取消勾选则受邀人验证邮箱后可直接入组。" />
            </label>
            <label className="jx-doubao-check-row">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={e => setRequireApproval(e.target.checked)}
              />
              <span>需要管理员审批</span>
            </label>
          </div>

          {action.error && <p role="alert">{action.error}</p>}

          <div className="jx-form-actions">
            <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
            <Button type="submit" variant="primary" disabled={action.busy}>{action.busy ? '正在保存…' : '保存'}</Button>
          </div>
        </form>
      </PortalContainerProvider>
    </Modal>
  )
}

function GlobalInviteSettingsPanel({
  api,
  tenant,
  settings,
  organizations,
  orgTreeNodes,
  editingOpen,
  setEditingOpen,
  onBack,
  onSaved,
  onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  settings: GlobalInvitationSettings
  organizations: OrganizationDirectory['organizations']
  orgTreeNodes: readonly TreeOptionNode[]
  editingOpen: boolean
  setEditingOpen(open: boolean): void
  onBack(): void
  onSaved(next: GlobalInvitationSettings): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const expiryId = useId()
  const orgPickerId = useId()
  const [enabled, setEnabled] = useState(settings.enabled)
  const [allowAll, setAllowAll] = useState(settings.allowAllMembers)
  const [scope, setScope] = useState<'own_dept' | 'specified'>(settings.nonAdminScope)
  const [specOrgId, setSpecOrgId] = useState(settings.specifiedOrgIds?.[0] ?? organizations[0]?.id ?? '')
  const [days, setDays] = useState(String(settings.nonAdminExpiresDays || 3))
  const [reqApproval, setReqApproval] = useState(settings.nonAdminRequireApproval)
  const action = useAction(onError)

  const specOrg = organizations.find(o => o.id === (settings.specifiedOrgIds?.[0] ?? '')) ?? organizations[0]
  const specChar = Array.from((specOrg?.name ?? '企').trim())[0] ?? '企'

  function openEdit() {
    setEnabled(settings.enabled)
    setAllowAll(settings.allowAllMembers)
    setScope(settings.nonAdminScope)
    setSpecOrgId(settings.specifiedOrgIds?.[0] ?? organizations[0]?.id ?? '')
    setDays(String(settings.nonAdminExpiresDays || 3))
    setReqApproval(settings.nonAdminRequireApproval)
    setEditingOpen(true)
  }

  async function submitGlobal(event: FormEvent) {
    event.preventDefault()
    await action.run(async () => {
      const payload: GlobalInvitationSettings = {
        enabled,
        allowAllMembers: allowAll,
        nonAdminScope: scope,
        specifiedOrgIds: specOrgId ? [specOrgId] : [],
        nonAdminExpiresDays: Number(days) || 3,
        nonAdminRequireApproval: reqApproval,
      }
      const saved = api.saveGlobalInvitationSettings
        ? await api.saveGlobalInvitationSettings(tenant, payload)
        : payload
      onSaved(saved)
      setEditingOpen(false)
    })
  }

  return (
    <div className="jx-doubao-invite-shell" aria-label="邀请全局设置">
      <div className="jx-doubao-breadcrumb">
        <button type="button" className="jx-doubao-crumb-link" onClick={onBack}>邀请成员</button>
        <span aria-hidden="true">›</span>
        <span>全局设置</span>
      </div>

      <header className="jx-doubao-header">
        <div className="jx-doubao-header-left">
          <button type="button" className="jx-doubao-back-btn" aria-label="返回邀请成员" onClick={onBack}>
            <ArrowLeft size={18} />
          </button>
          <h2>全局设置</h2>
        </div>
      </header>

      <div className="jx-doubao-body">
        <div className="jx-doubao-global-card">
          <div className="jx-doubao-global-top">
            <span>发送加入组织邀请的全局设置，可设置功能开启状态和允许发送邀请的角色</span>
            <Button size="sm" variant="primary" onClick={openEdit}>编辑</Button>
          </div>

          <div className="jx-doubao-global-rows">
            <div className="jx-doubao-global-item">
              <small>邀请功能</small>
              <div className="jx-tools">
                <span className={`jx-doubao-state-tag ${settings.enabled ? 'is-on' : 'is-off'}`}>
                  {settings.enabled ? '已开启' : '已关闭'}
                </span>
                <span>
                  {settings.allowAllMembers
                    ? '全员（包括管理员、非管理员）均可发送邀请'
                    : '仅管理员可发送邀请'}
                </span>
              </div>
            </div>

            <div className="jx-doubao-global-item">
              <small>非管理员可邀请范围</small>
              <div className="jx-tools">
                <span>{settings.nonAdminScope === 'specified' ? '指定部门' : '本部门及下级部门'}</span>
                {specOrg && (
                  <span className="jx-doubao-dept-pill is-static">
                    <span className="jx-doubao-dept-avatar">{specChar}</span>
                    <span>{specOrg.name}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="jx-doubao-global-item">
              <small className="jx-label-with-help">
                <span>非管理员邀请有效期</span>
                <HelpTip label="非管理员邀请有效期" text="普通成员生成邀请链接时的默认有效时长上限。" />
              </small>
              <div>{settings.nonAdminExpiresDays} 天后过期</div>
            </div>

            <div className="jx-doubao-global-item">
              <small className="jx-label-with-help">
                <span>非管理员邀请审批设置</span>
                <HelpTip label="非管理员邀请审批设置" text="控制普通成员发出的邀请是否必须经过企业管理员审批。" />
              </small>
              <div>{settings.nonAdminRequireApproval ? '需要管理员审批' : '不需要管理员审批'}</div>
            </div>
          </div>
        </div>
      </div>

      {editingOpen && (
        <Modal
          open={active}
          title="编辑全局邀请设置"
          closeLabel="关闭"
          onClose={() => { if (!action.busy) setEditingOpen(false) }}
          className="jx-work-modal jx-doubao-edit-modal"
        >
          <PortalContainerProvider>
            <form className="jx-work-form jx-doubao-modal-form" onSubmit={e => void submitGlobal(e)}>
              <div className="jx-field">
                <label data-required>开启组织邀请功能</label>
                <div><Switch checked={enabled} onChange={setEnabled} label="开启组织邀请功能" /></div>
              </div>

              <div className="jx-field">
                <label>允许发送邀请的角色</label>
                <label className="jx-doubao-check-row">
                  <input type="checkbox" checked={allowAll} onChange={e => setAllowAll(e.target.checked)} />
                  <span>允许全员（包括管理员与普通成员）发送邀请</span>
                </label>
              </div>

              <div className="jx-field">
                <label>非管理员可邀请范围</label>
                <SelectBox
                  value={scope}
                  change={val => setScope((val || 'own_dept') as 'own_dept' | 'specified')}
                  items={[
                    { id: 'own_dept', name: '本部门及下级部门' },
                    { id: 'specified', name: '指定部门' },
                  ]}
                />
              </div>

              {scope === 'specified' && (
                <div className="jx-field">
                  <label htmlFor={orgPickerId}>指定部门</label>
                  <TreeSelectBox
                    id={orgPickerId}
                    nodes={orgTreeNodes}
                    value={specOrgId}
                    change={setSpecOrgId}
                    placeholder="请选择部门"
                  />
                </div>
              )}

              <div className="jx-field">
                <label htmlFor={expiryId}>非管理员邀请有效期</label>
                <SelectBox
                  id={expiryId}
                  value={days}
                  change={val => setDays(val || '3')}
                  items={EXPIRY_DAY_OPTIONS}
                />
              </div>

              <div className="jx-field">
                <label>非管理员邀请审批设置</label>
                <label className="jx-doubao-check-row">
                  <input type="checkbox" checked={reqApproval} onChange={e => setReqApproval(e.target.checked)} />
                  <span>需要管理员审批</span>
                </label>
              </div>

              {action.error && <p role="alert">{action.error}</p>}

              <div className="jx-form-actions">
                <Button type="button" variant="outline" disabled={action.busy} onClick={() => setEditingOpen(false)}>取消</Button>
                <Button type="submit" variant="primary" disabled={action.busy}>{action.busy ? '正在保存…' : '保存'}</Button>
              </div>
            </form>
          </PortalContainerProvider>
        </Modal>
      )}
    </div>
  )
}

function InviteApplicationsPanel({
  api,
  tenant,
  currentUserName,
  applications,
  directory,
  roles,
  reloading,
  onBack,
  onRefresh,
  onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  currentUserName?: string | null
  applications: JoinApplication[]
  directory: OrganizationDirectory
  roles: Role[]
  reloading: boolean
  onBack(): void
  onRefresh(): void
  onError(error: unknown): void
}) {
  const statusId = useId()
  const feed = useNotifications()
  const action = useAction(onError)
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState<'pending_approval' | 'approved' | 'rejected' | 'all'>('pending_approval')
  const [onlyMine, setOnlyMine] = useState(false)
  const [approveTarget, setApproveTarget] = useState<JoinApplication | null>(null)
  const [rejectTarget, setRejectTarget] = useState<JoinApplication | null>(null)
  const [approveOrg, setApproveOrg] = useState('')
  const [approvePos, setApprovePos] = useState('')
  const [approveRole, setApproveRole] = useState('')

  const kw = keyword.trim().toLocaleLowerCase()
  const filtered = applications.filter(app => {
    if (statusFilter !== 'all' && app.status !== statusFilter) return false
    if (onlyMine && currentUserName && app.createdBy && app.createdBy !== currentUserName) return false
    if (kw) {
      const hay = `${app.displayName} ${app.email} ${app.organizationName ?? ''} ${app.remark ?? ''}`.toLocaleLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })

  function openApprove(app: JoinApplication) {
    setApproveTarget(app)
    setApproveOrg(app.organizationId)
    setApprovePos(app.positionId ?? '')
    setApproveRole(app.roleId ?? '')
  }

  return (
    <div className="jx-doubao-invite-shell" aria-label="入组申请列表">
      <div className="jx-doubao-breadcrumb">
        <button type="button" className="jx-doubao-crumb-link" onClick={onBack}>邀请成员</button>
        <span aria-hidden="true">›</span>
        <span>申请列表</span>
      </div>

      <header className="jx-doubao-header">
        <div className="jx-doubao-header-left">
          <button type="button" className="jx-doubao-back-btn" aria-label="返回邀请成员" onClick={onBack}>
            <ArrowLeft size={18} />
          </button>
          <h2>申请列表</h2>
        </div>
      </header>

      <TableScope>
        <div className="jx-doubao-apps-toolbar">
          <div className="jx-doubao-apps-filters">
            <label className="jx-appcenter-search-pill jx-doubao-apps-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                aria-label="搜索申请人"
                value={keyword}
                onChange={e => setKeyword(e.target.value)}
                placeholder="请输入姓名、邮箱或手机号码"
              />
            </label>

            <div className="jx-inline-select-field">
              <label htmlFor={statusId}>申请状态：</label>
              <SelectBox
                id={statusId}
                compact
                value={statusFilter}
                change={val => setStatusFilter((val || 'pending_approval') as typeof statusFilter)}
                items={[
                  { id: 'pending_approval', name: '待审批' },
                  { id: 'approved', name: '已通过' },
                  { id: 'rejected', name: '已驳回' },
                  { id: 'all', name: '全部状态' },
                ]}
              />
            </div>

            <label className="jx-doubao-mine-pill">
              <input type="checkbox" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
              <span>仅展示我邀请的人</span>
            </label>
          </div>

          <TableSettings label="刷新申请列表" loading={reloading} onRefresh={onRefresh} />
        </div>

        {action.error && <p className="jx-work-status" role="alert">{action.error}</p>}

        <div className="jx-doubao-apps-table-pad">
          <Table
            label="申请列表"
            loading={reloading}
            columns={['申请人', '邮箱 / 手机号码', '部门', '邀请人', '状态', '审批人', '操作']}
            rows={filtered.map(app => ({
              id: app.id,
              cells: [
                <div>
                  <strong>{app.displayName}</strong>
                  {app.remark && <small>{app.remark}</small>}
                </div>,
                app.email,
                app.organizationName || '—',
                app.createdBy || '企业管理员',
                <Badge tone={app.status === 'pending_approval' ? 'amber' : app.status === 'approved' ? 'green' : 'red'}>
                  {statusLabels[app.status]}
                </Badge>,
                app.reviewedBy || '—',
                app.status === 'pending_approval' ? (
                  <div className="jx-tools">
                    <button type="button" className="jx-table-link" onClick={() => openApprove(app)}>通过</button>
                    <button type="button" className="jx-remove-link" onClick={() => setRejectTarget(app)}>驳回</button>
                  </div>
                ) : (
                  <span className="jx-muted">{formatDate(app.reviewedAt)}</span>
                ),
              ],
            }))}
          />
        </div>
      </TableScope>

      {approveTarget && (
        <WorkbenchForm
          title={`审批通过 · ${approveTarget.displayName}`}
          close={() => setApproveTarget(null)}
          onError={onError}
          submitLabel="确认通过"
          submit={async form => {
            await required(api.approveApplication)(tenant, approveTarget.id, {
              organizationId: approveOrg,
              positionId: approvePos || null,
              roleId: approveRole || null,
              reviewNote: field(form, 'note') || undefined,
            })
            onRefresh()
            void feed?.refresh()
          }}
        >
          <div className="jx-h-form">
            <PositionPicker
              mandatory
              directory={directory}
              org={approveOrg}
              position={approvePos}
              setOrg={setApproveOrg}
              setPosition={setApprovePos}
            />
            <SelectField label="预设角色" items={roles} value={approveRole} change={setApproveRole} empty="不指定" />
            <label><span className="jx-h-label">审批备注</span><input name="note" placeholder="选填" /></label>
          </div>
        </WorkbenchForm>
      )}

      {rejectTarget && (
        <WorkbenchForm
          title={`驳回申请 · ${rejectTarget.displayName}`}
          close={() => setRejectTarget(null)}
          onError={onError}
          submitLabel="确认驳回"
          submit={async form => {
            await required(api.rejectApplication)(tenant, rejectTarget.id, {
              reviewNote: field(form, 'note') || undefined,
            })
            onRefresh()
            void feed?.refresh()
          }}
        >
          <label>驳回原因<textarea name="note" placeholder="选填，说明驳回原因" /></label>
        </WorkbenchForm>
      )}
    </div>
  )
}
