import { useContext, useState } from 'react'
import { Button, Modal, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { Braces, CheckSquare, Plus, Sparkles, Trash2 } from 'lucide-react'
import type {
  DataConditionGroup, DataConditionRow, MenuButton, MenuDataScheme,
  MenuField, MenuFieldInput, MenuItem, OperationsApi,
} from '../api'
import {
  Badge, CheckList, EmptyBox, field, PortalContainerProvider, ReadStatus, required,
  Segments, SelectBox, SelectField, Table, useAction, useRead, WorkbenchContext, WorkbenchForm,
} from './workbench'

export const SYSTEM_RUNTIME_VARS: readonly { id: string; label: string }[] = [
  { id: '@currentTime', label: '@currentTime（当前时间）' },
  { id: '@userId', label: '@userId（当前用户）' },
  { id: '@userAndSub', label: '@userAndSub（当前用户及直接下属）' },
  { id: '@userAndProgeny', label: '@userAndProgeny（当前用户及所有子孙下属）' },
  { id: '@organizeId', label: '@organizeId（当前主组织）' },
  { id: '@organizeAndSub', label: '@organizeAndSub（当前组织及直接下级）' },
  { id: '@organizeAndProgeny', label: '@organizeAndProgeny（当前组织及所有子孙组织）' },
  { id: '@positionId', label: '@positionId（当前岗位）' },
  { id: '@positionAndSub', label: '@positionAndSub（当前岗位及直接下级）' },
  { id: '@positionAndProgeny', label: '@positionAndProgeny（当前岗位及所有子孙岗位）' },
]

const STRING_OPERATORS = [
  { id: '==', label: '等于 (==)' },
  { id: '<>', label: '不等于 (<>)' },
  { id: 'like', label: '包含 (like)' },
  { id: 'notLike', label: '不包含 (notLike)' },
  { id: 'in', label: '属于集合 (in)' },
  { id: 'notIn', label: '不属于集合 (notIn)' },
  { id: 'null', label: '为空 (is null)' },
  { id: 'notNull', label: '不为空 (not null)' },
] as const

const NUMERIC_DATE_OPERATORS = [
  { id: '==', label: '等于 (==)' },
  { id: '<>', label: '不等于 (<>)' },
  { id: '>', label: '大于 (>)' },
  { id: '>=', label: '大于等于 (>=)' },
  { id: '<', label: '小于 (<)' },
  { id: '<=', label: '小于等于 (<=)' },
  { id: 'between', label: '介于区间 (between)' },
  { id: 'null', label: '为空 (is null)' },
  { id: 'notNull', label: '不为空 (not null)' },
] as const

function operatorsForFieldType(fieldType: string) {
  if (['int', 'bigint', 'decimal', 'datetime', 'date', 'number'].includes(fieldType)) {
    return NUMERIC_DATE_OPERATORS
  }
  return STRING_OPERATORS
}

const fieldRuleLabels: Record<0 | 1 | 2, string> = {
  0: '主表规则',
  1: '副表规则',
  2: '子表规则',
}

type ResourceTab = 'button' | 'column' | 'form' | 'data'

function resourceTabsForMenuType(type: number): { id: ResourceTab; label: string }[] {
  if (type === 1) return []
  if (type === 2 || type === 3) {
    return [
      { id: 'button', label: '动作（按钮权限）' },
      { id: 'column', label: '列表字段' },
      { id: 'form', label: '表单字段' },
      { id: 'data', label: '数据权限' },
    ]
  }
  if (type === 5 || type === 6) {
    return [
      { id: 'button', label: '动作（按钮权限）' },
      { id: 'column', label: '列表字段' },
      { id: 'data', label: '数据权限' },
    ]
  }
  return [{ id: 'button', label: '动作（按钮权限）' }]
}

export function MenuResourceConfigPanel({
  api, tenant, menu, onChanged, onError,
}: {
  api: Partial<OperationsApi>
  tenant: string
  menu: MenuItem
  onChanged(): void
  onError(error: unknown): void
}) {
  const tabs = resourceTabsForMenuType(menu.type)
  const [activeTab, setActiveTab] = useState<ResourceTab>('button')
  const tab = tabs.some(t => t.id === activeTab) ? activeTab : (tabs[0]?.id ?? 'button')

  const [btnEditor, setBtnEditor] = useState<MenuButton | 'new' | null>(null)
  const [pickActionsOpen, setPickActionsOpen] = useState(false)
  const [deletingBtn, setDeletingBtn] = useState<MenuButton | null>(null)

  const [fieldEditor, setFieldEditor] = useState<{ kind: 'column' | 'form'; target?: MenuField } | null>(null)
  const [batchJsonKind, setBatchJsonKind] = useState<'column' | 'form' | null>(null)
  const [deletingField, setDeletingField] = useState<{ kind: 'column' | 'form'; target: MenuField } | null>(null)

  const [schemeEditor, setSchemeEditor] = useState<MenuDataScheme | 'new' | null>(null)
  const [deletingScheme, setDeletingScheme] = useState<MenuDataScheme | null>(null)
  const presetAction = useAction(onError)

  if (!tabs.length) {
    return <EmptyBox label={`「${menu.name}」为目录节点，目录本身不挂载页面级按钮、字段或数据权限资源`} />
  }

  const currentFields = tab === 'form' ? menu.forms : menu.columns
  const currentFieldKind: 'column' | 'form' = tab === 'form' ? 'form' : 'column'

  return <div className="jx-resource-panel">
    <div className="jx-work-toolbar jx-underline-toolbar">
      <Segments underline label="菜单权限资源维度" options={tabs} value={tab} change={setActiveTab} />
      <span className="jx-muted">当前菜单：{menu.name}（<code>{menu.code}</code>）</span>
    </div>

    {tab === 'button' && <>
      <div className="jx-work-toolbar jx-table-action-bar">
        <div className="jx-tools">
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setBtnEditor('new')}>新建动作</Button>
          <Button variant="outline" size="sm" icon={<CheckSquare size={14} />} onClick={() => setPickActionsOpen(true)}>从动作管理选取</Button>
        </div>
      </div>
      <Table label="菜单动作权限列表" columns={['序号', '动作名称', '动作编码', '排序', '状态', '说明', '操作']} rows={menu.buttons.map((b, idx) => ({
        id: b.id,
        cells: [
          idx + 1,
          <div className="jx-tools"><strong>{b.name}</strong>{b.isMain && <Badge tone="neutral">内置</Badge>}</div>,
          <code>{b.code}</code>,
          b.sortOrder,
          <Badge tone={b.enabled ? 'green' : 'neutral'}>{b.enabled ? '启用' : '停用'}</Badge>,
          b.description || '—',
          <div className="jx-tools">
            <button type="button" className="jx-table-link" onClick={() => setBtnEditor(b)}>编辑</button>
            <button type="button" className="jx-remove-link" disabled={b.isMain} onClick={() => setDeletingBtn(b)}>删除</button>
          </div>,
        ],
      }))} />
    </>}

    {(tab === 'column' || tab === 'form') && <>
      <div className="jx-work-toolbar jx-table-action-bar">
        <div className="jx-tools">
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setFieldEditor({ kind: currentFieldKind })}>
            新建{tab === 'column' ? '列表字段' : '表单字段'}
          </Button>
          <Button variant="outline" size="sm" icon={<Braces size={14} />} onClick={() => setBatchJsonKind(currentFieldKind)}>
            JSON 批量新增
          </Button>
        </div>
      </div>
      <Table label={tab === 'column' ? '列表字段权限列表' : '表单字段权限列表'} columns={[
        '序号', '字段编码', '字段名称', '绑定数据库表', '字段规则', '数据类型', '状态', '操作',
      ]} rows={currentFields.map((f, idx) => ({
        id: f.id,
        cells: [
          idx + 1,
          <code>{f.code}</code>,
          <strong>{f.name}</strong>,
          f.bindTable || '—',
          <>{fieldRuleLabels[f.fieldRule] ?? '主表规则'}{f.fieldRule === 2 && f.childTableKey && <small>子表：{f.childTableKey}</small>}</>,
          <code>{f.fieldType}</code>,
          <Badge tone={f.enabled ? 'green' : 'neutral'}>{f.enabled ? '启用' : '停用'}</Badge>,
          <div className="jx-tools">
            <button type="button" className="jx-table-link" onClick={() => setFieldEditor({ kind: currentFieldKind, target: f })}>编辑</button>
            <button type="button" className="jx-remove-link" disabled={f.isMain} onClick={() => setDeletingField({ kind: currentFieldKind, target: f })}>删除</button>
          </div>,
        ],
      }))} />
    </>}

    {tab === 'data' && <>
      <div className="jx-work-toolbar jx-table-action-bar">
        <div className="jx-tools">
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setSchemeEditor('new')}>新建数据权限方案</Button>
          <Button variant="outline" size="sm" icon={<Sparkles size={14} />} disabled={presetAction.busy}
            onClick={() => void presetAction.run(async () => {
              await required(api.createPresetAllDataScheme)(tenant, menu.id)
              onChanged()
            })}>
            常用方案 · 全部数据
          </Button>
        </div>
      </div>
      {presetAction.error && <p className="jx-work-status" role="alert">{presetAction.error}</p>}
      <Table label="数据权限方案列表" columns={['序号', '方案编码', '方案名称', '过滤条件表达式', '操作']} rows={menu.dataSchemes.map((s, idx) => ({
        id: s.id,
        cells: [
          idx + 1,
          <code>{s.code}</code>,
          <div className="jx-tools"><strong>{s.name}</strong>{s.allData && <Badge tone="green">全量</Badge>}</div>,
          <span>{s.conditionText || (s.allData ? '全部数据（无行级过滤）' : '—')}</span>,
          <div className="jx-tools">
            {!s.allData && <button type="button" className="jx-table-link" onClick={() => setSchemeEditor(s)}>编辑</button>}
            <button type="button" className="jx-remove-link" disabled={s.isMain} onClick={() => setDeletingScheme(s)}>删除</button>
          </div>,
        ],
      }))} />
    </>}

    {btnEditor && (
      <MenuButtonModal
        api={api}
        tenant={tenant}
        menuId={menu.id}
        editing={btnEditor === 'new' ? undefined : btnEditor}
        close={() => setBtnEditor(null)}
        saved={onChanged}
        onError={onError}
      />
    )}

    {pickActionsOpen && (
      <PickGlobalActionsModal
        api={api}
        tenant={tenant}
        menu={menu}
        close={() => setPickActionsOpen(false)}
        saved={onChanged}
        onError={onError}
      />
    )}

    {deletingBtn && (
      <WorkbenchForm title="删除菜单动作" close={() => setDeletingBtn(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteMenuButton)(tenant, menu.id, deletingBtn.id)
        onChanged()
      }}>
        <p>确认从菜单「{menu.name}」移除动作「{deletingBtn.name} ({deletingBtn.code})」？</p>
      </WorkbenchForm>
    )}

    {fieldEditor && (
      <MenuFieldModal
        api={api}
        tenant={tenant}
        menuId={menu.id}
        kind={fieldEditor.kind}
        editing={fieldEditor.target}
        close={() => setFieldEditor(null)}
        saved={onChanged}
        onError={onError}
      />
    )}

    {batchJsonKind && (
      <BatchJsonFieldsModal
        api={api}
        tenant={tenant}
        menuId={menu.id}
        kind={batchJsonKind}
        close={() => setBatchJsonKind(null)}
        saved={onChanged}
        onError={onError}
      />
    )}

    {deletingField && (
      <WorkbenchForm title="删除字段资源" close={() => setDeletingField(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteMenuField)(tenant, menu.id, deletingField.kind, deletingField.target.id)
        onChanged()
      }}>
        <p>确认删除字段「{deletingField.target.name} ({deletingField.target.code})」？</p>
      </WorkbenchForm>
    )}

    {schemeEditor && (
      <DataSchemeConditionModal
        api={api}
        tenant={tenant}
        menu={menu}
        editing={schemeEditor === 'new' ? undefined : schemeEditor}
        close={() => setSchemeEditor(null)}
        saved={onChanged}
        onError={onError}
      />
    )}

    {deletingScheme && (
      <WorkbenchForm title="删除数据权限方案" close={() => setDeletingScheme(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteMenuDataScheme)(tenant, menu.id, deletingScheme.id)
        onChanged()
      }}>
        <p>确认删除数据权限方案「{deletingScheme.name}」？</p>
      </WorkbenchForm>
    )}
  </div>
}

