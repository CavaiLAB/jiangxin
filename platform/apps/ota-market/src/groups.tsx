import { useCallback, useState } from 'react'
import { Button, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import { Clock, Download, FolderGit2, HardDriveDownload, Plus, Trash2, Upload } from 'lucide-react'
import { normalizeOtaAssetUrl } from './api'
import type { Group, MaintenanceWindow, OtaApp } from './types'
import {
  formatBytes, formatDateTime, formatOtaError, OtaBadge, OtaDialog, OtaFeedback,
  OtaLoadBoundary, useOtaLoad, type OtaViewProps,
} from './ui'

type GroupSubTab = 'deployments' | 'devices' | 'offline'

export function OtaGroupsView({ api, can, onAccessError }: OtaViewProps) {
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [subTab, setSubTab] = useState<GroupSubTab>('deployments')
  const [editingGroup, setEditingGroup] = useState<{ mode: 'create' | 'edit'; group?: Group } | null>(null)
  const [addingDeploy, setAddingDeploy] = useState(false)
  const [addingDevices, setAddingDevices] = useState(false)
  const [exportingOffline, setExportingOffline] = useState(false)
  const [importingReceipts, setImportingReceipts] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; danger?: boolean } | null>(null)

  const listLoader = useCallback(async (signal: AbortSignal) => {
    const [groups, apps, allDevices] = await Promise.all([
      api.groups(signal),
      api.apps(signal),
      api.devices(undefined, signal),
    ])
    return { groups, apps, allDevices }
  }, [api])

  const listState = useOtaLoad(listLoader)

  async function runAction(task: () => Promise<string>, after?: () => void) {
    try {
      const text = await task()
      setFeedback({ text })
      listState.reload()
      after?.()
    } catch (err) {
      setFeedback({ text: formatOtaError(err), danger: true })
    }
  }

  return (
    <OtaLoadBoundary state={listState} onAccessError={onAccessError}>
      {({ groups, apps, allDevices }) => {
        const activeGroup = groups.find(g => g.id === selectedGroupId) ?? groups[0] ?? null

        return (
          <div className="ota-page-stack">
            <div className="ota-toolbar">
              <div className="ota-toolbar-left">
                <span className="ota-muted-text">
                  按产线、车间或客户现场划分设备分组，统一编排目标应用部署、维护时间窗与隔离网离线升级包。
                </span>
              </div>
              <div className="ota-toolbar-right">
                {can('offline.export') && (
                  <Button variant="outline" size="sm" icon={<Upload size={14} />} onClick={() => setImportingReceipts(true)}>
                    导入离线回执
                  </Button>
                )}
                {can('fleet.deploy') && (
                  <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setEditingGroup({ mode: 'create' })}>
                    新建设备分组
                  </Button>
                )}
              </div>
            </div>

            {feedback && <OtaFeedback danger={feedback.danger}>{feedback.text}</OtaFeedback>}

            {groups.length === 0 ? (
              <div className="ota-empty-panel">
                <FolderGit2 size={26} />
                <p>暂无设备分组。新建分组后即可向组内所有机器下发期望应用与维护窗口策略。</p>
              </div>
            ) : (
              <div className="ota-split-layout">
                <aside className="ota-split-sidebar" aria-label="设备分组列表">
                  {groups.map(g => {
                    const selected = activeGroup?.id === g.id
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className="ota-group-item"
                        data-active={selected || undefined}
                        onClick={() => setSelectedGroupId(g.id)}
                      >
                        <div className="ota-group-item-top">
                          <strong>{g.name}</strong>
                          <OtaBadge tone={g.onlineCount > 0 ? 'green' : 'neutral'}>
                            {g.onlineCount}/{g.deviceCount} 在线
                          </OtaBadge>
                        </div>
                        <small>{g.deployments.length} 项应用部署{g.maintenanceWindow ? ` · 窗口 ${g.maintenanceWindow.start}-${g.maintenanceWindow.end}` : ''}</small>
                      </button>
                    )
                  })}
                </aside>

                {activeGroup && (
                  <GroupDetailPane
                    key={activeGroup.id}
                    group={activeGroup}
                    apps={apps}
                    allDevices={allDevices}
                    subTab={subTab}
                    setSubTab={setSubTab}
                    api={api}
                    can={can}
                    onAccessError={onAccessError}
                    onEditGroup={() => setEditingGroup({ mode: 'edit', group: activeGroup })}
                    onDeleteGroup={() => void runAction(async () => {
                      await api.deleteGroup(activeGroup.id)
                      setSelectedGroupId(null)
                      return `已删除分组「${activeGroup.name}」`
                    })}
                    addingDeploy={addingDeploy}
                    setAddingDeploy={setAddingDeploy}
                    addingDevices={addingDevices}
                    setAddingDevices={setAddingDevices}
                    exportingOffline={exportingOffline}
                    setExportingOffline={setExportingOffline}
                    onNotify={(text, danger) => {
                      setFeedback({ text, danger })
                      listState.reload()
                    }}
                  />
                )}
              </div>
            )}

            {editingGroup && (
              <GroupEditorModal
                editing={editingGroup.group}
                api={api}
                onClose={() => setEditingGroup(null)}
                onSaved={(createdId, msg) => {
                  setFeedback({ text: msg })
                  setSelectedGroupId(createdId)
                  listState.reload()
                }}
              />
            )}

            {importingReceipts && (
              <OtaDialog
                title="导入隔离网离线升级回执 (JSON)"
                submitLabel="导入回执"
                onClose={() => setImportingReceipts(false)}
                onSubmit={async form => {
                  const raw = String(form.get('receiptsJson') ?? '').trim()
                  if (!raw) throw new Error('请粘贴离线终端导出的回执 JSON。')
                  let parsed: unknown
                  try {
                    parsed = JSON.parse(raw)
                  } catch {
                    throw new Error('JSON 格式不正确，请检查内容。')
                  }
                  const list = Array.isArray(parsed) ? parsed : [parsed]
                  const results = await api.importReceipts(list)
                  setFeedback({ text: `已成功导入 ${results.length} 台离线终端状态回执` })
                  listState.reload()
                }}
              >
                <label className="ota-field">
                  <span>离线回执 JSON 内容 *</span>
                  <textarea
                    name="receiptsJson"
                    rows={6}
                    required
                    placeholder='粘贴 ota-agent offline-receipt 输出的 JSON 数组或单条对象…'
                  />
                </label>
              </OtaDialog>
            )}
          </div>
        )
      }}
    </OtaLoadBoundary>
  )
}

