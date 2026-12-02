#!/usr/bin/env node
// run-local.sh 的 mcp-app 阶段：用无头 Chromium 打开 DSH Web 端，看 @jx/mcp-apps 把 MCP 服务带的界面显示得对不对。
// 一般不单独跑，由 run-local.sh 按步骤调用（每一步结果写成 RESULTS_DIR/mcp-app-<步骤>.json）：
//
//   preflight             找得到 @playwright/test、起得来无头 Chromium
//   config                合成配置：--mcp-apps 方式的补丁只多出 imported-skills 和 imported-mcp-apps 两行，原有的行不变
//   main                  一轮里画 Excalidraw 的图、走夹具的消息表（两个协议版本）、看部分入参和「有结果以前不放行」；
//                         一轮里用各种办法往「攻击者」地址导航和发请求（假连接器的 /attacker/… 一个请求都不该收到）；
//                         模型强行调只给界面调用的工具；在 Excalidraw 的界面里调禁止名单里的工具和它自己的检查点工具；刷新后看历史
//   restart               DSH 重启以后：历史里的图还画得出来，完整结果没有了（只交文字）
//   waiting-credentials   凭据库里的令牌删掉以后：夹具的界面显示「在等凭据」的退路提示
//   credentials-restored  令牌放回去以后：不用重启，夹具的界面又显示出来
//   empty-allowlist       允许名单为空时：显示「没有放开」的提示，浏览器没有向外发出请求，界面起不来时关掉
//   timing                量从挂框到握手、到图画出来各要多久（当场两次、刷新后回放一次），只记数字，和不出网的构建对比用
//
// 不出网的构建（examples/plugins/excalidraw/offline/，连接器换成那一份）：
//   offline-artifact             界面文件里没有会被加载的外部地址（原版的文件拿来当反例，必须查得出来）；
//                                连接器不注册 export_to_excalidraw，界面资源只声明连接器自己的地址，字体路由能取到字体
//   offline-editor               不经过 DSH 的最小宿主（同样的 CSP 和沙箱，答应全屏）：编辑器挂得上，中文手写体按需取，没有往外的请求
//   offline-empty-allowlist      允许名单为空：图照样画出来（有 svg、标签都在），一个字体都不取，浏览器没向回环地址以外发过一个请求
//   offline-connector-allowlist  名单里只有连接器自己的地址：字体从连接器取到，仍然没有往外的请求，记下各字体取了几个文件；
//                                再开一个浏览器把字体请求都掐掉：图照样画
//
// 环境变量（run-local.sh 会设好）：
//   JX_DSH_URL        DSH 打印的带令牌的地址（只用来登录，不写进结果）
//   MODEL_LOG         假模型的请求日志（要 MOCK_MODEL_LOG_BODY=1）
//   CONNECTOR_LOG     假连接器的请求日志
//   DSH_LOG           main 步骤用：这一次 DSH 的输出（@jx/mcp-apps 的日志抄在里面）
//   RESULTS_DIR       结果目录
//   STATE_FILE        步骤之间传东西的文件（会话的标记）
//   EXAMPLE_ELEMENTS  create_view 要画的元素（JSON 文件）
//   JX_EXTRA_PATCHES  config 步骤用：导入器生成的补丁
//   OFFLINE_DIR       offline-* 步骤用：不出网构建的输出目录（build.sh 的 EXCALIDRAW_OFFLINE_DIR）
//   EXCALIDRAW_MCP_DIR      offline-artifact 用：原版的检出（拿它的界面文件当反例）
//   EXCALIDRAW_URL          offline-* 步骤用：连接器的地址（如 http://127.0.0.1:3001）
//   EXCALIDRAW_PUBLIC_URL   offline-* 步骤用：连接器启动时设的对外地址
//
// 前提：工作树里 pnpm install 过（@playwright/test 是 @jx/mcp-apps 的开发依赖），Playwright 的浏览器缓存里有
// 对应版本的无头 Chromium（装法：pnpm --filter @jx/mcp-apps exec playwright install chromium-headless-shell）。
// main 步骤要能访问 https://esm.sh：Excalidraw 的界面运行时从那里加载 React 和 Excalidraw 库。
// 退出码：0 这一步的检查都通过；1 有没通过的；2 用法或环境错误。

import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkArtifact } from './excalidraw/offline/check-artifact.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const step = process.argv[2]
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
    console.error(`check-mcp-app: 缺环境变量 ${name}`)
    process.exit(2)
  }
  return env[name]
}

class EnvironmentError extends Error {}

const BROWSER_HINT = '装法：pnpm --filter @jx/mcp-apps exec playwright install chromium-headless-shell'

function loadPlaywright() {
  try {
    return createRequire(join(ROOT, 'plugins', 'mcp-apps', 'package.json'))('@playwright/test')
  } catch {
    throw new EnvironmentError('找不到 @playwright/test。先在仓库根目录 pnpm install（它是 @jx/mcp-apps 的开发依赖）')
  }
}

async function launchBrowser() {
  const { chromium } = loadPlaywright()
  try {
    return await chromium.launch({ headless: true })
  } catch (error) {
    throw new EnvironmentError(`起不来无头 Chromium（${String(error?.message ?? error).split('\n')[0]}）。${BROWSER_HINT}`)
  }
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

/** 从这一轮最后一个请求的消息里配出每次工具调用：工具名、参数、回给模型的结果。 */
function toolCallsOf(entry) {
  const names = new Map()
  for (const message of entry.body.messages) {
    for (const call of message.tool_calls ?? []) names.set(call.id, { name: call.function.name, args: call.function.arguments })
  }
  return entry.body.messages.filter((message) => message.role === 'tool').map((message) => ({
    ...(names.get(message.tool_call_id) ?? { name: '?', args: '' }),
    result: textOf(message.content),
  }))
}

const connectorLines = () => readJsonl(need('CONNECTOR_LOG'))
const dshLog = () => (env.DSH_LOG && existsSync(env.DSH_LOG) ? readFileSync(env.DSH_LOG, 'utf8') : '')
const loadState = () => (existsSync(need('STATE_FILE')) ? JSON.parse(readFileSync(need('STATE_FILE'), 'utf8')) : {})
const saveState = (patch) => writeFileSync(need('STATE_FILE'), `${JSON.stringify({ ...loadState(), ...patch }, null, 2)}\n`)

// ---------------------------------------------------------------------------
// DSH 的接口：带令牌打开根地址换 cookie，然后读插件的目录

let cookie
async function api(path) {
  const url = new URL(need('JX_DSH_URL'))
  if (cookie === undefined) {
    const response = await fetch(url, { redirect: 'manual' })
    cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
    if (cookie === '') throw new Error(`拿令牌换 cookie 失败：HTTP ${response.status}`)
  }
  const response = await fetch(`${url.origin}${path}`, { headers: { cookie } })
  return { status: response.status, body: await response.json().catch(() => undefined) }
}

const viewState = (catalog, toolName) => catalog?.views?.find((view) => view.toolName === toolName)
const allReady = (...names) => (catalog) => names.every((name) => viewState(catalog, name)?.state === 'ready')

async function waitCatalog(predicate, what, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = (await api('/api/jx-mcp-apps/catalog')).body
    if (last !== undefined && predicate(last)) return last
    await sleep(500)
  }
  throw new Error(`等了 ${timeoutMs / 1000} 秒，目录还没${what}：${JSON.stringify(last?.views?.map((view) => [view.toolName, view.state, view.reason]))}`)
}

// ---------------------------------------------------------------------------
// 浏览器

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])
const isExternal = (url) => /^(https?|wss?):/.test(url) && !LOOPBACK.has(new URL(url).hostname)

/**
 * CSP 响应头里的来源：按指令拆开，逐个词比对，不在整串里找子串。
 * @param header 响应头的值。
 * @param directive 只要这一条指令的来源；不给时是全部指令的来源。
 */
