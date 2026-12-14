import { applicationManifests } from '../applications'
import { useContext, useEffect, useId, useState, type CSSProperties } from 'react'
import { Button, Menu, Switch, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import {
  AlignJustify, AppWindow, ChevronDown, ChevronRight, Download, MoreHorizontal,
  PanelLeftOpen, Plus, RefreshCw, Search, SlidersHorizontal, Trash2,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { EnterpriseSpace, MenuItem, OperationsApi } from '../api'
import { MenuResourceConfigPanel } from './menu-resources'
import { triggerJsonDownload } from './permission-import-export'
import {
  Badge, collectSubtreeIds, EmptyBox, field, FormValidationError, IconPickerBox,
  ReadStatus, renderMenuIcon, required, Segments, SelectBox,
  SelectField, SpacePicker, Table, TableScope, TableSettings, TreeSelectField, useAction, useRead, useSpace,
  WorkbenchContext, WorkbenchForm, Workspace, type TreeOptionNode,
} from './workbench'

export const MENU_TYPE_LABELS: Record<number, string> = {
  1: '目录',
  2: '页面',
  3: '功能表单',
  4: '数据字典',
  5: '数据报表',
  6: '数字大屏',
  7: '外链',
  8: '门户看板',
  9: '协同流程',
  10: '统计报表',
  11: '移动视图',
}

const CORE_MENU_TYPES = [
  { id: '1', name: '目录' },
  { id: '2', name: '页面' },
  { id: '7', name: '外链' },
] as const

const TOP_ROOT_VALUE = '__ROOT__'
const ENCODE_PATTERN = /^(?!\.)(?!.*\.$)[A-Za-z0-9._-]+$/

export function MenusManagement({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)

  return <Workspace title="菜单管理">
    <ReadStatus state={spaces} />
    {tenant ? (
      <MenusWorkbench key={tenant} tenant={tenant} spaces={items} locked={locked} selectSpace={select} api={api} onError={onAccessError} />
    ) : !spaces.pending && <EmptyBox label="暂无企业空间" />}
  </Workspace>
}

function MenusWorkbench({ tenant, spaces, locked, selectSpace, api, onError }: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  onError(error: unknown): void
}) {
  const ctx = useContext(WorkbenchContext)
  const statusSelectId = useId()
  const [leftHidden, setLeftHidden] = useState(false)
  const [appQuery, setAppQuery] = useState('')
  const [selectedAppCode, setSelectedAppCode] = useState<string>(() => {
    if (ctx?.focusedAppCode) return ctx.focusedAppCode
    const urlApp = new URLSearchParams(location.search).get('app')
    return urlApp?.trim() || 'mainSystem'
  })
  const [category, setCategory] = useState<'Web' | 'App'>('Web')
  const [filter, setFilter] = useState<{ q: string; enabled: '' | 'true' | 'false' }>({ q: '', enabled: '' })
  const [closedIds, setClosedIds] = useState<string[]>([])
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; target?: MenuItem; parentId?: string | null } | null>(null)
  const [resourceDrawerMenuId, setResourceDrawerMenuId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<MenuItem | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const exportAction = useAction(onError)

  useEffect(() => {
    if (ctx?.focusedAppCode) {
      setSelectedAppCode(ctx.focusedAppCode)
      setCategory('Web')
      ctx.setFocusedAppCode?.('')
    }
  }, [ctx?.focusedAppCode])

  const appsCatalogState = useRead(
    api.apps ? JSON.stringify(['menus-apps', tenant]) : '',
    signal => (api.apps ? api.apps(tenant, signal) : Promise.resolve(undefined)),
    onError,
  )

  const isMainSystem = selectedAppCode === 'mainSystem'
  const effectiveCategory = isMainSystem ? 'Web' : category

  const menusState = useRead(
    JSON.stringify(['menus-mgmt', tenant, selectedAppCode, effectiveCategory]),
    signal => api.menus?.(
      tenant,
      isMainSystem
        ? { systemScope: 'system', category: 'Web' }
        : { systemScope: 'app', appCode: selectedAppCode, category: effectiveCategory },
      signal,
    ),
    onError,
  )

  const appOptions = (() => {
    const map = new Map<string, { code: string; name: string; enabled: boolean }>()
    map.set('mainSystem', { code: 'mainSystem', name: '平台管理后台', enabled: true })
    map.set('dsh_client', { code: 'dsh_client', name: 'DSH 客户端', enabled: true })
    for (const a of appsCatalogState.data?.items ?? []) {
      if (applicationManifests.has(a.code) && selectedAppCode !== a.code) continue
      map.set(a.code, { code: a.code, name: a.name, enabled: a.enabled })
    }
    for (const a of menusState.data?.apps ?? []) {
      if (applicationManifests.has(a.appCode) && selectedAppCode !== a.appCode) continue
      if (!map.has(a.appCode)) {
        map.set(a.appCode, { code: a.appCode, name: a.appName || a.appCode, enabled: a.enabled ?? true })
      }
    }
    return [...map.values()]
  })()

  const activeAppMeta = appOptions.find(a => a.code === selectedAppCode) ?? {
    code: selectedAppCode,
    name: selectedAppCode === 'mainSystem' ? '平台管理后台' : selectedAppCode,
    enabled: true,
  }

  const allItems = menusState.data?.items ?? []
  const kw = filter.q.trim().toLocaleLowerCase()
  const matchedIds = (() => {
    if (!kw && !filter.enabled) return null
    const map = new Map(allItems.map(m => [m.id, m]))
    const keep = new Set<string>()
    for (const m of allItems) {
      if (filter.enabled === 'true' && !m.enabled) continue
      if (filter.enabled === 'false' && m.enabled) continue
      if (kw && !(m.name + ' ' + m.code + ' ' + m.urlAddress).toLocaleLowerCase().includes(kw)) continue
      let cur: MenuItem | undefined = m
      while (cur) {
        keep.add(cur.id)
        cur = cur.parentId ? map.get(cur.parentId) : undefined
      }
    }
    return keep
  })()

  const filteredItems = matchedIds ? allItems.filter(m => matchedIds.has(m.id)) : allItems
  const idsSet = new Set(filteredItems.map(m => m.id))
  const byParent = new Map<string | null, MenuItem[]>()
  for (const item of filteredItems) {
    const p = item.parentId && idsSet.has(item.parentId) ? item.parentId : null
    byParent.set(p, [...(byParent.get(p) ?? []), item])
  }

  function flattenTree(parentId: string | null, depth: number): { item: MenuItem; depth: number; hasChildren: boolean }[] {
    const children = (byParent.get(parentId) ?? []).sort((a, b) => a.sortOrder - b.sortOrder)
    const rows: { item: MenuItem; depth: number; hasChildren: boolean }[] = []
    for (const child of children) {
      const grand = byParent.get(child.id) ?? []
      const hasChildren = grand.length > 0
      rows.push({ item: child, depth, hasChildren })
      if (hasChildren && (kw || !closedIds.includes(child.id))) {
        rows.push(...flattenTree(child.id, depth + 1))
      }
    }
    return rows
  }

  const flatRows = flattenTree(null, 0)
  const resourceDrawerMenu = resourceDrawerMenuId ? allItems.find(m => m.id === resourceDrawerMenuId) ?? null : null

  async function handleExportTemplate(item: MenuItem) {
    await exportAction.run(async () => {
      const tpl = api.exportMenuTemplate
        ? await api.exportMenuTemplate(tenant, item.id)
        : item
      triggerJsonDownload(`${item.code}.bm`, tpl)
    })
  }

  const appKw = appQuery.trim().toLocaleLowerCase()
  const visibleApps = appOptions.filter(a => !appKw || (a.name + ' ' + a.code).toLocaleLowerCase().includes(appKw))

  return (
    <div className="jx-directory-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" role="region" aria-label="所属应用切换">
          <header className="jx-tree-header">
            <strong>所属应用</strong>
            <button
              type="button"
              className="jx-tree-header-btn"
              aria-label="隐藏左侧分类"
              title="隐藏左侧应用栏"
              onClick={() => setLeftHidden(true)}
            >
              <AlignJustify size={15} />
            </button>
          </header>

          <div className="jx-plugin-tree-search">
            <input
              type="search"
              aria-label="搜索所属应用"
              placeholder="请输入关键词"
              value={appQuery}
              onChange={e => setAppQuery(e.target.value)}
            />
            <Search size={14} aria-hidden />
          </div>

          <ul className="jx-org-tree-list jx-plugin-tree-list" aria-label="应用菜单列表">
            {visibleApps.map(app => {
              const active = app.code === selectedAppCode
              return (
                <li key={app.code}>
                  <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                    <span className="jx-tree-expander" aria-hidden />
                    <button
                      type="button"
                      className="jx-tree-item"
                      aria-label={app.name}
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedAppCode(app.code)
                        if (app.code === 'mainSystem') setCategory('Web')
                      }}
                    >
                      <span className="jx-tree-node-icon" aria-hidden><AppWindow size={14} /></span>
                      <span className="jx-tree-node-name">{app.name}</span>
                      {!app.enabled && <Badge tone="neutral">未开通</Badge>}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </aside>
      )}

      <section className="jx-work-center" aria-label="菜单树工作区">
        <form className="jx-work-toolbar jx-search-header" onSubmit={e => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          setFilter({
            q: field(form, 'q'),
            enabled: field(form, 'enabled') as '' | 'true' | 'false',
          })
        }} onReset={() => setFilter({ q: '', enabled: '' })}>
          {leftHidden && (
            <button
              type="button"
              className="jx-plugin-expand-tree-btn"
              aria-label="展开左侧分类"
              title="展开左侧应用栏"
              onClick={() => setLeftHidden(false)}
            >
              <PanelLeftOpen size={15} />
              <span>应用</span>
            </button>
          )}
          <label>关键词<input name="q" placeholder="请输入关键词" /></label>
          <div className="jx-inline-select-field">
            <label htmlFor={statusSelectId}>状态</label>
            <SelectBox
              id={statusSelectId}
              name="enabled"
              defaultValue=""
              placeholder="请选择"
              items={[
                { id: '', name: '全部' },
                { id: 'true', name: '启用' },
                { id: 'false', name: '禁用' },
              ]}
            />
          </div>
          {(!locked || spaces.length > 1) && (
            <SpacePicker items={spaces} tenant={tenant} change={selectSpace} disabled={locked} />
          )}
          <Button type="submit" variant="primary" size="sm">查询</Button>
          <Button type="reset" size="sm" variant="outline">重置</Button>
        </form>

        <TableScope>
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-tools">
            <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setEditor({ mode: 'create', parentId: null })}>新建菜单</Button>
            {!isMainSystem && (
              <Segments
                label="终端分类"
                options={[
                  { id: 'Web', label: 'WEB 菜单' },
                  { id: 'App', label: '移动端菜单' },
                ]}
                value={category}
                change={setCategory}
              />
            )}
          </div>
          <div className="jx-tools">
            <TableSettings label="刷新菜单树" loading={menusState.reloading} onRefresh={menusState.refresh} />
          </div>
        </div>

        <ReadStatus state={menusState} />
        {exportAction.error && <p className="jx-work-status" role="alert">{exportAction.error}</p>}

    <Table label="菜单树表格" loading={menusState.reloading} columns={[
      '菜单名称', '编码', '菜单地址', '是否隐藏', '图标', '类型', '排序', '状态', '操作',
    ]} rows={flatRows.map(({ item, depth, hasChildren }) => {
      const open = !closedIds.includes(item.id)
      const isDir = item.type === 1
      const moreEntries: MenuEntry[] = isDir
        ? [{ id: 'addChild', label: '新建子级', icon: <Plus size={14} /> }]
        : [{ id: 'exportBm', label: '导出模板 (.bm)', icon: <Download size={14} /> }]
      return {
        id: item.id,
        cells: [
          <div className="jx-menu-tree-cell" style={{ '--tree-depth': depth } as CSSProperties}>
            {hasChildren ? (
              <button type="button" className="jx-tree-expander" aria-label={(open ? '折叠 ' : '展开 ') + item.name}
                aria-expanded={open} onClick={() => setClosedIds(open ? [...closedIds, item.id] : closedIds.filter(x => x !== item.id))}>
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            ) : <span className="jx-tree-expander" aria-hidden />}
            <strong>{item.name}</strong>
            {item.isMain && <Badge tone="neutral">核心</Badge>}
          </div>,
          <code className="jx-menu-id" title={item.code}>{item.code}</code>,
          <span className="jx-menu-route" title={item.urlAddress || item.pageAddress || undefined}><bdi dir="ltr">{item.urlAddress || item.pageAddress || '—'}</bdi></span>,
          item.hidden ? '是' : '否',
          renderMenuIcon(item.icon || (isDir ? 'Folder' : 'FileCode2'), 16),
          MENU_TYPE_LABELS[item.type] ?? `类型${item.type}`,
          item.sortOrder,
          <Badge tone={item.enabled ? 'green' : 'red'}>{item.enabled ? '启用' : '禁用'}</Badge>,
          <div className="jx-tools">
            <button type="button" className="jx-table-link" onClick={() => setEditor({ mode: 'edit', target: item })}>编辑</button>
            {!isDir && (
              <button type="button" className="jx-table-link"
                title="配置按钮、列表字段、表单字段与数据权限方案"
                onClick={() => setResourceDrawerMenuId(item.id)}>
                <SlidersHorizontal size={12} aria-hidden />权限资源
              </button>
            )}
            <button type="button" className="jx-remove-link" disabled={item.isMain || hasChildren}
              title={item.isMain ? '平台核心菜单禁止删除' : hasChildren ? '请先删除下级子菜单' : undefined}
              onClick={() => setDeleting(item)}>
              <Trash2 size={12} aria-hidden />删除
            </button>
            <Menu
              open={openMenuId === item.id}
              portal
              align="end"
              anchor={
                <button type="button" className="jx-table-link" aria-label={'更多菜单操作 ' + item.name}
                  aria-haspopup="menu" aria-expanded={openMenuId === item.id}
                  onClick={() => setOpenMenuId(cur => cur === item.id ? null : item.id)}>
                  更多 <MoreHorizontal size={13} />
                </button>
              }
              items={moreEntries}
              onSelect={actionId => {
                setOpenMenuId(null)
                if (actionId === 'addChild') setEditor({ mode: 'create', parentId: item.id })
                if (actionId === 'exportBm') void handleExportTemplate(item)
              }}
              onClose={() => setOpenMenuId(null)}
            />
          </div>,
        ],
      }
    })} />
        </TableScope>

    {editor && (
      <MenuFormModal
        api={api}
        tenant={tenant}
        targetAppCode={selectedAppCode}
        targetAppName={activeAppMeta.name}
        targetCategory={effectiveCategory}
        allMenus={allItems}
        editing={editor.target}
        defaultParentId={editor.parentId ?? null}
        close={() => setEditor(null)}
        saved={() => menusState.refresh()}
        onError={onError}
      />
    )}

    {resourceDrawerMenu && (
      <MenuResourceDrawer
        api={api}
        tenant={tenant}
        menu={resourceDrawerMenu}
        close={() => setResourceDrawerMenuId(null)}
        onChanged={menusState.refresh}
        onError={onError}
      />
    )}

    {deleting && (
      <WorkbenchForm title="删除菜单" close={() => setDeleting(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteMenu)(tenant, deleting.id)
        menusState.refresh()
      }}>
        <p>确认删除菜单「{deleting.name} ({deleting.code})」？（挂载的权限资源将一并移除）</p>
      </WorkbenchForm>
    )}
      </section>
    </div>
  )
}

