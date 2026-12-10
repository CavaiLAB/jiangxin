import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { FileX2, RefreshCw } from 'lucide-react'
import type { Member, MemberQuery, OperationsApi, OrganizationDirectory } from '../api'
import { Badge, field, genderLabels, PagingBar, ReadStatus, required, SelectField, Table, useRead, WorkbenchForm } from './workbench'

const pageSize = 50
const memberStatusText: Record<Member['status'], string> = { active: '启用', locked: '锁定', disabled: '禁用' }

export interface ExternalMemberSearch { q: string; status: MemberQuery['status'] }
export interface NodeBindingContext { orgId?: string; orgName?: string; positionId?: string; positionName?: string; allowDuty?: boolean }

export function MemberTable({ api, tenant, filter, onError, tools, externalSearch, nodeContext, onChanged }: {
  api: Partial<OperationsApi>
  tenant: string
  directory?: OrganizationDirectory
  filter: MemberQuery
  onError(error: unknown): void
  tools?: ReactNode
  externalSearch?: ExternalMemberSearch
  nodeContext?: NodeBindingContext
  onChanged?(): void
}) {
  const [offset, setOffset] = useState(0)
  const [selection, setSelection] = useState<string[]>([])
  const [unbindingIds, setUnbindingIds] = useState<string[] | null>(null)
  const [leader, setLeader] = useState<Member | null>(null)

  useEffect(() => {
    setOffset(0)
    setSelection([])
  }, [externalSearch?.q, externalSearch?.status])

  const memberQuery = { ...filter, q: externalSearch?.q ?? '', status: externalSearch?.status ?? '', offset, limit: pageSize }
  const result = useRead(JSON.stringify([tenant, memberQuery]), signal => api.members?.(tenant, memberQuery, signal), onError)
  const items = result.data?.items ?? []
  const selected = selection.filter(id => items.some(item => item.membershipId === id))
  const move = (nextOffset: number) => { setOffset(nextOffset); setSelection([]) }
  const allSelected = items.length > 0 && selected.length === items.length
  const targetScopeLabel = nodeContext?.positionName ? `岗位「${nodeContext.positionName}」` : nodeContext?.orgName ? `组织「${nodeContext.orgName}」` : '当前节点'

  return <>
    <div className="jx-work-toolbar jx-table-action-bar">
      <div className="jx-tools">
        {tools}
        <button type="button" className="jx-remove-link" disabled={!selected.length}
          onClick={() => setUnbindingIds(selected)}>
          <FileX2 size={14} aria-hidden />移除
        </button>
        {selected.length > 0 && <span className="jx-muted">已选 {selected.length} 人</span>}
      </div>
      <div className="jx-tools">
        <Button size="sm" variant="ghost" aria-label="刷新列表" title="刷新列表" onClick={result.refresh} icon={<RefreshCw size={14} />} />
      </div>
    </div>
    <ReadStatus state={result} />
    <Table label="用户列表" columns={[
      <input type="checkbox" aria-label="全选本页用户" checked={allSelected} disabled={!items.length} onChange={e => setSelection(e.target.checked ? items.map(m => m.membershipId) : [])} />,
      '序号', '账号', '姓名', '性别', '手机', '所属岗位', '状态', '操作',
    ]} rows={items.map((member, index) => {
      const isDuty = Boolean(member.isDutyUser ?? member.isLeader)
      const dutyDisabled = (!member.primaryOrgId && !nodeContext?.orgId) || nodeContext?.allowDuty === false
      const posDisplay = member.positionFullNames?.length
        ? member.positionFullNames.join(' ; ')
        : [member.primaryOrgName, member.primaryPositionName || nodeContext?.positionName].filter(Boolean).join('/') || '—'
      return {
        id: member.membershipId,
        cells: [
          <input type="checkbox" aria-label={'选择 ' + member.displayName} checked={selected.includes(member.membershipId)}
            onChange={e => setSelection(e.target.checked ? [...selected, member.membershipId] : selected.filter(id => id !== member.membershipId))} />,
          offset + index + 1,
          <>{member.account}{member.email && <small>{member.email}</small>}</>,
          <div className="jx-tools"><span>{member.displayName}</span>{isDuty && <Badge>责任人</Badge>}</div>,
          member.gender ? (genderLabels[member.gender] ?? '—') : '—',
          member.phone || '—',
          <>{posDisplay}{member.secondaryOrgNames.length > 0 && <small>兼：{member.secondaryOrgNames.join('、')}</small>}</>,
          <Badge tone={member.status === 'active' ? 'green' : member.status === 'locked' ? 'amber' : 'red'}>{memberStatusText[member.status]}</Badge>,
          <button type="button" className="jx-table-link"
            title={nodeContext?.allowDuty === false ? '仅责任岗位可设置责任人' : undefined}
            disabled={dutyDisabled}
            onClick={() => setLeader(member)}>
            {isDuty ? '取消责任人' : '设为责任人'}
          </button>,
        ],
      }
    })} />
    <PagingBar total={result.data?.total ?? 0} offset={offset} limit={pageSize} change={move} />

    {unbindingIds && <WorkbenchForm title="移除节点成员" close={() => setUnbindingIds(null)} onError={onError}
      submitLabel="移除" submit={async () => {
        let handled = false
        if (api.batchMembers) {
          try {
            await api.batchMembers(tenant, {
              action: 'unbind_node',
              membershipIds: unbindingIds,
              organizationId: nodeContext?.orgId,
              positionId: nodeContext?.positionId,
            })
            handled = true
          } catch (err) {
            if (!(err instanceof Error && 'status' in err && (err as { status?: number }).status === 400 && api.assignMember)) throw err
          }
        }
        if (!handled) {
          for (const id of unbindingIds) {
            const target = items.find(m => m.membershipId === id)
            await required(api.assignMember)(tenant, id, {
              primaryOrgId: nodeContext?.positionId ? (target?.primaryOrgId ?? null) : null,
              primaryPositionId: null,
            })
          }
        }
        if (unbindingIds.length >= items.length && offset > 0) move(offset - pageSize)
        else { setSelection([]); result.refresh() }
        onChanged?.()
      }}>
      <p>此操作将从{targetScopeLabel}中移除选中的 {unbindingIds.length} 名用户（不会停用或删除用户账号），是否继续？</p>
    </WorkbenchForm>}

    {leader && (() => {
      const isDuty = Boolean(leader.isDutyUser ?? leader.isLeader)
      return <WorkbenchForm title={isDuty ? '取消责任人' : '设为责任人'} close={() => setLeader(null)} onError={onError}
        submit={async () => {
          if (nodeContext?.positionId && api.setPositionDutyUser) {
            await api.setPositionDutyUser(tenant, nodeContext.positionId, isDuty ? null : leader.membershipId)
          } else {
            await required(api.assignMember)(tenant, leader.membershipId, {
              primaryOrgId: leader.primaryOrgId ?? nodeContext?.orgId ?? null,
              primaryPositionId: leader.primaryPositionId ?? nodeContext?.positionId ?? null,
              isLeader: !isDuty,
            })
          }
          result.refresh()
          onChanged?.()
        }}>
        <p>确定{isDuty ? '取消' : '将'}「{leader.displayName}」{isDuty ? '的责任人身份' : `设为「${nodeContext?.positionName || leader.primaryOrgName || nodeContext?.orgName || ''}」责任人`}？</p>
      </WorkbenchForm>
    })()}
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
