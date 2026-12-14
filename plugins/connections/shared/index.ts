// 两份连接器 OpenAPI 的页面投影。只声明界面需要读取的字段。
export interface ConnectorRef { id: string; display_name: string }
export interface MemberConnection {
  connector: ConnectorRef
  status: 'connected' | 'reauth_required' | 'not_connected' | 'unavailable'
  connected_at?: string
  scopes?: string[]
}
export interface UsageDay {
  connector_id: string
  date: string
  requests: number
  refused: number
  upstream_errors: number
}
export interface UsageReport { from: string; to: string; items: UsageDay[] }
export interface ConnectionFlow {
  connector: ConnectorRef
  status: 'pending' | 'completed' | 'failed'
  error?: { code: string }
}
export interface Revocation { upstream_revocation: 'revoked' | 'failed' | 'unsupported' }
export interface Items<T> { items: T[] }
export class ConnectionSessionChanged extends Error {}
export interface ConnectionView {
  readonly signal: AbortSignal
  verify(signal: AbortSignal): Promise<void>
}
export interface AccountConnectionsApi {
  openAccountView(signal: AbortSignal): Promise<ConnectionView>
  myConnections(signal: AbortSignal): Promise<Items<MemberConnection>>
  myConnectionUsage(signal: AbortSignal): Promise<UsageReport>
  connectionFlow(flow: string, signal: AbortSignal): Promise<ConnectionFlow>
  disconnectConnection(id: string, view: ConnectionView, signal: AbortSignal): Promise<Revocation>
}
export interface TenantConnector {
  connector: ConnectorRef
  enabled: boolean
  revision: number
  status: 'available' | 'unavailable'
  connected_members: number
}
export interface MemberGrant {
  id: string
  member: { display_name: string }
  connector_id: string
  connected_at: string
  status: 'connected' | 'reauth_required' | 'disconnecting'
}
export interface Grants { items: MemberGrant[]; total: number }
export interface WorkspaceSession { subject: string; tenantId?: string | null; membershipId?: string | null; identityRevision?: number | null }
export interface ConnectorAdminApi {
  openAdminView(expected: WorkspaceSession, signal: AbortSignal): Promise<ConnectionView>
  tenantConnectors(signal: AbortSignal): Promise<Items<TenantConnector>>
  tenantConnectionUsage(signal: AbortSignal): Promise<UsageReport>
  memberGrants(offset: number, limit: number, signal: AbortSignal): Promise<Grants>
  setConnectorEnabled(id: string, enabled: boolean, revision: number, view: ConnectionView, signal: AbortSignal): Promise<{ enabled: boolean; revision: number; revoking: number }>
  revokeConnection(grantId: string, view: ConnectionView, signal: AbortSignal): Promise<Revocation>
}

export function connectorSegment(id: string): string {
  if (id === 'admin' || !/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error('连接器编号无效')
  return id
}

// 计数接口给每日行，管理页和账号页都按连接器展示这段期间的总数。
export function usageByConnector(report: UsageReport) {
  const totals = new Map<string, Pick<UsageDay, 'requests' | 'refused' | 'upstream_errors'>>()
  for (const row of report.items) {
    const total = totals.get(row.connector_id) ?? { requests: 0, refused: 0, upstream_errors: 0 }
    total.requests += row.requests
    total.refused += row.refused
    total.upstream_errors += row.upstream_errors
    totals.set(row.connector_id, total)
  }
  return totals
}