function MenuResourceDrawer({ api, tenant, menu, close, onChanged, onError }: {
  api: Partial<OperationsApi>; tenant: string; menu: MenuItem
  close(): void; onChanged(): void; onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  return <Drawer open={active} title={`权限资源管理 · ${menu.name}`} onClose={close} closeLabel="关闭权限资源抽屉" width="min(960px, 96vw)">
    <MenuResourceConfigPanel api={api} tenant={tenant} menu={menu} onChanged={onChanged} onError={onError} />
  </Drawer>
}

function toParentMenuTreeNodes(menus: MenuItem[], excludeRootId?: string): TreeOptionNode[] {
  const directories = menus.filter(m => m.type === 1)
  const excluded = excludeRootId ? collectSubtreeIds(directories, excludeRootId) : new Set<string>()
  return [...directories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter(m => !excluded.has(m.id))
    .map(m => ({
      id: m.id,
      parentId: m.parentId,
      name: m.name,
      icon: renderMenuIcon(m.icon || 'Folder', 15),
    }))
}

function MenuFormModal({
  api, tenant, targetAppCode, targetAppName, targetCategory, allMenus, editing, defaultParentId, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  targetAppCode: string
  targetAppName: string
  targetCategory: 'Web' | 'App'
  allMenus: MenuItem[]
  editing?: MenuItem
  defaultParentId: string | null
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const iconFieldId = useId()
  const urlInputId = useId()
  const pageInputId = useId()

  const [parentId, setParentId] = useState<string>(() => {
    if (editing) return editing.parentId ?? TOP_ROOT_VALUE
    return defaultParentId ?? ''
  })
  const [icon, setIcon] = useState<string>(editing?.icon ?? '')
  const [type, setType] = useState<number | ''>(() => (editing ? editing.type : ''))
  const [linkTarget, setLinkTarget] = useState<'_self' | '_blank'>(editing?.linkTarget ?? '_self')
  const [enabled, setEnabled] = useState<boolean>(editing?.enabled ?? true)
  const [hidden, setHidden] = useState<boolean>(editing?.hidden ?? false)

  const dirTreeNodes = toParentMenuTreeNodes(allMenus, editing?.id)
  const typeOptions = type !== '' && !CORE_MENU_TYPES.some(t => Number(t.id) === type)
    ? [...CORE_MENU_TYPES, { id: String(type), name: MENU_TYPE_LABELS[type] ?? `类型${type}` }]
    : CORE_MENU_TYPES

  const showRouteAddress = type === 2 || (type === 7 && linkTarget === '_self')
  const showPageAddress = type === 2 || type === 7

  return <WorkbenchForm title={editing ? '编辑菜单' : '新建菜单'} submitLabel="确定" close={close} onError={onError} submit={async form => {
    if (!parentId) {
      throw new FormValidationError('请选择上级菜单。')
    }
    const name = field(form, 'name')
    const code = field(form, 'code')
    if (!ENCODE_PATTERN.test(code)) {
      throw new FormValidationError('编码只能输入英文、数字、小数点、下划线或连字符，且小数点不能放在首尾。')
    }
    if (!icon) {
      throw new FormValidationError('请选择菜单图标。')
    }
    if (type === '') {
      throw new FormValidationError('请选择菜单类型。')
    }

    const rawUrl = showRouteAddress ? field(form, 'urlAddress') : ''
    const rawPage = showPageAddress ? field(form, 'pageAddress') : ''
    if (type === 7 && rawPage && !/^https?:\/\//i.test(rawPage)) {
      throw new FormValidationError('外链页面地址须以 http:// 或 https:// 开头。')
    }

    const normalizedUrl = showRouteAddress && rawUrl
      ? (rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`)
      : (type === 7 ? rawPage : '')

    const resolvedAppCode = editing?.appCode ?? targetAppCode
    const resolvedScope = editing?.systemScope ?? (resolvedAppCode === 'mainSystem' ? 'system' : 'app')
    await required(api.saveMenu)(tenant, {
      parentId: parentId === TOP_ROOT_VALUE ? null : parentId,
      systemScope: resolvedScope,
      appCode: resolvedScope === 'system' ? 'mainSystem' : resolvedAppCode,
      appName: editing?.appName ?? targetAppName,
      category: editing?.category ?? targetCategory,
      name,
      code,
      icon,
      iconColor: '',
      type,
      urlAddress: normalizedUrl,
      pageAddress: rawPage,
      linkTarget: type === 7 ? linkTarget : '_self',
      moduleRef: editing?.moduleRef ?? null,
      sortOrder: Number(field(form, 'sortOrder') || '0'),
      enabled,
      hidden,
      description: field(form, 'description'),
    }, editing?.id)
    saved()
  }}>
    <div className="jx-h-form">
      <TreeSelectField
        label="上级"
        nodes={dirTreeNodes}
        value={parentId}
        placeholder="请选择"
        rootOptionLabel="顶级节点"
        rootOptionValue={TOP_ROOT_VALUE}
        rootAsParent
        required
        change={next => setParentId(next)}
      />
      <label><span className="jx-h-label" data-required>名称</span><input name="name" defaultValue={editing?.name ?? ''} maxLength={50} required placeholder="请输入" /></label>
      <label><span className="jx-h-label" data-required>编码</span><input name="code" defaultValue={editing?.code ?? ''} maxLength={50} required placeholder="请输入" /></label>
      <div className="jx-field">
        <label htmlFor={iconFieldId} data-required>图标</label>
        <IconPickerBox
          id={iconFieldId}
          value={icon}
          change={next => setIcon(next)}
          placeholder="请选择"
        />
      </div>
      <SelectField
        label="类型"
        items={typeOptions}
        value={type === '' ? '' : String(type)}
        placeholder="请选择"
        required
        change={v => {
          const nextType = Number(v)
          setType(nextType)
          if (nextType !== 7) setLinkTarget('_self')
        }}
      />

      {showRouteAddress && (
        <div className="jx-field">
          <label htmlFor={urlInputId} data-required>路由地址</label>
          <div className="jx-input-addon-group">
            <span className="jx-input-addon-prefix">/</span>
            <input
              id={urlInputId}
              name="urlAddress"
              defaultValue={(editing?.urlAddress ?? '').replace(/^\/+/, '')}
              required
              placeholder="请输入"
            />
          </div>
        </div>
      )}

      {showPageAddress && (
        <div className="jx-field">
          <label htmlFor={pageInputId} data-required>页面地址</label>
          <div className="jx-input-addon-group">
            {type === 2 && <span className="jx-input-addon-prefix">@/views/</span>}
            <input
              id={pageInputId}
              name="pageAddress"
              defaultValue={type === 2 ? (editing?.pageAddress ?? '').replace(/^@\/views\//, '') : (editing?.pageAddress || editing?.urlAddress || '')}
              required
              placeholder={type === 7 ? '请输入（以 http:// 或 https:// 开头）' : '请输入'}
            />
            {type === 7 && (
              <span className="jx-input-addon-suffix">
                <SelectBox
                  ariaLabel="外链打开方式"
                  compact
                  value={linkTarget}
                  change={v => setLinkTarget(v as '_self' | '_blank')}
                  items={[
                    { id: '_self', name: '_self' },
                    { id: '_blank', name: '_blank' },
                  ]}
                />
              </span>
            )}
          </div>
        </div>
      )}

      <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" min={0} max={999999} defaultValue={String(editing?.sortOrder ?? 0)} placeholder="请输入" /></label>
      <div className="jx-h-row">
        <span className="jx-h-label">状态</span>
        <div><Switch checked={enabled} onChange={setEnabled} label="状态" /></div>
      </div>
      <div className="jx-h-row">
        <span className="jx-h-label">隐藏</span>
        <div><Switch checked={hidden} onChange={setHidden} label="隐藏" /></div>
      </div>
      <label><span className="jx-h-label">说明</span><textarea name="description" rows={4} defaultValue={editing?.description ?? ''} placeholder="请输入" /></label>
    </div>
  </WorkbenchForm>
}
