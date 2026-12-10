import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { ChevronDown, ChevronRight, Folder, Save } from 'lucide-react'
import type { AgentService, DataScopePlanView, GrantSet, MenuItem } from '../api'
import { Badge, EmptyBox, Segments } from './workbench'

const MENU_STEPS = [
  { id: 0, key: 'module', label: '1. 菜单权限' },
  { id: 1, key: 'button', label: '2. 按钮权限' },
  { id: 2, key: 'column', label: '3. 列表权限' },
  { id: 3, key: 'form', label: '4. 表单权限' },
  { id: 4, key: 'resource', label: '5. 数据权限' },
] as const

const TOP_TABS = [
  { id: 'menu', label: '菜单与资源权限' },
  { id: 'extension', label: '智能体与扩展权限' },
] as const

interface AuthTreeNode {
  id: string
  label: string
  code?: string
  badge?: string
  disabled?: boolean
  children: AuthTreeNode[]
}

function collectLeafAndBranchIds(nodes: AuthTreeNode[], includeDisabled = false): string[] {
  const out: string[] = []
  for (const n of nodes) {
    if (!n.disabled || includeDisabled) out.push(n.id)
    out.push(...collectLeafAndBranchIds(n.children, includeDisabled))
  }
  return out
}

function collectBranchIds(nodes: AuthTreeNode[]): string[] {
  const out: string[] = []
  for (const n of nodes) {
    if (n.children.length > 0) {
      out.push(n.id, ...collectBranchIds(n.children))
    }
  }
  return out
}

