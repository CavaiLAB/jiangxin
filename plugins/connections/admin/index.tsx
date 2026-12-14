import type { Context } from '@deepseek-ai/cordis'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { RequestError, type JxPageProps } from '@jx/platform/contracts'
import { BarChart3, Layers3, PanelLeftClose, PanelLeftOpen, Plug, RefreshCw, Users } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { SessionPage } from './session-page.tsx'
import { ConnectionSessionChanged, type ConnectionView, usageByConnector, type ConnectorAdminApi, type Grants, type MemberGrant, type TenantConnector, type UsageReport, type WorkspaceSession } from '../shared/index.ts'

const pageSize = 25
const grantStates = { connected: '已连接', reauth_required: '需要重新授权', disconnecting: '正在收回' }
type Selection = { kind: 'disable'; item: TenantConnector } | { kind: 'revoke'; grant: MemberGrant }
interface Data { connectors: TenantConnector[]; grants: Grants; usage: UsageReport | null }
interface Notice { text: string; error?: boolean }
function failure(error: unknown) {
  if (error instanceof RequestError) {
    if (error.status === 403) return '需要本工作空间的连接器管理权限。'
    if (error.status === 404) return '连接器或成员连接不存在，或者当前部署尚未提供这个接口。'
    if (error.status === 409) return '设置已发生变化。请核对最新状态后再次操作。'
    if (error.status === 401) return '会话已过期，请重新登录。'
  }
  return '连接器服务暂时不可用，请稍后重试。'
}
export const ConnectorWorkspace = createContext<WorkspaceSession | null>(null)

