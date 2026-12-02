/** 测试共用的东西：假的界面连接、缺省配置、日志收集。 */
import type { ListedTool } from '../src/host/catalog.ts'
import { ConfigSchema, type Config, type Limits, type ServerConfig } from '../src/host/config.ts'
import type { Logger } from '../src/host/server-runtime.ts'
import type { UiSession, UiSessionFactory, UiSessionInput } from '../src/host/ui-session.ts'

/** 照 schema 的缺省值补齐配置。 */
export function config(input: Record<string, unknown>): Config {
  return ConfigSchema(input as unknown as Config)
}

/** 缺省的上限。 */
export const LIMITS: Limits = config({}).limits

/** 一个服务条目。 */
export function serverConfig(extra: Partial<ServerConfig> = {}): ServerConfig {
  return {
    transport: 'streamable-http',
    url: 'https://mcp.test/mcp',
    headers: { Authorization: 'Bearer ${credential:TEST_TOKEN}' },
    startupTimeoutMs: 1000,
    toolCallTimeoutMs: 1000,
    appToolAllow: ['plain'],
    appToolDeny: ['denied_tool'],
    ...extra,
  }
}

export const VIEW_HTML = '<!doctype html><html><body><p>界面</p></body></html>'

/**
 * 服务的工具列表：各种 visibility 和两种界面地址写法。
 * 界面能调的：app_only、app_only_view（声明了 app），plain（没声明，在放行名单里）；
 * show、legacy 没声明、也不在放行名单里，界面调不动；denied_tool 在禁止名单里；model_only 声明了只给模型。
 */
export const TOOLS: ListedTool[] = [
  { name: 'show', title: '显示', description: '带界面', inputSchema: { type: 'object', properties: { a: { type: 'string' } } }, _meta: { ui: { resourceUri: 'ui://t/app.html' } } },
  { name: 'legacy', _meta: { 'ui/resourceUri': 'ui://t/legacy.html' } },
  { name: 'app_only', _meta: { ui: { visibility: ['app'] } } },
  { name: 'denied_tool', _meta: { ui: { visibility: ['app'] } } },
  { name: 'model_only', _meta: { ui: { visibility: ['model'] } } },
  { name: 'plain' },
  { name: 'app_only_view', _meta: { ui: { resourceUri: 'ui://t/hidden.html', visibility: ['app'] } } },
]

/** 资源：新写法带 `_meta.ui`（有一条不合格的域名），旧写法用 blob、`_meta` 只在 resources/list 里。 */
export const RESOURCES: Record<string, Record<string, unknown>> = {
  'ui://t/app.html': {
    uri: 'ui://t/app.html',
    mimeType: 'text/html;profile=mcp-app',
    text: VIEW_HTML,
    _meta: {
      ui: {
        csp: { resourceDomains: ['https://cdn.test', 'javascript:alert(1)'], connectDomains: ['https://api.test; script-src *', 'https://api.test'] },
        prefersBorder: false,
        permissions: { camera: {}, clipboardWrite: {} },
      },
    },
  },
  'ui://t/legacy.html': {
    uri: 'ui://t/legacy.html',
    mimeType: 'text/html;profile=mcp-app',
    blob: Buffer.from(VIEW_HTML).toString('base64'),
  },
  'ui://t/hidden.html': { uri: 'ui://t/hidden.html', mimeType: 'text/html;profile=mcp-app', text: VIEW_HTML },
}

export const LISTED_RESOURCES = {
  resources: [
    { uri: 'ui://t/legacy.html', mimeType: 'text/html;profile=mcp-app', _meta: { ui: { csp: { resourceDomains: ['https://legacy.test'] } } } },
  ],
}

/** 假服务：记下每次连接用的地址和请求头、每次工具调用。 */
export class FakeServer {
  tools: ListedTool[] = TOOLS
  resources = RESOURCES
  failConnect: Error | undefined
  callError: Error | undefined
  /** 换掉工具调用的结果。 */
  callResult: ((name: string) => unknown) | undefined
  readonly opened: UiSessionInput[] = []
  readonly calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = []
  readonly sessions: Array<UiSession & { closed: boolean; input: UiSessionInput }> = []

  factory: UiSessionFactory = async (input) => {
    this.opened.push(input)
    if (this.failConnect !== undefined) throw this.failConnect
    const server = this
    const session = {
      closed: false,
      input,
      async listTools() { return server.tools },
      async listResources() { return LISTED_RESOURCES },
      async readResource(uri: string) {
        const item = server.resources[uri]
        if (item === undefined) throw new Error(`没有这个资源：${uri}`)
        return { contents: [item] }
      },
      async callTool(name: string, args: Record<string, unknown> | undefined) {
        server.calls.push({ name, args })
        if (server.callError !== undefined) throw server.callError
        if (server.callResult !== undefined) return server.callResult(name)
        return { content: [{ type: 'text', text: `called ${name}` }], structuredContent: { name } }
      },
      async close() { session.closed = true },
    }
    this.sessions.push(session)
    return session
  }
}

/** 收集日志。 */
export function collectLogs(): Logger & { lines: string[] } {
  const lines: string[] = []
  return {
    lines,
    info: message => { lines.push(`info ${message}`) },
    warn: message => { lines.push(`warn ${message}`) },
    error: message => { lines.push(`error ${message}`) },
  }
}

/** 等到条件成立（最多 2 秒）。 */
export async function until(check: () => boolean, what = '条件'): Promise<void> {
  const deadline = Date.now() + 2000
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`等了 2 秒，${what}还没成立`)
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}
