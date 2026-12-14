export interface PageResult<T> { items: T[]; total: number }

export type WeaverAccountMatchRule = 'loginid' | 'workcode' | 'email'
export type WeaverSsoMode = 'oauth2' | 'e9_token'
export type WeaverSubjectField = 'loginid' | 'userid' | 'workcode'

export interface WeaverSyncSummary {
  subcompanies: number
  departments: number
  positions: number
  activeMembers: number
  disabledMembers: number
  skippedOffboarded: number
  preboundIdentities: number
  errorMessage?: string | null
}

export interface WeaverMappedCounts {
  subcompanies: number
  departments: number
  positions: number
  members: number
}

export interface WeaverConnectorConfig {
  tenantId: string
  tenantCode: string
  spaceName: string
  enabled: boolean
  displayName: string
  baseUrl: string
  allowHttp: boolean
  allowedInternalIps: string[]
  directorySyncEnabled: boolean
  syncAppId: string | null
  hasSyncRegistration: boolean
  subcompanyPath: string
  departmentPath: string
  jobTitlePath: string
  userPath: string
  accountMatchRule: WeaverAccountMatchRule
  autoSyncIntervalMinutes: number
  lastSyncedAt: string | null
  lastSyncStatus: string
  lastSyncSummary: WeaverSyncSummary | null
  ssoEnabled: boolean
  ssoMode: WeaverSsoMode
  ssoClientId: string | null
  hasSsoSecret: boolean
  authorizePath: string
  tokenPath: string
  profilePath: string
  subjectField: WeaverSubjectField
  callbackUri: string
  mappedCounts: WeaverMappedCounts
  revision: number
  updatedAt: string | null
}

export interface WeaverConnectorInput {
  revision?: number | null
  enabled: boolean
  displayName?: string | null
  baseUrl?: string | null
  allowHttp: boolean
  allowedInternalIps?: string[] | null
  directorySyncEnabled: boolean
  syncAppId?: string | null
  spk?: string | null
  secrit?: string | null
  clearSyncRegistration?: boolean
  subcompanyPath?: string | null
  departmentPath?: string | null
  jobTitlePath?: string | null
  userPath?: string | null
  accountMatchRule?: WeaverAccountMatchRule | null
  autoSyncIntervalMinutes?: number | null
  ssoEnabled: boolean
  ssoMode?: WeaverSsoMode | null
  ssoClientId?: string | null
  ssoClientSecret?: string | null
  clearSsoSecret?: boolean
  authorizePath?: string | null
  tokenPath?: string | null
  profilePath?: string | null
  subjectField?: WeaverSubjectField | null
}

export interface WeaverRegisterResult {
  ok: boolean
  message: string
  connector: WeaverConnectorConfig
}

export interface WeaverProbeResult {
  ok: boolean
  stage: string
  message: string
  sampleSubcompanyCount?: number | null
}

export interface WeaverSyncResult {
  ok: boolean
  summary: WeaverSyncSummary
  connector: WeaverConnectorConfig
}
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

export type OrgType = 'group' | 'company' | 'sub' | 'dept' | 'agency' | 'office' | 'unit'
export interface OrganizationInput {
  parentId: string | null
  orgType: OrgType
  name: string
  code: string
  sortOrder: number
  description?: string
}
export interface Organization {
  id: string
  parentId: string | null
  orgType: OrgType
  name: string
  code: string
  fullNamePath?: string
  sortOrder: number
  status: string
  depth: number
  leaderMembershipId: string | null
  leaderName: string | null
  dutyPositionId?: string | null
  description?: string
}

export type ConstraintKind = 'mutex' | 'cardinality' | 'prerequisite'
export interface PositionInput {
  organizationId: string
  parentPositionId: string | null
  code: string
  name: string
  isResponsible: boolean
  isDefault: boolean
  isCondition?: boolean
  constraintTypes?: ConstraintKind[]
  mutexPositionIds: string[]
  maxHolders: number | null
  maxPermissions?: number | null
  prerequisitePositionIds: string[]
  sortOrder?: number
  description?: string
}
export interface Position extends PositionInput {
  id: string
  code: string
  organizationName?: string
  fullNamePath?: string
  status: string
  isPrePosition?: boolean
  allowDuty?: boolean
  dutyMembershipId?: string | null
  dutyMemberName?: string | null
}

export interface UserGroupInput {
  name: string
  code?: string
  sortOrder?: number
  description?: string
}
export interface UserGroup {
  id: string
  name: string
  code?: string
  sortOrder?: number
  description?: string
  memberCount: number
}
export interface OrganizationDirectory {
  organizations: Organization[]
  positions: Position[]
  groups: UserGroup[]
}

export interface MemberExtendedProfile {
  gender: 'male' | 'female' | 'secret'
  rank: string
  sortOrder: number
  description: string
  avatar: string
  nation: string
  nativePlace: string
  certificateType: string
  certificateNumber: string
  entryDate: string | null
  education: string
  birthday: string | null
  officePhone: string
  landline: string
  emergencyContact: string
  emergencyPhone: string
  postalAddress: string
  standingId: string | null
  appStandingId: string | null
  handoverFromIds?: string[]
}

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
  gender?: 'male' | 'female' | 'secret'
  sortOrder?: number
  rank?: string
  positionIds?: string[]
  positionFullNames?: string[]
  roleIds?: string[]
  isTenantAdministrator?: boolean
  isDutyUser?: boolean
  standingId?: string | null
  appStandingId?: string | null
  description?: string
}

export interface MemberDetail {
  summary: Member
  profile: MemberExtendedProfile
}

export interface Paging { offset?: number; limit?: number; q?: string }
export interface MemberQuery extends Paging {
  orgId?: string
  positionId?: string
  groupId?: string
  descendants?: boolean
  status?: Member['status'] | ''
  gender?: string
}

export interface MemberInput {
  identifier?: string
  account?: string
  displayName: string
  initialPassword?: string
  organizationId?: string
  positionId?: string
  positionIds?: string[]
  roleIds?: string[]
  groupIds?: string[]
  email?: string
  phone?: string
  gender?: string
  rank?: string
  sortOrder?: number
  status?: Member['status']
  description?: string
  avatar?: string
  nation?: string
  nativePlace?: string
  certificateType?: string
  certificateNumber?: string
  entryDate?: string
  education?: string
  birthday?: string
  officePhone?: string
  landline?: string
  emergencyContact?: string
  emergencyPhone?: string
  postalAddress?: string
}

