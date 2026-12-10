export interface PageResult<T> { items: T[]; total: number }
export interface Items<T> { items: T[] }

export interface EnterpriseSpace {
  tenantId: string
  code: string
  name: string
  status: string
  memberCount: number
  pendingApprovalCount: number
  createdAt: string
}
export type SpaceInput = Pick<EnterpriseSpace, 'code' | 'name'>

export type OrgType = 'group' | 'company' | 'sub' | 'dept'
export interface OrganizationInput {
  parentId: string | null
  orgType: OrgType
  name: string
  code: string
  sortOrder: number
}
export interface Organization extends OrganizationInput {
  id: string
  status: string
  depth: number
  leaderMembershipId: string | null
  leaderName: string | null
}
export interface PositionInput {
  organizationId: string
  parentPositionId: string | null
  code: string
  name: string
  isResponsible: boolean
  isDefault: boolean
  mutexPositionIds: string[]
  maxHolders: number | null
  prerequisitePositionIds: string[]
}
export interface Position extends PositionInput { id: string; status: string }
export interface UserGroup { id: string; name: string; memberCount: number }
export interface OrganizationDirectory { organizations: Organization[]; positions: Position[]; groups: UserGroup[] }

export interface Member {
  membershipId: string
  personId: string
  account: string
  email: string | null
  phone: string | null
  displayName: string
  status: 'active' | 'disabled' | 'locked'
  isLeader: boolean
  primaryOrgId: string | null
  primaryOrgName: string | null
  primaryPositionId: string | null
  primaryPositionName: string | null
  secondaryOrgNames: string[]
  groupIds: string[]
  roleNames: string[]
  createdAt: string
}
export interface Paging { offset?: number; limit?: number; q?: string }
export interface MemberQuery extends Paging {
  orgId?: string; positionId?: string; groupId?: string; descendants?: boolean; status?: Member['status'] | ''
}
export interface MemberInput {
  identifier: string; displayName: string; initialPassword?: string; organizationId?: string; positionId?: string; groupIds?: string[]
}
export interface Assignment {
  primaryOrgId: string | null
  primaryPositionId: string | null
  isLeader?: boolean
  groupIds?: string[]
  secondaryRelations?: { organizationId: string; positionId: string | null }[]
}
export interface MemberBatch {
  action: 'enable' | 'disable' | 'lock' | 'unlock' | 'assign_position' | 'bind_node' | 'unbind_node' | 'remove'
  membershipIds: string[]
  organizationId?: string
  positionId?: string
  reason?: string
}

export type RoleCategory = 'user' | 'org' | 'position'
export type DataScope = 'all' | 'company' | 'dept_and_sub' | 'dept' | 'self'
export interface BindingInput { targetType: 'member' | 'org' | 'position'; targetId: string; targetName: string }
export interface RoleBinding extends BindingInput { id: string }
export interface RoleInput {
  code: string; name: string; category: RoleCategory; dataScope: DataScope; menuIds: string[]; actionCodes: string[]; description?: string
}
export interface Role extends RoleInput { id: string; isSystem: boolean; bindings: RoleBinding[] }
export interface IdentityInput { code: string; name: string; description: string; roleIds: string[]; positionIds: string[] }
export interface IdentityBundle extends IdentityInput { id: string }
export interface RbacDirectory { roles: Role[]; identities: IdentityBundle[] }

export interface Invitation {
  id: string
  kind: 'email' | 'link'
  targetEmail: string | null
  organizationId: string
  organizationName: string
  positionId: string | null
  positionName: string | null
  roleId: string | null
  inviteUrl: string
  status: 'active' | 'accepted' | 'revoked' | 'expired'
  emailDelivered: boolean
  emailError: string | null
  expiresAt: string
  createdAt: string
}
export interface InvitationInput {
  kind: Invitation['kind']; emails?: string[]; organizationId: string; positionId?: string | null; roleId?: string | null
  expiresInHours?: number; customMessage?: string
}
export interface JoinApplication {
  id: string
  invitationId: string
  tenantId: string
  tenantName: string
  email: string
  displayName: string
  organizationId: string
  organizationName: string
  positionId: string | null
  positionName: string | null
  roleId: string | null
  remark: string | null
  status: 'pending_approval' | 'approved' | 'rejected'
  submittedAt: string
  reviewedAt: string | null
  reviewedBy: string | null
  reviewNote: string | null
}
export interface InvitationDirectory { invitations: Invitation[]; applications: JoinApplication[] }
export interface ReviewInput { organizationId?: string; positionId?: string | null; roleId?: string | null; reviewNote?: string }

