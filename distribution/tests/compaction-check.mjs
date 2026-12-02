#!/usr/bin/env node
// 自动压缩的行为检查：用本机的假模型起发行目录的实例，模型的上下文登记成 32000，中文会话一轮一轮变长，
// 看压缩在什么位置开始、压完剩多少。只用 Node 自带模块和发行目录里装好的依赖，不连外网，不用真的模型。
//
// 假模型就在本脚本里（和托管镜像的冒烟一样，自己起一个 HTTP 服务），按 OpenAI 的流式接口回话：
//   - 每次都报用量：汉字和全角标点一个算一个 token，其余每 4 个字符算一个。DSH 按 4 个字符一个 token
//     估新加的内容，中文在这里被低估四倍，比实际的模型（两三倍）更严；
//   - 输入加上请求里的 max_tokens 超过上下文长度，回 OpenAI 样子的超长错误（400，context_length_exceeded）；
//   - 最后一条用户消息是 DSH 的压缩指令时，当作摘要请求，回一段固定的英文摘要；生成会话标题的请求回一个短标题；
//     其余的回一段固定长度的中文。
// 每一轮用户发一段中文、模型回一段中文，合起来约占上下文的 3%。第一次压缩以后再跑 6 轮，最多跑 40 轮。
//
// 通过的条件（--upstream 时只打印，不判）：
//   - 实例里每个会话预设都用得了，登记的压缩参数都是 scripts/preset-rows.mjs 里的 COMPACTION；
//   - 压缩了；第一次压缩以前最后一个对话请求占上下文的 65% 到 80%；
//   - 压完以后第一个对话请求比压缩以前最后一个至少低 15 个百分点；
//   - 每次压缩只发一个摘要请求；没有请求超长，没有哪一轮以出错结束。
//
// 用法（在仓库根目录或任何地方）：
//   node distribution/tests/compaction-check.mjs [--upstream] [--keep] [--port <端口>] [--state <目录>]
//   --upstream：另叠一份补丁，把会话预设换回上游的原样（压缩参数照上游的缺省），看缺省下是什么样子。
//   --keep：留下这次的状态目录和请求记录（requests.json、instance.log），不删。
//   --state：状态目录放在哪里；这个目录要么不存在，要么是空的。不给就在系统的临时目录下新建一个。
//   端口不给就找一个空闲的（避开 3180、3182）。
// 前提：发行目录装好了依赖（npm ci --ignore-scripts）。退出码：0 通过（或 --upstream 跑完），1 没通过，2 跑不起来。
// 隔离：DSH_HOME、DSH_AGENTS_HOME、JX_DOCUMENTS_DIR、HOME、TMPDIR 和会话的工作区都在状态目录下，跑完删掉，
// --keep 时留着。状态目录不能在 git 仓库里面：DSH 以最近的 .git 为项目根，把根上的 AGENTS.md 装进会话，
// 仓库的说明就成了每个请求的一部分，量出来的就不是预设本身。实例经启动器 bin/jx-dsh 起，只停自己起的这一个进程。

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createRequire } from 'node:module'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = realpathSync(resolve(here, '..'))
const RESERVED_PORTS = new Set([3180, 3182])
const CONTEXT = 32000
const MAX_TOKENS = 4096
const MODEL = 'jx-ctx-32k'
const USER_CHARS = 480
const REPLY_CHARS = 480
const TURNS_AFTER_FIRST = 6
const MAX_TURNS = 40
const SUMMARY_MARKER = 'acting as a compaction engine'

