#!/usr/bin/env node
// 品牌回归：起一个本机实例（发行目录的启动器 + 本机假模型），用无头 Chromium 把界面走一遍，
// 收文案审计（__JX_BRAND_AUDIT__()）和三处靠 DSH 内部结构的替换，和入库的 distribution/baselines/brand-audit.json 比。
//
// 走的界面：首页 → 发一句话（假模型慢慢回，趁「运行中」看对话进行中的图形）→ 会话页（看标签页标题）→
// 设置的各个分区 → 插件页 → 设备台账。每一步截一张图，最后在深色下再截一张首页，给人看。
// 收的东西：
//   copyAudit       文案审计：还带上游产品名、没盖掉的条数（productLeft，应当是 0），带厂商名的条数，
//                   以及每一条带上游字样的文案（命名空间、语言、键、盖住没有、上游原文的摘要）。
//                   原文和盖上去的文字全文在截图目录的 copy-audit-full.json 里。
//   bootPage        启动加载页：上游的字样有没有被藏掉（font-size: 0），::after 换成了什么。
//   runningIndicator 对话进行中：鲸鱼尾巴有没有被藏掉，换成的圆点在不在。
//   tabTitle        打开会话以后标签页上的标题。
//   pageText        各个界面的可见文字里，还带上游产品名的行（有意保留的那几处也在里面，见品牌包说明的 C、D 两节）。
//   desktopStepSelectors 桌面壳自检脚本按无障碍标签找的几个元素还在不在（自检要起窗口，这里先在浏览器里看）。
//   workbench       插件样板「设备台账」：侧栏入口、整页面板、插件自己的后端接口通不通（台账条数）。
//
// 用法：node distribution/tests/brand-audit.mjs [--check | --update] [--port <端口>] [--shots <目录>]
//   不带参数：只跑、打印摘要；--check：和基线比，不一致打印差异、退出码 1；--update：覆盖基线。
//   端口不给就找一个空闲的（避开 3180、3182、9222、9229、9230）。截图默认放 distribution/.dev/brand-audit/。
// 前提：
//   - 发行目录装好了依赖（npm ci --ignore-scripts）；仓库根 pnpm install 过（用 apps/console 的 Playwright）；
//   - Playwright 的浏览器：pnpm --filter @jx/console exec playwright install chromium --only-shell
//     （装到别处时用 PLAYWRIGHT_BROWSERS_PATH 指过去）。
// 隔离：DSH_HOME、DSH_AGENTS_HOME、JX_DOCUMENTS_DIR、HOME、TMPDIR 都指到一个临时目录，跑完删掉。

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = realpathSync(resolve(here, '..'))
const repo = resolve(dist, '..')
const baselinePath = join(dist, 'baselines', 'brand-audit.json')
const RESERVED_PORTS = new Set([3180, 3182, 9222, 9229, 9230])

const argv = process.argv.slice(2)
let mode = 'print'
let port
let shots = join(dist, '.dev', 'brand-audit')
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--check') mode = 'check'
  else if (argv[i] === '--update') mode = 'update'
  else if (argv[i] === '--port') port = Number(argv[++i])
  else if (argv[i] === '--shots') shots = resolve(argv[++i] ?? '')
  else {
    console.error(`brand-audit: 不认识的参数 ${argv[i]}`)
    process.exit(2)
  }
}
if (port !== undefined && (!Number.isInteger(port) || RESERVED_PORTS.has(port))) {
  console.error(`brand-audit: 端口 ${String(port)} 不能用（3180、3182、9222、9229、9230 留给别的）`)
  process.exit(2)
}

let chromium
try {
  const requireFromConsole = createRequire(join(repo, 'apps', 'console', 'package.json'))
  chromium = requireFromConsole('@playwright/test').chromium
} catch {
  console.error('brand-audit: 找不到 Playwright。先在仓库根执行 pnpm install --frozen-lockfile')
  process.exit(2)
}
const dshManifest = join(dist, 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
if (!existsSync(dshManifest)) {
  console.error(`brand-audit: 发行目录还没装依赖，先执行 (cd ${dist} && npm ci --ignore-scripts)`)
  process.exit(2)
}
const dshVersion = JSON.parse(readFileSync(dshManifest, 'utf8')).version

const freePort = () => new Promise((resolvePort, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const { port: p } = server.address()
    server.close(() => resolvePort(p))
  })
})
const pickPort = async () => {
  for (;;) {
    const p = await freePort()
    if (!RESERVED_PORTS.has(p)) return p
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'jx-brand-audit-')))
const dirs = Object.fromEntries(['home', 'tmp', 'dsh-home', 'agents-home', 'documents', 'work'].map((name) => [name, join(scratch, name)]))
for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true })
const workspace = join(dirs.documents, 'deepseek-harness', 'default-workspace')
mkdirSync(workspace, { recursive: true })
writeFileSync(join(workspace, 'jiangxin-demo.txt'), '匠心工业智能体平台演示：品牌回归用的文件。\n')
rmSync(shots, { recursive: true, force: true })
mkdirSync(shots, { recursive: true })

