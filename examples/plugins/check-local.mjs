#!/usr/bin/env node
// run-local.sh 的检查部分：经 DSH Web 端的接口驱动对话，再对着假模型和假连接器的日志判断结果。
// 只用 Node 自带模块。一般不单独跑，由 run-local.sh 按阶段调用：
//
//   config               合成配置：叠上导入补丁前后各跑一次 --dump-config，原有的行一行不差，只多出导入的行
//   positive             凭据库里有令牌：技能目录、工具列表、skill、read_me、create_view、whoami、MCP 资源
//   no-credential        凭据库里没有令牌：假连接器的工具不出现、服务端收不到请求，其余照常
//   wrong-credential     运行中换成错的令牌：服务端回 401，DSH 退避重连，工具仍不出现
//   credential-restored  运行中换回对的令牌：不重启就连上，whoami 认出的令牌指纹对得上
//   github-401           （要联网，默认不跑）不带令牌请求 GitHub 的远程服务，应得 401
//
// 环境变量（run-local.sh 会设好）：
//   JX_DSH_URL            DSH 打印的带令牌的地址（只用来换会话 cookie，不写进结果）
//   MODEL_LOG             假模型的请求日志（要 MOCK_MODEL_LOG_BODY=1，日志里才有工具定义和工具结果的全文）
//   CONNECTOR_LOG         假连接器的请求日志
//   EXPECTED_FINGERPRINT  假连接器期望的令牌的指纹（sha256:前 12 位），不传令牌本身
//   RESULTS_DIR           每个阶段的结果写成 <阶段>.json
//   JX_EXTRA_PATCHES      config 阶段用：导入器生成的补丁
//   EXAMPLE_ELEMENTS      positive 阶段用：create_view 要画的元素（JSON 文件）
// 退出码：0 这一阶段的检查都通过；1 有没通过的；2 用法或环境错误。

import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const phase = process.argv[2]
const env = process.env
const resultsDir = env.RESULTS_DIR ?? join(ROOT, 'distribution', '.dev', 'plugin-sample', 'results')
const checks = []
const facts = {}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), ...(detail === undefined ? {} : { detail }) })
}

function need(name) {
  if (!env[name]) {
    console.error(`check-local: 缺环境变量 ${name}`)
    process.exit(2)
  }
  return env[name]
}

// ---------------------------------------------------------------------------
// 日志

function readJsonl(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '').map((line) => JSON.parse(line))
}

const textOf = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((part) => part?.text ?? '').join('') : '')

/** 某一轮的假模型请求：请求体里有这一轮的标记、带工具（不算会话标题这类辅助请求）。 */
function turnEntries(marker) {
  return readJsonl(need('MODEL_LOG')).filter((entry) =>
    (entry.tools?.length ?? 0) > 0
    && (entry.body?.messages ?? []).some((message) => message.role === 'user' && textOf(message.content).includes(marker)))
}

/** 从这一轮最后一个请求的消息里配出每次工具调用：工具名、参数、回给模型的结果。 */
function toolCallsOf(entry) {
  const messages = entry.body.messages
  const names = new Map()
  for (const message of messages) {
    for (const call of message.tool_calls ?? []) names.set(call.id, { name: call.function.name, args: call.function.arguments })
  }
  return messages.filter((message) => message.role === 'tool').map((message) => ({
    ...(names.get(message.tool_call_id) ?? { name: '?', args: '' }),
    result: textOf(message.content),
  }))
}

// ---------------------------------------------------------------------------
// DSH Web 端的接口：POST /api/<命名空间>/<方法>，请求体是 client-request 信封，参数放在 payload.args 里

