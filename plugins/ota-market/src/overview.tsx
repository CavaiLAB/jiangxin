import { useCallback } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Activity, ArrowRight, Boxes, CheckCircle2, CloudUpload, Cpu, Layers, ShieldCheck, TriangleAlert,
} from 'lucide-react'
import {
  formatDateTime, OtaBadge, OtaLoadBoundary, useOtaLoad, type OtaViewProps,
} from './ui'

export function OtaOverviewView({ api, can, navigate, onAccessError }: OtaViewProps) {
  const loader = useCallback(async (signal: AbortSignal) => {
    const [apps, devices, groups, bundles, activeReleases, recentEvents, systemInfo, pendingJoins] = await Promise.all([
      api.apps(signal),
      api.devices(undefined, signal),
      api.groups(signal),
      api.bundles(signal),
      api.activeReleases(signal).catch(() => []),
      api.recentEvents(12, false, signal).catch(() => []),
      api.systemInfo(signal).catch(() => null),
      can('device.enroll') ? api.joinRequests(false, signal).catch(() => []) : Promise.resolve([]),
    ])
    return { apps, devices, groups, bundles, activeReleases, recentEvents, systemInfo, pendingJoins }
  }, [api, can])

  const state = useOtaLoad(loader)

  return (
    <OtaLoadBoundary state={state} onAccessError={onAccessError}>
      {({ apps, devices, groups, bundles, activeReleases, recentEvents, systemInfo, pendingJoins }) => {
        const onlineDevices = devices.filter(d => d.online && !d.revoked).length
        const activeDevices = devices.filter(d => !d.revoked).length
        const totalReleases = apps.reduce((sum, a) => sum + a.releaseCount, 0)
        const totalDownloads = apps.reduce((sum, a) => sum + (a.downloads ?? 0), 0)
        const autoPausedCount = activeReleases.filter(r => r.autoPaused).length
        const publishedBundles = bundles.filter(b => b.status === 'published').length

        return (
          <div className="ota-page-stack">
            <div className="ota-kpi-grid" role="list" aria-label="OTA 核心指标">
              <article className="ota-kpi-card" role="listitem" onClick={() => navigate('ota-apps')}>
                <div className="ota-kpi-head">
                  <span>托管应用</span>
                  <span className="ota-kpi-icon" data-tone="brand"><Boxes size={17} /></span>
                </div>
                <strong className="ota-kpi-value">{apps.length}</strong>
                <p className="ota-kpi-sub">累计 {totalReleases} 个版本 · {totalDownloads} 次下载</p>
              </article>

              <article className="ota-kpi-card" role="listitem" onClick={() => navigate('ota-devices')}>
                <div className="ota-kpi-head">
                  <span>在线终端 / 注册设备</span>
                  <span className="ota-kpi-icon" data-tone="green"><Cpu size={17} /></span>
                </div>
                <strong className="ota-kpi-value">{onlineDevices} <small>/ {activeDevices}</small></strong>
                <p className="ota-kpi-sub">
                  {pendingJoins.length > 0 ? `${pendingJoins.length} 台设备待审批接入` : '终端心跳与指令通道正常'}
                </p>
              </article>

              <article className="ota-kpi-card" role="listitem" onClick={() => navigate('ota-apps')}>
                <div className="ota-kpi-head">
                  <span>进行中通道发布</span>
                  <span className="ota-kpi-icon" data-tone={autoPausedCount > 0 ? 'red' : 'brand'}>
                    <CloudUpload size={17} />
                  </span>
                </div>
                <strong className="ota-kpi-value">{activeReleases.length}</strong>
                <p className="ota-kpi-sub">
                  {autoPausedCount > 0 ? `${autoPausedCount} 个通道触发异常自动熔断` : '支持按比例灰度与失败自动熔断'}
                </p>
              </article>

              <article className="ota-kpi-card" role="listitem" onClick={() => navigate('ota-groups')}>
                <div className="ota-kpi-head">
                  <span>设备分组与发布单</span>
                  <span className="ota-kpi-icon" data-tone="amber"><Layers size={17} /></span>
                </div>
                <strong className="ota-kpi-value">{groups.length} <small>组 · {publishedBundles} 单</small></strong>
                <p className="ota-kpi-sub">共 {bundles.length} 张多应用原子发布单</p>
              </article>
            </div>

            {pendingJoins.length > 0 && (
              <div className="ota-callout" data-tone="amber">
                <div className="ota-callout-copy">
                  <TriangleAlert size={16} />
                  <span>当前有 <strong>{pendingJoins.length}</strong> 台终端执行了一键安装指令并等待管理员审批入组。</span>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('ota-devices')}>
                  前往审批 <ArrowRight size={14} />
                </Button>
              </div>
            )}

            <div className="ota-two-col-panels">
              <section className="ota-panel" aria-label="活跃升级漏斗">
                <header className="ota-panel-head">
                  <div>
                    <h3>活跃发布漏斗</h3>
                    <p>实时跟踪各通道当前版本下发、下载切换与健康收敛进度</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => navigate('ota-apps')}>
                    管理应用版本
                  </Button>
                </header>
                {activeReleases.length === 0 ? (
                  <div className="ota-empty-inline">当前暂无正在灰度推进中的新版本，所有终端版本已收敛或尚未发布。</div>
                ) : (
                  <div className="ota-funnel-list">
                    {activeReleases.map(rel => {
                      const total = Math.max(
                        1,
                        rel.funnel.offered + rel.funnel.waiting,
                      )
                      const healthyPct = Math.round((rel.funnel.healthy / total) * 100)
                      return (
                        <div key={`${rel.app}:${rel.channel}:${rel.version}`} className="ota-funnel-row">
                          <div className="ota-funnel-top">
                            <div className="ota-funnel-title">
                              <strong>{rel.app}</strong>
                              <code>{rel.version}</code>
                              <OtaBadge tone="brand">{rel.channel}</OtaBadge>
                              <OtaBadge tone={rel.paused ? 'amber' : 'green'}>
                                {rel.autoPaused ? '自动熔断' : rel.paused ? '已暂停' : `灰度 ${rel.rolloutPercent}%`}
                              </OtaBadge>
                            </div>
                            <span className="ota-muted-text">健康 {rel.funnel.healthy} · 推进中 {rel.moving} · 失败 {rel.funnel.failed + rel.funnel.broken}</span>
                          </div>
                          <div className="ota-progress-track" aria-label={`${rel.app} 升级健康率 ${healthyPct}%`}>
                            <div className="ota-progress-bar" style={{ width: `${Math.min(100, healthyPct)}%` }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              <section className="ota-panel" aria-label="最近终端事件">
                <header className="ota-panel-head">
                  <div>
                    <h3>最近终端动态</h3>
                    <p>最新上报的安装升级、回滚与远程运维指令回执</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => navigate('ota-operations')}>
                    全部操作记录
                  </Button>
                </header>
                {recentEvents.length === 0 ? (
                  <div className="ota-empty-inline">暂无终端升级或远程运维事件上报。</div>
                ) : (
                  <div className="ota-table-wrap">
                    <table className="ota-table" aria-label="最近终端事件列表">
                      <thead>
                        <tr>
                          <th>终端</th>
                          <th>应用 / 动作</th>
                          <th>版本变迁</th>
                          <th>结果</th>
                          <th>时间</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentEvents.map(ev => (
                          <tr key={ev.id}>
                            <td><strong>{ev.deviceName || ev.deviceId}</strong></td>
                            <td>
                              <span>{ev.app || 'Agent'}</span>
                              <small className="ota-sub-cell">{ev.type}</small>
                            </td>
                            <td>
                              <code>{ev.fromVersion ?? '—'} → {ev.toVersion ?? '—'}</code>
                            </td>
                            <td>
                              <OtaBadge tone={ev.success ? 'green' : 'red'}>
                                {ev.success ? '成功' : '失败'}
                              </OtaBadge>
                            </td>
                            <td className="ota-muted-text">{formatDateTime(ev.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            {systemInfo && (
              <section className="ota-panel ota-sysinfo-strip" aria-label="市场引擎与信任链">
                <div className="ota-sysinfo-item">
                  <ShieldCheck size={16} />
                  <div>
                    <span>市场签名公钥</span>
                    <code>{systemInfo.marketKey.alg} · {systemInfo.marketKey.keyId}</code>
                  </div>
                </div>
                <div className="ota-sysinfo-item">
                  <Activity size={16} />
                  <div>
                    <span>终端同步心跳</span>
                    <strong>每 {systemInfo.agentSyncIntervalSeconds} 秒</strong>
                  </div>
                </div>
                <div className="ota-sysinfo-item">
                  <CheckCircle2 size={16} />
                  <div>
                    <span>失败自动熔断策略</span>
                    <strong>样本 ≥ {systemInfo.autoPauseMinSamples} 台且失败率 ≥ {systemInfo.autoPauseFailurePercent}%</strong>
                  </div>
                </div>
                <div className="ota-sysinfo-item">
                  <Boxes size={16} />
                  <div>
                    <span>服务引擎版本</span>
                    <code>v{systemInfo.version} ({systemInfo.timeZone})</code>
                  </div>
                </div>
              </section>
            )}
          </div>
        )
      }}
    </OtaLoadBoundary>
  )
}
