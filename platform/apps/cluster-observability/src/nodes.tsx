import { useCallback, useMemo, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  CheckCircle2,
  Cpu,
  HardDrive,
  Layers,
  Network,
  PauseCircle,
  PlayCircle,
  Search,
  Server,
  ShieldAlert,
} from 'lucide-react'
import type { ClusterNodeItem } from './types'
import {
  formatBytes,
  formatDateTime,
  formatObsError,
  formatUptime,
  ObsBadge,
  ObsFeedback,
  ObsLoadBoundary,
  ObsProgressBar,
  type ObsTone,
  type ObsViewProps,
  useObsLoad,
} from './ui'

type RoleFilter = 'all' | 'control-plane' | 'worker' | 'attention'

function nodeStatusBadge(node: ClusterNodeItem): { label: string; tone: ObsTone } {
  if (node.status === 'NotReady') return { label: '未就绪 (NotReady)', tone: 'danger' }
  if (!node.schedulable || node.status === 'SchedulingDisabled') {
    return { label: '已封锁调度 (Cordoned)', tone: 'warn' }
  }
  if (node.status === 'Ready') return { label: '运行正常 (Ready)', tone: 'success' }
  return { label: node.status, tone: 'neutral' }
}

export function ObsNodesView({ api, can, onAccessError }: ObsViewProps) {
  const load = useCallback((signal: AbortSignal) => api.nodes(signal), [api])
  const state = useObsLoad(load)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [pendingToggle, setPendingToggle] = useState<{ node: ClusterNodeItem; nextSchedulable: boolean } | null>(null)
  const [busyNode, setBusyNode] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState<{ text: string; danger?: boolean } | null>(null)

  const readyNodes = state.kind === 'ready' ? state.data.nodes : []

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase()
    return readyNodes.filter(node => {
      if (roleFilter === 'control-plane' && !node.roles.some(r => r.includes('control-plane') || r.includes('master'))) {
        return false
      }
      if (roleFilter === 'worker' && !node.roles.includes('worker')) {
        return false
      }
      if (roleFilter === 'attention' && node.status === 'Ready' && node.schedulable) {
        return false
      }
      if (!q) return true
      return (
        node.name.toLowerCase().includes(q) ||
        node.internalIp.toLowerCase().includes(q) ||
        node.osImage.toLowerCase().includes(q) ||
        node.roles.some(r => r.toLowerCase().includes(q))
      )
    })
  }, [readyNodes, roleFilter, search])

  async function confirmScheduleToggle() {
    if (!pendingToggle) return
    const { node, nextSchedulable } = pendingToggle
    setBusyNode(node.name)
    setActionMsg(null)
    try {
      if (nextSchedulable) {
        await api.uncordonNode(node.name)
        setActionMsg({ text: `已恢复节点 ${node.name} 的 Pod 调度（Uncordon）。` })
      } else {
        await api.cordonNode(node.name)
        setActionMsg({ text: `已封锁节点 ${node.name} 的新 Pod 调度（Cordon），存量服务继续运行。` })
      }
      setPendingToggle(null)
      state.reload()
    } catch (err) {
      setActionMsg({ text: formatObsError(err), danger: true })
    } finally {
      setBusyNode(null)
    }
  }

  return (
    <ObsLoadBoundary state={state} onAccessError={onAccessError} onRetry={state.reload}>
      {data => {
        const activeNode =
          filteredNodes.find(n => n.name === selectedName) ??
          data.nodes.find(n => n.name === selectedName) ??
          filteredNodes[0] ??
          null
        const allowCordon = data.canCordon && can('node.cordon')

        return (
          <div className="obs-stack">
            <div className="obs-filter-bar">
              <div className="obs-search-box">
                <Search size={14} aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="搜索节点主机名、IP、系统镜像或角色…"
                  aria-label="搜索服务器节点"
                />
              </div>
              <div className="obs-segmented" role="tablist" aria-label="节点筛选">
                {(
                  [
                    ['all', `全部 (${data.nodes.length})`],
                    ['control-plane', '控制面'],
                    ['worker', '工作节点'],
                    ['attention', '需关注 / 已封锁'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={roleFilter === key}
                    className={`obs-seg-btn ${roleFilter === key ? 'is-active' : ''}`}
                    onClick={() => setRoleFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="obs-filter-meta">
                <ObsBadge tone={data.sourceMode === 'k3s_api' ? 'brand' : 'neutral'}>
                  {data.sourceMode === 'k3s_api' ? `集群 ${data.clusterName}` : '单机服务器运行态'}
                </ObsBadge>
              </div>
            </div>

            {data.warning && <ObsFeedback>{data.warning}</ObsFeedback>}
            {actionMsg && <ObsFeedback danger={actionMsg.danger}>{actionMsg.text}</ObsFeedback>}

            {filteredNodes.length === 0 ? (
              <div className="obs-empty">没有符合筛选条件的服务器节点。</div>
            ) : (
              <div className="obs-node-grid">
                {filteredNodes.map(node => {
                  const st = nodeStatusBadge(node)
                  const isSelected = activeNode?.name === node.name
                  return (
                    <article
                      key={node.name}
                      className={`obs-card obs-node-card ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedName(node.name)}
                    >
                      <div className="obs-node-card-head">
                        <div className="obs-node-identity">
                          <Server size={16} aria-hidden="true" />
                          <strong>{node.name}</strong>
                          <code className="obs-ip-tag">{node.internalIp}</code>
                        </div>
                        <ObsBadge tone={st.tone}>{st.label}</ObsBadge>
                      </div>

                      <div className="obs-role-row">
                        {node.roles.map(role => (
                          <ObsBadge key={role} tone={role.includes('control-plane') ? 'brand' : 'neutral'}>
                            {role}
                          </ObsBadge>
                        ))}
                        <span className="obs-muted">
                          {node.osImage} · {node.architecture} · 运行 {formatUptime(node.uptimeSeconds)}
                        </span>
                      </div>

                      <div className="obs-node-meters">
                        <ObsProgressBar
                          label="CPU 负载"
                          percent={node.cpu.usagePercent}
                          detail={`${node.cpu.usedCores} / ${node.cpu.capacityCores} 核 (${node.cpu.usagePercent}%)${node.cpu.load1 !== null ? ` · Load1 ${node.cpu.load1}` : ''}`}
                        />
                        <ObsProgressBar
                          label="物理内存"
                          percent={node.memory.usagePercent}
                          detail={`${formatBytes(node.memory.usedBytes)} / ${formatBytes(node.memory.capacityBytes)} (${node.memory.usagePercent}%)`}
                        />
                        <ObsProgressBar
                          label="磁盘存储"
                          percent={node.disk.usagePercent}
                          detail={
                            node.disk.capacityBytes > 0
                              ? `${formatBytes(node.disk.usedBytes)} / ${formatBytes(node.disk.capacityBytes)} (${node.disk.usagePercent}%)`
                              : '按挂载卷动态分配'
                          }
                        />
                        <ObsProgressBar
                          label={data.sourceMode === 'k3s_api' ? 'Pod 实例容量' : '运行服务进程'}
                          percent={node.pods.usagePercent}
                          detail={`运行 ${node.pods.running} / 上限 ${node.pods.capacity}${node.pods.failed > 0 ? ` · 异常 ${node.pods.failed}` : ''}`}
                        />
                      </div>

                      <div className="obs-node-card-foot">
                        <span className="obs-muted">
                          {node.kubeletVersion} · {node.containerRuntime}
                        </span>
                        <div className="obs-inline-actions" onClick={e => e.stopPropagation()}>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedName(node.name)}
                          >
                            服务器详情
                          </Button>
                          {allowCordon && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busyNode === node.name}
                              icon={node.schedulable ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                              onClick={() =>
                                setPendingToggle({ node, nextSchedulable: !node.schedulable })
                              }
                            >
                              {node.schedulable ? '封锁调度 (Cordon)' : '恢复调度 (Uncordon)'}
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {activeNode && (
              <div className="obs-card obs-node-detail" aria-label={`节点详情 ${activeNode.name}`}>
                <div className="obs-card-header">
                  <div>
                    <h3 className="obs-card-title">
                      服务器深入诊断：{activeNode.name}（{activeNode.internalIp}）
                    </h3>
                    <p className="obs-muted">
                      内核 {activeNode.kernelVersion || '—'} · 运行时 {activeNode.containerRuntime} · 接入时间{' '}
                      {formatDateTime(activeNode.createdAt)}
                    </p>
                  </div>
                  {activeNode.network.rxBytes + activeNode.network.txBytes > 0 && (
                    <div className="obs-net-chip">
                      <Network size={14} aria-hidden="true" />
                      <span>
                        网卡 {activeNode.network.interfaces} 块 · 累计入站 {formatBytes(activeNode.network.rxBytes)} / 出站{' '}
                        {formatBytes(activeNode.network.txBytes)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="obs-detail-columns">
                  <div>
                    <h4 className="obs-subtitle">
                      <CheckCircle2 size={14} /> 节点健康探针 (Conditions)
                    </h4>
                    <div className="obs-table-wrap">
                      <table className="obs-table">
                        <thead>
                          <tr>
                            <th>检查项</th>
                            <th>状态</th>
                            <th>原因 / 说明</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeNode.conditions.map(cond => {
                            const healthy =
                              cond.type === 'Ready' ? cond.status === 'True' : cond.status === 'False'
                            return (
                              <tr key={cond.type}>
                                <td>
                                  <code>{cond.type}</code>
                                </td>
                                <td>
                                  <ObsBadge tone={healthy ? 'success' : 'danger'}>
                                    {cond.status}
                                  </ObsBadge>
                                </td>
                                <td className="obs-muted">
                                  {cond.reason ? `${cond.reason}：` : ''}
                                  {cond.message || '正常'}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h4 className="obs-subtitle">
                      <Layers size={14} /> 节点承载工作负载 ({activeNode.workloads.length})
                    </h4>
                    {activeNode.workloads.length === 0 ? (
                      <div className="obs-empty-inline">当前节点暂无工作负载记录。</div>
                    ) : (
                      <div className="obs-table-wrap">
                        <table className="obs-table">
                          <thead>
                            <tr>
                              <th>命名空间 / 实例</th>
                              <th>状态</th>
                              <th>CPU / 内存</th>
                              <th>重启</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeNode.workloads.map(w => (
                              <tr key={`${w.namespace}/${w.name}`}>
                                <td>
                                  <span className="obs-ns-pill">{w.namespace}</span>{' '}
                                  <code>{w.name}</code>
                                </td>
                                <td>
                                  <ObsBadge
                                    tone={
                                      w.status === 'Running'
                                        ? 'success'
                                        : w.status === 'Pending'
                                          ? 'warn'
                                          : 'danger'
                                    }
                                  >
                                    {w.status}
                                  </ObsBadge>
                                </td>
                                <td>
                                  <Cpu size={12} /> {w.cpuCores}c · <HardDrive size={12} />{' '}
                                  {formatBytes(w.memoryBytes)}
                                </td>
                                <td>{w.restarts}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                {activeNode.events.length > 0 && (
                  <div className="obs-events-block">
                    <h4 className="obs-subtitle">
                      <ShieldAlert size={14} /> 最近节点事件
                    </h4>
                    <ul className="obs-event-list">
                      {activeNode.events.map((ev, idx) => (
                        <li key={`${ev.reason}-${idx}`}>
                          <ObsBadge tone={ev.type === 'Warning' ? 'warn' : 'neutral'}>
                            {ev.type}
                          </ObsBadge>
                          <strong>{ev.reason}</strong>
                          <span>{ev.message}</span>
                          <span className="obs-muted">
                            (x{ev.count} · {formatDateTime(ev.lastTimestamp)})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="obs-labels-block">
                  <span className="obs-muted">节点标签：</span>
                  {Object.entries(activeNode.labels).map(([k, v]) => (
                    <code key={k} className="obs-kv-tag">
                      {k}={v}
                    </code>
                  ))}
                  {activeNode.taints.map(t => (
                    <ObsBadge key={`${t.key}:${t.effect}`} tone="warn">
                      污点 {t.key}={t.value ?? ''}:{t.effect}
                    </ObsBadge>
                  ))}
                </div>
              </div>
            )}

            <Modal
              open={pendingToggle !== null}
              closeLabel="关闭"
              onClose={() => {
                if (!busyNode) setPendingToggle(null)
              }}
              title={
                pendingToggle?.nextSchedulable
                  ? `恢复节点调度：${pendingToggle.node.name}`
                  : `封锁节点调度：${pendingToggle?.node.name ?? ''}`
              }
            >
              {pendingToggle && (
                <div className="obs-modal-body">
                  <p>
                    {pendingToggle.nextSchedulable
                      ? `确认解除节点「${pendingToggle.node.name}」的调度封锁（Uncordon）？解除后 K3s 调度器将重新允许新 Pod 调度至该服务器。`
                      : `确认封锁节点「${pendingToggle.node.name}」的调度（Cordon）？封锁后 K3s 将不再向该服务器分配新的 Pod，已在运行的存量服务不受影响。`}
                  </p>
                  <div className="obs-modal-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(busyNode)}
                      onClick={() => setPendingToggle(null)}
                    >
                      取消
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={Boolean(busyNode)}
                      onClick={() => void confirmScheduleToggle()}
                    >
                      {busyNode
                        ? '正在提交…'
                        : pendingToggle.nextSchedulable
                          ? '确认恢复调度'
                          : '确认封锁调度'}
                    </Button>
                  </div>
                </div>
              )}
            </Modal>
          </div>
        )
      }}
    </ObsLoadBoundary>
  )
}
