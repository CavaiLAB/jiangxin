/**
 * 插件配置：服务条目、允许名单、各种上限。
 *
 * 服务条目和 DSH 的 MCP 管理器条目同形（只用 Streamable HTTP），多两个这个插件自己的：
 * appToolAllow（同时给模型和界面的、没声明 visibility 的工具，点名放行给界面调用）和 appToolDeny（界面一律调不动的工具）。
 * 插件启动时把条目交给 ctx.mcpManager.register，再用同一份条目建一条界面用的连接。
 */
import z from '@deepseek-ai/schemastery'
import { validateAllowlist, type DomainAllowlist } from './domains.ts'
import { assertTemplateSyntax } from './templates.ts'
import { isManageableServerName } from './tool-names.ts'

/** 一个服务。 */
export interface ServerConfig {
  transport: 'streamable-http'
  /** MCP 地址；可以带 `${credential:<引用名>}`。 */
  url: string
  /** 请求头；值可以带 `${credential:<引用名>}`。 */
  headers: Record<string, string>
  /** 每次连接的启动预算（毫秒）。 */
  startupTimeoutMs: number
  /** 界面代调工具、读资源的超时（毫秒）。 */
  toolCallTimeoutMs: number
  /**
   * 放行名单：同时给模型和界面的、没声明 visibility 的工具，在这里点了名才让界面调用（服务自己的工具名）。
   * 声明成只给界面的不用点名；声明了却不含 app 的（比如只给模型），点名也改不了。
   */
  appToolAllow: string[]
  /** 禁止名单：界面一律调不动的工具（服务自己的工具名），比声明和放行名单都优先。 */
  appToolDeny: string[]
}

/** 各种上限。 */
export interface Limits {
  /** 界面文档的字节上限。 */
  maxViewBytes: number
  /** 界面代调工具时入参的字节上限（JSON 序列化以后）。 */
  maxCallArgumentBytes: number
  /** 界面代调工具时结果的字节上限（JSON 序列化以后），超过就回错误。 */
  maxCallResultBytes: number
  /** 每个服务最多预读多少个界面资源（不同的地址）；超出的那些工具不显示界面。 */
  maxViewResources: number
  /** 截下的完整结果最多存几条。 */
  maxResultEntries: number
  /** 截下的完整结果存多少秒。 */
  resultTtlSeconds: number
  /** 单条完整结果的字节上限，超过就不存（界面只拿到文字）。 */
  maxResultBytes: number
  /** 每个服务每分钟允许界面发多少次工具调用和资源读取。 */
  callsPerMinute: number
  /** 每个服务每分钟记多少条界面日志，超出的丢掉。 */
  logsPerMinute: number
  /** 界面高度上限（像素）。 */
  maxFrameHeight: number
}

/** 右栏的「界面」页签。 */
export interface PanelConfig {
  /**
   * 当场发生的带界面的调用自动打开页签（窗口窄于 768px 时不开；用户在这个会话里自己收起右栏或关掉页签以后暂停，
   * 见 client/panel.ts）。缺省开。
   */
  autoOpen: boolean
}

export interface Config {
  /** 服务，按服务名。 */
  servers: Record<string, ServerConfig>
  /** 允许名单：界面资源声明的资源（resourceDomains）和连接（connectDomains）域名要在这里才放开。缺省为空。 */
  allowedDomains: string[]
  /** 允许名单：界面资源声明的 frame 域名（frameDomains）。缺省为空；放开的域名同时成了内框能导航去的地方。 */
  allowedFrameDomains: string[]
  /** 允许名单：界面资源声明的 base-uri 域名（baseUriDomains）。缺省为空。 */
  allowedBaseUriDomains: string[]
  limits: Limits
  panel: PanelConfig
  /**
   * 日志另抄一份到 DSH 进程的标准错误输出（每条一行，去掉控制字符）。缺省开：DSH 0.2.2-rc.5 的
   * Web 端不把插件的 ctx.logger 打到任何地方，不抄一份就看不到。
   */
  logToStderr: boolean
}

const ServerSchema: z<ServerConfig> = z.object({
  transport: z.union(['streamable-http'] as const).default('streamable-http'),
  url: z.string().required(),
  headers: z.dict(String).default({}),
  startupTimeoutMs: z.number().step(1).min(1000).max(300_000).default(20_000),
  toolCallTimeoutMs: z.number().step(1).min(1000).max(600_000).default(60_000),
  appToolAllow: z.array(String).default([]),
  appToolDeny: z.array(String).default([]),
}) as z<ServerConfig>

