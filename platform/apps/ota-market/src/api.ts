import manifest from '../application.json'
import type {} from '@deepseek-ai/cordis'
import { RequestError } from '@jx/platform/contracts'
import type {
  ActiveRelease, ApiKey, AppStats, AssignBody, AuditArchive, AuditPage, AuditQuery, AuditVerification,
  Bundle, BundleBody, Command, CommandType, Deployment, Device, Distribution, EnrollToken,
  Group, GroupDetail, ImportResult, Installation, InstallType, JoinRequest, MaintenanceWindow,
  NotificationDelivery, NotificationTarget, NotificationTargetBody, OfflineExport, OperationDetail,
  OperationKind, OperationPage, OperationQuery, OtaApp, OtaMe, ProgramRequests, PublisherKey,
  ReadKey, ReceiptResult, Release, ReleaseProgress, RecentEvent, SystemInfo, TrustMode,
  UploadReleaseBody, Visibility,
} from './types'

export class OtaApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'OtaApiError'
    this.status = status
    this.code = code
  }
}

export const OTA_API_BASE = manifest.gateway.path + '/v1'

interface CsrfTokenReply {
  token: string
  headerName?: string
}

function toQuery(params: object): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '' && value !== false) {
      qs.set(key, String(value))
    }
  }
  const str = qs.toString()
  return str ? `?${str}` : ''
}

export interface OtaMarketApi {
  me(signal?: AbortSignal): Promise<OtaMe>
  systemInfo(signal?: AbortSignal): Promise<SystemInfo>
  activeReleases(signal?: AbortSignal): Promise<ActiveRelease[]>
  recentEvents(take?: number, failedOnly?: boolean, signal?: AbortSignal): Promise<RecentEvent[]>

  apps(signal?: AbortSignal): Promise<OtaApp[]>
  app(key: string, signal?: AbortSignal): Promise<OtaApp>
  createApp(body: { key: string; name: string; description?: string; type: InstallType; tags?: string[] }): Promise<OtaApp>
  updateApp(key: string, body: { name: string; description: string; tags: string[]; trustMode?: TrustMode; uninstallProtected?: boolean }): Promise<OtaApp>
  releases(key: string, signal?: AbortSignal): Promise<Release[]>
  uploadRelease(body: UploadReleaseBody): Promise<ImportResult>
  publishRelease(key: string, version: string, channel: string): Promise<Release>
  revokeRelease(key: string, version: string): Promise<Release>
  patchChannel(key: string, channel: string, body: { rolloutPercent?: number; paused?: boolean; mandatoryBelowBuild?: number | null; failureGuard?: boolean }): Promise<void>
  releaseProgress(key: string, version: string, channel?: string | null, signal?: AbortSignal): Promise<ReleaseProgress>

  distribution(key: string, signal?: AbortSignal): Promise<Distribution>
  updateDistribution(key: string, body: {
    visibility: Visibility
    channel: string
    password?: string
    historyDownloads?: boolean
    joinEnabled?: boolean
    joinGroupId?: string | null
  }): Promise<Distribution>
  renewDownloadCode(key: string): Promise<Distribution>
  openJoinPass(key: string, body: { hours: number; machines: number; networks: string[] }): Promise<Distribution>
  closeJoinPass(key: string): Promise<Distribution>
  appStats(key: string, days: number, signal?: AbortSignal): Promise<AppStats>
  readKeys(key: string, signal?: AbortSignal): Promise<ReadKey[]>
  createReadKey(key: string, name: string): Promise<{ key: ReadKey; secret: string }>
  revokeReadKey(key: string, id: string): Promise<void>
  publisherKeys(key: string, signal?: AbortSignal): Promise<PublisherKey[]>
  registerPublisherKey(key: string, body: { publicKey: string; name?: string }): Promise<PublisherKey>
  revokePublisherKey(key: string, keyId: string): Promise<void>

  bundles(signal?: AbortSignal): Promise<Bundle[]>
  createBundle(body: BundleBody): Promise<Bundle>
  updateBundle(id: string, body: BundleBody): Promise<Bundle>
  deleteBundle(id: string): Promise<void>
  publishBundle(id: string, channel: string): Promise<Bundle>
  revokeBundle(id: string): Promise<Bundle>