const argv = process.argv.slice(2)
let upstream = false
let keep = false
let port
let stateArg
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--upstream') upstream = true
  else if (argv[i] === '--keep') keep = true
  else if (argv[i] === '--port') port = Number(argv[++i])
  else if (argv[i] === '--state') stateArg = resolve(argv[++i] ?? '')
  else {
    console.error(`compaction-check: 不认识的参数 ${argv[i]}`)
    process.exit(2)
  }
}
if (port !== undefined && (!Number.isInteger(port) || port <= 0 || port > 65535 || RESERVED_PORTS.has(port))) {
  console.error(`compaction-check: 端口 ${String(port)} 不能用（3180、3182 留给 Web 端和桌面端）`)
  process.exit(2)
}
if (!existsSync(join(dist, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))) {
  console.error(`compaction-check: 发行目录还没装依赖，先执行 (cd ${dist} && npm ci --ignore-scripts)`)
  process.exit(2)
}
const YAML = createRequire(join(dist, 'package.json'))('yaml')
const { COMPACTION, compactionConfigOf, presetRow, renderRows, upstreamPresetNames } = await import('../scripts/preset-rows.mjs')

// ---------------------------------------------------------------------------------------------------------
// 状态目录

if (stateArg !== undefined && existsSync(stateArg) && readdirSync(stateArg).length > 0) {
  console.error(`compaction-check: ${stateArg} 不是空目录；--state 要给一个不存在或空的目录，跑完会删掉它`)
  process.exit(2)
}
if (stateArg !== undefined) mkdirSync(stateArg, { recursive: true })
const runDir = realpathSync(stateArg ?? mkdtempSync(join(tmpdir(), 'jx-compaction-check-')))
for (let dir = runDir; ; dir = dirname(dir)) {
  if (existsSync(join(dir, '.git'))) {
    console.error(`compaction-check: 状态目录 ${runDir} 在 git 仓库 ${dir} 里面，DSH 会把仓库的 AGENTS.md 装进会话；用 --state 换一个仓库以外的目录`)
    rmSync(runDir, { recursive: true, force: true })
    process.exit(2)
  }
  if (dirname(dir) === dir) break
}
const dirs = Object.fromEntries(['home', 'tmp', 'dsh-home', 'agents-home', 'documents', 'work', 'workspace'].map((name) => [name, join(runDir, name)]))
for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true })

// ---------------------------------------------------------------------------------------------------------
// 假模型

const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/u
/** 假模型数 token 的办法：汉字和全角标点一个一个，其余 4 个字符一个。 */
function countTokens(text) {
  let cjk = 0
  let other = 0
  for (const ch of text) {
    if (CJK.test(ch)) cjk++
    else other++
  }
  return cjk + Math.ceil(other / 4)
}

const FILLER = '三号车间的数控机床在早班完成了二百四十件法兰盘的粗加工，主轴温度一度升到七十二度，' +
  '班长按规程停机检查了冷却液的流量和过滤网，确认没有堵塞以后恢复生产。质检抽查了二十件，' +
  '有两件的端面跳动超差，已经隔离并登记到不合格品台账，等工艺员下午复核夹具的定位销。'
/** 一段固定长度的中文，从 FILLER 里按位置循环取，不同的 offset 取出来的不一样。 */
function chinese(length, offset) {
  const chars = [...FILLER]
  return Array.from({ length }, (_, i) => chars[(offset + i) % chars.length]).join('')
}
const SUMMARY = [
  '## Primary Request and Intent',
  '- The user sends one long Chinese shift report per turn about a machining workshop and expects a short acknowledgement each time.',
  '## Key Technical Concepts',
  '- Shift reports, spindle temperature checks, coolant flow, sampling inspection, nonconforming parts register.',
  '## Files and Code',
  '- (none)',
  '## Errors and Fixes',
  '- (none)',
  '## Pending Jobs',
  '- Keep acknowledging new reports.',
  '## Current Work',
  '- Acknowledging the latest shift report.',
  '## Next Step',
  '- Wait for the next report.',
  '## Critical Context',
  '- Reports repeat the same workshop, machine and inspection facts; no decision is pending.',
].join('\n')

/** 一条消息里的文字（OpenAI 的 content 可以是字符串，也可以是若干段）。 */
function textOf(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n')
  return ''
}

const requests = []
let turnInFlight = 0

function kindOf(body) {
  const messages = Array.isArray(body.messages) ? body.messages : []
  const lastUser = [...messages].reverse().find((m) => m?.role === 'user')
  if (textOf(lastUser?.content).includes(SUMMARY_MARKER)) return 'summary'
  const system = messages.filter((m) => m?.role === 'system' || m?.role === 'developer').map((m) => textOf(m.content)).join('\n')
  if (!(body.tools?.length > 0) && /title/i.test(system) && messages.length <= 3) return 'title'
  return 'turn'
}