export interface UpdateMemberInput extends Omit<MemberInput, 'identifier' | 'account' | 'initialPassword'> {
  primaryOrgId?: string | null
  primaryPositionId?: string | null
  standingId?: string | null
  appStandingId?: string | null
}

export interface Assignment {
  primaryOrgId?: string | null
  primaryPositionId?: string | null
  isLeader?: boolean
  groupIds?: string[]
  secondaryRelations?: { organizationId: string; positionId: string | null }[]
  positionIds?: string[]
}

export interface MemberBatch {
  action: 'enable' | 'disable' | 'lock' | 'unlock' | 'assign_position' | 'bind_node' | 'unbind_node' | 'remove'
  membershipIds: string[]
  organizationId?: string
  positionId?: string
  positionIds?: string[]
  reason?: string
}

export interface SocialBindingItem {
  connectorId: string
  name: string
  description: string
  bound: boolean
  bindingId: string | null
  subject: string | null
  boundAt: string | null
}

export interface HandoverItemNode { id: string; name: string }
export interface HandoverCandidate { membershipId: string; account: string; displayName: string }
export interface HandoverRecord {
  id: string
  fromMembershipId: string
  fromName: string
  toMembershipId: string
  toName: string
  appToMembershipId: string | null
  appToName: string | null
  flowIds: string[]
  taskIds: string[]
  appIds: string[]
  createdAt: string
}
export interface HandoverPreview {
  transferMemberId: string
  transferName: string
  transferAccount: string
  isAppShow: boolean
  flows: HandoverItemNode[]
  tasks: HandoverItemNode[]
  apps: HandoverItemNode[]
  samePositionCandidates: HandoverCandidate[]
  developerCandidates: HandoverCandidate[]
  history: HandoverRecord[]
}
export interface HandoverInput {
  handoverMemberId: string
  appHandoverMemberId?: string | null
  flowIds?: string[]
  taskIds?: string[]
  appIds?: string[]
}

export type RoleCategory = 'user' | 'org' | 'position'
export type DataScope = 'all' | 'company' | 'dept_and_sub' | 'dept' | 'self'
export interface BindingInput { targetType: 'member' | 'org' | 'position'; targetId: string; targetName: string }
export interface RoleBinding { id: string; targetType: 'member' | 'org' | 'position'; targetId: string; targetName: string }

export interface RoleInput {
  code: string
  name: string
  category: RoleCategory
  dataScope: DataScope
  menuIds: string[]
  actionCodes: string[]
  description?: string
  sortOrder?: number
  isCondition?: boolean
  constraintTypes?: ConstraintKind[]
  mutexRoleIds?: string[]
  maxUsers?: number | null
  maxPermissions?: number | null
  prerequisiteRoleIds?: string[]
}
export interface Role {
  id: string
  code: string
  name: string
  category: RoleCategory
  dataScope: DataScope
  menuIds: string[]
  actionCodes: string[]
  description?: string
  sortOrder?: number
  isSystem: boolean
  isCondition?: boolean
  constraintTypes?: ConstraintKind[]
  mutexRoleIds?: string[]
  maxUsers?: number | null
  maxPermissions?: number | null
  prerequisiteRoleIds?: string[]
  isPreRole?: boolean
  bindings: RoleBinding[]
}

export interface IdentityInput {
  code: string
  name: string
  description: string
  roleIds: string[]
  positionIds: string[]
  sortOrder?: number
}
export interface IdentityBundle {
  id: string
  code: string
  name: string
  description: string
  roleIds: string[]
  positionIds: string[]
  sortOrder?: number
  isSystem?: boolean
  lockedRoleIds?: string[]
}

export interface ActionItemInput {
  name: string
  code: string
  description?: string
  sortOrder?: number
}
export interface ActionItem extends ActionItemInput {
  id: string
  description: string
  sortOrder: number
  isSystem: boolean
}

export interface MenuButtonInput {
  name: string
  code: string
  sortOrder?: number
  enabled?: boolean
  description?: string
}
export interface MenuButton {
  id: string
  name: string
  code: string
  sortOrder: number
  enabled: boolean
  isMain: boolean
  description: string
}

export interface MenuFieldInput {
  name: string
  code: string
  bindTable?: string
  fieldRule?: 0 | 1 | 2
  childTableKey?: string | null
  fieldType?: string
  sortOrder?: number
  enabled?: boolean
  description?: string
}
export interface MenuField {
  id: string
  name: string
  code: string
  bindTable: string
  fieldRule: 0 | 1 | 2
  childTableKey: string | null
  fieldType: string
  sortOrder: number
  enabled: boolean
  isMain: boolean
  description: string
}

export interface DataConditionRow {
  field: string
  fieldName: string
  fieldType: string
  symbol: string
  valueType: 'custom' | 'systemVar'
  value: string
}
export interface DataConditionGroup {
  logic: 'and' | 'or'
  conditions: DataConditionRow[]
}
export interface MenuDataSchemeInput {
  code: string
  name: string
  allData?: boolean
  matchLogic: 'and' | 'or'
  groups: DataConditionGroup[]
}
export interface MenuDataScheme {
  id: string
  code: string
  name: string
  allData: boolean
  matchLogic: 'and' | 'or'
  groups: DataConditionGroup[]
  conditionText: string
  isMain: boolean
}

export interface MenuItemInput {
  parentId?: string | null
  systemScope?: 'system' | 'app'
  appCode?: string
  appName?: string
  category?: 'Web' | 'App'
  name: string
  code: string
  icon?: string
  iconColor?: string
  type: number
  urlAddress?: string
  pageAddress?: string
  linkTarget?: '_self' | '_blank'
  moduleRef?: string | null
  sortOrder?: number
  enabled?: boolean
  hidden?: boolean
  description?: string
}
export interface MenuItem {
  id: string
  parentId: string | null
  systemScope: 'system' | 'app'
  appCode: string
  appName: string
  category: 'Web' | 'App'
  name: string
  code: string
  icon: string
  iconColor: string
  type: number
  urlAddress: string
  pageAddress: string
  linkTarget: '_self' | '_blank'
  moduleRef: string | null
  sortOrder: number
  enabled: boolean
  hidden: boolean
  isMain: boolean
  description: string
  buttons: MenuButton[]
  columns: MenuField[]
  forms: MenuField[]
  dataSchemes: MenuDataScheme[]
}

export type ApplicationKind = 'console' | 'client' | 'official' | 'external' | 'lowcode'
export type ApplicationAccessPolicy = 'admin_only' | 'all_members_default' | 'role_granted'

