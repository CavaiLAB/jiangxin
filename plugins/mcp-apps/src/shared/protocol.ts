/**
 * 宿主一半和浏览器一半之间的接口：路径、请求和响应的形状、错误码。两半共用这一份。
 * 路由都是 DSH 的精确路径 HTTP 路由（ctx.connection.fetch.register），只有实例的主人能访问。
 */
import type { CallToolResult, ResourceCsp } from './mcp-apps.ts'

/** 接口路径。 */
export const API = {
  /** GET：目录，哪些工具带界面、现在能不能显示。 */
  catalog: '/api/jx-mcp-apps/catalog',
  /** GET ?tool=<工具名>：代理页（界面文档嵌在里面），给 iframe 的 src 用。 */
  view: '/api/jx-mcp-apps/view',
  /** POST：界面要调同一个服务的工具。 */
  call: '/api/jx-mcp-apps/call',
  /** POST：界面要读同一个服务的资源。 */
  resource: '/api/jx-mcp-apps/resource',
  /** GET ?tool=<工具名>&callId=<调用编号>&sessionId=<会话>：当场截下的完整结果。 */
  result: '/api/jx-mcp-apps/result',
  /** POST：界面发的日志（notifications/message），只记进宿主日志。 */
  log: '/api/jx-mcp-apps/log',
} as const

/** 一个服务为什么现在显示不了界面。 */
export type UnavailableReason =
  | 'connecting'
  | 'waiting-credentials'
  | 'disconnected'
  | 'failed'
  | 'resource-invalid'

/** 目录里的一条：一个带界面的工具。 */
export interface CatalogView {
  /** 模型看到的工具名（也是对话记录里的工具名），形如 mcp__<服务>__<工具>。 */
  toolName: string
  /** 服务名。 */
  server: string
  /** 服务自己的工具名。 */
  tool: string
  /** ready：现在能显示；unavailable：显示不了，原因见 reason。 */
  state: 'ready' | 'unavailable'
  reason?: UnavailableReason
  /** 界面资源声明了、但允许名单里没有的外部域名。 */
  missingDomains: string[]
  /** 实际生效的外部域名：声明的与允许名单的交集。 */
  csp: ResourceCsp
  /** 界面希望宿主给它画边框（`_meta.ui.prefersBorder`）；没声明时为空。 */
  prefersBorder?: boolean
  /** 工具定义里给界面看的部分（hostContext.toolInfo.tool）。 */
  toolInfo?: { name: string; title?: string; description?: string; inputSchema: Record<string, unknown> }
}

/** GET catalog 的响应。 */
export interface CatalogResponse {
  views: CatalogView[]
  /** 界面高度上限（像素）。 */
  maxFrameHeight: number
  /** 界面代调工具时入参的字节上限（浏览器一半先挡一道，宿主一半再查一遍）。 */
  maxCallArgumentBytes: number
  /** 右栏「界面」页签的设置。 */
  panel: {
    /** 当场发生的带界面的调用自动打开页签（用户自己收起右栏或关掉页签以后暂停，见 client/panel.ts）。 */
    autoOpen: boolean
  }
}

/** 产生界面的那一次工具调用：宿主据此认出是哪个服务、那次调用走到了哪一步。 */
export interface ViewCallRef {
  /** 产生这个界面的工具（对话记录里的工具名）。 */
  tool: string
  /** 那次调用的编号。 */
  callId: string
  /** 那次调用所在的会话。 */
  sessionId: string
}

/** POST call 的请求。 */
export interface CallRequest extends ViewCallRef {
  /** 要调的工具：服务自己的工具名。 */
  name: string
  arguments?: Record<string, unknown>
}

/** POST resource 的请求。 */
export interface ResourceRequest extends ViewCallRef {
  uri: string
}

/** POST log 的请求。 */
export interface LogRequest {
  tool: string
  level: string
  logger?: string
  data: unknown
}

/** 成功的响应。 */
export interface OkResponse<T> {
  result: T
}

/** 资源读取的结果。 */
export interface ResourceResult {
  contents: unknown[]
}

export type { CallToolResult }

/** 错误码。错误信息是给人看的中文，不带内部细节。 */
export const ERROR_CODE = {
  invalid: 'invalid',
  notFound: 'not-found',
  denied: 'denied',
  /** 产生界面的那次调用还没有成功的结果：还没做完，或者结果是错误（被拒绝、取消、拦下，或者工具自己出错）。 */
  notReady: 'not-ready',
  /** 界面实际生效的 CSP 里放开了 frame 域名：这个界面只能显示，不能代调工具、读资源。 */
  displayOnly: 'display-only',
  unavailable: 'unavailable',
  rateLimited: 'rate-limited',
  tooLarge: 'too-large',
  failed: 'failed',
} as const

export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE]

/** 失败的响应。 */
export interface ApiError {
  error: { code: ErrorCode; message: string }
}

/** 浏览器一半在 iframe 上做的标记，测试和排查时用。 */
export const FRAME_ATTRIBUTE = 'data-jx-mcp-app-frame'

/**
 * 代理页发给宿主页的控制消息的键：`{ [PROXY_MESSAGE_KEY]: 'inner-navigated' }` 表示里面放界面的框又加载了一次
 * （被导航走了，或者往外导航被拦下以后换成了出错页），代理页已经停止转发。界面自己也发得出同样的消息，
 * 那只会让它自己被拆掉。
 */
export const PROXY_MESSAGE_KEY = 'jx-mcp-apps-proxy'