function buildMenuTreeNodes(menus: MenuItem[], ceilingSet: Set<string>, readOnly: boolean, checkedFilter?: Set<string>): AuthTreeNode[] {
  const filtered = checkedFilter ? menus.filter(m => checkedFilter.has(m.id)) : menus
  const byParent = new Map<string | null, MenuItem[]>()
  const ids = new Set(filtered.map(m => m.id))
  for (const m of filtered) {
    const p = m.parentId && ids.has(m.parentId) ? m.parentId : null
    byParent.set(p, [...(byParent.get(p) ?? []), m])
  }

  function toNode(item: MenuItem): AuthTreeNode {
    const children = (byParent.get(item.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder).map(toNode)
    const allowed = ceilingSet.has(item.id)
    return {
      id: item.id,
      label: item.name,
      code: item.code,
      badge: !readOnly && !allowed ? '上级未授权' : item.type === 1 ? '目录' : undefined,
      disabled: readOnly || !allowed,
      children,
    }
  }

  const sysRoots = (byParent.get(null) ?? []).filter(m => m.systemScope === 'system').sort((a, b) => a.sortOrder - b.sortOrder).map(toNode)
  const appMenus = filtered.filter(m => m.systemScope === 'app')
  const appCodes = [...new Set(appMenus.map(m => m.appCode))]
  const appGroups: AuthTreeNode[] = appCodes.map(code => {
    const appName = appMenus.find(m => m.appCode === code)?.appName ?? code
    const webRoots = (byParent.get(null) ?? []).filter(m => m.systemScope === 'app' && m.appCode === code && m.category === 'Web').map(toNode)
    const mobileRoots = (byParent.get(null) ?? []).filter(m => m.systemScope === 'app' && m.appCode === code && m.category === 'App').map(toNode)
    const sub: AuthTreeNode[] = []
    if (webRoots.length) sub.push({ id: `virtual:${code}:web`, label: 'WEB 菜单', disabled: readOnly, children: webRoots })
    if (mobileRoots.length) sub.push({ id: `virtual:${code}:app`, label: 'APP 菜单', disabled: readOnly, children: mobileRoots })
    return { id: `virtual:app:${code}`, label: appName, disabled: readOnly, children: sub }
  }).filter(g => g.children.length > 0)

  const groups: AuthTreeNode[] = []
  if (sysRoots.length) groups.push({ id: 'virtual:XTCD', label: '系统菜单', disabled: readOnly, children: sysRoots })
  if (appGroups.length) groups.push({ id: 'virtual:YYCD', label: '应用菜单', disabled: readOnly, children: appGroups })
  return groups
}

function buildResourceTreeNodes(
  menus: MenuItem[],
  checkedMenus: Set<string>,
  ceilingSet: Set<string>,
  readOnly: boolean,
  kind: 'button' | 'column' | 'form' | 'resource',
): AuthTreeNode[] {
  const activeMenus = menus.filter(m => checkedMenus.has(m.id) && m.type !== 1)
  const nodes: AuthTreeNode[] = []
  for (const m of activeMenus) {
    let leaves: AuthTreeNode[] = []
    if (kind === 'button') {
      leaves = m.buttons.filter(b => b.enabled).map(b => ({
        id: b.id,
        label: b.name,
        code: b.code,
        badge: !readOnly && !ceilingSet.has(b.id) ? '上级未授权' : undefined,
        disabled: readOnly || !ceilingSet.has(b.id),
        children: [],
      }))
    } else if (kind === 'column') {
      leaves = m.columns.filter(c => c.enabled).map(c => ({
        id: c.id,
        label: `${c.name}（${c.code}）`,
        code: c.bindTable,
        badge: !readOnly && !ceilingSet.has(c.id) ? '上级未授权' : undefined,
        disabled: readOnly || !ceilingSet.has(c.id),
        children: [],
      }))
    } else if (kind === 'form') {
      leaves = m.forms.filter(f => f.enabled).map(f => ({
        id: f.id,
        label: `${f.name}（${f.code}）`,
        code: f.bindTable,
        badge: !readOnly && !ceilingSet.has(f.id) ? '上级未授权' : undefined,
        disabled: readOnly || !ceilingSet.has(f.id),
        children: [],
      }))
    } else {
      leaves = m.dataSchemes.map(s => ({
        id: s.id,
        label: s.name,
        code: s.conditionText,
        badge: s.allData ? '全量' : (!readOnly && !ceilingSet.has(s.id) ? '上级未授权' : undefined),
        disabled: readOnly || !ceilingSet.has(s.id),
        children: [],
      }))
    }
    if (leaves.length > 0) {
      nodes.push({
        id: `virtual:menu:${m.id}`,
        label: `${m.name}（${m.appName}）`,
        disabled: readOnly,
        children: leaves,
      })
    }
  }
  return nodes
}

export function AuthorizeMatrixPanel({
  subjectLabel,
  menus,
  agentServices,
  grant,
  ceiling,
  maxPermissions,
  readOnly = false,
  dataScopePlans,
  busy = false,
  notice = '',
  error = '',
  onSave,
}: {
  subjectLabel: string
  menus: MenuItem[]
  agentServices: AgentService[]
  grant: GrantSet
  ceiling?: GrantSet
  maxPermissions?: number | null
  readOnly?: boolean
  dataScopePlans?: DataScopePlanView[]
  busy?: boolean
  notice?: string
  error?: string
  onSave?(draft: GrantSet): Promise<void> | void
}) {
  const [topTab, setTopTab] = useState<'menu' | 'extension'>('menu')
  const [step, setStep] = useState<number>(0)
  const [draft, setDraft] = useState<GrantSet>(grant)
  const [closedIds, setClosedIds] = useState<string[]>([])

  useEffect(() => {
    setDraft(grant)
  }, [grant])

  const effectiveCeiling: GrantSet = ceiling ?? {
    menuIds: menus.map(m => m.id),
    buttonIds: menus.flatMap(m => m.buttons.map(b => b.id)),
    columnIds: menus.flatMap(m => m.columns.map(c => c.id)),
    formIds: menus.flatMap(m => m.forms.map(f => f.id)),
    dataSchemeIds: menus.flatMap(m => m.dataSchemes.map(s => s.id)),
    agentServiceIds: agentServices.map(a => a.id),
  }

  const checkedMenuSet = new Set(draft.menuIds)
  const menuParentMap = new Map(menus.map(m => [m.id, m.parentId]))
  const nonDirSelectedCount = menus.filter(m => m.type !== 1 && checkedMenuSet.has(m.id)).length

  const currentNodes: AuthTreeNode[] = (() => {
    if (topTab === 'extension') {
      const allowedSet = new Set(effectiveCeiling.agentServiceIds)
      const list = readOnly
        ? agentServices.filter(a => draft.agentServiceIds.includes(a.id))
        : agentServices
      if (!list.length) return []
      return [{
        id: 'virtual:agents',
        label: '智能体与协同流程服务',
        disabled: readOnly,
        children: list.map(a => ({
          id: a.id,
          label: a.name,
          code: a.code,
          badge: a.type === 'builtin' ? '内置' : '自定义',
          disabled: readOnly || !allowedSet.has(a.id),
          children: [],
        })),
      }]
    }
    if (step === 0) {
      return buildMenuTreeNodes(menus, new Set(effectiveCeiling.menuIds), readOnly, readOnly ? checkedMenuSet : undefined)
    }
    const kind = MENU_STEPS[step]?.key as 'button' | 'column' | 'form' | 'resource'
    const cSet = new Set(
      kind === 'button' ? effectiveCeiling.buttonIds
        : kind === 'column' ? effectiveCeiling.columnIds
          : kind === 'form' ? effectiveCeiling.formIds
            : effectiveCeiling.dataSchemeIds,
    )
    const raw = buildResourceTreeNodes(menus, checkedMenuSet, cSet, readOnly, kind)
    if (!readOnly) return raw
    const activeIds = new Set(
      kind === 'button' ? draft.buttonIds
        : kind === 'column' ? draft.columnIds
          : kind === 'form' ? draft.formIds
            : draft.dataSchemeIds,
    )
    return raw
      .map(group => ({ ...group, children: group.children.filter(leaf => activeIds.has(leaf.id)) }))
      .filter(group => group.children.length > 0)
  })()

  const activeFieldKey: keyof GrantSet = topTab === 'extension'
    ? 'agentServiceIds'
    : step === 0 ? 'menuIds'
      : step === 1 ? 'buttonIds'
        : step === 2 ? 'columnIds'
          : step === 3 ? 'formIds'
            : 'dataSchemeIds'

  const activeCheckedSet = new Set(draft[activeFieldKey])

  function updateFieldIds(nextIds: string[]) {
    if (readOnly) return
    if (activeFieldKey === 'menuIds') {
      // 自动带上已选子菜单的所有上级目录节点
      const withAncestors = new Set(nextIds.filter(id => !id.startsWith('virtual:')))
      for (const id of [...withAncestors]) {
        let p = menuParentMap.get(id)
        while (p) {
          withAncestors.add(p)
          p = menuParentMap.get(p) ?? null
        }
      }
      setDraft(prev => ({ ...prev, menuIds: [...withAncestors] }))
    } else {
      setDraft(prev => ({ ...prev, [activeFieldKey]: nextIds.filter(id => !id.startsWith('virtual:')) }))
    }
  }

  function isNodeChecked(node: AuthTreeNode): boolean {
    if (node.id.startsWith('virtual:')) {
      const realIds = collectLeafAndBranchIds(node.children, true).filter(id => !id.startsWith('virtual:'))
      return realIds.length > 0 && realIds.every(id => activeCheckedSet.has(id))
    }
    return activeCheckedSet.has(node.id)
  }

  function toggleNode(node: AuthTreeNode, checked: boolean) {
    if (readOnly) return
    const subIds = [
      ...(node.id.startsWith('virtual:') || node.disabled ? [] : [node.id]),
      ...collectLeafAndBranchIds(node.children, false).filter(id => !id.startsWith('virtual:')),
    ]
    if (!subIds.length) return
    const next = new Set(activeCheckedSet)
    if (checked) subIds.forEach(id => next.add(id))
    else subIds.forEach(id => next.delete(id))
    updateFieldIds([...next])
  }

  function selectAllCurrent() {
    const allAllowed = collectLeafAndBranchIds(currentNodes, false).filter(id => !id.startsWith('virtual:'))
    const next = new Set(activeCheckedSet)
    allAllowed.forEach(id => next.add(id))
    updateFieldIds([...next])
  }

  function clearAllCurrent() {
    const allAllowed = new Set(collectLeafAndBranchIds(currentNodes, false).filter(id => !id.startsWith('virtual:')))
    updateFieldIds([...activeCheckedSet].filter(id => !allAllowed.has(id)))
  }

  function renderTree(nodes: AuthTreeNode[], depth = 0): ReactNode {
    return nodes.map(node => {
      const hasChildren = node.children.length > 0
      const open = !closedIds.includes(node.id)
      const checked = isNodeChecked(node)
      return <li key={node.id}>
        <div className="jx-auth-tree-row" style={{ '--tree-depth': depth } as CSSProperties}>
          {hasChildren ? (
            <button type="button" className="jx-tree-expander" aria-label={(open ? '折叠 ' : '展开 ') + node.label}
              aria-expanded={open} onClick={() => setClosedIds(open ? [...closedIds, node.id] : closedIds.filter(x => x !== node.id))}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          ) : <span className="jx-tree-expander" aria-hidden />}
          <label className="jx-auth-tree-label" data-disabled={node.disabled || undefined}>
            {!readOnly && (
              <input
                type="checkbox"
                checked={checked}
                disabled={node.disabled}
                onChange={e => toggleNode(node, e.target.checked)}
              />
            )}
            {hasChildren && <Folder size={14} className="jx-tree-node-icon" aria-hidden />}
            <span className="jx-auth-node-title">{node.label}</span>
            {node.code && <code className="jx-auth-node-code">{node.code}</code>}
            {node.badge && <Badge tone={node.badge === '上级未授权' ? 'amber' : 'neutral'}>{node.badge}</Badge>}
          </label>
        </div>
        {hasChildren && open && <ul>{renderTree(node.children, depth + 1)}</ul>}
      </li>
    })
  }

  return <div className="jx-auth-matrix">
    <div className="jx-work-toolbar jx-underline-toolbar">
      <div className="jx-tools">
        <Segments underline label="权限大类" options={TOP_TABS} value={topTab} change={setTopTab} />
        <span className="jx-muted">当前对象：{subjectLabel}</span>
        {maxPermissions != null && (
          <Badge tone={nonDirSelectedCount > maxPermissions ? 'red' : 'blue'}>
            功能菜单基数：{nonDirSelectedCount} / {maxPermissions}
          </Badge>
        )}
      </div>
      <div className="jx-tools">
        <Button type="button" size="sm" variant="ghost" onClick={() => setClosedIds([])}>展开全部</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setClosedIds(collectBranchIds(currentNodes))}>折叠全部</Button>
        {!readOnly && <>
          <Button type="button" size="sm" variant="ghost" onClick={selectAllCurrent}>全部勾选</Button>
          <Button type="button" size="sm" variant="ghost" onClick={clearAllCurrent}>取消全选</Button>
          {topTab === 'menu' && <>
            <Button type="button" size="sm" variant="outline" disabled={step <= 0} onClick={() => setStep(s => Math.max(0, s - 1))}>上一步</Button>
            <Button type="button" size="sm" variant="outline" disabled={step >= 4} onClick={() => setStep(s => Math.min(4, s + 1))}>下一步</Button>
          </>}
          {onSave && (
            <Button type="button" size="sm" variant="primary" disabled={busy} icon={<Save size={14} />} onClick={() => void onSave(draft)}>
              {busy ? '正在保存…' : '保存权限'}
            </Button>
          )}
        </>}
      </div>
    </div>

    {topTab === 'menu' && (
      <div className="jx-auth-steps" role="tablist" aria-label="五维菜单资源权限步骤">
        {MENU_STEPS.map(s => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={step === s.id}
            className="jx-auth-step-tab"
            data-active={step === s.id || undefined}
            onClick={() => setStep(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
    )}

    {error && <p className="jx-work-status" role="alert">{error}</p>}
    {notice && <p className="jx-work-status" role="status">{notice}</p>}

    <div className="jx-auth-tree-body">
      {currentNodes.length > 0 ? (
        <ul className="jx-auth-tree-list" aria-label="权限项树">
          {renderTree(currentNodes)}
        </ul>
      ) : (
        <EmptyBox label={
          readOnly
            ? '当前维度下暂无已获授的权限项'
            : step > 0 && draft.menuIds.length === 0
              ? '请先在「1. 菜单权限」中勾选菜单，再配置细粒度按钮、字段与数据权限'
              : '当前已选菜单下暂无可配置的此维度资源'
        } />
      )}

      {readOnly && topTab === 'menu' && step === 4 && dataScopePlans && dataScopePlans.length > 0 && (
        <section className="jx-datascope-plan-box" aria-label="运行时行级数据权限合并规则">
          <h3>运行时数据范围合并计划（同主体内 AND 交集 · 跨主体间 OR 并集）</h3>
          <ul>
            {dataScopePlans.map(plan => (
              <li key={plan.menuId}>
                <strong>{plan.menuName}</strong>
                <Badge tone={plan.allData ? 'green' : 'blue'}>{plan.allData ? '全部数据' : '条件过滤'}</Badge>
                <span>{plan.expression}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  </div>
}
