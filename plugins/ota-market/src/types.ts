// OTA 软件市场插件数据契约（与 Ota.Server /api/v1 响应结构保持一致，通过网关 /api/apps/ota/v1 同源代理访问）

export type InstallType = 'service' | 'static' | 'program' | 'agent'
export type ReleaseStatus = 'draft' | 'ready' | 'published' | 'paused' | 'revoked'
export type InstallationState =
  | 'pending' | 'installing' | 'running' | 'stopped' | 'upgrading' | 'rolledBack' | 'failed' | 'uninstalled'

export type OtaMenuCode =
  | 'ota.overview' | 'ota.apps' | 'ota.bundles' | 'ota.groups'
  | 'ota.devices' | 'ota.operations' | 'ota.settings'

export type OtaButtonCode =
  | 'app.manage' | 'release.publish' | 'release.revoke' | 'release.sign'
  | 'bundle.manage' | 'fleet.deploy' | 'offline.export'
  | 'device.enroll' | 'device.operate' | 'operations.export'
  | 'apikey.manage' | 'notify.manage' | 'audit.read'

export interface OtaMe {
  id: string
  userName: string
  displayName: string
  tenantId: string | null
  tenantName: string | null
  isAdministrator: boolean
  allowPublishingKeys?: boolean
  menus: string[]
  buttons: string[]
  consoleUrl: string | null
}

export interface Funnel {
  offered: number
  downloaded: number
  switched: number
  healthy: number
  rolledBack: number
  failed: number
  broken: number
  waiting: number
}

export interface Channel {
  name: string
  version: string | null
  build: number | null
  rolloutPercent: number
  paused: boolean
  mandatoryBelowBuild: number | null
  failureGuard: boolean
  autoPaused: boolean
  pausedAt: string | null
  pausedVersion: string | null
  pausedFailures: number
  pausedAttempts: number
  updatedAt: string
  funnel: Funnel | null
}

export interface ActiveRelease {
  app: string
  channel: string
  version: string
  build: number
  since: string
  paused: boolean
  autoPaused: boolean
  rolloutPercent: number
  funnel: Funnel
  moving: number
  waiting: { reason: string; count: number }[]
}

export interface MaintenanceWindow {
  start: string
  end: string
  days: number[]
  timeZone: string
}

export type WindowPolicy = 'inherit' | 'none' | 'custom'
export type TrustMode = 'market' | 'publisher'
export type Visibility = 'private' | 'password' | 'public'

export interface OtaApp {
  id: string
  key: string
  name: string
  description: string
  type: InstallType
  visibility: Visibility
  maxInstances: number
  tags: string[]
  createdAt: string
  channels: Channel[]
  releaseCount: number
  installationCount: number
  trustMode: TrustMode
  iconUrl: string | null
  readme: string | null
  readmeVersion: string | null
  uninstallProtected: boolean
  downloads: number
}

export interface StatsTotals {
  page: number
  check: number
  checks: number
  visitors: number | null
  programs: number | null
}

export interface AppStats {
  days: number
  recent: StatsTotals
  allTime: StatsTotals
  releases: { version: string; build: number; downloads: number; recent: number }[]
}

export interface JoinPass {
  until: string
  left: number
  networks: string[]
  by: string | null
}

export interface DistributionJoin {
  enabled: boolean
  groupId: string | null
  groupName: string | null
  code: string | null
  server: string
  pass: JoinPass | null
  waiting: number
}

export interface Distribution {
  visibility: Visibility
  code: string
  url: string
  qrUrl: string
  channel: string
  hasPassword: boolean
  historyDownloads: boolean
  join: DistributionJoin
  installersRequired: string[]
}

export type JoinRequestStatus = 'pending' | 'approved' | 'rejected' | 'expired'

export interface JoinRequest {
  id: string
  status: JoinRequestStatus
  appKey: string
  appName: string
  groupId: string | null
  groupName: string | null
  hostname: string
  os: string
  arch: string
  osVersion: string
  agentVersion: string
  address: string
  knownDeviceId: string | null
  knownDeviceName: string | null
  knownDeviceRevoked: boolean
  createdAt: string
  decidedAt: string | null
  decidedBy: string | null
  reason: string | null
  deviceId: string | null
  deviceName: string | null
  pickedUpAt: string | null
}