type AdminProps = { api: ConnectorAdminApi; onAccessError: JxPageProps['onAccessError'] }
function ConnectorManagement(props: AdminProps) {
  const { api, onAccessError } = props
  const session = useContext(ConnectorWorkspace)
  const open = useCallback((signal: AbortSignal) => {
    if (!session) return Promise.reject(new RequestError(403))
    return api.openAdminView(session, signal)
  }, [api, session])
  const reloadShell = useCallback(() => onAccessError(new ConnectionSessionChanged()), [onAccessError])
  return <SessionPage open={open} onChange={reloadShell} loading={<p role="status">正在核对工作空间。</p>} changed="请核对当前工作空间后再操作。"
    error={(reason, retry) => <div><p role="alert">{failure(reason)}</p><Button onClick={retry}>刷新</Button></div>}>
    {(view, invalidate) => <ManagementDetails {...props} view={view} invalidate={invalidate} />}
  </SessionPage>
}
function ManagementDetails({ api, onAccessError, view, invalidate }: AdminProps & { view: ConnectionView; invalidate(): void }) {
  const [data, setData] = useState<Data>()
  const [reloading, setReloading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<Notice>()
  const [selection, setSelection] = useState<Selection>()
  const [busy, setBusy] = useState(false)
  const [offset, setOffset] = useState(0)
  const [attempt, refresh] = useState(0)
  const [leftHidden, setLeftHidden] = useState(false)
  const [sectionView, setSectionView] = useState<'all' | 'connectors' | 'grants' | 'usage'>('all')
  const write = useRef<AbortController | null>(null)
  useEffect(() => () => write.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, view.signal])
    setError('')
    setReloading(true)
    const usage = api.tenantConnectionUsage(signal).catch((reason: unknown) => {
      if (reason instanceof RequestError && (reason.status === 404 || reason.status === 405)) return null
      throw reason
    })
    Promise.all([api.tenantConnectors(signal), api.memberGrants(offset, pageSize, signal), usage]).then(
      async ([connectors, grants, usage]) => {
        await view.verify(signal)
        if (signal.aborted) return
        if (offset > 0 && offset >= grants.total) { setOffset(Math.max(0, Math.floor((grants.total - 1) / pageSize) * pageSize)); return }
        setData({ connectors: connectors.items, grants, usage })
        setReloading(false)
      }).catch((reason: unknown) => {
        if (signal.aborted) return
        setReloading(false)
        if (reason instanceof ConnectionSessionChanged) { invalidate(); return }
        if (reason instanceof RequestError && (reason.status === 401 || reason.status === 403)) setData(undefined)
        onAccessError(reason)
        setError(failure(reason))
      })
    return () => controller.abort()
  }, [api, offset, attempt, onAccessError, view, invalidate])
  const names = new Map(data?.connectors.map(item => [item.connector.id, item.connector.display_name]))
  async function change(action: Selection | { kind: 'enable'; item: TenantConnector }) {
    if (write.current) return
    const controller = new AbortController()
    write.current = controller
    setBusy(true)
    setNotice(undefined)
    try {
      const signal = AbortSignal.any([controller.signal, view.signal])
      let message: string
      if (action.kind === 'revoke') {
        const result = await api.revokeConnection(action.grant.id, view, signal)
        message = result.upstream_revocation === 'revoked' ? '已收回成员的连接。' : '已在本地收回连接。请通知成员到对方服务的授权设置里撤销访问。'
      } else {
        const enabled = action.kind === 'enable'
        const result = await api.setConnectorEnabled(action.item.connector.id, enabled, action.item.revision, view, signal)
        message = enabled ? '已启用。成员现在可以自行连接。' : '已停用，正在收回的连接数为 ' + result.revoking + '。'
      }
      await view.verify(signal)
      if (!signal.aborted) { setSelection(undefined); setNotice({ text: message }); refresh(n => n + 1) }
    } catch (reason) {
      if (controller.signal.aborted || view.signal.aborted) return
      if (reason instanceof ConnectionSessionChanged) { invalidate(); return }
      onAccessError(reason)
      setSelection(undefined)
      if (reason instanceof RequestError && (reason.status === 401 || reason.status === 403)) {
        setData(undefined); setError(failure(reason))
      } else {
        setNotice({ text: failure(reason), error: true })
        if (reason instanceof RequestError && [404, 409].includes(reason.status)) refresh(n => n + 1)
      }
    } finally {
      write.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const totals = data?.usage && usageByConnector(data.usage)
  const navItems: ReadonlyArray<{ id: 'all' | 'connectors' | 'grants' | 'usage'; text: string; Icon: typeof Plug }> = [
    { id: 'all', text: '全部连接器视图', Icon: Layers3 },
    { id: 'connectors', text: '工作空间连接器', Icon: Plug },
    { id: 'grants', text: '成员连接授权', Icon: Users },
    { id: 'usage', text: '工作空间用量', Icon: BarChart3 },
  ]
  const currentTitle = navItems.find(item => item.id === sectionView)?.text ?? '连接器'
  return <section className="jx-content-wrapper vertical" aria-label="连接器">
    <h1 className="jx-visually-hidden">连接器</h1>
    <div className="jx-directory-split jx-plugin-jnpf-split">
      {!leftHidden && (
        <aside className="jx-tree-pane jx-org-tree-pane jx-plugin-tree-pane" aria-label="连接器管理分类">
          <div className="jx-tree-header jx-plugin-tree-header">
            <strong>连接器分类</strong>
            <button
              type="button"
              className="jx-tree-collapse-btn"
              aria-label="隐藏左侧分类"
              title="隐藏左侧分类"
              onClick={() => setLeftHidden(true)}
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
          <div className="jx-tree-scroll jx-plugin-tree-list">
            {navItems.map(item => {
              const Icon = item.Icon
              const active = sectionView === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`jx-tree-node jx-plugin-tree-item${active ? ' is-active' : ''}`}
                  onClick={() => setSectionView(item.id)}
                >
                  <Icon size={14} className="jx-tree-folder" aria-hidden="true" />
                  <span className="jx-tree-node-name">{item.text}</span>
                </button>
              )
            })}
          </div>
        </aside>
      )}
      <div className="jx-work-center">
        <div className="jx-work-toolbar jx-table-action-bar jx-plugin-action-bar">
          <div className="jx-toolbar-group">
            {leftHidden && (
              <Button
                size="sm"
                variant="outline"
                icon={<PanelLeftOpen size={14} />}
                aria-label="展开左侧分类"
                onClick={() => setLeftHidden(false)}
              >
                分类
              </Button>
            )}
            <strong className="jx-inline-entity-heading">{currentTitle}</strong>
          </div>
          <div className="jx-toolbar-group">
            <Button size="sm" variant="ghost" aria-label="刷新" title="刷新表格" disabled={busy} onClick={() => { setNotice(undefined); refresh(n => n + 1) }} icon={<RefreshCw size={14} className={reloading && data ? 'jx-spin' : undefined} />}>刷新</Button>
          </div>
        </div>
        <div className="jx-plugin-catalog-scroll jx-settings-scroll">
          {error && <p role="alert">{error}</p>}
          {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
          {!data && !error && <p role="status">正在读取工作空间的连接器。</p>}
          {data && <>
            {(sectionView === 'all' || sectionView === 'connectors') && (
              <section className="integration-panel"><div className="section-heading"><h2>工作空间连接器</h2></div>
                {data.connectors.length === 0 ? <p>平台尚未登记连接器。</p> : <div className="console-table-wrap"><table className="console-table" aria-label="工作空间连接器">
                  <thead><tr>{['连接器', '工作空间状态', '服务状态', '已连接成员', '操作'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{data.connectors.map(item => <tr key={item.connector.id}><th scope="row">{item.connector.display_name}</th>
                    <td>{item.enabled ? '已启用' : '已停用'}</td><td>{item.status === 'available' ? '可用' : '暂不可用'}</td><td>{item.connected_members}</td>
                    <td><Button variant="outline" size="sm" disabled={busy} aria-label={(item.enabled ? '停用' : '启用') + ' · ' + item.connector.display_name}
                      onClick={() => item.enabled ? setSelection({ kind: 'disable', item }) : void change({ kind: 'enable', item })}>{item.enabled ? '停用' : '启用'}</Button></td>
                  </tr>)}</tbody></table></div>}
              </section>
            )}
            {(sectionView === 'all' || sectionView === 'grants') && (
              <section className="integration-panel"><div className="section-heading"><h2>成员连接</h2></div>
                {data.grants.total === 0 ? <p>当前没有成员连接。</p> : <div className="console-table-wrap"><table className="console-table" aria-label="成员连接">
                  <thead><tr>{['成员', '连接器', '状态', '连接时间', '操作'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{data.grants.items.map(grant => <tr key={grant.id}><th scope="row">{grant.member.display_name}</th><td>{names.get(grant.connector_id) ?? grant.connector_id}</td>
                    <td>{grantStates[grant.status]}</td><td><time dateTime={grant.connected_at}>{new Date(grant.connected_at).toLocaleString('zh-CN')}</time></td>
                    <td><Button variant="outline" size="sm" disabled={busy || grant.status === 'disconnecting'} aria-label={'收回 · ' + grant.member.display_name + ' · ' + (names.get(grant.connector_id) ?? grant.connector_id)}
                      onClick={() => setSelection({ kind: 'revoke', grant })}>收回</Button></td></tr>)}</tbody></table>
                  {data.grants.total > pageSize && <nav className="model-paging" aria-label="成员连接分页">
                    <span>{offset + 1}–{Math.min(offset + pageSize, data.grants.total)} / {data.grants.total}</span>
                    <div><Button variant="outline" disabled={busy || offset === 0} onClick={() => setOffset(offset - pageSize)}>上一页</Button>
                      <Button variant="outline" disabled={busy || offset + pageSize >= data.grants.total} onClick={() => setOffset(offset + pageSize)}>下一页</Button></div></nav>}</div>}
              </section>
            )}
            {(sectionView === 'all' || sectionView === 'usage') && (
              <section className="integration-panel"><div className="section-heading"><div><h2>工作空间用量</h2>{data.usage && <p>{data.usage.from} – {data.usage.to} (UTC)</p>}</div></div>
                {totals?.size ? <div className="console-table-wrap"><table className="console-table" aria-label="按连接器合计的用量">
                  <thead><tr>{['连接器', '调用次数', '平台拒绝', '服务错误'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{[...totals].map(([id, counts]) => <tr key={id}><th scope="row">{names.get(id) ?? id}</th><td>{counts.requests}</td><td>{counts.refused}</td><td>{counts.upstream_errors}</td></tr>)}</tbody>
                </table></div> : <p>{data.usage ? '这段时间没有调用记录。' : '用量暂不可用。'}</p>}
              </section>
            )}
          </>}
        </div>
      </div>
    </div>
    {selection && <Modal open onClose={() => { if (!busy) setSelection(undefined) }} closeLabel="关闭" tone="warning"
      title={selection.kind === 'disable' ? '停用' + selection.item.connector.display_name : '收回成员连接'}
      description={selection.kind === 'disable' ? '这个工作空间中已有的成员连接都会收回。重新启用后，成员需要再次授权。'
        : selection.grant.member.display_name + ' 将不能再使用与' + (names.get(selection.grant.connector_id) ?? selection.grant.connector_id) + '的连接。'}
      footer={<div className="editor-footer"><Button variant="outline" data-modal-autofocus disabled={busy} onClick={() => setSelection(undefined)}>取消</Button>
        <Button variant="primary" className="jx-btn-danger" disabled={busy} onClick={() => void change(selection)}>{selection.kind === 'disable' ? '确认停用' : '确认收回'}</Button></div>}
    />}
  </section>
}
declare module '@deepseek-ai/cordis' {
  interface Context { 'jx.connectorAdminApi': ConnectorAdminApi }
}
export const connectorAdminPlugin = {
  name: 'jx.connections.admin',
  inject: ['jx.admin.pages', 'jx.connectorAdminApi'] as const,
  apply(ctx: Context) {
    const api = ctx['jx.connectorAdminApi']
    ctx.effect(() => ctx['jx.admin.pages'].register({
      id: 'connectors', routes: ['connectors'], label: '连接器', group: '工作空间管理', order: 30,
      icon: () => <Plug aria-hidden="true" />, Component: ({ onAccessError }) => <ConnectorManagement api={api} onAccessError={onAccessError} />,
    }), 'jx.connections: admin')
  },
}