export interface AuditOverview {
  chainValid: boolean; latestBlock: number; todayLogins: number; todayFailedLogins: number
  activePushSubscribers: number; todayNotifications: number
}
export interface LoginEvent {
  id: string; occurredAt: string; account: string; displayName: string; tenantId: string | null
  clientId: string; channel: 'password' | 'email' | 'sms' | 'wechat' | 'sso'; ipAddress: string; userAgent: string
  outcome: 'succeeded' | 'failed' | 'blocked'; reason: string | null
}
export interface OperationEvent {
  id: string; sequence: number; occurredAt: string; actor: string; tenantId: string | null
  category: 'org' | 'invitation' | 'approval' | 'rbac' | 'security' | 'agent_service'
  action: string; summary: string; status: string; previousHash: string; entryHash: string; payloadJson: string
}

export type NotificationCategory = 'approval' | 'org' | 'security'
export interface ConsoleNotification {
  id: string; category: NotificationCategory; title: string; body: string; linkRoute: string | null
  auditRef: string | null; isRead: boolean; emailStatus: 'sent' | 'skipped' | 'failed'; createdAt: string
}
export interface NotificationRule { category: NotificationCategory; label: string; sseEnabled: boolean; emailEnabled: boolean }
export interface Notifications { unreadCount: number; items: ConsoleNotification[]; rules: NotificationRule[] }
export interface NotificationQuery { category?: NotificationCategory; unreadOnly?: boolean; limit?: number }
export type SimulationInput = Partial<Pick<ConsoleNotification, 'title' | 'body' | 'category'>>

export interface AgentServiceInput { name: string; code: string; agentName: string; description: string }
export interface AgentService extends AgentServiceInput { id: string; type: 'builtin' | 'custom'; updatedAt: string }

export type McpAuthMode = 'oauth_delegated' | 'static_credential' | 'none' | 'auto_connect'
export type McpInstallKind = 'http' | 'npx' | 'uvx' | 'api_to_mcp'
export type McpDeploymentMode = 'direct' | 'on_demand' | 'warm'
export type McpRuntimeStatus =
  | 'direct_ready'
  | 'running'
  | 'sleeping'
  | 'starting'
  | 'error'
  | 'runner_unconfigured'
  | 'in_memory_ready'
export type MarketplaceOrigin = 'official' | 'enterprise' | 'community'
export type MarketplaceKind = 'connector' | 'skill' | 'app'

export interface McpOAuthConfig {
  issuer: string | null
  clientId: string | null
  tokenEndpointAuthMethod: string | null
  scopes: string[]
  callbackPath: string
}

export interface McpAppsPolicy {
  allowedDomains: string[]
  allowedFrameDomains: string[]
  allowedBaseUriDomains: string[]
}

export interface McpToolPolicy {
  name: string
  description: string
  inputSchema?: unknown
  uiResourceUri?: string | null
  visibility: string[]
  modelEnabled: boolean
  appAllowed: boolean
  confirmRequired: boolean
}

export interface McpUiResource {
  uri: string
  resourceDomains: string[]
  connectDomains: string[]
  frameDomains: string[]
  baseUriDomains: string[]
}

export interface ApiMcpParamDefinition {
  name: string
  in: 'path' | 'query' | 'header' | 'body'
  type: 'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array'
  required: boolean
  description: string
}

export interface ApiMcpToolDefinition {
  enabled: boolean
  name: string
  description: string
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  path: string
  confirmRequired: boolean
  responseJsonPath?: string | null
  maxResponseBytes?: number
  parameters: ApiMcpParamDefinition[]
}

export interface ApiMcpSpec {
  baseUrl: string
  authType: 'none' | 'bearer' | 'api_key_header' | 'api_key_query' | 'basic'
  authHeaderName?: string | null
  authQueryName?: string | null
  authPrefix?: string | null
  tools: ApiMcpToolDefinition[]
}

