import { useCallback, useState } from 'react'
import { Button, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  ArrowLeft, Check, CloudUpload, Copy, ExternalLink, KeyRound, Pause, Play, Plus, RefreshCw, Search, Settings2, Shield, Undo2,
} from 'lucide-react'
import type { InstallType, OtaApp, Release, TrustMode, Visibility } from './types'
import {
  formatBytes, formatDateTime, formatOtaError, installTypeLabel, OtaBadge, OtaDialog,
  OtaFeedback, OtaLoadBoundary, releaseStatusMeta, useOtaLoad, type OtaViewProps,
} from './ui'

const installerPlatforms = [
  ['windows-x64', '.exe,.msi'], ['windows-arm64', '.exe,.msi'],
  ['macos-x64', '.dmg,.pkg,.zip'], ['macos-arm64', '.dmg,.pkg,.zip'],
  ['linux-x64', '.sh,.run,.appimage,.deb,.rpm,.tar.gz,.tgz,.tar.xz,.txz'],
  ['linux-arm64', '.sh,.run,.appimage,.deb,.rpm,.tar.gz,.tgz,.tar.xz,.txz'],
] as const

type AppDetailTab = 'releases' | 'distribution' | 'security'

export function OtaAppsView({ api, can, onAccessError }: OtaViewProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [keyword, setKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [creatingApp, setCreatingApp] = useState(false)
  const [uploadingPkg, setUploadingPkg] = useState(false)
  const [uploadFiles, setUploadFiles] = useState<File[]>([])
  const [actionMsg, setActionMsg] = useState<{ text: string; danger?: boolean } | null>(null)

  const listLoader = useCallback((signal: AbortSignal) => api.apps(signal), [api])
  const appsState = useOtaLoad(listLoader)

  if (selectedKey) {
    return (
      <OtaAppDetailWorkspace
        appKey={selectedKey}
        api={api}
        can={can}
        onAccessError={onAccessError}
        onBack={() => {
          setSelectedKey(null)
          appsState.reload()
        }}
      />
    )
  }

  return (
    <div className="ota-page-stack">
      <div className="ota-toolbar">
        <div className="ota-toolbar-left">
          <label className="ota-search-box">
            <Search size={14} />
            <input
              type="search"
              aria-label="搜索 OTA 应用"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="搜索应用名称、编码或标签…"
            />
          </label>
          <select
            aria-label="应用形态筛选"
            className="ota-select"
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
          >
            <option value="all">全部形态</option>
            <option value="service">后台服务 (service)</option>
            <option value="program">桌面/命令行程序 (program)</option>
            <option value="static">静态资源包 (static)</option>
            <option value="agent">终端守护 (agent)</option>
          </select>
        </div>

        <div className="ota-toolbar-right">
          {can('release.publish') && (
            <Button
              variant="outline"
              size="sm"
              icon={<CloudUpload size={14} />}
              onClick={() => {
                setUploadFiles([])
                setUploadingPkg(true)
              }}
            >
              上传发布包
            </Button>
          )}
          {can('app.manage') && (
            <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setCreatingApp(true)}>
              新建应用
            </Button>
          )}
        </div>
      </div>

      {actionMsg && <OtaFeedback danger={actionMsg.danger}>{actionMsg.text}</OtaFeedback>}

      <OtaLoadBoundary state={appsState} onAccessError={onAccessError}>
        {apps => {
          const kw = keyword.trim().toLocaleLowerCase()
          const filtered = apps.filter(app => {
            if (typeFilter !== 'all' && app.type !== typeFilter) return false
            if (kw) {
              const hay = `${app.name} ${app.key} ${app.description} ${(app.tags ?? []).join(' ')}`.toLocaleLowerCase()
              if (!hay.includes(kw)) return false
            }
            return true
          })

          if (filtered.length === 0) {
            return (
              <div className="ota-empty-panel">
                <p>暂无匹配的 OTA 应用，点击右上角「新建应用」或直接「上传发布包」自动导入。</p>
              </div>
            )
          }

          return (
            <div className="ota-app-cards" role="list" aria-label="OTA 应用列表">
              {filtered.map(app => {
                const primaryChannel = app.channels[0]
                return (
                  <article
                    key={app.key}
                    role="listitem"
                    className="ota-app-card"
                    onClick={() => setSelectedKey(app.key)}
                  >
                    <div className="ota-app-card-top">
                      <div className="ota-app-avatar">
                        {Array.from(app.name || app.key)[0]?.toUpperCase() ?? 'A'}
                      </div>
                      <div className="ota-app-title-col">
                        <div className="ota-app-title-line">
                          <h3>{app.name}</h3>
                          <OtaBadge tone="brand">{installTypeLabel(app.type)}</OtaBadge>
                        </div>
                        <code>{app.key}</code>
                      </div>
                    </div>

                    <p className="ota-app-desc">{app.description || '尚未填写应用说明'}</p>

                    <div className="ota-app-meta-row">
                      <span>版本 <strong>{app.releaseCount}</strong></span>
                      <span>实例 <strong>{app.installationCount}</strong></span>
                      <span>下载 <strong>{app.downloads ?? 0}</strong></span>
                      {primaryChannel?.version && (
                        <OtaBadge tone={primaryChannel.paused ? 'amber' : 'green'}>
                          {primaryChannel.name}: {primaryChannel.version}
                        </OtaBadge>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )
        }}
      </OtaLoadBoundary>

      {creatingApp && (
        <OtaDialog
          title="新建 OTA 应用"
          submitLabel="创建应用"
          onClose={() => setCreatingApp(false)}
          onSubmit={async form => {
            const key = String(form.get('key') ?? '').trim().toLowerCase()
            const name = String(form.get('name') ?? '').trim()
            const type = (String(form.get('type') ?? 'service') || 'service') as InstallType
            const description = String(form.get('description') ?? '').trim()
            const tagsRaw = String(form.get('tags') ?? '').trim()
            if (!key || !name) throw new Error('请填写应用编码与应用名称。')
            const tags = tagsRaw ? tagsRaw.split(/[,，\s]+/).map(s => s.trim()).filter(Boolean) : []
            const created = await api.createApp({ key, name, type, description, tags })
            setActionMsg({ text: `已创建应用「${created.name} (${created.key})」` })
            appsState.reload()
            setSelectedKey(created.key)
          }}
        >
          <div className="ota-form-grid">
            <label className="ota-field">
              <span>应用名称 *</span>
              <input name="name" required maxLength={64} placeholder="例如：边缘采集网关服务" />
            </label>
            <label className="ota-field">
              <span>应用编码 (Key) *</span>
              <input name="key" required maxLength={48} placeholder="小写字母/数字/连字符，如 edge-agent" />
            </label>
            <label className="ota-field">
              <span>交付形态 *</span>
              <select name="type" defaultValue="service" className="ota-select">
                <option value="service">后台守护服务 (service)</option>
                <option value="program">桌面或命令行程序 (program)</option>
                <option value="static">静态资源包 (static)</option>
              </select>
            </label>
            <label className="ota-field">
              <span>标签（空格或逗号分隔）</span>
              <input name="tags" placeholder="例如：产线 边缘计算" />
            </label>
            <label className="ota-field is-full">
              <span>应用说明</span>
              <textarea name="description" rows={3} placeholder="描述应用的部署目标、运行环境与职责…" />
            </label>
          </div>
        </OtaDialog>
      )}

      {uploadingPkg && (
        <OtaDialog
          title="上传发布包 (.otapkg)"
          submitLabel="上传并导入"
          onClose={() => setUploadingPkg(false)}
          onSubmit={async form => {
            if (!uploadFiles.length || uploadFiles.some(file => !file.size || !/\.otapkg$/i.test(file.name))) {
              throw new Error('请选择由 ota pack 生成的 .otapkg 文件。')
            }
            const installers = installerPlatforms.flatMap(([platform]) =>
              form.getAll('installer:' + platform).flatMap(file =>
                file instanceof File && file.size > 0 ? [{ platform, file }] : []))
            const channel = String(form.get('channel') ?? '').trim()
            const notes = String(form.get('notes') ?? '').trim()
            const createApp = form.get('createApp') === 'on'
            const res = await api.uploadRelease({
              files: uploadFiles,
              installers,
              channel: channel || undefined,
              notes: notes || undefined,
              createApp,
            })
            setActionMsg({
              text: `发布包已导入：${res.app} @ ${res.release.version}${res.published ? `（已发布至 ${res.channel}）` : ''}`,
            })
            appsState.reload()
            setSelectedKey(res.app)
          }}
        >
          <div className="ota-form-grid">
            <label className="ota-field is-full">
              <span>选择发布包文件 *</span>
              <small>使用 ota pack 打包，每个平台一个 .otapkg 文件。应用和版本来自包内的 manifest.json。</small>
              <input
                type="file"
                multiple
                accept=".otapkg"
                aria-label="发布包文件"
                onChange={e => setUploadFiles(Array.from(e.target.files ?? []))}
              />
              {uploadFiles.length > 0 && (
                <small className="ota-muted-text">
                  已选 {uploadFiles.length} 个文件（共 {formatBytes(uploadFiles.reduce((s, f) => s + f.size, 0))}）
                </small>
              )}
            </label>
            <details className="ota-field is-full">
              <summary>附带供用户下载的安装程序（可选）</summary>
              <div className="ota-form-grid">
                {installerPlatforms.map(([platform, accept]) => (
                  <label key={platform} className="ota-field">
                    <span>{platform}</span>
                    <input type="file" name={'installer:' + platform} accept={accept} multiple />
                  </label>
                ))}
              </div>
              <small>同一平台每种格式限一个安装程序。通用安装程序可在多个平台重复选择。</small>
            </details>
            <label className="ota-field">
              <span>立即发布至通道（可选）</span>
              <input name="channel" placeholder="留空仅导入为待发布，或填 stable / beta" />
            </label>
            <label className="ota-field ota-checkbox-field">
              <span>自动建应用</span>
              <span className="ota-inline-check">
                <input type="checkbox" name="createApp" defaultChecked />
                <span>应用不存在时自动按包内清单创建</span>
              </span>
            </label>
            <label className="ota-field is-full">
              <span>版本更新说明</span>
              <textarea name="notes" rows={3} placeholder="记录本次版本变更、修复与升级注意事项…" />
            </label>
          </div>
        </OtaDialog>
      )}
    </div>
  )
}

function OtaAppDetailWorkspace({
  appKey,
  api,
  can,
  onAccessError,
  onBack,
}: {
  appKey: string
  api: OtaViewProps['api']
  can: OtaViewProps['can']
  onAccessError: OtaViewProps['onAccessError']
  onBack(): void
}) {
  const [tab, setTab] = useState<AppDetailTab>('releases')
  const [publishingRel, setPublishingRel] = useState<Release | null>(null)
  const [progressRel, setProgressRel] = useState<Release | null>(null)
  const [editingSettings, setEditingSettings] = useState(false)
  const [addingKey, setAddingKey] = useState(false)
  const [addingReadKey, setAddingReadKey] = useState(false)
  const [revealedSecret, setRevealedSecret] = useState<{ title: string; secret: string } | null>(null)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; danger?: boolean } | null>(null)

  const detailLoader = useCallback(async (signal: AbortSignal) => {
    const [app, releases, distribution, groups, stats, readKeys, publisherKeys] = await Promise.all([
      api.app(appKey, signal),
      api.releases(appKey, signal),
      api.distribution(appKey, signal).catch(() => null),
      api.groups(signal).catch(() => []),
      api.appStats(appKey, 30, signal).catch(() => null),
      api.readKeys(appKey, signal).catch(() => []),
      api.publisherKeys(appKey, signal).catch(() => []),
    ])
    return { app, releases, distribution, groups, stats, readKeys, publisherKeys }
  }, [api, appKey])

  const state = useOtaLoad(detailLoader)

  async function runQuick(task: () => Promise<string>) {
    try {
      const msg = await task()
      setFeedback({ text: msg })
      state.reload()
    } catch (err) {
      setFeedback({ text: formatOtaError(err), danger: true })
    }
  }

  return (
    <OtaLoadBoundary state={state} onAccessError={onAccessError}>
      {({ app, releases, distribution, groups, stats, readKeys, publisherKeys }) => (
        <div className="ota-page-stack">
          <div className="ota-detail-header">
            <div className="ota-detail-title-group">
              <Button variant="outline" size="sm" icon={<ArrowLeft size={14} />} onClick={onBack}>
                应用列表
              </Button>
              <div>
                <div className="ota-app-title-line">
                  <h2>{app.name}</h2>
                  <code>{app.key}</code>
                  <OtaBadge tone="brand">{installTypeLabel(app.type)}</OtaBadge>
                  <OtaBadge tone={app.trustMode === 'publisher' ? 'green' : 'neutral'}>
                    {app.trustMode === 'publisher' ? '发布者离线签名' : '市场托管签名'}
                  </OtaBadge>
                </div>
                <p className="ota-muted-text">{app.description || '管理版本通道、灰度比例、公开下载页与发布者公钥'}</p>
              </div>
            </div>

            <div className="ota-toolbar-right">
              <SegmentedControl
                id="ota-app-detail-tabs"
                label="应用详情页签"
                value={tab}
                onChange={v => setTab(v as AppDetailTab)}
                options={[
                  { value: 'releases', label: `版本与通道 (${releases.length})` },
                  { value: 'distribution', label: '下载页与统计' },
                  { value: 'security', label: '签名与应用设置' },
                ]}
              />
              {can('app.manage') && (
                <Button variant="outline" size="sm" icon={<Settings2 size={14} />} onClick={() => setEditingSettings(true)}>
                  编辑信息
                </Button>
              )}
            </div>
          </div>

          {feedback && <OtaFeedback danger={feedback.danger}>{feedback.text}</OtaFeedback>}

          {tab === 'releases' && (
            <>
              <section className="ota-panel" aria-label="发布通道与灰度控制">
                <header className="ota-panel-head">
                  <div>
                    <h3>发布通道与灰度控制</h3>
                    <p>调整通道放量百分比、暂停/恢复下发或查看失败自动熔断状态</p>
                  </div>
                </header>
                {app.channels.length === 0 ? (
                  <div className="ota-empty-inline">尚未在任何通道发布版本，请在下方版本列表中点击「发布到通道」。</div>
                ) : (
                  <div className="ota-channel-grid">
                    {app.channels.map(ch => (
                      <div key={ch.name} className="ota-channel-card">
                        <div className="ota-channel-head">
                          <div>
                            <strong>{ch.name}</strong>
                            <code>{ch.version ?? '未绑定版本'}</code>
                          </div>
                          <OtaBadge tone={ch.autoPaused ? 'red' : ch.paused ? 'amber' : 'green'}>
                            {ch.autoPaused ? '异常自动熔断' : ch.paused ? '已暂停' : `放量 ${ch.rolloutPercent}%`}
                          </OtaBadge>
                        </div>

                        {ch.funnel && (
                          <p className="ota-muted-text">
                            已下发 {ch.funnel.offered} · 已下载 {ch.funnel.downloaded} · 健康 {ch.funnel.healthy} · 回滚 {ch.funnel.rolledBack} · 失败 {ch.funnel.failed}
                          </p>
                        )}

                        {can('release.publish') && (
                          <div className="ota-channel-controls">
                            <select
                              aria-label={`${ch.name} 灰度比例`}
                              className="ota-select is-compact"
                              value={String(ch.rolloutPercent)}
                              onChange={e => {
                                const pct = Number(e.target.value)
                                void runQuick(async () => {
                                  await api.patchChannel(app.key, ch.name, { rolloutPercent: pct })
                                  return `已将通道 ${ch.name} 灰度比例更新为 ${pct}%`
                                })
                              }}
                            >
                              {[5, 10, 25, 50, 100].map(p => (
                                <option key={p} value={String(p)}>灰度 {p}%</option>
                              ))}
                            </select>

                            <Button
                              variant="outline"
                              size="sm"
                              icon={ch.paused ? <Play size={13} /> : <Pause size={13} />}
                              onClick={() => void runQuick(async () => {
                                await api.patchChannel(app.key, ch.name, { paused: !ch.paused })
                                return ch.paused ? `已恢复通道 ${ch.name} 下发` : `已暂停通道 ${ch.name} 下发`
                              })}
                            >
                              {ch.paused ? '恢复' : '暂停'}
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="ota-panel" aria-label="版本列表">
                <header className="ota-panel-head">
                  <div>
                    <h3>历史版本记录</h3>
                    <p>按构建序号倒序展示所有已上传版本、制品与签名信息</p>
                  </div>
                </header>
                {releases.length === 0 ? (
                  <div className="ota-empty-inline">该应用暂无任何版本，请返回列表点击「上传发布包」导入首版。</div>
                ) : (
                  <div className="ota-table-wrap">
                    <table className="ota-table" aria-label="应用版本表格">
                      <thead>
                        <tr>
                          <th>版本号 / 构建</th>
                          <th>状态</th>
                          <th>所属通道</th>
                          <th>平台制品</th>
                          <th>发布时间</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {releases.map(rel => {
                          const meta = releaseStatusMeta(rel.status)
                          return (
                            <tr key={rel.id}>
                              <td>
                                <strong>{rel.version}</strong>
                                <small className="ota-sub-cell">Build #{rel.build}</small>
                              </td>
                              <td><OtaBadge tone={meta.tone}>{meta.label}</OtaBadge></td>
                              <td>
                                {rel.channels.length > 0
                                  ? rel.channels.map(c => <OtaBadge key={c} tone="brand">{c}</OtaBadge>)
                                  : <span className="ota-muted-text">—</span>}
                              </td>
                              <td>
                                {rel.artifacts.length > 0
                                  ? rel.artifacts.map(a => `${a.platform} (${formatBytes(a.size)})`).join(', ')
                                  : '无平台包'}
                              </td>
                              <td className="ota-muted-text">{formatDateTime(rel.publishedAt ?? rel.createdAt)}</td>
                              <td>
                                <div className="ota-row-actions">
                                  <Button variant="outline" size="sm" onClick={() => setProgressRel(rel)}>
                                    终端进度
                                  </Button>
                                  {can('release.publish') && rel.status !== 'revoked' && (
                                    <Button variant="outline" size="sm" onClick={() => setPublishingRel(rel)}>
                                      发布到通道
                                    </Button>
                                  )}
                                  {can('release.revoke') && rel.status === 'published' && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      icon={<Undo2 size={13} />}
                                      onClick={() => void runQuick(async () => {
                                        await api.revokeRelease(app.key, rel.version)
                                        return `已撤销版本 ${rel.version}`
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
              </section>
            </>
          )}

          {tab === 'distribution' && (
            <div className="ota-two-col-panels">
              <section className="ota-panel" aria-label="公开下载页配置">
                <header className="ota-panel-head">
                  <div>
                    <h3>下载页与一键入组配置</h3>
                    <p>对外提供免登录安装包下载页 (/d/:code) 及一键入组指令</p>
                  </div>
                </header>
                {!distribution ? (
                  <div className="ota-empty-inline">暂未获取到分发配置。</div>
                ) : (
                  <form
                    className="ota-form-grid"
                    onSubmit={e => {
                      e.preventDefault()
                      const form = new FormData(e.currentTarget)
                      const visibility = (String(form.get('visibility') ?? distribution.visibility)) as Visibility
                      const channel = String(form.get('channel') ?? distribution.channel).trim() || 'stable'
                      const password = String(form.get('password') ?? '')
                      const historyDownloads = form.get('historyDownloads') === 'on'
                      const joinEnabled = form.get('joinEnabled') === 'on'
                      const joinGroupId = String(form.get('joinGroupId') ?? '') || null
                      void runQuick(async () => {
                        await api.updateDistribution(app.key, {
                          visibility,
                          channel,
                          ...(password ? { password } : {}),
                          historyDownloads,
                          joinEnabled,
                          joinGroupId,
                        })
                        return '已保存下载页与分发配置'
                      })
                    }}
                  >
                    <div className="ota-field is-full">
                      <span>下载页短链地址</span>
                      <div className="ota-url-copy-row">
                        <input readOnly value={distribution.url} aria-label="下载页地址" />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          icon={copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                          onClick={() => {
                            void navigator.clipboard?.writeText(distribution.url)
                            setCopiedUrl(true)
                            window.setTimeout(() => setCopiedUrl(false), 1500)
                          }}
                        >
                          {copiedUrl ? '已复制' : '复制'}
                        </Button>
                        <a
                          href={distribution.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ota-link-btn"
                        >
                          <ExternalLink size={13} /> 打开
                        </a>
                        {can('app.manage') && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            icon={<RefreshCw size={13} />}
                            onClick={() => void runQuick(async () => {
                              await api.renewDownloadCode(app.key)
                              return '已轮换下载页访问短码'
                            })}
                          >
                            重置链接
                          </Button>
                        )}
                      </div>
                    </div>

                    <label className="ota-field">
                      <span>访问权限</span>
                      <select name="visibility" defaultValue={distribution.visibility} className="ota-select">
                        <option value="private">关闭公开下载页 (private)</option>
                        <option value="password">凭访问口令打开 (password)</option>
                        <option value="public">完全公开下载 (public)</option>
                      </select>
                    </label>

                    <label className="ota-field">
                      <span>默认分发通道</span>
                      <input name="channel" defaultValue={distribution.channel || 'stable'} />
                    </label>

                    <label className="ota-field">
                      <span>访问口令（留空保持不变）</span>
                      <input type="password" name="password" placeholder={distribution.hasPassword ? '已设置口令，输入可覆盖' : '仅口令模式必填'} />
                    </label>

                    <label className="ota-field">
                      <span>一键入组默认分组</span>
                      <select name="joinGroupId" defaultValue={distribution.join.groupId ?? ''} className="ota-select">
                        <option value="">不指定默认分组</option>
                        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                    </label>

                    <label className="ota-field ota-checkbox-field">
                      <span>历史版本下载</span>
                      <span className="ota-inline-check">
                        <input type="checkbox" name="historyDownloads" defaultChecked={distribution.historyDownloads} />
                        <span>允许访客下载历史已发布版本</span>
                      </span>
                    </label>

                    <label className="ota-field ota-checkbox-field">
                      <span>终端一键接入</span>
                      <span className="ota-inline-check">
                        <input type="checkbox" name="joinEnabled" defaultChecked={distribution.join.enabled} />
                        <span>在下载页展示终端 Agent 入组脚本</span>
                      </span>
                    </label>

                    {can('app.manage') && (
                      <div className="ota-field is-full ota-form-actions">
                        <Button type="submit" variant="primary" size="sm">保存分发设置</Button>
                      </div>
                    )}
                  </form>
                )}
              </section>

              <section className="ota-panel" aria-label="下载统计与客户端更新检查密钥">
                <header className="ota-panel-head">
                  <div>
                    <h3>近 30 天外部统计与检查密钥</h3>
                    <p>客户端自检更新所使用的只读密钥 (ReadKey) 与下载量指标</p>
                  </div>
                  {can('app.manage') && (
                    <Button variant="outline" size="sm" icon={<Plus size={13} />} onClick={() => setAddingReadKey(true)}>
                      签发只读密钥
                    </Button>
                  )}
                </header>

                {stats && (
                  <div className="ota-mini-metrics">
                    <div><span>30天下载页下载</span><strong>{stats.recent.page}</strong></div>
                    <div><span>30天更新检查下载</span><strong>{stats.recent.check}</strong></div>
                    <div><span>30天更新检查请求</span><strong>{stats.recent.checks}</strong></div>
                    <div><span>历史累计总下载</span><strong>{stats.allTime.page + stats.allTime.check}</strong></div>
                  </div>
                )}

                {readKeys.length === 0 ? (
                  <div className="ota-empty-inline">尚未签发应用更新检查只读密钥。</div>
                ) : (
                  <div className="ota-table-wrap">
                    <table className="ota-table" aria-label="更新检查只读密钥列表">
                      <thead>
                        <tr>
                          <th>名称</th>
                          <th>前缀</th>
                          <th>状态</th>
                          <th>最近使用</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {readKeys.map(rk => (
                          <tr key={rk.id}>
                            <td><strong>{rk.name}</strong></td>
                            <td><code>{rk.prefix}…</code></td>
                            <td>
                              <OtaBadge tone={rk.revokedAt ? 'red' : 'green'}>
                                {rk.revokedAt ? '已吊销' : '有效'}
                              </OtaBadge>
                            </td>
                            <td className="ota-muted-text">{formatDateTime(rk.lastUsedAt ?? rk.createdAt)}</td>
                            <td>
                              {can('app.manage') && !rk.revokedAt && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => void runQuick(async () => {
                                    await api.revokeReadKey(app.key, rk.id)
                                    return `已吊销只读密钥 ${rk.name}`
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
                )}
              </section>
            </div>
          )}

          {tab === 'security' && (
            <section className="ota-panel" aria-label="发布者签名公钥">
              <header className="ota-panel-head">
                <div>
                  <h3>发布者签名公钥链 ({app.trustMode === 'publisher' ? '强制发布者签名校验' : '市场托管签名模式'})</h3>
                  <p>登记研发流水线离线私钥对应的 Ed25519 公钥，实现端到端防篡改验签</p>
                </div>
                {can('release.sign') && (
                  <Button variant="primary" size="sm" icon={<KeyRound size={14} />} onClick={() => setAddingKey(true)}>
                    登记发布者公钥
                  </Button>
                )}
              </header>

              {publisherKeys.length === 0 ? (
                <div className="ota-empty-inline">尚未登记自定义发布者签名公钥，当前使用市场内置根密钥签名。</div>
              ) : (
                <div className="ota-table-wrap">
                  <table className="ota-table" aria-label="发布者签名公钥列表">
                    <thead>
                      <tr>
                        <th>名称 / Key ID</th>
                        <th>算法</th>
                        <th>状态</th>
                        <th>登记时间</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {publisherKeys.map(pk => (
                        <tr key={pk.keyId}>
                          <td>
                            <strong>{pk.name || '未命名公钥'}</strong>
                            <small className="ota-sub-cell"><code>{pk.keyId}</code></small>
                          </td>
                          <td><code>{pk.alg}</code></td>
                          <td>
                            <OtaBadge tone={pk.revokedAt ? 'red' : 'green'}>
                              {pk.revokedAt ? '已吊销' : '信任中'}
                            </OtaBadge>
                          </td>
                          <td className="ota-muted-text">{formatDateTime(pk.createdAt)}</td>
                          <td>
                            {can('release.sign') && !pk.revokedAt && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void runQuick(async () => {
                                  await api.revokePublisherKey(app.key, pk.keyId)
                                  return `已吊销公钥 ${pk.keyId}`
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
              )}
            </section>
          )}

          {publishingRel && (
            <OtaDialog
              title={`发布版本 ${publishingRel.version} 到通道`}
              submitLabel="确认发布"
              onClose={() => setPublishingRel(null)}
              onSubmit={async form => {
                const channel = String(form.get('channel') ?? 'stable').trim()
                if (!channel) throw new Error('请输入目标通道名称。')
                await api.publishRelease(app.key, publishingRel.version, channel)
                setFeedback({ text: `已将 ${app.name} ${publishingRel.version} 发布至 ${channel} 通道` })
                state.reload()
              }}
            >
              <label className="ota-field">
                <span>目标通道名称 *</span>
                <input name="channel" defaultValue="stable" required placeholder="stable / beta / canary" />
              </label>
            </OtaDialog>
          )}

          {progressRel && (
            <ReleaseProgressModal
              appKey={app.key}
              version={progressRel.version}
              api={api}
              onAccessError={onAccessError}
              onClose={() => setProgressRel(null)}
            />
          )}

          {editingSettings && (
            <EditAppModal
              app={app}
              canSign={can('release.sign')}
              api={api}
              onClose={() => setEditingSettings(false)}
              onSaved={() => {
                setFeedback({ text: '已更新应用配置' })
                state.reload()
              }}
            />
          )}

          {addingKey && (
            <OtaDialog
              title="登记发布者签名公钥"
              submitLabel="登记公钥"
              onClose={() => setAddingKey(false)}
              onSubmit={async form => {
                const name = String(form.get('name') ?? '').trim()
                const publicKey = String(form.get('publicKey') ?? '').trim()
                if (!publicKey) throw new Error('请粘贴 Ed25519 公钥内容。')
                await api.registerPublisherKey(app.key, { name: name || undefined, publicKey })
                setFeedback({ text: '已登记发布者签名公钥' })
                state.reload()
              }}
            >
              <div className="ota-form-grid">
                <label className="ota-field is-full">
                  <span>公钥备注名称</span>
                  <input name="name" placeholder="例如：GitHub Actions Release Signing Key" />
                </label>
                <label className="ota-field is-full">
                  <span>公钥内容 (Base64 / PEM) *</span>
                  <textarea name="publicKey" rows={4} required placeholder="粘贴 ota-cli keygen 生成的公钥字符串…" />
                </label>
              </div>
            </OtaDialog>
          )}

          {addingReadKey && (
            <OtaDialog
              title="签发客户端更新检查密钥"
              submitLabel="立即签发"
              onClose={() => setAddingReadKey(false)}
              onSubmit={async form => {
                const name = String(form.get('name') ?? '').trim()
                if (!name) throw new Error('请输入密钥用途名称。')
                const created = await api.createReadKey(app.key, name)
                setRevealedSecret({ title: `只读检查密钥「${created.key.name}」`, secret: created.secret })
                state.reload()
              }}
            >
              <label className="ota-field">
                <span>密钥备注名称 *</span>
                <input name="name" required placeholder="例如：桌面端自动检查更新内嵌密钥" />
              </label>
            </OtaDialog>
          )}

          {revealedSecret && (
            <OtaDialog title={revealedSecret.title} onClose={() => setRevealedSecret(null)}>
              <div className="ota-secret-reveal">
                <p>请立即复制并妥善保存此密钥明文，关闭窗口后平台不再展示完整密钥：</p>
                <code>{revealedSecret.secret}</code>
              </div>
            </OtaDialog>
          )}
        </div>
      )}
    </OtaLoadBoundary>
  )
}

function EditAppModal({
  app,
  canSign,
  api,
  onClose,
  onSaved,
}: {
  app: OtaApp
  canSign: boolean
  api: OtaViewProps['api']
  onClose(): void
  onSaved(): void
}) {
  const [uninstallProtected, setUninstallProtected] = useState(app.uninstallProtected)
  const [trustMode, setTrustMode] = useState<TrustMode>(app.trustMode)

  return (
    <OtaDialog
      title={`编辑应用 · ${app.name}`}
      submitLabel="保存"
      onClose={onClose}
      onSubmit={async form => {
        const name = String(form.get('name') ?? '').trim()
        const description = String(form.get('description') ?? '').trim()
        const tagsRaw = String(form.get('tags') ?? '').trim()
        if (!name) throw new Error('应用名称不能为空。')
        const tags = tagsRaw ? tagsRaw.split(/[,，\s]+/).map(s => s.trim()).filter(Boolean) : []
        await api.updateApp(app.key, {
          name,
          description,
          tags,
          uninstallProtected,
          ...(canSign ? { trustMode } : {}),
        })
        onSaved()
      }}
    >
      <div className="ota-form-grid">
        <label className="ota-field">
          <span>应用名称 *</span>
          <input name="name" defaultValue={app.name} required />
        </label>
        <label className="ota-field">
          <span>标签</span>
          <input name="tags" defaultValue={app.tags.join(', ')} />
        </label>
        {canSign && (
          <label className="ota-field">
            <span>签名信任模式</span>
            <select
              value={trustMode}
              onChange={e => setTrustMode(e.target.value as TrustMode)}
              className="ota-select"
            >
              <option value="market">市场托管签名 (market)</option>
              <option value="publisher">仅信任发布者离线私钥签名 (publisher)</option>
            </select>
          </label>
        )}
        <div className="ota-field">
          <span>防误卸载保护</span>
          <div className="ota-inline-check">
            <Switch checked={uninstallProtected} onChange={setUninstallProtected} label="防误卸载保护" />
            <span className="ota-muted-text"><Shield size={13} /> 开启后禁止从终端卸载该应用</span>
          </div>
        </div>
        <label className="ota-field is-full">
          <span>应用说明</span>
          <textarea name="description" rows={3} defaultValue={app.description} />
        </label>
      </div>
    </OtaDialog>
  )
}

function ReleaseProgressModal({
  appKey,
  version,
  api,
  onAccessError,
  onClose,
}: {
  appKey: string
  version: string
  api: OtaViewProps['api']
  onAccessError: OtaViewProps['onAccessError']
  onClose(): void
}) {
  const loader = useCallback((signal: AbortSignal) => api.releaseProgress(appKey, version, null, signal), [api, appKey, version])
  const state = useOtaLoad(loader)

  return (
    <OtaDialog title={`版本升级漏斗 · ${appKey} @ ${version}`} wide onClose={onClose}>
      <OtaLoadBoundary state={state} onAccessError={onAccessError}>
        {prog => (
          <div className="ota-page-stack">
            <div className="ota-mini-metrics">
              <div><span>已下发</span><strong>{prog.funnel.offered}</strong></div>
              <div><span>已下载</span><strong>{prog.funnel.downloaded}</strong></div>
              <div><span>健康运行</span><strong>{prog.funnel.healthy}</strong></div>
              <div><span>回滚 / 失败</span><strong>{prog.funnel.rolledBack + prog.funnel.failed + prog.funnel.broken}</strong></div>
            </div>
            {prog.machines.length === 0 ? (
              <div className="ota-empty-inline">尚无终端接收到此版本。</div>
            ) : (
              <div className="ota-table-wrap">
                <table className="ota-table" aria-label="版本终端进度明细">
                  <thead>
                    <tr>
                      <th>终端</th>
                      <th>实例</th>
                      <th>原版本 → 当前</th>
                      <th>阶段</th>
                      <th>诊断信息</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prog.machines.map(m => (
                      <tr key={m.installationId}>
                        <td><strong>{m.device}</strong></td>
                        <td><code>{m.instance}</code></td>
                        <td><code>{m.fromVersion ?? '—'} → {m.currentVersion ?? '—'}</code></td>
                        <td>
                          <OtaBadge tone={m.stage === 'healthy' ? 'green' : m.stage === 'failed' || m.stage === 'broken' ? 'red' : 'brand'}>
                            {m.stage}
                          </OtaBadge>
                        </td>
                        <td className="ota-muted-text">{m.message || m.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </OtaLoadBoundary>
    </OtaDialog>
  )
}