function GroupDetailPane({
  group,
  apps,
  allDevices,
  subTab,
  setSubTab,
  api,
  can,
  onAccessError,
  onEditGroup,
  onDeleteGroup,
  addingDeploy,
  setAddingDeploy,
  addingDevices,
  setAddingDevices,
  exportingOffline,
  setExportingOffline,
  onNotify,
}: {
  group: Group
  apps: OtaApp[]
  allDevices: { id: string; name: string; hostname: string; groupId: string | null; online: boolean }[]
  subTab: GroupSubTab
  setSubTab(tab: GroupSubTab): void
  api: OtaViewProps['api']
  can: OtaViewProps['can']
  onAccessError: OtaViewProps['onAccessError']
  onEditGroup(): void
  onDeleteGroup(): void
  addingDeploy: boolean
  setAddingDeploy(v: boolean): void
  addingDevices: boolean
  setAddingDevices(v: boolean): void
  exportingOffline: boolean
  setExportingOffline(v: boolean): void
  onNotify(msg: string, danger?: boolean): void
}) {
  const loader = useCallback(async (signal: AbortSignal) => {
    const [detail, offlineExports] = await Promise.all([
      api.group(group.id, signal),
      api.offlinePackages(group.id, signal).catch(() => []),
    ])
    return { detail, offlineExports }
  }, [api, group.id])

  const state = useOtaLoad(loader)

  return (
    <div className="ota-split-main">
      <section className="ota-panel" aria-label={`分组详情 ${group.name}`}>
        <header className="ota-panel-head">
          <div>
            <div className="ota-app-title-line">
              <h3>{group.name}</h3>
              {group.maintenanceWindow && (
                <OtaBadge tone="amber">
                  <Clock size={12} /> 维护窗 {group.maintenanceWindow.start}–{group.maintenanceWindow.end}
                </OtaBadge>
              )}
            </div>
            <p>{group.description || '统一管理本组终端的目标应用部署与离线包'}</p>
          </div>

          <div className="ota-toolbar-right">
            <SegmentedControl
              id="ota-group-detail-tabs"
              label="分组管控页签"
              value={subTab}
              onChange={v => setSubTab(v as GroupSubTab)}
              options={[
                { value: 'deployments', label: `应用部署 (${group.deployments.length})` },
                { value: 'devices', label: `组内设备 (${group.deviceCount})` },
                { value: 'offline', label: '离线升级包' },
              ]}
            />
            {can('fleet.deploy') && (
              <>
                <Button variant="outline" size="sm" onClick={onEditGroup}>编辑分组</Button>
                {group.deviceCount === 0 && (
                  <Button variant="outline" size="sm" icon={<Trash2 size={13} />} onClick={onDeleteGroup}>
                    删除
                  </Button>
                )}
              </>
            )}
          </div>
        </header>

        <OtaLoadBoundary state={state} onAccessError={onAccessError}>
          {({ detail, offlineExports }) => (
            <>
              {subTab === 'deployments' && (
                <div className="ota-page-stack">
                  {can('fleet.deploy') && (
                    <div className="ota-sub-bar">
                      <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setAddingDeploy(true)}>
                        新增目标应用部署
                      </Button>
                    </div>
                  )}
                  {detail.group.deployments.length === 0 ? (
                    <div className="ota-empty-inline">当前分组尚未绑定任何应用部署。</div>
                  ) : (
                    <div className="ota-table-wrap">
                      <table className="ota-table" aria-label="分组应用部署列表">
                        <thead>
                          <tr>
                            <th>应用</th>
                            <th>实例名</th>
                            <th>跟踪通道 / 锁定版本</th>
                            <th>维护窗策略</th>
                            <th>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.group.deployments.map(dep => (
                            <tr key={dep.id}>
                              <td><strong>{dep.appName || dep.app}</strong></td>
                              <td><code>{dep.instance}</code></td>
                              <td>
                                <OtaBadge tone="brand">{dep.channel}</OtaBadge>
                                {dep.pinnedVersion && <code> 锁定 {dep.pinnedVersion}</code>}
                              </td>
                              <td className="ota-muted-text">
                                {dep.windowPolicy === 'none' ? '随时立即升级' : dep.windowPolicy === 'custom' ? '独立窗口' : '继承分组维护窗'}
                              </td>
                              <td>
                                {can('fleet.deploy') && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      void api.deleteDeployment(group.id, dep.id).then(
                                        () => {
                                          onNotify(`已移除应用部署 ${dep.app}`)
                                          state.reload()
                                        },
                                        err => onNotify(formatOtaError(err), true),
                                      )
                                    }}
                                  >
                                    移除部署
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {subTab === 'devices' && (
                <div className="ota-page-stack">
                  {can('fleet.deploy') && (
                    <div className="ota-sub-bar">
                      <Button variant="outline" size="sm" icon={<Plus size={13} />} onClick={() => setAddingDevices(true)}>
                        划入现有设备
                      </Button>
                    </div>
                  )}
                  {detail.devices.length === 0 ? (
                    <div className="ota-empty-inline">该分组下暂无设备。</div>
                  ) : (
                    <div className="ota-table-wrap">
                      <table className="ota-table" aria-label="组内设备列表">
                        <thead>
                          <tr>
                            <th>设备名称 / 主机名</th>
                            <th>系统架构</th>
                            <th>在线状态</th>
                            <th>最近心跳</th>
                            <th>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.devices.map(dev => (
                            <tr key={dev.id}>
                              <td>
                                <strong>{dev.name || dev.hostname}</strong>
                                <small className="ota-sub-cell">{dev.hostname}</small>
                              </td>
                              <td><code>{dev.os}/{dev.arch}</code></td>
                              <td>
                                <OtaBadge tone={dev.online ? 'green' : 'neutral'}>
                                  {dev.online ? '在线' : '离线'}
                                </OtaBadge>
                              </td>
                              <td className="ota-muted-text">{formatDateTime(dev.lastSeenAt)}</td>
                              <td>
                                {can('fleet.deploy') && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      void api.removeDeviceFromGroup(group.id, dev.id).then(
                                        () => {
                                          onNotify(`已将设备 ${dev.name || dev.hostname} 移出分组`)
                                          state.reload()
                                        },
                                        err => onNotify(formatOtaError(err), true),
                                      )
                                    }}
                                  >
                                    移出分组
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {subTab === 'offline' && (
                <div className="ota-page-stack">
                  {can('offline.export') && (
                    <div className="ota-sub-bar">
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<HardDriveDownload size={13} />}
                        onClick={() => setExportingOffline(true)}
                      >
                        生成离线升级包
                      </Button>
                    </div>
                  )}
                  {offlineExports.length === 0 ? (
                    <div className="ota-empty-inline">暂未导出离线升级包，生成后可拷贝至无外网车间执行离线升级。</div>
                  ) : (
                    <div className="ota-table-wrap">
                      <table className="ota-table" aria-label="离线升级包列表">
                        <thead>
                          <tr>
                            <th>文件名</th>
                            <th>目标平台</th>
                            <th>体积</th>
                            <th>状态</th>
                            <th>生成时间</th>
                            <th>下载</th>
                          </tr>
                        </thead>
                        <tbody>
                          {offlineExports.map(pkg => {
                            const downloadHref = normalizeOtaAssetUrl(pkg.fileUrl)
                            return (
                              <tr key={pkg.id}>
                                <td><code>{pkg.fileName}</code></td>
                                <td>{pkg.platforms.join(', ')}</td>
                                <td>{formatBytes(pkg.size)}</td>
                                <td>
                                  <OtaBadge tone={pkg.status === 'ready' ? 'green' : pkg.status === 'failed' ? 'red' : 'brand'}>
                                    {pkg.status === 'ready' ? '可下载' : pkg.status === 'generating' ? '打包中' : pkg.status}
                                  </OtaBadge>
                                </td>
                                <td className="ota-muted-text">{formatDateTime(pkg.createdAt)}</td>
                                <td>
                                  {downloadHref && pkg.status === 'ready' && (
                                    <a href={downloadHref} className="ota-link-btn" download>
                                      <Download size={13} /> 下载
                                    </a>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {addingDeploy && (
                <OtaDialog
                  title={`新增目标应用部署 · ${group.name}`}
                  submitLabel="下发部署"
                  onClose={() => setAddingDeploy(false)}
                  onSubmit={async form => {
                    const app = String(form.get('app') ?? '').trim()
                    const instance = String(form.get('instance') ?? 'default').trim() || 'default'
                    const channel = String(form.get('channel') ?? 'stable').trim() || 'stable'
                    const pinnedVersion = String(form.get('pinnedVersion') ?? '').trim() || null
                    if (!app) throw new Error('请选择要部署的应用。')
                    await api.createDeployment(group.id, { app, instance, channel, pinnedVersion })
                    onNotify(`已向分组「${group.name}」添加应用 ${app} 部署`)
                    state.reload()
                  }}
                >
                  <div className="ota-form-grid">
                    <label className="ota-field">
                      <span>目标应用 *</span>
                      <select name="app" required className="ota-select" defaultValue={apps[0]?.key ?? ''}>
                        <option value="">请选择应用…</option>
                        {apps.map(a => <option key={a.key} value={a.key}>{a.name} ({a.key})</option>)}
                      </select>
                    </label>
                    <label className="ota-field">
                      <span>实例名称</span>
                      <input name="instance" defaultValue="default" />
                    </label>
                    <label className="ota-field">
                      <span>订阅通道</span>
                      <input name="channel" defaultValue="stable" />
                    </label>
                    <label className="ota-field">
                      <span>锁定指定版本（可选）</span>
                      <input name="pinnedVersion" placeholder="留空跟随通道最新版" />
                    </label>
                  </div>
                </OtaDialog>
              )}

              {addingDevices && (
                <OtaDialog
                  title={`划入设备至「${group.name}」`}
                  submitLabel="确认划入"
                  onClose={() => setAddingDevices(false)}
                  onSubmit={async form => {
                    const ids = form.getAll('deviceIds').map(v => String(v)).filter(Boolean)
                    if (ids.length === 0) throw new Error('请至少勾选一台设备。')
                    await api.addDevicesToGroup(group.id, ids)
                    onNotify(`已将 ${ids.length} 台设备划入分组「${group.name}」`)
                    state.reload()
                  }}
                >
                  {allDevices.filter(d => d.groupId !== group.id).length === 0 ? (
                    <p className="ota-muted-text">当前没有尚未归属本分组的可用设备。</p>
                  ) : (
                    <div className="ota-check-list">
                      {allDevices.filter(d => d.groupId !== group.id).map(d => (
                        <label key={d.id} className="ota-check-row">
                          <input type="checkbox" name="deviceIds" value={d.id} />
                          <span>{d.name || d.hostname} (<code>{d.hostname}</code>)</span>
                        </label>
                      ))}
                    </div>
                  )}
                </OtaDialog>
              )}

              {exportingOffline && (
                <OtaDialog
                  title={`生成离线升级包 · ${group.name}`}
                  submitLabel="开始打包"
                  onClose={() => setExportingOffline(false)}
                  onSubmit={async form => {
                    const platforms = form.getAll('platforms').map(v => String(v)).filter(Boolean)
                    if (platforms.length === 0) throw new Error('请至少勾选一个目标操作系统架构。')
                    const includeAgent = form.get('includeAgent') === 'on'
                    await api.exportOfflinePackage(group.id, platforms, includeAgent)
                    onNotify('已提交离线升级包构建任务')
                    state.reload()
                  }}
                >
                  <div className="ota-form-grid">
                    <div className="ota-field is-full">
                      <span>目标终端平台 *</span>
                      <div className="ota-check-list">
                        {['linux-x64', 'linux-arm64', 'win-x64', 'osx-arm64'].map(p => (
                          <label key={p} className="ota-check-row">
                            <input type="checkbox" name="platforms" value={p} defaultChecked={p === 'linux-x64'} />
                            <code>{p}</code>
                          </label>
                        ))}
                      </div>
                    </div>
                    <label className="ota-field is-full ota-checkbox-field">
                      <span>包含终端守护 Agent</span>
                      <span className="ota-inline-check">
                        <input type="checkbox" name="includeAgent" defaultChecked />
                        <span>一并打包离线现场首装所需的 ota-agent 二进制</span>
                      </span>
                    </label>
                  </div>
                </OtaDialog>
              )}
            </>
          )}
        </OtaLoadBoundary>
      </section>
    </div>
  )
}

function GroupEditorModal({
  editing,
  api,
  onClose,
  onSaved,
}: {
  editing?: Group
  api: OtaViewProps['api']
  onClose(): void
  onSaved(groupId: string, msg: string): void
}) {
  const [useWindow, setUseWindow] = useState(Boolean(editing?.maintenanceWindow))

  return (
    <OtaDialog
      title={editing ? `编辑分组 · ${editing.name}` : '新建设备分组'}
      submitLabel="保存分组"
      onClose={onClose}
      onSubmit={async form => {
        const name = String(form.get('name') ?? '').trim()
        const description = String(form.get('description') ?? '').trim()
        if (!name) throw new Error('请输入分组名称。')
        let win: MaintenanceWindow | null = null
        if (useWindow) {
          win = {
            start: String(form.get('winStart') ?? '02:00').trim() || '02:00',
            end: String(form.get('winEnd') ?? '05:00').trim() || '05:00',
            days: [],
            timeZone: String(form.get('timeZone') ?? 'Asia/Shanghai').trim() || 'Asia/Shanghai',
          }
        }
        if (editing) {
          const updated = await api.updateGroup(editing.id, name, description, win)
          onSaved(updated.id, `已更新分组「${updated.name}」`)
        } else {
          const created = await api.createGroup(name, description, win)
          onSaved(created.id, `已创建分组「${created.name}」`)
        }
      }}
    >
      <div className="ota-form-grid">
        <label className="ota-field is-full">
          <span>分组名称 *</span>
          <input name="name" defaultValue={editing?.name ?? ''} required placeholder="例如：一车间 CNC 数控终端组" />
        </label>
        <label className="ota-field is-full">
          <span>分组说明</span>
          <textarea name="description" rows={2} defaultValue={editing?.description ?? ''} placeholder="备注产线位置、负责人或升级要求…" />
        </label>
        <label className="ota-field is-full ota-checkbox-field">
          <span>定时维护时间窗</span>
          <span className="ota-inline-check">
            <input type="checkbox" checked={useWindow} onChange={e => setUseWindow(e.target.checked)} />
            <span>仅在允许的停机时间窗口内执行自动升级</span>
          </span>
        </label>
        {useWindow && (
          <>
            <label className="ota-field">
              <span>开始时间 (HH:mm)</span>
              <input name="winStart" defaultValue={editing?.maintenanceWindow?.start ?? '02:00'} />
            </label>
            <label className="ota-field">
              <span>结束时间 (HH:mm)</span>
              <input name="winEnd" defaultValue={editing?.maintenanceWindow?.end ?? '05:00'} />
            </label>
            <label className="ota-field is-full">
              <span>时区</span>
              <input name="timeZone" defaultValue={editing?.maintenanceWindow?.timeZone ?? 'Asia/Shanghai'} />
            </label>
          </>
        )}
      </div>
    </OtaDialog>
  )
}
