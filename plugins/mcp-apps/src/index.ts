/**
 * @jx/mcp-apps 的宿主一半：在 DSH 的对话里显示 MCP 服务带的界面（MCP Apps）。
 *
 * 做的事：
 *   1. 替配置里的每个服务向 DSH 登记（ctx.mcpManager.register），DSH 照常建连接、给模型登记工具；
 *   2. 用同一份条目另建一条「界面用的连接」（声明界面能力），拉带 `_meta` 的工具列表、读界面资源、替界面调工具；
 *   3. 只给界面调用的工具不让模型碰：按 agent 收紧工具列表，全局 guard 兜底（拒绝带名字和错误码）；
 *   4. 跟着 DSH 的工具管线记下带界面的调用走到了哪一步（执行完、结果不是错误以前界面不能代调工具、读资源），
 *      在 tools/result 钩子里截下完整结果（含 structuredContent），按会话和调用编号放在内存里；
 *   5. 开几条路由给浏览器一半：目录、界面（代理页）、代调工具、读资源、取结果、记日志。
 * 安全边界和消息表见 README.md。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import { createScope } from '@deepseek-ai/dsh-scope'
import { API } from './shared/protocol.ts'
import { ConfigSchema, validateConfig, type Config as ConfigType } from './host/config.ts'
import type { DshAgent } from './host/dsh-contracts.ts'
import { ModelToolGate } from './host/model-tools.ts'
import { ServerRuntime, type Logger } from './host/server-runtime.ts'
import { McpAppsService } from './host/service.ts'
import { openSdkSession } from './host/ui-session.ts'

/** Cordis 插件名。 */
export const name = 'jx-mcp-apps'

/** 用到的服务：路由、工具、MCP 管理器、凭据。agent 登记表另外按需取（见下面的 ctx.inject）。 */
export const inject = ['connection', 'tools', 'mcpManager', 'credentials']

/** 抄到标准错误输出的一行：控制字符换成空格，最长 2000 个字符。 */
function oneLine(message: string): string {
  const line = message.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
  return line.length > 2000 ? `${line.slice(0, 2000)}…` : line
}

/** 这一行能配的东西，见 README.md「配置」。 */
export const Config = ConfigSchema
export type Config = ConfigType

/**
 * @param ctx 插件上下文。
 * @param config 这一行的配置（见 README.md「配置」）。
 */