export interface ApiMcpParseInput {
  content: string
  format?: 'openapi' | 'curl' | 'auto'
}

export interface ApiMcpParseResult {
  sourceFormat: 'openapi' | 'curl'
  suggestedName: string | null
  suggestedBaseUrl: string | null
  suggestedAuthType: ApiMcpSpec['authType']
  suggestedAuthHeaderName: string | null
  suggestedAuthQueryName: string | null
  tools: ApiMcpToolDefinition[]
}

export interface ApiMcpTestCallInput {
  toolName: string
  arguments?: Record<string, unknown>
  draftSpec?: ApiMcpSpec
  draftSecret?: string | null
  allowedInternalIps?: string[]
}

export interface ApiMcpTestCallResult {
  httpStatus: number
  isError: boolean
  durationMs: number
  requestMethod: string
  requestPath: string
  outputText: string
}

export interface McpService {
  id: string
  displayName: string
  summary: string
  origin: MarketplaceOrigin
  sourceKind: 'seed' | 'config_seed' | 'managed'
  ownerTenantId: string | null
  resourceUrl: string
  authMode: McpAuthMode
  credentialHeader: string | null
  credentialPrefix: string | null
  hasSecret: boolean
  oauth: McpOAuthConfig | null
  allowedInternalIps: string[]
  mcpAppsPolicy: McpAppsPolicy
  approvedSnapshotId: string | null
  approvedSchemaDigest: string | null
  latestProbeDigest: string | null
  latestProbeStatus: string
  latestProbedAt: string | null
  reviewNeeded: boolean
  hasUi: boolean
  tools: McpToolPolicy[]
  uiResources: McpUiResource[]
  tenantEnabled: boolean
  tenantRevision: number
  connectedMembers: number
  revision: number
  updatedAt: string
  installKind?: McpInstallKind
  deploymentMode?: McpDeploymentMode
  runtimeStatus?: McpRuntimeStatus
  runnerPid?: number | null
  maskedMcpServersJson?: string | null
  apiSpec?: ApiMcpSpec | null
}

export interface McpServiceInput {
  id?: string
  displayName: string
  summary?: string
  origin: MarketplaceOrigin
  resourceUrl?: string
  authMode?: McpAuthMode
  credentialHeader?: string | null
  credentialPrefix?: string | null
  secret?: string | null
  oauthIssuer?: string | null
  oauthClientId?: string | null
  oauthTokenEndpointAuthMethod?: string | null
  oauthScopes?: string[]
  allowedInternalIps?: string[]
  declaredTools?: McpToolPolicy[]
  syncToMarketplace?: boolean
  expectedRevision?: number
  installKind?: McpInstallKind
  deploymentMode?: McpDeploymentMode
  mcpServersJson?: string | null
  apiSpec?: ApiMcpSpec | null
  autoEnableForTenant?: boolean
}

export interface McpProbeInput {
  declaredTools?: McpToolPolicy[]
  declaredUiResources?: McpUiResource[]
}

export interface McpProbeResult {
  connectorId: string
  snapshotId: string
  schemaDigest: string
  approvedSchemaDigest: string | null
  reviewNeeded: boolean
  probeMode: string
  addedTools: string[]
  removedTools: string[]
  changedTools: string[]
  tools: McpToolPolicy[]
  uiResources: McpUiResource[]
}

export interface McpPolicyInput {
  snapshotId?: string | null
  tools?: McpToolPolicy[]
  mcpAppsPolicy: McpAppsPolicy
  expectedRevision: number
}

export interface McpTenantToggleInput {
  enabled: boolean
  expectedRevision: number
}

export interface MarketplaceImportFile {
  path: string
  content: string
  isSymlink?: boolean
}

export interface MarketplaceScanGate {
  gate: string
  title: string
  passed: boolean
  details: string[]
}

export interface MarketplacePackageSurfaces {
  skills: string[]
  mcpServers: string[]
  uiPages: string[]
  permissions: string[]
  egressDomains: string[]
  sandboxOnlyScripts: boolean
}

