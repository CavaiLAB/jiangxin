/**
 * 用真的 DSH 工具服务（@deepseek-ai/dsh-tools）、真的 MCP SDK 和假连接器的界面夹具，把插件的宿主一半整个装起来：
 *   - 模型直接调只给界面调用的工具，会被插件挂在 DSH 全局的 guard 拒绝；
 *   - 目录核对完以前，这个服务的工具一律先拒绝（宁可先拦）；
 *   - 交给 DSH 登记的条目里是凭据模板，不是令牌；
 *   - 界面用的连接在 initialize 里声明了界面能力（SDK 确实把 capabilities.extensions 发出去了）。
 * DSH 的包只在发行目录里（distribution/node_modules），没装依赖时跳过。
 */
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const DSH = join(REPO, 'distribution', 'node_modules', '@deepseek-ai')
const CONNECTOR = join(REPO, 'tools', 'mock-connector', 'server.mjs')
const available = existsSync(join(DSH, 'dsh-tools', 'lib', 'index.js')) && existsSync(join(DSH, 'cordis', 'lib', 'index.js'))
const skip = available ? false : '发行目录没装依赖（cd distribution && npm ci --ignore-scripts），跳过'

interface Guarded { checkGuards(exec: { name: string }): { reason: string; info?: { name: string; code: string } } | undefined }

async function startConnector(token: string, log: string): Promise<{ child: ChildProcess; url: string }> {
  const child = spawn(process.execPath, [CONNECTOR], {
    env: { ...process.env, MOCK_CONNECTOR_TOKEN: token, MOCK_CONNECTOR_PORT: '0', MOCK_CONNECTOR_LOG: log, MOCK_CONNECTOR_APP_FIXTURE: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const url = await new Promise<string>((resolveUrl, reject) => {
    let out = ''
    child.stdout?.on('data', (chunk: Buffer) => {
      out += chunk.toString()
      const match = /http:\/\/127\.0\.0\.1:(\d+)\/mcp/.exec(out)
      if (match !== null) resolveUrl(match[0])
    })
    child.on('exit', code => reject(new Error(`假连接器提前退出：${code}`)))
  })
  return { child, url }
}

test('真的 DSH 工具服务里：只给界面调用的工具被全局 guard 拒绝，界面用的连接声明了界面能力', { skip, timeout: 30_000 }, async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'jx-mcp-apps-guard-'))
  const log = join(scratch, 'connector.jsonl')
  const token = randomBytes(18).toString('base64url')
  const { child, url } = await startConnector(token, log)
  const { Context } = await import(pathToFileURL(join(DSH, 'cordis', 'lib', 'index.js')).href)
  const { ToolsService } = await import(pathToFileURL(join(DSH, 'dsh-tools', 'lib', 'index.js')).href)
  const plugin = await import('../src/index.ts')
  const ctx = new Context()
  try {
    const registered: Array<{ name: string; entry: { headers: Record<string, string> } }> = []
    const routes = new Map<string, { fetch(request: Request): Promise<Response> }>()
    ctx.provide('systemPrompt', { tools: () => () => undefined })
    ctx.provide('mcpManager', {
      register: (name: string, entry: { headers: Record<string, string> }) => { registered.push({ name, entry }); return () => undefined },
      list: () => [],
    })
    ctx.provide('credentials', { resolve: async (ref: string) => (ref === 'TEST_TOKEN' ? { value: token } : undefined) })
    ctx.provide('connection', {
      fetch: {
        register: (route: { path: string; fetch(request: Request): Promise<Response> }) => {
          routes.set(route.path, route)
          return () => routes.delete(route.path)
        },
      },
    })
    await ctx.plugin(ToolsService)
    await ctx.plugin(plugin, {
      servers: { 'mock-connector': { url, headers: { Authorization: 'Bearer ${credential:TEST_TOKEN}' }, appToolDeny: ['fixture_denied'] } },
      allowedDomains: [],
      logToStderr: false,
    })
    await new Promise(resolveTick => setTimeout(resolveTick, 50))
    const tools = ctx.get('tools') as Guarded

    // 交给 DSH 登记的是模板，令牌不在配置里。
    assert.deepEqual(registered.map(entry => [entry.name, entry.entry.headers.Authorization]), [['mock-connector', 'Bearer ${credential:TEST_TOKEN}']])
    // 目录核对完以前：这个服务的工具一律先拒绝；别的工具不管。
    assert.match(tools.checkGuards({ name: 'mcp__mock-connector__show_fixture' })?.reason ?? '', /只给 MCP 服务自己的界面调用/)
    assert.equal(tools.checkGuards({ name: 'read' }), undefined)

    ctx.emit('mcp-manager/status', 'mock-connector', { state: 'connected' })
    const deadline = Date.now() + 10_000
    while (tools.checkGuards({ name: 'mcp__mock-connector__show_fixture' }) !== undefined) {
      if (Date.now() > deadline) throw new Error('等了 10 秒，界面用的连接还没建好目录')
      await new Promise(resolveTick => setTimeout(resolveTick, 50))
    }
    for (const name of ['fixture_echo', 'fixture_denied']) {
      const denial = tools.checkGuards({ name: `mcp__mock-connector__${name}` })
      assert.match(denial?.reason ?? '', /只给 MCP 服务自己的界面调用/, name)
      assert.deepEqual(denial?.info, { name: 'JxMcpAppsGuardError', code: 'JX_MCP_APPS_TOOL_DENIED' }, `${name}：拒绝带名字和错误码`)
    }
    for (const name of ['show_fixture', 'show_fixture_legacy', 'fixture_model_only', 'fixture_both', 'whoami', 'echo']) {
      assert.equal(tools.checkGuards({ name: `mcp__mock-connector__${name}` }), undefined, name)
    }

    // 目录路由：带界面的工具都在、现在能显示。
    const catalog = await (await routes.get('/api/jx-mcp-apps/catalog')!.fetch(new Request('http://dsh.test/api/jx-mcp-apps/catalog'))).json() as {
      views: Array<{ toolName: string; state: string }>
    }
    assert.deepEqual(catalog.views.map(view => [view.toolName, view.state]), [
      ['mcp__mock-connector__show_fixture', 'ready'],
      ['mcp__mock-connector__show_fixture_legacy', 'ready'],
      ['mcp__mock-connector__show_fixture_early_nav', 'ready'],
    ])

    // 界面用的连接：带着令牌（服务端校验通过），initialize 里声明了界面能力。
    const lines = readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>)
    const init = lines.find(line => (line.clientInfo as { name?: string } | undefined)?.name === 'jx-mcp-apps')
    assert.ok(init, '假连接器收到了界面用的连接的 initialize')
    assert.equal(init.auth, 'ok')
    assert.deepEqual(init.clientCapabilities, { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } })
    assert.ok(!readFileSync(log, 'utf8').includes(token), '假连接器的日志里没有令牌')
  } finally {
    await ctx.fiber.dispose()
    child.kill('SIGTERM')
    rmSync(scratch, { recursive: true, force: true })
  }
})