const children = []
const baseEnv = {
  PATH: process.env.PATH ?? '/usr/bin:/bin',
  HOME: dirs.home,
  TMPDIR: dirs.tmp,
  LANG: 'C.UTF-8',
}

/** 起一个子进程，等标准输出或标准错误里出现 pattern。 */
function startAndWait(command, args, options, pattern, timeoutMs) {
  const child = spawn(command, args, { ...options, stdio: ['pipe', 'pipe', 'pipe'] })
  children.push(child)
  let output = ''
  return new Promise((resolveStart, reject) => {
    const timer = setTimeout(() => reject(new Error(`等 ${command} 就绪超时，输出：\n${output.slice(-2000)}`)), timeoutMs)
    const onData = (chunk) => {
      output += chunk.toString()
      const m = pattern.exec(output)
      if (m !== null) {
        clearTimeout(timer)
        resolveStart({ child, match: m })
      }
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`${command} 提前退出（${String(code)}），输出：\n${output.slice(-2000)}`))
    })
  })
}

async function stopAll() {
  for (const child of children.reverse()) {
    if (child.exitCode !== null || child.signalCode !== null) continue
    await new Promise((resolveStop) => {
      const timer = setTimeout(() => child.kill('SIGKILL'), 10000)
      child.once('exit', () => {
        clearTimeout(timer)
        resolveStop()
      })
      child.kill('SIGTERM')
    })
  }
}

/** 页面上可见文字里还带上游产品名的行（和文案审计用同一个判断：去掉技术字样后看 DSH、Harness、深度求索）。 */
const PAGE_TEXT_PROBE = `(() => {
  const product = /\\bDSH\\b|harness|深度求索/i
  const technical = /\\$?DSH_[A-Z_]+|DEEPSEEK_[A-Z_]+|~\\/\\.dsh\\b|\\bdsh[-.][a-z0-9][a-z0-9.-]*|\\bdsh (?:plugin|web|tui|headless)\\b|https?:\\/\\/[^\\s）)]+/gi
  return [...new Set(document.body.innerText.split('\\n').map((line) => line.trim()).filter((line) => line !== '' && product.test(line.replace(technical, ' '))))].sort()
})()`

const result = { dsh: dshVersion, steps: [] }
let failed = false
let browser

