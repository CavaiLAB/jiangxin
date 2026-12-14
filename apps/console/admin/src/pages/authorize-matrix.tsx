import { applicationManifests } from '../applications'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { ChevronDown, ChevronRight, Folder, Save } from 'lucide-react'
import type { AgentService, AppCenterItem, DataScopePlanView, GrantSet, MenuItem } from '../api'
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

function buildMenuTreeNodes(
  menus: MenuItem[],
  ceilingSet: Set<string>,
  readOnly: boolean,
  checkedFilter?: Set<string>,
  disabledAppCodes?: Set<string>,
): AuthTreeNode[] {
  const baseMenus = disabledAppCodes?.size
    ? menus.filter(m => !disabledAppCodes.has(m.appCode))
    : menus
  const filtered = checkedFilter ? baseMenus.filter(m => checkedFilter.has(m.id)) : baseMenus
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
  const appMenus = filtered.filter(m => m.systemScope === 'app' && !applicationManifests.has(m.appCode))
  const appCodes = [...new Set(appMenus.map(m => m.appCode))]
  const appGroups: AuthTreeNode[] = appCodes.map(code => {
    const appName = appMenus.find(m => m.appCode === code)?.appName ?? code
    const webRoots = (byParent.get(null) ?? []).filter(m => m.systemScope === 'app' && m.appCode === code && m.category === 'Web').map(toNode)
    const mobileRoots = (byParent.get(null) ?? []).filter(m => m.systemScope === 'app' && m.appCode === code && m.category === 'App').map(toNode)
    const sub: AuthTreeNode[] = []
    if (webRoots.length && mobileRoots.length) {
      sub.push({ id: `virtual:${code}:web`, label: 'WEB 菜单', disabled: readOnly, children: webRoots })
      sub.push({ id: `virtual:${code}:app`, label: 'APP 菜单', disabled: readOnly, children: mobileRoots })
    } else {
      sub.push(...webRoots, ...mobileRoots)
    }
    return { id: `virtual:app:${code}`, label: appName, code, disabled: readOnly, children: sub }
  }).filter(g => g.children.length > 0)

  const groups: AuthTreeNode[] = []
  if (sysRoots.length) groups.push({ id: 'virtual:XTCD', label: '平台管理后台（仅管理员准入）', code: 'mainSystem', disabled: readOnly, children: sysRoots })
  if (appGroups.length) groups.push({ id: 'virtual:YYCD', label: '客户端与业务应用菜单', disabled: readOnly, children: appGroups })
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
  applications,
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
  leading,
  trailing,
  onSave,
}: {
  subjectLabel: string
  applications?: AppCenterItem[]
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
  leading?: ReactNode
  trailing?: ReactNode
  onSave?(draft: GrantSet): Promise<void> | void
}) {
  const [topTab, setTopTab] = useState<'menu' | 'extension'>('menu')
  const [step, setStep] = useState<number>(0)
  const [draft, setDraft] = useState<GrantSet>(grant)
  const [closedIds, setClosedIds] = useState<string[]>([])

  useEffect(() => {
    setDraft(grant)
  }, [grant])

  const disabledAppCodes = new Set(
    (applications ?? []).filter(a => a.enabled === false).map(a => a.code),
  )

  const availableApps = (() => {
    const map = new Map<string, { code: string; name: string; badge?: string }>()
    for (const a of applications ?? []) {
      if (a.enabled === false) continue
      map.set(a.code, {
        code: a.code,
        name: a.name,
        badge: a.accessPolicy === 'admin_only' ? '仅管理员' : a.accessPolicy === 'all_members_default' ? '客户端' : undefined,
      })
    }
    for (const m of menus) {
      if (disabledAppCodes.has(m.appCode)) continue
      const code = m.systemScope === 'system' ? 'mainSystem' : m.appCode
      if (!map.has(code)) {
        map.set(code, {
          code,
          name: m.systemScope === 'system' ? '平台管理后台' : (m.appName || code),
          badge: m.systemScope === 'system' ? '仅管理员' : undefined,
        })
      }
    }
    return [...map.values()]
  })()

  const effectiveCeiling: GrantSet = ceiling ?? {
    menuIds: menus.map(m => m.id),
    buttonIds: menus.flatMap(m => m.buttons.map(b => b.id)),
    columnIds: menus.flatMap(m => m.columns.map(c => c.id)),
    formIds: menus.flatMap(m => m.forms.map(f => f.id)),
    dataSchemeIds: menus.flatMap(m => m.dataSchemes.map(s => s.id)),
    agentServiceIds: agentServices.map(a => a.id),
    appCodes: availableApps.map(a => a.code),
  }

  const checkedMenuSet = new Set(draft.menuIds)
  const menuById = new Map(menus.map(m => [m.id, m]))
  const menuParentMap = new Map(menus.map(m => [m.id, m.parentId]))
  const nonDirSelectedCount = menus.filter(m => m.type !== 1 && checkedMenuSet.has(m.id)).length

  const derivedMenuAppCodes = new Set(
    draft.menuIds
      .map(id => menuById.get(id))
      .filter((m): m is MenuItem => Boolean(m))
      .map(m => (m.systemScope === 'system' ? 'mainSystem' : m.appCode)),
  )
  const checkedAppCodes = new Set([...(draft.appCodes ?? []), ...derivedMenuAppCodes])

  function isAppAllowedInCeiling(appCode: string): boolean {
    if (!ceiling) return true
    if (ceiling.appCodes?.includes(appCode)) return true
    return menus.some(m => (m.systemScope === 'system' ? 'mainSystem' : m.appCode) === appCode && ceiling.menuIds.includes(m.id))
  }

  function toggleAppAccess(appCode: string, nextChecked: boolean) {
    if (readOnly) return
    setDraft(prev => {
      const nextApps = new Set(prev.appCodes ?? [])
      for (const id of prev.menuIds) {
        const m = menuById.get(id)
        if (m) nextApps.add(m.systemScope === 'system' ? 'mainSystem' : m.appCode)
      }
      if (nextChecked) {
        nextApps.add(appCode)
        return { ...prev, appCodes: [...nextApps] }
      }
      nextApps.delete(appCode)
      const remainingMenuIds = prev.menuIds.filter(id => {
        const m = menuById.get(id)
        if (!m) return false
        const code = m.systemScope === 'system' ? 'mainSystem' : m.appCode
        return code !== appCode
      })
      return { ...prev, menuIds: remainingMenuIds, appCodes: [...nextApps] }
    })
  }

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
      return buildMenuTreeNodes(menus, new Set(effectiveCeiling.menuIds), readOnly, readOnly ? checkedMenuSet : undefined, disabledAppCodes)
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

  const activeFieldKey: 'menuIds' | 'buttonIds' | 'columnIds' | 'formIds' | 'dataSchemeIds' | 'agentServiceIds' = topTab === 'extension'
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
      // 自动带上已选子菜单的所有上级目录节点，并同步已勾选菜单所属的应用准入
      const withAncestors = new Set(nextIds.filter(id => !id.startsWith('virtual:')))
      for (const id of [...withAncestors]) {
        let p = menuParentMap.get(id)
        while (p) {
          withAncestors.add(p)
          p = menuParentMap.get(p) ?? null
        }
      }
      setDraft(prev => {
        const prevMenuApps = new Set(
          prev.menuIds
            .map(id => menuById.get(id))
            .filter((m): m is MenuItem => Boolean(m))
            .map(m => (m.systemScope === 'system' ? 'mainSystem' : m.appCode)),
        )
        const nextMenuApps = new Set(
          [...withAncestors]
            .map(id => menuById.get(id))
            .filter((m): m is MenuItem => Boolean(m))
            .map(m => (m.systemScope === 'system' ? 'mainSystem' : m.appCode)),
        )
        const appOnlyCodes = (prev.appCodes ?? []).filter(code => !prevMenuApps.has(code))
        return {
          ...prev,
          menuIds: [...withAncestors],
          appCodes: [...new Set([...appOnlyCodes, ...nextMenuApps])],
        }
      })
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
        {leading}
        <Segments underline label="权限大类" options={TOP_TABS} value={topTab} change={setTopTab} />
        <span className="jx-muted">当前对象：{subjectLabel}</span>
        {maxPermissions != null && (
          <Badge tone={nonDirSelectedCount > maxPermissions ? 'red' : 'blue'}>
            功能菜单基数：{nonDirSelectedCount} / {maxPermissions}
          </Badge>
        )}
      </div>
      <div className="jx-tools">
        {trailing}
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
      {topTab === 'menu' && step === 0 && availableApps.length > 0 && (
        <div className="jx-auth-app-access-box" role="group" aria-label="应用访问准入">
          <div className="jx-auth-app-access-head">
            <span>应用级访问准入</span>
            <span className="jx-muted">普通员工默认仅开通 DSH 客户端；勾选「平台管理后台」后方可进入管理端</span>
          </div>
          <div className="jx-auth-app-access-list">
            {availableApps
              .filter(app => !readOnly || checkedAppCodes.has(app.code))
              .map(app => {
                const checked = checkedAppCodes.has(app.code)
                const allowed = isAppAllowedInCeiling(app.code)
                return (
                  <label
                    key={app.code}
                    className="jx-auth-app-chip"
                    data-checked={checked || undefined}
                    data-disabled={readOnly || !allowed || undefined}
                  >
                    {!readOnly && (
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!allowed}
                        onChange={e => toggleAppAccess(app.code, e.target.checked)}
                      />
                    )}
                    <span>{app.name}</span>
                    {app.badge && <Badge tone={app.badge === '仅管理员' ? 'amber' : 'blue'}>{app.badge}</Badge>}
                  </label>
                )
              })}
          </div>
        </div>
      )}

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