export interface AppCenterInput {
  code?: string
  name: string
  kind?: ApplicationKind
  icon?: string
  oidcClientId?: string | null
  entryUrl?: string | null
  accessPolicy?: ApplicationAccessPolicy
  enabled?: boolean
  sortOrder?: number
  description?: string
  tags?: string[]
  pinned?: boolean
  deliveryMode?: ApplicationDeliveryMode
  openMode?: ApplicationOpenMode
  remoteEntry?: string | null
}

export type ApplicationDeliveryMode = 'builtin_plugin' | 'remote_plugin' | 'external_sso'
export type ApplicationOpenMode = 'embed_menu' | 'new_tab'

export interface AuthorizedAppMenu {
  id: string
  parentId: string | null
  code: string
  name: string
  icon: string
  type: number
  urlAddress?: string
  sortOrder: number
  hidden?: boolean
}

export interface AppPermissionsSnapshot {
  appCode: string
  subject: string
  account: string
  displayName: string
  tenantId: string | null
  tenantName: string | null
  membershipId: string | null
  identityRevision: number
  isAdministrator: boolean
  menus: string[]
  buttons: string[]
}
export interface AppCenterItem {
  code: string
  name: string
  kind: ApplicationKind
  icon: string
  oidcClientId: string | null
  entryUrl: string | null
  accessPolicy: ApplicationAccessPolicy
  enabled: boolean
  isBuiltin: boolean
  operatorControlled?: boolean
  sortOrder: number
  description: string
  tags?: string[]
  pinned?: boolean
  deliveryMode?: ApplicationDeliveryMode
  openMode?: ApplicationOpenMode
  remoteEntry?: string | null
  systemScope?: 'system' | 'app'
  menuCount?: number
  totalNodeCount?: number
  buttonCount?: number
}

export interface AuthorizedClientApp {
  code: string
  name: string
  kind: ApplicationKind
  icon: string
  entryUrl: string | null
  description: string
  enabled?: boolean
  deliveryMode?: ApplicationDeliveryMode
  openMode?: ApplicationOpenMode
  remoteEntry?: string | null
  menus?: AuthorizedAppMenu[]
  buttons?: string[]
}

export interface ConsoleAccessStatus {
  subject?: string
  identityRevision?: number
  allowed: boolean
  hasConsoleMenus?: boolean
  isPlatform: boolean
  isAdministrator: boolean
  workspaceName?: string | null
  consoleMenuIds: string[]
  authorizedApps: AuthorizedClientApp[]
}

export interface GrantSet {
  menuIds: string[]
  buttonIds: string[]
  columnIds: string[]
  formIds: string[]
  dataSchemeIds: string[]
  agentServiceIds: string[]
  appCodes?: string[]
}

export type AuthorizeSubjectType = 'org' | 'position' | 'role' | 'permissionGroup'
export interface SubjectAuthorizeOverview {
  subjectType: AuthorizeSubjectType
  subjectId: string
  grant: GrantSet
  ceiling: GrantSet
  maxPermissions: number | null
  applications?: AppCenterItem[]
  menus: MenuItem[]
  agentServices: AgentService[]
}
export interface SubjectAuthorizeSaveResult {
  subjectType: AuthorizeSubjectType
  subjectId: string
  grant: GrantSet
  truncated: boolean
  maxPermissions: number | null
  message: string
}

export interface PermissionGroupTarget {
  targetType: 'org' | 'position' | 'role'
  targetId: string
  targetName: string
}
export interface PermissionGroupInput {
  name: string
  code?: string
  sortOrder?: number
  description?: string
}
export interface PermissionGroup {
  id: string
  name: string
  code: string
  sortOrder: number
  description: string
  createdAt: string
  members: PermissionGroupTarget[]
}

export interface RbacDirectory {
  applications?: AppCenterItem[]
  roles: Role[]
  identities: IdentityBundle[]
  actions?: ActionItem[]
  permissionGroups?: PermissionGroup[]
}

export interface PermissionScopeNode {
  id: string
  scopeType: 'all' | 'group' | 'identity' | 'position' | 'role'
  scopeId?: string | null
  label: string
  tags: string[]
  children: PermissionScopeNode[]
}
export interface DataScopePlanView {
  menuId: string
  menuName: string
  allData: boolean
  expression: string
}
export interface MemberPermissionsOverview {
  membershipId: string
  displayName: string
  isAdministrator: boolean
  standingEnabled: boolean
  scopes: PermissionScopeNode[]
  effective: GrantSet
  menus: MenuItem[]
  agentServices: AgentService[]
  dataScopePlans: DataScopePlanView[]
}

export type ImportEntityType = 'organize' | 'position' | 'user'
export interface ImportPreviewResult {
  type: ImportEntityType
  total: number
  items: { index: number; fields: Record<string, string> }[]
}
export interface ImportFailureRow {
  rowIndex: number
  fields: Record<string, string>
  errorsInfo: string
}
export interface ImportCommitResult {
  resultType: 0 | 1
  successCount: number
  failCount: number
  failures: ImportFailureRow[]
}
export interface ExportDataResult {
  type: ImportEntityType
  rows: Record<string, string>[]
}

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
  inviteCode?: string | null
  requireApproval?: boolean
  createdBy?: string | null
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
  createdBy?: string | null
}
export interface GlobalInvitationSettings {
  enabled: boolean
  allowAllMembers: boolean
  nonAdminScope: 'own_dept' | 'specified'
  specifiedOrgIds?: string[]
  nonAdminExpiresDays: number
  nonAdminRequireApproval: boolean
}
export interface DepartmentInvitationSettings {
  organizationId: string
  enabled: boolean
  expiresDays: number
  requireApproval: boolean
  activeInvitationId?: string | null
  inviteUrl?: string | null
  inviteCode?: string | null
  expiresAt?: string | null
  updatedAt?: string | null
}
export interface InvitationDirectory {
  invitations: Invitation[]
  applications: JoinApplication[]
  globalSettings?: GlobalInvitationSettings
  departmentSettings?: DepartmentInvitationSettings[]
}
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
  authMode?: McpAuthMode | 'auto'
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
  rawInput?: string | null
  brandColor?: string | null
  category?: string | null
  tags?: string[]
  publisher?: string | null
  deliveryMode?: 'mandatory_push' | 'catalog_optional'
  scopeMode?: 'all_members' | 'scoped'
  allowedOrgIds?: string[]
  includeSubOrgs?: boolean
  allowedRoleIds?: string[]
}