let cookie
async function api(method, args) {
  const url = new URL(need('JX_DSH_URL'))
  if (cookie === undefined) {
    // 带令牌打开根地址，换到会话 cookie（和浏览器第一次打开时一样）。
    const response = await fetch(url, { redirect: 'manual' })
    cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
    if (cookie === '') throw new Error(`拿令牌换 cookie 失败：HTTP ${response.status}`)
  }
  const response = await fetch(`${url.origin}/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args } }),
  })
  const body = await response.json()
  if (body?.result?.ok !== true) throw new Error(`${method} 失败：${JSON.stringify(body?.result?.error ?? body).slice(0, 300)}`)
  return body.result.value
}

/** 新开一个会话，发一句话；返回这一轮的标记。 */
async function say(lines) {
  const marker = `检查轮次 ${phase} ${randomUUID().slice(0, 8)}`
  const { sessionId } = await api('session/create', { request: {} })
  await api('session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: [marker, ...lines].join('\n') }] },
  })
  return marker
}

const DONE = new Set(['mock-call-done', 'mock-call-unknown-tool', 'mock-call-bad-args'])

/** 等这一轮结束（假模型回了文字），返回这一轮的全部请求。 */
async function waitTurn(marker, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const entries = turnEntries(marker)
    if (entries.some((entry) => DONE.has(entry.decision?.reason))) return entries
    await sleep(300)
  }
  throw new Error(`等了 ${timeoutMs / 1000} 秒，这一轮没有结束：${marker}`)
}

/** 反复发探测的话，直到给模型的工具列表里有 want 里的全部工具（MCP 服务连上要一点时间）。 */
async function waitTools(want, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  let last = []
  while (Date.now() < deadline) {
    const entries = await waitTurn(await say(['MOCK_CALL __probe_tools__']), 30_000)
    last = entries[0].tools
    if (want.every((name) => last.includes(name))) return last
    await sleep(1000)
  }
  throw new Error(`等了 ${timeoutMs / 1000} 秒，工具列表里还缺：${want.filter((name) => !last.includes(name)).join('、')}`)
}

const connectorSince = (offset) => readJsonl(need('CONNECTOR_LOG')).slice(offset)

// ---------------------------------------------------------------------------
// 各阶段

/** 合成配置：叠导入补丁前后各 dump 一次，按行比较。 */
function phaseConfig() {
  const patch = need('JX_EXTRA_PATCHES')
  const scratch = mkdtempSync(join(tmpdir(), 'jx-plugin-sample-dump-'))
  const dump = (extra) => {
    const result = spawnSync('bash', [join(ROOT, 'distribution', 'bin', 'jx-dsh'), '--profile', 'web', '--dump-config'], {
      cwd: scratch,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...env,
        JX_EXTRA_PATCHES: extra,
        DSH_HOME: join(scratch, 'home'),
        DSH_AGENTS_HOME: join(scratch, 'agents-home'),
        JX_DOCUMENTS_DIR: join(scratch, 'documents'),
      },
    })
    return { status: result.status, rows: rowsOf(result.stdout ?? ''), stderr: (result.stderr ?? '').split('\n').filter((line) => line !== '' && !line.startsWith('jx-dsh:')) }
  }
  try {
    const base = dump('')
    const withPatch = dump(patch)
    check('不叠导入补丁时 --dump-config 成功', base.status === 0, base.stderr.slice(-3))
    check('叠上导入补丁后 --dump-config 成功，没有告警', withPatch.status === 0 && withPatch.stderr.length === 0, withPatch.stderr.slice(-3))
    const changed = [...base.rows].filter(([id, text]) => withPatch.rows.get(id) !== text).map(([id]) => id)
    const added = [...withPatch.rows.keys()].filter((id) => !base.rows.has(id))
    check('原有的行一行都没变', changed.length === 0, changed)
    check('只多出导入器插入的行', added.length > 0 && added.every((id) => id.startsWith('imported-')), added)
    const presets = [...base.rows.keys()].filter((id) => id.startsWith('preset-'))
    const keepsSkillDirs = presets.filter((id) => base.rows.get(id).includes('customSkillDirs'))
    check('Web 预设原有的 customSkillDirs 还在', keepsSkillDirs.length > 0 && keepsSkillDirs.every((id) => withPatch.rows.get(id)?.includes('customSkillDirs')), keepsSkillDirs)
    check('MCP 管理器那一行没变（用户在设置里加的服务不受影响）', base.rows.get('mcp-manager') === withPatch.rows.get('mcp-manager'))
    Object.assign(facts, { rowsBefore: base.rows.size, rowsAfter: withPatch.rows.size, added, presetsWithCustomSkillDirs: keepsSkillDirs })
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/** 把 --dump-config 的输出切成「行 id → 这一行的文本」，去掉标出处的注释。 */
function rowsOf(text) {
  const rows = new Map()
  let id
  let lines = []
  // 去掉末尾的空行：最后一行后面跟不跟别的行，不该算这一行变了。
  const flush = () => { if (id !== undefined) rows.set(id, lines.join('\n').trimEnd()) }
  for (const line of text.split('\n')) {
    if (line.startsWith('# ==')) continue
    const match = /^- id: (\S+)\s*$/.exec(line)
    if (match !== null) { flush(); id = match[1]; lines = [line]; continue }
    if (id !== undefined) lines.push(line)
  }
  flush()
  return rows
}

const SKILLS = ['excalidraw-diagram', 'github-issue-from-report']
const EXCALIDRAW_TOOLS = ['mcp__excalidraw__read_me', 'mcp__excalidraw__create_view']
const WHOAMI = 'mcp__mock-connector__whoami'

async function phasePositive() {
  const fingerprint = need('EXPECTED_FINGERPRINT')
  const offset = readJsonl(need('CONNECTOR_LOG')).length
  await waitTools(['skill', ...EXCALIDRAW_TOOLS, WHOAMI])
  const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
  const entries = await waitTurn(await say([
    'MOCK_CALL skill {"name":"excalidraw-diagram"}',
    'MOCK_CALL mcp__excalidraw__read_me',
    `MOCK_CALL mcp__excalidraw__create_view ${JSON.stringify({ elements })}`,
    `MOCK_CALL ${WHOAMI}`,
  ]))
  const first = entries[0]
  const last = entries[entries.length - 1]
  const calls = toolCallsOf(last)
  const result = (name) => calls.find((call) => call.name === name)?.result ?? ''

  check('技能目录里有两个导入的技能', SKILLS.every((name) => first.skillCatalog?.includes(name)), first.skillCatalog)
  check('工具列表里有 skill、Excalidraw 的工具和假连接器的工具', ['skill', ...EXCALIDRAW_TOOLS, WHOAMI].every((name) => first.tools.includes(name)))
  check('这一轮按顺序调了 4 个工具', calls.map((call) => call.name).join(',') === ['skill', ...EXCALIDRAW_TOOLS, WHOAMI].join(','), calls.map((call) => call.name))
  check('skill 拿到了技能正文', result('skill').includes('<skill_content name="excalidraw-diagram">') && result('skill').includes('## 做法'))
  check('read_me 回了元素格式', result('mcp__excalidraw__read_me').startsWith('# Excalidraw Element Format'))
  check('create_view 回了检查点', result('mcp__excalidraw__create_view').startsWith('Diagram displayed!'))
  check('whoami 认出的令牌指纹和期望的一致（令牌由 DSH 带到了服务端）', result(WHOAMI).includes(fingerprint), result(WHOAMI))
  const served = connectorSince(offset).filter((entry) => entry.tool === 'whoami')
  check('假连接器那边：whoami 请求的令牌校验通过、指纹一致', served.length > 0 && served.every((entry) => entry.auth === 'ok' && entry.tokenFingerprint === fingerprint))

  // 观察：MCP App 在 DSH 里是什么样（只记录，不判对错）
  const definition = first.body.tools.find((tool) => tool.function?.name === 'mcp__excalidraw__create_view')
  const system = first.body.messages.filter((message) => message.role === 'system').map((message) => textOf(message.content)).join('\n')
  facts.githubToolsInList = first.tools.filter((name) => name.startsWith('mcp__github__'))
  facts.mcpToolsInList = first.tools.filter((name) => name.startsWith('mcp__'))
  facts.createViewDefinitionKeys = Object.keys(definition?.function ?? {})
  facts.createViewDefinitionMentionsUi = JSON.stringify(definition ?? {}).includes('ui://')
  facts.mcpResourceServersLine = (/Use list_mcp_resources[^\n]*/.exec(system) ?? [null])[0]
  facts.createViewResultHead = result('mcp__excalidraw__create_view').split('\n')[0].replace(/"[0-9a-f]{18}"/, '"<检查点编号>"')
  facts.whoamiResult = result(WHOAMI)

  const resources = await waitTurn(await say([
    'MOCK_CALL list_mcp_resources {"server":"excalidraw"}',
    'MOCK_CALL read_mcp_resource {"server":"excalidraw","uri":"ui://excalidraw/mcp-app.html"}',
  ]))
  const resourceCalls = toolCallsOf(resources[resources.length - 1])
  const listed = resourceCalls.find((call) => call.name === 'list_mcp_resources')?.result ?? ''
  const read = resourceCalls.find((call) => call.name === 'read_mcp_resource')?.result ?? ''
  check('list_mcp_resources 列出了 ui:// 资源（观察）', listed.includes('ui://excalidraw/mcp-app.html'), listed.slice(0, 300))
  check('read_mcp_resource 读出了界面的 HTML（观察）', read.includes('text/html;profile=mcp-app') && read.includes('<!DOCTYPE html>'))
  facts.listMcpResources = listed.slice(0, 400)
  facts.readMcpResourceHead = read.slice(0, 300)
  facts.readMcpResourceChars = read.length
  facts.readMcpResourceSpillNote = (/\(Omitted \d+ bytes\.[^)]*\)/.exec(read) ?? [null])[0]?.replace(/stored at: \S+/, 'stored at: <临时目录>')
}

async function phaseNoCredential() {
  const offset = readJsonl(need('CONNECTOR_LOG')).length
  await waitTools(['skill', ...EXCALIDRAW_TOOLS])
  await sleep(3000) // 给连接器一点时间：有令牌的话这时候早就连上了
  const entries = await waitTurn(await say([
    'MOCK_CALL skill {"name":"github-issue-from-report"}',
    'MOCK_CALL mcp__excalidraw__read_me',
    `MOCK_CALL ${WHOAMI}`,
  ]))
  const first = entries[0]
  const last = entries[entries.length - 1]
  const calls = toolCallsOf(last)
  check('假连接器的工具不在工具列表里', !first.tools.some((name) => name.startsWith('mcp__mock-connector__')))
  check('GitHub 的工具也不在（同样没有令牌）', !first.tools.some((name) => name.startsWith('mcp__github__')))
  check('skill 照常拿到技能正文', (calls.find((call) => call.name === 'skill')?.result ?? '').includes('<skill_content name="github-issue-from-report">'))
  check('Excalidraw 的 read_me 照常可用', (calls.find((call) => call.name === 'mcp__excalidraw__read_me')?.result ?? '').startsWith('# Excalidraw Element Format'))
  check('调 whoami 时模型拿不到这个工具', last.decision?.reason === 'mock-call-unknown-tool')
  const requests = connectorSince(offset)
  check('假连接器一个请求都没收到（DSH 在等凭据，不去连）', requests.length === 0, requests.slice(0, 3))
  const system = first.body.messages.filter((message) => message.role === 'system').map((message) => textOf(message.content)).join('\n')
  facts.mcpResourceServersLine = (/Use list_mcp_resources[^\n]*/.exec(system) ?? [null])[0]
  facts.toolsInList = first.tools.filter((name) => name.startsWith('mcp__') || name.includes('mcp_resource'))
}

async function phaseWrongCredential() {
  const offset = Number(env.CONNECTOR_OFFSET ?? 0)
  const deadline = Date.now() + 15_000
  let rejected = []
  while (Date.now() < deadline) {
    rejected = connectorSince(offset).filter((entry) => entry.status === 401)
    if (rejected.length >= 3) break
    await sleep(500)
  }
  check('换成错的令牌后，DSH 去连了，服务端回 401', rejected.length > 0 && rejected.every((entry) => entry.auth === 'mismatch'), rejected.length)
  const tools = (await waitTurn(await say(['MOCK_CALL __probe_tools__']), 30_000))[0].tools
  check('假连接器的工具仍不在工具列表里', !tools.some((name) => name.startsWith('mcp__mock-connector__')))
  facts.rejectedAt = rejected.map((entry) => entry.time)
}

async function phaseCredentialRestored() {
  const fingerprint = need('EXPECTED_FINGERPRINT')
  const offset = Number(env.CONNECTOR_OFFSET ?? 0)
  await waitTools([WHOAMI], 30_000)
  const entries = await waitTurn(await say([`MOCK_CALL ${WHOAMI}`]))
  const whoami = toolCallsOf(entries[entries.length - 1]).find((call) => call.name === WHOAMI)?.result ?? ''
  check('换回对的令牌后不用重启，whoami 就能用', whoami.includes(fingerprint), whoami)
  const accepted = connectorSince(offset).filter((entry) => entry.auth === 'ok')
  check('假连接器那边：令牌校验通过', accepted.length > 0)
  facts.reconnectedAt = accepted[0]?.time ?? null
}

async function phaseGithub401() {
  const response = await fetch('https://api.githubcopilot.com/mcp/', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'plugin-sample-check', version: '0.1.0' } } }),
  })
  check('不带令牌请求 GitHub 的远程服务得到 401', response.status === 401, response.status)
  facts.wwwAuthenticate = response.headers.get('www-authenticate')
}

const PHASES = {
  config: phaseConfig,
  positive: phasePositive,
  'no-credential': phaseNoCredential,
  'wrong-credential': phaseWrongCredential,
  'credential-restored': phaseCredentialRestored,
  'github-401': phaseGithub401,
}

if (!Object.hasOwn(PHASES, phase)) {
  console.error(`check-local: 阶段只能是 ${Object.keys(PHASES).join('、')}`)
  process.exit(2)
}
try {
  await PHASES[phase]()
} catch (error) {
  check('这一阶段跑完了', false, String(error?.message ?? error))
}
const ok = checks.every((entry) => entry.ok)
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, `${phase}.json`), `${JSON.stringify({ phase, ok, checkedAt: new Date().toISOString(), checks, facts }, null, 2)}\n`)
console.log(`check-local: 阶段 ${phase}：${ok ? '通过' : '没通过'}`)
for (const entry of checks) console.log(`  ${entry.ok ? '通过' : '没通过'}  ${entry.name}${entry.ok || entry.detail === undefined ? '' : `：${JSON.stringify(entry.detail).slice(0, 300)}`}`)
process.exit(ok ? 0 : 1)