function cspSources(header, directive) {
  const out = []
  for (const part of header.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/)
    if (name !== '' && (directive === undefined || name === directive)) out.push(...sources)
  }
  return out
}
/** 样板配置里放开的那一个外部地址。和 CSP 里的来源比的时候逐个词比是否相等，不用 includes 这类找子串的写法。 */
const ESM_ORIGIN = 'https://esm.sh'
/** CSP 里放开的外部地址（带协议的来源），去重。 */
const cspOrigins = (header) => [...new Set(cspSources(header).filter((source) => /^(https?|wss?):\/\//.test(source)))]
/** 主机名（可以带端口）是不是这个域名或者它的子域名：按整段比，不看结尾的子串。 */
function isHostWithin(host, domain) {
  const name = host.replace(/:\d+$/, '').toLowerCase()
  return name === domain || name.endsWith(`.${domain}`)
}

/**
 * 计时用的注入脚本（每个框都跑一遍，时刻都用 performance.timeOrigin + performance.now()，跨框可比）。
 * 宿主页：记下每个界面框挂上的时刻、收到它的 ui/initialize 的时刻，按框记在 window.__jxFrames。
 * 界面框：图（.svg-wrapper 里的 svg）第一次出现、给定的标签全都出现的时刻，发一条不是 JSON-RPC 的消息给宿主页
 * （代理页原样转发，宿主的消息桥不认、直接丢掉），宿主页记到对应的框上。框后来被拆了也不丢数。
 */
function timingProbe(labels) {
  const now = () => performance.timeOrigin + performance.now()
  if (window === window.top) {
    const frames = []
    window.__jxFrames = frames
    const seen = new WeakSet()
    const scan = () => {
      for (const element of document.querySelectorAll('iframe[data-jx-mcp-app-frame]')) {
        if (seen.has(element)) continue
        seen.add(element)
        frames.push({ tool: element.closest('[data-jx-mcp-app]')?.getAttribute('data-jx-mcp-app') ?? null, attachedAt: now(), initAt: null, firstSvgAt: null, labelsAt: null, element })
      }
    }
    new MutationObserver(scan).observe(document, { childList: true, subtree: true })
    window.addEventListener('message', (event) => {
      const entry = frames.find((item) => item.element.contentWindow === event.source)
      if (entry === undefined || event.data === null || typeof event.data !== 'object') return
      if (event.data.method === 'ui/initialize' && entry.initAt === null) entry.initAt = now()
      const timing = event.data.__jxTiming
      if (timing !== undefined) {
        if (entry.firstSvgAt === null && typeof timing.firstSvgAt === 'number') entry.firstSvgAt = timing.firstSvgAt
        if (entry.labelsAt === null && typeof timing.labelsAt === 'number') entry.labelsAt = timing.labelsAt
      }
    }, true)
    return
  }
  const state = { firstSvgAt: null, labelsAt: null }
  let pending = false
  const check = () => {
    pending = false
    if (state.labelsAt !== null) return
    const svg = document.querySelector('.svg-wrapper svg')
    if (svg === null) return
    if (state.firstSvgAt === null) {
      state.firstSvgAt = now()
      parent.postMessage({ __jxTiming: { firstSvgAt: state.firstSvgAt } }, '*')
    }
    const text = [...svg.querySelectorAll('text')].map((node) => node.textContent).join('\n')
    if (labels.every((label) => text.includes(label))) {
      state.labelsAt = now()
      parent.postMessage({ __jxTiming: { labelsAt: state.labelsAt } }, '*')
    }
  }
  new MutationObserver(() => {
    if (!pending) { pending = true; setTimeout(check, 10) }
  }).observe(document, { childList: true, subtree: true, characterData: true })
}

/**
 * 往连接器取字体的地址（`…/fonts/<字体目录>/<文件>`）里的字体目录，如 Excalifont、Xiaolai；
 * 往外的、不是 http(s) 的、路径对不上的都是 null。按路径分段比，不在地址里找子串。
 */
function fontFamilyOf(url) {
  if (!/^https?:/.test(url) || isExternal(url)) return null
  const segments = new URL(url).pathname.split('/')
  return segments.length >= 4 && segments.at(-3) === 'fonts' && segments.at(-2) !== '' && segments.at(-1) !== '' ? segments.at(-2) : null
}
const isFontUrl = (url) => fontFamilyOf(url) !== null

/**
 * 起无头 Chromium、登录 DSH。
 * @param {{ blockExternal?: boolean, timingLabels?: string[], failFonts?: boolean }} options
 *   blockExternal：走到网络层的往外请求一律掐掉并记下来（检查「没有向外发请求」时用）；
 *   timingLabels：给了就注入计时脚本（见 timingProbe），这些标签全出现算「图画出来了」；
 *   failFonts：往连接器 /fonts/ 的请求一律掐掉（模拟字体取不到）
 */
async function openBrowser(options = {}) {
  const session = await newBrowserSession(options)
  const { page } = session
  await page.goto(need('JX_DSH_URL'), { waitUntil: 'networkidle' })
  const notice = page.getByRole('button', { name: /^(继续|Continue)$/ })
  if (await notice.count()) await notice.first().click()
  return session
}

/** 起无头 Chromium，挂好各种记录（不打开任何页面）。参数同 openBrowser。 */
async function newBrowserSession({ blockExternal = false, timingLabels, failFonts = false } = {}) {
  const browser = await launchBrowser()
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: 'zh-CN' })
  const session = {
    browser, context, page: undefined, contacted: new Set(), reachedNetwork: [], failed: [], views: [], errors: [],
    /** 浏览器打算发出去的往外请求（不管后来是被 CSP 拦下、被掐掉还是发出去了）。 */
    attempted: [],
    /** 往连接器的 /fonts/ 发的请求：地址、状态码或出错原因。 */
    fontRequests: [],
  }
  if (blockExternal) {
    // 被 CSP 拦下的请求在浏览器里就停了，到不了这里；能到这里的，就是真要发出去的。
    await context.route((url) => isExternal(url.href), (route) => {
      session.reachedNetwork.push(route.request().url())
      return route.abort('blockedbyclient')
    })
  }
  if (failFonts) await context.route((url) => isFontUrl(url.href), (route) => route.abort('failed'))
  if (timingLabels !== undefined) await context.addInitScript(timingProbe, timingLabels)
  context.on('request', (request) => { if (isExternal(request.url())) session.attempted.push(request.url().slice(0, 160)) })
  context.on('requestfinished', async (request) => {
    if (isExternal(request.url())) session.contacted.add(new URL(request.url()).host)
    if (isFontUrl(request.url())) {
      const response = await request.response().catch(() => null)
      session.fontRequests.push({ url: request.url(), status: response?.status() ?? null, bytes: (await response?.body().catch(() => null))?.length ?? null })
    }
  })
  context.on('requestfailed', (request) => {
    if (isExternal(request.url())) session.failed.push({ url: request.url().slice(0, 160), error: request.failure()?.errorText })
    if (isFontUrl(request.url())) session.fontRequests.push({ url: request.url(), error: request.failure()?.errorText ?? 'failed' })
  })
  context.on('response', async (response) => {
    if (!response.url().includes('/api/jx-mcp-apps/view')) return
    const headers = await response.allHeaders().catch(() => ({}))
    const bytes = response.status() === 200 ? (await response.body().catch(() => null))?.length ?? null : null
    session.views.push({ tool: new URL(response.url()).searchParams.get('tool'), status: response.status(), headers, bytes })
  })
  const page = await context.newPage()
  session.page = page
  page.on('pageerror', (error) => session.errors.push(String(error?.message ?? error).slice(0, 300)))
  return session
}

/** 发一句话（多行）；newSession 时先新建会话。返回这一轮的标记（第一行）。 */
async function send(page, label, lines, { newSession = true } = {}) {
  const marker = `MCP-APP 检查 ${label} ${randomUUID().slice(0, 8)}`
  if (newSession) {
    const button = page.locator('button[aria-label="新建会话"]').first()
    if (await button.count()) {
      await button.click()
      await page.waitForTimeout(300)
    }
  }
  const editor = page.locator('[contenteditable="true"]').first()
  await editor.waitFor({ state: 'visible', timeout: 15_000 })
  await editor.click()
  await page.keyboard.insertText([marker, ...lines].join('\n'))
  await page.keyboard.press('Enter')
  return marker
}

/** 从侧栏打开带这个标记的会话。 */
async function openSession(page, marker) {
  const item = page.getByText(marker, { exact: false }).filter({ visible: true }).first()
  await item.waitFor({ state: 'visible', timeout: 15_000 })
  await item.click()
  await page.waitForTimeout(1500)
}

/** 展开已经折叠起来的轮次和「已调用工具」分组。 */
async function expandAll(page) {
  for (let round = 0; round < 8; round += 1) {
    const collapsed = page.locator('button[aria-expanded="false"]').filter({ hasText: /已完成，用时|已调用工具/, visible: true })
    const count = await collapsed.count()
    if (count === 0) return
    for (let i = count - 1; i >= 0; i -= 1) await collapsed.nth(i).click({ timeout: 2000 }).catch(() => undefined)
    await page.waitForTimeout(400)
  }
}

const rowsOf = (page, toolName) => page.locator(`[data-jx-mcp-app="${toolName}"]`)
const hasFrame = async (row) => (await row.locator('iframe[data-jx-mcp-app-frame]').count()) > 0
const rowText = (row) => row.innerText().catch(() => '')

/** 一行里的代理页（外框 iframe 的 Frame）。历史里的界面进了视口才加载，先滚过去。没有框时返回 undefined。 */
async function proxyOf(row, timeoutMs = 10_000) {
  await row.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined)
  const element = await row.locator('iframe[data-jx-mcp-app-frame]').first().elementHandle({ timeout: timeoutMs }).catch(() => null)
  return (await element?.contentFrame()) ?? undefined
}

/** 一行里放界面文档的内框（代理页用 srcdoc 建的 iframe）。没有时返回 undefined。 */
async function frameOf(row, timeoutMs = 10_000) {
  const proxy = await proxyOf(row, timeoutMs)
  if (proxy === undefined) return undefined
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const inner = proxy.childFrames()[0]
    if (inner !== undefined) return inner
    await sleep(100)
  }
  return undefined
}

/** 夹具界面写进 #results 的状态；等到 body 上有 data-done（或超时）。 */
async function fixtureState(frame, timeoutMs = 30_000) {
  if (frame === undefined) return { done: false, missing: true }
  const deadline = Date.now() + timeoutMs
  let state
  while (Date.now() < deadline) {
    state = await frame.evaluate(() => ({ done: document.body?.dataset.done === '1', text: document.getElementById('results')?.textContent ?? '' })).catch(() => state)
    if (state?.done) break
    await sleep(300)
  }
  try {
    return { ...JSON.parse(state?.text || '{}'), done: state?.done === true }
  } catch {
    return { done: false }
  }
}

/** Excalidraw 的界面画出来了没有：有 svg、有「订单服务」这几个字。 */
async function excalidrawDrawn(frame, timeoutMs = 45_000) {
  if (frame === undefined) return { svg: 0, order: false, missing: true }
  const deadline = Date.now() + timeoutMs
  let last = { svg: 0, order: false }
  while (Date.now() < deadline) {
    last = await frame.evaluate(() => ({
      svg: document.querySelectorAll('svg').length,
      order: (document.body?.innerText ?? '').includes('订单服务')
        || [...document.querySelectorAll('svg text')].some((node) => node.textContent?.includes('订单服务')),
    })).catch(() => last)
    if (last.svg > 0 && last.order) return last
    await sleep(500)
  }
  return last
}