export interface ReadKey {
  id: string
  name: string
  prefix: string
  createdBy: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export interface PublisherKey {
  keyId: string
  alg: string
  publicKey: string
  name: string
  createdAt: string
  revokedAt: string | null
  signedByKeyId: string | null
}

export interface Artifact {
  id: string
  platform: string
  size: number
  sha256: string
  uploaded: boolean
}

export interface Installer {
  id: string
  platform: string
  format: string
  fileName: string
  size: number
  sha256: string
  machine: string | null
  signature: string
  signedBy: string | null
  uploadedAt: string
  uploadedBy: string
}

export interface Release {
  id: string
  version: string
  build: number
  status: ReleaseStatus
  notes: string
  channels: string[]
  artifacts: Artifact[]
  signatureKeyId: string | null
  publisherKeyId: string | null
  createdAt: string
  publishedAt: string | null
  installers: Installer[]
}

export type ProgressStage =
  | 'waiting' | 'offered' | 'downloaded' | 'switched' | 'healthy' | 'rolledBack' | 'failed' | 'broken' | 'superseded'

export interface ProgressMachine {
  deviceId: string
  device: string
  online: boolean
  installationId: string
  instance: string
  channel: string | null
  fromVersion: string | null
  currentVersion: string | null
  stage: ProgressStage
  reason: string | null
  message: string | null
}

export interface ReleaseProgress {
  version: string
  build: number
  channel: string | null
  channels: string[]
  funnel: Funnel
  waiting: { reason: string; count: number }[]
  machines: ProgressMachine[]
  truncated: boolean
}

export interface ImportResult {
  release: Release
  app: string
  appCreated: boolean
  published: boolean
  channel: string | null
}

export type BundleStatus = 'draft' | 'published' | 'revoked'

export interface BundleMember {
  id: string
  order: number
  app: string
  appName: string
  appType: InstallType
  version: string
  build: number
  releaseStatus: ReleaseStatus
  channels: string[]
}

export interface Bundle {
  id: string
  name: string
  notes: string
  status: BundleStatus
  channel: string | null
  members: BundleMember[]
  createdAt: string
  publishedAt: string | null
}

export interface BundleBody {
  name: string
  notes: string
  members: { app: string; version: string }[]
}

export interface Installation {
  id: string
  app: string
  appName: string
  appType: InstallType
  instance: string
  channel: string
  pinnedVersion: string | null
  params: Record<string, unknown>
  desiredPresent: boolean
  deploymentId: string | null
  overrides: Record<string, unknown>
  state: InstallationState
  currentVersion: string | null
  currentBuild: number
  previousVersion: string | null
  lastError: string | null
  reportedAt: string | null
  pendingVersion: string | null
  pendingReason: string | null
  pendingUntil: string | null
}

export interface Device {
  id: string
  name: string
  hostname: string
  os: string
  arch: string
  osVersion: string
  agentVersion: string
  online: boolean
  revoked: boolean
  groupId: string | null
  groupName: string | null
  tags: string[]
  enrolledAt: string
  lastSeenAt: string | null
  installations: Installation[]
  managedOffline?: boolean
  lastReceiptAt?: string | null
}

export interface OfflineExport {
  id: string
  createdAt: string
  createdBy: string
  platforms: string[]
  contents: { app: string; instance: string; version: string | null }[]
  size: number
  receipts: number
  lastReceiptAt: string | null
  fileName: string
  keptUntil: string | null
  fileUrl: string | null
  status: 'generating' | 'ready' | 'failed' | 'cancelled'
  failure: string | null
  progress: { written: number; total: number } | null
}

export interface ReceiptResult {
  deviceId: string
  hostname: string
  created: boolean
  instances: number
  events: number
  problem: string | null
  failures: number
  refused: number
}

export interface Deployment {
  id: string
  app: string
  appName: string
  appType: InstallType
  instance: string
  channel: string
  pinnedVersion: string | null
  params: Record<string, unknown>
  windowPolicy: WindowPolicy
  maintenanceWindow: MaintenanceWindow | null
  createdAt: string
  updatedAt: string | null
}

export interface ProgramRequests {
  deferHours: number
  installNow: boolean
}

export interface Group {
  id: string
  name: string
  description: string
  deviceCount: number
  onlineCount: number
  deployments: Deployment[]
  maintenanceWindow: MaintenanceWindow | null
  createdAt: string
  programRequests?: ProgramRequests
}

export interface GroupDetail {
  group: Group
  devices: Device[]
}

export interface AssignBody {
  app: string
  instance?: string
  channel?: string
  pinnedVersion?: string | null
  params?: Record<string, unknown>
  windowPolicy?: WindowPolicy
  maintenanceWindow?: MaintenanceWindow | null
}

export type CommandType = 'restart' | 'stop' | 'start' | 'retry' | 'rollback' | 'logs'
export type CommandStatus = 'pending' | 'sent' | 'done' | 'failed' | 'expired'

export interface Command {
  id: string
  installationId: string | null
  app: string
  instance: string
  type: CommandType
  status: CommandStatus
  createdBy: string
  createdAt: string
  sentAt: string | null
  finishedAt: string | null
  message: string | null
  log: string | null
}

export interface RecentEvent {
  id: string
  deviceId: string
  deviceName: string
  app: string
  instance: string
  type: string
  fromVersion: string | null
  toVersion: string | null
  success: boolean
  message: string | null
  createdAt: string
}

export type OperationKind = 'upgrade' | 'command' | 'local' | 'other'
export type OperationStatus = 'running' | 'succeeded' | 'failed' | 'skipped'

export interface Operation {
  id: string
  kind: OperationKind
  action: string
  deviceId: string
  device: string
  app: string
  appName: string
  instance: string
  fromVersion: string | null
  toVersion: string | null
  by: string | null
  status: OperationStatus
  stage: string
  startedAt: string
  finishedAt: string | null
  message: string | null
}

export interface OperationCounts {
  running: number
  succeeded: number
  failed: number
  skipped: number
}

export interface OperationPage {
  items: Operation[]
  next: string | null
  counts: OperationCounts | null
}

export interface OperationReport {
  type: string
  success: boolean
  at: string
  fromVersion: string | null
  toVersion: string | null
  message: string | null
  log: string | null
}

export interface OperationDetail {
  operation: Operation
  steps: { step: string; at: string }[]
  reports: OperationReport[]
}

export interface OperationQuery {
  kind?: OperationKind | ''
  status?: OperationStatus | ''
  app?: string
  device?: string
  since?: string | null
  before?: string | null
  take?: number
}

export type AuditObjectType =
  | 'app' | 'device' | 'group' | 'user' | 'apiKey' | 'enrollToken' | 'bundle' | 'notificationTarget' | 'upload'

export interface AuditEntry {
  id: string
  at: string
  actorKind: string
  actor: string
  method: string
  route: string
  target: string
  status: number
  ip: string
  objectType: AuditObjectType | null
  objectId: string | null
  objectName: string | null
  seq?: number
  hash?: string
  archive?: string
}

export interface AuditProblem {
  kind: string
  seq: number | null
  id: string | null
  at: string | null
  month: string | null
  detail: string
}

export interface AuditVerification {
  ok: boolean
  checkedAt: string
  full: boolean
  from: number | null
  fullAt: string | null
  entries: number
  firstSeq: number | null
  lastSeq: number | null
  lastHash: string | null
  lastAt: string | null
  archives: number
  monthsBeforeChain: string[]
  offChain: number
  checkpoints: number
  witnesses: {
    devices: number
    compared: number
    newestSeq: number | null
    newestReportedAt: string | null
    alarms: number
    lastAlarmAt: string | null
  }
  problems: AuditProblem[]
  moreProblems: number
}

export interface AuditArchive {
  month: string
  since: string
  until: string
  entries: number
  size: number
  sha256: string
  fileName: string
  archivedAt: string
  fileUrl: string
}

export interface AuditPage {
  items: AuditEntry[]
  next: string | null
}

export interface AuditQuery {
  actor?: string
  action?: string
  objectType?: AuditObjectType | ''
  object?: string
  outcome?: 'succeeded' | 'failed' | ''
  archives?: boolean
  before?: string
  take?: number
}

export interface ApiKey {
  id: string
  name: string
  prefix: string
  apps: string[]
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export interface EnrollToken {
  id: string
  name: string
  prefix: string
  maxUses: number
  usedCount: number
  expiresAt: string
  revokedAt: string | null
  usable: boolean
  groupId: string | null
  groupName: string | null
  createdAt: string
}

export type NotifyKind = 'webhook' | 'dingTalk' | 'feishu' | 'weCom'

export interface NotificationTarget {
  id: string
  name: string
  kind: NotifyKind
  url: string
  hasSecret: boolean
  enabled: boolean
  events: string[]
  apps: string[]
  lastDeliveryAt: string | null
  lastDeliveryOk: boolean | null
  lastError: string | null
  createdAt: string
}

export interface NotificationTargetBody {
  name: string
  kind: NotifyKind
  url: string
  secret?: string | null
  enabled?: boolean
  events?: string[]
  apps?: string[]
}

export interface NotificationDelivery {
  id: string
  eventKind: string
  title: string
  text: string
  status: 'pending' | 'sent' | 'failed'
  attempts: number
  error: string | null
  createdAt: string
  sentAt: string | null
  nextAttemptAt: string | null
}

export interface SystemInfo {
  version: string
  publicBaseUrl: string
  marketKey: { keyId: string; alg: string; publicKey: string }
  agentSyncIntervalSeconds: number
  agentPlatforms: string[]
  autoPauseFailurePercent: number
  autoPauseMinSamples: number
  timeZone: string
}

export interface UploadReleaseBody {
  files: File[]
  installers?: { platform: string; file: File }[]
  notes?: string
  channel?: string
  createApp?: boolean
}
