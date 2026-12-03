import { readFileSync } from 'node:fs'
import { createMcpToolDefinition } from '@deepseek-ai/dsh-mcp-client'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { publicToolName } from '../../../plugins/mcp-apps/src/host/tool-names.ts'

export const name = 'jx-workspace-connectors'
export const inject = ['tools']
const manifestPath = '/etc/jiangxin/connectors.json'
const ticketPath = '/run/secrets/workspace-ticket'
const broker = 'http://workspace-portal:8081'
const codes = new Map([
  ['CONNECTION_NOT_ENABLED', [409, '请找工作空间管理员在「连接器」中启用这个连接器。']],
  ['CONNECTION_REQUIRED', [409, '请到「我的连接」连接这个账号，再回到对话重试。']],
  ['CONNECTION_REAUTH_REQUIRED', [409, '请到「我的连接」重新授权，再回到对话重试。']],
  ['CONNECTION_SCOPE_INSUFFICIENT', [409, '请找平台管理员核对授权范围，调整后到「我的连接」重新授权。']],
  ['CONNECTION_FLOW_STATE_INVALID', [422, '本次授权未完成，请从「我的连接」重新发起。']],
  ['CONNECTION_DENIED', [422, '授权被取消或拒绝，需要使用时请从「我的连接」重新发起。']],
  ['CONNECTION_ADDRESS_NOT_ALLOWED', [502, '请找平台管理员核对连接器登记的地址。']],
])
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const onlyKeys = (value, keys) => isObject(value) && Object.keys(value).every(key => keys.includes(key))

function readManifest() {
  const data = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (!onlyKeys(data, ['accountOrigin', 'connectors']) || !Array.isArray(data.connectors)) throw new Error('托管连接器清单无效')
  if (data.connectors.length === 0) return { entries: [] }
  const origin = new URL(data.accountOrigin)
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.href !== origin.origin + '/') throw new Error('托管连接器账号页源地址无效')
  const ids = new Set(), names = new Set(), entries = []
  for (const item of data.connectors) {
    if (!onlyKeys(item, ['id', 'tools']) || typeof item.id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(item.id) ||
        ids.has(item.id) || !Array.isArray(item.tools) || !item.tools.length) throw new Error('托管连接器登记无效或重复')
    ids.add(item.id)
    for (const tool of item.tools) {
      if (!onlyKeys(tool, ['name', 'description', 'inputSchema']) || typeof tool.name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name) ||
          typeof tool.description !== 'string' || !tool.description.trim() || tool.inputSchema?.type !== 'object') throw new Error('托管连接器需要工具名称、说明与对象入参')
      const name = publicToolName(item.id, tool.name)
      if (names.has(name)) throw new Error('托管连接器工具名重复')
      names.add(name)
      entries.push({ id: item.id, tool, name })
    }
  }
  return { entries, account: new URL('/login/account/connections', origin).href }
}

// 只解析 Kun 已登记的错误。其余错误响应的原始文本、查询与请求头不进对话或运行日志。
async function explain(reply, account) {
  if (reply.headers.get('content-type')?.split(';')[0].toLowerCase() === 'application/problem+json' && reply.body) {
    const reader = reply.body.getReader()
    let size = 0
    const pieces = []
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.length
        if (size > 16384) break
        pieces.push(value)
      }
      if (size <= 16384) {
        const problem = JSON.parse(Buffer.concat(pieces).toString('utf8'))
        const entry = codes.get(problem?.code)
        const kind = problem?.code === 'CONNECTION_ADDRESS_NOT_ALLOWED' ? 'protocol' : 'business'
        if (entry && entry[0] === reply.status && problem.status === reply.status &&
            problem.type === 'https://kun.zcclaw.cn/problems/' + kind + '/' + problem.code) {
          return problem.code + ' · ' + entry[1] + (entry[1].includes('「我的连接」') ? ' ' + account : '')
        }
      }
    } catch { /* 未识别的响应按 HTTP 状态处理。 */ }
    finally { await reader.cancel().catch(() => {}) }
  } else await reply.body?.cancel().catch(() => {})
  if (reply.status === 401) return '工作区登录会话已失效，请重新登录工作区。'
  if (reply.status === 429) return '连接器调用过于频繁，请稍后重试。'
  return '连接器暂时无法接通，请稍后重试或联系管理员。'
}