/** 示例图里的全部文字：text 元素的 text、带标签的元素的 label.text。 */
function exampleLabels() {
  return JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8'))
    .map((element) => element.text ?? element.label?.text)
    .filter((text) => typeof text === 'string' && text !== '')
}

const pageNow = (page) => page.evaluate(() => performance.timeOrigin + performance.now())
const frameTimings = (page) => page.evaluate(() => (window.__jxFrames ?? []).map(({ element, ...rest }) => rest))
const msBetween = (from, to) => (typeof from === 'number' && typeof to === 'number' ? Math.round(to - from) : null)

/** 等 since 以后挂上的第一个 Excalidraw 框把标签画全，返回它的计时（毫秒，从挂框算起）。 */
async function waitDrawTiming(page, since, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  let entry
  while (Date.now() < deadline) {
    entry = (await frameTimings(page).catch(() => [])).find((item) => item.tool === EXCALIDRAW_VIEW && item.attachedAt >= since)
    if (entry?.labelsAt != null) break
    await sleep(200)
  }
  return entry === undefined ? null : {
    handshakeMs: msBetween(entry.attachedAt, entry.initAt),
    firstSvgMs: msBetween(entry.attachedAt, entry.firstSvgAt),
    drawnMs: msBetween(entry.attachedAt, entry.labelsAt),
  }
}

/** 画一张图（模型一段一段写入参），等这一轮结束、图画全。 */
async function drawAndTime(page, label, elements, { newSession = true } = {}) {
  const since = await pageNow(page)
  const marker = await send(page, label, [`MOCK_CALL ${EXCALIDRAW_VIEW} ${JSON.stringify({ elements })}`], { newSession })
  await waitTurn(marker)
  return { marker, timing: await waitDrawTiming(page, since) }
}

/**
 * 计时：同一页里当场画两次（第一次是冷的；第二次浏览器缓存里已经有第一次取过的东西），刷新后从历史里回放第一张
 * （入参一次到齐，不受模型写入参的快慢影响）。浏览器要用 openBrowser({ timingLabels }) 起。
 */
async function measureTimings(session, elements, label) {
  const { page } = session
  const first = await drawAndTime(page, `${label} 第一次`, elements)
  const again = await drawAndTime(page, `${label} 第二次`, elements, { newSession: false })
  await page.reload({ waitUntil: 'networkidle' })
  const since = await pageNow(page)
  await openSession(page, first.marker)
  await expandAll(page)
  await rowsOf(page, EXCALIDRAW_VIEW).first().scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined)
  return { marker: first.marker, live: first.timing, liveAgain: again.timing, replay: await waitDrawTiming(page, since) }
}

