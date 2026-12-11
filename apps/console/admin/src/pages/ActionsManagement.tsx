import { useId, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Plus } from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { ActionItem, EnterpriseSpace, OperationsApi } from '../api'
import {
  Badge, EmptyBox, field, PagingBar, ReadStatus, renderRequiredLabel,
  required, SelectBox, SpacePicker, Table, TableScope, TableSettings, useRead, useSpace, WorkbenchForm, Workspace,
} from './workbench'

const pageSize = 50

export function ActionsManagement({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const { spaces, items, tenant, locked, select } = useSpace(api, onAccessError)
  return <Workspace title="动作管理">
    <ReadStatus state={spaces} />
    {tenant ? (
      <ActionsWorkbench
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

function ActionsWorkbench({ tenant, spaces, locked, selectSpace, api, onError }: {
  tenant: string
  spaces: EnterpriseSpace[]
  locked: boolean
  selectSpace(id: string): void
  api: Partial<OperationsApi>
  onError(error: unknown): void
}) {
  const sourceSelectId = useId()
  const [query, setQuery] = useState<{ q: string; source: '' | 'system' | 'custom'; offset: number }>({
    q: '', source: '', offset: 0,
  })
  const [editor, setEditor] = useState<ActionItem | 'new' | null>(null)
  const [deleting, setDeleting] = useState<ActionItem | null>(null)

  const state = useRead(
    JSON.stringify(['actions-mgmt', tenant, query]),
    signal => api.actions?.(tenant, {
      q: query.q || undefined,
      type: query.source || undefined,
      offset: query.offset,
      limit: pageSize,
    }, signal),
    onError,
  )

  const items = state.data?.items ?? []

  return <>
    <form className="jx-work-toolbar jx-search-header" onSubmit={e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      setQuery({
        q: field(form, 'q'),
        source: field(form, 'source') as '' | 'system' | 'custom',
        offset: 0,
      })
    }} onReset={() => setQuery({ q: '', source: '', offset: 0 })}>
      <label>关键词<input name="q" placeholder="搜索动作名称或编码" /></label>
      <div className="jx-inline-select-field">
        <label htmlFor={sourceSelectId}>来源</label>
        <SelectBox
          id={sourceSelectId}
          name="source"
          defaultValue=""
          placeholder="请选择"
          items={[
            { id: '', name: '全部' },
            { id: 'system', name: '系统预置' },
            { id: 'custom', name: '自定义' },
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
        <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={() => setEditor('new')}>新建</Button>
      </div>
      <div className="jx-tools">
        <TableSettings label="刷新动作列表" loading={state.reloading} onRefresh={state.refresh} />
      </div>
    </div>

    <ReadStatus state={state} />
    <Table label="标准动作列表" loading={state.reloading} columns={[
      '序号', '动作名称', '动作编码', '来源', '排序', '说明', '操作',
    ]} rows={items.map((item, idx) => ({
      id: item.id,
      cells: [
        query.offset + idx + 1,
        <strong>{item.name}</strong>,
        <code>{item.code}</code>,
        <Badge tone={item.isSystem ? 'neutral' : 'blue'}>{item.isSystem ? '系统' : '自定义'}</Badge>,
        item.sortOrder,
        item.description || '—',
        <div className="jx-tools">
          <button type="button" className="jx-table-link" disabled={item.isSystem} onClick={() => setEditor(item)}>编辑</button>
          <button type="button" className="jx-remove-link" disabled={item.isSystem} onClick={() => setDeleting(item)}>删除</button>
        </div>,
      ],
    }))} />
    </TableScope>
    <PagingBar total={state.data?.total ?? 0} offset={query.offset} limit={pageSize} change={offset => setQuery(prev => ({ ...prev, offset }))} />

    {editor && (
      <WorkbenchForm title={editor === 'new' ? '新建动作' : '编辑动作'} close={() => setEditor(null)} onError={onError} submit={async form => {
        const current = editor === 'new' ? undefined : editor
        await required(api.saveAction)(tenant, {
          name: field(form, 'name'),
          code: field(form, 'code'),
          sortOrder: Number(field(form, 'sortOrder') || '0'),
          description: field(form, 'description'),
        }, current?.id)
        state.refresh()
      }}>
        <div className="jx-h-form">
          <label><span className="jx-h-label">{renderRequiredLabel('动作名称 *')}</span><input name="name" defaultValue={editor === 'new' ? '' : editor.name} required placeholder="例如：放行审核" /></label>
          <label><span className="jx-h-label">{renderRequiredLabel('动作编码 *')}</span><input name="code" defaultValue={editor === 'new' ? '' : editor.code} required placeholder="例如：btn_release" /></label>
          <label><span className="jx-h-label">排序</span><input type="number" name="sortOrder" defaultValue={String(editor === 'new' ? 10 : editor.sortOrder)} /></label>
          <label><span className="jx-h-label">动作说明</span><textarea name="description" defaultValue={editor === 'new' ? '' : editor.description} placeholder="选填，说明该标准按钮动作的触发语义" /></label>
        </div>
      </WorkbenchForm>
    )}

    {deleting && (
      <WorkbenchForm title="删除动作" close={() => setDeleting(null)} onError={onError} submitLabel="删除" submit={async () => {
        await required(api.deleteAction)(tenant, deleting.id)
        state.refresh()
      }}>
        <p>确认删除标准动作「{deleting.name} ({deleting.code})」？</p>
      </WorkbenchForm>
    )}
  </>
}
