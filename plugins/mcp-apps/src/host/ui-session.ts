/**
 * 界面用的那条 MCP 连接：用 DSH 自己带的 MCP SDK（@modelcontextprotocol/client 2.2.0，运行时从 DSH 的安装目录取）。
 *
 * 和 DSH 自己那条连接的区别：
 *   - initialize 里声明界面能力（capabilities.extensions["io.modelcontextprotocol/ui"]）；
 *   - 拿完整的工具列表（含 `_meta`），读界面资源，替界面调工具；
 *   - 不给模型登记任何工具。
 * 令牌只在内存里：展开以后的请求头只交给传输层，断开时一起丢掉。
 */
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { RESOURCE_MIME_TYPE, UI_EXTENSION_ID } from '../shared/mcp-apps.ts'
import type { ListedTool } from './catalog.ts'

/** 一条打开的连接。 */
export interface UiSession {
  listTools(timeoutMs: number): Promise<ListedTool[]>
  listResources(timeoutMs: number): Promise<unknown>
  readResource(uri: string, timeoutMs: number): Promise<unknown>
  callTool(name: string, args: Record<string, unknown> | undefined, timeoutMs: number): Promise<unknown>
  close(): Promise<void>
}

/** 打开连接要的东西。 */
export interface UiSessionInput {
  url: string
  headers: Record<string, string>
  timeoutMs: number
  /** 连接意外断开时调用（主动 close 不算）。 */
  onClose: () => void
  /** 服务通知工具列表变了。 */
  onToolsChanged: () => void
}

/** 打开连接的办法（测试时换成假的）。 */
export type UiSessionFactory = (input: UiSessionInput) => Promise<UiSession>

/** 插件的版本，写进 clientInfo。 */
const CLIENT_INFO = { name: 'jx-mcp-apps', version: '0.1.0' }

/** 用 MCP SDK 打开一条连接。 */
export const openSdkSession: UiSessionFactory = async (input) => {
  // SDK 的类型里客户端能力没有 extensions 字段，但会原样发给服务端（假连接器的日志里看得到）。
  const capabilities = { extensions: { [UI_EXTENSION_ID]: { mimeTypes: [RESOURCE_MIME_TYPE] } } } as Record<string, unknown>
  const client = new Client(CLIENT_INFO, {
    capabilities,
    versionNegotiation: { mode: 'auto' },
    listChanged: { tools: { autoRefresh: false, debounceMs: 200, onChanged: () => input.onToolsChanged() } },
  } as ConstructorParameters<typeof Client>[1])
  let closing = false
  client.onclose = () => {
    if (!closing) input.onClose()
  }
  const transport = new StreamableHTTPClientTransport(new URL(input.url), { requestInit: { headers: input.headers } })
  const connected = client.connect(transport)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      connected,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`连接超过 ${input.timeoutMs} 毫秒没有完成`)), input.timeoutMs)
      }),
    ])
  } catch (error) {
    closing = true
    await client.close().catch(() => undefined)
    throw error
  } finally {
    clearTimeout(timer)
  }
  return {
    async listTools(timeoutMs) {
      const result = await client.listTools(undefined, { cacheMode: 'refresh', timeout: timeoutMs })
      return result.tools as unknown as ListedTool[]
    },
    async listResources(timeoutMs) {
      if (client.getServerCapabilities()?.resources === undefined) return { resources: [] }
      return client.listResources(undefined, { cacheMode: 'bypass', timeout: timeoutMs })
    },
    async readResource(uri, timeoutMs) {
      // bypass：不进 SDK 的缓存。界面的 HTML 每次都从服务端现读。
      return client.readResource({ uri }, { cacheMode: 'bypass', timeout: timeoutMs })
    },
    async callTool(name, args, timeoutMs) {
      return client.callTool(args === undefined ? { name } : { name, arguments: args }, { timeout: timeoutMs })
    },
    async close() {
      closing = true
      await client.close()
    },
  }
}
