const zh = {
  identityChanged: '账号或工作空间已切换。请核对当前连接后再操作。', status: '连接状态', connected: '已连接', reauth_required: '需要重新授权', not_connected: '未连接', unavailable: '暂时无法连接',
  connect: '连接', reconnect: '重新授权', disconnect: '断开', confirm: '确认断开', cancel: '取消',
  accountEmpty: '这个工作空间尚未开放连接器。', noUsage: '这段时间没有调用记录。', usageUnavailable: '用量暂不可用。',
  usage: '我的用量', service: '连接器', requests: '调用次数', refused: '平台拒绝', upstream: '服务错误',
  retry: '重试', loading: '正在读取连接。', pending: '正在等待授权结果。', done: '连接成功。', failed: '连接未完成，请稍后重试。',
  denied: '对方拒绝或取消了授权。需要连接时可重新发起。',
  scope: '授权范围不足。请联系管理员调整连接器的授权范围，然后重新授权。',
  reauth: '连接已失效，请重新授权。', disabled: '工作空间没有开放这个连接器，请联系管理员。',
  expired: '这次授权已失效。请在发起连接的浏览器重新打开此页，再次连接。',
  session: '账号会话已过期。请先在原应用重新登录，再打开「我的连接」。',
  disconnected: '已断开连接。', revokeAtService: '已在本地断开。请到对方服务的授权设置里撤销访问。',
  confirmText: '断开后，这个工作空间中的调用将停止。', date: '连接时间', scopes: '授权范围',
  loadFailed: '暂时无法读取连接，请稍后重试。',
}
const en: Record<keyof typeof zh, string> = {
  identityChanged: 'Your account or workspace changed. Review the current connections before continuing.', status: 'Connection status', connected: 'Connected', reauth_required: 'Authorization required', not_connected: 'Not connected', unavailable: 'Temporarily unavailable',
  connect: 'Connect', reconnect: 'Authorize again', disconnect: 'Disconnect', confirm: 'Confirm disconnect', cancel: 'Cancel',
  accountEmpty: 'No connectors are enabled for this workspace.', noUsage: 'No calls during this period.', usageUnavailable: 'Usage is temporarily unavailable.',
  usage: 'My usage', service: 'Connector', requests: 'Requests', refused: 'Refused', upstream: 'Service errors',
  retry: 'Retry', loading: 'Loading connections.', pending: 'Waiting for authorization.', done: 'Connected.', failed: 'Connection failed. Try again later.',
  denied: 'Authorization was declined or cancelled. Start a new connection when you are ready.',
  scope: 'Permission is insufficient. Ask an administrator to update the requested permissions, then authorize again.',
  reauth: 'This connection has expired. Authorize again.', disabled: 'This connector is disabled in the workspace. Contact an administrator.',
  expired: 'This authorization is no longer available. Start a new connection in the browser you used originally.',
  session: 'Your session has expired. Sign in to the original application, then open My connections again.',
  disconnected: 'Disconnected.', revokeAtService: 'Disconnected locally. Revoke access in the other service’s authorization settings.',
  confirmText: 'Disconnecting will stop calls from this workspace.', date: 'Connected on', scopes: 'Permissions',
  loadFailed: 'Connections could not be loaded. Try again later.',
}
export const accountMessages = { 'zh-CN': zh, 'en-US': en }
export type AccountMessage = keyof typeof zh
export function connectionMessage(code: string | null, status?: number): AccountMessage {
  if (status === 401 || code === 'UNAUTHENTICATED') return 'session'
  if (status === 404 || code === 'CONNECTION_FLOW_STATE_INVALID') return 'expired'
  switch (code) {
    case 'CONNECTION_DENIED': return 'denied'
    case 'CONNECTION_NOT_ENABLED': return 'disabled'
    case 'CONNECTION_REAUTH_REQUIRED': return 'reauth'
    case 'CONNECTION_SCOPE_INSUFFICIENT': return 'scope'
    default: return 'failed'
  }
}