export interface MarketplaceScanReport {
  passed: boolean
  artifactDigest: string
  detectedId: string | null
  detectedName: string | null
  detectedVersion: string | null
  detectedDescription: string | null
  surfaces: MarketplacePackageSurfaces
  gates: MarketplaceScanGate[]
  errors: string[]
  warnings: string[]
}

export interface MarketplaceSource {
  id: string
  displayName: string
  sourceType: MarketplaceOrigin
  location: string | null
  defaultTrustLevel: string
  enabled: boolean
  publicKeys: string[]
  revision: number
  updatedAt: string
}

export interface MarketplaceSourceInput {
  id?: string
  displayName: string
  sourceType: MarketplaceOrigin
  location?: string | null
  defaultTrustLevel: string
  enabled: boolean
  publicKeys?: string[]
  expectedRevision?: number
}

export interface TenantPluginPolicy {
  tenantId: string
  packageId: string
  enabled: boolean
  deliveryMode: 'mandatory_push' | 'catalog_optional'
  pinnedVersion: string | null
  scopeMode: 'all_members' | 'scoped'
  allowedOrgIds: string[]
  includeSubOrgs: boolean
  allowedRoleIds: string[]
  revision: number
  updatedAt: string | null
}

export interface TenantPluginPolicyInput {
  enabled: boolean
  deliveryMode: 'mandatory_push' | 'catalog_optional'
  pinnedVersion?: string | null
  scopeMode: 'all_members' | 'scoped'
  allowedOrgIds?: string[]
  includeSubOrgs?: boolean
  allowedRoleIds?: string[]
  expectedRevision?: number
}

export interface MarketplacePackage {
  id: string
  sourceId: string
  ownerTenantId: string | null
  primaryKind: MarketplaceKind
  originBadge: MarketplaceOrigin
  displayName: string
  summary: string
  description: string
  brandColor: string
  connectorId: string | null
  isBuiltin: boolean
  verified: boolean
  latestVersion: string
  status: 'listed' | 'unlisted' | 'suspended'
  artifactDigest: string
  trustLevel: string
  surfaces: MarketplacePackageSurfaces
  versions: string[]
  tenantPolicy: TenantPluginPolicy | null
  revision: number
  updatedAt: string
}

export interface MarketplaceImportInput {
  id?: string
  sourceId?: string
  primaryKind?: MarketplaceKind
  originBadge: MarketplaceOrigin
  displayName?: string
  summary?: string
  description?: string
  brandColor?: string
  connectorId?: string | null
  version?: string
  verified?: boolean
  autoEnableForTenant?: boolean
  files: MarketplaceImportFile[]
}

export interface MarketplacePackageUpdateInput {
  displayName?: string
  summary?: string
  description?: string
  brandColor?: string
  status?: 'listed' | 'unlisted' | 'suspended'
  verified?: boolean
  expectedRevision: number
}

export interface MarketplaceSubmission {
  id: string
  tenantId: string | null
  submitterPersonId: string | null
  submitterName: string
  packageId: string
  displayName: string
  version: string
  primaryKind: MarketplaceKind
  originBadge: MarketplaceOrigin
  targetScope: 'workspace_only' | 'enterprise_market'
  summary: string
  brandColor: string
  connectorId: string | null
  artifactDigest: string
  surfaces: MarketplacePackageSurfaces
  scanReport: MarketplaceScanReport | null
  status: 'pending_review' | 'approved' | 'rejected'
  reviewedBy: string | null
  reviewedAt: string | null
  reviewNote: string | null
  createdAt: string
}

export interface MarketplaceSubmissionInput {
  packageId?: string
  displayName?: string
  version?: string
  primaryKind?: MarketplaceKind
  originBadge: MarketplaceOrigin
  targetScope: 'workspace_only' | 'enterprise_market'
  summary?: string
  brandColor?: string
  connectorId?: string | null
  files: MarketplaceImportFile[]
}

export interface MarketplaceOverview {
  packages: MarketplacePackage[]
  submissions: MarketplaceSubmission[]
  sources: MarketplaceSource[]
}

export type QuotaPeriod = 'daily' | 'monthly' | 'quarterly' | 'total'

