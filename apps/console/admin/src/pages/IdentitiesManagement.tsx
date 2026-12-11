import { useContext, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AlignJustify, FileX2, IdCard, KeyRound, PanelLeftOpen, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, X,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { EnterpriseSpace, IdentityBundle, OperationsApi, OrganizationDirectory, Position, Role } from '../api'
import {
  Badge, EmptyBox, field, ReadStatus, renderRequiredLabel,
  required, Segments, SpacePicker, Table, TableScope, TableSettings, useAction, useRead, useSpace,
  WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

const emptyDir: OrganizationDirectory = { organizations: [], positions: [], groups: [] }

export function IdentitiesManagement({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  return <Workspace title="身份管理">
    <ReadStatus state={spaces} />
    {tenant ? (
      <IdentitiesWorkbench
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

function IdentitiesWorkbench({ tenant, spaces, locked, selectSpace, api, onError }: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  onError(error: unknown): void
}) {
  const [leftHidden, setLeftHidden] = useState(false)
  const [identityKeyword, setIdentityKeyword] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [tab, setTab] = useState<'role' | 'position'>('role')
  const [itemKeyword, setItemKeyword] = useState('')
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [editor, setEditor] = useState<IdentityBundle | 'new' | null>(null)
  const [deleting, setDeleting] = useState<IdentityBundle | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [removingIds, setRemovingIds] = useState<string[] | null>(null)

  const rbac = useRead(tenant, signal => api.rbac?.(tenant, signal), onError)
  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)

  const identities = rbac.data?.identities ?? []
  const roles = rbac.data?.roles ?? []
  const dirData = directory.data ?? emptyDir
  const orgMap = new Map(dirData.organizations.map(o => [o.id, o]))

  const filteredIdentities = identities.filter(item => {
    const kw = identityKeyword.trim().toLocaleLowerCase()
    return !kw || (item.name + ' ' + item.code).toLocaleLowerCase().includes(kw)
  })
  const activeIdentity = filteredIdentities.find(i => i.id === selectedId) ?? filteredIdentities[0]
  const lockedSet = new Set(activeIdentity?.lockedRoleIds ?? [])

  const roleItems = (activeIdentity?.roleIds ?? [])
    .map(id => roles.find(r => r.id === id))
    .filter((r): r is Role => Boolean(r))
    .sort((a, b) => Number(lockedSet.has(b.id)) - Number(lockedSet.has(a.id)))
    .filter(r => {
      const kw = itemKeyword.trim().toLocaleLowerCase()
      return !kw || (r.name + ' ' + r.code + ' ' + (r.description ?? '')).toLocaleLowerCase().includes(kw)
    })

  const positionItems = (activeIdentity?.positionIds ?? [])
    .map(id => dirData.positions.find(p => p.id === id))
    .filter((p): p is Position => Boolean(p))
    .filter(p => {
      const kw = itemKeyword.trim().toLocaleLowerCase()
      return !kw || (p.name + ' ' + p.code + ' ' + (p.fullNamePath ?? '')).toLocaleLowerCase().includes(kw)
    })

  const removableIds = tab === 'role'
    ? roleItems.filter(r => !lockedSet.has(r.id)).map(r => r.id)
    : positionItems.map(p => p.id)
  const validChecked = checkedIds.filter(id => removableIds.includes(id))
  const allChecked = removableIds.length > 0 && validChecked.length === removableIds.length

  return <>
    <ReadStatus state={rbac} /><ReadStatus state={directory} />
    <div className="jx-two-split jx-rbac-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="身份列表">
          <header className="jx-tree-header">
            <strong>身份</strong>
            <div className="jx-tools jx-tree-header-tools">
              <button type="button" className="jx-tree-header-btn" aria-label="新建身份" title="新建身份" onClick={() => setEditor('new')}>
                <Plus size={16} />
              </button>
              <button type="button" className="jx-tree-header-btn" aria-label="隐藏左侧分类" title="隐藏左侧身份栏" onClick={() => setLeftHidden(true)}>
                <AlignJustify size={15} />
              </button>
            </div>
          </header>
          <div className="jx-plugin-tree-search">
            <input type="search" aria-label="搜索身份" placeholder="搜索身份名称 / 编码…" value={identityKeyword} onChange={e => setIdentityKeyword(e.target.value)} />
            <Search size={14} aria-hidden />
          </div>
          {filteredIdentities.length ? (
            <ul className="jx-org-tree-list jx-plugin-tree-list">
              {filteredIdentities.map(item => {
                const selected = item.id === activeIdentity?.id
                return <li key={item.id}>
                  <div className="jx-tree-row" data-selected={selected || undefined}>
                    <button type="button" className="jx-tree-item" aria-pressed={selected} onClick={() => { setSelectedId(item.id); setCheckedIds([]) }}>
                      <span className="jx-tree-node-icon" aria-hidden><KeyRound size={15} /></span>
                      <span className="jx-tree-node-name">{item.name}</span>
                      {item.isSystem && <Badge tone="neutral">系统</Badge>}
                    </button>
                    {selected && !item.isSystem && (
                      <div className="jx-tree-row-actions">
                        <button type="button" className="jx-tree-mini-btn" aria-label={'编辑身份 ' + item.name} title="编辑身份" onClick={() => setEditor(item)}>
                          <Pencil size={12} />
                        </button>
                        <button type="button" className="jx-tree-mini-btn danger" aria-label={'删除身份 ' + item.name} title="删除身份" onClick={() => setDeleting(item)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              })}
            </ul>
          ) : <EmptyBox label="暂无身份" />}
        </aside>
      )}

      <section className="jx-work-center" aria-label="身份关联对象">
        {activeIdentity ? <>
          <form className="jx-work-toolbar jx-search-header" onSubmit={e => {
            e.preventDefault()
            setItemKeyword(field(new FormData(e.currentTarget), 'q'))
          }} onReset={() => setItemKeyword('')}>
            {leftHidden && (
              <button
                type="button"
                className="jx-plugin-expand-tree-btn"
                aria-label="展开左侧分类"
                title="展开左侧身份栏"
                onClick={() => setLeftHidden(false)}
              >
                <PanelLeftOpen size={15} />
                <span>身份</span>
              </button>
            )}
            <label>关键词<input name="q" placeholder="请输入角色或岗位名称 / 编码" /></label>
            {(!locked || spaces.length > 1) && (
              <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
            )}
            <Button type="submit" variant="primary" size="sm">查询</Button>
            <Button type="reset" size="sm" variant="outline">重置</Button>
          </form>

          <TableScope>
          <div className="jx-work-toolbar jx-underline-toolbar">
            <div className="jx-tools">
              <Segments underline label="身份关联维度" options={[
                { id: 'role', label: '角色列表' },
                { id: 'position', label: '岗位列表' },
              ] as const} value={tab} change={next => { setTab(next); setCheckedIds([]) }} />
              <span className="jx-entity-pill-divider" aria-hidden />
              <h2 className="jx-inline-entity-heading">{activeIdentity.name}</h2>
              <code className="jx-inline-entity-code">{activeIdentity.code}</code>
              {activeIdentity.description && <small className="jx-role-desc">· {activeIdentity.description}</small>}
            </div>
            <div className="jx-tools">
              <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setPickerOpen(true)}>
                {tab === 'role' ? '添加用户角色' : '添加岗位'}
              </Button>
              <button type="button" className="jx-remove-link" disabled={!validChecked.length} onClick={() => setRemovingIds(validChecked)}>
                <FileX2 size={14} aria-hidden />移除
              </button>
              {!activeIdentity.isSystem && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setEditor(activeIdentity)}>编辑身份</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(activeIdentity)}>删除身份</Button>
                </>
              )}
              <TableSettings
                label="刷新身份关联"
                loading={rbac.reloading}
                onRefresh={() => {
                  setCheckedIds([])
                  rbac.refresh()
                }}
              />
            </div>
          </div>

          {tab === 'role' ? (
            <Table label="身份角色列表" loading={rbac.reloading} columns={[
              <input type="checkbox" aria-label="全选身份角色" checked={allChecked} disabled={!removableIds.length}
                onChange={e => setCheckedIds(e.target.checked ? removableIds : [])} />,
              '序号', '角色编码', '角色名称', '说明', '操作',
            ]} rows={roleItems.map((r, idx) => {
              const locked = lockedSet.has(r.id)
              return {
                id: r.id,
                cells: [
                  <input type="checkbox" aria-label={'选择身份角色 ' + r.name} disabled={locked}
                    checked={validChecked.includes(r.id)}
                    onChange={e => setCheckedIds(e.target.checked ? [...validChecked, r.id] : validChecked.filter(x => x !== r.id))} />,
                  idx + 1,
                  <code>{r.code}</code>,
                  <div className="jx-tools">
                    <span>{r.name}</span>
                    {r.isSystem && <Badge tone="neutral">内置</Badge>}
                    {locked && <Badge tone="amber">系统锁定</Badge>}
                  </div>,
                  r.description || '—',
                  locked
                    ? <span className="jx-muted">系统固定关联</span>
                    : <button type="button" className="jx-remove-link" onClick={() => setRemovingIds([r.id])}>移除</button>,
                ],
              }
            })} />
          ) : (
            <Table label="身份岗位列表" loading={rbac.reloading} columns={[
              <input type="checkbox" aria-label="全选身份岗位" checked={allChecked} disabled={!removableIds.length}
                onChange={e => setCheckedIds(e.target.checked ? removableIds : [])} />,
              '序号', '岗位编码', '岗位名称', '所属组织', '操作',
            ]} rows={positionItems.map((p, idx) => {
              const org = orgMap.get(p.organizationId)
              return {
                id: p.id,
                cells: [
                  <input type="checkbox" aria-label={'选择身份岗位 ' + p.name}
                    checked={validChecked.includes(p.id)}
                    onChange={e => setCheckedIds(e.target.checked ? [...validChecked, p.id] : validChecked.filter(x => x !== p.id))} />,
                  idx + 1,
                  <code>{p.code}</code>,
                  p.name,
                  org?.fullNamePath ?? org?.name ?? p.organizationName ?? '—',
                  <button type="button" className="jx-remove-link" onClick={() => setRemovingIds([p.id])}>移除</button>,
                ],
              }
            })} />
          )}
          </TableScope>
        </> : <>
          {(leftHidden || !locked || spaces.length > 1) && (
            <div className="jx-work-toolbar jx-search-header">
              {leftHidden && (
                <button type="button" className="jx-plugin-expand-tree-btn" aria-label="展开左侧分类" onClick={() => setLeftHidden(false)}>
                  <PanelLeftOpen size={15} /><span>身份</span>
                </button>
              )}
              {(!locked || spaces.length > 1) && (
                <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
              )}
            </div>
          )}
          <EmptyBox label="请在左侧选择或新建一个身份" />
        </>}
      </section>
    </div>

    {editor && (
      <WorkbenchForm title={editor === 'new' ? '新建身份' : '编辑身份'} close={() => setEditor(null)} onError={onError} submit={async form => {
        const current = editor === 'new' ? undefined : editor
        const saved = await required(api.saveIdentity)(tenant, {
          name: field(form, 'name'),
          code: field(form, 'code'),
          sortOrder: Number(field(form, 'sortOrder') || '0'),
          description: field(form, 'description'),
          roleIds: current?.roleIds ?? [],
          positionIds: current?.positionIds ?? [],
        }, current?.id)
        setSelectedId(saved.id)
        rbac.refresh()
      }}>
        <div className="jx-h-form">
          <label><span className="jx-h-label">{renderRequiredLabel('身份名称 *')}</span><input name="name" defaultValue={editor === 'new' ? '' : editor.name} required placeholder="请输入身份名称" /></label>
          <label><span className="jx-h-label">身份编码</span><input name="code" defaultValue={editor === 'new' ? '' : editor.code} placeholder="选填，留空自动生成" /></label>
          <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(editor === 'new' ? 0 : (editor.sortOrder ?? 0))} /></label>
          <label><span className="jx-h-label">身份描述</span><textarea name="description" defaultValue={editor === 'new' ? '' : editor.description} placeholder="选填，说明该身份适用的业务视角" /></label>
        </div>
      </WorkbenchForm>
    )}

    {deleting && (
      <WorkbenchForm title="删除身份" close={() => setDeleting(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteIdentity)(tenant, deleting.id)
        rbac.refresh()
      }}>
        <p>确认删除身份「{deleting.name}」？</p>
      </WorkbenchForm>
    )}

    {pickerOpen && activeIdentity && (
      <IdentityObjectPickerModal
        api={api}
        tenant={tenant}
        identity={activeIdentity}
        objectType={tab}
        userRoles={roles.filter(r => r.category === 'user')}
        positions={dirData.positions}
        close={() => setPickerOpen(false)}
        saved={() => rbac.refresh()}
        onError={onError}
      />
    )}

    {removingIds && activeIdentity && (
      <WorkbenchForm title="移除身份关联" close={() => setRemovingIds(null)} onError={onError} submitLabel="移除" submit={async () => {
        if (api.removeIdentityObjects) {
          await api.removeIdentityObjects(tenant, activeIdentity.id, { objectType: tab, ids: removingIds })
        } else {
          const nextRoles = tab === 'role' ? activeIdentity.roleIds.filter(id => !removingIds.includes(id)) : activeIdentity.roleIds
          const nextPositions = tab === 'position' ? activeIdentity.positionIds.filter(id => !removingIds.includes(id)) : activeIdentity.positionIds
          await required(api.saveIdentity)(tenant, {
            code: activeIdentity.code,
            name: activeIdentity.name,
            description: activeIdentity.description,
            sortOrder: activeIdentity.sortOrder,
            roleIds: nextRoles,
            positionIds: nextPositions,
          }, activeIdentity.id)
        }
        setCheckedIds([])
        rbac.refresh()
      }}>
        <p>确定从身份「{activeIdentity.name}」中移除选中的 {removingIds.length} 项{tab === 'role' ? '角色' : '岗位'}？</p>
      </WorkbenchForm>
    )}
  </>
}

