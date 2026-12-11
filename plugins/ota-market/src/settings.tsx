import { useCallback, useState } from 'react'
import { Button, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  Bell, Check, Copy, Download, KeyRound, Plus, Send, ShieldAlert, ShieldCheck, Trash2,
} from 'lucide-react'
import { normalizeOtaAssetUrl } from './api'
import type { AuditVerification, NotificationTarget, NotifyKind } from './types'
import {
  formatBytes, formatDateTime, formatOtaError, OtaBadge, OtaDialog, OtaFeedback,
  OtaLoadBoundary, useOtaLoad, type OtaViewProps,
} from './ui'

type SettingsTab = 'audit' | 'apikeys' | 'notify'

const NOTIFY_EVENT_OPTIONS: readonly { code: string; label: string }[] = [
  { code: 'release.published', label: '版本发布' },
  { code: 'release.revoked', label: '版本撤销' },
  { code: 'bundle.published', label: '发布单上线' },
  { code: 'upgrade.failed', label: '终端升级失败' },
  { code: 'channel.paused', label: '通道异常自动熔断' },
  { code: 'device.join_requested', label: '终端请求入组审批' },
  { code: 'audit.tampered', label: '审计哈希链异常告警' },
]

export function OtaSettingsView({ api, me, can, onAccessError }: OtaViewProps) {
  const defaultTab: SettingsTab = can('audit.read')
    ? 'audit'
    : can('apikey.manage')
      ? 'apikeys'
      : 'notify'

  const [tab, setTab] = useState<SettingsTab>(defaultTab)
  const [verifying, setVerifying] = useState(false)
  const [verification, setVerification] = useState<AuditVerification | null>(null)
  const [creatingKey, setCreatingKey] = useState(false)
  const [revealedKey, setRevealedKey] = useState<{ name: string; secret: string } | null>(null)
  const [copiedKey, setCopiedKey] = useState(false)
  const [editingTarget, setEditingTarget] = useState<{ mode: 'create' | 'edit'; target?: NotificationTarget } | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; danger?: boolean } | null>(null)

  const loader = useCallback(async (signal: AbortSignal) => {
    const [auditPage, archives, apiKeys, targets, apps] = await Promise.all([
      can('audit.read') ? api.audit({ take: 50 }, signal).catch(() => ({ items: [], next: null })) : Promise.resolve({ items: [], next: null }),
      can('audit.read') ? api.auditArchives(signal).catch(() => []) : Promise.resolve([]),
      can('apikey.manage') ? api.apiKeys(signal).catch(() => []) : Promise.resolve([]),
      can('notify.manage') ? api.notificationTargets(signal).catch(() => []) : Promise.resolve([]),
      api.apps(signal).catch(() => []),
    ])
    return { auditPage, archives, apiKeys, targets, apps }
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

  async function handleVerifyChain() {
    setVerifying(true)
    setFeedback(null)
    try {
      const res = await api.verifyAudit({ goOn: false })
      setVerification(res)
    } catch (err) {
      setFeedback({ text: formatOtaError(err), danger: true })
    } finally {
      setVerifying(false)
    }
  }

  return (
    <OtaLoadBoundary state={state} onAccessError={onAccessError}>
      {({ auditPage, archives, apiKeys, targets, apps }) => (
        <div className="ota-page-stack">
          <div className="ota-toolbar">
            <div className="ota-toolbar-left">
              <SegmentedControl
                id="ota-settings-tabs"
                label="系统与审计页签"
                value={tab}
                onChange={v => setTab(v as SettingsTab)}
                options={[
                  ...(can('audit.read') ? [{ value: 'audit', label: '防篡改审计链' }] : []),
                  ...(can('apikey.manage') ? [{ value: 'apikeys', label: `CI/CD 密钥 (${apiKeys.length})` }] : []),
                  ...(can('notify.manage') ? [{ value: 'notify', label: `Webhook 通知 (${targets.length})` }] : []),
                ]}
              />
            </div>

            <div className="ota-toolbar-right">
              {tab === 'audit' && can('audit.read') && (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={verifying}
                    icon={<ShieldCheck size={14} />}
                    onClick={() => void handleVerifyChain()}
                  >
                    {verifying ? '校验哈希链中…' : '在线校验审计哈希链'}
                  </Button>
                  <a href={api.auditExportUrl({})} className="ota-link-btn" download>
                    <Download size={14} /> 导出审计 CSV
                  </a>
                </>
              )}
              {tab === 'apikeys' && me.allowPublishingKeys !== false && can('apikey.manage') && (
                <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setCreatingKey(true)}>
                  签发 CI/CD 密钥
                </Button>
              )}
              {tab === 'notify' && can('notify.manage') && (
                <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setEditingTarget({ mode: 'create' })}>
                  新建通知渠道
                </Button>
              )}
            </div>
          </div>

          {feedback && <OtaFeedback danger={feedback.danger}>{feedback.text}</OtaFeedback>}

          {tab === 'audit' && (
            <>
              {verification && (
                <div className="ota-callout" data-tone={verification.ok ? 'green' : 'red'}>
                  <div className="ota-callout-copy">
                    {verification.ok ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}
                    <div>
                      <strong>
                        {verification.ok
                          ? `审计链完整性校验通过（共校验 ${verification.entries} 条链上记录，序号 ${verification.firstSeq ?? 0}..${verification.lastSeq ?? 0}）`
                          : `审计链发现 ${verification.problems.length} 处哈希异常`}
                      </strong>
                      <p className="ota-muted-text">
                        末端指纹：<code>{verification.lastHash ?? '—'}</code> · 终端交叉见证：{verification.witnesses.compared}/{verification.witnesses.devices} 台
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <section className="ota-panel" aria-label="防篡改审计日志">
                <header className="ota-panel-head">
                  <div>
                    <h3>链式防篡改操作审计</h3>
                    <p>每条变更均包含前序 SHA-256 哈希链指纹并与在线终端双向交叉见证</p>
                  </div>
                </header>
                {auditPage.items.length === 0 ? (
                  <div className="ota-empty-inline">暂无审计日志记录。</div>
                ) : (
                  <div className="ota-table-wrap">
                    <table className="ota-table" aria-label="审计日志表格">
                      <thead>
                        <tr>
                          <th>链序号 / 指纹</th>
                          <th>操作者</th>
                          <th>请求动作</th>
                          <th>目标对象</th>
                          <th>状态码</th>
                          <th>时间 / IP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditPage.items.map(entry => (
                          <tr key={entry.id}>
                            <td>
                              <strong>#{entry.seq ?? '—'}</strong>
                              {entry.hash && <small className="ota-sub-cell"><code>{entry.hash.slice(0, 12)}…</code></small>}
                            </td>
                            <td>
                              <span>{entry.actor}</span>
                              <small className="ota-sub-cell">{entry.actorKind}</small>
                            </td>
                            <td><code>{entry.method} {entry.route}</code></td>
                            <td>{entry.objectName || entry.target || '—'}</td>
                            <td>
                              <OtaBadge tone={entry.status < 400 ? 'green' : 'red'}>
                                HTTP {entry.status}
                              </OtaBadge>
                            </td>
                            <td className="ota-muted-text">
                              {formatDateTime(entry.at)}
                              <small className="ota-sub-cell">{entry.ip}</small>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {archives.length > 0 && (
                <section className="ota-panel" aria-label="审计月度归档">
                  <header className="ota-panel-head">
                    <div>
                      <h3>月度压缩归档 (.jsonl.gz)</h3>
                      <p>历史月份冷备归档包及 SHA-256 校验值</p>
                    </div>
                  </header>
                  <div className="ota-table-wrap">
                    <table className="ota-table" aria-label="审计归档列表">
                      <thead>
                        <tr>
                          <th>月份</th>
                          <th>记录条数</th>
                          <th>压缩大小</th>
                          <th>SHA-256</th>
                          <th>下载</th>
                        </tr>
                      </thead>
                      <tbody>
                        {archives.map(ar => {
                          const href = normalizeOtaAssetUrl(ar.fileUrl)
                          return (
                            <tr key={ar.month}>
                              <td><strong>{ar.month}</strong></td>
                              <td>{ar.entries}</td>
                              <td>{formatBytes(ar.size)}</td>
                              <td><code>{ar.sha256.slice(0, 16)}…</code></td>
                              <td>
                                {href && (
                                  <a href={href} className="ota-link-btn" download>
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
                </section>
              )}
            </>
          )}

          {tab === 'apikeys' && (
            apiKeys.length === 0 ? (
              <div className="ota-empty-panel">
                <KeyRound size={26} />
                <p>{me.allowPublishingKeys === false ? '当前实例已停用 CI/CD 发布密钥。' : '尚未签发 CI/CD 发布密钥。'}</p>
              </div>
            ) : (
              <div className="ota-table-wrap">
                <table className="ota-table" aria-label="CI/CD 接口密钥列表">
                  <thead>
                    <tr>
                      <th>密钥名称</th>
                      <th>前缀</th>
                      <th>授权应用范围</th>
                      <th>最近使用</th>
                      <th>状态</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apiKeys.map(k => (
                      <tr key={k.id}>
                        <td><strong>{k.name}</strong></td>
                        <td><code>{k.prefix}…</code></td>
                        <td>
                          {k.apps.length === 0
                            ? <OtaBadge tone="brand">全部应用</OtaBadge>
                            : k.apps.map(a => <OtaBadge key={a}>{a}</OtaBadge>)}
                        </td>
                        <td className="ota-muted-text">{formatDateTime(k.lastUsedAt ?? k.createdAt)}</td>
                        <td>
                          <OtaBadge tone={k.revokedAt ? 'red' : 'green'}>
                            {k.revokedAt ? '已吊销' : '有效'}
                          </OtaBadge>
                        </td>
                        <td>
                          {can('apikey.manage') && !k.revokedAt && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void runAction(async () => {
                                await api.revokeApiKey(k.id)
                                return `已吊销接口密钥「${k.name}」`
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

          {tab === 'notify' && (
            targets.length === 0 ? (
              <div className="ota-empty-panel">
                <Bell size={26} />
                <p>暂无消息通知渠道。支持标准 Webhook、飞书、钉钉与企业微信群机器人告警。</p>
              </div>
            ) : (
              <div className="ota-table-wrap">
                <table className="ota-table" aria-label="Webhook 消息通知列表">
                  <thead>
                    <tr>
                      <th>渠道名称 / 类型</th>
                      <th>Webhook 地址</th>
                      <th>订阅事件</th>
                      <th>最近投递</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.map(t => (
                      <tr key={t.id}>
                        <td>
                          <strong>{t.name}</strong>
                          <small className="ota-sub-cell"><OtaBadge tone="brand">{t.kind}</OtaBadge></small>
                        </td>
                        <td><code className="ota-truncate-code">{t.url}</code></td>
                        <td>
                          {t.events.length === 0 ? '全部事件' : `${t.events.length} 类事件`}
                        </td>
                        <td>
                          {t.lastDeliveryAt ? (
                            <OtaBadge tone={t.lastDeliveryOk ? 'green' : 'red'}>
                              {t.lastDeliveryOk ? '投递成功' : t.lastError || '投递失败'}
                            </OtaBadge>
                          ) : (
                            <span className="ota-muted-text">尚未触发</span>
                          )}
                        </td>
                        <td>
                          <div className="ota-row-actions">
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Send size={13} />}
                              onClick={() => void runAction(async () => {
                                const res = await api.testNotificationTarget(t.id)
                                if (!res.ok) throw new Error(res.error || '测试消息发送失败')
                                return `已向「${t.name}」发送测试通知`
                              })}
                            >
                              测试
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingTarget({ mode: 'edit', target: t })}
                            >
                              编辑
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Trash2 size={13} />}
                              onClick={() => void runAction(async () => {
                                await api.deleteNotificationTarget(t.id)
                                return `已删除通知渠道「${t.name}」`
                              })}
                            >
                              删除
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {creatingKey && (
            <OtaDialog
              title="签发 CI/CD 发布密钥 (otk_*)"
              submitLabel="签发密钥"
              onClose={() => setCreatingKey(false)}
              onSubmit={async form => {
                const name = String(form.get('name') ?? '').trim()
                const selectedApps = form.getAll('apps').map(v => String(v)).filter(Boolean)
                if (!name) throw new Error('请输入密钥用途名称。')
                const created = await api.createApiKey(name, selectedApps)
                setRevealedKey({ name: created.key.name, secret: created.secret })
                state.reload()
              }}
            >
              <div className="ota-form-grid">
                <label className="ota-field is-full">
                  <span>密钥名称 *</span>
                  <input name="name" required placeholder="例如：GitHub Actions Release Pipeline" />
                </label>
                <div className="ota-field is-full">
                  <span>限定可发布的应用（不勾选表示允许管理全部应用）</span>
                  {apps.length === 0 ? (
                    <p className="ota-muted-text">当前尚无应用，签发后默认拥有全局应用发布权限。</p>
                  ) : (
                    <div className="ota-check-list">
                      {apps.map(a => (
                        <label key={a.key} className="ota-check-row">
                          <input type="checkbox" name="apps" value={a.key} />
                          <span>{a.name} (<code>{a.key}</code>)</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </OtaDialog>
          )}

          {revealedKey && (
            <OtaDialog title={`CI/CD 密钥已签发 · ${revealedKey.name}`} wide onClose={() => setRevealedKey(null)}>
              <div className="ota-secret-reveal">
                <p>请立即复制此密钥并存入 CI Secrets（关闭窗口后不再显示明文）：</p>
                <code>{revealedKey.secret}</code>
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    icon={copiedKey ? <Check size={13} /> : <Copy size={13} />}
                    onClick={() => {
                      void navigator.clipboard?.writeText(revealedKey.secret)
                      setCopiedKey(true)
                      window.setTimeout(() => setCopiedKey(false), 1500)
                    }}
                  >
                    {copiedKey ? '已复制' : '复制密钥'}
                  </Button>
                </div>
              </div>
            </OtaDialog>
          )}

          {editingTarget && (
            <NotificationTargetModal
              editing={editingTarget.target}
              api={api}
              onClose={() => setEditingTarget(null)}
              onSaved={msg => {
                setFeedback({ text: msg })
                state.reload()
              }}
            />
          )}
        </div>
      )}
    </OtaLoadBoundary>
  )
}

function NotificationTargetModal({
  editing,
  api,
  onClose,
  onSaved,
}: {
  editing?: NotificationTarget
  api: OtaViewProps['api']
  onClose(): void
  onSaved(msg: string): void
}) {
  const [enabled, setEnabled] = useState(editing?.enabled ?? true)

  return (
    <OtaDialog
      title={editing ? `编辑通知渠道 · ${editing.name}` : '新建 Webhook 消息通知渠道'}
      submitLabel="保存渠道"
      onClose={onClose}
      onSubmit={async form => {
        const name = String(form.get('name') ?? '').trim()
        const kind = (String(form.get('kind') ?? 'webhook') || 'webhook') as NotifyKind
        const url = String(form.get('url') ?? '').trim()
        const secret = String(form.get('secret') ?? '').trim()
        const events = form.getAll('events').map(v => String(v)).filter(Boolean)
        if (!name || !url) throw new Error('请填写渠道名称与 Webhook URL。')
        const body = {
          name,
          kind,
          url,
          ...(secret ? { secret } : {}),
          enabled,
          events,
        }
        if (editing) {
          await api.updateNotificationTarget(editing.id, body)
          onSaved(`已更新通知渠道「${name}」`)
        } else {
          await api.createNotificationTarget(body)
          onSaved(`已创建通知渠道「${name}」`)
        }
      }}
    >
      <div className="ota-form-grid">
        <label className="ota-field">
          <span>渠道名称 *</span>
          <input name="name" defaultValue={editing?.name ?? ''} required placeholder="例如：运维值班飞书群" />
        </label>
        <label className="ota-field">
          <span>渠道类型</span>
          <select name="kind" defaultValue={editing?.kind ?? 'feishu'} className="ota-select">
            <option value="feishu">飞书群机器人 (feishu)</option>
            <option value="dingTalk">钉钉群机器人 (dingTalk)</option>
            <option value="weCom">企业微信机器人 (weCom)</option>
            <option value="webhook">标准 HTTP Webhook</option>
          </select>
        </label>
        <label className="ota-field is-full">
          <span>Webhook 地址 *</span>
          <input name="url" defaultValue={editing?.url ?? ''} required placeholder="https://..." />
        </label>
        <label className="ota-field">
          <span>签名密钥（可选）</span>
          <input type="password" name="secret" placeholder={editing?.hasSecret ? '已配置，留空保持不变' : 'HMAC 签名密钥'} />
        </label>
        <div className="ota-field">
          <span>启用投递</span>
          <div className="ota-inline-check">
            <Switch checked={enabled} onChange={setEnabled} label="启用通知渠道" />
          </div>
        </div>
        <div className="ota-field is-full">
          <span>订阅事件（不勾选默认推送全部重要事件）</span>
          <div className="ota-check-list">
            {NOTIFY_EVENT_OPTIONS.map(ev => (
              <label key={ev.code} className="ota-check-row">
                <input
                  type="checkbox"
                  name="events"
                  value={ev.code}
                  defaultChecked={editing?.events.includes(ev.code) ?? false}
                />
                <span>{ev.label} (<code>{ev.code}</code>)</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </OtaDialog>
  )
}
