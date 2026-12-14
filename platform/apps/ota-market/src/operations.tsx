import { useCallback, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Download, FileText, History, Search } from 'lucide-react'
import type { Operation, OperationKind, OperationStatus } from './types'
import {
  formatDateTime, operationStatusMeta, OtaBadge, OtaDialog, OtaLoadBoundary, useOtaLoad, type OtaViewProps,
} from './ui'

export function OtaOperationsView({ api, can, onAccessError }: OtaViewProps) {
  const [kind, setKind] = useState<OperationKind | ''>('')
  const [status, setStatus] = useState<OperationStatus | ''>('')
  const [appQuery, setAppQuery] = useState('')
  const [deviceQuery, setDeviceQuery] = useState('')
  const [selected, setSelected] = useState<Operation | null>(null)

  const loader = useCallback((signal: AbortSignal) => api.operations({
    kind: kind || undefined,
    status: status || undefined,
    app: appQuery.trim() || undefined,
    device: deviceQuery.trim() || undefined,
    take: 50,
  }, signal), [api, kind, status, appQuery, deviceQuery])

  const state = useOtaLoad(loader)

  const exportHref = api.operationsExportUrl({
    kind: kind || undefined,
    status: status || undefined,
    app: appQuery.trim() || undefined,
    device: deviceQuery.trim() || undefined,
  })

  return (
    <div className="ota-page-stack">
      <div className="ota-toolbar">
        <div className="ota-toolbar-left">
          <select
            aria-label="操作来源筛选"
            className="ota-select"
            value={kind}
            onChange={e => setKind(e.target.value as OperationKind | '')}
          >
            <option value="">全部操作来源</option>
            <option value="upgrade">市场下发升级 (upgrade)</option>
            <option value="command">控制台远程指令 (command)</option>
            <option value="local">终端本地请求 (local)</option>
            <option value="other">守护自愈动作 (other)</option>
          </select>

          <select
            aria-label="操作结果筛选"
            className="ota-select"
            value={status}
            onChange={e => setStatus(e.target.value as OperationStatus | '')}
          >
            <option value="">全部执行结果</option>
            <option value="running">执行中</option>
            <option value="succeeded">成功</option>
            <option value="failed">失败</option>
            <option value="skipped">已跳过</option>
          </select>

          <label className="ota-search-box">
            <Search size={14} />
            <input
              type="search"
              aria-label="按应用编码过滤"
              value={appQuery}
              onChange={e => setAppQuery(e.target.value)}
              placeholder="应用编码…"
            />
          </label>

          <label className="ota-search-box">
            <Search size={14} />
            <input
              type="search"
              aria-label="按设备过滤"
              value={deviceQuery}
              onChange={e => setDeviceQuery(e.target.value)}
              placeholder="终端名称或主机名…"
            />
          </label>
        </div>

        <div className="ota-toolbar-right">
          {can('operations.export') && (
            <a href={exportHref} className="ota-link-btn" download>
              <Download size={14} /> 导出 CSV
            </a>
          )}
        </div>
      </div>

      <OtaLoadBoundary state={state} onAccessError={onAccessError}>
        {page => (
          <>
            {page.counts && (
              <div className="ota-mini-metrics" aria-label="操作状态汇总">
                <div><span>执行中</span><strong>{page.counts.running}</strong></div>
                <div><span>已成功</span><strong>{page.counts.succeeded}</strong></div>
                <div><span>执行失败</span><strong>{page.counts.failed}</strong></div>
                <div><span>已跳过</span><strong>{page.counts.skipped}</strong></div>
              </div>
            )}

            {page.items.length === 0 ? (
              <div className="ota-empty-panel">
                <History size={26} />
                <p>当前筛选条件下暂无终端操作记录。</p>
              </div>
            ) : (
              <div className="ota-table-wrap">
                <table className="ota-table" aria-label="终端操作记录列表">
                  <thead>
                    <tr>
                      <th>终端设备</th>
                      <th>应用 / 实例</th>
                      <th>动作 / 来源</th>
                      <th>版本变迁</th>
                      <th>结果 / 阶段</th>
                      <th>开始时间</th>
                      <th>详情</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map(op => {
                      const meta = operationStatusMeta(op.status)
                      return (
                        <tr key={`${op.kind}:${op.id}`}>
                          <td><strong>{op.device}</strong></td>
                          <td>
                            <span>{op.appName || op.app || 'ota-agent'}</span>
                            {op.instance && <small className="ota-sub-cell"><code>{op.instance}</code></small>}
                          </td>
                          <td>
                            <code>{op.action}</code>
                            <small className="ota-sub-cell">{op.by ? `通过 ${op.by}` : op.kind}</small>
                          </td>
                          <td><code>{op.fromVersion ?? '—'} → {op.toVersion ?? '—'}</code></td>
                          <td>
                            <OtaBadge tone={meta.tone}>{meta.label}</OtaBadge>
                            <small className="ota-sub-cell">{op.stage}</small>
                          </td>
                          <td className="ota-muted-text">{formatDateTime(op.startedAt)}</td>
                          <td>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<FileText size={13} />}
                              onClick={() => setSelected(op)}
                            >
                              步骤与日志
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </OtaLoadBoundary>

      {selected && (
        <OperationDetailModal
          op={selected}
          api={api}
          onAccessError={onAccessError}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}

function OperationDetailModal({
  op,
  api,
  onAccessError,
  onClose,
}: {
  op: Operation
  api: OtaViewProps['api']
  onAccessError: OtaViewProps['onAccessError']
  onClose(): void
}) {
  const loader = useCallback((signal: AbortSignal) => api.operation(op.kind, op.id, signal), [api, op.kind, op.id])
  const state = useOtaLoad(loader)

  return (
    <OtaDialog title={`操作执行流水 · ${op.device} · ${op.action}`} wide onClose={onClose}>
      <OtaLoadBoundary state={state} onAccessError={onAccessError}>
        {detail => (
          <div className="ota-page-stack">
            <div className="ota-steps-timeline">
              {detail.steps.map((s, idx) => (
                <div key={`${s.step}:${idx}`} className="ota-step-pill">
                  <strong>{s.step}</strong>
                  <small>{formatDateTime(s.at)}</small>
                </div>
              ))}
            </div>

            {detail.reports.length === 0 ? (
              <div className="ota-empty-inline">终端暂未回传详细执行日志。</div>
            ) : (
              <div className="ota-reports-list">
                {detail.reports.map((rep, idx) => (
                  <div key={idx} className="ota-report-card">
                    <div className="ota-report-head">
                      <div>
                        <OtaBadge tone={rep.success ? 'green' : 'red'}>{rep.type}</OtaBadge>
                        {rep.message && <span> {rep.message}</span>}
                      </div>
                      <span className="ota-muted-text">{formatDateTime(rep.at)}</span>
                    </div>
                    {rep.log && <pre className="ota-log-pre">{rep.log}</pre>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </OtaLoadBoundary>
    </OtaDialog>
  )
}
