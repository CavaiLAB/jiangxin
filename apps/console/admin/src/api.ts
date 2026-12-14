import { applicationClients } from './applications'
import { connectionSessions, standardCsrfHeader, type CsrfReply } from '../../shared/connection-session.ts'
import { connectorSegment, type ConnectorAdminApi, type Grants, type Items, type Revocation, type TenantConnector, type UsageReport, type WorkspaceSession } from '@jx/connections/types'
import {
  defaultSystemSettings,
  type Channel, type Connection, type CreateOidcApplicationInput, type DeliveryTemplate, type EnterpriseProfile, type EnterpriseProfileInput, type Integrations, type IntegrationsApi, type IntegrationTab, type LoginMethodSettings, type LoginMethodSettingsInput,
  type OidcAppKind, type OidcApplication, type OidcApplicationSecretResult, type OidcApplicationsOverview, type OidcAudienceMode, type Scene, type SystemSettings, type SystemSettingsInput, type TestEmailInput, type TestEmailResult, type UpdateOidcApplicationInput,
} from '@jx/integrations'
import type {
  Capabilities, Catalog, Directory, DiscoverPreviewInput, DiscoverPreviewResult, InferenceApi, Model, ModelGatewayApi,
  ModelInput, ProviderCatalogOverview, ProviderCatalogRefreshResult, Upstream, UpstreamWrite,
  VaultItemInput, VaultOverview, VaultRevealResult, VaultUpstreamOption, VaultVersionHistory,
} from '@jx/compute-inference'
import { RequestError } from '@jx/platform/contracts'

import type { AppPermissionsSnapshot, ConsoleAccessStatus, OperationsApi } from './operations-types'

export type * from './operations-types'
export { RequestError }
export const notificationStreamPath = '/api/integrations/notifications/stream'
export const APP_CENTER_UPDATED_EVENT = 'jx:app-center-updated'
export {
  message,
  type ApiKeyInput,
  type ApiKeyView,
  type Binding,
  type Capabilities,
  type Catalog,
  type ConnectionMode,
  type CreditRates,
  type CreditWindow,
  type Credits,
  type Directory,
  type DirectoryModel,
  type DirectoryProvider,
  type DiscoverPreviewInput,
  type DiscoverPreviewResult,
  type Model,
  type ModelGatewayApi,
  type ModelInput,
  type Probe,
  type Provider,
  type ProviderCatalogOverview,
  type ProviderCatalogRefreshResult,
  type SaveToVaultInput,
  type Upstream,
  type UpstreamInput,
  type UpstreamWrite,
  type VaultCategory,
  type VaultEntry,
  type VaultEntryInput,
  type VaultEnvironment,
  type VaultItem,
  type VaultItemInput,
  type VaultOverview,
  type VaultRevealResult,
  type VaultUpstreamOption,
  type VaultUpstreamRef,
  type VaultVersionHistory,
  type VaultVersionRecord,
} from '@jx/compute-inference'
export type {
  Channel, Connection, CreateOidcApplicationInput, DeliveryTemplate, EnterpriseProfile, EnterpriseProfileInput, Integrations, IntegrationsApi, IntegrationTab, LoginMethodSettings, LoginMethodSettingsInput,
  OidcAppKind, OidcApplication, OidcApplicationSecretResult, OidcApplicationsOverview, OidcAudienceMode, Scene, SystemSettings, SystemSettingsInput, TestEmailInput, TestEmailResult, UpdateOidcApplicationInput,
} from '@jx/integrations'

export interface Session {
  subject: string
  identityRevision?: number | null
  kind?: string
  membershipId?: string | null
  displayName?: string | null
  tenantId?: string | null
}

export const loginUrl = '/auth/login?returnTo=%2Fadmin%2F'

export function ssoLaunchUrl(entryUrl: string): string {
  const trimmed = entryUrl.trim()
  if (/^https?:\/\//i.test(trimmed)) {
    return `/auth/sso/launch?target=${encodeURIComponent(trimmed)}`
  }
  return trimmed
}
const prefix = '/api/model-gateway'

export interface ConsoleApi extends ModelGatewayApi, IntegrationsApi, ConnectorAdminApi {
  operations?: Partial<OperationsApi>
  inference?: InferenceApi
  applicationClients?: Readonly<Record<string, unknown>>
  session(signal?: AbortSignal): Promise<Session>
  consoleAccess?(signal?: AbortSignal, tenantId?: string): Promise<ConsoleAccessStatus>
  appPermissions?(appCode: string, signal?: AbortSignal): Promise<AppPermissionsSnapshot>
  logout(): Promise<string>
}

