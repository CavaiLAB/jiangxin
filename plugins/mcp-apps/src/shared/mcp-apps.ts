/**
 * MCP Apps 协议里这个插件用到的常量。规范：MCP Apps 2026-01-26（稳定版），同时认 2025-11-21。
 * 两个版本在这里用到的消息上形状相同；多出来的 `ui/download-file`、`ui/notifications/request-teardown`
 * 只有 2026-01-26 有，这个插件都不支持（见 README.md 的消息表）。
 * 与官方 `@modelcontextprotocol/ext-apps` 的常量一致，由 tests/conformance.test.ts 核对。
 */

/** 认的协议版本，新的在前。界面要的版本不在里面时回最新的，由界面决定还连不连。 */
export const PROTOCOL_VERSIONS = ['2026-01-26', '2025-11-21'] as const

/** 认的协议版本之一。 */
export type ProtocolVersion = (typeof PROTOCOL_VERSIONS)[number]

/** 最新的协议版本。 */
export const LATEST_PROTOCOL_VERSION: ProtocolVersion = '2026-01-26'

/** 界面资源的 MIME 类型。 */
export const RESOURCE_MIME_TYPE = 'text/html;profile=mcp-app'

/** 客户端在 initialize 里声明界面能力时用的扩展名。 */
export const UI_EXTENSION_ID = 'io.modelcontextprotocol/ui'

/** 工具 `_meta` 里旧写法的平铺键（新写法是 `_meta.ui.resourceUri`），两种都要认。 */
export const RESOURCE_URI_META_KEY = 'ui/resourceUri'

/** 界面和宿主之间的消息名。 */
export const METHOD = {
  initialize: 'ui/initialize',
  initialized: 'ui/notifications/initialized',
  sizeChanged: 'ui/notifications/size-changed',
  toolInput: 'ui/notifications/tool-input',
  toolInputPartial: 'ui/notifications/tool-input-partial',
  toolResult: 'ui/notifications/tool-result',
  toolCancelled: 'ui/notifications/tool-cancelled',
  hostContextChanged: 'ui/notifications/host-context-changed',
  resourceTeardown: 'ui/resource-teardown',
  requestTeardown: 'ui/notifications/request-teardown',
  requestDisplayMode: 'ui/request-display-mode',
  openLink: 'ui/open-link',
  message: 'ui/message',
  updateModelContext: 'ui/update-model-context',
  downloadFile: 'ui/download-file',
  sandboxProxyReady: 'ui/notifications/sandbox-proxy-ready',
  sandboxResourceReady: 'ui/notifications/sandbox-resource-ready',
} as const

/** 界面能发、宿主照办的标准 MCP 方法。 */
export const STANDARD_METHOD = {
  toolsCall: 'tools/call',
  resourcesRead: 'resources/read',
  log: 'notifications/message',
  ping: 'ping',
} as const

/**
 * 认得、但这一轮明确拒绝的请求：回 -32000。
 * 其余不认识的请求回 -32601（方法不存在），不认识的通知直接丢掉。
 */
export const REJECTED_REQUESTS: readonly string[] = [
  METHOD.openLink,
  METHOD.message,
  METHOD.updateModelContext,
  METHOD.downloadFile,
  'tools/list',
  'resources/list',
  'resources/templates/list',
  'resources/subscribe',
  'resources/unsubscribe',
  'prompts/list',
  'prompts/get',
  'completion/complete',
  'logging/setLevel',
]

/** JSON-RPC 错误码。 */
export const RPC_ERROR = {
  /** 请求不合规。 */
  invalidRequest: -32600,
  /** 方法不存在。 */
  methodNotFound: -32601,
  /** 参数不对。 */
  invalidParams: -32602,
  /** 宿主拒绝（这一轮不支持、不放行、太频繁、失败）。 */
  rejected: -32000,
} as const

/** 显示方式。这一轮只有行内。 */
export type DisplayMode = 'inline' | 'fullscreen' | 'pip'

/** 界面资源声明的外部域名（`_meta.ui.csp`）。 */
export interface ResourceCsp {
  connectDomains: string[]
  resourceDomains: string[]
  frameDomains: string[]
  baseUriDomains: string[]
}

/** 一个空的域名声明。 */
export function emptyCsp(): ResourceCsp {
  return { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] }
}

/** MCP 的工具调用结果（这个插件转交的部分）。 */
export interface CallToolResult {
  content: unknown[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
}