function sendSse(res, content, usage) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
  const id = `chatcmpl-${randomUUID()}`
  const chunk = (choices, extra = {}) => res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 0, model: MODEL, choices, ...extra })}\n\n`)
  chunk([{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }])
  const chars = [...content]
  for (let i = 0; i < chars.length; i += 200) chunk([{ index: 0, delta: { content: chars.slice(i, i + 200).join('') }, finish_reason: null }])
  chunk([{ index: 0, delta: {}, finish_reason: 'stop' }])
  chunk([], { usage })
  res.end('data: [DONE]\n\n')
}

const model = createServer((req, res) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    if (req.method !== 'POST' || !/\/chat\/completions$/.test(req.url ?? '')) {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":{"message":"not found"}}')
      return
    }
    let body
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":{"message":"bad json"}}')
      return
    }
    const kind = kindOf(body)
    const promptTokens = countTokens(JSON.stringify({ messages: body.messages ?? [], tools: body.tools ?? [] }))
    const maxTokens = Number(body.max_tokens ?? body.max_completion_tokens ?? 0)
    const entry = { at: Date.now(), turn: turnInFlight, kind, promptTokens, maxTokens, status: 200 }
    requests.push(entry)
    if (promptTokens + maxTokens > CONTEXT) {
      entry.status = 400
      const message = `This model's maximum context length is ${CONTEXT} tokens. However, you requested ${promptTokens + maxTokens} tokens ` +
        `(${promptTokens} in the messages, ${maxTokens} in the completion). Please reduce the length of the messages or completion.`
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message, type: 'invalid_request_error', param: 'messages', code: 'context_length_exceeded' } }))
      return
    }
    const content = kind === 'summary' ? SUMMARY : kind === 'title' ? '压缩检查会话' : `【第${turnInFlight}轮回复】${chinese(REPLY_CHARS, turnInFlight * 37 + 11)}`
    const completion = countTokens(content)
    const usage = { prompt_tokens: promptTokens, completion_tokens: completion, total_tokens: promptTokens + completion }
    if (body.stream) {
      sendSse(res, content, usage)
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ id: `chatcmpl-${randomUUID()}`, object: 'chat.completion', created: 0, model: MODEL,
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage }))
  })
})
await new Promise((resolveListen) => model.listen(0, '127.0.0.1', resolveListen))
const modelPort = model.address().port

// ---------------------------------------------------------------------------------------------------------
// 起实例：模型路由换成上下文 32000 的假模型；--upstream 时再叠一份上游原样的会话预设

const modelPatch = join(runDir, 'model.yml')
writeFileSync(modelPatch, [
  '# 压缩检查用：模型路由换成本脚本里的假模型，上下文登记成 32000。',
  '- id: llm-pi-ai',
  '  config:',
  '    providers:',
  '      jiangxin:',
  '        displayName: 压缩检查用的假模型',
  '        api: openai-completions',
  `        baseURL: http://127.0.0.1:${String(modelPort)}/v1`,
  '        apiKeyEnv: JX_MODEL_API_KEY',
  '        compat:',
  '          supportsDeveloperRole: false',
  '          maxTokensField: max_tokens',
  '        models:',
  `          - id: ${MODEL}`,
  '            name: 上下文 32000 的假模型',
  `            contextWindow: ${String(CONTEXT)}`,
  `            maxTokens: ${String(MAX_TOKENS)}`,
  '            reasoningEfforts: false',
  '- id: agent-default-model',
  '  config:',
  '    provider: jiangxin',
  `    model: ${MODEL}`,
  '',
].join('\n'))
const extraPatches = [modelPatch]
if (upstream) {
  const file = join(runDir, 'upstream-presets.yml')
  writeFileSync(file, renderRows(upstreamPresetNames().map((name) => presetRow(name, { compaction: null }).row), '# 压缩检查 --upstream：会话预设换回上游的原样。\n'))
  extraPatches.push(file)
}

