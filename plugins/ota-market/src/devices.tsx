import { useCallback, useState } from 'react'
import { Button, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Ban, Check, Copy, Cpu, KeyRound, Play, Plus, RotateCcw, Search, Square, Terminal, UserCheck, X,
} from 'lucide-react'
import type { CommandType, Device, Group, OtaApp } from './types'
import {
  formatDateTime, formatOtaError, operationStatusMeta, OtaBadge, OtaDialog, OtaFeedback,
  OtaLoadBoundary, useOtaLoad, type OtaViewProps,
} from './ui'

type DeviceTab = 'fleet' | 'joins' | 'tokens'

export function OtaDevicesView({ api, can, onAccessError }: OtaViewProps) {
  const [tab, setTab] = useState<DeviceTab>('fleet')
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [groupFilter, setGroupFilter] = useState<string>('all')
  const [inspecting, setInspecting] = useState<Device | null>(null)
  const [creatingToken, setCreatingToken] = useState(false)
  const [revealedToken, setRevealedToken] = useState<{ name: string; secret: string; serverUrl: string } | null>(null)
  const [copiedCmd, setCopiedCmd] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; danger?: boolean } | null>(null)

  const loader = useCallback(async (signal: AbortSignal) => {
    const [devices, groups, apps, sysInfo, joinRequests, enrollTokens] = await Promise.all([
      api.devices(undefined, signal),
      api.groups(signal),
      api.apps(signal),
      api.systemInfo(signal).catch(() => null),
      can('device.enroll') ? api.joinRequests(true, signal).catch(() => []) : Promise.resolve([]),
      can('device.enroll') ? api.enrollTokens(signal).catch(() => []) : Promise.resolve([]),
    ])
    return { devices, groups, apps, sysInfo, joinRequests, enrollTokens }
  }, [api, can])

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
    <OtaLoadBoundary state={state} onAccessError={onAccessError}>
      {({ devices, groups, apps, sysInfo, joinRequests, enrollTokens }) => {
        const pendingJoins = joinRequests.filter(j => j.status === 'pending')
        const kw = keyword.trim().toLocaleLowerCase()
        const filteredDevices = devices.filter(d => {
          if (statusFilter === 'online' && (!d.online || d.revoked)) return false
          if (statusFilter === 'offline' && (d.online || d.revoked)) return false
          if (statusFilter === 'revoked' && !d.revoked) return false
          if (groupFilter !== 'all' && (d.groupId ?? '') !== groupFilter) return false
          if (kw) {
            const hay = `${d.name} ${d.hostname} ${d.os} ${d.arch} ${d.groupName ?? ''} ${d.tags.join(' ')}`.toLocaleLowerCase()
            if (!hay.includes(kw)) return false
          }
          return true
        })

        return (
          <div className="ota-page-stack">
            <div className="ota-toolbar">
              <div className="ota-toolbar-left">
                <SegmentedControl
                  id="ota-device-tabs"
                  label="设备管理页签"
                  value={tab}
                  onChange={v => setTab(v as DeviceTab)}
                  options={[
                    { value: 'fleet', label: `终端设备 (${devices.length})` },
                    ...(can('device.enroll')
                      ? [
                          {
                            value: 'joins',
                            label: pendingJoins.length > 0 ? `接入审批 (${pendingJoins.length})` : '接入审批',
                          },
                          { value: 'tokens', label: `注册令牌 (${enrollTokens.length})` },
                        ]
                      : []),
                  ]}
                />
              </div>

              <div className="ota-toolbar-right">
                {tab === 'fleet' && (
                  <>
                    <label className="ota-search-box">
                      <Search size={14} />
                      <input
                        type="search"
                        aria-label="搜索终端设备"
                        value={keyword}
                        onChange={e => setKeyword(e.target.value)}
                        placeholder="搜索设备名、主机名、标签…"
                      />
                    </label>
                    <select
                      aria-label="设备状态筛选"
                      className="ota-select"
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value)}
                    >
                      <option value="all">全部状态</option>
                      <option value="online">在线</option>
                      <option value="offline">离线</option>
                      <option value="revoked">已吊销</option>
                    </select>
                    <select
                      aria-label="设备分组筛选"
                      className="ota-select"
                      value={groupFilter}
                      onChange={e => setGroupFilter(e.target.value)}
                    >
                      <option value="all">全部分组</option>
                      {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </>
                )}
                {can('device.enroll') && (
                  <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setCreatingToken(true)}>
                    签发注册令牌
                  </Button>
                )}
              </div>
            </div>

            {feedback && <OtaFeedback danger={feedback.danger}>{feedback.text}</OtaFeedback>}

            {tab === 'fleet' && (
              filteredDevices.length === 0 ? (
                <div className="ota-empty-panel">
                  <Cpu size={26} />
                  <p>暂无匹配的终端设备。签发注册令牌并在目标机器执行 Agent 安装命令即可自动注册。</p>
                </div>
              ) : (
                <div className="ota-table-wrap">
                  <table className="ota-table" aria-label="终端设备表格">
                    <thead>
                      <tr>
                        <th>终端名称 / 主机名</th>
                        <th>系统 / Agent</th>
                        <th>所属分组</th>
                        <th>在线状态</th>
                        <th>托管应用实例</th>
                        <th>最近通信</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDevices.map(dev => (
                        <tr key={dev.id}>
                          <td>
                            <strong>{dev.name || dev.hostname}</strong>
                            <small className="ota-sub-cell"><code>{dev.hostname}</code></small>
                          </td>
                          <td>
                            <code>{dev.os}/{dev.arch}</code>
                            <small className="ota-sub-cell">Agent {dev.agentVersion || '—'}</small>
                          </td>
                          <td>{dev.groupName || <span className="ota-muted-text">未分组</span>}</td>
                          <td>
                            <OtaBadge tone={dev.revoked ? 'red' : dev.online ? 'green' : 'neutral'}>
                              {dev.revoked ? '已吊销' : dev.managedOffline ? '离线托管' : dev.online ? '在线' : '离线'}
                            </OtaBadge>
                          </td>
                          <td>
                            {dev.installations.length === 0 ? (
                              <span className="ota-muted-text">无实例</span>
                            ) : (
                              <div className="ota-member-chips">
                                {dev.installations.slice(0, 3).map(inst => (
                                  <span key={inst.id} className="ota-member-chip">
                                    {inst.app} <code>{inst.currentVersion ?? inst.state}</code>
                                  </span>
                                ))}
                                {dev.installations.length > 3 && (
                                  <span className="ota-muted-text">+{dev.installations.length - 3}</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="ota-muted-text">{formatDateTime(dev.lastSeenAt ?? dev.enrolledAt)}</td>
                          <td>
                            <Button variant="outline" size="sm" onClick={() => setInspecting(dev)}>
                              管控详情
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'joins' && (
              joinRequests.length === 0 ? (
                <div className="ota-empty-panel">
                  <UserCheck size={26} />
                  <p>近 30 天内暂无终端一键接入审批请求。</p>
                </div>
              ) : (
                <div className="ota-table-wrap">
                  <table className="ota-table" aria-label="终端接入审批列表">
                    <thead>
                      <tr>
                        <th>主机名 / 来源 IP</th>
                        <th>系统环境</th>
                        <th>来源应用 / 期望分组</th>
                        <th>状态</th>
                        <th>请求时间</th>
                        <th>审批操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {joinRequests.map(req => (
                        <tr key={req.id}>
                          <td>
                            <strong>{req.hostname}</strong>
                            <small className="ota-sub-cell"><code>{req.address}</code></small>
                          </td>
                          <td><code>{req.os}/{req.arch} ({req.osVersion})</code></td>
                          <td>
                            <span>{req.appName || req.appKey}</span>
                            {req.groupName && <small className="ota-sub-cell">分组：{req.groupName}</small>}
                          </td>
                          <td>
                            <OtaBadge tone={req.status === 'approved' ? 'green' : req.status === 'pending' ? 'amber' : 'red'}>
                              {req.status === 'pending' ? '待审批' : req.status === 'approved' ? '已批准' : req.status === 'rejected' ? '已拒绝' : '已过期'}
                            </OtaBadge>
                          </td>
                          <td className="ota-muted-text">{formatDateTime(req.createdAt)}</td>
                          <td>
                            {req.status === 'pending' && can('device.enroll') && (
                              <div className="ota-row-actions">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  icon={<Check size={13} />}
                                  onClick={() => void runAction(async () => {
                                    await api.approveJoin(req.id, req.groupId)
                                    return `已批准终端 ${req.hostname} 接入`
                                  })}
                                >
                                  批准
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  icon={<X size={13} />}
                                  onClick={() => void runAction(async () => {
                                    await api.rejectJoin(req.id, '管理员拒绝接入')
                                    return `已拒绝终端 ${req.hostname} 接入请求`
                                  })}
                                >
                                  拒绝
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'tokens' && (
              enrollTokens.length === 0 ? (
                <div className="ota-empty-panel">
                  <KeyRound size={26} />
                  <p>尚未签发终端注册令牌 (ote_*)。点击右上角「签发注册令牌」生成批量装机指令。</p>
                </div>
              ) : (
                <div className="ota-table-wrap">
                  <table className="ota-table" aria-label="终端注册令牌列表">
                    <thead>
                      <tr>
                        <th>令牌名称</th>
                        <th>前缀</th>
                        <th>自动归属分组</th>
                        <th>已用 / 上限</th>
                        <th>有效期至</th>
                        <th>状态</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {enrollTokens.map(tk => (
                        <tr key={tk.id}>
                          <td><strong>{tk.name}</strong></td>
                          <td><code>{tk.prefix}…</code></td>
                          <td>{tk.groupName || '不自动入组'}</td>
                          <td>{tk.usedCount} / {tk.maxUses}</td>
                          <td className="ota-muted-text">{formatDateTime(tk.expiresAt)}</td>
                          <td>
                            <OtaBadge tone={tk.usable ? 'green' : 'neutral'}>
                              {tk.revokedAt ? '已吊销' : tk.usable ? '可用' : '已失效'}
                            </OtaBadge>
                          </td>
                          <td>
                            {can('device.enroll') && !tk.revokedAt && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void runAction(async () => {
                                  await api.revokeEnrollToken(tk.id)
                                  return `已吊销注册令牌「${tk.name}」`
                                })}
                              >
                                吊销
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {creatingToken && (
              <OtaDialog
                title="签发终端注册令牌 (ote_*)"
                submitLabel="生成令牌与装机命令"
                onClose={() => setCreatingToken(false)}
                onSubmit={async form => {
                  const name = String(form.get('name') ?? '').trim()
                  const maxUses = Number(form.get('maxUses') || '20')
                  const validHours = Number(form.get('validHours') || '72')
                  const groupId = String(form.get('groupId') ?? '') || null
                  if (!name) throw new Error('请输入令牌备注名称。')
                  const base = sysInfo?.publicBaseUrl?.trim()
                  if (!base || !URL.canParse(base) || !/^https?:\/\/[a-z0-9.:[\]-]+\/?$/i.test(base)) {
                    throw new Error('请先在 OTA 服务配置设备可访问的 PublicBaseUrl。')
                  }
                  const created = await api.createEnrollToken(name, maxUses, validHours, groupId)
                  setRevealedToken({
                    name: created.token.name,
                    secret: created.secret,
                    serverUrl: new URL(base).origin,
                  })
                  setTab('tokens')
                  state.reload()
                }}
              >
                <div className="ota-form-grid">
                  <label className="ota-field is-full">
                    <span>令牌用途名称 *</span>
                    <input name="name" required placeholder="例如：二车间工控机首装批次" />
                  </label>
                  <label className="ota-field">
                    <span>最大可注册台数</span>
                    <input type="number" name="maxUses" min={1} max={10000} defaultValue={20} />
                  </label>
                  <label className="ota-field">
                    <span>有效时长（小时）</span>
                    <input type="number" name="validHours" min={1} max={8760} defaultValue={72} />
                  </label>
                  <label className="ota-field is-full">
                    <span>注册后自动划入分组</span>
                    <select name="groupId" className="ota-select" defaultValue="">
                      <option value="">暂不划入分组</option>
                      {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </label>
                </div>
              </OtaDialog>
            )}

            {revealedToken && (
              <OtaDialog title={`注册令牌已生成 · ${revealedToken.name}`} wide onClose={() => setRevealedToken(null)}>
                <div className="ota-secret-reveal">
                  <p>请复制下方令牌或终端一键注册命令（关闭后不再显示完整明文）：</p>
                  <code>{revealedToken.secret}</code>
                  <div className="ota-cmd-block">
                    <span>Linux / macOS 终端注册命令：</span>
                    <pre>{`ota-agent enroll --server ${revealedToken.serverUrl} --token ${revealedToken.secret}`}</pre>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={copiedCmd ? <Check size={13} /> : <Copy size={13} />}
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          `ota-agent enroll --server ${revealedToken.serverUrl} --token ${revealedToken.secret}`,
                        )
                        setCopiedCmd(true)
                        window.setTimeout(() => setCopiedCmd(false), 1500)
                      }}
                    >
                      {copiedCmd ? '已复制命令' : '复制装机命令'}
                    </Button>
                  </div>
                </div>
              </OtaDialog>
            )}

            {inspecting && (
              <DeviceDetailModal
                deviceId={inspecting.id}
                groups={groups}
                apps={apps}
                api={api}
                can={can}
                onAccessError={onAccessError}
                onClose={() => {
                  setInspecting(null)
                  state.reload()
                }}
              />
            )}
          </div>
        )
      }}
    </OtaLoadBoundary>
  )
}

function DeviceDetailModal({
  deviceId,
  groups,
  apps,
  api,
  can,
  onAccessError,
  onClose,
}: {
  deviceId: string
  groups: Group[]
  apps: OtaApp[]
  api: OtaViewProps['api']
  can: OtaViewProps['can']
  onAccessError: OtaViewProps['onAccessError']
  onClose(): void
}) {
  const [msg, setMsg] = useState<{ text: string; danger?: boolean } | null>(null)
  const [assignAppKey, setAssignAppKey] = useState<string>(apps[0]?.key ?? '')
  const [assignChannel, setAssignChannel] = useState('stable')

  const loader = useCallback(async (signal: AbortSignal) => {
    const [device, commands] = await Promise.all([
      api.device(deviceId, signal),
      api.commands(deviceId, 15, signal).catch(() => []),
    ])
    return { device, commands }
  }, [api, deviceId])

  const state = useOtaLoad(loader)

  async function exec(task: () => Promise<string>) {
    try {
      const text = await task()
      setMsg({ text })
      state.reload()
    } catch (err) {
      setMsg({ text: formatOtaError(err), danger: true })
    }
  }

  return (
    <OtaDialog title="终端远程管控详情" wide onClose={onClose}>
      <OtaLoadBoundary state={state} onAccessError={onAccessError}>
        {({ device, commands }) => (
          <div className="ota-page-stack">
            {msg && <OtaFeedback danger={msg.danger}>{msg.text}</OtaFeedback>}

            <div className="ota-device-hero">
              <div>
                <div className="ota-app-title-line">
                  <h3>{device.name || device.hostname}</h3>
                  <code>{device.hostname}</code>
                  <OtaBadge tone={device.revoked ? 'red' : device.online ? 'green' : 'neutral'}>
                    {device.revoked ? '已吊销凭证' : device.online ? '在线' : '离线'}
                  </OtaBadge>
                </div>
                <p className="ota-muted-text">
                  系统：{device.os}/{device.arch} ({device.osVersion}) · Agent：{device.agentVersion || '—'} · 最近心跳：{formatDateTime(device.lastSeenAt)}
                </p>
              </div>

              {can('device.operate') && !device.revoked && (
                <div className="ota-row-actions">
                  <select
                    aria-label="切换设备所属分组"
                    className="ota-select is-compact"
                    value={device.groupId ?? ''}
                    onChange={e => {
                      const gid = e.target.value || null
                      void exec(async () => {
                        await api.setDeviceGroup(device.id, gid)
                        return '已更新设备所属分组'
                      })
                    }}
                  >
                    <option value="">未分组</option>
                    {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Terminal size={13} />}
                    onClick={() => void exec(async () => {
                      await api.sendCommand(device.id, 'logs', null)
                      return '已下发 Agent 诊断日志拉取指令'
                    })}
                  >
                    拉取 Agent 日志
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Ban size={13} />}
                    onClick={() => void exec(async () => {
                      await api.revokeDevice(device.id)
                      return `已吊销终端 ${device.hostname} 访问凭证`
                    })}
                  >
                    吊销凭证
                  </Button>
                </div>
              )}
            </div>

            <section className="ota-sub-section" aria-label="已部署应用实例">
              <div className="ota-sub-head">
                <h4>托管应用实例 ({device.installations.length})</h4>
                {can('device.operate') && apps.length > 0 && !device.revoked && (
                  <div className="ota-inline-assign">
                    <select
                      aria-label="指派应用"
                      className="ota-select is-compact"
                      value={assignAppKey}
                      onChange={e => setAssignAppKey(e.target.value)}
                    >
                      {apps.map(a => <option key={a.key} value={a.key}>{a.name}</option>)}
                    </select>
                    <input
                      aria-label="指派通道"
                      className="ota-compact-input"
                      value={assignChannel}
                      onChange={e => setAssignChannel(e.target.value)}
                      placeholder="通道"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Plus size={13} />}
                      onClick={() => void exec(async () => {
                        if (!assignAppKey) throw new Error('请选择应用')
                        await api.assignDeviceApp(device.id, { app: assignAppKey, channel: assignChannel || 'stable' })
                        return `已向终端指派应用 ${assignAppKey}`
                      })}
                    >
                      单独指派
                    </Button>
                  </div>
                )}
              </div>

              {device.installations.length === 0 ? (
                <div className="ota-empty-inline">该终端尚未安装任何托管应用。</div>
              ) : (
                <div className="ota-table-wrap">
                  <table className="ota-table" aria-label="终端应用实例表格">
                    <thead>
                      <tr>
                        <th>应用 / 实例</th>
                        <th>当前版本 / 通道</th>
                        <th>运行状态</th>
                        <th>远程运维指令</th>
                      </tr>
                    </thead>
                    <tbody>
                      {device.installations.map(inst => {
                        const sendInstCmd = (cmd: CommandType, label: string) =>
                          void exec(async () => {
                            await api.sendCommand(device.id, cmd, inst.id)
                            return `已向实例 ${inst.app}/${inst.instance} 下发「${label}」指令`
                          })
                        return (
                          <tr key={inst.id}>
                            <td>
                              <strong>{inst.appName || inst.app}</strong>
                              <small className="ota-sub-cell"><code>{inst.instance}</code></small>
                            </td>
                            <td>
                              <code>{inst.currentVersion ?? '待安装'}</code>
                              <OtaBadge tone="brand">{inst.channel}</OtaBadge>
                            </td>
                            <td>
                              <OtaBadge tone={inst.state === 'running' ? 'green' : inst.state === 'failed' ? 'red' : 'brand'}>
                                {inst.state}
                              </OtaBadge>
                              {inst.lastError && <small className="ota-sub-cell is-danger">{inst.lastError}</small>}
                            </td>
                            <td>
                              {can('device.operate') && !device.revoked && (
                                <div className="ota-row-actions">
                                  <Button variant="outline" size="sm" icon={<Play size={12} />} onClick={() => sendInstCmd('restart', '重启')}>
                                    重启
                                  </Button>
                                  <Button variant="outline" size="sm" icon={<Square size={12} />} onClick={() => sendInstCmd('stop', '停止')}>
                                    停止
                                  </Button>
                                  <Button variant="outline" size="sm" icon={<RotateCcw size={12} />} onClick={() => sendInstCmd('rollback', '回滚')}>
                                    回滚
                                  </Button>
                                  <Button variant="outline" size="sm" icon={<Terminal size={12} />} onClick={() => sendInstCmd('logs', '日志')}>
                                    日志
                                  </Button>
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {commands.length > 0 && (
              <section className="ota-sub-section" aria-label="近期远程指令记录">
                <h4>近期远程指令回执</h4>
                <div className="ota-table-wrap">
                  <table className="ota-table" aria-label="近期指令回执列表">
                    <thead>
                      <tr>
                        <th>指令</th>
                        <th>目标</th>
                        <th>状态</th>
                        <th>时间</th>
                        <th>输出摘要</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commands.map(cmd => {
                        const meta = operationStatusMeta(cmd.status)
                        return (
                          <tr key={cmd.id}>
                            <td><code>{cmd.type}</code></td>
                            <td>{cmd.app ? `${cmd.app}/${cmd.instance}` : 'ota-agent'}</td>
                            <td><OtaBadge tone={meta.tone}>{meta.label}</OtaBadge></td>
                            <td className="ota-muted-text">{formatDateTime(cmd.finishedAt ?? cmd.createdAt)}</td>
                            <td className="ota-muted-text">{cmd.message || (cmd.log ? cmd.log.slice(0, 80) : '—')}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </OtaLoadBoundary>
    </OtaDialog>
  )
}