async function call(entry, args, signal, ticket, account) {
  const endpoint = new URL('/connectors/' + entry.id + '/mcp', broker)
  const idle = new AbortController()
  const timeout = AbortSignal.any([signal, idle.signal])
  let timer
  const progress = () => {
    clearTimeout(timer)
    timer = setTimeout(() => idle.abort(new Error('连接器等待响应超时，请稍后重试。')), 60000)
    timer.unref?.()
  }
  progress()
  // SDK 的独立请求计时器只能设整数毫秒。连接上的实效限制由上面的空闲计时器执行。
  const requestOptions = { signal: timeout, timeout: 2147483647, resetTimeoutOnProgress: true, onprogress: progress }
  let failure
  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: async (input, init) => {
      const request = new Request(input, init)
      if (request.url !== endpoint.href || !['GET', 'POST', 'DELETE'].includes(request.method)) throw new Error('托管连接器的目标无效')
      const headers = new Headers(request.headers)
      headers.set('Authorization', 'Bearer ' + ticket)
      const upstream = await fetch(request, { headers, credentials: 'omit', redirect: 'error', signal: AbortSignal.any([request.signal, timeout]) })
      progress()
      const reply = new Response(upstream.body?.pipeThrough(new TransformStream({
        transform(bytes, controller) { progress(); controller.enqueue(bytes) },
      })), { status: upstream.status, headers: upstream.headers })
      if (!reply.ok) {
        failure = await explain(reply, account)
        throw new Error(failure)
      }
      return reply
    },
  })
  const client = new Client({ name: 'jx-workspace-connectors', version: '1.0.0' }, { capabilities: {}, versionNegotiation: { mode: 'auto' } })
  try {
    await client.connect(transport, requestOptions)
    const result = await client.callTool({ name: entry.tool.name, arguments: args }, {
      ...requestOptions, toolDefinition: { name: entry.tool.name, inputSchema: entry.tool.inputSchema },
    })
    if (result.isError) {
      failure = '连接器未能完成这个工具调用，请检查输入或联系管理员。'
      throw new Error(failure)
    }
    return result
  } catch {
    timeout.throwIfAborted()
    throw new Error(failure ?? '连接器没有完成本次调用，请稍后重试或联系管理员。')
  } finally {
    if (transport.sessionId && !timeout.aborted) {
      const deadline = setTimeout(() => idle.abort(), 1500)
      try { await transport.terminateSession().catch(() => {}) } finally { clearTimeout(deadline) }
    }
    await client.close().catch(() => {})
    clearTimeout(timer)
  }
}

export function apply(ctx) {
  // 只接受镜像或只读部署挂载的清单。即使可写配置档另行登记同名工具，也只允许这里登记的实现执行。
  const approved = new Map()
  ctx.tools.guard(exec => {
    if (exec.name.startsWith('mcp__') && (!approved.has(exec.name) || ctx.tools.get(exec.name, exec.agent, exec.toolSet) !== approved.get(exec.name)))
      return '托管工作区只能调用管理员登记的连接器工具。'
  })
  try {
    const { entries, account } = readManifest()
    if (!entries.length) return
    const ticket = readFileSync(ticketPath, 'utf8').trim()
    if (ticket.length < 32 || ticket.length > 512 || /\s/.test(ticket)) throw new Error('托管实例票据无效')
    for (const entry of entries) {
      const definition = createMcpToolDefinition(ctx, {
        name: entry.name, rawName: entry.tool.name, description: entry.tool.description, inputSchema: entry.tool.inputSchema,
        call: (args, execution) => call(entry, args, execution.signal, ticket, account),
      })
      ctx.tools.register(definition)
      approved.set(entry.name, definition)
    }
  } catch {
    approved.clear()
    console.error('托管连接器清单或实例票据未能加载，本实例的连接器工具已停用。')
  }
}