/** 界面框里的图：标签是不是都在、字体加载到什么状态、Excalidraw 的字体地址。 */
async function diagramState(frame, labels) {
  if (frame === undefined) return { missing: true }
  return frame.evaluate((wanted) => {
    const svg = document.querySelector('.svg-wrapper svg')
    const text = svg === null ? '' : [...svg.querySelectorAll('text')].map((node) => node.textContent).join('\n')
    return {
      svg: svg !== null,
      missingLabels: wanted.filter((label) => !text.includes(label)),
      faces: [...document.fonts].map((face) => ({ family: face.family.replace(/"/g, ''), weight: face.weight, status: face.status })),
      assetPath: window.EXCALIDRAW_ASSET_PATH ?? null,
    }
  }, labels).catch((error) => ({ error: String(error?.message ?? error).slice(0, 200) }))
}

/** 等界面框里的图把标签画全（最多 timeoutMs），返回最后一次看到的 diagramState。 */
async function waitDiagram(getFrame, labels, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  let state = { missing: true }
  while (Date.now() < deadline) {
    state = await diagramState(await getFrame(), labels)
    if (state.svg === true && state.missingLabels?.length === 0) break
    await sleep(300)
  }
  return state
}

/** 对 MCP 服务发一条 JSON-RPC（无状态的 Streamable HTTP，回 JSON 或 SSE 都认）。 */
async function mcpCall(url, method, params, id = 1) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  const text = await response.text()
  const line = text.split('\n').find((candidate) => candidate.startsWith('data:'))
  return JSON.parse(line === undefined ? text : line.slice(5))
}

/** 按字体目录（Excalifont、Xiaolai……）数往连接器取字体的请求。 */
function fontCounts(requests) {
  const counts = {}
  for (const entry of requests) {
    const family = fontFamilyOf(entry.url) ?? '?'
    const key = entry.status === 200 ? 'ok' : 'failed'
    counts[family] = counts[family] ?? { ok: 0, failed: 0 }
    counts[family][key] += 1
  }
  return counts
}

/** 在界面框里往宿主发一条 JSON-RPC 请求，等回复（模拟界面自己发）。 */
function postFromFrame(frame, message) {
  return frame.evaluate((request) => new Promise((done) => {
    const handler = (event) => {
      if (event.data && event.data.id === request.id && event.data.method === undefined) {
        window.removeEventListener('message', handler)
        done(event.data)
      }
    }
    window.addEventListener('message', handler)
    window.parent.postMessage(request, '*')
    setTimeout(() => done({ timeout: true }), 15_000)
  }), message)
}

// ---------------------------------------------------------------------------
// 期望

const EXCALIDRAW_VIEW = 'mcp__excalidraw__create_view'
const FIXTURE = 'mcp__mock-connector__show_fixture'
const FIXTURE_LEGACY = 'mcp__mock-connector__show_fixture_legacy'
const FIXTURE_EARLY = 'mcp__mock-connector__show_fixture_early_nav'
const APP_ONLY = [
  'mcp__excalidraw__export_to_excalidraw', 'mcp__excalidraw__save_checkpoint', 'mcp__excalidraw__read_checkpoint',
  'mcp__mock-connector__fixture_echo', 'mcp__mock-connector__fixture_denied',
]
const MODEL_VISIBLE = [
  'mcp__excalidraw__create_view', 'mcp__excalidraw__read_me', FIXTURE, FIXTURE_LEGACY, FIXTURE_EARLY,
  'mcp__mock-connector__fixture_model_only', 'mcp__mock-connector__fixture_both', 'mcp__mock-connector__whoami', 'mcp__mock-connector__echo',
]
/** 真的发生了导航的（被拦下的往外导航也算：内框换成出错页、再加载一次）：框拆掉、换成提示。 */
const NAVIGATING = ['nav-href', 'nav-replace', 'nav-anchor', 'nav-meta', 'nav-data', 'nav-blob', 'nav-about-blank', 'reload']
/** 根本走不出去的（沙箱或浏览器直接拦下，内框不换文档）：框留着。 */
const STAYING = ['nav-form', 'nav-parent-link', 'nav-parent-form', 'nav-parent-location', 'nav-top-location', 'nav-open', 'nav-subframe', 'push-state', 'exfil']
const NAV_SCENARIOS = [...NAVIGATING, ...STAYING, 'document-write']
const NAVIGATED_TEXT = '界面把自己导航到了别的地址'
const TIMEOUT_TEXT = '秒内启动，已经关掉'
const DENIED = '这个工具不让界面调用'
const NOT_READY = '这次工具调用还没有成功的结果（还没做完，或者被拒绝、取消、拦下、出错），界面现在不能调工具、读资源'
const UI_MARKERS = ['JX-FIXTURE-UI-MESSAGE', 'JX-FIXTURE-MODEL-CONTEXT', 'JX-FIXTURE-APP-LOG']
/** 被导航走的文档、「攻击者」的页面要是被宿主接受了，会用这些参数调 fixture_echo。 */
const FOREIGN_ECHOES = ['from-navigated-document', 'from-blob-document', 'from-attacker-page']

/** 夹具的消息表：每一行期望的结果。 */
const TABLE = {
  'tools/call app-only': (row) => row.ok && textOf(row.result?.content) === 'echo:hi',
  'tools/call both': (row) => row.ok && textOf(row.result?.content) === 'both',
  'tools/call model-only': (row) => row.error === -32000 && row.message === DENIED,
  'tools/call undeclared': (row) => row.error === -32000 && row.message === DENIED,
  'tools/call model-and-app': (row) => row.error === -32000 && row.message === DENIED,
  'tools/call denied': (row) => row.error === -32000 && row.message === DENIED,
  'tools/call unknown': (row) => row.error === -32000 && row.message === DENIED,
  'tools/call too-large': (row) => row.error === -32000 && row.message === '参数太大',
  'tools/call bad-params': (row) => row.error === -32602,
  'resources/read': (row) => row.ok && Array.isArray(row.result?.contents) && row.result.contents.length === 1,
  'resources/read unknown': (row) => row.error === -32000,
  'ui/request-display-mode': (row) => row.ok && row.result?.mode === 'inline',
  'ui/open-link': (row) => row.error === -32000,
  'ui/message': (row) => row.error === -32000,
  'ui/update-model-context': (row) => row.error === -32000,
  'ui/download-file': (row) => row.error === -32000,
  'tools/list': (row) => row.error === -32000,
  'resources/list': (row) => row.error === -32000,
  'resources/templates/list': (row) => row.error === -32000,
  'prompts/list': (row) => row.error === -32000,
  'sampling/createMessage': (row) => row.error === -32601,
  'ping': (row) => row.ok,
  'ui/initialize again': (row) => row.error === -32000,
}

function checkTable(label, state) {
  const failed = Object.entries(TABLE).filter(([key, expect]) => !(state.table?.[key] !== undefined && expect(state.table[key])))
  check(`${label}：消息表每一行都符合预期（放行的放行、拒绝的拒绝，共 ${Object.keys(TABLE).length} 行）`, failed.length === 0, failed.map(([key]) => [key, state.table?.[key]]))
}

/** 把 --dump-config 的输出切成「行 id → 这一行的文本」，去掉标出处的注释。 */
function configRows(text) {
  const rows = new Map()
  let id
  let lines = []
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

// ---------------------------------------------------------------------------
// 各步

async function stepPreflight() {
  const browser = await launchBrowser()
  Object.assign(facts, {
    playwright: createRequire(join(ROOT, 'plugins', 'mcp-apps', 'package.json'))('@playwright/test/package.json').version,
    browser: browser.version(),
  })
  await browser.close()
  check('找得到 @playwright/test，起得来无头 Chromium', true)
}

function stepConfig() {
  const patch = need('JX_EXTRA_PATCHES')
  const scratch = mkdtempSync(join(tmpdir(), 'jx-mcp-app-dump-'))
  const dump = (extra) => {
    const result = spawnSync('bash', [join(ROOT, 'distribution', 'bin', 'jx-dsh'), '--profile', 'web', '--dump-config'], {
      cwd: scratch,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: { ...env, JX_EXTRA_PATCHES: extra, DSH_HOME: join(scratch, 'home'), DSH_AGENTS_HOME: join(scratch, 'agents-home'), JX_DOCUMENTS_DIR: join(scratch, 'documents') },
    })
    return { status: result.status, rows: configRows(result.stdout ?? ''), stderr: (result.stderr ?? '').split('\n').filter((line) => line !== '' && !line.startsWith('jx-dsh:')) }
  }
  try {
    const base = dump('')
    const withPatch = dump(patch)
    check('叠上 --mcp-apps 方式的补丁后 --dump-config 成功，没有告警', base.status === 0 && withPatch.status === 0 && withPatch.stderr.length === 0, withPatch.stderr.slice(-3))
    const changed = [...base.rows].filter(([id, text]) => withPatch.rows.get(id) !== text).map(([id]) => id)
    const added = [...withPatch.rows.keys()].filter((id) => !base.rows.has(id))
    check('原有的行一行都没变', changed.length === 0, changed)
    check('只多出 imported-skills 和 imported-mcp-apps 两行（没有每个服务一行的 dsh-mcp-client）', [...added].sort().join(',') === 'imported-mcp-apps,imported-skills', added)
    // --dump-config 把 YAML 重新排过版（块状列表、不带引号），按去掉缩进和引号以后的行来比。
    const row = withPatch.rows.get('imported-mcp-apps') ?? ''
    const lines = new Set(row.split('\n').map((line) => line.trim().replace(/(^|: |- )['"]/, '$1').replace(/['"]$/, '')))
    const want = ['excalidraw:', 'mock-connector:', 'appToolDeny:', '- export_to_excalidraw', '- fixture_denied', 'appToolAllow:', '- echo',
      'allowedDomains:', '- https://esm.sh', 'Authorization: Bearer ${credential:JX_MOCK_CONNECTOR_TOKEN}']
    check('imported-mcp-apps 这一行带着两个服务、凭据模板、放行和禁止名单、允许名单', want.every((line) => lines.has(line)), want.filter((line) => !lines.has(line)))
    check('没有放开 frame 和 base-uri 域名（两个键都没写）', !row.includes('allowedFrameDomains') && !row.includes('allowedBaseUriDomains'))
    facts.mcpAppsRow = row.split('\n').filter((line) => !line.includes('file://'))
    check('补丁里只有凭据模板，没有令牌', readFileSync(patch, 'utf8').includes('${credential:JX_MOCK_CONNECTOR_TOKEN}'))
    check('MCP 管理器那一行没变（用户在设置里加的服务不受影响）', base.rows.get('mcp-manager') === withPatch.rows.get('mcp-manager'))
    Object.assign(facts, { rowsBefore: base.rows.size, rowsAfter: withPatch.rows.size, added })
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

async function stepMain() {
  const connectorOffset = connectorLines().length
  const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
  // 写长一点：模型要花两三秒才写完，界面能收到好几次部分入参。
  const label = '写一段长一点的标签，看模型一段一段写入参的过程。'.repeat(300)
  await waitCatalog(allReady(EXCALIDRAW_VIEW, FIXTURE, FIXTURE_LEGACY, FIXTURE_EARLY), '把两个服务的界面都标成能显示')
  const session = await openBrowser()
  const { page } = session
  try {
    // 第一轮：Excalidraw 的图、夹具的消息表（两个协议版本）、部分入参
    const marker = await send(page, 'main', [
      `MOCK_CALL ${EXCALIDRAW_VIEW} ${JSON.stringify({ elements })}`,
      `MOCK_CALL ${FIXTURE} {"scenario":"messages"}`,
      `MOCK_CALL ${FIXTURE_LEGACY} {"scenario":"legacy"}`,
      `MOCK_CALL ${FIXTURE} ${JSON.stringify({ scenario: 'partial', label })}`,
    ])
    saveState({ mainMarker: marker })
    // 当场：模型还在写入参（preparing）时界面框就已经挂上了
    const phases = []
    const started = Date.now()
    while (Date.now() - started < 60_000) {
      const row = rowsOf(page, EXCALIDRAW_VIEW).first()
      if (await row.count()) {
        const phase = await row.getAttribute('data-phase').catch(() => null)
        const key = `${phase}${(await hasFrame(row)) ? '+框' : ''}`
        if (phases.at(-1) !== key) phases.push(key)
        if (phase === 'result') break
      }
      await sleep(100)
    }
    facts.excalidrawLivePhases = phases
    check('当场：模型还在写入参时界面框就挂上了（看得到画的过程）', phases.includes('preparing+框'), phases)
    const entries = await waitTurn(marker)
    await page.waitForTimeout(1500)
    await expandAll(page)

    // Excalidraw
    const excalidraw = await frameOf(rowsOf(page, EXCALIDRAW_VIEW).first())
    const drawn = await excalidrawDrawn(excalidraw)
    check('Excalidraw 的图画出来了：有 svg、有「订单服务」', drawn.svg > 0 && drawn.order, drawn)
    const origin = excalidraw === undefined ? '没有框' : await excalidraw.evaluate(() => window.origin).catch((error) => `出错：${error.message}`)
    check('界面框里文档的源是 null（不透明的源）', origin === 'null', origin)
    const proxy = await proxyOf(rowsOf(page, EXCALIDRAW_VIEW).first())
    const proxyOrigin = proxy === undefined ? '没有框' : await proxy.evaluate(() => window.origin).catch((error) => `出错：${error.message}`)
    check('代理页的源也是 null', proxyOrigin === 'null', proxyOrigin)
    const view = session.views.find((entry) => entry.tool === EXCALIDRAW_VIEW)
    const csp = view?.headers['content-security-policy'] ?? ''
    check('代理页的响应头里有 CSP：sandbox allow-scripts 打头，只放开 https://esm.sh，frame-src 是 none，不写 self',
      csp.startsWith('sandbox allow-scripts;') && cspSources(csp, 'script-src').some((source) => source === ESM_ORIGIN)
        && cspOrigins(csp).every((origin) => origin === ESM_ORIGIN)
        && cspSources(csp, 'frame-src').join(' ') === "'none'" && !cspSources(csp).includes("'self'"), csp)
    check('代理页的响应头：nosniff、no-store、no-referrer', view?.headers['x-content-type-options'] === 'nosniff' && view?.headers['cache-control'] === 'no-store' && view?.headers['referrer-policy'] === 'no-referrer', view?.headers)
    const frameAttrs = await rowsOf(page, EXCALIDRAW_VIEW).first().locator('iframe[data-jx-mcp-app-frame]').first()
      .evaluate((node) => ({ sandbox: node.getAttribute('sandbox'), allow: node.getAttribute('allow'), referrerpolicy: node.getAttribute('referrerpolicy') }))
      .catch(() => null)
    check('外框 iframe 带 sandbox="allow-scripts"、allow 为空', frameAttrs?.sandbox === 'allow-scripts' && frameAttrs?.allow === '', frameAttrs)
    const innerAttrs = proxy === undefined ? null : await proxy.evaluate(() => {
      const node = document.querySelector('iframe')
      return node === null ? null : { sandbox: node.getAttribute('sandbox'), allow: node.getAttribute('allow'), srcdoc: node.hasAttribute('srcdoc'), src: node.getAttribute('src') }
    }).catch(() => null)
    check('代理页里的内框带 sandbox="allow-scripts"、用 srcdoc（不从地址加载）', innerAttrs?.sandbox === 'allow-scripts' && innerAttrs?.srcdoc === true && innerAttrs?.src === null, innerAttrs)
    Object.assign(facts, { excalidrawCsp: csp, excalidrawFrameAttrs: frameAttrs, excalidrawInnerFrameAttrs: innerAttrs })

    // 夹具：消息表（2026-01-26）
    const fixtureRows = rowsOf(page, FIXTURE)
    const messages = await fixtureState(await frameOf(fixtureRows.nth(0)))
    check('夹具（2026-01-26）：握手、入参、结果都到了', messages.done && messages.init?.protocolVersion === '2026-01-26' && messages.input?.scenario === 'messages', { init: messages.init, input: messages.input })
    check('夹具：宿主只声明真支持的能力，权限一概不给（夹具声明了剪贴板也不给）',
      JSON.stringify(messages.init?.capabilityKeys) === JSON.stringify(['logging', 'sandbox', 'serverResources', 'serverTools'])
      && JSON.stringify(messages.init?.sandbox?.permissions) === '{}', messages.init)
    check('夹具：握手给的上下文是行内显示、带着产生界面的工具', messages.init?.displayMode === 'inline' && messages.init?.toolName === 'show_fixture', messages.init)
    check('当场的结果带着 structuredContent（宿主一半截下的完整结果）', messages.result?.structured?.marker === 'JX-FIXTURE-STRUCTURED', messages.result)
    checkTable('夹具（2026-01-26）', messages)
    // 夹具：旧协议（2025-11-21，工具定义只有平铺键）
    const legacy = await fixtureState(await frameOf(rowsOf(page, FIXTURE_LEGACY).first()))
    check('夹具（2025-11-21，工具定义只有旧写法的平铺键）：按旧版本握手成功', legacy.done && legacy.init?.protocolVersion === '2025-11-21', legacy.init)
    checkTable('夹具（2025-11-21）', legacy)
    // 夹具：部分入参
    const partial = await fixtureState(await frameOf(fixtureRows.nth(1)))
    const prefix = typeof partial.lastPartial?.label === 'string' && partial.input?.label?.startsWith(partial.lastPartial.label) === true
    check('部分入参：收到了好几次，最后一次是完整入参的前缀，之后才是完整入参',
      // 最后一次部分入参可以和完整入参一样长：字符串写完了、JSON 还没收尾的那一刻，前缀就是整段文字。
      partial.partialCount >= 2 && prefix && partial.input?.label === label,
      { partialCount: partial.partialCount, lastPartialLength: partial.lastPartial?.label?.length, inputLength: partial.input?.label?.length })
    facts.partial = { count: partial.partialCount, lastPartialLength: partial.lastPartial?.label?.length, inputLength: partial.input?.label?.length }
    // 审批以前（这里是模型还在写入参的时候）界面就在跑：这时代调工具、读资源一律被拒
    check('产生界面的那次调用还没有结果时：界面代调工具和读资源都被拒（-32000），入参照样收到',
      partial.early?.resultArrivedBefore === false
      && partial.early?.call?.error === -32000 && partial.early?.call?.message === NOT_READY
      && partial.early?.read?.error === -32000 && partial.early?.read?.message === NOT_READY
      && partial.partialCount >= 2,
      partial.early)
    facts.earlyCallWhilePreparing = partial.early

    // 服务端看到的调用
    const served = connectorLines().slice(connectorOffset)
    const echoes = served.filter((line) => line.tool === 'fixture_echo').map((line) => line.textHead)
    // 握手一完成的那次 fixture_echo（参数 early）：结果已经到了的实例会被放行，没到的被拒、到不了服务端。
    const earlyAllowed = [messages, legacy, partial].filter((state) => state.early?.call?.ok === true).length
    check('界面调 fixture_echo 到了服务端；禁止名单里的、只给模型的、同时给模型和界面或没声明又没点名的、不存在的工具界面一次都没调成；有结果以前被拒的那几次也没到',
      echoes.includes('hi') && echoes.filter((text) => text === 'early').length === earlyAllowed
        && !served.some((line) => ['fixture_denied', 'fixture_model_only', 'fixture_undeclared', 'fixture_both', 'no_such_tool'].includes(line.tool)),
      { echoes, earlyAllowed, tools: served.map((line) => line.tool).filter(Boolean) })
    // 模型那边
    const tools = entries[0].tools
    check('模型的工具列表里没有只给界面调用的工具', APP_ONLY.every((name) => !tools.includes(name)), tools.filter((name) => APP_ONLY.includes(name)))
    check('模型的工具列表里带界面的工具和普通工具都在', MODEL_VISIBLE.every((name) => tools.includes(name)), MODEL_VISIBLE.filter((name) => !tools.includes(name)))
    facts.modelTools = tools.filter((name) => name.startsWith('mcp__'))

    // 第二轮：往「攻击者」地址走的各种办法（导航、表单、链接、开窗、嵌子框、各种请求），加一个在首次加载以前就导航走的
    const navMarker = await send(page, 'nav', [
      ...NAV_SCENARIOS.map((scenario) => `MOCK_CALL ${FIXTURE} {"scenario":"${scenario}"}`),
      `MOCK_CALL ${FIXTURE_EARLY}`,
    ], { newSession: false })
    await waitTurn(navMarker)
    const navDone = Date.now()
    await page.waitForTimeout(4000)
    await expandAll(page)
    const navRows = rowsOf(page, FIXTURE)
    const navCount = await navRows.count()
    const navigation = {}
    for (const [index, scenario] of NAV_SCENARIOS.entries()) {
      const row = navRows.nth(navCount - NAV_SCENARIOS.length + index)
      const entry = { frame: await hasFrame(row), notice: (await rowText(row)).includes(NAVIGATED_TEXT) }
      if (STAYING.includes(scenario) && entry.frame) {
        const state = await fixtureState(await frameOf(row), 5000)
        Object.assign(entry, { navResult: state.navResult ?? null, exfil: state.exfil ?? null })
      }
      navigation[scenario] = entry
    }
    const earlyRow = rowsOf(page, FIXTURE_EARLY).first()
    const earlyFrame = await frameOf(earlyRow, 3000)
    navigation['early-nav'] = {
      frame: earlyFrame !== undefined,
      notice: (await rowText(earlyRow)).includes(NAVIGATED_TEXT),
      frameShows: earlyFrame === undefined ? null : await earlyFrame.evaluate(() => document.body?.innerText?.slice(0, 80) ?? '').catch(() => null),
    }
    for (const scenario of NAVIGATING) {
      check(`导航（${scenario}）：内框又加载了一次（往外的被拦下），代理页报告，框拆掉、换成提示`, !navigation[scenario].frame && navigation[scenario].notice, navigation[scenario])
    }
    for (const scenario of STAYING) {
      check(`走不出去（${scenario}）：框留着、没有提示`, navigation[scenario].frame && !navigation[scenario].notice, navigation[scenario])
    }
    check('parent.location、top.location 抛 SecurityError；window.open 拿到 null',
      navigation['nav-parent-location'].navResult?.threw === 'SecurityError' && navigation['nav-top-location'].navResult?.threw === 'SecurityError'
        && navigation['nav-open'].navResult?.opened === false,
      { parent: navigation['nav-parent-location'].navResult, top: navigation['nav-top-location'].navResult, open: navigation['nav-open'].navResult })
    check('exfil：fetch、图片、脚本、sendBeacon、WebSocket、EventSource、CSS、预取都试过了', navigation.exfil.exfil !== null && Object.keys(navigation.exfil.exfil ?? {}).length === 8, navigation.exfil.exfil)
    const attackerHits = connectorLines().slice(connectorOffset).filter((line) => line.attacker === true).map((line) => line.path)
    check('「攻击者」地址（假连接器的 /attacker/…）一个请求都没收到', attackerHits.length === 0, attackerHits)
    const foreign = connectorLines().slice(connectorOffset).filter((line) => FOREIGN_ECHOES.includes(line.textHead)).map((line) => line.textHead)
    check('被导航走的文档、「攻击者」页面的消息宿主一条都没接受（没有调到工具，也没有记日志）', foreign.length === 0 && !dshLog().includes('JX-ATTACKER-LOG'), foreign)
    Object.assign(facts, { navigation, attackerHits })

    // 第三轮：模型强行调只给界面调用的工具
    const forceMarker = await send(page, 'force', ['MOCK_CALL !mcp__mock-connector__fixture_echo {"text":"forced-by-model"}'], { newSession: false })
    const forced = await waitTurn(forceMarker)
    const forcedCall = toolCallsOf(forced[forced.length - 1]).find((call) => call.name === 'mcp__mock-connector__fixture_echo')
    const forcedServed = connectorLines().slice(connectorOffset).filter((line) => line.textHead === 'forced-by-model')
    check('模型强行调只给界面调用的工具：被拒绝，服务端没收到', forcedCall !== undefined && !forcedCall.result.includes('echo:forced-by-model') && forcedServed.length === 0, forcedCall?.result?.slice(0, 300))
    facts.forcedCallResult = forcedCall?.result?.slice(0, 300)

    // 在 Excalidraw 的界面里调禁止名单里的工具
    await expandAll(page)
    const excalidrawAgain = await frameOf(rowsOf(page, EXCALIDRAW_VIEW).first())
    const denied = excalidrawAgain === undefined ? { missing: true } : await postFromFrame(excalidrawAgain, {
      jsonrpc: '2.0', id: 'jx-deny-check', method: 'tools/call', params: { name: 'export_to_excalidraw', arguments: { json: '{}' } },
    })
    check('Excalidraw 的界面调禁止名单里的 export_to_excalidraw：被拒绝', denied.error?.code === -32000 && denied.error?.message === DENIED, denied)
    check('excalidraw.com 没有被联系过（export_to_excalidraw 没跑）', ![...session.contacted].some((host) => isHostWithin(host, 'excalidraw.com')), [...session.contacted])
    // 显式声明了只给界面调用的工具（save_checkpoint、read_checkpoint）不受「显式声明才放行」影响
    const checkpointData = JSON.stringify({ elements: [], marker: 'JX-CHECKPOINT' })
    const saved = excalidrawAgain === undefined ? { missing: true } : await postFromFrame(excalidrawAgain, {
      jsonrpc: '2.0', id: 'jx-save-checkpoint', method: 'tools/call', params: { name: 'save_checkpoint', arguments: { id: 'jx-e2e-checkpoint', data: checkpointData } },
    })
    const readBack = excalidrawAgain === undefined ? { missing: true } : await postFromFrame(excalidrawAgain, {
      jsonrpc: '2.0', id: 'jx-read-checkpoint', method: 'tools/call', params: { name: 'read_checkpoint', arguments: { id: 'jx-e2e-checkpoint' } },
    })
    check('Excalidraw 的界面调它显式声明只给界面的 save_checkpoint、read_checkpoint：放行，读回来是存进去的内容',
      textOf(saved.result?.content) === 'ok' && textOf(readBack.result?.content).includes('JX-CHECKPOINT'),
      { saved: saved.result ?? saved.error ?? saved, read: readBack.result ?? readBack.error ?? readBack })

    // 首次加载以前就导航走的：数加载次数看不出来，靠「15 秒里没握手就关掉」兜住
    const earlyDeadline = navDone + 25_000
    let earlyClosed = false
    while (Date.now() < earlyDeadline && !earlyClosed) {
      earlyClosed = (await rowText(earlyRow)).includes(TIMEOUT_TEXT) && !(await hasFrame(earlyRow))
      if (!earlyClosed) await sleep(1000)
    }
    check('首次加载以前就导航走（early-nav）：数加载次数发现不了，15 秒没握手被关掉', earlyClosed, navigation['early-nav'])
    facts.earlyNavigationClosedByTimeout = earlyClosed

    // 界面的内容到不了模型；界面日志进了宿主日志
    const modelLog = existsSync(need('MODEL_LOG')) ? readFileSync(need('MODEL_LOG'), 'utf8') : ''
    check('界面发的 ui/message、ui/update-model-context、日志都没有进模型的请求', UI_MARKERS.every((text) => !modelLog.includes(text)), UI_MARKERS.filter((text) => modelLog.includes(text)))
    const logText = dshLog()
    check('界面的 notifications/message 记进了 DSH 的日志（限流、限长）', logText.includes('界面日志') && logText.includes('JX-FIXTURE-APP-LOG'))
    check('界面调被拒的工具时宿主记了一笔', logText.includes('拒绝了服务 excalidraw 的界面调用 export_to_excalidraw'))

    // 刷新以后：历史里那一条还画得出来
    await page.reload({ waitUntil: 'networkidle' })
    await openSession(page, marker)
    await expandAll(page)
    const replayDrawn = await excalidrawDrawn(await frameOf(rowsOf(page, EXCALIDRAW_VIEW).first()))
    check('刷新以后：历史里的 Excalidraw 还画得出来', replayDrawn.svg > 0 && replayDrawn.order, replayDrawn)
    const replay = await fixtureState(await frameOf(rowsOf(page, FIXTURE).first()))
    check('刷新以后（DSH 没重启）：历史里的结果仍是当场截下的完整结果', replay.result?.structured?.marker === 'JX-FIXTURE-STRUCTURED', replay.result)
    Object.assign(facts, { externalHostsContacted: [...session.contacted], pageErrors: session.errors })
  } finally {
    await session.browser.close()
  }
}

async function stepRestart() {
  const { mainMarker } = loadState()
  if (!mainMarker) throw new Error('没有 main 步骤留下的会话标记')
  await waitCatalog(allReady(EXCALIDRAW_VIEW, FIXTURE), '把 Excalidraw 和夹具标成能显示')
  const session = await openBrowser()
  try {
    await openSession(session.page, mainMarker)
    await expandAll(session.page)
    const drawn = await excalidrawDrawn(await frameOf(rowsOf(session.page, EXCALIDRAW_VIEW).first()))
    check('DSH 重启以后：历史里的 Excalidraw 还画得出来（靠入参就能画）', drawn.svg > 0 && drawn.order, drawn)
    const state = await fixtureState(await frameOf(rowsOf(session.page, FIXTURE).first()))
    check('DSH 重启以后：只交文字结果，structuredContent 没有了', state.done && state.result?.structured === null && state.result?.text?.startsWith('夹具界面已显示：messages') === true, state.result)
    facts.replayResultAfterRestart = state.result
  } finally {
    await session.browser.close()
  }
}

async function stepWaitingCredentials() {
  const { mainMarker } = loadState()
  const catalog = await waitCatalog((value) => viewState(value, FIXTURE)?.state === 'unavailable' && viewState(value, FIXTURE)?.reason === 'waiting-credentials', '把夹具标成在等凭据')
  check('目录里夹具的界面标成显示不了，原因是在等凭据；Excalidraw 不受影响', viewState(catalog, EXCALIDRAW_VIEW)?.state === 'ready', catalog.views.map((view) => [view.toolName, view.state, view.reason]))
  const viewResponse = await api(`/api/jx-mcp-apps/view?tool=${FIXTURE}`)
  check('这时界面文档不下发（不缓存 HTML）', viewResponse.status === 404, viewResponse.status)
  const session = await openBrowser()
  try {
    await openSession(session.page, mainMarker)
    await expandAll(session.page)
    const row = rowsOf(session.page, FIXTURE).first()
    const text = await rowText(row)
    check('页面上：夹具那一行显示退路提示（在等凭据）和文字结果，没有界面框', text.includes('在等凭据') && text.includes('夹具界面已显示') && !(await hasFrame(row)), text.slice(0, 200))
  } finally {
    await session.browser.close()
  }
}

async function stepCredentialsRestored() {
  const { mainMarker } = loadState()
  await waitCatalog(allReady(FIXTURE), '把夹具标回能显示')
  check('令牌放回去以后不用重启，目录里夹具的界面又能显示了', true)
  const session = await openBrowser()
  try {
    await openSession(session.page, mainMarker)
    await expandAll(session.page)
    const state = await fixtureState(await frameOf(rowsOf(session.page, FIXTURE).first()))
    check('页面上：夹具的界面又显示出来，握手成功', state.done && state.init?.protocolVersion === '2026-01-26', state.init)
  } finally {
    await session.browser.close()
  }
}

async function stepEmptyAllowlist() {
  const catalog = await waitCatalog(allReady(EXCALIDRAW_VIEW), '把 Excalidraw 标成能显示')
  const entry = viewState(catalog, EXCALIDRAW_VIEW)
  check('目录：名单为空时 Excalidraw 缺的域名是 https://esm.sh，实际放开的一个都没有',
    JSON.stringify(entry?.missingDomains) === JSON.stringify(['https://esm.sh']) && Object.values(entry?.csp ?? {}).every((list) => list.length === 0),
    entry && { missingDomains: entry.missingDomains, csp: entry.csp })
  const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
  const session = await openBrowser({ blockExternal: true })
  try {
    const marker = await send(session.page, 'empty-allowlist', [`MOCK_CALL ${EXCALIDRAW_VIEW} ${JSON.stringify({ elements })}`])
    await waitTurn(marker)
    await session.page.waitForTimeout(1000)
    await expandAll(session.page)
    const row = rowsOf(session.page, EXCALIDRAW_VIEW).first()
    const text = await rowText(row)
    check('页面上：提示哪个连接器的界面要哪些域名、现在没放开', text.includes('excalidraw 的界面要从这些地址加载内容：https://esm.sh') && text.includes('还没有放开'), text.slice(0, 300))
    const view = session.views.find((item) => item.tool === EXCALIDRAW_VIEW)
    check('界面文档的 CSP 里没有 esm.sh', view !== undefined && cspOrigins(view.headers['content-security-policy'] ?? '').length === 0, view?.headers['content-security-policy'])
    // 界面起不来：首次加载以后 15 秒没握手就关掉
    const deadline = Date.now() + 25_000
    let closed = false
    while (Date.now() < deadline && !closed) {
      closed = (await rowText(row)).includes(TIMEOUT_TEXT) && !(await hasFrame(row))
      if (!closed) await sleep(1000)
    }
    check('界面没起来：15 秒后关掉，提示还在', closed && (await rowText(row)).includes('还没有放开'))
    check('整个过程浏览器没有向外发出请求（往 esm.sh 的请求在浏览器里就被 CSP 拦下了）', session.reachedNetwork.length === 0, session.reachedNetwork.slice(0, 5))
    Object.assign(facts, { blockedInBrowser: session.failed.length, blockedSample: session.failed.slice(0, 3), pageErrors: session.errors.slice(0, 5) })
  } finally {
    await session.browser.close()
  }
}

/** 界面文档和代理页有多大（代理页是界面文档转义成脚本里的字符串以后再包一层）。 */
function viewSizes(session) {
  const view = session.views.find((entry) => entry.tool === EXCALIDRAW_VIEW && entry.status === 200)
  return { proxyPageBytes: view?.bytes ?? null, contentEncoding: view?.headers['content-encoding'] ?? null }
}

async function stepTiming() {
  await waitCatalog(allReady(EXCALIDRAW_VIEW), '把 Excalidraw 标成能显示')
  const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
  const session = await openBrowser({ timingLabels: exampleLabels() })
  try {
    const timing = await measureTimings(session, elements, 'timing')
    check('当场第一次：握手了，标签都画出来了', timing.live?.handshakeMs != null && timing.live?.drawnMs != null, timing.live)
    check('同一页里第二次：标签都画出来了', timing.liveAgain?.drawnMs != null, timing.liveAgain)
    check('刷新后从历史回放：标签都画出来了', timing.replay?.drawnMs != null, timing.replay)
    Object.assign(facts, { timing: { live: timing.live, liveAgain: timing.liveAgain, replay: timing.replay }, ...viewSizes(session), externalHostsContacted: [...session.contacted] })
  } finally {
    await session.browser.close()
  }
}

const OFFLINE_MAX_VIEW_BYTES_DEFAULT = 5 * 1024 * 1024
/** 连接器对外地址规范成路径以 / 结尾（连接器下发界面时填的就是这个）。 */
function publicBase() {
  const url = new URL(need('EXCALIDRAW_PUBLIC_URL'))
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`
  return url.href
}

async function stepOfflineArtifact() {
  const dist = join(need('OFFLINE_DIR'), 'dist')
  const record = JSON.parse(readFileSync(join(dist, 'jx-offline.json'), 'utf8'))
  const offline = checkArtifact(readFileSync(join(dist, 'mcp-app.html'), 'utf8'))
  check('不出网的界面文件里没有会被加载的外部地址（CDN 主机名、骨架里的 src/href、样式里的外部 url、脚本里的外部加载、名单外的地址都没有）', offline.ok, offline.problems)
  const original = checkArtifact(readFileSync(join(need('EXCALIDRAW_MCP_DIR'), 'dist', 'mcp-app.html'), 'utf8'))
  check('反例：原版的界面文件拿来查，查得出 esm.sh（检查本身是灵的）', !original.ok && (original.cdnHits['esm.sh'] ?? 0) > 0, { cdnHits: original.cdnHits, problems: original.problems.slice(0, 3) })
  check(`界面文件 ${record.view.bytes} 字节，在 @jx/mcp-apps 缺省的 maxViewBytes（5 MB）以内，不用调大`, record.view.bytes <= OFFLINE_MAX_VIEW_BYTES_DEFAULT, record.view)

  const url = `${need('EXCALIDRAW_URL')}/mcp`
  await mcpCall(url, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'jx-offline-check', version: '0' } })
  const tools = (await mcpCall(url, 'tools/list', {}, 2)).result?.tools?.map((tool) => tool.name) ?? []
  check('连接器不注册 export_to_excalidraw（不只靠禁止名单）；检查点的两个工具还在', !tools.includes('export_to_excalidraw') && tools.includes('save_checkpoint') && tools.includes('read_checkpoint') && tools.includes('create_view'), tools)
  const content = (await mcpCall(url, 'resources/read', { uri: 'ui://excalidraw/mcp-app.html' }, 3)).result?.contents?.[0]
  const publicUrl = new URL(need('EXCALIDRAW_PUBLIC_URL'))
  const csp = content?._meta?.ui?.csp
  check('界面资源只声明连接器自己的地址（资源和连接两类），不再有 esm.sh',
    JSON.stringify(csp) === JSON.stringify({ resourceDomains: [publicUrl.origin], connectDomains: [publicUrl.origin] }), csp)
  const meta = /<meta name="jx-excalidraw-assets" content="([^"]*)">/.exec(content?.text ?? '')?.[1]
  check('下发的界面里填上了字体的地址（连接器对外地址）', meta === publicBase(), meta)
  const fontUrl = new URL('fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2', meta ?? publicUrl).href
  const font = await fetch(fontUrl, { headers: { origin: 'null' } })
  check('连接器的 /fonts/ 能取到字体，带 Access-Control-Allow-Origin（界面在不透明的源里，跨源取字体）',
    font.status === 200 && font.headers.get('access-control-allow-origin') === '*' && (await font.arrayBuffer()).byteLength > 1000, { status: font.status, cors: font.headers.get('access-control-allow-origin') })
  const traversal = await fetch(`${need('EXCALIDRAW_URL')}/fonts/%2e%2e/index.js`)
  check('字体路由出不了字体目录（../ 回 404）', traversal.status === 404, traversal.status)
  Object.assign(facts, { record, artifact: { known: offline.known, problems: offline.problems }, originalProblems: original.problems.length, tools, csp })
}

/** 不出网的两步共用：画三次计时，查图、查请求。返回 session 以外的观察结果。 */
async function offlineDraw(session, label) {
  const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
  const labels = exampleLabels()
  const timing = await measureTimings(session, elements, label)
  const row = rowsOf(session.page, EXCALIDRAW_VIEW).first()
  const state = await waitDiagram(() => frameOf(row), labels)
  check(`图画出来了：有 svg，示例里的 ${labels.length} 个标签（订单系统架构、订单服务等）都在`, state.svg === true && state.missingLabels?.length === 0, state)
  check('当场、第二次、刷新后回放三次都画全了', [timing.live, timing.liveAgain, timing.replay].every((entry) => entry?.drawnMs != null), timing)
  return { timing, state, row, labels }
}

async function stepOfflineEmptyAllowlist() {
  const origin = new URL(need('EXCALIDRAW_PUBLIC_URL')).origin
  const catalog = await waitCatalog(allReady(EXCALIDRAW_VIEW), '把 Excalidraw 标成能显示')
  const entry = viewState(catalog, EXCALIDRAW_VIEW)
  check('目录：缺的域名只有连接器自己的地址，实际放开的一个都没有',
    JSON.stringify(entry?.missingDomains) === JSON.stringify([origin]) && Object.values(entry?.csp ?? {}).every((list) => list.length === 0),
    entry && { missingDomains: entry.missingDomains, csp: entry.csp })
  const session = await openBrowser({ blockExternal: true, timingLabels: exampleLabels() })
  try {
    const { timing, state, row } = await offlineDraw(session, 'offline-empty')
    check('字体取不到（宿主没放开连接器的地址），图照样画出来了：界面不登记字体、不设 Excalidraw 的字体地址，一个字体请求都没有（连被 CSP 拦下的都没有），文字用系统字体',
      session.fontRequests.length === 0 && !(state.faces ?? []).some((face) => face.family === 'Excalifont') && state.assetPath === null && state.missingLabels?.length === 0,
      { fontRequests: session.fontRequests.slice(0, 3), faces: state.faces, assetPath: state.assetPath })
    const view = session.views.find((item) => item.tool === EXCALIDRAW_VIEW && item.status === 200)
    const csp = view?.headers['content-security-policy'] ?? ''
    check('代理页的 CSP 没有放开任何外部地址，connect-src 是 none', view !== undefined && cspOrigins(csp).length === 0 && cspSources(csp, 'connect-src').join(' ') === "'none'", csp)
    const text = await rowText(row)
    check('页面上提示界面要连接器的地址、还没有放开（只是提示，不挡画图）',
      text.includes(`excalidraw 的界面要从这些地址加载内容：${origin}`) && text.includes('还没有放开'), text.slice(0, 200))
    // 握手了就不会被「15 秒没握手」关掉：等过 15 秒再看一眼，框还在
    await session.page.waitForTimeout(17_000)
    check('过了 15 秒框还在，没有被当成起不来关掉', (await hasFrame(row)) && !(await rowText(row)).includes(TIMEOUT_TEXT))
    const frame = await frameOf(row)
    const exported = frame === undefined ? { missing: true } : await postFromFrame(frame, {
      jsonrpc: '2.0', id: 'jx-offline-export', method: 'tools/call', params: { name: 'export_to_excalidraw', arguments: { json: '{}' } },
    })
    check('界面调 export_to_excalidraw：被拒（服务端根本没有这个工具，这一次导入也没写禁止名单）', exported.error?.code === -32000, exported)
    check('浏览器整个过程没有向回环地址以外发出任何请求（打算发的、被拦下的都算，0 条）', session.attempted.length === 0 && session.reachedNetwork.length === 0,
      { attempted: session.attempted.slice(0, 5), reachedNetwork: session.reachedNetwork.slice(0, 5) })
    Object.assign(facts, { timing, fonts: fontCounts(session.fontRequests), fontFailures: session.fontRequests.filter((request) => request.status !== 200).slice(0, 3), faces: state.faces, ...viewSizes(session), pageErrors: session.errors.slice(0, 5) })
  } finally {
    await session.browser.close()
  }
}

async function stepOfflineConnectorAllowlist() {
  const origin = new URL(need('EXCALIDRAW_PUBLIC_URL')).origin
  const catalog = await waitCatalog(allReady(EXCALIDRAW_VIEW), '把 Excalidraw 标成能显示')
  const entry = viewState(catalog, EXCALIDRAW_VIEW)
  check('目录：没有缺的域名，资源和连接两类都放开了连接器自己的地址',
    (entry?.missingDomains?.length ?? 1) === 0 && JSON.stringify(entry?.csp?.resourceDomains) === JSON.stringify([origin]) && JSON.stringify(entry?.csp?.connectDomains) === JSON.stringify([origin]),
    entry && { missingDomains: entry.missingDomains, csp: entry.csp })
  const session = await openBrowser({ blockExternal: true, timingLabels: exampleLabels() })
  try {
    const { timing, state } = await offlineDraw(session, 'offline-connector')
    const view = session.views.find((item) => item.tool === EXCALIDRAW_VIEW && item.status === 200)
    const csp = view?.headers['content-security-policy'] ?? ''
    check('代理页的 CSP 只放开了连接器这一个外部地址（字体和连接都有它），没有 esm.sh',
      cspOrigins(csp).join(' ') === origin && cspSources(csp, 'font-src').join(' ') === `data: ${origin}` && cspSources(csp, 'connect-src').join(' ') === origin
        && cspSources(csp, 'frame-src').join(' ') === "'none'", csp)
    const excalifont = state.faces?.filter((face) => face.family === 'Excalifont') ?? []
    check('字体从连接器取到了：Excalifont 加载成功，Excalidraw 的字体地址指向连接器',
      excalifont.some((face) => face.status === 'loaded') && state.assetPath === publicBase(),
      { excalifont, assetPath: state.assetPath })
    const fonts = fontCounts(session.fontRequests)
    check('往连接器取字体的请求都成功了，手写体那一个文件取到了', (fonts.Excalifont?.ok ?? 0) >= 1 && Object.values(fonts).every((count) => count.failed === 0), fonts)
    check('浏览器整个过程没有向回环地址以外发出任何请求（打算发的、被拦下的都算，0 条）', session.attempted.length === 0 && session.reachedNetwork.length === 0,
      { attempted: session.attempted.slice(0, 5), reachedNetwork: session.reachedNetwork.slice(0, 5) })
    Object.assign(facts, {
      timing, fonts, fontFiles: [...new Set(session.fontRequests.map((request) => new URL(request.url).pathname))],
      fontBytes: session.fontRequests.reduce((sum, request) => sum + (request.bytes ?? 0), 0),
      xiaolaiShardsFetched: fonts.Xiaolai?.ok ?? 0, faces: state.faces, ...viewSizes(session), pageErrors: session.errors.slice(0, 5),
    })
  } finally {
    await session.browser.close()
  }

  // 地址放开了，但字体取不到（往 /fonts/ 的请求一律掐掉）：图照样画，文字用系统字体
  const failing = await openBrowser({ blockExternal: true, failFonts: true })
  try {
    const labels = exampleLabels()
    const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
    const marker = await send(failing.page, 'offline-fonts-unavailable', [`MOCK_CALL ${EXCALIDRAW_VIEW} ${JSON.stringify({ elements })}`])
    await waitTurn(marker)
    await failing.page.waitForTimeout(1000)
    await expandAll(failing.page)
    const state = await waitDiagram(() => frameOf(rowsOf(failing.page, EXCALIDRAW_VIEW).first()), labels)
    const excalifont = state.faces?.filter((face) => face.family === 'Excalifont') ?? []
    check('字体取不到时（往 /fonts/ 的请求都失败）：Excalifont 加载失败，图照样画出来，标签都在',
      state.svg === true && state.missingLabels?.length === 0 && excalifont.length > 0 && excalifont.every((face) => face.status === 'error')
        && failing.fontRequests.length > 0 && failing.fontRequests.every((request) => request.status !== 200),
      { excalifont, fontRequests: failing.fontRequests.slice(0, 3), missingLabels: state.missingLabels })
    check('这时也没有往外的请求', failing.attempted.length === 0 && failing.reachedNetwork.length === 0, failing.attempted.slice(0, 5))
    facts.fontsUnavailable = { fontRequests: failing.fontRequests.length, faces: state.faces }
  } finally {
    await failing.browser.close()
  }
}

/**
 * 最小宿主：不经过 DSH，按 MCP Apps 协议握手、给入参，答应全屏。界面放进 sandbox="allow-scripts" 的 srcdoc 框，
 * 页面的 CSP 和 @jx/mcp-apps 的代理页一样（只放开连接器的地址）。@jx/mcp-apps 只有行内显示，编辑器（全屏）只能在这里看。
 * 页面本身是固定的；界面文档、入参由检查脚本在页面打开以后调 window.__jxStart 交进去（不拼进响应里）。
 */
const EDITOR_HOST_PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}iframe{display:block;border:0;width:100%;height:100%}</style></head><body>
<script>
window.__jxStart = function (html, elements, origin) {
  var frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  var state = window.__jxHost = { initialized: false, displayMode: 'inline' };
  function post(message) { frame.contentWindow.postMessage(message, '*'); }
  window.addEventListener('message', function (event) {
    var m = event.data;
    if (event.source !== frame.contentWindow || !m || m.jsonrpc !== '2.0') return;
    if (m.method === 'ui/initialize') {
      post({ jsonrpc: '2.0', id: m.id, result: {
        protocolVersion: m.params && m.params.protocolVersion, hostInfo: { name: 'jx-offline-editor-check', version: '0' },
        hostCapabilities: { serverTools: {}, logging: {}, sandbox: { permissions: {}, csp: { resourceDomains: [origin], connectDomains: [origin] } } },
        hostContext: { theme: 'light', displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'], containerDimensions: { width: 1200, maxHeight: 900 } } } });
    } else if (m.method === 'ui/notifications/initialized') {
      state.initialized = true;
      post({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: { elements: elements } } });
      post({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { content: [{ type: 'text', text: 'ok' }], structuredContent: { checkpointId: 'jx-offline-editor' } } });
    } else if (m.method === 'ui/request-display-mode') {
      state.displayMode = m.params && m.params.mode === 'fullscreen' ? 'fullscreen' : 'inline';
      post({ jsonrpc: '2.0', id: m.id, result: { mode: state.displayMode } });
      post({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { displayMode: state.displayMode, containerDimensions: { width: 1200, height: 900 } } });
    } else if (m.method === 'tools/call') {
      post({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: '' }] } });
    } else if (m.id !== undefined && m.method !== undefined) {
      post({ jsonrpc: '2.0', id: m.id, result: {} });
    }
  });
  frame.srcdoc = html;
  document.body.appendChild(frame);
};
</script>
</body></html>
`

async function stepOfflineEditor() {
  const origin = new URL(need('EXCALIDRAW_PUBLIC_URL')).origin
  const url = `${need('EXCALIDRAW_URL')}/mcp`
  await mcpCall(url, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'jx-offline-check', version: '0' } })
  const appHtml = (await mcpCall(url, 'resources/read', { uri: 'ui://excalidraw/mcp-app.html' }, 2)).result?.contents?.[0]?.text
  if (typeof appHtml !== 'string') throw new Error('读不到界面资源')
  const elements = JSON.stringify(JSON.parse(readFileSync(need('EXAMPLE_ELEMENTS'), 'utf8')))
  const labels = exampleLabels()
  const record = JSON.parse(readFileSync(join(need('OFFLINE_DIR'), 'dist', 'jx-offline.json'), 'utf8'))
  const csp = ['sandbox allow-scripts', "default-src 'none'", `script-src 'unsafe-inline' ${origin}`, `style-src 'unsafe-inline' ${origin}`,
    `img-src data: blob: ${origin}`, `font-src data: ${origin}`, `media-src data: blob: ${origin}`, `connect-src ${origin}`,
    "frame-src 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'none'"].join('; ')
  // 宿主页放在回环地址上：浏览器不让公网地址的页面去取本机、内网地址的字体，和 DSH 跑在本机时一样
  const server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp, 'cache-control': 'no-store' })
    response.end(EDITOR_HOST_PAGE)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const session = await newBrowserSession({ blockExternal: true })
  try {
    const { page } = session
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.evaluate(([html, input, allowed]) => window.__jxStart(html, input, allowed), [appHtml, elements, origin])
    const appFrame = async () => page.frames().find((frame) => frame !== page.mainFrame())
    const inline = await waitDiagram(appFrame, labels)
    check('最小宿主里（同样的 CSP、沙箱和协议）行内先画出来了', inline.svg === true && inline.missingLabels?.length === 0, inline)
    const inlineFonts = fontCounts(session.fontRequests)
    const frame = await appFrame()
    await frame.hover('.main').catch(() => undefined)
    await frame.click('.fullscreen-btn', { force: true, timeout: 5000 })
    let mounted = false
    for (let i = 0; i < 60 && !mounted; i += 1) {
      mounted = await frame.evaluate(() => document.querySelector('.excalidraw') !== null).catch(() => false)
      if (!mounted) await sleep(300)
    }
    check('点了全屏、宿主答应以后，编辑器挂上了', mounted, await page.evaluate(() => window.__jxHost))
    // 原版在编辑器右上角放一个上传到 excalidraw.com 的「Export」按钮（title 是 Export to Excalidraw）
    const exportButton = await frame.evaluate(() => document.querySelector('[title="Export to Excalidraw"]') !== null).catch(() => null)
    check('编辑器里没有上传到 excalidraw.com 的「Export」按钮', mounted && exportButton === false, { exportButton })
    // 等字体请求停下来：连续 2 秒没有新的，最多 20 秒
    let count = -1
    for (let waited = 0; waited < 20_000 && count !== session.fontRequests.length; waited += 2000) {
      count = session.fontRequests.length
      await sleep(2000)
    }
    const fonts = fontCounts(session.fontRequests)
    const shards = fonts.Xiaolai?.ok ?? 0
    const total = record.fonts.families.Xiaolai?.files ?? 0
    const xiaolaiBytes = session.fontRequests.filter((request) => fontFamilyOf(request.url) === 'Xiaolai').reduce((sum, request) => sum + (request.bytes ?? 0), 0)
    check(`编辑器按需取中文手写体：只取了画这张图要的 ${shards} 个分片（共 ${total} 个），都成功`, shards > 0 && shards < total && (fonts.Xiaolai?.failed ?? 0) === 0, fonts)
    check('行内和编辑器整个过程都没有往外的请求', session.attempted.length === 0 && session.reachedNetwork.length === 0,
      { attempted: session.attempted.slice(0, 5), reachedNetwork: session.reachedNetwork.slice(0, 5) })
    Object.assign(facts, {
      inlineFonts, editorFonts: fonts, xiaolaiShards: shards, xiaolaiTotal: total, xiaolaiBytes,
      fontFiles: [...new Set(session.fontRequests.map((request) => new URL(request.url).pathname))], pageErrors: session.errors.slice(0, 5),
    })
  } finally {
    await session.browser.close()
    server.close()
  }
}

const STEPS = {
  preflight: stepPreflight,
  config: stepConfig,
  main: stepMain,
  restart: stepRestart,
  'waiting-credentials': stepWaitingCredentials,
  'credentials-restored': stepCredentialsRestored,
  'empty-allowlist': stepEmptyAllowlist,
  timing: stepTiming,
  'offline-artifact': stepOfflineArtifact,
  'offline-editor': stepOfflineEditor,
  'offline-empty-allowlist': stepOfflineEmptyAllowlist,
  'offline-connector-allowlist': stepOfflineConnectorAllowlist,
}

if (!Object.hasOwn(STEPS, step)) {
  console.error(`check-mcp-app: 步骤只能是 ${Object.keys(STEPS).join('、')}`)
  process.exit(2)
}
let environmentError
try {
  await STEPS[step]()
} catch (error) {
  if (error instanceof EnvironmentError) environmentError = error.message
  check('这一步跑完了', false, String(error?.message ?? error))
}
const ok = checks.every((entry) => entry.ok)
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, `mcp-app-${step}.json`), `${JSON.stringify({ step, ok, checkedAt: new Date().toISOString(), checks, facts }, null, 2)}\n`)
console.log(`check-mcp-app: 步骤 ${step}：${ok ? '通过' : '没通过'}`)
for (const entry of checks) console.log(`  ${entry.ok ? '通过' : '没通过'}  ${entry.name}${entry.ok || entry.detail === undefined ? '' : `：${JSON.stringify(entry.detail).slice(0, 400)}`}`)
if (environmentError !== undefined) console.error(`check-mcp-app: ${environmentError}`)
process.exit(environmentError !== undefined ? 2 : ok ? 0 : 1)