export interface QuotaTier {
  id: string
  name: string
  description: string
  period: QuotaPeriod
  tokenLimit: number | null
  creditLimit: number | null
  alertPercent: number
  maxReasoningEffort: string | null
  isDefault: boolean
  isBuiltin: boolean
  sortOrder: number
  revision: number
  updatedAt?: string
}

export interface QuotaTierInput {
  id: string
  name: string
  description?: string
  period: QuotaPeriod
  tokenLimit: number | null
  creditLimit: number | null
  alertPercent: number
  maxReasoningEffort: string | null
  isDefault: boolean
  sortOrder: number
  revision: number
}

export interface QuotaPolicy {
  scopeKey: string
  tenantId: string | null
  defaultTierId: string
  enforceQuota: boolean
  revision: number
}

export interface QuotaPolicyInput {
  tenantId: string | null
  defaultTierId: string
  enforceQuota: boolean
  revision: number
}

export interface UserQuotaAssignment {
  tenantId: string
  subject: string
  displayName: string | null
  handle: string | null
  tierId: string | null
  bonusTokens: number
  bonusCredits: number
  customTokenLimit: number | null
  customCreditLimit: number | null
  suspended: boolean
  note: string | null
  cycleResetAt: string | null
  revision: number
  updatedAt: string
}

export interface UserQuotaInput {
  tenantId: string
  displayName?: string | null
  handle?: string | null
  tierId: string | null
  bonusTokens: number
  bonusCredits: number
  customTokenLimit: number | null
  customCreditLimit: number | null
  suspended: boolean
  note?: string | null
  resetCycle: boolean
  revision: number
}

export interface QuotasOverview {
  policy: QuotaPolicy
  tiers: QuotaTier[]
  assignments: UserQuotaAssignment[]
}

export interface UsageDailyPoint {
  day: string
  tokens: number
  credits: number
  requests: number
  activeUsers?: number
}

export interface UsageModelBreakdown {
  model: string
  requests: number
  tokens: number
  credits: number
}

export interface UsageEffortBreakdown {
  effort: string
  requests: number
  percent: number
}

export interface UsageLeaderboardUser {
  tenantId: string
  subject: string
  displayName: string | null
  handle: string | null
  tierId: string
  tierName: string
  period: QuotaPeriod
  totalTokens: number
  totalCredits: number
  requests: number
  cycleTokens: number
  cycleCredits: number
  tokenLimit: number | null
  creditLimit: number | null
  bonusTokens: number
  bonusCredits: number
  customTokenLimit: number | null
  customCreditLimit: number | null
  tokenUsagePercent: number | null
  creditUsagePercent: number | null
  peakDailyTokens: number
  longestTaskDurationMs: number
  longestStreakDays: number
  currentStreakDays: number
  suspended: boolean
  alertTriggered: boolean
  lastActiveDay: string | null
  quotaRevision: number
}

export interface UsageOverview {
  windowDays: number
  cutoffDay: string
  today: string
  summary: {
    totalTokens: number
    promptTokens: number
    completionTokens: number
    cachedTokens: number
    totalCredits: number
    totalRequests: number
    activeUsers: number
    registeredUsers: number
    peakDailyTokens: number
    peakDay: string | null
    maxTaskDurationMs: number
    fastModePercent: number
    topReasoningEffort: string
    topReasoningPercent: number
  }
  dailySeries: UsageDailyPoint[]
  models: UsageModelBreakdown[]
  efforts: UsageEffortBreakdown[]
  users: UsageLeaderboardUser[]
}

export interface UserUsageProfile {
  subject: string
  tenantId: string | null
  displayName: string | null
  handle: string | null
  year: number
  availableYears: number[]
  today: string
  stats: {
    cumulativeTokens: number
    cumulativeCredits: number
    peakDailyTokens: number
    peakDay: string | null
    longestTaskDurationMs: number
    longestStreakDays: number
    currentStreakDays: number
    totalRequests: number
    fastModeRequests: number
    fastModePercent: number
    topReasoningEffort: string
    topReasoningPercent: number
  }
  quota: {
    tierId: string
    tierName: string
    period: QuotaPeriod
    enforceQuota: boolean
    cycleStartDay: string
    usedTokens: number
    tokenLimit: number | null
    remainingTokens: number | null
    bonusTokens: number
    usedCredits: number
    creditLimit: number | null
    remainingCredits: number | null
    bonusCredits: number
    alertPercent: number
    suspended: boolean
    revision: number
  }
  heatmapDays: UsageDailyPoint[]
  efforts: UsageEffortBreakdown[]
  models: UsageModelBreakdown[]
}