async function main() {
  const modelPort = await pickPort()
  const webPort = port ?? await pickPort()
  await startAndWait(process.execPath, [join(repo, 'tools', 'mock-model', 'server.mjs')], {
    cwd: dirs.work,
    env: {
      ...baseEnv,
      MOCK_MODEL_HOST: '127.0.0.1',
      MOCK_MODEL_PORT: String(modelPort),
      MOCK_MODEL_LOG: join(scratch, 'model-requests.jsonl'),
      // 慢慢回，好在「运行中」的时候看对话进行中的图形。
      MOCK_MODEL_CHUNK_DELAY_MS: '250',
      MOCK_MODEL_EXIT_WITH_PARENT: '1',
    },
  }, /127\.0\.0\.1:\d+/, 15000)

  const { match } = await startAndWait('bash', [join(dist, 'bin', 'jx-dsh'), '--profile', 'web', '--host', '127.0.0.1', '--port', String(webPort), '--no-open'], {
    cwd: dirs.work,
    env: {
      ...baseEnv,
      DSH_HOME: dirs['dsh-home'],
      DSH_AGENTS_HOME: dirs['agents-home'],
      JX_DOCUMENTS_DIR: dirs.documents,
      JX_MODEL_BASE_URL: `http://127.0.0.1:${String(modelPort)}/v1`,
      JX_MODEL_API_KEY: 'jx-local-mock-key-not-a-secret',
    },
  }, /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+)/, 120000)
  const url = match[1]
  const origin = new URL(url).origin

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 1280, height: 860 }, colorScheme: 'light' })
  // 启动加载页只在插件加载完之前出现，等页面起来再找就晚了：在页面脚本之前装一个观察者，它一出现就记下来。
  await context.addInitScript(() => {
    const selector = '[data-dsh-boot] > div > div:first-child'
    const record = () => {
      if (globalThis.__JX_BOOT_PROBE__ !== undefined) return
      const el = document.querySelector(selector)
      if (el === null) return
      globalThis.__JX_BOOT_PROBE__ = {
        upstreamTextHidden: getComputedStyle(el).fontSize === '0px',
        replacement: getComputedStyle(el, '::after').content,
      }
    }
    new MutationObserver(record).observe(document, { childList: true, subtree: true })
  })
  const page = await context.newPage()
  page.on('request', (request) => {
    const u = request.url()
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) result.steps.push({ step: '页面向实例以外发请求', url: u })
  })
  const pageText = {}
  let shot = 0

  async function step(name, fn) {
    try {
      await fn()
      result.steps.push({ step: name, ok: true })
    } catch (error) {
      failed = true
      result.steps.push({ step: name, ok: false, error: String(error?.message ?? error).split('\n')[0].slice(0, 300) })
    }
    await page.screenshot({ path: join(shots, `${String(++shot).padStart(2, '0')}-${name}.png`) }).catch(() => {})
  }
  const collectText = async (where) => {
    pageText[where] = await page.evaluate(PAGE_TEXT_PROBE).catch((error) => [`（读不到：${String(error?.message ?? error).slice(0, 120)}）`])
  }
  const clickFirstVisible = async (locator, what) => {
    const count = await locator.count()
    for (let i = 0; i < count; i++) {
      const item = locator.nth(i)
      if (await item.isVisible().catch(() => false)) {
        await item.click()
        return
      }
    }
    throw new Error(`找不到可见的「${what}」`)
  }

  await step('首页', async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})
    const notice = page.getByRole('button', { name: '继续', exact: true })
    await notice.waitFor({ state: 'visible', timeout: 15000 })
    await notice.click()
    await sleep(1000)
    await collectText('首页')
  })
  result.bootPage = await page.evaluate(() => globalThis.__JX_BOOT_PROBE__ ?? null).catch(() => null)
  result.tabTitleOnHome = await page.title()

  await step('对话进行中', async () => {
    const box = page.getByRole('textbox', { name: /描述你想要构建的内容|发消息或创建任务/ }).first()
    await box.waitFor({ state: 'visible', timeout: 30000 })
    await box.click()
    await box.fill('你好，介绍一下你自己')
    // 桌面壳的自检脚本（apps/desktop/tests/steps/chat-roundtrip.js）按这几个无障碍标签找元素；
    // 自检要起 Electron 的窗口，这里在同一个界面上先确认它们还在。
    result.desktopStepSelectors = await page.evaluate(() => {
      const labels = [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? '')
      return {
        '选择模型按钮（aria-label 以「选择模型」开头）': labels.some((label) => /^(选择模型|Select model)/.test(label)),
        '输入框 [role="textbox"][contenteditable="true"]': document.querySelector('[role="textbox"][contenteditable="true"]') !== null,
        '发送按钮（aria-label「发送消息」）': labels.some((label) => ['发送消息', 'Send message'].includes(label)),
      }
    })
    await page.keyboard.press('Enter')
    const icon = page.locator("[data-chat-running] > span:last-child > span[aria-hidden='true']:first-child")
    await icon.first().waitFor({ state: 'attached', timeout: 30000 })
    result.runningIndicator = await icon.first().evaluate((el) => ({
      upstreamGraphicHidden: [...el.children].length > 0 && [...el.children].every((child) => getComputedStyle(child).display === 'none'),
      dot: getComputedStyle(el, '::before').content,
    }))
    await page.screenshot({ path: join(shots, `${String(shot).padStart(2, '0')}-对话进行中-运行中.png`) }).catch(() => {})
  })

  await step('会话页', async () => {
    await page.locator('[data-chat-running]').first().waitFor({ state: 'detached', timeout: 120000 })
    await sleep(2000)
    result.tabTitle = await page.title()
    await collectText('会话页')
  })

  await step('设置', async () => {
    await clickFirstVisible(page.getByRole('button', { name: '设置', exact: true }), '设置')
    await sleep(1500)
    const seen = []
    for (const tab of ['通用设置', '模型', '内置插件', 'Agent 预设', '快捷键', '外观', '数据']) {
      const target = page.getByText(tab, { exact: true })
      if (!(await target.first().isVisible().catch(() => false))) continue
      await clickFirstVisible(target, tab)
      await sleep(1500)
      seen.push(tab)
      await collectText(`设置 · ${tab}`)
      await page.screenshot({ path: join(shots, `${String(shot).padStart(2, '0')}-设置-${tab.replace(/\s+/g, '')}.png`) }).catch(() => {})
    }
    result.settingsTabs = seen
    if (seen.length === 0) throw new Error('设置里一个分区也没点到')
    await page.keyboard.press('Escape')
    await sleep(800)
  })

  await step('插件页', async () => {
    await clickFirstVisible(page.getByRole('button', { name: '插件', exact: true }), '插件')
    await sleep(3000)
    await collectText('插件页')
  })

  // 插件样板：侧栏入口（sidebar.panellist）、整页面板（main）、插件自己的后端路由（ctx.connection.fetch.register）。
  await step('设备台账', async () => {
    const listed = page.waitForResponse((response) => response.url().endsWith('/api/jx-workbench/equipment/list'), { timeout: 30000 })
    await clickFirstVisible(page.getByText('设备台账', { exact: true }), '设备台账')
    const response = await listed
    const body = await response.json().catch(() => null)
    result.workbench = { listStatus: response.status(), total: body?.total ?? null }
    await sleep(1500)
    await collectText('设备台账')
  })

  // 文案审计：词典是各个界面打开时才注册的，所以放在把界面走完以后。
  const audit = await page.evaluate(() => {
    const fn = globalThis.__JX_BRAND_AUDIT__
    return typeof fn === 'function' ? fn() : null
  })
  // 基线里每条只记上游原文的摘要（改了一个字摘要就变），全文和我们盖上去的文字另存一份给人看。
  const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)
  if (audit !== null) writeFileSync(join(shots, 'copy-audit-full.json'), JSON.stringify(audit, null, 2) + '\n')
  result.copyAudit = audit === null
    ? { error: '页面上没有 __JX_BRAND_AUDIT__：品牌包的浏览器一半没加载' }
    : {
        ...(audit.error !== undefined ? { error: audit.error } : {}),
        scanned: audit.scanned,
        productLeft: audit.productLeft,
        vendor: audit.vendor,
        rows: audit.rows.map((row) => `${row.ns} | ${row.locale} | ${row.key} | ${row.kind === 'product' ? '产品名' : '厂商名'} | ${row.covered ? '已盖' : '没盖'} | 原文摘要 ${digest(row.original)}`),
      }
  result.pageText = pageText

  // 深色下给人看的两张图。
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' }).catch(() => {})
  await sleep(3000)
  await page.screenshot({ path: join(shots, `${String(++shot).padStart(2, '0')}-首页-深色.png`) }).catch(() => {})
}