function IdentityObjectPickerModal({
  api, tenant, identity, objectType, userRoles, positions, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  identity: IdentityBundle
  objectType: 'role' | 'position'
  userRoles: Role[]
  positions: Position[]
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [keyword, setKeyword] = useState('')
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([])
  const action = useAction(onError)

  const boundSet = new Set(objectType === 'role' ? identity.roleIds : identity.positionIds)
  const candidates = (
    objectType === 'role'
      ? userRoles.map(r => ({ id: r.id, name: r.name, sub: r.code }))
      : positions.map(p => ({ id: p.id, name: p.name, sub: p.fullNamePath ?? p.code }))
  ).filter(c => {
    const kw = keyword.trim().toLocaleLowerCase()
    return !kw || (c.name + ' ' + c.sub).toLocaleLowerCase().includes(kw)
  })

  function toggle(item: { id: string; name: string }) {
    if (boundSet.has(item.id)) return
    setPicked(prev => prev.some(x => x.id === item.id) ? prev.filter(x => x.id !== item.id) : [...prev, item])
  }

  function submit() {
    if (!picked.length) return
    void action.run(async () => {
      const addIds = picked.map(p => p.id)
      if (api.addIdentityObjects) {
        await api.addIdentityObjects(tenant, identity.id, { objectType, ids: addIds })
      } else {
        await required(api.saveIdentity)(tenant, {
          code: identity.code,
          name: identity.name,
          description: identity.description,
          sortOrder: identity.sortOrder,
          roleIds: objectType === 'role' ? [...new Set([...identity.roleIds, ...addIds])] : identity.roleIds,
          positionIds: objectType === 'position' ? [...new Set([...identity.positionIds, ...addIds])] : identity.positionIds,
        }, identity.id)
      }
      saved()
      close()
    })
  }

  const label = objectType === 'role' ? '用户角色' : '岗位'

  return <Modal open={active} title={'选择' + label} closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-picker-shell">
      <div className="jx-picker-selected-pane" aria-label="已选对象">
        {picked.length > 0 ? picked.map(item => (
          <span className="jx-picker-tag" key={item.id}>
            <span>{item.name}</span>
            <button type="button" aria-label={'移除已选 ' + item.name} onClick={() => toggle(item)}><X size={13} /></button>
          </span>
        )) : <span className="jx-picker-placeholder">请勾选需要关联至身份「{identity.name}」的{label}</span>}
      </div>

      <div className="jx-picker-box">
        <div className="jx-picker-box-header">
          <span className="jx-picker-box-tab">{label}列表</span>
          <input type="search" aria-label="搜索候选对象" placeholder="请输入名称或编码搜索" value={keyword} onChange={e => setKeyword(e.target.value)} />
        </div>
        <div className="jx-picker-list jx-picker-role-list" aria-label="候选列表">
          {candidates.map(c => {
            const bound = boundSet.has(c.id)
            const checked = bound || picked.some(x => x.id === c.id)
            return <label key={c.id} className="jx-picker-list-item" data-disabled={bound || undefined}>
              <div className="jx-picker-item-info">
                <span className="jx-picker-role-icon" aria-hidden>
                  {objectType === 'role' ? <ShieldCheck size={15} /> : <IdCard size={15} />}
                </span>
                <div className="jx-picker-item-copy">
                  <strong>{c.name}</strong>
                  <small>{c.sub}</small>
                </div>
              </div>
              <div className="jx-tools">
                {bound && <Badge tone="green">已关联</Badge>}
                <input type="checkbox" checked={checked} disabled={bound} onChange={() => toggle({ id: c.id, name: c.name })} />
              </div>
            </label>
          })}
          {!candidates.length && <EmptyBox label={'暂无可选' + label} />}
        </div>
      </div>

      {action.error && <p role="alert" className="jx-picker-error">{action.error}</p>}
      <div className="jx-picker-footer">
        <div className="jx-tools">
          <span>已选（{picked.length}）</span>
          {picked.length > 0 && <button type="button" className="jx-clear-link" onClick={() => setPicked([])}>清空</button>}
        </div>
        <div className="jx-tools">
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
          <Button type="button" variant="primary" disabled={action.busy || !picked.length} onClick={submit}>
            {action.busy ? '正在提交…' : '确定'}
          </Button>
        </div>
      </div>
    </div>
  </Modal>
}