export interface McpDiscoverInput {
  rawInput: string
  allowedInternalIps?: string[]
}

export interface McpDiscoverResult {
  suggestedId: string
  suggestedName: string
  suggestedSummary: string
  suggestedBrandColor: string
  suggestedCategory: string
  suggestedTags: string[]
  suggestedPublisher: string
  installKind: McpInstallKind
  resourceUrl: string
  normalizedMcpServersJson: string
  hasEmbeddedSecret: boolean
  recommendedAuthMode: McpAuthMode
  oauthSupported: boolean
  dynamicRegistrationSupported: boolean
  manualClientIdRequired: boolean
  discoveredIssuer: string | null
  discoveredScopes: string[]
  callbackPath: string
  callbackUrl: string
  reachabilityStatus: string
  statusMessage: string
  toolsPreview: McpToolPolicy[]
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
  sourceType: MarketplaceOrigin | string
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
  sourceType: MarketplaceOrigin | string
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
  category?: string
  tags?: string[]
  publisher?: string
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
  category?: string
  tags?: string[]
  publisher?: string
  connectorAuthMode?: McpAuthMode | 'auto'
  connectorSecret?: string | null
  allowedInternalIps?: string[]
  deliveryMode?: 'mandatory_push' | 'catalog_optional'
  scopeMode?: 'all_members' | 'scoped'
  allowedOrgIds?: string[]
  includeSubOrgs?: boolean
  allowedRoleIds?: string[]
}

