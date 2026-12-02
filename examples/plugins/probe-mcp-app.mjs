#!/usr/bin/env node
// 绕开 DSH，直接对一个 MCP 服务发 JSON-RPC，看它的 MCP App（连接器带的界面）在协议上长什么样。
// 客户端分两种身份各走一遍：不声明界面能力（和 DSH 0.2.2-rc.5 一样，capabilities 是空对象），
// 和声明界面能力（capabilities.extensions["io.modelcontextprotocol/ui"]）。每遍都发
// initialize、tools/list、tools/call create_view、resources/list、resources/read，最后比较两遍的差别。
// 只用 Node 自带模块。记录见同目录的 mcp-app-observation.md。
//
// 用法：node examples/plugins/probe-mcp-app.mjs [--url http://127.0.0.1:3001/mcp] [--out <结果.json>]

import { writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'

const argv = process.argv.slice(2)
const arg = (name, fallback) => {
  const index = argv.indexOf(`--${name}`)
  return index === -1 ? fallback : argv[index + 1]
}
const url = arg('url', 'http://127.0.0.1:3001/mcp')
const out = arg('out')
const UI_EXTENSION = 'io.modelcontextprotocol/ui'
const UI_MIME = 'text/html;profile=mcp-app'

let nextId = 1
/** 发一条 JSON-RPC。服务端可能回 JSON，也可能回 SSE（text/event-stream），两种都认。 */
async function rpc(method, params, session) {
  const id = nextId++
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(session.id ? { 'mcp-session-id': session.id } : {}),
      ...(session.protocolVersion ? { 'mcp-protocol-version': session.protocolVersion } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  session.id ??= response.headers.get('mcp-session-id') ?? undefined
  const type = response.headers.get('content-type') ?? ''
  const text = await response.text()
  let message
  if (type.includes('text/event-stream')) {
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue
      const candidate = JSON.parse(line.slice(5).trim())
      if (candidate.id === id) message = candidate
    }
  } else if (text !== '') {
    message = JSON.parse(text)
  }
  return { status: response.status, contentType: type.split(';')[0], message }
}

async function notify(method, session) {
  await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(session.id ? { 'mcp-session-id': session.id } : {}),
      ...(session.protocolVersion ? { 'mcp-protocol-version': session.protocolVersion } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', method }),
  })
}

const ELEMENTS = JSON.stringify([
  { type: 'cameraUpdate', width: 400, height: 300, x: 0, y: 0 },
  { type: 'rectangle', id: 'r1', x: 100, y: 110, width: 200, height: 80, backgroundColor: '#a5d8ff', fillStyle: 'solid', label: { text: '探测', fontSize: 18 } },
])

async function run(label, capabilities) {
  const session = {}
  const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities, clientInfo: { name: 'jx-mcp-app-probe', version: '0.1.0' } }, session)
  session.protocolVersion = init.message?.result?.protocolVersion
  await notify('notifications/initialized', session)
  const tools = await rpc('tools/list', {}, session)
  const call = await rpc('tools/call', { name: 'create_view', arguments: { elements: ELEMENTS } }, session)
  const resources = await rpc('resources/list', {}, session)
  const uiUri = tools.message?.result?.tools?.find((tool) => tool.name === 'create_view')?._meta?.ui?.resourceUri
  const read = uiUri === undefined ? undefined : await rpc('resources/read', { uri: uiUri }, session)
  const content = read?.message?.result?.contents?.[0]
  return {
    label,
    declaredCapabilities: capabilities,
    initialize: {
      status: init.status,
      contentType: init.contentType,
      protocolVersion: init.message?.result?.protocolVersion,
      serverInfo: init.message?.result?.serverInfo,
      capabilities: init.message?.result?.capabilities,
      sessionId: session.id ? '（有）' : '（无，无状态）',
    },
    tools: (tools.message?.result?.tools ?? []).map((tool) => ({
      name: tool.name,
      title: tool.title,
      _meta: tool._meta,
      annotations: tool.annotations,
      inputSchemaKeys: Object.keys(tool.inputSchema?.properties ?? {}),
    })),
    createView: {
      status: call.status,
      isError: call.message?.result?.isError ?? false,
      contentTypes: (call.message?.result?.content ?? []).map((block) => block.type),
      textHead: call.message?.result?.content?.[0]?.text?.split('\n')[0]?.replace(/"[0-9a-f]{18}"/, '"<检查点编号>"'),
      structuredContentKeys: Object.keys(call.message?.result?.structuredContent ?? {}),
      _meta: call.message?.result?._meta,
      error: call.message?.error,
    },
    resourcesList: {
      status: resources.status,
      resources: resources.message?.result?.resources,
      error: resources.message?.error,
    },
    resourcesRead: read === undefined ? null : {
      status: read.status,
      uri: content?.uri,
      mimeType: content?.mimeType,
      textBytes: content?.text === undefined ? null : Buffer.byteLength(content.text),
      textHead: content?.text?.slice(0, 60),
      _meta: content?._meta,
      error: read.message?.error,
    },
  }
}

const without = await run('不声明界面能力（capabilities: {}，DSH 0.2.2-rc.5 的做法）', {})
const withUi = await run('声明界面能力', { extensions: { [UI_EXTENSION]: { mimeTypes: [UI_MIME] } } })

/** 两遍逐项比较，忽略声明的能力本身。 */
const sections = ['initialize', 'tools', 'createView', 'resourcesList', 'resourcesRead']
const differences = sections.filter((key) => !isDeepStrictEqual(without[key], withUi[key]))
const result = { url, probedAt: new Date().toISOString(), runs: [without, withUi], differences }
if (out !== undefined) writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify(result, null, 2))