export type DshReleaseChannel = 'stable-rc' | 'canary-rc'
export type DshReleaseStatus = 'active' | 'canary' | 'deprecated'
export type DshSandboxMode = 'embedded_workstation' | 'standalone_container' | 'hybrid'
export type DshPluginCategory = 'core' | 'profile' | 'insights' | 'app' | 'connector'

export interface DshReleaseEntry {
  version: string
  channel: DshReleaseChannel
  status: DshReleaseStatus
  sandboxTemplate: string
  sandboxImage: string
  desktopDownloadUrl: string | null
  desktopSha256: string | null
  releaseNotes: string
  publishedAt: string
}

export interface DshSandboxPolicy {
  mode: DshSandboxMode
  dshPort: number
  desktopVerifyPort: number
  idlePauseMinutes: number
  maxInstances: number
  disableUserPluginInstall: boolean
}

export interface DshPluginPolicyItem {
  id: string
  packageName: string
  displayName: string
  category: DshPluginCategory
  summary: string
  entryPath: string
  preseededInDistribution: boolean
  mandatory: boolean
  defaultEnabled: boolean
  locked: boolean
  defaultConfig: Record<string, string | number | boolean | null> | null
}

export interface DshRuntimeDocument {
  defaultVersion: string
  minCompatibleVersion: string
  canaryVersion: string | null
  canaryTenants: string[]
  canarySubjects: string[]
  releases: DshReleaseEntry[]
  sandbox: DshSandboxPolicy
  plugins: DshPluginPolicyItem[]
}

export interface DshRuntimeView {
  scopeKey: string
  tenantId: string | null
  inheritedFromPlatform: boolean
  revision: number
  updatedAt: string | null
  policy: DshRuntimeDocument
  patchYaml: string
}

export interface DshRuntimePolicyInput extends DshRuntimeDocument {
  tenantId: string | null
  revision: number
}

export interface PlatformModelRole { code: string; permissions: string[]; members: string[] }
export interface PlatformModelRoles { permissions: string[]; roles: PlatformModelRole[] }