  groups(signal?: AbortSignal): Promise<Group[]>
  group(id: string, signal?: AbortSignal): Promise<GroupDetail>
  createGroup(name: string, description: string, maintenanceWindow?: MaintenanceWindow | null, programRequests?: ProgramRequests): Promise<Group>
  updateGroup(id: string, name: string, description: string, maintenanceWindow?: MaintenanceWindow | null, programRequests?: ProgramRequests): Promise<Group>
  deleteGroup(id: string): Promise<void>
  addDevicesToGroup(id: string, deviceIds: string[]): Promise<void>
  removeDeviceFromGroup(id: string, deviceId: string): Promise<void>
  createDeployment(groupId: string, body: AssignBody): Promise<Deployment>
  updateDeployment(groupId: string, deploymentId: string, body: AssignBody): Promise<Deployment>
  deleteDeployment(groupId: string, deploymentId: string): Promise<void>
  offlinePackages(groupId: string, signal?: AbortSignal): Promise<OfflineExport[]>
  exportOfflinePackage(groupId: string, platforms: string[], includeAgent: boolean): Promise<OfflineExport>
  importReceipts(receipts: unknown[]): Promise<ReceiptResult[]>

  devices(groupId?: string, signal?: AbortSignal): Promise<Device[]>
  device(id: string, signal?: AbortSignal): Promise<Device>
  renameDevice(id: string, name: string): Promise<void>
  setDeviceTags(id: string, tags: string[]): Promise<void>
  setDeviceGroup(id: string, groupId: string | null): Promise<void>
  revokeDevice(id: string): Promise<void>
  commands(deviceId: string, take?: number, signal?: AbortSignal): Promise<Command[]>
  sendCommand(deviceId: string, type: CommandType, installationId?: string | null): Promise<Command>
  assignDeviceApp(deviceId: string, body: AssignBody): Promise<Installation>
  removeDeviceInstallation(deviceId: string, installationId: string): Promise<void>

  joinRequests(all?: boolean, signal?: AbortSignal): Promise<JoinRequest[]>
  approveJoin(id: string, groupId?: string | null): Promise<JoinRequest>
  rejectJoin(id: string, reason?: string): Promise<JoinRequest>
  enrollTokens(signal?: AbortSignal): Promise<EnrollToken[]>
  createEnrollToken(name: string, maxUses: number, validHours: number, groupId?: string | null): Promise<{ token: EnrollToken; secret: string }>
  revokeEnrollToken(id: string): Promise<void>

  operations(q?: OperationQuery, signal?: AbortSignal): Promise<OperationPage>
  operation(kind: OperationKind, id: string, signal?: AbortSignal): Promise<OperationDetail>
  operationsExportUrl(q: OperationQuery): string

  audit(q?: AuditQuery, signal?: AbortSignal): Promise<AuditPage>
  auditArchives(signal?: AbortSignal): Promise<AuditArchive[]>
  verifyAudit(body?: { seq?: number; hash?: string; goOn?: boolean }): Promise<AuditVerification>
  auditExportUrl(q: AuditQuery): string

  apiKeys(signal?: AbortSignal): Promise<ApiKey[]>
  createApiKey(name: string, apps: string[]): Promise<{ key: ApiKey; secret: string }>
  revokeApiKey(id: string): Promise<void>

  notificationTargets(signal?: AbortSignal): Promise<NotificationTarget[]>
  createNotificationTarget(body: NotificationTargetBody): Promise<NotificationTarget>
  updateNotificationTarget(id: string, body: NotificationTargetBody): Promise<NotificationTarget>
  deleteNotificationTarget(id: string): Promise<void>
  testNotificationTarget(id: string): Promise<{ ok: boolean; error: string | null }>
  notificationDeliveries(id: string, take?: number, signal?: AbortSignal): Promise<NotificationDelivery[]>
}

export function normalizeOtaAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null
  if (url.startsWith('/api/v1/')) return `${OTA_API_BASE}/${url.slice('/api/v1/'.length)}`
  return url
}

