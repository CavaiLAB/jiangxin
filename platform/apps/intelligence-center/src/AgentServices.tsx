import { useMemo, useState, type CSSProperties } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AlignJustify, Bot, ChevronDown, ChevronRight, Layers,
  PanelLeftOpen, Pencil, Plus, RefreshCw, Search, ShieldCheck, Sparkles, Trash2,
} from 'lucide-react'
import type { JxPageProps } from '@jx/platform/contracts'
import type { AgentService, OperationsApi } from '@jx/console-workbench'
import { Badge, EmptyBox, field, ReadStatus, required, useRead, WorkbenchForm, Workspace } from '@jx/console-workbench'

const filters = [
  { id: 'all', label: '全部', Icon: Layers },
  { id: 'builtin', label: '内置', Icon: ShieldCheck },
  { id: 'custom', label: '自定义', Icon: Sparkles },
] as const

export function AgentServices({ api, onAccessError }: JxPageProps & { api: Partial<OperationsApi> }) {
  const catalog = useRead('agent-services', signal => api.agentServices?.(signal), onAccessError)
  const [leftHidden, setLeftHidden] = useState(false)
  const [treeQuery, setTreeQuery] = useState('')
  const [agentsGroupClosed, setAgentsGroupClosed] = useState(false)
  const [type, setType] = useState<typeof filters[number]['id']>('all')
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<AgentService | 'new' | null>(null)
  const [deleting, setDeleting] = useState<AgentService | null>(null)

  const value = editor === 'new' ? null : editor
  const allItems = catalog.data?.items ?? []

  const agentGroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of allItems) {
      if (s.agentName) counts.set(s.agentName, (counts.get(s.agentName) ?? 0) + 1)
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }))
  }, [allItems])

  const treeKw = treeQuery.trim().toLocaleLowerCase()
  const visibleAgentGroups = agentGroups.filter(g => !treeKw || g.name.toLocaleLowerCase().includes(treeKw))

  const q = search.trim().toLocaleLowerCase()
  const items = allItems.filter(service =>
    (type === 'all' || type === service.type)
    && (!selectedAgent || service.agentName === selectedAgent)
    && (!q || [service.name, service.code, service.agentName, service.description].some(text => text.toLocaleLowerCase().includes(q))),
  )

  return (
    <Workspace title="智能服务">
      <div className="jx-directory-split jx-plugin-jnpf-split">
        {!leftHidden && (
          <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="智能服务分类">
            <header className="jx-tree-header">
              <strong>服务分类</strong>
              <button
                type="button"
                className="jx-tree-header-btn"
                aria-label="隐藏左侧分类"
                title="隐藏左侧分类"
                onClick={() => setLeftHidden(true)}
              >
                <AlignJustify size={15} />
              </button>
            </header>

            <div className="jx-plugin-tree-search">
              <input
                type="search"
                aria-label="搜索服务分类"
                placeholder="请输入关键词"
                value={treeQuery}
                onChange={e => setTreeQuery(e.target.value)}
              />
              <Search size={14} aria-hidden />
            </div>

            <ul className="jx-org-tree-list jx-plugin-tree-list" aria-label="服务类型树">
              {filters
                .filter(f => !treeKw || f.label.toLocaleLowerCase().includes(treeKw))
                .map(({ id, label, Icon }) => {
                  const active = type === id && !selectedAgent
                  const count = id === 'all' ? allItems.length : allItems.filter(s => s.type === id).length
                  return (
                    <li key={id}>
                      <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 0 } as CSSProperties}>
                        <span className="jx-tree-expander" aria-hidden />
                        <button
                          type="button"
                          className="jx-tree-item"
                          aria-label={label}
                          aria-pressed={active}
                          onClick={() => {
                            setType(id)
                            setSelectedAgent(null)
                          }}
                        >
                          <span className="jx-tree-node-icon" aria-hidden><Icon size={14} /></span>
                          <span className="jx-tree-node-name">{label}</span>
                          <span className="jx-plugin-tree-count">{count}</span>
                        </button>
                      </div>
                    </li>
                  )
                })}

              {visibleAgentGroups.length > 0 && (
                <li>
                  <div className="jx-tree-row jx-plugin-tree-group-row" style={{ '--tree-depth': 0 } as CSSProperties}>
                    <button
                      type="button"
                      className="jx-tree-expander"
                      aria-label={agentsGroupClosed ? '展开 绑定智能体' : '收起 绑定智能体'}
                      aria-expanded={!agentsGroupClosed}
                      onClick={() => setAgentsGroupClosed(v => !v)}
                    >
                      {agentsGroupClosed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <button
                      type="button"
                      className="jx-tree-item jx-plugin-tree-group-btn"
                      onClick={() => setAgentsGroupClosed(v => !v)}
                    >
                      <span className="jx-tree-node-name">绑定智能体</span>
                    </button>
                  </div>
                  {(!agentsGroupClosed || Boolean(treeKw)) && (
                    <ul>
                      {visibleAgentGroups.map(group => {
                        const active = selectedAgent === group.name
                        return (
                          <li key={group.name}>
                            <div className="jx-tree-row" data-selected={active || undefined} style={{ '--tree-depth': 1 } as CSSProperties}>
                              <span className="jx-tree-expander" aria-hidden />
                              <button
                                type="button"
                                className="jx-tree-item"
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedAgent(active ? null : group.name)
                                  setType('all')
                                }}
                              >
                                <span className="jx-tree-node-icon" aria-hidden><Bot size={14} /></span>
                                <span className="jx-tree-node-name">{group.name}</span>
                                <span className="jx-plugin-tree-count">{group.count}</span>
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </li>
              )}
            </ul>
          </aside>
        )}

        <section className="jx-work-center" aria-label="智能服务目录">
          <form
            className="jx-work-toolbar jx-search-header"
            onSubmit={e => e.preventDefault()}
            onReset={() => {
              setSearch('')
              setType('all')
              setSelectedAgent(null)
            }}
          >
            {leftHidden && (
              <button
                type="button"
                className="jx-plugin-expand-tree-btn"
                aria-label="展开左侧分类"
                title="展开左侧分类"
                onClick={() => setLeftHidden(false)}
              >
                <PanelLeftOpen size={15} />
                <span>分类</span>
              </button>
            )}
            <label>
              关键词
              <input
                aria-label="搜索智能服务"
                placeholder="搜索场景、编码或智能体"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </label>
            <Button type="submit" variant="primary" size="sm">查询</Button>
            <Button type="reset" variant="outline" size="sm">重置</Button>
          </form>

          <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
            <div className="jx-tools">
              <Button variant="primary" size="sm" onClick={() => setEditor('new')} icon={<Plus size={14} />}>新建</Button>
            </div>
            <div className="jx-tools">
              <Button
                size="sm"
                variant="ghost"
                type="button"
                aria-label="刷新智能服务"
                title="刷新"
                icon={<RefreshCw size={14} />}
                onClick={catalog.refresh}
              />
            </div>
          </div>

          <ReadStatus state={catalog} />

          <div className="jx-plugin-catalog-scroll">
            {items.length > 0 ? (
              <div className="jx-plugin-grid">
                {items.map(service => (
                  <article className="jx-service-card" key={service.id}>
                    <h2 title={service.name}>使用场景：{service.name}</h2>
                    <div title={service.code}>编码：<code>{service.code}</code></div>
                    <div title={service.agentName}>智能体：{service.agentName}</div>
                    <p title={service.description}>{service.description || '—'}</p>
                    <footer>
                      <Badge tone={service.type === 'builtin' ? 'blue' : 'neutral'}>
                        {service.type === 'builtin' ? '内置' : '自定义'}
                      </Badge>
                      <div className="jx-tools">
                        <Button size="sm" variant="ghost" aria-label={'编辑 ' + service.name} icon={<Pencil size={15} />} onClick={() => setEditor(service)} />
                        {service.type === 'custom' && (
                          <Button size="sm" variant="ghost" aria-label={'删除 ' + service.name} icon={<Trash2 size={15} />} onClick={() => setDeleting(service)} />
                        )}
                      </div>
                    </footer>
                  </article>
                ))}
              </div>
            ) : !catalog.pending && !catalog.error ? (
              <EmptyBox label="暂无匹配的智能服务" />
            ) : null}
          </div>
        </section>
      </div>

      {editor && (
        <WorkbenchForm
          title={value ? '编辑智能服务' : '新建智能服务'}
          close={() => setEditor(null)}
          onError={onAccessError}
          submit={async data => {
            await required(api.saveAgentService)(
              { name: field(data, 'name'), code: field(data, 'code'), agentName: field(data, 'agentName'), description: field(data, 'description') },
              value?.id,
            )
            catalog.refresh()
          }}
        >
          <label>使用场景<input name="name" defaultValue={value?.name} required /></label>
          <label>服务编码<input name="code" defaultValue={value?.code} readOnly={value?.type === 'builtin'} required /></label>
          <label>绑定智能体<input name="agentName" defaultValue={value?.agentName} required /></label>
          <label>服务描述<textarea name="description" defaultValue={value?.description} /></label>
        </WorkbenchForm>
      )}

      {deleting && (
        <WorkbenchForm
          title="删除智能服务"
          close={() => setDeleting(null)}
          onError={onAccessError}
          submitLabel="删除"
          submit={async () => { await required(api.deleteAgentService)(deleting.id); catalog.refresh() }}
        >
          <p>确认删除「{deleting.name}」？</p>
        </WorkbenchForm>
      )}
    </Workspace>
  )
}
