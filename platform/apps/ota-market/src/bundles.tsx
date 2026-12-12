import { useCallback, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Layers, Plus, Rocket, Trash2, Undo2 } from 'lucide-react'
import type { Bundle, OtaApp } from './types'
import {
  formatDateTime, formatOtaError, OtaBadge, OtaDialog, OtaFeedback, OtaLoadBoundary,
  releaseStatusMeta, useOtaLoad, type OtaViewProps,
} from './ui'

export function OtaBundlesView({ api, can, onAccessError }: OtaViewProps) {
  const [editing, setEditing] = useState<{ mode: 'create' | 'edit'; bundle?: Bundle } | null>(null)
  const [publishing, setPublishing] = useState<Bundle | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; danger?: boolean } | null>(null)

  const loader = useCallback(async (signal: AbortSignal) => {
    const [bundles, apps] = await Promise.all([api.bundles(signal), api.apps(signal)])
    return { bundles, apps }
  }, [api])

  const state = useOtaLoad(loader)

  async function runAction(task: () => Promise<string>) {
    try {
      const text = await task()
      setFeedback({ text })
      state.reload()
    } catch (err) {
      setFeedback({ text: formatOtaError(err), danger: true })
    }
  }

  return (
    <div className="ota-page-stack">
      <div className="ota-toolbar">
        <div className="ota-toolbar-left">
          <span className="ota-muted-text">
            将多个关联应用的指定版本编排为一张原子发布单，在目标终端上按顺序协同升级、失败整体回滚。
          </span>
        </div>
        <div className="ota-toolbar-right">
          {can('bundle.manage') && (
            <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setEditing({ mode: 'create' })}>
              新建发布单
            </Button>
          )}
        </div>
      </div>

      {feedback && <OtaFeedback danger={feedback.danger}>{feedback.text}</OtaFeedback>}

      <OtaLoadBoundary state={state} onAccessError={onAccessError}>
        {({ bundles, apps }) => (
          <>
            {bundles.length === 0 ? (
              <div className="ota-empty-panel">
                <Layers size={26} />
                <p>暂无多应用发布单。点击右上角「新建发布单」组合多组件协同交付。</p>
              </div>
            ) : (
              <div className="ota-table-wrap">
                <table className="ota-table" aria-label="多应用发布单列表">
                  <thead>
                    <tr>
                      <th>发布单名称</th>
                      <th>状态 / 通道</th>
                      <th>编排应用成员（按生效顺序）</th>
                      <th>创建时间</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundles.map(b => {
                      const meta = releaseStatusMeta(b.status)
                      return (
                        <tr key={b.id}>
                          <td>
                            <strong>{b.name}</strong>
                            {b.notes && <small className="ota-sub-cell">{b.notes}</small>}
                          </td>
                          <td>
                            <div className="ota-badge-row">
                              <OtaBadge tone={meta.tone}>{meta.label}</OtaBadge>
                              {b.channel && <OtaBadge tone="brand">{b.channel}</OtaBadge>}
                            </div>
                          </td>
                          <td>
                            <div className="ota-member-chips">
                              {b.members.map(m => (
                                <span key={m.id} className="ota-member-chip">
                                  <em>#{m.order}</em> {m.appName || m.app} <code>{m.version}</code>
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="ota-muted-text">{formatDateTime(b.publishedAt ?? b.createdAt)}</td>
                          <td>
                            <div className="ota-row-actions">
                              {can('bundle.manage') && b.status === 'draft' && (
                                <>
                                  <Button variant="outline" size="sm" onClick={() => setEditing({ mode: 'edit', bundle: b })}>
                                    编辑
                                  </Button>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    icon={<Rocket size={13} />}
                                    onClick={() => setPublishing(b)}
                                  >
                                    发布
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    icon={<Trash2 size={13} />}
                                    onClick={() => void runAction(async () => {
                                      await api.deleteBundle(b.id)
                                      return `已删除草稿发布单「${b.name}」`
                                    })}
                                  >
                                    删除
                                  </Button>
                                </>
                              )}
                              {can('bundle.manage') && b.status === 'published' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  icon={<Undo2 size={13} />}
                                  onClick={() => void runAction(async () => {
                                    await api.revokeBundle(b.id)
                                    return `已撤销发布单「${b.name}」`
                                  })}
                                >
                                  撤销
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {editing && (
              <BundleEditorModal
                apps={apps}
                editing={editing.bundle}
                api={api}
                onClose={() => setEditing(null)}
                onSaved={msg => {
                  setFeedback({ text: msg })
                  state.reload()
                }}
              />
            )}

            {publishing && (
              <OtaDialog
                title={`发布「${publishing.name}」至通道`}
                submitLabel="确认发布"
                onClose={() => setPublishing(null)}
                onSubmit={async form => {
                  const channel = String(form.get('channel') ?? 'stable').trim()
                  if (!channel) throw new Error('请填写发布通道。')
                  await api.publishBundle(publishing.id, channel)
                  setFeedback({ text: `发布单「${publishing.name}」已发布至 ${channel} 通道` })
                  state.reload()
                }}
              >
                <label className="ota-field">
                  <span>目标通道 *</span>
                  <input name="channel" defaultValue="stable" required placeholder="stable / beta" />
                </label>
              </OtaDialog>
            )}
          </>
        )}
      </OtaLoadBoundary>
    </div>
  )
}

function BundleEditorModal({
  apps,
  editing,
  api,
  onClose,
  onSaved,
}: {
  apps: OtaApp[]
  editing?: Bundle
  api: OtaViewProps['api']
  onClose(): void
  onSaved(message: string): void
}) {
  const [rows, setRows] = useState<{ app: string; version: string }[]>(() =>
    editing && editing.members.length > 0
      ? editing.members.map(m => ({ app: m.app, version: m.version }))
      : [{ app: apps[0]?.key ?? '', version: apps[0]?.channels[0]?.version ?? '' }],
  )

  return (
    <OtaDialog
      title={editing ? `编辑发布单 · ${editing.name}` : '新建多应用发布单'}
      submitLabel="保存发布单"
      wide
      onClose={onClose}
      onSubmit={async form => {
        const name = String(form.get('name') ?? '').trim()
        const notes = String(form.get('notes') ?? '').trim()
        if (!name) throw new Error('请输入发布单名称。')
        const members = rows.map(r => ({ app: r.app.trim(), version: r.version.trim() })).filter(r => r.app && r.version)
        if (members.length === 0) throw new Error('请至少添加一个「应用 + 版本号」成员。')
        if (editing) {
          await api.updateBundle(editing.id, { name, notes, members })
          onSaved(`已更新发布单「${name}」`)
        } else {
          await api.createBundle({ name, notes, members })
          onSaved(`已创建发布单「${name}」`)
        }
      }}
    >
      <div className="ota-form-grid">
        <label className="ota-field is-full">
          <span>发布单名称 *</span>
          <input name="name" defaultValue={editing?.name ?? ''} required placeholder="例如：2026Q4 产线网关套件协同升级" />
        </label>

        <div className="ota-field is-full">
          <span>编排成员（按自上而下顺序依次升级）*</span>
          <div className="ota-bundle-rows">
            {rows.map((row, idx) => (
              <div key={idx} className="ota-bundle-member-row">
                <span className="ota-step-num">#{idx + 1}</span>
                {apps.length > 0 ? (
                  <select
                    aria-label={`成员 ${idx + 1} 应用`}
                    className="ota-select"
                    value={row.app}
                    onChange={e => {
                      const val = e.target.value
                      setRows(prev => prev.map((item, i) => (i === idx ? { ...item, app: val } : item)))
                    }}
                  >
                    <option value="">选择应用…</option>
                    {apps.map(a => <option key={a.key} value={a.key}>{a.name} ({a.key})</option>)}
                  </select>
                ) : (
                  <input
                    aria-label={`成员 ${idx + 1} 应用`}
                    placeholder="应用编码"
                    value={row.app}
                    onChange={e => {
                      const val = e.target.value
                      setRows(prev => prev.map((item, i) => (i === idx ? { ...item, app: val } : item)))
                    }}
                  />
                )}
                <input
                  aria-label={`成员 ${idx + 1} 版本号`}
                  placeholder="版本号，如 1.2.0"
                  value={row.version}
                  onChange={e => {
                    const val = e.target.value
                    setRows(prev => prev.map((item, i) => (i === idx ? { ...item, version: val } : item)))
                  }}
                />
                {rows.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRows(prev => prev.filter((_, i) => i !== idx))}
                  >
                    移除
                  </Button>
                )}
              </div>
            ))}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={<Plus size={13} />}
                onClick={() => setRows(prev => [...prev, { app: apps[0]?.key ?? '', version: '' }])}
              >
                添加应用成员
              </Button>
            </div>
          </div>
        </div>

        <label className="ota-field is-full">
          <span>变更说明</span>
          <textarea name="notes" rows={3} defaultValue={editing?.notes ?? ''} placeholder="填写联调说明与回滚预案…" />
        </label>
      </div>
    </OtaDialog>
  )
}