const LimitsSchema: z<Limits> = z.object({
  maxViewBytes: z.number().step(1).min(1024).max(32 * 1024 * 1024).default(5 * 1024 * 1024),
  maxCallArgumentBytes: z.number().step(1).min(256).max(4 * 1024 * 1024).default(64 * 1024),
  maxCallResultBytes: z.number().step(1).min(1024).max(32 * 1024 * 1024).default(5 * 1024 * 1024),
  maxViewResources: z.number().step(1).min(1).max(1000).default(32),
  maxResultEntries: z.number().step(1).min(1).max(10_000).default(200),
  resultTtlSeconds: z.number().step(1).min(10).max(86_400).default(1800),
  maxResultBytes: z.number().step(1).min(1024).max(32 * 1024 * 1024).default(1024 * 1024),
  callsPerMinute: z.number().step(1).min(1).max(10_000).default(60),
  logsPerMinute: z.number().step(1).min(1).max(10_000).default(30),
  maxFrameHeight: z.number().step(1).min(100).max(10_000).default(1200),
}) as z<Limits>

const PanelSchema: z<PanelConfig> = z.object({
  autoOpen: z.boolean().default(true),
}) as z<PanelConfig>

export const ConfigSchema: z<Config> = z.object({
  servers: z.dict(ServerSchema).default({}),
  allowedDomains: z.array(String).default([]),
  allowedFrameDomains: z.array(String).default([]),
  allowedBaseUriDomains: z.array(String).default([]),
  limits: LimitsSchema.default({} as Limits),
  panel: PanelSchema.default({} as PanelConfig),
  logToStderr: z.boolean().default(true),
}) as z<Config>

/** DSH 的服务名规则（dsh-mcp-client 的 SERVER_NAME_PATTERN）。 */
export const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
/** 工具名：MCP 规范建议的字符集，再宽一点认 `/`。 */
export const TOOL_NAME = /^[A-Za-z0-9_./-]{1,128}$/

/**
 * 解析好的配置再查一遍 schema 管不到的规则，不合格就抛错（插件起不来，错误写在 DSH 的日志里）。
 * @returns 规范化以后的允许名单（按类别）。
 */
export function validateConfig(config: Config): { allowlist: DomainAllowlist } {
  for (const [name, server] of Object.entries(config.servers)) {
    const where = `servers.${JSON.stringify(name)}`
    if (!SERVER_NAME.test(name)) throw new Error(`jx-mcp-apps：${where}：服务名只能用字母、数字、下划线和短横线，最长 32 个字符`)
    if (!isManageableServerName(name)) {
      throw new Error(`jx-mcp-apps：${where}：服务名里不能有连着的两个下划线，也不能以下划线结尾（不然它的工具名和别的服务的分不清）`)
    }
    assertTemplateSyntax(server.url, `${where}.url`)
    const probe = server.url.replace(/\$\{credential:[A-Za-z_][A-Za-z0-9_]*\}/g, 'x')
    let parsed: URL
    try {
      parsed = new URL(probe)
    } catch {
      throw new Error(`jx-mcp-apps：${where}.url 不是合法的地址`)
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`jx-mcp-apps：${where}.url 只认 http 和 https`)
    if (parsed.username !== '' || parsed.password !== '') throw new Error(`jx-mcp-apps：${where}.url 里不能带用户名和密码`)
    for (const [header, value] of Object.entries(server.headers)) {
      if (!HEADER_NAME.test(header)) throw new Error(`jx-mcp-apps：${where}.headers 里的名字 ${JSON.stringify(header.slice(0, 80))} 不合格`)
      assertTemplateSyntax(value, `${where}.headers.${header}`)
    }
    for (const key of ['appToolAllow', 'appToolDeny'] as const) {
      for (const tool of server[key]) {
        if (!TOOL_NAME.test(tool)) throw new Error(`jx-mcp-apps：${where}.${key} 里的 ${JSON.stringify(String(tool).slice(0, 80))} 不是合格的工具名`)
      }
    }
  }
  return {
    allowlist: {
      domains: validateAllowlist(config.allowedDomains, 'allowedDomains'),
      frameDomains: validateAllowlist(config.allowedFrameDomains, 'allowedFrameDomains'),
      baseUriDomains: validateAllowlist(config.allowedBaseUriDomains, 'allowedBaseUriDomains'),
    },
  }
}