const freePort = () => new Promise((resolvePort, reject) => {
  const server = createNetServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const { port: p } = server.address()
    server.close(() => resolvePort(p))
  })
})
let webPort = port
while (webPort === undefined || RESERVED_PORTS.has(webPort)) webPort = await freePort()

let instance
let instanceLog = ''
async function stopInstance() {
  if (instance === undefined || instance.exitCode !== null || instance.signalCode !== null) return
  await new Promise((resolveStop) => {
    const timer = setTimeout(() => instance.kill('SIGKILL'), 10000)
    instance.once('exit', () => {
      clearTimeout(timer)
      resolveStop()
    })
    instance.kill('SIGTERM')
  })
}

let cookie
function call(path, method = 'GET', body) {
  return new Promise((resolveCall, reject) => {
    const req = request({ host: '127.0.0.1', port: webPort, path, method,
      headers: { host: `127.0.0.1:${String(webPort)}`, origin: `http://127.0.0.1:${String(webPort)}`, 'content-type': 'application/json', ...(cookie && { cookie }) } },
    (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolveCall({ headers: res.headers, status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.end(body && JSON.stringify(body))
  })
}
async function rpc(method, args) {
  const r = await call(`/api/${method}`, 'POST', { type: 'client-request', rpcId: randomUUID(), method, payload: { args } })
  if (r.status !== 200) throw new Error(`${method}：HTTP ${String(r.status)}`)
  const result = JSON.parse(r.text).result
  if (result?.ok !== true) throw new Error(`${method}：${JSON.stringify(result?.error)}`)
  return result.value
}

const pct = (tokens) => `${(tokens / CONTEXT * 100).toFixed(1)}%`
const failures = []
let exitCode = 0
try {
  instance = spawn('bash', [join(dist, 'bin', 'jx-dsh'), '--profile', 'web', '--host', '127.0.0.1', '--port', String(webPort), '--no-open'], {
    cwd: dirs.work,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: dirs.home,
      TMPDIR: dirs.tmp,
      LANG: 'C.UTF-8',
      DSH_HOME: dirs['dsh-home'],
      DSH_AGENTS_HOME: dirs['agents-home'],
      JX_DOCUMENTS_DIR: dirs.documents,
      JX_MODEL_API_KEY: 'jx-local-mock-key-not-a-secret',
      JX_EXTRA_PATCHES: extraPatches.join(':'),
    },
  })
  const url = await new Promise((resolveUrl, reject) => {
    const timer = setTimeout(() => reject(new Error(`等实例就绪超时，输出：\n${instanceLog.slice(-2000)}`)), 120000)
    const onData = (chunk) => {
      instanceLog += chunk.toString()
      const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+)/.exec(instanceLog)
      if (m !== null) {
        clearTimeout(timer)
        resolveUrl(m[1])
      }
    }
    instance.stdout.on('data', onData)
    instance.stderr.on('data', onData)
    instance.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`实例提前退出（${String(code)}），输出：\n${instanceLog.slice(-2000)}`))
    })
  })
  const entry = new URL(url)
  const root = await call(entry.pathname + entry.search)
  cookie = root.headers['set-cookie']?.map((v) => v.split(';')[0]).find((v) => v.startsWith('dsh-auth-'))
  if (!cookie) throw new Error('实例没有建立会话')
  console.log(`compaction-check: 实例已就绪（DSH 进程 ${String(instance.pid)}，端口 ${String(webPort)}），模型上下文 ${String(CONTEXT)}，${upstream ? '会话预设换回上游原样' : '发行目录原样'}`)

  // 1. 实例里实际登记的会话预设。
  const roster = (await rpc('agentPresets/list', {})).presets
  for (const preset of roster) {
    const { content } = await rpc('agentPresets/read', { agentPreset: preset.id })
    const config = compactionConfigOf(YAML.parse(content, { logLevel: 'error' }))
    console.log(`  预设 ${preset.id}${preset.isDefault ? '（缺省）' : ''}：压缩参数 ${config === null ? '没写（上游缺省）' : JSON.stringify(config)}${preset.broken ? `；用不了：${preset.broken}` : ''}`)
    if (preset.broken) failures.push(`预设 ${preset.id} 用不了：${preset.broken}`)
    if (JSON.stringify(config) !== JSON.stringify({ ...COMPACTION })) failures.push(`预设 ${preset.id} 的压缩参数不是 ${JSON.stringify(COMPACTION)}`)
  }

  // 2. 中文会话，一轮一轮变长。
  const { sessionId } = await rpc('session/create', { request: { cwd: dirs.workspace } })
  const page = (maxMessages) => rpc('session/page', { request: { address: { kind: 'session', sessionId }, maxMessages } })
  // 会话日志里的事件按 seq 递增：发话以前记下看到过的最大 seq，之后出现的 turn/end 才是这一轮的。
  let lastSeq = Math.max(-1, ...((await page(6)).records ?? []).map((record) => record?.event?.seq ?? -1))
  let firstCompactionTurn
  const erroredTurns = []
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    turnInFlight = turn
    const text = `【第${String(turn)}轮】${chinese(USER_CHARS, turn * 53)}`
    await rpc('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] } })
    let ended
    for (let i = 0; i < 240 && ended === undefined; i++) {
      await delay(250)
      const events = ((await page(6)).records ?? []).map((record) => record?.event).filter((event) => typeof event?.seq === 'number')
      const end = events.find((event) => event.type === 'turn/end' && event.seq > lastSeq)
      if (end !== undefined) ended = end.data?.reason ?? {}
      lastSeq = Math.max(lastSeq, ...events.map((event) => event.seq))
    }
    if (ended === undefined) throw new Error(`第 ${String(turn)} 轮 60 秒内没有结束`)
    const mine = requests.filter((r) => r.turn === turn)
    const last = mine.filter((r) => r.kind === 'turn').at(-1)
    const summaries = mine.filter((r) => r.kind === 'summary')
    const rejectedSummaries = summaries.filter((r) => r.status === 400).length
    const rejectedTurns = mine.filter((r) => r.kind === 'turn' && r.status === 400).length
    if (ended.kind === 'error') erroredTurns.push(turn)
    const notes = [
      summaries.length > 0 ? `摘要请求 ${String(summaries.length)} 个${rejectedSummaries > 0 ? `（${String(rejectedSummaries)} 个超长被拒）` : ''}` : '',
      rejectedTurns > 0 ? `对话请求超长被拒 ${String(rejectedTurns)} 次` : '',
      ended.kind === 'error' ? `这一轮以出错结束：${JSON.stringify(ended.error?.code ?? ended.error?.message ?? ended)}` : '',
    ].filter(Boolean).join('；')
    const shown = last === undefined ? '没有发出' : `${String(last.promptTokens).padStart(5)} token（${pct(last.promptTokens)}${last.status === 400 ? '，被拒' : ''}）`
    console.log(`  第 ${String(turn).padStart(2)} 轮：最后一个对话请求 ${shown}${notes ? `  ${notes}` : ''}`)
    if (firstCompactionTurn === undefined && summaries.some((r) => r.status === 200)) firstCompactionTurn = turn
    if (firstCompactionTurn !== undefined && turn >= firstCompactionTurn + TURNS_AFTER_FIRST) break
    const lastErrors = [turn, turn - 1].map((t) => requests.filter((r) => r.turn === t && r.status === 400).length)
    if (lastErrors.every((n) => n > 0)) {
      console.log('  连着两轮都超长被拒，会话卡住了，停下')
      break
    }
  }

  // 3. 汇总。
  const turnRequests = requests.filter((r) => r.kind === 'turn' && r.status === 200)
  const summaryRequests = requests.filter((r) => r.kind === 'summary')
  const overflowed = requests.filter((r) => r.status === 400)
  // 压缩成功：摘要请求被模型接了，之后还有对话请求发出去。比的是这之前、之后的两个对话请求。
  const firstSummary = summaryRequests.find((r) => r.status === 200)
  const before = firstSummary === undefined ? undefined : turnRequests.filter((r) => r.at < firstSummary.at).at(-1)
  const after = firstSummary === undefined ? undefined : turnRequests.find((r) => r.at > firstSummary.at)
  const compactions = [...new Set(summaryRequests.filter((r) => r.status === 200).map((r) => r.turn))]
  const summaryTurns = [...new Set(summaryRequests.map((r) => r.turn))]
  const perTurn = summaryTurns.map((t) => summaryRequests.filter((r) => r.turn === t).length)
  const reserved = Math.max(0, ...turnRequests.map((r) => r.maxTokens))
  const threshold = Math.floor(Math.min(CONTEXT * COMPACTION.thresholdRatio, CONTEXT - reserved - COMPACTION.headroomTokens))
  console.log('compaction-check: 汇总')
  console.log(`  对话请求的输出上限 ${String(reserved)}；照 COMPACTION 算出的阈值 ${String(threshold)} token（${pct(threshold)}）`)
  if (before !== undefined && after !== undefined) {
    console.log(`  第一次压缩在第 ${String(firstSummary.turn)} 轮：压缩以前最后一个对话请求 ${String(before.promptTokens)} token（${pct(before.promptTokens)}），` +
      `压完第一个对话请求 ${String(after.promptTokens)} token（${pct(after.promptTokens)}）`)
  } else {
    console.log('  没有压缩')
  }
  console.log(`  压缩成功 ${String(compactions.length)} 次（第 ${compactions.join('、') || '—'} 轮）；发了摘要请求的轮次各发 ${perTurn.join('、') || '—'} 个；` +
    `超长被拒 ${String(overflowed.length)} 次（对话请求 ${String(overflowed.filter((r) => r.kind === 'turn').length)}、摘要请求 ${String(overflowed.filter((r) => r.kind === 'summary').length)}）；` +
    `以出错结束的轮次 ${erroredTurns.join('、') || '没有'}；成功的对话请求最大占 ${pct(Math.max(0, ...turnRequests.map((r) => r.promptTokens)))}`)

  if (!upstream) {
    if (before === undefined || after === undefined) failures.push('一直没有压缩')
    else {
      const beforeShare = before.promptTokens / CONTEXT
      const afterShare = after.promptTokens / CONTEXT
      if (beforeShare < 0.65 || beforeShare > 0.8) failures.push(`第一次压缩以前最后一个对话请求占 ${pct(before.promptTokens)}，不在 65% 到 80% 之间`)
      if (beforeShare - afterShare < 0.15) failures.push(`压完只从 ${pct(before.promptTokens)} 降到 ${pct(after.promptTokens)}，不到 15 个百分点`)
    }
    if (perTurn.some((n) => n !== 1)) failures.push(`有的轮次发了不止一个摘要请求（${perTurn.join('、')}）`)
    if (overflowed.length > 0) failures.push(`有 ${String(overflowed.length)} 个请求超长被拒`)
    if (erroredTurns.length > 0) failures.push(`第 ${erroredTurns.join('、')} 轮以出错结束`)
  }
} catch (error) {
  console.error(`compaction-check: ${error instanceof Error ? error.message : String(error)}`)
  exitCode = 2
} finally {
  await stopInstance()
  model.close()
  if (keep) {
    writeFileSync(join(runDir, 'requests.json'), JSON.stringify(requests, null, 2) + '\n')
    // 实例的输出里有换会话用的启动令牌，留下来的日志里遮掉。
    writeFileSync(join(runDir, 'instance.log'), instanceLog.replace(/([?&]token=)[A-Za-z0-9_-]+/g, '$1<略>'))
    console.log(`compaction-check: 状态目录和请求记录留在 ${runDir}`)
  } else {
    rmSync(runDir, { recursive: true, force: true })
  }
}

if (exitCode === 0 && !upstream) {
  if (failures.length > 0) {
    for (const failure of failures) console.error(`compaction-check: 没通过：${failure}`)
    exitCode = 1
  } else {
    console.log('compaction-check: 通过')
  }
}
process.exit(exitCode)