let exitCode = 0
try {
  await main()
} catch (error) {
  failed = true
  result.error = String(error?.message ?? error).slice(0, 2000)
} finally {
  await browser?.close().catch(() => {})
  await stopAll()
  rmSync(scratch, { recursive: true, force: true })
}

// 基线里不放截图、端口和临时目录；步骤只留名字和成败。
const stableText = (value) => JSON.stringify(value, null, 2).split(scratch).join('<临时目录>').split(dist).join('<发行目录>') + '\n'
const current = stableText(result)
const summary = result.copyAudit === undefined
  ? '没跑到文案审计'
  : `文案审计：扫了 ${String(result.copyAudit.scanned)} 条，没盖掉的产品名 ${String(result.copyAudit.productLeft)} 条，厂商名 ${String(result.copyAudit.vendor)} 条`
console.error(`brand-audit: ${summary}；截图在 ${shots}`)
if (failed) {
  console.error(`brand-audit: 有步骤失败：${result.error ?? result.steps.filter((s) => s.ok === false).map((s) => `${s.step}（${s.error}）`).join('；')}`)
  exitCode = 1
}

if (mode === 'print') {
  process.stdout.write(current)
} else if (mode === 'update') {
  if (failed) {
    console.error('brand-audit: 有步骤失败，不覆盖基线')
    exitCode = 1
  } else {
    mkdirSync(dirname(baselinePath), { recursive: true })
    writeFileSync(baselinePath, current)
    console.error(`brand-audit: 已更新基线 ${baselinePath}`)
  }
} else if (!existsSync(baselinePath)) {
  console.error(`brand-audit: 没有基线 ${baselinePath}，先用 --update 生成`)
  exitCode = 1
} else if (readFileSync(baselinePath, 'utf8') !== current) {
  const fresh = join(shots, 'current.json')
  writeFileSync(fresh, current)
  const diff = spawnSync('diff', ['-u', '--label', 'baselines/brand-audit.json（基线）', '--label', '这次', baselinePath, fresh], { encoding: 'utf8' })
  process.stdout.write(diff.stdout || '和基线不同\n')
  console.error('brand-audit: 和基线不一致。productLeft 变大是上游新增了带品牌的句子；行没了是上游删了或改了键；三处内部结构的结果变了要看截图。确认以后用 --update 覆盖基线。')
  exitCode = 1
} else {
  console.error('brand-audit: 和基线一致')
}
process.exit(exitCode)