export function createApi(send: typeof fetch = fetch): ConsoleApi {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await send(path, { credentials: 'same-origin', cache: 'no-store', redirect: 'error', ...init })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      throw new RequestError(response.status, typeof detail?.pointer === 'string' ? detail.pointer : '',
        typeof detail?.error?.code === 'string' ? detail.error.code : undefined, response.headers.get('X-Quota-Reset') ?? undefined)
    }
    return response.status === 204 ? undefined as T : await response.json() as T
  }
  const session = (signal?: AbortSignal) => request<Session>('/auth/session', { signal })
  const csrf = (signal?: AbortSignal) => request<CsrfReply>('/auth/csrf', { signal })
  const snapshot = (current: WorkspaceSession) => ({ subject: current.subject, tenant: current.tenantId, member: current.membershipId, revision: current.identityRevision })
  const views = connectionSessions(async signal => {
    const current = await session(signal)
    if (current.kind !== 'user' || !current.tenantId || !current.membershipId) throw new RequestError(403)
    return snapshot(current)
  }, csrf)
  async function write<T = void>(path: string, method: string, data?: unknown, signal?: AbortSignal, bound?: Record<string, string>): Promise<T> {
    const headers = bound ?? standardCsrfHeader(await csrf(signal))
    if (data !== undefined) { headers['Content-Type'] = 'application/json'; headers['Idempotency-Key'] = crypto.randomUUID() }
    return request<T>(path, { method, headers, signal, body: data === undefined ? undefined : JSON.stringify(data) })
  }
  const integrationsPath = '/api/integrations/'
  const spaces = integrationsPath + 'org-console/spaces'
  const notifications = integrationsPath + 'notifications'
  const services = integrationsPath + 'agent-services'
  const mcpPath = integrationsPath + 'mcp-services'
  const marketPath = integrationsPath + 'marketplace'
  const segment = (id: string) => '/' + encodeURIComponent(id)
  const org = (tenant: string, path: string) => integrationsPath + 'org-console' + segment(tenant) + path
  const query = (path: string, params: object = {}) => {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') search.set(key, String(value))
    }
    return search.size ? path + '?' + search.toString() : path
  }
  async function read<T>(path: string, fallback: T, signal?: AbortSignal): Promise<T> {
    try { return await request<T>(path, { signal }) }
    catch (error) {
      if (error instanceof RequestError && error.status === 404) return fallback
      throw error
    }
  }
  const save = <T>(path: string, input: unknown, id?: string) =>
    write<T>(id ? path + segment(id) : path, id ? 'PUT' : 'POST', input)
  const forUpstream = (id: string, resource: string) => prefix + '/upstreams' + segment(id) + resource
  const forDeployment = (id: string, deployment: number, resource: string) =>
    forUpstream(id, '/deployments/' + String(deployment) + resource)
  const inference: InferenceApi = {
    access: signal => request(prefix + '/inference/access', { signal }),
    fileNodes: (id, signal) => request(forUpstream(id, '/model-files/nodes'), { signal }),
    files: (id, signal) => request(forUpstream(id, '/model-files'), { signal }),
    file: (id, modelId, signal) => request(query(forUpstream(id, '/model-files'), { modelId }), { signal }),
    download: (id, input) => write(forUpstream(id, '/model-files:download'), 'POST', input),
    register: (id, input) => write(forUpstream(id, '/model-files:register'), 'POST', input),
    cardScheduling: (id, gpu, signal) => request(forUpstream(id, '/accelerators' + segment(gpu) + '/scheduling'), { signal }),
    deploymentScheduling: (id, deployment, signal) => request(forDeployment(id, deployment, '/scheduling'), { signal }),
    receipts: (upstream, day, signal) => request(query(prefix + '/inference/usage/requests', { upstream, day }), { signal }),
    trace: (receipt, signal) => request(prefix + '/inference/usage/requests' + segment(receipt) + '/trace', { signal }),
    overview: (id, signal) => request(forUpstream(id, '/overview'), { signal }),
    metrics: (id, range, signal) => request(query(forUpstream(id, '/metrics'), { range }), { signal }),
    usage: (groupBy, day, signal) => request(query(prefix + '/inference/usage', { groupBy, day }), { signal }),
    limits: signal => request(prefix + '/limits', { signal }),
    saveLimit: (scope, input) => write(prefix + '/limits' + segment(scope), 'PUT', input),
    reconciledUsage: (id, day, signal) => request(query(forUpstream(id, '/usage'), { day }), { signal }),
    nodes: (id, signal) => request(forUpstream(id, '/nodes'), { signal }),
    accelerators: (id, signal) => request(forUpstream(id, '/accelerators'), { signal }),
    setScheduling: (id, node, cordon) => write(forUpstream(id, '/nodes' + segment(node) + (cordon ? ':cordon' : ':uncordon')), 'POST', {}),
    deployments: (id, signal) => request(forUpstream(id, '/deployments'), { signal }),
    instances: (id, deployment, signal) => request(forDeployment(id, deployment, '/instances'), { signal }),
    logs: (id, deployment, signal) => request(forDeployment(id, deployment, '/logs'), { signal }),
    models: (id, signal) => request(forUpstream(id, '/deployment-models'), { signal }),
    templates: (id, page, q, signal) => request(query(forUpstream(id, '/templates'), { page, q }), { signal }),
    evaluate: (id, input) => write(forUpstream(id, '/deployments:evaluate'), 'POST', input),
    deploy: (id, input) => write(forUpstream(id, '/deployments'), 'POST', input),
    scale: (id, deployment, replicas) => write(forDeployment(id, deployment, ':scale'), 'POST', { replicas }),
    retire: (id, deployment, operation) => write(forDeployment(id, deployment, ':retire'), 'POST', { operation }),
    publish: (id, deployment) => write(forDeployment(id, deployment, ':publish'), 'POST', {}),
  }
  const operations: OperationsApi = {
    platformModelRoles: signal => request(prefix + '/platform-roles', { signal }),
    savePlatformModelRole: role => write(prefix + '/platform-roles' + segment(role.code), 'PUT', role),
    spaces: signal => read(spaces, { items: [] }, signal),
    createSpace: input => write(spaces, 'POST', input),
    organizationDirectory: (tenant, signal) => read(org(tenant, '/directory'), { organizations: [], positions: [], groups: [] }, signal),
    saveOrganization: (tenant, input, id) => save(org(tenant, '/orgs'), input, id),
    deleteOrganization: (tenant, id) => write(org(tenant, '/orgs' + segment(id)), 'DELETE'),
    savePosition: (tenant, input, id) => save(org(tenant, '/positions'), input, id),
    deletePosition: (tenant, id) => write(org(tenant, '/positions' + segment(id)), 'DELETE'),
    setDutyPosition: (tenant, positionId) => write(org(tenant, '/positions' + segment(positionId) + '/duty'), 'POST'),
    setPositionDutyUser: (tenant, positionId, membershipId) =>
      write(org(tenant, '/positions' + segment(positionId) + '/duty-user'), 'POST', { membershipId }),
    createGroup: (tenant, input) => write(org(tenant, '/groups'), 'POST', input),
    saveGroup: (tenant, input, id) => save(org(tenant, '/groups'), input, id),
    deleteGroup: (tenant, id) => write(org(tenant, '/groups' + segment(id)), 'DELETE'),
    addGroupMembers: (tenant, groupId, membershipIds) =>
      write(org(tenant, '/groups' + segment(groupId) + '/members'), 'POST', { membershipIds }),
    removeGroupMembers: (tenant, groupId, membershipIds) =>
      write(org(tenant, '/groups' + segment(groupId) + '/members/remove'), 'POST', { membershipIds }),
    members: (tenant, params, signal) => read(query(org(tenant, '/members'), params), { items: [], total: 0 }, signal),
    createMember: (tenant, input) => write(org(tenant, '/members'), 'POST', input),
    memberDetail: (tenant, id, signal) => request(org(tenant, '/members' + segment(id)), { signal }),
    updateMember: (tenant, id, input) => write(org(tenant, '/members' + segment(id)), 'PUT', input),
    deleteMember: (tenant, id) => write(org(tenant, '/members' + segment(id)), 'DELETE'),
    assignMember: (tenant, id, input) => write(org(tenant, '/members' + segment(id) + '/assignment'), 'PUT', input),
    batchMembers: (tenant, input) => write(org(tenant, '/members/batch'), 'POST', input),
    resetMemberPassword: (tenant, id, input) => write(org(tenant, '/members' + segment(id) + '/reset-password'), 'POST', input),
    unlockMember: (tenant, id) => write(org(tenant, '/members' + segment(id) + '/unlock'), 'POST'),
    memberSocials: (tenant, id, signal) => read(org(tenant, '/members' + segment(id) + '/socials'), { items: [] }, signal),
    unbindMemberSocial: (tenant, id, bindingId) =>
      write(org(tenant, '/members' + segment(id) + '/socials' + segment(bindingId)), 'DELETE'),
    handoverPreview: (tenant, id, signal) => request(org(tenant, '/members' + segment(id) + '/handover'), { signal }),
    executeHandover: (tenant, id, input) => write(org(tenant, '/members' + segment(id) + '/handover'), 'POST', input),
    memberPermissions: (tenant, id, params, signal) =>
      request(query(org(tenant, '/members' + segment(id) + '/permissions'), params), { signal }),
    previewImport: (tenant, type, rows) => write(org(tenant, '/import/preview'), 'POST', { type, rows }),
    commitImport: (tenant, type, rows) => write(org(tenant, '/import/commit'), 'POST', { type, rows }),
    exportData: (tenant, type, params) => read(query(org(tenant, '/export' + segment(type)), params), { type, rows: [] }),
    weaverConnector: (tenant, signal) => request(org(tenant, '/weaver'), { signal }),
    saveWeaverConnector: (tenant, input) => write(org(tenant, '/weaver'), 'PUT', input),
    registerWeaverConnector: tenant => write(org(tenant, '/weaver/register'), 'POST', {}),
    probeWeaverConnector: tenant => write(org(tenant, '/weaver/probe'), 'POST', {}),
    syncWeaverDirectory: tenant => write(org(tenant, '/weaver/sync'), 'POST', {}),
    rbac: (tenant, signal) => read(org(tenant, '/rbac'), { roles: [], identities: [], actions: [], permissionGroups: [] }, signal),
    saveRole: (tenant, input, id) => save(org(tenant, '/rbac/roles'), input, id),
    deleteRole: (tenant, id) => write(org(tenant, '/rbac/roles' + segment(id)), 'DELETE'),
    createRoleBinding: (tenant, id, input) => write(org(tenant, '/rbac/roles' + segment(id) + '/bindings'), 'POST', input),
    batchRoleBindings: (tenant, id, input) => write(org(tenant, '/rbac/roles' + segment(id) + '/bindings/batch'), 'POST', input),
    removeRoleBindings: (tenant, id, input) => write(org(tenant, '/rbac/roles' + segment(id) + '/bindings/remove'), 'POST', input),
    deleteRoleBinding: (tenant, role, id) => write(org(tenant, '/rbac/roles' + segment(role) + '/bindings' + segment(id)), 'DELETE'),
    saveIdentity: (tenant, input, id) => save(org(tenant, '/rbac/identities'), input, id),
    deleteIdentity: (tenant, id) => write(org(tenant, '/rbac/identities' + segment(id)), 'DELETE'),
    addIdentityObjects: (tenant, id, input) => write(org(tenant, '/rbac/identities' + segment(id) + '/objects'), 'POST', input),
    removeIdentityObjects: (tenant, id, input) => write(org(tenant, '/rbac/identities' + segment(id) + '/objects/remove'), 'POST', input),
    subjectAuthorize: (tenant, subjectType, subjectId, signal) =>
      request(org(tenant, '/rbac/authorize' + segment(subjectType) + segment(subjectId)), { signal }),
    saveSubjectAuthorize: (tenant, subjectType, subjectId, input) =>
      write(org(tenant, '/rbac/authorize' + segment(subjectType) + segment(subjectId)), 'PUT', input),
    permissionGroups: (tenant, q, signal) => read(query(org(tenant, '/rbac/permission-groups'), { q }), { items: [] }, signal),
    savePermissionGroup: (tenant, input, id) => save(org(tenant, '/rbac/permission-groups'), input, id),
    deletePermissionGroup: (tenant, id) => write(org(tenant, '/rbac/permission-groups' + segment(id)), 'DELETE'),
    copyPermissionGroup: (tenant, id) => write(org(tenant, '/rbac/permission-groups' + segment(id) + '/copy'), 'POST'),
    authorizePermissionGroupTargets: (tenant, id, targets) =>
      write(org(tenant, '/rbac/permission-groups' + segment(id) + '/targets'), 'PUT', { targets }),
    actions: (tenant, params, signal) => read(query(org(tenant, '/rbac/actions'), params), { items: [], total: 0 }, signal),
    saveAction: (tenant, input, id) => save(org(tenant, '/rbac/actions'), input, id),
    deleteAction: (tenant, id) => write(org(tenant, '/rbac/actions' + segment(id)), 'DELETE'),
    apps: (tenant, signal) => read(org(tenant, '/apps'), { items: [] }, signal),
    saveApp: (tenant, input, code) => save(org(tenant, '/apps'), input, code),
    deleteApp: (tenant, code) => write(org(tenant, '/apps' + segment(code)), 'DELETE'),
    menus: (tenant, params, signal) => read(query(org(tenant, '/rbac/menus'), params), { items: [], apps: [] }, signal),
    saveMenu: (tenant, input, id) => save(org(tenant, '/rbac/menus'), input, id),
    deleteMenu: (tenant, id) => write(org(tenant, '/rbac/menus' + segment(id)), 'DELETE'),
    exportMenuTemplate: (tenant, id) => request(org(tenant, '/rbac/menus' + segment(id) + '/export')),
    importMenuTemplate: (tenant, input) => write(org(tenant, '/rbac/menus/import'), 'POST', input),
    saveMenuButton: (tenant, menuId, input, id) => save(org(tenant, '/rbac/menus' + segment(menuId) + '/buttons'), input, id),
    deleteMenuButton: (tenant, menuId, id) => write(org(tenant, '/rbac/menus' + segment(menuId) + '/buttons' + segment(id)), 'DELETE'),
    importMenuButtonsFromActions: (tenant, menuId, actionIds) =>
      write(org(tenant, '/rbac/menus' + segment(menuId) + '/buttons/import-actions'), 'POST', { actionIds }),
    saveMenuField: (tenant, menuId, kind, input, id) =>
      save(org(tenant, '/rbac/menus' + segment(menuId) + (kind === 'form' ? '/forms' : '/columns')), input, id),
    batchSaveMenuFields: (tenant, menuId, kind, items) =>
      write(org(tenant, '/rbac/menus' + segment(menuId) + (kind === 'form' ? '/forms/batch' : '/columns/batch')), 'POST', { items }),
    deleteMenuField: (tenant, menuId, kind, id) =>
      write(org(tenant, '/rbac/menus' + segment(menuId) + (kind === 'form' ? '/forms' : '/columns') + segment(id)), 'DELETE'),
    saveMenuDataScheme: (tenant, menuId, input, id) =>
      save(org(tenant, '/rbac/menus' + segment(menuId) + '/data-schemes'), input, id),
    createPresetAllDataScheme: (tenant, menuId) =>
      write(org(tenant, '/rbac/menus' + segment(menuId) + '/data-schemes/preset-all'), 'POST'),
    deleteMenuDataScheme: (tenant, menuId, id) =>
      write(org(tenant, '/rbac/menus' + segment(menuId) + '/data-schemes' + segment(id)), 'DELETE'),
    invitations: (tenant, signal) => read(org(tenant, '/invitations'), { invitations: [], applications: [] }, signal),
    createInvitations: (tenant, input) => write(org(tenant, '/invitations'), 'POST', input),
    saveGlobalInvitationSettings: (tenant, input) => write(org(tenant, '/invitations/global-settings'), 'PUT', input),
    saveDepartmentInvitationSettings: (tenant, input) => write(org(tenant, '/invitations/department-settings'), 'PUT', input),
    revokeInvitation: (tenant, id) => write(org(tenant, '/invitations' + segment(id) + '/revoke'), 'POST'),
    approveApplication: (tenant, id, input) => write(org(tenant, '/applications' + segment(id) + '/approve'), 'POST', input),
    rejectApplication: (tenant, id, input) => write(org(tenant, '/applications' + segment(id) + '/reject'), 'POST', input),
    auditOverview: (tenantId, signal) => read(query(integrationsPath + 'audit/overview', { tenantId }), null, signal),
    auditLogins: (params, signal) => read(query(integrationsPath + 'audit/logins', params), { items: [], total: 0 }, signal),
    auditOperations: (params, signal) => read(query(integrationsPath + 'audit/operations', params), { items: [], total: 0 }, signal),
    auditRuntimeLogs: (params, signal) => read(query(integrationsPath + 'audit/runtime-logs', params), { source: 'in_memory_otel', edition: 'standalone', host: '', capturedLogCount: 0, total: 0, items: [] }, signal),
    appGrants: (tenant, appCode, signal) => request(org(tenant, '/apps' + segment(appCode) + '/grants'), { signal }),
    saveAppRoleGrant: (tenant, appCode, input) => write(org(tenant, '/apps' + segment(appCode) + '/grants'), 'PUT', input),
    notifications: (params, signal) => read(query(notifications, params), { unreadCount: 0, items: [], rules: [] }, signal),
    readNotification: id => write(notifications + segment(id) + '/read', 'POST'),
    readAllNotifications: () => write(notifications + '/read-all', 'POST'),
    saveNotificationRules: rules => write(notifications + '/rules', 'PUT', { rules }),
    simulateNotification: input => write(notifications + '/simulate', 'POST', input ?? {}),
    agentServices: signal => read(services, { items: [] }, signal),
    saveAgentService: (input, id) => save(services, input, id),
    deleteAgentService: id => write(services + segment(id), 'DELETE'),
    mcpServices: (tenantId, signal) => read(query(mcpPath, { tenantId }), { items: [] }, signal),
    discoverMcpService: input => write(mcpPath + '/discover', 'POST', input),
    saveMcpService: (input, id) => save(mcpPath, input, id),
    deleteMcpService: id => write(mcpPath + segment(id), 'DELETE'),
    probeMcpService: (id, input) => write(mcpPath + segment(id) + '/probe', 'POST', input ?? {}),
    saveMcpPolicy: (id, input) => write(mcpPath + segment(id) + '/policy', 'PUT', input),
    setMcpTenantEnabled: (id, tenantId, input) => write(mcpPath + segment(id) + '/tenant' + segment(tenantId), 'PUT', input),
    parseApiMcpDefinition: input => write(mcpPath + '/api-preview/parse', 'POST', input),
    testApiMcpTool: (input, connectorId) => write(query(mcpPath + '/api-preview/test-call', { connectorId }), 'POST', input),
    marketplace: (tenantId, signal) => read(query(marketPath, { tenantId }), { packages: [], submissions: [], sources: [] }, signal),
    scanMarketplacePackage: input => write(marketPath + '/packages/scan', 'POST', input),
    importMarketplacePackage: input => write(marketPath + '/packages/import', 'POST', input),
    updateMarketplacePackage: (id, input) => write(marketPath + '/packages' + segment(id), 'PUT', input),
    deleteMarketplacePackage: id => write(marketPath + '/packages' + segment(id), 'DELETE'),
    saveTenantPluginPolicy: (tenantId, packageId, input) => write(marketPath + '/policy' + segment(tenantId) + segment(packageId), 'PUT', input),
    createMarketplaceSubmission: input => write(marketPath + '/submissions', 'POST', input),
    reviewMarketplaceSubmission: (id, approve, reviewNote) =>
      write(marketPath + '/submissions' + segment(id) + (approve ? '/approve' : '/reject'), 'POST', { reviewNote }),
    saveMarketplaceSource: (input, id) => save(marketPath + '/sources', input, id),
    quotas: (tenantId, signal) => read(query(prefix + '/quotas', { tenantId }), {
      policy: { scopeKey: tenantId || 'platform', tenantId: tenantId || null, defaultTierId: 'standard', enforceQuota: true, revision: 0 },
      tiers: [],
      assignments: [],
    }, signal),
    saveQuotaTier: (input, id) => write(prefix + '/quotas/tiers' + (id ? segment(id) : ''), id ? 'PUT' : 'POST', input),
    deleteQuotaTier: (id, revision) => write(prefix + '/quotas/tiers' + segment(id), 'DELETE', { revision }),
    saveQuotaPolicy: input => write(prefix + '/quotas/policy', 'PUT', input),
    saveUserQuota: (subject, input) => write(prefix + '/quotas/users' + segment(subject), 'PUT', input),
    usageOverview: (params, signal) => read(query(prefix + '/usage/overview', params), {
      windowDays: params?.days ?? 30,
      cutoffDay: '',
      today: '',
      summary: {
        totalTokens: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, totalCredits: 0,
        totalRequests: 0, activeUsers: 0, registeredUsers: 0, peakDailyTokens: 0, peakDay: null,
        maxTaskDurationMs: 0, fastModePercent: 0, topReasoningEffort: 'none', topReasoningPercent: 0,
      },
      dailySeries: [],
      models: [],
      efforts: [],
      users: [],
    }, signal),
    userUsageProfile: (subject, params, signal) => request(query(prefix + '/usage/users' + segment(subject), params), { signal }),
    dataReportsOverview: (params, signal) => request(query(prefix + '/reports/overview', params), { signal }),
    aiUsageAnalytics: (params, signal) => request(query(prefix + '/analytics/ai-usage', params), { signal }),
    userCreditsLedger: (subject, params, signal) => request(query(prefix + '/analytics/users' + segment(subject) + '/credits-ledger', params), { signal }),
    aiCallLogs: (params, signal) => read(query(prefix + '/analytics/calls', params), { total: 0, offset: 0, limit: 50, items: [] }, signal),
    sessionTrajectory: (sessionId, params, signal) => request(query(prefix + '/analytics/sessions' + segment(sessionId) + '/trajectory', params), { signal }),
    dshRuntime: (tenantId, signal) => request(query(prefix + '/dsh-runtime', { tenantId }), { signal }),
    saveDshRuntime: input => write(prefix + '/dsh-runtime', 'PUT', input),
  }
  let fallbackSystemSettings: SystemSettings = defaultSystemSettings
  return {
    operations,
    inference,
    playgroundModels: signal => request('/api/models/v1/models', { signal }),
    playgroundQuota: signal => request('/api/models/me/quota', { signal }),
    playgroundChat: (model, messages) => write('/api/models/v1/chat/completions', 'POST', { model, messages, stream: false }),
    session,
    consoleAccess: (signal, tenantId) =>
      request<ConsoleAccessStatus>(
        '/api/integrations/console-access' + (tenantId ? '?tenantId=' + encodeURIComponent(tenantId) : ''),
        { signal },
      ),
    appPermissions: (appCode, signal) =>
      request<AppPermissionsSnapshot>('/api/integrations/apps/' + encodeURIComponent(appCode) + '/me/permissions', { signal }),
    openAdminView: (expected, signal) => views.open(signal, snapshot(expected)),
    tenantConnectors: signal => request<Items<TenantConnector>>('/api/connections/admin/connectors', { signal }),
    tenantConnectionUsage: signal => request<UsageReport>('/api/connections/admin/usage', { signal }),
    memberGrants: (offset, limit, signal) => request<Grants>('/api/connections/admin/grants?offset=' + offset + '&limit=' + limit, { signal }),
    async setConnectorEnabled(id, enabled, revision, view, operation) {
      const path = '/api/connections/admin/connectors/' + connectorSegment(id)
      const signal = AbortSignal.any([view.signal, operation])
      return write(path, 'PUT', { enabled, expected_revision: revision }, signal, await views.authorize(view, signal))
    },
    async revokeConnection(id, view, operation) {
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new Error('成员连接编号无效')
      const signal = AbortSignal.any([view.signal, operation])
      return write<Revocation>('/api/connections/admin/grants/' + id + ':revoke', 'POST', undefined, signal, await views.authorize(view, signal))
    },
    integrations: (signal?: AbortSignal) => request<Integrations>('/api/integrations/', { signal }),
    saveConnection: (connection: Connection, revision: number, accessId?: string, secret?: string) =>
      write('/api/integrations/connections/' + encodeURIComponent(connection.id), 'PUT', { connection, revision, accessId, secret }),
    saveTemplate: (template: DeliveryTemplate, revision: number) =>
      write('/api/integrations/templates/' + encodeURIComponent(template.id), 'PUT', { template, revision }),
    bindTemplate: (scene: Scene, templateId: string | null, revision: number) =>
      write('/api/integrations/routes/' + scene, 'PUT', { templateId, revision }),
    removeIntegration: (section: 'connections' | 'templates', id: string, revision: number) =>
      write('/api/integrations/' + section + '/' + encodeURIComponent(id), 'DELETE', { revision }),
    testEmail: (input: TestEmailInput) => write<TestEmailResult>('/api/integrations/test-email', 'POST', input),
    loginMethods: (signal?: AbortSignal) => request<LoginMethodSettings>('/api/integrations/login-methods', { signal }),
    saveLoginMethods: (input: LoginMethodSettingsInput) => write('/api/integrations/login-methods', 'PUT', input),
    enterprise: (signal?: AbortSignal) => request<EnterpriseProfile>('/api/integrations/enterprise', { signal }),
    saveEnterprise: (input: EnterpriseProfileInput) => write('/api/integrations/enterprise', 'PUT', input),
    async systemSettings(signal?: AbortSignal): Promise<SystemSettings> {
      try {
        return await request<SystemSettings>('/api/integrations/system-settings', { signal })
      } catch (e) {
        if (e instanceof RequestError && e.status === 404) return readLocalSystemSettings()
        throw e
      }
    },
    async saveSystemSettings(input: SystemSettingsInput): Promise<void> {
      try {
        await write('/api/integrations/system-settings', 'PUT', input)
      } catch (e) {
        if (e instanceof RequestError && e.status === 404) { writeLocalSystemSettings(input); return }
        throw e
      }
    },
    applications: (signal?: AbortSignal) => request<OidcApplicationsOverview>('/api/integrations/applications', { signal }),
    createApplication: (input: CreateOidcApplicationInput) => write<OidcApplicationSecretResult>('/api/integrations/applications', 'POST', input),
    updateApplication: (clientId: string, input: UpdateOidcApplicationInput) =>
      write<OidcApplication>('/api/integrations/applications/' + encodeURIComponent(clientId), 'PUT', input),
    rotateApplicationSecret: (clientId: string) =>
      write<OidcApplicationSecretResult>('/api/integrations/applications/' + encodeURIComponent(clientId) + '/rotate-secret', 'POST'),
    deleteApplication: (clientId: string) =>
      write('/api/integrations/applications/' + encodeURIComponent(clientId), 'DELETE'),
    async catalog(signal?: AbortSignal): Promise<Catalog> {
      const [upstreams, models] = await Promise.all([request<Upstream[]>(prefix + '/upstreams', { signal }), request<Model[]>(prefix + '/models', { signal })])
      return { upstreams, models }
    },
    directory: (id: string, signal?: AbortSignal, refresh?: boolean) =>
      request<Directory>(query(prefix + '/provider-catalog/' + encodeURIComponent(id), refresh ? { refresh: 'true' } : {}), { signal }),
    providerCatalog: (signal?: AbortSignal, refresh?: boolean) =>
      request<ProviderCatalogOverview>(query(prefix + '/provider-catalog', refresh ? { refresh: 'true' } : {}), { signal }),
    refreshProviderCatalog: () =>
      write<ProviderCatalogRefreshResult>(prefix + '/provider-catalog:refresh', 'POST', {}),
    discoverPreview: (input: DiscoverPreviewInput) =>
      write<DiscoverPreviewResult>(prefix + '/upstreams:discover-preview', 'POST', input),
    vaultItems: (signal?: AbortSignal) =>
      request<VaultOverview>(prefix + '/vault/items', { signal }),
    vaultUpstreamOptions: (signal?: AbortSignal) =>
      request<VaultUpstreamOption[]>(prefix + '/vault/upstream-options', { signal }),
    vaultVersions: (id: string, signal?: AbortSignal) =>
      request<VaultVersionHistory>(prefix + '/vault/items/' + encodeURIComponent(id) + '/versions', { signal }),
    saveVaultItem: (input: VaultItemInput, isUpdate?: boolean) =>
      write(prefix + '/vault/items' + (isUpdate ? '/' + encodeURIComponent(input.id) : ''), isUpdate ? 'PUT' : 'POST', input),
    rollbackVaultItem: (id: string, targetVersion: number, revision: number) =>
      write(prefix + '/vault/items/' + encodeURIComponent(id) + ':rollback', 'POST', { targetVersion, revision }),
    revealVaultItem: (id: string, key?: string) =>
      write<VaultRevealResult>(prefix + '/vault/items/' + encodeURIComponent(id) + ':reveal', 'POST', key ? { key } : {}),
    deleteVaultItem: (id: string, revision: number) =>
      write(prefix + '/vault/items/' + encodeURIComponent(id), 'DELETE', { revision }),
    probe: (supplier: Upstream, remoteName: string, kind: Model['kind']) =>
      write(prefix + '/upstreams/' + encodeURIComponent(supplier.id) + ':test-model', 'POST', { remoteName, kind, revision: supplier.revision }),
    saveUpstream: (input: UpstreamWrite) => {
      const { configuredModels, ...upstream } = input
      if (configuredModels?.length) {
        const path = prefix + '/upstreams' + (upstream.revision ? '/' + encodeURIComponent(upstream.id) + ':configure' : ':configure')
        return write(path, upstream.revision ? 'PUT' : 'POST', { upstream, models: configuredModels })
      }
      return write(prefix + '/upstreams' + (upstream.revision ? '/' + encodeURIComponent(upstream.id) : ''), upstream.revision ? 'PUT' : 'POST', upstream)
    },
    batchModels: (body: { models: { name: string; revision: number }[]; modules: string[]; capabilities: Capabilities | null; allTenants?: boolean; tenants?: string[] }) =>
      write(prefix + '/models:batch', 'POST', body),
    saveModel: (input: ModelInput) => write(prefix + '/models' + (input.revision ? '/' + encodeURIComponent(input.name) : ''), input.revision ? 'PUT' : 'POST', input),
    publish: (model: Model) => write(prefix + '/models/' + encodeURIComponent(model.name) + (model.enabled ? ':disable' : ':enable'), 'POST', { revision: model.revision }),
    remove: (resource: 'models' | 'upstreams', id: string, revision: number) => write(prefix + '/' + resource + '/' + encodeURIComponent(id), 'DELETE', { revision }),
    discover: (upstream: Upstream) => write(prefix + '/upstreams/' + encodeURIComponent(upstream.id) + ':sync', 'POST', { revision: upstream.revision }),
    applicationClients: applicationClients(send),
    async logout(): Promise<string> {
      const path = await endSessionPath()
      await write('/auth/logout', 'POST')
      return path ?? '/admin/?signed-out'
    },
  }

  async function endSessionPath(): Promise<string | undefined> {
    let config: { endSessionPath?: unknown } | null
    try { config = await request<{ endSessionPath?: unknown } | null>('/app-config.json') } catch { return undefined }
    const path = config?.endSessionPath
    if (path === undefined || path === null) return undefined
    if (typeof path !== 'string' || !/^\/(?!\/)[a-zA-Z0-9_./-]+$/.test(path) || path.includes('..')) throw new Error('invalid end-session path')
    return path
  }

  function readLocalSystemSettings(): SystemSettings {
    return fallbackSystemSettings
  }

  function writeLocalSystemSettings(input: SystemSettingsInput) {
    if (fallbackSystemSettings.revision !== input.revision) throw new RequestError(409, '#/revision')
    fallbackSystemSettings = {
      revision: input.revision + 1,
      basic: input.basic,
      schedule: input.schedule,
      log: input.log,
      loginPolicy: input.loginPolicy,
      passwordPolicy: input.passwordPolicy,
      updatedAt: new Date().toISOString(),
    }
  }
}
