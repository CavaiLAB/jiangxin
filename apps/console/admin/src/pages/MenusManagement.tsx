import { useContext, useState, type CSSProperties } from 'react'
import { Button, Menu, Modal, Switch, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import { Drawer } from '@jx/ui-kit'
import {
  ChevronDown, ChevronRight, Download, FileCode2, Folder, MoreHorizontal,
  Plus, RefreshCw, SlidersHorizontal, Trash2, Upload,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { MenuItem, OperationsApi } from '../api'
import { MenuResourceConfigPanel } from './menu-resources'
import { triggerJsonDownload } from './permission-import-export'
import {
  Badge, EmptyBox, field, PermissionSpaceBar, ReadStatus,
  required, Segments, SelectField, Table, useAction, useRead, useSpace,
  WorkbenchContext, WorkbenchForm, Workspace,
} from './workbench'

export const MENU_TYPE_LABELS: Record<number, string> = {
  1: '目录',
  2: '页面',
  3: '功能表单',
  4: '数据字典',
  5: '数据报表',
  6: '数字大屏',
  7: '外部链接',
  8: '门户看板',
  9: '协同流程',
  10: '统计报表',
  11: '移动视图',
}

const SYSTEM_TYPES = [1, 2, 7] as const
const APP_WEB_TYPES = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const
const APP_MOBILE_TYPES = [1, 3, 5, 7, 8, 9, 10, 11] as const

type ScopeTab = 'system_web' | 'app_web' | 'app_mobile'

export function MenusManagement({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  const [viewMode, setViewMode] = useState<'tree' | 'resources'>('tree')

  return <Workspace title="菜单管理">
    <PermissionSpaceBar
      items={items}
      tenant={tenant}
      locked={locked}
      select={select}
      left={
        <Segments
          label="菜单与资源视图"
          options={[
            { id: 'tree', label: '菜单树管理' },
            { id: 'resources', label: '权限资源配置' },
          ] as const}
          value={viewMode}
          change={setViewMode}
        />
      }
    />
    <ReadStatus state={spaces} />
    {tenant ? (
      <MenusWorkbench key={tenant} tenant={tenant} api={api} viewMode={viewMode} onError={onAccessError} />
    ) : !spaces.pending && <EmptyBox label="暂无企业空间" />}
  </Workspace>
}

function MenusWorkbench({ tenant, api, viewMode, onError }: {
  tenant: string
  api: Partial<OperationsApi>
  viewMode: 'tree' | 'resources'
  onError(error: unknown): void
}) {
  const [scopeTab, setScopeTab] = useState<ScopeTab>('system_web')
  const [filter, setFilter] = useState<{ q: string; enabled: '' | 'true' | 'false' }>({ q: '', enabled: '' })
  const [closedIds, setClosedIds] = useState<string[]>([])
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; target?: MenuItem; parentId?: string | null } | null>(null)
  const [resourceDrawerMenuId, setResourceDrawerMenuId] = useState<string | null>(null)
  const [selectedResourceMenuId, setSelectedResourceMenuId] = useState<string>('')
  const [importOpen, setImportOpen] = useState(false)
  const [deleting, setDeleting] = useState<MenuItem | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const exportAction = useAction(onError)

  const systemScope: 'system' | 'app' = scopeTab === 'system_web' ? 'system' : 'app'
  const category: 'Web' | 'App' = scopeTab === 'app_mobile' ? 'App' : 'Web'

  const menusState = useRead(
    JSON.stringify(['menus-mgmt', tenant, systemScope, category]),
    signal => api.menus?.(tenant, { systemScope, category }, signal),
    onError,
  )

  const allItems = menusState.data?.items ?? []
  const kw = filter.q.trim().toLocaleLowerCase()
  const filteredItems = allItems.filter(m => {
    if (filter.enabled === 'true' && !m.enabled) return false
    if (filter.enabled === 'false' && m.enabled) return false
    if (!kw) return true
    return (m.name + ' ' + m.code + ' ' + m.urlAddress).toLocaleLowerCase().includes(kw)
  })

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
  const leafMenus = allItems.filter(m => m.type !== 1)
  const activeResourceMenu = allItems.find(m => m.id === selectedResourceMenuId) ?? leafMenus[0] ?? allItems[0]

  async function handleExportTemplate(item: MenuItem) {
    await exportAction.run(async () => {
      const tpl = api.exportMenuTemplate
        ? await api.exportMenuTemplate(tenant, item.id)
        : item
      triggerJsonDownload(`${item.code}.bm`, tpl)
    })
  }

  return <>
    <div className="jx-work-toolbar jx-underline-toolbar">
      <Segments underline label="菜单归属端" options={[
        { id: 'system_web', label: '系统菜单 (Web)' },
        { id: 'app_web', label: '业务应用菜单 (Web)' },
        { id: 'app_mobile', label: '业务应用菜单 (App)' },
      ] as const} value={scopeTab} change={next => { setScopeTab(next); setClosedIds([]) }} />
      {viewMode === 'tree' && (
        <div className="jx-tools">
          <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setEditor({ mode: 'create', parentId: null })}>新建菜单</Button>
          <Button variant="outline" size="sm" icon={<Upload size={14} />} onClick={() => setImportOpen(true)}>导入模板 (.bm)</Button>
          <Button size="sm" variant="ghost" aria-label="刷新菜单树" title="刷新菜单树" onClick={menusState.refresh} icon={<RefreshCw size={14} />} />
        </div>
      )}
    </div>

    <ReadStatus state={menusState} />
    {exportAction.error && <p className="jx-work-status" role="alert">{exportAction.error}</p>}

    {viewMode === 'tree' ? <>
      <form className="jx-work-toolbar jx-search-header" onSubmit={e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        setFilter({
          q: field(form, 'q'),
          enabled: field(form, 'enabled') as '' | 'true' | 'false',
        })
      }} onReset={() => setFilter({ q: '', enabled: '' })}>
        <label>关键词<input name="q" placeholder="搜索菜单名称、编码或路由地址" /></label>
        <label>状态<select name="enabled" defaultValue="">
          <option value="">全部</option>
          <option value="true">启用</option>
          <option value="false">停用</option>
        </select></label>
        <Button type="submit" variant="primary" size="sm">查询</Button>
        <Button type="reset" size="sm" variant="outline">重置</Button>
      </form>

      <Table label="菜单树表格" columns={[
        '菜单名称', '编码', '路由地址', '隐藏', '类型', '排序', '状态', '操作',
      ]} rows={flatRows.map(({ item, depth, hasChildren }) => {
        const open = !closedIds.includes(item.id)
        const moreEntries: MenuEntry[] = [
          ...(item.type === 1 ? [{ id: 'addChild', label: '新建子级', icon: <Plus size={14} /> }] : []),
          { id: 'exportBm', label: '导出模板 (.bm)', icon: <Download size={14} /> },
        ]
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
              {item.type === 1 ? <Folder size={14} className="jx-tree-node-icon" aria-hidden /> : <FileCode2 size={14} className="jx-tree-node-icon" aria-hidden />}
              <strong>{item.name}</strong>
              {item.isMain && <Badge tone="neutral">核心</Badge>}
            </div>,
            <code>{item.code}</code>,
            item.urlAddress || item.pageAddress || '—',
            item.hidden ? <Badge tone="amber">是</Badge> : '否',
            <Badge tone={item.type === 1 ? 'neutral' : 'blue'}>{MENU_TYPE_LABELS[item.type] ?? `类型${item.type}`}</Badge>,
            item.sortOrder,
            <Badge tone={item.enabled ? 'green' : 'neutral'}>{item.enabled ? '启用' : '停用'}</Badge>,
            <div className="jx-tools">
              <button type="button" className="jx-table-link" onClick={() => setEditor({ mode: 'edit', target: item })}>编辑</button>
              <button type="button" className="jx-table-link" disabled={item.type === 1}
                title={item.type === 1 ? '目录节点无页面级资源' : '配置按钮、字段与数据权限方案'}
                onClick={() => setResourceDrawerMenuId(item.id)}>
                <SlidersHorizontal size={12} aria-hidden />权限资源
              </button>
              <button type="button" className="jx-remove-link" disabled={item.isMain}
                title={item.isMain ? '平台核心菜单禁止删除' : undefined}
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
    </> : (
      <div className="jx-two-split jx-rbac-split">
        <aside className="jx-tree-pane jx-org-tree-pane" aria-label="权限资源菜单目录">
          <header className="jx-tree-header"><strong>选择功能菜单</strong></header>
          <ul className="jx-org-tree-list">
            {flatRows.map(({ item, depth }) => {
              const selected = activeResourceMenu?.id === item.id
              return <li key={item.id}>
                <div className="jx-tree-row" data-selected={selected || undefined} style={{ '--tree-depth': depth } as CSSProperties}>
                  <button type="button" className="jx-tree-item" aria-pressed={selected} onClick={() => setSelectedResourceMenuId(item.id)}>
                    <span className="jx-tree-node-icon" aria-hidden>
                      {item.type === 1 ? <Folder size={14} /> : <FileCode2 size={14} />}
                    </span>
                    <span className="jx-tree-node-name">{item.name}</span>
                    {item.type === 1 && <Badge tone="neutral">目录</Badge>}
                  </button>
                </div>
              </li>
            })}
          </ul>
        </aside>
        <section className="jx-work-center" aria-label="菜单四维权限资源">
          {activeResourceMenu ? (
            <MenuResourceConfigPanel
              key={activeResourceMenu.id}
              api={api}
              tenant={tenant}
              menu={activeResourceMenu}
              onChanged={menusState.refresh}
              onError={onError}
            />
          ) : <EmptyBox label="请选择左侧菜单配置权限资源" />}
        </section>
      </div>
    )}

    {editor && (
      <MenuFormModal
        api={api}
        tenant={tenant}
        systemScope={systemScope}
        category={category}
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

    {importOpen && (
      <MenuTemplateImportModal
        api={api}
        tenant={tenant}
        systemScope={systemScope}
        category={category}
        directories={allItems.filter(m => m.type === 1)}
        close={() => setImportOpen(false)}
        saved={() => menusState.refresh()}
        onError={onError}
      />
    )}

    {deleting && (
      <WorkbenchForm title="删除菜单" close={() => setDeleting(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteMenu)(tenant, deleting.id)
        menusState.refresh()
      }}>
        <p>确认删除菜单「{deleting.name} ({deleting.code})」？（其子菜单及挂载的权限资源将一并移除）</p>
      </WorkbenchForm>
    )}
  </>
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

function MenuFormModal({
  api, tenant, systemScope, category, allMenus, editing, defaultParentId, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  systemScope: 'system' | 'app'
  category: 'Web' | 'App'
  allMenus: MenuItem[]
  editing?: MenuItem
  defaultParentId: string | null
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const [parentId, setParentId] = useState<string>(editing ? (editing.parentId ?? '') : (defaultParentId ?? ''))
  const appMobileRootLocked = systemScope === 'app' && category === 'App' && !parentId
  const allowedTypes: readonly number[] = systemScope === 'system'
    ? SYSTEM_TYPES
    : category === 'App'
      ? (appMobileRootLocked ? [1] : APP_MOBILE_TYPES)
      : APP_WEB_TYPES

  const [type, setType] = useState<number>(() => {
    if (appMobileRootLocked) return 1
    if (editing && allowedTypes.includes(editing.type)) return editing.type
    return parentId ? (allowedTypes.find(t => t !== 1) ?? allowedTypes[0]!) : 1
  })
  const [linkTarget, setLinkTarget] = useState<'_self' | '_blank'>(editing?.linkTarget ?? '_self')
  const [enabled, setEnabled] = useState<boolean>(editing?.enabled ?? true)
  const [hidden, setHidden] = useState<boolean>(editing?.hidden ?? false)

  const directories = allMenus.filter(m => m.type === 1 && m.id !== editing?.id)

  return <WorkbenchForm title={editing ? '编辑菜单' : '新建菜单'} wide close={close} onError={onError} submit={async form => {
    await required(api.saveMenu)(tenant, {
      parentId: parentId || null,
      systemScope,
      appCode: editing?.appCode ?? (systemScope === 'app' ? 'default-app' : 'system'),
      appName: editing?.appName ?? (systemScope === 'app' ? '工业业务应用' : '平台控制台'),
      category,
      name: field(form, 'name'),
      code: field(form, 'code'),
      icon: field(form, 'icon') || 'Folder',
      type: appMobileRootLocked ? 1 : type,
      urlAddress: field(form, 'urlAddress'),
      pageAddress: field(form, 'pageAddress'),
      linkTarget,
      moduleRef: field(form, 'moduleRef') || null,
      sortOrder: Number(field(form, 'sortOrder') || '0'),
      enabled,
      hidden,
      description: field(form, 'description'),
    }, editing?.id)
    saved()
  }}>
    <div className="jx-two-col-form">
      <SelectField label="上级菜单" items={directories} value={parentId} empty="顶级节点" change={nextParent => {
        setParentId(nextParent)
        if (systemScope === 'app' && category === 'App' && !nextParent) setType(1)
      }} />
      <SelectField
        label={appMobileRootLocked ? '菜单类型（App 顶级节点固定为目录）' : '菜单类型 *'}
        items={allowedTypes.map(id => ({ id: String(id), name: MENU_TYPE_LABELS[id] ?? String(id) }))}
        value={String(appMobileRootLocked ? 1 : type)}
        disabled={appMobileRootLocked}
        change={v => setType(Number(v))}
        required
      />
      <label>菜单名称 *<input name="name" defaultValue={editing?.name ?? ''} required placeholder="请输入菜单显示名称" /></label>
      <label>菜单编码 *<input name="code" defaultValue={editing?.code ?? ''} required placeholder="全局唯一编码，如 mes.workOrder" /></label>
      <label>路由地址<input name="urlAddress" defaultValue={editing?.urlAddress ?? ''} placeholder={type === 7 ? 'https://...' : '/admin/?section=...'} /></label>
      <label>组件路径 / 关联模块<input name="pageAddress" defaultValue={editing?.pageAddress ?? ''} placeholder="选填，前端视图路径或资源标识" /></label>
      {type === 7 && (
        <label>外链打开方式<select value={linkTarget} onChange={e => setLinkTarget(e.target.value as '_self' | '_blank')}>
          <option value="_self">工作区内嵌打开 (_self)</option>
          <option value="_blank">浏览器新标签页打开 (_blank)</option>
        </select></label>
      )}
      {type !== 1 && type !== 2 && type !== 7 && (
        <label>关联业务模型 ID<input name="moduleRef" defaultValue={editing?.moduleRef ?? ''} placeholder="关联表单 / 报表 / 门户标识" /></label>
      )}
      <label>菜单图标<input name="icon" defaultValue={editing?.icon ?? ''} placeholder="Lucide 图标名，如 ShieldCheck" /></label>
      <label>排序<input type="number" name="sortOrder" defaultValue={String(editing?.sortOrder ?? 10)} /></label>
    </div>

    <div className="jx-tools">
      <Switch checked={enabled} onChange={setEnabled} label="启用菜单" />
      <Switch checked={hidden} onChange={setHidden} label="在导航栏中隐藏" />
    </div>
    <label>说明<textarea name="description" defaultValue={editing?.description ?? ''} placeholder="选填，菜单用途与权限边界说明" /></label>
  </WorkbenchForm>
}

function MenuTemplateImportModal({
  api, tenant, systemScope, category, directories, close, saved, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  systemScope: 'system' | 'app'
  category: 'Web' | 'App'
  directories: MenuItem[]
  close(): void
  saved(): void
  onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const [parentId, setParentId] = useState('')
  const [strategy, setStrategy] = useState<0 | 1>(0)
  const [templateJson, setTemplateJson] = useState('')
  const [fileName, setFileName] = useState('')
  const [localError, setLocalError] = useState('')
  const action = useAction(onError)

  async function onFileChange(file: File | undefined) {
    if (!file) return
    const text = await file.text()
    setFileName(file.name)
    setTemplateJson(text)
    setLocalError('')
  }

  function submit() {
    if (!templateJson.trim()) {
      setLocalError('请上传 .bm 菜单模板文件或粘贴模板 JSON。')
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(templateJson)
    } catch {
      setLocalError('模板文件不是合法的 JSON 格式。')
      return
    }
    const parsedObj = parsed as { menu?: MenuItem } & Partial<MenuItem>
    const menuPayload = (parsedObj.menu ?? parsedObj) as MenuItem
    setLocalError('')
    void action.run(async () => {
      await required(api.importMenuTemplate)(tenant, {
        parentId: parentId || null,
        systemScope,
        category,
        conflictMode: strategy === 0 ? 'skip' : 'append',
        template: menuPayload,
      })
      saved()
      close()
    })
  }

  return <Modal open={active} title="导入菜单模板 (.bm)" closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-wide">
    <div className="jx-work-form">
      <SelectField label="挂载上级目录" items={directories} value={parentId} change={setParentId} empty="顶级节点" />
      <fieldset className="jx-check-list">
        <legend>编码或名称重复时处理方式</legend>
        <label><input type="radio" name="bmStrategy" checked={strategy === 0} onChange={() => setStrategy(0)} />跳过（保留现有菜单，忽略冲突项）</label>
        <label><input type="radio" name="bmStrategy" checked={strategy === 1} onChange={() => setStrategy(1)} />追加（自动追加随机副本后缀导入）</label>
      </fieldset>

      <label>
        选择 <code>.bm</code> / <code>.json</code> 菜单模板文件
        <input type="file" aria-label="上传菜单模板文件" accept=".bm,.json,application/json" onChange={e => void onFileChange(e.target.files?.[0])} />
      </label>
      {fileName && <small className="jx-muted">已加载文件：{fileName}</small>}

      <label>
        模板 JSON 内容预览 / 粘贴
        <textarea rows={6} value={templateJson} onChange={e => setTemplateJson(e.target.value)} placeholder='{"name":"生产工单","code":"mes.order","type":3,"buttons":[]}' />
      </label>

      {(localError || action.error) && <p role="alert">{localError || action.error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={action.busy} onClick={submit}>
          {action.busy ? '正在导入…' : '开始导入'}
        </Button>
      </div>
    </div>
  </Modal>
}