function MenuButtonModal({ api, tenant, menuId, editing, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; menuId: string; editing?: MenuButton
  close(): void; saved(): void; onError(error: unknown): void
}) {
  const [enabled, setEnabled] = useState(editing?.enabled ?? true)
  return <WorkbenchForm title={editing ? '编辑菜单动作' : '新建菜单动作'} close={close} onError={onError} submit={async form => {
    await required(api.saveMenuButton)(tenant, menuId, {
      name: field(form, 'name'),
      code: field(form, 'code'),
      sortOrder: Number(field(form, 'sortOrder') || '0'),
      enabled,
      description: field(form, 'description'),
    }, editing?.id)
    saved()
  }}>
    <label>动作名称 *<input name="name" defaultValue={editing?.name ?? ''} required placeholder="例如：导出报表" /></label>
    <label>动作编码 *<input name="code" defaultValue={editing?.code ?? ''} required placeholder="例如：btn_export" /></label>
    <label>排序<input type="number" name="sortOrder" defaultValue={String(editing?.sortOrder ?? 10)} /></label>
    <Switch checked={enabled} onChange={setEnabled} label="启用该动作权限项" />
    <label>说明<textarea name="description" defaultValue={editing?.description ?? ''} /></label>
  </WorkbenchForm>
}

function PickGlobalActionsModal({ api, tenant, menu, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; menu: MenuItem
  close(): void; saved(): void; onError(error: unknown): void
}) {
  const actionsState = useRead(`pick-actions:${tenant}`, signal => api.actions?.(tenant, { limit: 200 }, signal), onError)
  const existingCodes = new Set(menu.buttons.map(b => b.code))
  const candidates = (actionsState.data?.items ?? []).map(a => ({
    id: a.id,
    name: `${a.name} (${a.code})`,
    code: a.code,
  }))
  const lockedIds = candidates.filter(c => existingCodes.has(c.code)).map(c => c.id)
  const [pickedIds, setPickedIds] = useState<string[]>([])

  return <WorkbenchForm title="从全局动作管理选取" wide close={close} onError={onError} submitLabel="导入所选动作" submit={async () => {
    const newIds = pickedIds.filter(id => !lockedIds.includes(id))
    if (!newIds.length) return
    await required(api.importMenuButtonsFromActions)(tenant, menu.id, newIds)
    saved()
  }}>
    <ReadStatus state={actionsState} />
    <CheckList
      label="勾选需要挂载到当前菜单的标准按钮动作（已存在的动作自动跳过）"
      items={candidates}
      values={[...new Set([...lockedIds, ...pickedIds])]}
      disabledIds={lockedIds}
      change={setPickedIds}
    />
  </WorkbenchForm>
}

