import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { FileX2, RefreshCw } from 'lucide-react'
import type { Member, MemberBatch, MemberQuery, OperationsApi, OrganizationDirectory } from '../api'
import { Badge, field, PagingBar, ReadStatus, required, SelectField, statusLabels, Table, useRead, WorkbenchForm } from './workbench'

const actions = {
  assign_position: '调整岗位', enable: '启用', disable: '禁用', lock: '锁定', unlock: '解锁', unbind_node: '移除', bind_node: '加入节点', remove: '移除',
} satisfies Record<MemberBatch['action'], string>
const pageSize = 50
const memberStatusText: Record<Member['status'], string> = { active: '启用', locked: '锁定', disabled: '禁用' }

export interface ExternalMemberSearch { q: string; status: MemberQuery['status'] }
export interface NodeBindingContext { orgId?: string; orgName?: string; positionId?: string; positionName?: string }

export function MemberTable({ api, tenant, directory, filter, onError, tools, afterFilters, management = false, externalSearch, nodeContext }: {
  api: Partial<OperationsApi>; tenant: string; directory: OrganizationDirectory; filter: MemberQuery
  onError(error: unknown): void; tools?: ReactNode; afterFilters?: ReactNode; management?: boolean
  externalSearch?: ExternalMemberSearch; nodeContext?: NodeBindingContext
}) {
  const [query, setQuery] = useState<{ q: string; status: MemberQuery['status']; offset: number }>({ q: '', status: '', offset: 0 })
  const [selection, setSelection] = useState<string[]>([])
  const [operation, setOperation] = useState<{ action: MemberBatch['action']; ids: string[] } | null>(null)
  const [leader, setLeader] = useState<Member | null>(null)
  const effectiveQ = externalSearch ? externalSearch.q : query.q
  const effectiveStatus = externalSearch ? externalSearch.status : query.status
  useEffect(() => {
    if (externalSearch) { setQuery(previous => ({ ...previous, offset: 0 })); setSelection([]) }
  }, [externalSearch?.q, externalSearch?.status])
  const memberQuery = { ...filter, q: effectiveQ, status: effectiveStatus, offset: query.offset, limit: pageSize }
  const result = useRead(JSON.stringify([tenant, memberQuery]), signal => api.members?.(tenant, memberQuery, signal), onError)
  const items = result.data?.items ?? []
  const selected = selection.filter(id => items.some(item => item.membershipId === id))
  const move = (offset: number) => { setQuery(previous => ({ ...previous, offset })); setSelection([]) }
  const allSelected = items.length > 0 && selected.length === items.length
  const managementActions: MemberBatch['action'][] = ['assign_position', 'enable', 'disable', 'lock', 'unlock', 'remove']
  const actionButtons = (ids: string[], batch: boolean) => managementActions.map(action => <Button key={action} size="sm" variant="ghost" disabled={!ids.length}
    onClick={() => setOperation({ action, ids })}>{action === 'remove' && batch ? '移除所选' : actions[action]}</Button>)
  const targetScopeLabel = nodeContext?.positionName ? `岗位「${nodeContext.positionName}」` : nodeContext?.orgName ? `组织「${nodeContext.orgName}」` : '当前节点'

  return <>
    {!externalSearch && <form className="jx-work-toolbar jx-search-header" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      setSelection([])
      setQuery({ q: field(data, 'q'), status: field(data, 'status') as MemberQuery['status'], offset: 0 })
    }} onReset={() => { setSelection([]); setQuery({ q: '', status: '', offset: 0 }) }}>
      <label>关键词<input name="q" placeholder="账号、姓名或邮箱" /></label>
      <label>状态<select name="status"><option value="">全部</option><option value="active">正常</option><option value="disabled">已禁用</option><option value="locked">已锁定</option></select></label>
      <Button type="submit" variant="primary" size="sm">查询</Button><Button type="reset" size="sm" variant="outline">重置</Button>
    </form>}
    {afterFilters}
    <div className="jx-work-toolbar jx-table-action-bar">
      <div className="jx-tools">
        {tools}
        {management
          ? actionButtons(selected, true)
          : <button type="button" className="jx-remove-link" disabled={!selected.length}
              onClick={() => setOperation({ action: 'unbind_node', ids: selected })}>
              <FileX2 size={14} aria-hidden />移除
            </button>}
        {selected.length > 0 && <span className="jx-muted">已选 {selected.length} 人</span>}
      </div>
      <div className="jx-tools">
        <Button size="sm" variant="ghost" aria-label="刷新列表" title="刷新列表" onClick={result.refresh} icon={<RefreshCw size={14} />}>
          {management ? '刷新列表' : undefined}
        </Button>
      </div>
    </div>
    <ReadStatus state={result} />
    <Table label="用户列表" columns={management ? [
      <input type="checkbox" aria-label="全选本页用户" checked={allSelected} disabled={!items.length} onChange={e => setSelection(e.target.checked ? items.map(m => m.membershipId) : [])} />,
      '用户', '账号 / 邮箱', '主组织', '主岗位', '角色', '状态', '操作',
    ] : [
      <input type="checkbox" aria-label="全选本页用户" checked={allSelected} disabled={!items.length} onChange={e => setSelection(e.target.checked ? items.map(m => m.membershipId) : [])} />,
      '序号', '账号', '姓名', '所属组织', '岗位', '状态', '操作',
    ]} rows={items.map((member, index) => ({
      id: member.membershipId,
      cells: management ? [
        <input type="checkbox" aria-label={'选择 ' + member.displayName} checked={selected.includes(member.membershipId)}
          onChange={e => setSelection(e.target.checked ? [...selected, member.membershipId] : selected.filter(id => id !== member.membershipId))} />,
        <>{member.displayName}{member.isLeader && <> <Badge tone="amber">负责人</Badge></>}</>,
        <>{member.account}<small>{member.email || member.phone || '—'}</small></>,
        <>{member.primaryOrgName || '—'}{member.secondaryOrgNames.length > 0 && <small>{member.secondaryOrgNames.join('、')}</small>}</>,
        member.primaryPositionName || '—', member.roleNames.join('、') || '—', <Badge tone={member.status === 'active' ? 'green' : 'neutral'}>{statusLabels[member.status]}</Badge>,
        <div className="jx-tools">{actionButtons([member.membershipId], false)}</div>,
      ] : [
        <input type="checkbox" aria-label={'选择 ' + member.displayName} checked={selected.includes(member.membershipId)}
          onChange={e => setSelection(e.target.checked ? [...selected, member.membershipId] : selected.filter(id => id !== member.membershipId))} />,
        query.offset + index + 1,
        <>{member.account}{member.email && <small>{member.email}</small>}</>,
        <div className="jx-tools"><span>{member.displayName}</span>{member.isLeader && <Badge>责任人</Badge>}</div>,
        <>{member.primaryOrgName || '—'}{member.secondaryOrgNames.length > 0 && <small>兼：{member.secondaryOrgNames.join('、')}</small>}</>,
        member.primaryPositionName || nodeContext?.positionName || '—',
        <Badge tone={member.status === 'active' ? 'green' : member.status === 'locked' ? 'amber' : 'red'}>{memberStatusText[member.status]}</Badge>,
        <button type="button" className="jx-table-link" disabled={!member.primaryOrgId && !nodeContext?.orgId} onClick={() => setLeader(member)}>
          {member.isLeader ? '取消责任人' : '设为责任人'}
        </button>,
      ],
    }))} />
    <PagingBar total={result.data?.total ?? 0} offset={query.offset} limit={pageSize} change={move} />
    {operation && <WorkbenchForm title={operation.action === 'unbind_node' ? '移除节点成员' : actions[operation.action] + '用户'} close={() => setOperation(null)} onError={onError}
      submitLabel={actions[operation.action]} submit={async data => {
        if (operation.action === 'unbind_node') {
          let handled = false
          if (api.batchMembers) {
            try {
              await api.batchMembers(tenant, {
                action: 'unbind_node', membershipIds: operation.ids,
                organizationId: nodeContext?.orgId, positionId: nodeContext?.positionId,
              })
              handled = true
            } catch (err) {
              if (!(err instanceof Error && 'status' in err && (err as { status?: number }).status === 400 && api.assignMember)) throw err
            }
          }
          if (!handled) {
            for (const id of operation.ids) {
              const target = items.find(m => m.membershipId === id)
              await required(api.assignMember)(tenant, id, {
                primaryOrgId: nodeContext?.positionId ? (target?.primaryOrgId ?? null) : null,
                primaryPositionId: null,
              })
            }
          }
          if (operation.ids.length >= items.length && query.offset > 0) move(query.offset - pageSize)
          else { setSelection([]); result.refresh() }
          return
        }
        const organizationId = field(data, 'organizationId') || undefined
        const positionId = field(data, 'positionId') || undefined
        const reason = field(data, 'reason') || undefined
        const assignment = operation.action === 'assign_position' ? { organizationId, positionId } : {}
        await required(api.batchMembers)(tenant, { action: operation.action, membershipIds: operation.ids, reason, ...assignment })
        if (operation.action === 'remove' && operation.ids.length >= items.length && query.offset > 0) move(query.offset - pageSize)
        else { setSelection([]); result.refresh() }
      }}>
      {operation.action === 'unbind_node'
        ? <p>此操作将从{targetScopeLabel}中移除选中的 {operation.ids.length} 名用户（不会停用或删除用户账号），是否继续？</p>
        : <>
            <p>将处理 {operation.ids.length} 名用户。</p>
            {operation.action === 'assign_position' && <AssignmentFields directory={directory} orgId={filter.orgId} positionId={filter.positionId} />}
            <label>原因<textarea name="reason" /></label>
          </>}
    </WorkbenchForm>}
    {leader && <WorkbenchForm title={leader.isLeader ? '取消责任人' : '设为责任人'} close={() => setLeader(null)} onError={onError}
      submit={async () => {
        await required(api.assignMember)(tenant, leader.membershipId, {
          primaryOrgId: leader.primaryOrgId ?? nodeContext?.orgId ?? null,
          primaryPositionId: leader.primaryPositionId ?? nodeContext?.positionId ?? null,
          isLeader: !leader.isLeader,
        })
        result.refresh()
      }}>
      <p>确定{leader.isLeader ? '取消' : '将'}「{leader.displayName}」{leader.isLeader ? '的部门责任人身份' : `设为「${leader.primaryOrgName || nodeContext?.orgName || ''}」责任人`}？</p>
    </WorkbenchForm>}
  </>
}

export function AssignmentFields({ directory, orgId, positionId }: { directory: OrganizationDirectory; orgId?: string; positionId?: string }) {
  const [org, setOrg] = useState(orgId ?? '')
  const [position, setPosition] = useState(positionId ?? '')
  return <>
    <label>归属组织<select name="organizationId" required value={org} onChange={e => { setOrg(e.target.value); setPosition('') }}>
      <option value="">请选择组织</option>{directory.organizations.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
    </select></label>
    <label>主岗位<select name="positionId" value={position} onChange={e => setPosition(e.target.value)}>
      <option value="">不指定</option>{directory.positions.filter(item => item.organizationId === org).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
    </select></label>
  </>
}

export function PositionPicker({ directory, org, position, setOrg, setPosition, mandatory }: {
  directory: OrganizationDirectory; org: string; position: string
  setOrg(id: string): void; setPosition(id: string): void; mandatory?: boolean
}) {
  return <>
    <SelectField label="归属组织" items={directory.organizations} value={org} change={id => { setOrg(id); setPosition('') }} empty="请选择组织" required={mandatory} />
    <SelectField label="主岗位" items={directory.positions.filter(item => item.organizationId === org)} value={position} change={setPosition} empty="不指定" />
  </>
}