export interface OperationsApi {
  platformModelRoles(signal?: AbortSignal): Promise<PlatformModelRoles>
  savePlatformModelRole(role: PlatformModelRole): Promise<void>
  spaces(signal?: AbortSignal): Promise<Items<EnterpriseSpace>>
  createSpace(input: SpaceInput): Promise<EnterpriseSpace>
  organizationDirectory(tenant: string, signal?: AbortSignal): Promise<OrganizationDirectory>
  saveOrganization(tenant: string, input: OrganizationInput, id?: string): Promise<Organization>
  deleteOrganization(tenant: string, id: string): Promise<void>
  savePosition(tenant: string, input: PositionInput, id?: string): Promise<Position>
  deletePosition(tenant: string, id: string): Promise<void>
  createGroup(tenant: string, input: { name: string }): Promise<UserGroup>
  deleteGroup(tenant: string, id: string): Promise<void>
  members(tenant: string, query?: MemberQuery, signal?: AbortSignal): Promise<PageResult<Member>>
  createMember(tenant: string, input: MemberInput): Promise<Member>
  assignMember(tenant: string, id: string, input: Assignment): Promise<void>
  batchMembers(tenant: string, input: MemberBatch): Promise<{ affected: number }>
  rbac(tenant: string, signal?: AbortSignal): Promise<RbacDirectory>
  saveRole(tenant: string, input: RoleInput, id?: string): Promise<Role>
  deleteRole(tenant: string, id: string): Promise<void>
  createRoleBinding(tenant: string, role: string, input: BindingInput): Promise<RoleBinding>
  deleteRoleBinding(tenant: string, role: string, id: string): Promise<void>
  saveIdentity(tenant: string, input: IdentityInput, id?: string): Promise<IdentityBundle>
  deleteIdentity(tenant: string, id: string): Promise<void>
  invitations(tenant: string, signal?: AbortSignal): Promise<InvitationDirectory>
  createInvitations(tenant: string, input: InvitationInput): Promise<Items<Invitation>>
  revokeInvitation(tenant: string, id: string): Promise<void>
  approveApplication(tenant: string, id: string, input: ReviewInput): Promise<{ membershipId: string; status: 'approved' }>
  rejectApplication(tenant: string, id: string, input: Pick<ReviewInput, 'reviewNote'>): Promise<{ status: 'rejected' }>
  auditOverview(tenantId?: string, signal?: AbortSignal): Promise<AuditOverview | null>
  auditLogins(query?: Paging & { tenantId?: string; status?: string }, signal?: AbortSignal): Promise<PageResult<LoginEvent>>
  auditOperations(query?: Paging & { tenantId?: string; category?: string }, signal?: AbortSignal): Promise<PageResult<OperationEvent>>
  notifications(query?: NotificationQuery, signal?: AbortSignal): Promise<Notifications>
  readNotification(id: string): Promise<void>
  readAllNotifications(): Promise<void>
  saveNotificationRules(rules: NotificationRule[]): Promise<void>
  simulateNotification(input?: SimulationInput): Promise<ConsoleNotification>
  agentServices(signal?: AbortSignal): Promise<Items<AgentService>>
  saveAgentService(input: AgentServiceInput, id?: string): Promise<AgentService>
  deleteAgentService(id: string): Promise<void>
  mcpServices(tenantId?: string, signal?: AbortSignal): Promise<Items<McpService>>
  saveMcpService(input: McpServiceInput, id?: string): Promise<McpService>
  deleteMcpService(id: string): Promise<void>
  probeMcpService(id: string, input?: McpProbeInput): Promise<McpProbeResult>
  saveMcpPolicy(id: string, input: McpPolicyInput): Promise<McpService>
  setMcpTenantEnabled(id: string, tenantId: string, input: McpTenantToggleInput): Promise<McpService>
  parseApiMcpDefinition(input: ApiMcpParseInput): Promise<ApiMcpParseResult>
  testApiMcpTool(input: ApiMcpTestCallInput, connectorId?: string): Promise<ApiMcpTestCallResult>
  marketplace(tenantId?: string, signal?: AbortSignal): Promise<MarketplaceOverview>
  scanMarketplacePackage(input: { expectedId?: string; originBadge?: MarketplaceOrigin; files: MarketplaceImportFile[] }): Promise<MarketplaceScanReport>
  importMarketplacePackage(input: MarketplaceImportInput): Promise<MarketplacePackage>
  updateMarketplacePackage(id: string, input: MarketplacePackageUpdateInput): Promise<MarketplacePackage>
  saveTenantPluginPolicy(tenantId: string, packageId: string, input: TenantPluginPolicyInput): Promise<TenantPluginPolicy>
  createMarketplaceSubmission(input: MarketplaceSubmissionInput): Promise<MarketplaceSubmission>
  reviewMarketplaceSubmission(id: string, approve: boolean, reviewNote?: string): Promise<MarketplaceSubmission>
  saveMarketplaceSource(input: MarketplaceSourceInput, id?: string): Promise<MarketplaceSource>
  quotas(tenantId?: string, signal?: AbortSignal): Promise<QuotasOverview>
  saveQuotaTier(input: QuotaTierInput, id?: string): Promise<void>
  deleteQuotaTier(id: string, revision: number): Promise<void>
  saveQuotaPolicy(input: QuotaPolicyInput): Promise<void>
  saveUserQuota(subject: string, input: UserQuotaInput): Promise<void>
  usageOverview(params?: { tenantId?: string; days?: number }, signal?: AbortSignal): Promise<UsageOverview>
  userUsageProfile(subject: string, params?: { tenantId?: string; year?: number }, signal?: AbortSignal): Promise<UserUsageProfile>
  dshRuntime(tenantId?: string, signal?: AbortSignal): Promise<DshRuntimeView>
  saveDshRuntime(input: DshRuntimePolicyInput): Promise<void>
}