function MenuFieldModal({ api, tenant, menuId, kind, editing, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; menuId: string; kind: 'column' | 'form'; editing?: MenuField
  close(): void; saved(): void; onError(error: unknown): void
}) {
  const [fieldRule, setFieldRule] = useState<0 | 1 | 2>(editing?.fieldRule ?? 0)
  const [fieldType, setFieldType] = useState<string>(editing?.fieldType ?? 'varchar')
  const [enabled, setEnabled] = useState<boolean>(editing?.enabled ?? true)

  return <WorkbenchForm title={(editing ? '编辑' : '新建') + (kind === 'column' ? '列表字段' : '表单字段')} wide close={close} onError={onError} submit={async form => {
    await required(api.saveMenuField)(tenant, menuId, kind, {
      code: field(form, 'code'),
      name: field(form, 'name'),
      bindTable: field(form, 'bindTable') || 'main_table',
      fieldRule,
      childTableKey: fieldRule === 2 ? (field(form, 'childTableKey') || null) : null,
      fieldType,
      sortOrder: Number(field(form, 'sortOrder') || '0'),
      enabled,
      description: field(form, 'description'),
    }, editing?.id)
    saved()
  }}>
    <div className="jx-two-col-form">
      <label>字段编码 *<input name="code" defaultValue={editing?.code ?? ''} required placeholder="如：workOrderNo" /></label>
      <label>字段名称 *<input name="name" defaultValue={editing?.name ?? ''} required placeholder="如：生产工单号" /></label>
      <label>绑定数据库表<input name="bindTable" defaultValue={editing?.bindTable ?? 'main_table'} placeholder="如：mes_work_order" /></label>
      <SelectField
        label="字段规则"
        value={String(fieldRule)}
        change={v => setFieldRule(Number(v) as 0 | 1 | 2)}
        items={[
          { id: '0', name: '主表规则（直接字段）' },
          { id: '1', name: '副表规则（扩展表关联字段）' },
          { id: '2', name: '子表规则（明细子表字段）' },
        ]}
      />
      {fieldRule === 2 && (
        <label>关联子表标识 Key *<input name="childTableKey" defaultValue={editing?.childTableKey ?? ''} required placeholder="如：tableField_items" /></label>
      )}
      <SelectField
        label="数据类型"
        value={fieldType}
        change={setFieldType}
        items={[
          { id: 'varchar', name: '字符串 (varchar)' },
          { id: 'int', name: '整型 (int)' },
          { id: 'decimal', name: '高精度数值 (decimal)' },
          { id: 'datetime', name: '日期时间 (datetime)' },
          { id: 'text', name: '长文本 (text)' },
        ]}
      />
      <label>排序<input type="number" name="sortOrder" defaultValue={String(editing?.sortOrder ?? 10)} /></label>
    </div>
    <Switch checked={enabled} onChange={setEnabled} label="启用该字段权限控制" />
    <label>说明<textarea name="description" defaultValue={editing?.description ?? ''} /></label>
  </WorkbenchForm>
}

