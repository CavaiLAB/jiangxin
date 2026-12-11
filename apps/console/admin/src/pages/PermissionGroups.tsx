import { useContext, useState } from 'react'
import { Button, Menu, Modal, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import {
  Building2, Copy, IdCard, Lock, MoreHorizontal, Plus, RefreshCw,
  ShieldCheck, Trash2, UsersRound, X,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  EnterpriseSpace, GrantSet, OperationsApi, Organization, OrganizationDirectory,
  PermissionGroup, PermissionGroupTarget, Position, Role,
} from '../api'
import { AuthorizeMatrixPanel } from './authorize-matrix'
import {
  Badge, EmptyBox, field, formatDate, ReadStatus, renderRequiredLabel,
  required, Segments, SpacePicker, Table, TableScope, TableSettings, useAction, useRead, useSpace,
  WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const emptyDir: OrganizationDirectory = { organizations: [], positions: [], groups: [] }

export function PermissionGroups({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  return <Workspace title="权限集合">
    <ReadStatus state={spaces} />
    {tenant ? (
      <PermissionGroupsWorkbench
        key={tenant}
        tenant={tenant}
        spaces={items}
        locked={locked}
        selectSpace={select}
        api={api}
        onError={onAccessError}
      />
    ) : !spaces.pending && <EmptyBox label="暂无企业空间" />}
  </Workspace>
}

function PermissionGroupsWorkbench({ tenant, spaces, locked, selectSpace, api, onError }: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  onError(error: unknown): void
}) {
  const [keyword, setKeyword] = useState('')
  const [editor, setEditor] = useState<PermissionGroup | 'new' | null>(null)
  const [configGroup, setConfigGroup] = useState<PermissionGroup | null>(null)
  const [targetGroup, setTargetGroup] = useState<PermissionGroup | null>(null)
  const [copying, setCopying] = useState<PermissionGroup | null>(null)
  const [deleting, setDeleting] = useState<PermissionGroup | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)

  const groupsState = useRead(`perm-groups:${tenant}:${keyword}`, signal => api.permissionGroups?.(tenant, keyword || undefined, signal), onError)
  const directory = useRead(targetGroup ? `pg-dir:${tenant}` : '', signal => api.organizationDirectory?.(tenant, signal), onError)
  const rbac = useRead(targetGroup ? `pg-rbac:${tenant}` : '', signal => api.rbac?.(tenant, signal), onError)

  const items = groupsState.data?.items ?? []

  return <>
    <form className="jx-work-toolbar jx-search-header" onSubmit={e => {
      e.preventDefault()
      setKeyword(field(new FormData(e.currentTarget), 'q'))
    }} onReset={() => setKeyword('')}>
      <label>关键词<input name="q" placeholder="搜索权限集合名称或编码" /></label>
      {(!locked || spaces.length > 1) && (
        <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
      )}
      <Button type="submit" variant="primary" size="sm">查询</Button>
      <Button type="reset" size="sm" variant="outline">重置</Button>
    </form>

    <TableScope>
    <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
      <div className="jx-tools">
        <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setEditor('new')}>新建</Button>
      </div>
      <div className="jx-tools">
        <TableSettings label="刷新权限集合" loading={groupsState.reloading} onRefresh={groupsState.refresh} />
      </div>
    </div>

    <ReadStatus state={groupsState} />
    <Table label="权限集合列表" loading={groupsState.reloading} columns={[
      '序号', '权限集合名称', '权限集合编码', '已授权对象', '说明', '创建时间', '排序', '操作',
    ]} rows={items.map((group, idx) => {
      const moreEntries: MenuEntry[] = [
        { id: 'targets', label: '授权', icon: <UsersRound size={14} /> },
        { id: 'copy', label: '复制', icon: <Copy size={14} /> },
        { id: 'delete', label: '删除', icon: <Trash2 size={14} />, danger: true },
      ]
      return {
        id: group.id,
        cells: [
          idx + 1,
          <strong>{group.name}</strong>,
          <code>{group.code}</code>,
          group.members.length > 0 ? (
            <div className="jx-tools">
              {group.members.slice(0, 3).map(m => (
                <Badge key={`${m.targetType}:${m.targetId}`} tone={m.targetType === 'role' ? 'blue' : m.targetType === 'position' ? 'green' : 'neutral'}>
                  {m.targetName}
                </Badge>
              ))}
              {group.members.length > 3 && <Badge tone="neutral">+{group.members.length - 3}</Badge>}
            </div>
          ) : '—',
          group.description || '—',
          formatDate(group.createdAt),
          group.sortOrder,
          <div className="jx-tools">
            <button type="button" className="jx-table-link" onClick={() => setEditor(group)}>编辑</button>
            <button type="button" className="jx-table-link" onClick={() => setConfigGroup(group)}>
              <Lock size={12} aria-hidden />配置权限
            </button>
            <Menu
              open={openMenuId === group.id}
              portal
              align="end"
              anchor={
                <button type="button" className="jx-table-link" aria-label={'更多操作 ' + group.name}
                  aria-haspopup="menu" aria-expanded={openMenuId === group.id}
                  onClick={() => setOpenMenuId(cur => cur === group.id ? null : group.id)}>
                  更多 <MoreHorizontal size={13} />
                </button>
              }
              items={moreEntries}
              onSelect={id => {
                setOpenMenuId(null)
                if (id === 'targets') setTargetGroup(group)
                if (id === 'copy') setCopying(group)
                if (id === 'delete') setDeleting(group)
              }}
              onClose={() => setOpenMenuId(null)}
            />
          </div>,
        ],
      }
    })} />
    </TableScope>

    {editor && (
      <WorkbenchForm title={editor === 'new' ? '新建权限集合' : '编辑权限集合'} close={() => setEditor(null)} onError={onError} submit={async form => {
        const current = editor === 'new' ? undefined : editor
        await required(api.savePermissionGroup)(tenant, {
          name: field(form, 'name'),
          code: field(form, 'code'),
          sortOrder: Number(field(form, 'sortOrder') || '0'),
          description: field(form, 'description'),
        }, current?.id)
        groupsState.refresh()
      }}>
        <div className="jx-h-form">
          <label><span className="jx-h-label">{renderRequiredLabel('权限集合名称 *')}</span><input name="name" defaultValue={editor === 'new' ? '' : editor.name} required placeholder="请输入权限集合名称" /></label>
          <label><span className="jx-h-label">权限集合编码</span><input name="code" defaultValue={editor === 'new' ? '' : editor.code} placeholder="选填，留空自动生成" /></label>
          <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(editor === 'new' ? 0 : editor.sortOrder)} /></label>
          <label><span className="jx-h-label">说明</span><textarea name="description" defaultValue={editor === 'new' ? '' : editor.description} placeholder="选填，描述该权限模板包含的业务能力" /></label>
        </div>
      </WorkbenchForm>
    )}

    {configGroup && (
      <PermissionGroupAuthorizeDrawer
        api={api}
        tenant={tenant}
        group={configGroup}
        close={() => setConfigGroup(null)}
        onError={onError}
      />
    )}

    {targetGroup && (
      <PermissionGroupTargetModal
        api={api}
        tenant={tenant}
        group={targetGroup}
        organizations={(directory.data ?? emptyDir).organizations}
        positions={(directory.data ?? emptyDir).positions}
        roles={rbac.data?.roles ?? []}
        close={() => setTargetGroup(null)}
        saved={() => groupsState.refresh()}
        onError={onError}
      />
    )}

    {copying && (
      <WorkbenchForm title="复制权限集合" close={() => setCopying(null)} onError={onError} submitLabel="确定复制" submit={async () => {
        await required(api.copyPermissionGroup)(tenant, copying.id)
        groupsState.refresh()
      }}>
        <p>您确定要复制权限集合「{copying.name}」吗？（将完整复制五维权限配置明细）</p>
      </WorkbenchForm>
    )}

    {deleting && (
      <WorkbenchForm title="删除权限集合" close={() => setDeleting(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deletePermissionGroup)(tenant, deleting.id)
        groupsState.refresh()
      }}>
        <p>确认删除权限集合「{deleting.name}」？</p>
      </WorkbenchForm>
    )}
  </>
}