export interface MarketplacePackageUpdateInput {
  displayName?: string
  summary?: string
  description?: string
  brandColor?: string
  status?: 'listed' | 'unlisted' | 'suspended'
  verified?: boolean
  expectedRevision: number
  category?: string
  tags?: string[]
  publisher?: string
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
  category?: string
  tags?: string[]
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
  category?: string
  tags?: string[]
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

export type DshTelemetryPrivacyLevel = 'L1' | 'L2' | 'L3' | 'disabled'

export interface DshRuntimeDocument {
  defaultVersion: string
  minCompatibleVersion: string
  canaryVersion: string | null
  canaryTenants: string[]
  canarySubjects: string[]
  releases: DshReleaseEntry[]
  sandbox: DshSandboxPolicy
  plugins: DshPluginPolicyItem[]
  telemetryPrivacyLevel?: DshTelemetryPrivacyLevel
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

export interface DataReportsMemberRow {
  tenantId: string
  subject: string
  displayName: string | null
  handle: string | null
  tierId: string
  tierName: string
  activated: boolean
  activeInWindow: boolean
  firstActiveDay: string | null
  lastActiveDay: string | null
  activeDays: number
  activeMinutes: number
  avgDailyMinutes: number
  sessionsCount: number
  turnsCount: number
  stepsCount: number
  toolCallsCount: number
  pluginCallsCount: number
  mcpCallsCount: number
  skillLoadsCount: number
  subagentsSpawned: number
  filesWritten: number
  commandsRun: number
  requests: number
  totalTokens: number
  cachedTokens: number
  totalCredits: number
  usedCycleCredits?: number
  cycleCreditLimit?: number | null
  dailySparkline?: number[]
  dshVersion: string
  runtimeHost: string
  enabledPluginsCount: number
  enabledPlugins: string[]
}

export interface DataReportsPluginRow {
  id: string
  packageName: string
  displayName: string
  category: string
  preseeded: boolean
  defaultEnabled: boolean
  mandatory: boolean
  enabledUsers: number
  coveragePercent: number
  activeUsers: number
  callCount: number
  avgDurationMs: number
  p95DurationMs: number
  errorCount: number
  errorRatePercent: number
  avgSchemaTokens: number
  dailySparkline?: number[]
}

export interface DataReportsSourceRow {
  id: string
  toolNames: string[]
  activeUsers: number
  callCount: number
  avgDurationMs: number
  p50DurationMs: number
  p95DurationMs: number
  errorCount: number
  errorRatePercent: number
  avgSchemaTokens: number
  topErrorCode: string | null
}

export interface DataReportsTopSession {
  sessionId: string
  parentSessionId: string | null
  subject: string
  displayName: string | null
  title: string
  runMode: string
  runtimeHost: string
  dshVersion: string
  turns: number
  steps: number
  toolCalls: number
  totalTokens: number
  totalCredits: number
  durationMs: number
  lastActiveAt: string
}

export interface DataReportsDailyPoint {
  day: string
  activeUsers: number
  activeMinutes: number
  sessions: number
  turns: number
  toolCalls: number
  pluginCalls: number
  mcpCalls: number
  skillLoads: number
  tokens: number
  credits: number
}

export interface DataReportsOverview {
  asOf: string
  fromDay: string
  toDay: string
  windowDays: number
  filterOptions: {
    dshVersions: string[]
    runtimeHosts: string[]
    tiers: { id: string; name: string }[]
  }
  employeeMetrics: {
    registeredUsers: number
    activatedUsers: number
    activationRatePercent: number
    activeUsers: number
    activeRatePercent: number
    dau: number
    wau: number
    mau: number
    avgDailyActiveMinutes: number
    retention7dPercent: number
  }
  conversationMetrics: {
    chatActiveUsers: number
    taskInitiators: number
    sessionsCount: number
    turnsCount: number
    stepsCount: number
    avgTurnsPerUser: number
    fleetSessionsCount: number
    subagentsSpawned: number
    runModes: { mode: string; sessions: number; tokens: number }[]
    topSessions: DataReportsTopSession[]
  }
  pluginMetrics: {
    pluginActiveUsers: number
    distinctEnabledPlugins: number
    totalPluginCalls: number
    avgPluginCallsPerUser: number
    successRatePercent: number
    plugins: DataReportsPluginRow[]
  }
  mcpAndSkillMetrics: {
    mcpActiveUsers: number
    activeMcpServers: number
    mcpCallCount: number
    skillActiveUsers: number
    distinctSkillsExplored: number
    totalSkillLoads: number
    avgSkillsPerUser: number
    mcpServers: DataReportsSourceRow[]
    skills: DataReportsSourceRow[]
    builtinTools: DataReportsSourceRow[]
  }
  workspaceAndSandboxMetrics: {
    activeWorkspacesCount: number
    sandboxActiveUsers: number
    sandboxSessionsCount: number
    desktopSessionsCount: number
    sandboxContainerMinutes?: number
    desktopActiveMinutes?: number
    filesRead: number
    filesWritten: number
    linesAdded: number
    linesRemoved: number
    commandsRun: number
    commandsSucceeded: number
    commandSuccessRatePercent: number
    scheduledJobsRun: number
    topPrograms: { program: string; count: number }[]
  }
  members: DataReportsMemberRow[]
  dailyTrend: DataReportsDailyPoint[]
}

export interface DataReportsQuery {
  tenantId?: string
  days?: number
  from?: string
  to?: string
  dshVersion?: string
  runtimeHost?: string
  tierId?: string
  subjects?: string
}

export interface ContextCompositionCategory {
  key: string
  label: string
  tokens: number
  percent: number
}

export type AnalyticsGranularity = 'auto' | '1d' | '1h' | '1m'

export interface AiUsageTimeBucket {
  bucket: string
  label: string
  requests: number
  succeededRequests: number
  failedRequests: number
  rateLimitedRequests: number
  tokens: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  uncachedInputTokens: number
  reasoningTokens: number
  credits: number
  avgTtftMs: number
  p95TtftMs: number
  tokensPerSec: number
  peakTpm: number
  tpmUtilizationPercent: number
  activeUsers: number
  byModel?: { key: string; requests: number; tokens: number; credits: number }[]
  byHost?: { key: string; requests: number; tokens: number; credits: number }[]
  byStatus?: { key: string; count: number }[]
}

export interface PromptCachingDiagnostic {
  code: string
  severity: 'good' | 'info' | 'warn'
  affectedCount: number
  title: string
  detail: string
  recommendation: string
}

export interface PromptCachingOverview {
  cacheHitPercent: number
  readsPerWrite: number
  inputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  uncachedInputTokens: number
  estimatedSavedCredits: number
  byModel: {
    model: string
    upstreamId: string
    inputTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
    uncachedTokens: number
    hitPercent: number
    readsPerWrite: number
    savedCredits: number
  }[]
  diagnostics: PromptCachingDiagnostic[]
}

export interface RateLimitsOverview {
  configuredTpm: number
  recentTpm: number
  recentUtilizationPercent: number
  peakTpm: number
  peakUtilizationPercent: number
  minutesAtLimit: number
  totalThrottledRequests: number
  reasons: { reason: string; label: string; count: number; percent: number }[]
  byModel: {
    model: string
    configuredTpm: number
    hasExplicitLimit: boolean
    peakTpm: number
    peakPercent: number
    throttledRequests: number
    totalRequests: number
  }[]
  topThrottledEntities: {
    kind: 'user' | 'model' | string
    id: string
    label: string
    count: number
    percent: number
  }[]
}

export interface CompactionAnalyticsOverview {
  totalCompactions: number
  affectedSessions: number
  totalSessions: number
  affectedSessionPercent: number
  avgFirstCompactionTurn: number
  estimatedPrunedTokens: number
  prunedReasoningTokens: number
  reasons: { reason: string; label: string; count: number; percent: number }[]
  sessions: {
    sessionId: string
    tenantId: string
    subject: string
    displayName: string | null
    title: string
    runtimeHost: string
    turns: number
    compactions: number
    firstCompactionTurn: number
    estimatedPrunedTokens: number
    totalTokens: number
    totalCredits: number
    lastActiveAt: string
  }[]
}

export interface ApiErrorsOverview {
  totalErrors: number
  errorRatePercent: number
  byStatusCode: { httpStatus: number; category: string; count: number; percent: number }[]
  topContributors: { kind: string; id: string; label: string; count: number; percent: number; primaryStatus: number }[]
  recentErrors: {
    id: string
    requestId: string
    occurredAt: string
    httpStatus: number
    category: string
    errorCode: string | null
    finishReason: string
    logicalModel: string
    upstreamId: string
    subject: string
    displayName: string | null
    sessionId: string | null
  }[]
}

export interface ServiceHealthOverview {
  availabilityPercent: number
  server5xxCount: number
  client4xxCount: number
  rateLimited429Count: number
  avgRequestsPerMinute: number
  upstreams: {
    upstreamId: string
    label: string
    provider: string
    probeHealth: string
    requests: number
    availabilityPercent: number
    error5xxCount: number
    rateLimitedCount: number
    avgTtftMs: number
    p95TtftMs: number
    tokensPerSec: number
    cacheHitPercent: number
  }[]
}

export interface AgentAndSandboxSplit {
  agentRequests: number
  directApiRequests: number
  subagentRequests: number
  toolBearingRequests: number
  sandboxRequests: number
  desktopRequests: number
  sandboxContainerMinutes: number
}

export interface AiUsageAnalyticsOverview {
  asOf: string
  fromDay: string
  toDay: string
  windowDays: number
  effectiveGranularity?: '1d' | '1h' | '1m'
  filterOptions?: {
    models: string[]
    upstreams: string[]
    dshVersions: string[]
    runtimeHosts: string[]
    httpStatuses: number[]
  }
  summary: {
    totalTokens: number
    inputTokens: number
    outputTokens: number
    reasoningTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
    uncachedInputTokens?: number
    cacheHitPercent: number
    cacheReadsPerWrite?: number
    estimatedSavedCredits: number
    totalCredits: number
    grantedPoolCredits: number
    totalRequests: number
    succeededRequests: number
    rateLimitedRequests: number
    failedRequests: number
    cancelledRequests: number
    successRatePercent: number
    availabilityPercent?: number
    peakTpmUtilizationPercent?: number
    minutesAtRateLimit?: number
    avgTtftMs: number
    p50TtftMs: number
    p95TtftMs: number
    avgDecodeTokensPerSec: number
    totalLlmMs: number
    totalToolMs: number
    activeSessions: number
    compactedSessions?: number
    sandboxContainerMinutes?: number
    activeUsers: number
  }
  contextComposition: {
    system: number
    tools: number
    user: number
    inject: number
    skill: number
    toolCallResult: number
    reasoning: number
    answer: number
    total: number
    categories: ContextCompositionCategory[]
  }
  timingBreakdown: {
    ttftMs: number
    decodeMs: number
    toolMs: number
    totalMs: number
  }
  promptCaching?: PromptCachingOverview
  rateLimits?: RateLimitsOverview
  compactionAnalytics?: CompactionAnalyticsOverview
  apiErrors?: ApiErrorsOverview
  serviceHealth?: ServiceHealthOverview
  agentAndSandboxSplit?: AgentAndSandboxSplit
  timeSeries?: AiUsageTimeBucket[]
  dailySeries: {
    day: string
    requests: number
    tokens: number
    inputTokens: number
    outputTokens: number
    cachedTokens: number
    reasoningTokens: number
    credits: number
    avgTtftMs: number
    activeUsers: number
  }[]
  models: {
    model: string
    upstreamId: string
    requests: number
    tokens: number
    inputTokens: number
    outputTokens: number
    cachedTokens: number
    cacheHitPercent: number
    reasoningTokens: number
    credits: number
    avgTtftMs: number
    p95TtftMs: number
    tokensPerSec: number
    errorRatePercent: number
  }[]
  efforts: { effort: string; requests: number; percent: number; tokens: number; credits: number }[]
  runModes: { mode: string; requests: number; tokens: number; credits: number }[]
  users: {
    tenantId: string
    subject: string
    displayName: string | null
    handle: string | null
    tierId: string
    tierName: string
    requests: number
    rateLimitedRequests?: number
    failedRequests?: number
    sessions: number
    turns: number
    toolCalls: number
    totalTokens: number
    inputTokens: number
    outputTokens: number
    cachedTokens: number
    cacheHitPercent: number
    cacheReadsPerWrite?: number
    reasoningTokens: number
    totalCredits: number
    usedCycleCredits?: number
    cycleCreditLimit?: number | null
    cycleUtilizationPercent?: number
    dailySparkline?: number[]
    avgTtftMs: number
    dshVersion: string
    runtimeHost: string
    lastActiveAt: string | null
  }[]
}

export interface AiUsageAnalyticsQuery {
  tenantId?: string
  subject?: string
  days?: number
  from?: string
  to?: string
  model?: string
  dshVersion?: string
  runtimeHost?: string
  granularity?: AnalyticsGranularity
  upstreamId?: string
  httpStatus?: number
}

export interface CreditsLedgerItem {
  id: string
  entryKind: 'tier_grant' | 'bonus_grant' | 'manual_adjust' | 'session_consume' | 'cycle_reset' | string
  sessionId: string | null
  title: string
  subtitle: string | null
  deltaCredits: number
  deltaTokens: number
  requests: number
  turns: number
  toolCalls: number
  primaryModel: string | null
  cacheHitPercent: number
  occurredAt: string
}

export interface CreditsLedgerResponse {
  today: string
  windowDays: number
  balance: {
    subject: string
    displayName: string | null
    handle: string | null
    tierId: string
    tierName: string
    period: QuotaPeriod
    cycleStartDay: string
    creditLimit: number | null
    baseCreditLimit: number | null
    bonusCredits: number
    usedCycleCredits: number
    remainingCycleCredits: number | null
    cumulativeGrantedCredits: number
    cumulativeConsumedCredits: number
  }
  days: {
    day: string
    netDeltaCredits: number
    items: CreditsLedgerItem[]
  }[]
}

export interface AiCallLogItem {
  id: string
  requestId: string
  occurredAt: string
  day: string
  tenantId: string
  subject: string
  displayName: string | null
  handle: string | null
  sessionId: string | null
  sessionTitle: string | null
  parentSessionId: string | null
  turnNumber: number
  stepNumber: number
  agentRole: string
  runMode: string
  runtimeHost: string
  dshVersion: string
  logicalModel: string
  upstreamId: string
  servedModel: string
  streaming: boolean
  reasoningEffort: string
  fastMode: boolean
  toolsCount: number
  promptTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  reasoningTokens: number
  completionTokens: number
  totalTokens: number
  cacheHitPercent: number
  credits: number
  ttftMs: number
  decodeMs: number
  durationMs: number
  tokensPerSec: number
  retryCount: number
  httpStatus: number
  finishReason: string
  errorCode: string | null
}

export interface AiCallLogQuery {
  tenantId?: string
  subject?: string
  sessionId?: string
  model?: string
  upstreamId?: string
  effort?: string
  agentRole?: string
  runtimeHost?: string
  status?: string
  httpStatus?: number
  minTtftMs?: number
  days?: number
  from?: string
  to?: string
  q?: string
  offset?: number
  limit?: number
}

export interface SessionTrajectoryRecord {
  index: number
  turn: number
  step: number
  kind: 'system' | 'user' | 'context' | 'compacted' | 'message' | 'tool' | 'subtool' | string
  model?: string | null
  upstreamId?: string | null
  toolName?: string | null
  sourceKind?: string | null
  sourceId?: string | null
  callId?: string | null
  startedAtMs?: number | null
  durationMs?: number | null
  ttftMs?: number | null
  decodeMs?: number | null
  inputTokens?: number | null
  cacheReadTokens?: number | null
  cacheWriteTokens?: number | null
  reasoningTokens?: number | null
  outputTokens?: number | null
  credits?: number | null
  isError: boolean
  errorCode?: string | null
  summaryText?: string | null
}

export interface SessionTrajectoryDetail {
  session: {
    sessionId: string
    parentSessionId: string | null
    tenantId: string
    subject: string
    displayName: string | null
    title: string
    cwd: string | null
    runMode: string
    runtimeHost: string
    dshVersion: string
    privacyLevel: DshTelemetryPrivacyLevel
    turns: number
    steps: number
    toolCalls: number
    skillLoads: number
    compactions: number
    llmMs: number
    toolMs: number
    ttftMs: number
    decodeMs: number
    totalTokens: number
    cachedTokens: number
    cacheHitPercent: number
    totalCredits: number
    startedAt: string
    lastActiveAt: string
  }
  composition: {
    system: number
    tools: number
    user: number
    inject: number
    skill: number
    toolCallResult: number
    reasoning: number
    answer: number
    windowLimit: number
  } | null
  records: SessionTrajectoryRecord[]
  contextTimeline: {
    turn: number
    step: number
    promptTokens: number
    outputTokens: number
    deltaTokens: number
    milestones: string[]
  }[]
  fleet: {
    sessionId: string
    parentSessionId: string | null
    title: string
    role: 'root' | 'parent' | 'current' | 'subagent' | string
    turns: number
    steps: number
    toolCalls: number
    totalTokens: number
    totalCredits: number
    durationMs: number
    lastActiveAt: string
  }[]
  workspaceActivity: {
    filesRead: number
    filesWritten: number
    linesAdded: number
    linesRemoved: number
    commandsRun: number
    commandsFailed: number
    files: { path: string; reads: number; writes: number; searches: number; addedLines: number; removedLines: number }[]
    commands: { program: string; command: string; durationMs: number; ok: boolean }[]
  }
}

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
  setDutyPosition(tenant: string, positionId: string): Promise<void>
  setPositionDutyUser(tenant: string, positionId: string, membershipId: string | null): Promise<void>
  createGroup(tenant: string, input: UserGroupInput): Promise<UserGroup>
  saveGroup(tenant: string, input: UserGroupInput, id?: string): Promise<UserGroup>
  deleteGroup(tenant: string, id: string): Promise<void>
  addGroupMembers(tenant: string, groupId: string, membershipIds: string[]): Promise<{ affected: number }>
  removeGroupMembers(tenant: string, groupId: string, membershipIds: string[]): Promise<{ affected: number }>
  members(tenant: string, query?: MemberQuery, signal?: AbortSignal): Promise<PageResult<Member>>
  createMember(tenant: string, input: MemberInput): Promise<Member>
  memberDetail(tenant: string, id: string, signal?: AbortSignal): Promise<MemberDetail>
  updateMember(tenant: string, id: string, input: UpdateMemberInput): Promise<MemberDetail>
  deleteMember(tenant: string, id: string): Promise<void>
  assignMember(tenant: string, id: string, input: Assignment): Promise<void>
  batchMembers(tenant: string, input: MemberBatch): Promise<{ affected: number }>
  resetMemberPassword(tenant: string, id: string, input: { newPassword: string; confirmPassword: string }): Promise<void>
  unlockMember(tenant: string, id: string): Promise<void>
  memberSocials(tenant: string, id: string, signal?: AbortSignal): Promise<Items<SocialBindingItem>>
  unbindMemberSocial(tenant: string, id: string, bindingId: string): Promise<void>
  handoverPreview(tenant: string, id: string, signal?: AbortSignal): Promise<HandoverPreview>
  executeHandover(tenant: string, id: string, input: HandoverInput): Promise<HandoverRecord>
  memberPermissions(tenant: string, id: string, query?: { scopeType?: string; scopeId?: string }, signal?: AbortSignal): Promise<MemberPermissionsOverview>
  previewImport(tenant: string, type: ImportEntityType, rows: Record<string, string>[]): Promise<ImportPreviewResult>
  commitImport(tenant: string, type: ImportEntityType, rows: Record<string, string>[]): Promise<ImportCommitResult>
  exportData(tenant: string, type: ImportEntityType, query?: { fields?: string; offset?: number; limit?: number }): Promise<ExportDataResult>
  weaverConnector(tenant: string, signal?: AbortSignal): Promise<WeaverConnectorConfig>
  saveWeaverConnector(tenant: string, input: WeaverConnectorInput): Promise<WeaverConnectorConfig>
  registerWeaverConnector(tenant: string): Promise<WeaverRegisterResult>
  probeWeaverConnector(tenant: string): Promise<WeaverProbeResult>
  syncWeaverDirectory(tenant: string): Promise<WeaverSyncResult>
  rbac(tenant: string, signal?: AbortSignal): Promise<RbacDirectory>
  saveRole(tenant: string, input: RoleInput, id?: string): Promise<Role>
  deleteRole(tenant: string, id: string): Promise<void>
  createRoleBinding(tenant: string, role: string, input: BindingInput): Promise<RoleBinding>
  batchRoleBindings(tenant: string, role: string, input: { targetType: 'member' | 'org' | 'position'; targetIds: string[] }): Promise<Items<RoleBinding>>
  removeRoleBindings(tenant: string, role: string, input: { bindingIds?: string[]; targetIds?: string[]; targetType?: string }): Promise<{ removed: number }>
  deleteRoleBinding(tenant: string, role: string, id: string): Promise<void>
  saveIdentity(tenant: string, input: IdentityInput, id?: string): Promise<IdentityBundle>
  deleteIdentity(tenant: string, id: string): Promise<void>
  addIdentityObjects(tenant: string, id: string, input: { objectType: 'role' | 'position'; ids: string[] }): Promise<IdentityBundle>
  removeIdentityObjects(tenant: string, id: string, input: { objectType: 'role' | 'position'; ids: string[] }): Promise<IdentityBundle>
  subjectAuthorize(tenant: string, subjectType: AuthorizeSubjectType, subjectId: string, signal?: AbortSignal): Promise<SubjectAuthorizeOverview>
  saveSubjectAuthorize(tenant: string, subjectType: AuthorizeSubjectType, subjectId: string, input: Partial<GrantSet>): Promise<SubjectAuthorizeSaveResult>
  permissionGroups(tenant: string, q?: string, signal?: AbortSignal): Promise<Items<PermissionGroup>>
  savePermissionGroup(tenant: string, input: PermissionGroupInput, id?: string): Promise<PermissionGroup>
  deletePermissionGroup(tenant: string, id: string): Promise<void>
  copyPermissionGroup(tenant: string, id: string): Promise<PermissionGroup>
  authorizePermissionGroupTargets(tenant: string, id: string, targets: PermissionGroupTarget[]): Promise<PermissionGroup>
  actions(tenant: string, query?: Paging & { type?: string }, signal?: AbortSignal): Promise<PageResult<ActionItem>>
  saveAction(tenant: string, input: ActionItemInput, id?: string): Promise<ActionItem>
  deleteAction(tenant: string, id: string): Promise<void>
  apps(tenant: string, signal?: AbortSignal): Promise<Items<AppCenterItem>>
  saveApp(tenant: string, input: AppCenterInput, code?: string): Promise<AppCenterItem>
  deleteApp(tenant: string, code: string): Promise<void>
  menus(tenant: string, query?: { systemScope?: string; appCode?: string; category?: string; enabled?: string; q?: string }, signal?: AbortSignal): Promise<{ items: MenuItem[]; apps: { appCode: string; appName: string; kind?: ApplicationKind; enabled?: boolean; systemScope?: 'system' | 'app' }[] }>
  saveMenu(tenant: string, input: MenuItemInput, id?: string): Promise<MenuItem>
  deleteMenu(tenant: string, id: string): Promise<void>
  exportMenuTemplate(tenant: string, id: string): Promise<{ formatVersion: string; menu: MenuItem }>
  importMenuTemplate(tenant: string, input: { parentId?: string | null; conflictMode: 'skip' | 'append'; systemScope?: string; appCode?: string; appName?: string; category?: string; template: MenuItem }): Promise<MenuItem>
  saveMenuButton(tenant: string, menuId: string, input: MenuButtonInput, id?: string): Promise<MenuButton>
  deleteMenuButton(tenant: string, menuId: string, id: string): Promise<void>
  importMenuButtonsFromActions(tenant: string, menuId: string, actionIds: string[]): Promise<Items<MenuButton>>
  saveMenuField(tenant: string, menuId: string, kind: 'form' | 'column', input: MenuFieldInput, id?: string): Promise<MenuField>
  batchSaveMenuFields(tenant: string, menuId: string, kind: 'form' | 'column', items: MenuFieldInput[]): Promise<Items<MenuField>>
  deleteMenuField(tenant: string, menuId: string, kind: 'form' | 'column', id: string): Promise<void>
  saveMenuDataScheme(tenant: string, menuId: string, input: MenuDataSchemeInput, id?: string): Promise<MenuDataScheme>
  createPresetAllDataScheme(tenant: string, menuId: string): Promise<MenuDataScheme>
  deleteMenuDataScheme(tenant: string, menuId: string, id: string): Promise<void>
  invitations(tenant: string, signal?: AbortSignal): Promise<InvitationDirectory>
  createInvitations(tenant: string, input: InvitationInput): Promise<Items<Invitation>>
  saveGlobalInvitationSettings(tenant: string, input: Partial<GlobalInvitationSettings>): Promise<GlobalInvitationSettings>
  saveDepartmentInvitationSettings(tenant: string, input: {
    organizationId: string
    enabled?: boolean
    expiresDays?: number
    requireApproval?: boolean
    rotate?: boolean
  }): Promise<DepartmentInvitationSettings>
  revokeInvitation(tenant: string, id: string): Promise<void>
  approveApplication(tenant: string, id: string, input: ReviewInput): Promise<{ membershipId: string; status: 'approved' }>
  rejectApplication(tenant: string, id: string, input: Pick<ReviewInput, 'reviewNote'>): Promise<{ status: 'rejected' }>
  auditOverview(tenantId?: string, signal?: AbortSignal): Promise<AuditOverview | null>
  auditLogins(query?: Paging & { tenantId?: string; status?: string }, signal?: AbortSignal): Promise<PageResult<LoginEvent>>
  auditOperations(query?: Paging & { tenantId?: string; category?: string }, signal?: AbortSignal): Promise<PageResult<OperationEvent>>
  auditRuntimeLogs(query?: { level?: string; service?: string; traceId?: string; q?: string; limit?: number }, signal?: AbortSignal): Promise<RuntimeLogsOverview>
  appGrants(tenant: string, appCode: string, signal?: AbortSignal): Promise<AppGrantsMatrix>
  saveAppRoleGrant(tenant: string, appCode: string, input: SaveAppRoleGrantRequest): Promise<AppGrantsMatrix>
  notifications(query?: NotificationQuery, signal?: AbortSignal): Promise<Notifications>
  readNotification(id: string): Promise<void>
  readAllNotifications(): Promise<void>
  saveNotificationRules(rules: NotificationRule[]): Promise<void>
  simulateNotification(input?: SimulationInput): Promise<ConsoleNotification>
  agentServices(signal?: AbortSignal): Promise<Items<AgentService>>
  saveAgentService(input: AgentServiceInput, id?: string): Promise<AgentService>
  deleteAgentService(id: string): Promise<void>
  mcpServices(tenantId?: string, signal?: AbortSignal): Promise<Items<McpService>>
  discoverMcpService(input: McpDiscoverInput): Promise<McpDiscoverResult>
  saveMcpService(input: McpServiceInput, id?: string): Promise<McpService>
  deleteMcpService(id: string): Promise<void>
  probeMcpService(id: string, input?: McpProbeInput): Promise<McpProbeResult>
  saveMcpPolicy(id: string, input: McpPolicyInput): Promise<McpService>
  setMcpTenantEnabled(id: string, tenantId: string, input: McpTenantToggleInput): Promise<McpService>
  parseApiMcpDefinition(input: ApiMcpParseInput): Promise<ApiMcpParseResult>
  testApiMcpTool(input: ApiMcpTestCallInput, connectorId?: string): Promise<ApiMcpTestCallResult>
  marketplace(tenantId?: string, signal?: AbortSignal): Promise<MarketplaceOverview>
  scanMarketplacePackage(input: { files: MarketplaceImportFile[] }): Promise<MarketplaceScanReport>
  importMarketplacePackage(input: MarketplaceImportInput): Promise<MarketplacePackage>
  updateMarketplacePackage(id: string, input: MarketplacePackageUpdateInput): Promise<MarketplacePackage>
  deleteMarketplacePackage(id: string): Promise<void>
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
  dataReportsOverview(params?: DataReportsQuery, signal?: AbortSignal): Promise<DataReportsOverview>
  aiUsageAnalytics(params?: AiUsageAnalyticsQuery, signal?: AbortSignal): Promise<AiUsageAnalyticsOverview>
  userCreditsLedger(subject: string, params?: { tenantId?: string; days?: number; kind?: string; q?: string }, signal?: AbortSignal): Promise<CreditsLedgerResponse>
  aiCallLogs(params?: AiCallLogQuery, signal?: AbortSignal): Promise<{ total: number; offset: number; limit: number; items: AiCallLogItem[] }>
  sessionTrajectory(sessionId: string, params?: { tenantId?: string }, signal?: AbortSignal): Promise<SessionTrajectoryDetail>
  dshRuntime(tenantId?: string, signal?: AbortSignal): Promise<DshRuntimeView>
  saveDshRuntime(input: DshRuntimePolicyInput): Promise<void>
}

export interface RuntimeLogRecord {
  timestamp: string
  level: string
  service: string
  category: string
  message: string
  traceId?: string | null
  spanId?: string | null
  exceptionType?: string | null
  exceptionMessage?: string | null
  host?: string | null
  attributes?: Record<string, string>
}

export interface RuntimeLogsOverview {
  source: string
  edition: string
  host: string
  capturedLogCount: number
  total: number
  items: RuntimeLogRecord[]
}

export interface AppGrantRoleEntry {
  roleId: string
  roleCode: string
  roleName: string
  category: string
  isSystem: boolean
  appAuthorized: boolean
  menuCodes: string[]
  buttonCodes: string[]
  agentServiceIds?: string[]
}

export interface AppGrantsMatrix {
  appCode: string
  appName: string
  menus: {
    id: string
    code: string
    name: string
    buttons: { id: string; code: string; name: string }[]
  }[]
  agentServices?: AgentService[]
  roles: AppGrantRoleEntry[]
}

export interface SaveAppRoleGrantRequest {
  roleId: string
  appAuthorized: boolean
  menuCodes: string[]
  buttonCodes: string[]
  agentServiceIds?: string[]
}