function BatchJsonFieldsModal({ api, tenant, menuId, kind, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; menuId: string; kind: 'column' | 'form'
  close(): void; saved(): void; onError(error: unknown): void
}) {
  const [jsonText, setJsonText] = useState('[\n  { "code": "orderNo", "name": "工单编号", "fieldType": "varchar" },\n  { "code": "planQty", "name": "计划产量", "fieldType": "int" }\n]')
  const [parseErr, setParseErr] = useState('')

  return <WorkbenchForm title="JSON 批量新增字段" wide close={close} onError={onError} submitLabel="解析并批量导入" submit={async () => {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch {
      setParseErr('JSON 格式不正确，请传入对象数组。')
      throw new Error('JSON 解析失败')
    }
    if (!Array.isArray(parsed) || !parsed.length) {
      setParseErr('请提供非空的字段 JSON 数组。')
      throw new Error('数组为空')
    }
    const items: MenuFieldInput[] = parsed.map((raw: Record<string, unknown>, idx) => ({
      code: String(raw.code ?? raw.enCode ?? '').trim(),
      name: String(raw.name ?? raw.fullName ?? '').trim(),
      bindTable: String(raw.bindTable ?? 'main_table'),
      fieldRule: (Number(raw.fieldRule ?? 0) as 0 | 1 | 2),
      fieldType: String(raw.fieldType ?? 'varchar'),
      sortOrder: Number(raw.sortOrder ?? (idx + 1) * 10),
      enabled: true,
    })).filter(i => i.code && i.name)
    if (!items.length) {
      setParseErr('未能识别出包含 code/enCode 与 name/fullName 的有效字段项。')
      throw new Error('字段为空')
    }
    setParseErr('')
    await required(api.batchSaveMenuFields)(tenant, menuId, kind, items)
    saved()
  }}>
    <label>
      字段定义 JSON 数组（兼容 <code>code / name</code> 或 <code>enCode / fullName</code> 键名）
      <textarea rows={9} value={jsonText} onChange={e => setJsonText(e.target.value)} />
    </label>
    {parseErr && <p role="alert">{parseErr}</p>}
  </WorkbenchForm>
}