function PermissionGroupAuthorizeDrawer({ api, tenant, group, close, onError }: {
  api: Partial<OperationsApi>
  tenant: string
  group: PermissionGroup
  close(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [notice, setNotice] = useState('')
  const action = useAction(onError)
  const overview = useRead(
    `pg-auth:${tenant}:${group.id}`,
    signal => api.subjectAuthorize?.(tenant, 'permissionGroup', group.id, signal),
    onError,
  )

  function handleSave(draft: GrantSet) {
    setNotice('')
    void action.run(async () => {
      const res = await required(api.saveSubjectAuthorize)(tenant, 'permissionGroup', group.id, draft)
      setNotice(res.message || '权限集合明细已保存。')
      overview.refresh()
    })
  }

  return <Drawer open={active} title={`${group.name}的权限`} onClose={() => { if (!action.busy) close() }} closeLabel="关闭权限配置抽屉" width="min(960px, 96vw)">
    <ReadStatus state={overview} />
    {overview.data && (
      <AuthorizeMatrixPanel
        subjectLabel={`权限集合 · ${group.name}`}
        applications={overview.data.applications}
        menus={overview.data.menus}
        agentServices={overview.data.agentServices}
        grant={overview.data.grant}
        ceiling={overview.data.ceiling}
        busy={action.busy}
        error={action.error}
        notice={notice}
        onSave={handleSave}
      />
    )}
  </Drawer>
}

function PermissionGroupTargetModal({
  api, tenant, group, organizations, positions, roles, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  group: PermissionGroup
  organizations: Organization[]
  positions: Position[]
  roles: Role[]
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [tab, setTab] = useState<'org' | 'position' | 'role'>('org')
  const [keyword, setKeyword] = useState('')
  const [selected, setSelected] = useState<PermissionGroupTarget[]>(() => group.members)
  const action = useAction(onError)

  const candidates: PermissionGroupTarget[] = (
    tab === 'org'
      ? organizations.map(o => ({ targetType: 'org' as const, targetId: o.id, targetName: o.fullNamePath ?? o.name }))
      : tab === 'position'
        ? positions.filter(p => !p.isDefault).map(p => ({ targetType: 'position' as const, targetId: p.id, targetName: p.fullNamePath ?? p.name }))
        : roles.filter(r => !r.isSystem).map(r => ({ targetType: 'role' as const, targetId: r.id, targetName: r.name }))
  ).filter(item => {
    const kw = keyword.trim().toLocaleLowerCase()
    return !kw || item.targetName.toLocaleLowerCase().includes(kw)
  })

  function isPicked(item: PermissionGroupTarget) {
    return selected.some(s => s.targetType === item.targetType && s.targetId === item.targetId)
  }

  function toggle(item: PermissionGroupTarget) {
    setSelected(prev => isPicked(item)
      ? prev.filter(s => !(s.targetType === item.targetType && s.targetId === item.targetId))
      : [...prev, item])
  }

  function submit() {
    void action.run(async () => {
      await required(api.authorizePermissionGroupTargets)(tenant, group.id, selected)
      saved()
      close()
    })
  }

  return <Modal open={active} title={`权限集合授权 · ${group.name}`} closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-picker-shell">
      <div className="jx-picker-selected-pane" aria-label="已选授权对象">
        {selected.length > 0 ? selected.map(item => (
          <span className="jx-picker-tag" key={`${item.targetType}:${item.targetId}`}>
            <span>{item.targetName}</span>
            <button type="button" aria-label={'移除已选 ' + item.targetName} onClick={() => toggle(item)}><X size={13} /></button>
          </span>
        )) : <span className="jx-picker-placeholder">请在下方勾选需要应用本权限集合的组织、岗位或角色（保存时将自动向上补齐祖先节点权限）</span>}
      </div>

      <div className="jx-picker-box">
        <div className="jx-picker-box-header">
          <Segments underline label="授权目标维度" options={[
            { id: 'org', label: '组织架构' },
            { id: 'position', label: '岗位' },
            { id: 'role', label: '角色' },
          ] as const} value={tab} change={setTab} />
          <input type="search" aria-label="搜索授权目标" placeholder="请输入名称搜索" value={keyword} onChange={e => setKeyword(e.target.value)} />
        </div>
        <div className="jx-picker-list jx-picker-role-list" aria-label="授权候选列表">
          {candidates.map(c => (
            <label key={`${c.targetType}:${c.targetId}`} className="jx-picker-list-item">
              <div className="jx-picker-item-info">
                <span className="jx-picker-role-icon" aria-hidden>
                  {c.targetType === 'org' ? <Building2 size={15} /> : c.targetType === 'position' ? <IdCard size={15} /> : <ShieldCheck size={15} />}
                </span>
                <div className="jx-picker-item-copy">
                  <strong>{c.targetName}</strong>
                </div>
              </div>
              <input type="checkbox" checked={isPicked(c)} onChange={() => toggle(c)} />
            </label>
          ))}
          {!candidates.length && <EmptyBox label="暂无匹配授权目标" />}
        </div>
      </div>

      {action.error && <p role="alert" className="jx-picker-error">{action.error}</p>}
      <div className="jx-picker-footer">
        <div className="jx-tools">
          <span>已选（{selected.length}）</span>
          {selected.length > 0 && <button type="button" className="jx-clear-link" onClick={() => setSelected([])}>清空</button>}
        </div>
        <div className="jx-tools">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="button" variant="primary" disabled={action.busy} onClick={submit}>
            {action.busy ? '正在应用授权…' : '确定'}
          </Button>
        </div>
      </div>
    </div>
  </Modal>
}
