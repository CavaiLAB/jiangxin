/**
 * 和官方的 MCP Apps 定义对一遍：常量、方法名，以及消息桥实际发出的每一种消息都能通过官方的 schema。
 * 官方包（@modelcontextprotocol/ext-apps）只是开发依赖，运行时不用它。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as official from '@modelcontextprotocol/ext-apps/app-bridge'
import { AppBridge, type JsonRpcMessage } from '../src/client/bridge.ts'
import { STYLE_VARIABLES, buildHostContext } from '../src/shared/host-context.ts'
import {
  LATEST_PROTOCOL_VERSION, METHOD, PROTOCOL_VERSIONS, RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY, emptyCsp,
} from '../src/shared/mcp-apps.ts'

test('常量和方法名和官方的一致；官方支持的版本我们都认，另外还认 2025-11-21', () => {
  assert.equal(RESOURCE_MIME_TYPE, official.RESOURCE_MIME_TYPE)
  assert.equal(RESOURCE_URI_META_KEY, official.RESOURCE_URI_META_KEY)
  assert.equal(LATEST_PROTOCOL_VERSION, official.LATEST_PROTOCOL_VERSION)
  for (const version of official.SUPPORTED_PROTOCOL_VERSIONS) assert.ok((PROTOCOL_VERSIONS as readonly string[]).includes(version), version)
  assert.ok((PROTOCOL_VERSIONS as readonly string[]).includes('2025-11-21'))
  assert.deepEqual({
    initialize: METHOD.initialize, initialized: METHOD.initialized, sizeChanged: METHOD.sizeChanged, toolInput: METHOD.toolInput,
    toolInputPartial: METHOD.toolInputPartial, toolResult: METHOD.toolResult, toolCancelled: METHOD.toolCancelled,
    hostContextChanged: METHOD.hostContextChanged, resourceTeardown: METHOD.resourceTeardown, requestTeardown: METHOD.requestTeardown,
    requestDisplayMode: METHOD.requestDisplayMode, openLink: METHOD.openLink, message: METHOD.message, downloadFile: METHOD.downloadFile,
    sandboxProxyReady: METHOD.sandboxProxyReady, sandboxResourceReady: METHOD.sandboxResourceReady,
  }, {
    initialize: official.INITIALIZE_METHOD, initialized: official.INITIALIZED_METHOD, sizeChanged: official.SIZE_CHANGED_METHOD,
    toolInput: official.TOOL_INPUT_METHOD, toolInputPartial: official.TOOL_INPUT_PARTIAL_METHOD, toolResult: official.TOOL_RESULT_METHOD,
    toolCancelled: official.TOOL_CANCELLED_METHOD, hostContextChanged: official.HOST_CONTEXT_CHANGED_METHOD,
    resourceTeardown: official.RESOURCE_TEARDOWN_METHOD, requestTeardown: official.REQUEST_TEARDOWN_METHOD,
    requestDisplayMode: official.REQUEST_DISPLAY_MODE_METHOD, openLink: official.OPEN_LINK_METHOD, message: official.MESSAGE_METHOD,
    downloadFile: official.DOWNLOAD_FILE_METHOD, sandboxProxyReady: official.SANDBOX_PROXY_READY_METHOD,
    sandboxResourceReady: official.SANDBOX_RESOURCE_READY_METHOD,
  })
  assert.ok(official.McpUiUpdateModelContextRequestSchema.safeParse({ method: METHOD.updateModelContext, params: { content: [] } }).success)
})

test('消息桥发出的每一种消息都能通过官方的 schema（两个协议版本）', async () => {
  for (const protocolVersion of PROTOCOL_VERSIONS) {
    const posted: JsonRpcMessage[] = []
    const bridge = new AppBridge({
      post: message => { posted.push(message) },
      hostInfo: { name: 'jx-mcp-apps', version: '0.1.0' },
      csp: { ...emptyCsp(), resourceDomains: ['https://esm.sh'], connectDomains: ['https://esm.sh'] },
      hostContext: () => ({ theme: 'dark', displayMode: 'inline', availableDisplayModes: ['inline'], containerDimensions: { width: 600, maxHeight: 1200 } }),
      callTool: async () => ({ content: [] }),
      readResource: async () => ({ contents: [] }),
      log: () => undefined,
      onSize: () => undefined,
      maxCallArgumentBytes: 1024,
      partialIntervalMs: 0,
    })
    const initialize = { jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: { protocolVersion, appInfo: { name: 'app', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline'] } } }
    assert.ok(official.McpUiInitializeRequestSchema.safeParse(initialize).success, '样例请求本身合规')
    bridge.receive(initialize)
    bridge.receive({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} })
    bridge.setToolInputPartial({ elements: '[{"type":"rect' })
    bridge.setToolInput({ elements: '[]' })
    bridge.setToolResult({ content: [{ type: 'text', text: 'ok' }], structuredContent: { checkpointId: 'x' } })
    bridge.setHostContext({ theme: 'light' })
    bridge.receive({ jsonrpc: '2.0', id: 2, method: 'ui/request-display-mode', params: { mode: 'fullscreen' } })
    bridge.teardown()
    const find = (predicate: (message: JsonRpcMessage) => boolean) => {
      const found = posted.find(predicate)
      assert.ok(found, '应当发出这条消息')
      return found
    }
    const parse = (schema: { safeParse: (value: unknown) => { success: boolean; error?: unknown } }, value: unknown, what: string) => {
      const result = schema.safeParse(value)
      assert.ok(result.success, `${protocolVersion} ${what}：${JSON.stringify(result.error)}`)
    }
    parse(official.McpUiInitializeResultSchema, find(message => message.id === 1).result, 'initialize 的回复')
    parse(official.McpUiToolInputPartialNotificationSchema, find(message => message.method === official.TOOL_INPUT_PARTIAL_METHOD), 'tool-input-partial')
    parse(official.McpUiToolInputNotificationSchema, find(message => message.method === official.TOOL_INPUT_METHOD), 'tool-input')
    parse(official.McpUiToolResultNotificationSchema, find(message => message.method === official.TOOL_RESULT_METHOD), 'tool-result')
    parse(official.McpUiHostContextChangedNotificationSchema, find(message => message.method === official.HOST_CONTEXT_CHANGED_METHOD), 'host-context-changed')
    parse(official.McpUiRequestDisplayModeResultSchema, find(message => message.id === 2).result, 'request-display-mode 的回复')
    parse(official.McpUiResourceTeardownRequestSchema, find(message => message.method === official.RESOURCE_TEARDOWN_METHOD), 'resource-teardown')
  }
  const cancelled: JsonRpcMessage[] = []
  const bridge = new AppBridge({
    post: message => { cancelled.push(message) }, hostInfo: { name: 'x', version: '1' }, csp: emptyCsp(), hostContext: () => ({}),
    callTool: async () => ({ content: [] }), readResource: async () => ({ contents: [] }), log: () => undefined, onSize: () => undefined, maxCallArgumentBytes: 1,
  })
  bridge.receive({ jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: { protocolVersion: LATEST_PROTOCOL_VERSION } })
  bridge.receive({ jsonrpc: '2.0', method: 'ui/notifications/initialized' })
  bridge.setToolCancelled('用户拒绝了这次调用')
  const message = cancelled.find(entry => entry.method === official.TOOL_CANCELLED_METHOD)
  assert.ok(official.McpUiToolCancelledNotificationSchema.safeParse(message).success)
  // 只能显示的界面（放开了 frame 域名）：握手的回复不声明代调能力，也合规
  const displayOnly: JsonRpcMessage[] = []
  const framed = new AppBridge({
    post: entry => { displayOnly.push(entry) }, hostInfo: { name: 'x', version: '1' }, csp: { ...emptyCsp(), frameDomains: ['https://frames.test'] },
    hostContext: () => ({}), callTool: async () => ({ content: [] }), readResource: async () => ({ contents: [] }), log: () => undefined,
    onSize: () => undefined, maxCallArgumentBytes: 1,
  })
  framed.receive({ jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: { protocolVersion: LATEST_PROTOCOL_VERSION } })
  assert.ok(official.McpUiInitializeResultSchema.safeParse(displayOnly.find(entry => entry.id === 1)?.result).success)
})

test('握手时给的宿主上下文（深浅色、视觉变量、尺寸、语言等）能通过官方的 schema', () => {
  const variables = Object.fromEntries([...STYLE_VARIABLES.map(([key]) => [key, '#123456']), ['--font-sans', 'system-ui, sans-serif']])
  const context = buildHostContext(
    { theme: 'dark', variables, locale: 'zh-CN', timeZone: 'Asia/Shanghai', touch: false, hover: true },
    { toolInfo: { name: 'create_view', inputSchema: { type: 'object' } }, width: 640.4, maxHeight: 1200 },
  )
  assert.deepEqual(context.containerDimensions, { width: 640, maxHeight: 1200 })
  assert.deepEqual(context.toolInfo, { tool: { name: 'create_view', inputSchema: { type: 'object' } } })
  const result = official.McpUiHostContextSchema.safeParse(context)
  assert.ok(result.success, JSON.stringify(result.error))
})