function DataSchemeConditionModal({ api, tenant, menu, editing, close, saved, onError }: {
  api: Partial<OperationsApi>; tenant: string; menu: MenuItem; editing?: MenuDataScheme
  close(): void; saved(): void; onError(error: unknown): void
}) {
  const active = useContext(WorkbenchContext)?.active ?? true
  const knownFields = [...menu.columns, ...menu.forms.filter(f => !menu.columns.some(c => c.code === f.code))]
  const defaultField = knownFields[0]

  const [code, setCode] = useState(editing?.code ?? '')
  const [name, setName] = useState(editing?.name ?? '')
  const [matchLogic, setMatchLogic] = useState<'and' | 'or'>(editing?.matchLogic ?? 'and')
  const [groups, setGroups] = useState<DataConditionGroup[]>(() => editing?.groups?.length ? editing.groups : [{
    logic: 'and',
    conditions: [{
      field: defaultField?.code ?? 'creatorUserId',
      fieldName: defaultField?.name ?? '创建人',
      fieldType: defaultField?.fieldType ?? 'varchar',
      symbol: '==',
      valueType: 'systemVar',
      value: '@userId',
    }],
  }])
  const [localError, setLocalError] = useState('')
  const action = useAction(onError)

  function addGroup() {
    setGroups(prev => [...prev, {
      logic: 'and',
      conditions: [{
        field: defaultField?.code ?? 'organizeId',
        fieldName: defaultField?.name ?? '所属组织',
        fieldType: defaultField?.fieldType ?? 'varchar',
        symbol: '==',
        valueType: 'systemVar',
        value: '@organizeId',
      }],
    }])
  }

  function updateRow(gIdx: number, rIdx: number, patch: Partial<DataConditionRow>) {
    setGroups(prev => prev.map((g, gi) => gi !== gIdx ? g : {
      ...g,
      conditions: g.conditions.map((row, ri) => ri !== rIdx ? row : { ...row, ...patch }),
    }))
  }

  function submit() {
    if (!code.trim() || !name.trim()) {
      setLocalError('请填写数据权限方案编码与方案名称。')
      return
    }
    if (!groups.length || groups.some(g => !g.conditions.length)) {
      setLocalError('每个条件分组至少需要保留 1 条过滤条件。')
      return
    }
    setLocalError('')
    void action.run(async () => {
      await required(api.saveMenuDataScheme)(tenant, menu.id, {
        code: code.trim(),
        name: name.trim(),
        allData: false,
        matchLogic,
        groups,
      }, editing?.id)
      saved()
      close()
    })
  }

  return <Modal open={active} title={editing ? '编辑数据权限方案' : '新建数据权限方案'} closeLabel="关闭" onClose={() => { if (!action.busy) close() }} className="jx-work-modal jx-work-modal-xl">
    <PortalContainerProvider>
    <div className="jx-work-form">
      <div className="jx-two-col-form">
        <label>方案编码 *<input value={code} onChange={e => setCode(e.target.value)} required placeholder="如：dept_and_sub" /></label>
        <label>方案名称 *<input value={name} onChange={e => setName(e.target.value)} required placeholder="如：本部门及下级组织数据" /></label>
      </div>

      <div className="jx-work-toolbar jx-cond-header">
        <div className="jx-tools">
          <span>分组间连接关系：</span>
          <Segments label="分组间连接逻辑" options={[
            { id: 'and', label: '且（AND · 满足所有分组）' },
            { id: 'or', label: '或（OR · 满足任一分组）' },
          ] as const} value={matchLogic} change={setMatchLogic} />
        </div>
        <Button type="button" size="sm" variant="outline" icon={<Plus size={14} />} onClick={addGroup}>添加条件分组</Button>
      </div>

      <div className="jx-cond-groups">
        {groups.map((group, gIdx) => (
          <section key={gIdx} className="jx-cond-group" aria-label={`条件分组 ${gIdx + 1}`}>
            <header className="jx-cond-group-bar">
              <div className="jx-tools">
                <strong>分组 #{gIdx + 1}</strong>
                <Segments label={`分组${gIdx + 1}内部逻辑`} options={[
                  { id: 'and', label: '组内且 (AND)' },
                  { id: 'or', label: '组内或 (OR)' },
                ] as const} value={group.logic} change={logic => setGroups(prev => prev.map((g, i) => i === gIdx ? { ...g, logic } : g))} />
              </div>
              <div className="jx-tools">
                <Button type="button" size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => {
                  setGroups(prev => prev.map((g, i) => i !== gIdx ? g : {
                    ...g,
                    conditions: [...g.conditions, {
                      field: defaultField?.code ?? 'creatorUserId',
                      fieldName: defaultField?.name ?? '创建人',
                      fieldType: defaultField?.fieldType ?? 'varchar',
                      symbol: '==',
                      valueType: 'systemVar',
                      value: '@userId',
                    }],
                  }))
                }}>添加条件</Button>
                {groups.length > 1 && (
                  <button type="button" className="jx-remove-link" onClick={() => setGroups(prev => prev.filter((_, i) => i !== gIdx))}>
                    <Trash2 size={13} aria-hidden />删除分组
                  </button>
                )}
              </div>
            </header>

            <div className="jx-cond-rows">
              {group.conditions.map((row, rIdx) => {
                const ops = operatorsForFieldType(row.fieldType)
                const needsValue = row.symbol !== 'null' && row.symbol !== 'notNull'
                return <div key={rIdx} className="jx-cond-row">
                  {knownFields.length > 0 ? (
                    <SelectBox
                      ariaLabel={`分组${gIdx + 1}条件${rIdx + 1}字段`}
                      value={row.field}
                      items={[
                        ...(!knownFields.some(f => f.code === row.field) ? [{ id: row.field, name: `${row.fieldName} (${row.field})` }] : []),
                        ...knownFields.map(f => ({ id: f.code, name: `${f.name} (${f.code})` })),
                      ]}
                      change={nextField => {
                        const found = knownFields.find(f => f.code === nextField)
                        updateRow(gIdx, rIdx, {
                          field: nextField,
                          fieldName: found?.name ?? nextField,
                          fieldType: found?.fieldType ?? 'varchar',
                        })
                      }}
                    />
                  ) : (
                    <input
                      aria-label={`分组${gIdx + 1}条件${rIdx + 1}字段`}
                      value={row.field}
                      placeholder="字段编码（如 creatorUserId）"
                      onChange={e => updateRow(gIdx, rIdx, { field: e.target.value, fieldName: e.target.value })}
                    />
                  )}

                  <SelectBox
                    ariaLabel={`分组${gIdx + 1}条件${rIdx + 1}运算符`}
                    value={row.symbol}
                    items={ops.map(op => ({ id: op.id, name: op.label }))}
                    change={symbol => updateRow(gIdx, rIdx, { symbol })}
                  />

                  {needsValue && <>
                    <SelectBox
                      ariaLabel={`分组${gIdx + 1}条件${rIdx + 1}值类型`}
                      value={row.valueType}
                      items={[
                        { id: 'systemVar', name: '系统变量' },
                        { id: 'custom', name: '自定义常量' },
                      ]}
                      change={val => {
                        const vt = val as 'custom' | 'systemVar'
                        updateRow(gIdx, rIdx, {
                          valueType: vt,
                          value: vt === 'systemVar' ? '@userId' : '',
                        })
                      }}
                    />

                    {row.valueType === 'systemVar' ? (
                      <SelectBox
                        ariaLabel={`分组${gIdx + 1}条件${rIdx + 1}变量值`}
                        value={row.value}
                        items={SYSTEM_RUNTIME_VARS.map(v => ({ id: v.id, name: v.label }))}
                        change={val => updateRow(gIdx, rIdx, { value: val })}
                      />
                    ) : (
                      <input
                        aria-label={`分组${gIdx + 1}条件${rIdx + 1}常量值`}
                        value={row.value}
                        placeholder="请输入匹配值"
                        onChange={e => updateRow(gIdx, rIdx, { value: e.target.value })}
                      />
                    )}
                  </>}

                  {group.conditions.length > 1 && (
                    <button type="button" className="jx-remove-link" aria-label={`删除分组${gIdx + 1}条件${rIdx + 1}`}
                      onClick={() => setGroups(prev => prev.map((g, gi) => gi !== gIdx ? g : {
                        ...g,
                        conditions: g.conditions.filter((_, ri) => ri !== rIdx),
                      }))}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              })}
            </div>
          </section>
        ))}
      </div>

      {(localError || action.error) && <p role="alert">{localError || action.error}</p>}
      <div className="jx-form-actions">
        <Button type="button" variant="outline" disabled={action.busy} onClick={close}>取消</Button>
        <Button type="button" variant="primary" disabled={action.busy} onClick={submit}>
          {action.busy ? '正在保存…' : '保存方案'}
        </Button>
      </div>
    </div>
    </PortalContainerProvider>
  </Modal>
}
