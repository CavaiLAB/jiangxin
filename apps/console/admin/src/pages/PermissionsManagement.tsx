import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import {
  AlignJustify, Building2, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight,
  IdCard, PanelLeftOpen, Search, ShieldCheck,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type {
  AuthorizeSubjectType, EnterpriseSpace, GrantSet, OperationsApi,
  Organization, OrganizationDirectory, Position, Role, RoleCategory,
} from '../api'
import { AuthorizeMatrixPanel } from './authorize-matrix'
import {
  Badge, EmptyBox, ReadStatus, required, Segments, SpacePicker,
  useAction, useRead, useSpace, Workspace,
} from './workbench'

const emptyDir: OrganizationDirectory = { organizations: [], positions: [], groups: [] }
const emptyGrant: GrantSet = { menuIds: [], buttonIds: [], columnIds: [], formIds: [], dataSchemeIds: [], agentServiceIds: [] }

interface MixedSubjectNode {
  key: string
  subjectType: Extract<AuthorizeSubjectType, 'org' | 'position' | 'role'>
  subjectId: string
  name: string
  code: string
  badge?: string
  children: MixedSubjectNode[]
}

function buildOrgPosTree(organizations: Organization[], positions: Position[]): MixedSubjectNode[] {
  const orgByParent = new Map<string | null, Organization[]>()
  const orgIds = new Set(organizations.map(o => o.id))
  for (const o of organizations) {
    const p = o.parentId && orgIds.has(o.parentId) ? o.parentId : null
    orgByParent.set(p, [...(orgByParent.get(p) ?? []), o])
  }

  function buildPosNodes(orgId: string): MixedSubjectNode[] {
    const orgPositions = positions.filter(p => p.organizationId === orgId)
    const posIds = new Set(orgPositions.map(p => p.id))
    const byParent = new Map<string | null, Position[]>()
    for (const p of orgPositions) {
      const parent = p.parentPositionId && posIds.has(p.parentPositionId) ? p.parentPositionId : null
      byParent.set(parent, [...(byParent.get(parent) ?? []), p])
    }
    function toPosNode(pos: Position): MixedSubjectNode {
      return {
        key: `position:${pos.id}`,
        subjectType: 'position',
        subjectId: pos.id,
        name: pos.name,
        code: pos.code,
        badge: pos.isResponsible ? '责任岗' : pos.isDefault ? '默认岗' : '岗位',
        children: (byParent.get(pos.id) ?? []).map(toPosNode),
      }
    }
    return (byParent.get(null) ?? []).map(toPosNode)
  }

  function toOrgNode(org: Organization): MixedSubjectNode {
    const childOrgs = (orgByParent.get(org.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder).map(toOrgNode)
    const childPos = buildPosNodes(org.id)
    return {
      key: `org:${org.id}`,
      subjectType: 'org',
      subjectId: org.id,
      name: org.name,
      code: org.code,
      children: [...childPos, ...childOrgs],
    }
  }

  return (orgByParent.get(null) ?? []).sort((a, b) => a.sortOrder - b.sortOrder).map(toOrgNode)
}

export function PermissionsManagement({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  return <Workspace title="权限管理">
    <ReadStatus state={spaces} />
    {tenant ? (
      <PermissionsWorkbench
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

function PermissionsWorkbench({ tenant, spaces, locked, selectSpace, api, onError }: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  onError(error: unknown): void
}) {
  const [subjectTab, setSubjectTab] = useState<'orgPos' | 'role'>('orgPos')
  const [leftHidden, setLeftHidden] = useState(false)
  const [wide, setWide] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [closedKeys, setClosedKeys] = useState<string[]>([])
  const [selected, setSelected] = useState<{ subjectType: Extract<AuthorizeSubjectType, 'org' | 'position' | 'role'>; subjectId: string; label: string } | null>(null)
  const [notice, setNotice] = useState('')

  const directory = useRead(tenant, signal => api.organizationDirectory?.(tenant, signal), onError)
  const rbac = useRead(tenant, signal => api.rbac?.(tenant, signal), onError)
  const action = useAction(onError)

  const dirData = directory.data ?? emptyDir
  const roles = rbac.data?.roles ?? []
  const mixedTree = buildOrgPosTree(dirData.organizations, dirData.positions)

  useEffect(() => {
    setNotice('')
    if (subjectTab === 'orgPos') {
      if (!selected || selected.subjectType === 'role') {
        const firstOrg = dirData.organizations[0]
        if (firstOrg) setSelected({ subjectType: 'org', subjectId: firstOrg.id, label: firstOrg.name })
      }
    } else if (!selected || selected.subjectType !== 'role') {
      const firstRole = roles.find(r => !r.isSystem) ?? roles[0]
      if (firstRole) setSelected({ subjectType: 'role', subjectId: firstRole.id, label: firstRole.name })
    }
  }, [subjectTab, dirData.organizations, roles, selected])

  const authOverview = useRead(
    selected ? `auth:${tenant}:${selected.subjectType}:${selected.subjectId}` : '',
    signal => selected ? api.subjectAuthorize?.(tenant, selected.subjectType, selected.subjectId, signal) : undefined,
    onError,
  )

  const kw = keyword.trim().toLocaleLowerCase()

  function renderMixedNodes(nodes: MixedSubjectNode[], depth = 0): ReactNode {
    return nodes.map(node => {
      const matchesSelf = !kw || (node.name + ' ' + node.code).toLocaleLowerCase().includes(kw)
      const renderedChildren = node.children.length > 0 ? renderMixedNodes(node.children, depth + 1) : null
      const hasMatchingDescendant = Array.isArray(renderedChildren) && renderedChildren.some(Boolean)
      if (kw && !matchesSelf && !hasMatchingDescendant) return null

      const open = kw ? true : !closedKeys.includes(node.key)
      const isSelected = selected?.subjectType === node.subjectType && selected.subjectId === node.subjectId
      return <li key={node.key}>
        <div className="jx-tree-row" data-selected={isSelected || undefined} style={{ '--tree-depth': depth } as CSSProperties}>
          {node.children.length > 0 ? (
            <button type="button" className="jx-tree-expander" aria-label={(open ? '收起 ' : '展开 ') + node.name}
              aria-expanded={open} onClick={() => setClosedKeys(open ? [...closedKeys, node.key] : closedKeys.filter(k => k !== node.key))}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          ) : <span className="jx-tree-expander" aria-hidden />}
          <button
            type="button"
            className="jx-tree-item"
            aria-pressed={isSelected}
            onClick={() => {
              setNotice('')
              setSelected({ subjectType: node.subjectType, subjectId: node.subjectId, label: node.name })
            }}
          >
            <span className="jx-tree-node-icon" aria-hidden>
              {node.subjectType === 'position' ? <IdCard size={14} /> : <Building2 size={14} />}
            </span>
            <span className="jx-tree-node-name">{node.name}</span>
            {node.badge && <Badge tone={node.badge === '责任岗' ? 'red' : 'neutral'}>{node.badge}</Badge>}
          </button>
        </div>
        {open && node.children.length > 0 && <ul>{renderedChildren}</ul>}
      </li>
    })
  }

  const roleGroups: { cat: RoleCategory; label: string; items: Role[] }[] = [
    { cat: 'user', label: '用户角色', items: roles.filter(r => r.category === 'user') },
    { cat: 'org', label: '组织角色', items: roles.filter(r => r.category === 'org') },
    { cat: 'position', label: '岗位角色', items: roles.filter(r => r.category === 'position') },
  ]

  function handleSave(draft: GrantSet) {
    if (!selected) return
    setNotice('')
    void action.run(async () => {
      const res = await required(api.saveSubjectAuthorize)(tenant, selected.subjectType, selected.subjectId, draft)
      setNotice(res.message || '权限配置已保存（下级节点超出上级的权限已自动级联裁剪）。')
      authOverview.refresh()
    })
  }

  const expandBtn = leftHidden ? (
    <button
      type="button"
      className="jx-plugin-expand-tree-btn"
      aria-label="展开左侧分类"
      title="展开左侧授权对象树"
      onClick={() => setLeftHidden(false)}
    >
      <PanelLeftOpen size={15} />
      <span>对象树</span>
    </button>
  ) : undefined
  const spaceNode = (!locked || spaces.length > 1)
    ? <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
    : undefined

  return <>
    <ReadStatus state={directory} /><ReadStatus state={rbac} />
    <div className="jx-two-split jx-rbac-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" data-wide={wide || undefined} aria-label="授权对象树">
          <header className="jx-tree-header">
            <Segments label="授权主体类别" options={[
              { id: 'orgPos', label: '组织权限' },
              { id: 'role', label: '角色权限' },
            ] as const} value={subjectTab} change={setSubjectTab} />
            <div className="jx-tools jx-tree-header-tools">
              <button type="button" className="jx-tree-header-btn" aria-label={wide ? '收起对象树' : '展开对象树'}
                title={wide ? '恢复标准宽度' : '展开宽屏视图'} onClick={() => setWide(v => !v)}>
                {wide ? <ChevronsLeft size={15} /> : <ChevronsRight size={15} />}
              </button>
              <button type="button" className="jx-tree-header-btn" aria-label="隐藏左侧分类" title="隐藏左侧授权对象树"
                onClick={() => setLeftHidden(true)}>
                <AlignJustify size={15} />
              </button>
            </div>
          </header>

          <div className="jx-plugin-tree-search">
            <input
              type="search"
              aria-label="搜索授权对象"
              placeholder="搜索组织、岗位或角色…"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
            />
            <Search size={14} aria-hidden />
          </div>

          {subjectTab === 'orgPos' ? (
            mixedTree.length ? <ul className="jx-org-tree-list jx-plugin-tree-list">{renderMixedNodes(mixedTree)}</ul> : <EmptyBox label="暂无组织与岗位" />
          ) : (
            <div className="jx-group-items">
              {roleGroups.map(group => {
                const matched = group.items.filter(r => !kw || (r.name + ' ' + r.code).toLocaleLowerCase().includes(kw))
                if (!matched.length) return null
                return <div key={group.cat}>
                  <h2>{group.label}</h2>
                  {matched.map(r => {
                    const isSelected = selected?.subjectType === 'role' && selected.subjectId === r.id
                    return <div key={r.id} className="jx-tree-row" data-selected={isSelected || undefined}>
                      <button
                        type="button"
                        className="jx-tree-item"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setNotice('')
                          setSelected({ subjectType: 'role', subjectId: r.id, label: r.name })
                        }}
                      >
                        <span className="jx-tree-node-icon" aria-hidden><ShieldCheck size={14} /></span>
                        <span className="jx-tree-node-name">{r.name}</span>
                        {r.isSystem && <Badge tone="neutral">内置</Badge>}
                      </button>
                    </div>
                  })}
                </div>
              })}
            </div>
          )}
        </aside>
      )}

      <section className="jx-work-center" aria-label="五维权限矩阵">
        {(!selected || !authOverview.data) && (expandBtn || spaceNode) && (
          <div className="jx-work-toolbar jx-search-header">
            {expandBtn}
            <div style={{ marginInlineStart: 'auto' }}>{spaceNode}</div>
          </div>
        )}
        {selected ? <>
          <ReadStatus state={authOverview} />
          {authOverview.data && (
            <AuthorizeMatrixPanel
              key={`${selected.subjectType}:${selected.subjectId}`}
              subjectLabel={`${selected.label}（${selected.subjectType === 'org' ? '组织' : selected.subjectType === 'position' ? '岗位' : '角色'}）`}
              applications={authOverview.data.applications}
              menus={authOverview.data.menus}
              agentServices={authOverview.data.agentServices}
              grant={authOverview.data.grant ?? emptyGrant}
              ceiling={authOverview.data.ceiling}
              maxPermissions={authOverview.data.maxPermissions}
              busy={action.busy}
              error={action.error}
              notice={notice}
              leading={expandBtn}
              trailing={spaceNode}
              onSave={handleSave}
            />
          )}
        </> : <EmptyBox label="请在左侧选择一个组织、岗位或角色以配置权限" />}
      </section>
    </div>
  </>
}