export function createOtaMarketApi(send: typeof fetch = fetch): OtaMarketApi {
  async function fetchCsrf(signal?: AbortSignal): Promise<Record<string, string>> {
    const res = await send('/auth/csrf', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    })
    if (!res.ok) {
      if (res.status === 401) throw new RequestError(401)
      throw new OtaApiError(res.status, 'csrf_failed', '获取安全令牌失败，请刷新页面后重试')
    }
    const payload = (await res.json()) as CsrfTokenReply
    const header = payload.headerName || 'X-CSRF-Token'
    return { [header]: payload.token }
  }

  async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const isRead = method === 'GET' || method === 'HEAD'
    const headers: Record<string, string> = isRead ? {} : await fetchCsrf(signal)
    let serialized: BodyInit | undefined
    if (body instanceof FormData) {
      serialized = body
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers['Idempotency-Key'] = crypto.randomUUID()
      serialized = JSON.stringify(body)
    }

    const res = await send(`${OTA_API_BASE}${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: serialized,
      signal,
    })

    if (res.status === 401) {
      throw new RequestError(401)
    }

    if (!res.ok) {
      let code = String(res.status)
      let message = res.statusText || '请求失败'
      try {
        const problem = (await res.json()) as Record<string, unknown>
        if (typeof problem.code === 'string') code = problem.code
        else if (typeof (problem.error as { code?: unknown } | undefined)?.code === 'string') {
          code = (problem.error as { code: string }).code
        }
        if (typeof problem.message === 'string') message = problem.message
        else if (typeof problem.detail === 'string') message = problem.detail
        else if (typeof problem.title === 'string') message = problem.title
      } catch {
        // 保留 HTTP 状态描述
      }
      throw new OtaApiError(res.status, code, message)
    }

    if (res.status === 204) return undefined as T
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  return {
    me: signal => request<OtaMe>('GET', '/auth/me', undefined, signal),
    systemInfo: signal => request<SystemInfo>('GET', '/system/info', undefined, signal),
    activeReleases: signal => request<ActiveRelease[]>('GET', '/progress/active', undefined, signal),
    recentEvents: (take = 20, failedOnly = false, signal) =>
      request<RecentEvent[]>('GET', `/events${toQuery({ take, failedOnly })}`, undefined, signal),

    apps: signal => request<OtaApp[]>('GET', '/apps', undefined, signal),
    app: (key, signal) => request<OtaApp>('GET', `/apps/${encodeURIComponent(key)}`, undefined, signal),
    createApp: body => request<OtaApp>('POST', '/apps', body),
    updateApp: (key, body) => request<OtaApp>('PUT', `/apps/${encodeURIComponent(key)}`, body),
    releases: (key, signal) => request<Release[]>('GET', `/apps/${encodeURIComponent(key)}/releases`, undefined, signal),
    uploadRelease: body => {
      const form = new FormData()
      if (body.notes) form.append('notes', body.notes)
      if (body.channel) form.append('channel', body.channel)
      if (body.createApp) form.append('createApp', 'true')
      for (const file of body.files) form.append('files', file, file.name)
      for (const { platform, file } of body.installers ?? []) form.append('installer:' + platform, file, file.name)
      return request<ImportResult>('POST', '/releases/upload', form)
    },
    publishRelease: (key, version, channel) =>
      request<Release>('POST', `/apps/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/publish`, { channel }),
    revokeRelease: (key, version) =>
      request<Release>('POST', `/apps/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/revoke`),
    patchChannel: (key, channel, body) =>
      request<void>('PATCH', `/apps/${encodeURIComponent(key)}/channels/${encodeURIComponent(channel)}`, body),
    releaseProgress: (key, version, channel, signal) =>
      request<ReleaseProgress>(
        'GET',
        `/apps/${encodeURIComponent(key)}/releases/${encodeURIComponent(version)}/progress${toQuery({ channel: channel ?? undefined })}`,
        undefined,
        signal,
      ),

    distribution: (key, signal) => request<Distribution>('GET', `/apps/${encodeURIComponent(key)}/distribution`, undefined, signal),
    updateDistribution: (key, body) => request<Distribution>('PUT', `/apps/${encodeURIComponent(key)}/distribution`, body),
    renewDownloadCode: key => request<Distribution>('POST', `/apps/${encodeURIComponent(key)}/distribution/code`),
    openJoinPass: (key, body) => request<Distribution>('PUT', `/apps/${encodeURIComponent(key)}/join-pass`, body),
    closeJoinPass: key => request<Distribution>('DELETE', `/apps/${encodeURIComponent(key)}/join-pass`),
    appStats: (key, days, signal) =>
      request<AppStats>('GET', `/apps/${encodeURIComponent(key)}/stats${toQuery({ days, utcOffset: -new Date().getTimezoneOffset() })}`, undefined, signal),
    readKeys: (key, signal) => request<ReadKey[]>('GET', `/apps/${encodeURIComponent(key)}/read-keys`, undefined, signal),
    createReadKey: (key, name) => request<{ key: ReadKey; secret: string }>('POST', `/apps/${encodeURIComponent(key)}/read-keys`, { name }),
    revokeReadKey: (key, id) => request<void>('DELETE', `/apps/${encodeURIComponent(key)}/read-keys/${encodeURIComponent(id)}`),
    publisherKeys: (key, signal) => request<PublisherKey[]>('GET', `/apps/${encodeURIComponent(key)}/keys`, undefined, signal),
    registerPublisherKey: (key, body) => request<PublisherKey>('POST', `/apps/${encodeURIComponent(key)}/keys`, body),
    revokePublisherKey: (key, keyId) => request<void>('DELETE', `/apps/${encodeURIComponent(key)}/keys/${encodeURIComponent(keyId)}`),

    bundles: signal => request<Bundle[]>('GET', '/bundles', undefined, signal),
    createBundle: body => request<Bundle>('POST', '/bundles', body),
    updateBundle: (id, body) => request<Bundle>('PUT', `/bundles/${encodeURIComponent(id)}`, body),
    deleteBundle: id => request<void>('DELETE', `/bundles/${encodeURIComponent(id)}`),
    publishBundle: (id, channel) => request<Bundle>('POST', `/bundles/${encodeURIComponent(id)}/publish`, { channel }),
    revokeBundle: id => request<Bundle>('POST', `/bundles/${encodeURIComponent(id)}/revoke`),

    groups: signal => request<Group[]>('GET', '/groups', undefined, signal),
    group: (id, signal) => request<GroupDetail>('GET', `/groups/${encodeURIComponent(id)}`, undefined, signal),
    createGroup: (name, description, maintenanceWindow = null, programRequests) =>
      request<Group>('POST', '/groups', { name, description, maintenanceWindow, programRequests }),
    updateGroup: (id, name, description, maintenanceWindow = null, programRequests) =>
      request<Group>('PUT', `/groups/${encodeURIComponent(id)}`, { name, description, maintenanceWindow, programRequests }),
    deleteGroup: id => request<void>('DELETE', `/groups/${encodeURIComponent(id)}`),
    addDevicesToGroup: (id, deviceIds) => request<void>('POST', `/groups/${encodeURIComponent(id)}/devices`, { deviceIds }),
    removeDeviceFromGroup: (id, deviceId) =>
      request<void>('DELETE', `/groups/${encodeURIComponent(id)}/devices/${encodeURIComponent(deviceId)}`),
    createDeployment: (groupId, body) => request<Deployment>('POST', `/groups/${encodeURIComponent(groupId)}/deployments`, body),
    updateDeployment: (groupId, deploymentId, body) =>
      request<Deployment>('PUT', `/groups/${encodeURIComponent(groupId)}/deployments/${encodeURIComponent(deploymentId)}`, body),
    deleteDeployment: (groupId, deploymentId) =>
      request<void>('DELETE', `/groups/${encodeURIComponent(groupId)}/deployments/${encodeURIComponent(deploymentId)}`),
    offlinePackages: (groupId, signal) =>
      request<OfflineExport[]>('GET', `/groups/${encodeURIComponent(groupId)}/offline-packages`, undefined, signal),
    exportOfflinePackage: (groupId, platforms, includeAgent) =>
      request<OfflineExport>('POST', `/groups/${encodeURIComponent(groupId)}/offline-packages`, { platforms, includeAgent }),
    importReceipts: receipts => request<ReceiptResult[]>('POST', '/offline-receipts', receipts),

    devices: (groupId, signal) => request<Device[]>('GET', `/devices${toQuery({ groupId })}`, undefined, signal),
    device: (id, signal) => request<Device>('GET', `/devices/${encodeURIComponent(id)}`, undefined, signal),
    renameDevice: (id, name) => request<void>('PUT', `/devices/${encodeURIComponent(id)}/name`, { name }),
    setDeviceTags: (id, tags) => request<void>('PUT', `/devices/${encodeURIComponent(id)}/tags`, { tags }),
    setDeviceGroup: (id, groupId) => request<void>('PUT', `/devices/${encodeURIComponent(id)}/group`, { groupId }),
    revokeDevice: id => request<void>('POST', `/devices/${encodeURIComponent(id)}/revoke`),
    commands: (deviceId, take = 30, signal) =>
      request<Command[]>('GET', `/devices/${encodeURIComponent(deviceId)}/commands${toQuery({ take })}`, undefined, signal),
    sendCommand: (deviceId, type, installationId = null) =>
      request<Command>('POST', `/devices/${encodeURIComponent(deviceId)}/commands`, { type, installationId }),
    assignDeviceApp: (deviceId, body) =>
      request<Installation>('POST', `/devices/${encodeURIComponent(deviceId)}/installations`, body),
    removeDeviceInstallation: (deviceId, installationId) =>
      request<void>('DELETE', `/devices/${encodeURIComponent(deviceId)}/installations/${encodeURIComponent(installationId)}`),

    joinRequests: (all = false, signal) =>
      request<JoinRequest[]>('GET', `/join-requests${all ? '?status=all' : ''}`, undefined, signal),
    approveJoin: (id, groupId = null) =>
      request<JoinRequest>('POST', `/join-requests/${encodeURIComponent(id)}/approve`, { groupId }),
    rejectJoin: (id, reason) =>
      request<JoinRequest>('POST', `/join-requests/${encodeURIComponent(id)}/reject`, { reason: reason || null }),
    enrollTokens: signal => request<EnrollToken[]>('GET', '/enroll-tokens', undefined, signal),
    createEnrollToken: (name, maxUses, validHours, groupId = null) =>
      request<{ token: EnrollToken; secret: string }>('POST', '/enroll-tokens', { name, maxUses, validHours, groupId }),
    revokeEnrollToken: id => request<void>('DELETE', `/enroll-tokens/${encodeURIComponent(id)}`),

    operations: (q = {}, signal) => request<OperationPage>('GET', `/operations${toQuery(q)}`, undefined, signal),
    operation: (kind, id, signal) =>
      request<OperationDetail>('GET', `/operations/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, undefined, signal),
    operationsExportUrl: q => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
      const offset = -new Date().getTimezoneOffset()
      return `${OTA_API_BASE}/operations/export${toQuery({ ...q, before: undefined, take: undefined, tz, offset })}`
    },

    audit: (q = {}, signal) => request<AuditPage>('GET', `/audit${toQuery(q)}`, undefined, signal),
    auditArchives: signal => request<AuditArchive[]>('GET', '/audit/archives', undefined, signal),
    verifyAudit: (body = {}) => request<AuditVerification>('POST', '/audit/verify', body),
    auditExportUrl: q => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
      const offset = -new Date().getTimezoneOffset()
      return `${OTA_API_BASE}/audit/export${toQuery({ ...q, before: undefined, take: undefined, tz, offset })}`
    },

    apiKeys: signal => request<ApiKey[]>('GET', '/api-keys', undefined, signal),
    createApiKey: (name, apps) => request<{ key: ApiKey; secret: string }>('POST', '/api-keys', { name, apps }),
    revokeApiKey: id => request<void>('DELETE', `/api-keys/${encodeURIComponent(id)}`),

    notificationTargets: signal => request<NotificationTarget[]>('GET', '/notifications/targets', undefined, signal),
    createNotificationTarget: body => request<NotificationTarget>('POST', '/notifications/targets', body),
    updateNotificationTarget: (id, body) =>
      request<NotificationTarget>('PUT', `/notifications/targets/${encodeURIComponent(id)}`, body),
    deleteNotificationTarget: id => request<void>('DELETE', `/notifications/targets/${encodeURIComponent(id)}`),
    testNotificationTarget: id =>
      request<{ ok: boolean; error: string | null }>('POST', `/notifications/targets/${encodeURIComponent(id)}/test`),
    notificationDeliveries: (id, take = 30, signal) =>
      request<NotificationDelivery[]>('GET', `/notifications/targets/${encodeURIComponent(id)}/deliveries${toQuery({ take })}`, undefined, signal),
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    'jx.otaMarketApi': OtaMarketApi
  }
}