export function apply(ctx: Context, config: Config): void {
  const { allowlist } = validateConfig(config)
  // 日志一律当参数传：界面日志里的 % 不能被当成格式占位符。
  // DSH 0.2.2-rc.5 的 Web 端不把 ctx.logger 打出来，按配置另抄一份到标准错误输出（一条一行，去掉控制字符）。
  const mirror = (level: string, message: string): void => {
    if (!config.logToStderr) return
    process.stderr.write(`[${level}] ${oneLine(message)}\n`)
  }
  const logger: Logger = {
    info: (message) => { ctx.logger.info('%s', message); mirror('info', message) },
    warn: (message) => { ctx.logger.warn('%s', message); mirror('warn', message) },
    error: (message) => { ctx.logger.error('%s', message); mirror('error', message) },
  }

  let gate: ModelToolGate | undefined
  const runtimes = new Map<string, ServerRuntime>()
  for (const [serverName, server] of Object.entries(config.servers)) {
    runtimes.set(serverName, new ServerRuntime(serverName, server, {
      factory: openSdkSession,
      resolveCredential: async (ref) => {
        try {
          return (await ctx.credentials.resolve(ref as CredentialRef))?.value
        } catch {
          return undefined
        }
      },
      logger,
      limits: config.limits,
      onChange: () => gate?.reconcileAll(),
    }))
  }
  const service = new McpAppsService({
    runtimes,
    allowlist,
    limits: config.limits,
    panel: config.panel,
    logger,
    registeredToolNames: () => ctx.tools.definitions().map(definition => definition.name),
    knownServerNames: () => ctx.mcpManager.list().map(entry => entry.name),
  })

  // 1. 替每个服务向 DSH 登记。插件卸载时登记跟着撤销，DSH 收回这些工具。
  for (const [serverName, server] of Object.entries(config.servers)) {
    ctx.effect(() => ctx.mcpManager.register(serverName, {
      transport: 'streamable-http',
      url: server.url,
      headers: { ...server.headers },
      startupTimeoutMs: server.startupTimeoutMs,
    }), `jx-mcp-apps: 登记服务 ${serverName}`)
  }

  // 2. 界面用的连接跟着 DSH 那条走。
  ctx.on('mcp-manager/status', (serverName, status) => {
    void runtimes.get(serverName)?.onManagerStatus(status)
  })
  ctx.on('credentials/reference-updated', (ref) => {
    for (const runtime of runtimes.values()) void runtime.onCredentialUpdated(String(ref))
  })
  void Promise.resolve().then(() => {
    for (const { name: serverName, status } of ctx.mcpManager.list()) void runtimes.get(serverName)?.onManagerStatus(status)
  })
  ctx.effect(() => () => {
    for (const runtime of runtimes.values()) void runtime.dispose()
  }, 'jx-mcp-apps: 界面连接')

  // 3. 只给界面调用的工具：全局 guard 兜底（结构化的拒绝，对话记录里认得出）；按 agent 收紧（agent 登记表在的时候）。
  ctx.effect(() => ctx.tools.guard(exec => service.guardDenial(exec.name)), 'jx-mcp-apps: guard')
  ctx.inject(['agents', 'tools'], (inner) => {
    const current = new ModelToolGate({
      hiddenToolNames: () => service.hiddenToolNames(),
      denial: toolName => service.denial(toolName),
      createScope: (agent: DshAgent) => {
        const scope = createScope(inner, agent)
        return { restrict: deny => scope.ctx.tools.restrict({ deny }), dispose: () => scope.dispose() }
      },
      logger,
    })
    gate = current
    inner.on('agent/created', ({ agent }) => {
      current.addAgent(agent)
      return undefined
    }, { global: true })
    inner.on('agent/disposed', ({ agent }) => current.removeAgent(agent), { global: true })
    inner.on('tools/change', () => current.reconcileAll(), { global: true })
    for (const agent of inner.agents.list()) current.addAgent(agent)
    inner.effect(() => () => {
      if (gate === current) gate = undefined
      current.dispose()
    }, 'jx-mcp-apps: 收紧工具列表')
  })

  // 4. 带界面的调用走到了哪一步；截下完整结果。agent 的 id 就是会话编号。钩子里出错不能影响调用。
  const guarded = (what: string, fn: () => void): void => {
    try {
      fn()
    } catch (error) {
      logger.warn(`jx-mcp-apps：${what}出错：${service.redact(error instanceof Error ? error.message : String(error))}`)
    }
  }
  ctx.on('tools/pre-execute', (exec, next) => {
    guarded('记录调用', () => service.onPreExecute(exec.agent?.id ?? '', exec.callId, exec.name))
    return next()
  }, { global: true })
  ctx.on('tools/execute', (exec, next) => {
    guarded('记录调用', () => service.onExecute(exec.agent?.id ?? '', exec.callId, exec.name))
    return next()
  }, { global: true })
  ctx.on('tools/result', (exec, result) => {
    guarded('截结果', () => {
      const sessionId = exec.agent?.id ?? ''
      service.onResult(sessionId, exec.callId, exec.name, result.isError)
      service.captureResult(sessionId, exec.callId, exec.name, result.isError, result.value)
    })
    return undefined
  }, { global: true })

  // 5. 路由。
  const routes: Array<{ path: string; methods: Array<'GET' | 'POST'>; handle: (request: Request) => Promise<Response> }> = [
    { path: API.catalog, methods: ['GET'], handle: () => service.handleCatalog() },
    { path: API.view, methods: ['GET'], handle: request => service.handleView(request) },
    { path: API.call, methods: ['POST'], handle: request => service.handleCall(request) },
    { path: API.resource, methods: ['POST'], handle: request => service.handleResource(request) },
    { path: API.result, methods: ['GET'], handle: request => service.handleResult(request) },
    { path: API.log, methods: ['POST'], handle: request => service.handleLog(request) },
  ]
  for (const route of routes) {
    ctx.effect(() => ctx.connection.fetch.register({
      path: route.path,
      methods: route.methods,
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          return await route.handle(request)
        } catch (error) {
          logger.error(`jx-mcp-apps：路由 ${route.path} 出错：${service.redact(error instanceof Error ? error.message : String(error))}`)
          return new Response(JSON.stringify({ error: { code: 'failed', message: '宿主出错' } }), {
            status: 500,
            headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
          })
        }
      },
    }), `jx-mcp-apps: 路由 ${route.path}`)
  }
}
