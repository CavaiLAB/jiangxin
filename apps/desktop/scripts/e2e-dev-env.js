#!/usr/bin/env node
'use strict';

/**
 * 端到端验证，不开窗口：真的 Kun（tools/dev-env 起的本机联调环境）加真的 DSH（runtime/）加本机模型中转。
 *   1. 平台模式的补丁与环境变量和壳走同一段代码（planLaunch、attachModelBroker），DSH 用 Electron 自带的 Node 跑；
 *   2. 没登录：DSH 的模型目录是空的；
 *   3. 登录：缺省照窗口里的登录层走——授权地址带 display=popup，交给无头 Chromium（Playwright）的一个新的浏览器上下文
 *      （登录层每次打开都清 Cookie），User-Agent 和登录层的一样只含 ASCII，每一跳都按登录层的规则（src/login-layer.js 的
 *      classifyNavigation）核一遍；--via browser 照原来的「系统浏览器」走（不带 display，一直用同一个浏览器上下文）。
 *      在平台的登录页上用演示管理员的账号登录，在确认页上点「允许」，浏览器回到本机回调；壳换码、核身份令牌、经网关问工作空间的名字；
 *      平台的会话列表里桌面端单独一行；
 *   3b. 切换工作空间（只在缺省的登录层方式下）：已经登录时再登录一次，登录期间原来的登录还在；新的成了才替换，
 *      原来那份让平台吊销（会话列表里桌面端还是一行，原来的刷新令牌续期被拒）；
 *   4. 登录以后不重启 DSH，模型目录里就是平台开放给演示工作空间的模型；
 *   5. 建会话、发一句话，等假模型的答复出现在会话里；假模型收到的请求是平台转过来的（模型名是上游的名字，不带任何凭据）；
 *   6. 退出登录：平台吊销刷新令牌（再拿它续期被拒），会话列表里桌面端那一行没了；目录又是空的；
 *      在用过模型的会话里再发一句，会话里出现「现在没有可用的模型……」，对话请求没有发到中转；
 *   7. 日志里没有票据、令牌、授权码和口令；停掉以后票据文件删掉、DSH 的端口释放。
 *
 * 先起环境：tools/dev-env/dev-env.sh up。环境的地址和种子账号从它的状态目录读（JX_DEVENV_STATE，缺省 tools/dev-env/.dev），
 * 口令只在内存里。Playwright 用仓库根工作区里装的那一份（apps/console 的开发依赖），浏览器用它自己的无头 Chromium。
 * 桌面壳这一侧的状态全在系统临时目录里新建的目录下（JX_DESKTOP_STATE_DIR；DSH_HOME、DSH_AGENTS_HOME 由 planLaunch 指到它下面；
 * DSH 进程的 HOME、TMPDIR 也指到它下面），起任何东西之前先核一遍，跑完删掉。DSH 监听一个临时端口。不碰系统钥匙串（令牌存取用测试用的内存密钥）。
 *
 * 用法（在 apps/desktop 下，先 npm ci、node node_modules/electron/install.js、npm run runtime:install）：
 *   node scripts/e2e-dev-env.js                用 Electron 自带的 Node 跑 DSH（和壳一样）
 *   node scripts/e2e-dev-env.js --system-node  用当前这个 node 跑 DSH
 *   node scripts/e2e-dev-env.js --keep         跑完不删临时目录（看日志用）
 *   node scripts/e2e-dev-env.js --via browser  登录照「系统浏览器」的方式走（缺省是窗口里的登录层）
 * 输出一份 JSON 结果，里面没有票据、令牌、授权码、Cookie 和口令。
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { exchangeLaunchUrl } = require('../src/auth');
const { callbackPageText } = require('../src/account/messages');
const { platformUserAgent } = require('../src/account/platform-fetch');
const { resolvePlatformConfig } = require('../src/account/platform-config');
const { AccountSession } = require('../src/account/session');
const { createTokenStore } = require('../src/account/token-store');
const { ENV } = require('../src/config');
const { DshHost } = require('../src/host');
const { planLaunch } = require('../src/launch');
const { classifyNavigation, platformOrigins } = require('../src/login-layer');
const { startModelBroker } = require('../src/model-broker');
const { attachModelBroker } = require('../src/model-mode');
const { fakeCipher } = require('../tests/helpers/local');

const APP_DIR = path.resolve(__dirname, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const ELECTRON = path.join(APP_DIR, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');
const DEV_ENV_STATE = path.resolve(process.env.JX_DEVENV_STATE ?? path.join(REPO, 'tools', 'dev-env', '.dev'));

/** 没有可用模型时适配器给的那句话，和 apps/web/managed/adapter.mjs 里的 noModels 一字不差。 */
const NO_MODELS_TEXT = '现在没有可用的模型：请先登录匠心工业智能体平台；已经登录的话，是平台还没有向你开放模型，请联系管理员。';
/** 假模型对普通问题的固定答复里的一段（tools/mock-model/server.mjs 的 PLAIN_REPLY）。 */
const MOCK_REPLY_PART = '演示用的本机假模型';

/**
 * 会话页里以出错结束的回合，按先后。
 * @param {unknown} page session/page 的结果
 * @returns {Array<{ message: unknown, code: unknown }>}
 */
function turnErrors(page) {
  const records = /** @type {{ records?: Array<{ event?: { type?: string, data?: { reason?: { kind?: string, error?: { message?: unknown, code?: unknown } } } } }> } | undefined} */ (page)?.records ?? [];
  return records.flatMap((record) => {
    const event = record?.event;
    if (event?.type !== 'turn/end' || event.data?.reason?.kind !== 'error') return [];
    return [{ message: event.data.reason.error?.message, code: event.data.reason.error?.code }];
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {net.AddressInfo} */ (server.address());
      server.close(() => resolve(port));
    });
  });
}

/** @param {number} port */
function portBusy(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (/** @type {boolean} */ busy) => {
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(1000);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

const delay = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {string} file */
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/**
 * 结束浏览器在身份服务里的当前会话（会话中心的吊销接口，带防伪令牌）。
 * @param {import('playwright').BrowserContext} context
 * @param {string} issuer
 */
async function endBrowserSession(context, issuer) {
  const listed = await context.request.get(new URL('api/identity/sessions', issuer).href);
  const body = await listed.json().catch(() => undefined);
  const current = Array.isArray(body?.sessions) ? body.sessions.find((/** @type {{ current?: boolean }} */ item) => item.current === true) : undefined;
  if (current === undefined) return false;
  const csrf = await (await context.request.get(new URL('api/identity/csrf', issuer).href)).json();
  const revoked = await context.request.post(new URL(`api/identity/sessions/${current.id}:revoke`, issuer).href, {
    headers: { [csrf.header]: csrf.token, 'content-type': 'application/json' },
    data: '{}',
  });
  return revoked.status() === 200;
}

/** 仓库根工作区里装的 Playwright（apps/console 的开发依赖）。 */
function loadPlaywright() {
  try {
    return createRequire(path.join(REPO, 'apps', 'console', 'package.json'))('@playwright/test');
  } catch {
    throw new Error('找不到 Playwright：先在仓库根 pnpm install --frozen-lockfile；浏览器没装的话再 pnpm --filter @jx/console exec playwright install chromium');
  }
}

async function main() {
  const keep = process.argv.includes('--keep');
  const systemNode = process.argv.includes('--system-node');
  const viaIndex = process.argv.indexOf('--via');
  const via = viaIndex < 0 ? 'window' : process.argv[viaIndex + 1];
  if (via !== 'window' && via !== 'browser') throw new Error(`--via 只认 window 或 browser：${String(via)}`);
  if (!systemNode && !fs.existsSync(ELECTRON)) throw new Error(`没有 Electron 的可执行文件：${ELECTRON}（先 npm ci、node node_modules/electron/install.js，或加 --system-node）`);
  const endpointsFile = path.join(DEV_ENV_STATE, 'endpoints.json');
  if (!fs.existsSync(endpointsFile)) throw new Error(`没找到本机联调环境（${endpointsFile}）：先 tools/dev-env/dev-env.sh up`);
  const endpoints = readJson(endpointsFile);
  const accounts = readJson(endpoints.accounts);
  const admin = accounts.demoAdmin;
  if (typeof admin?.password !== 'string') throw new Error('种子账号还没准备好：先让 tools/dev-env/dev-env.sh up 跑完');
  const { chromium } = loadPlaywright();

  // 秘密只在内存里：口令、令牌、授权码、票据。最后拿来查日志和结果里有没有漏出去。
  /** @type {Set<string>} */
  const secrets = new Set([admin.password, accounts.operator?.password].filter((value) => typeof value === 'string'));
  /** 刷新令牌按先后记下，退出登录以后拿最后一个去试续期。 */
  /** @type {string[]} */
  const refreshTokens = [];
  /**
   * 交给登录状态机和中转的 fetch：令牌端点的答复里的令牌记进 secrets。
   * @type {typeof fetch}
   */
  const recordingFetch = async (input, init) => {
    const response = await fetch(input, init);
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.pathname === '/connect/token' && response.ok) {
      const body = await response.clone().json().catch(() => undefined);
      for (const name of ['access_token', 'refresh_token', 'id_token']) if (typeof body?.[name] === 'string') secrets.add(body[name]);
      if (typeof body?.refresh_token === 'string') refreshTokens.push(body.refresh_token);
    }
    return response;
  };

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-e2e-dev-env-'));
  const stateDir = path.join(root, 'state');
  const homeDir = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  const tmpDir = path.join(root, 'tmp');
  for (const dir of [homeDir, workspace, tmpDir]) fs.mkdirSync(dir, { recursive: true });

  /** @type {Record<string, unknown>} */
  const result = { environment: { issuer: endpoints.issuer, gateway: endpoints.gateway }, via, stateDir: keep ? stateDir : '（跑完已删）' };
  /** @type {Array<{ id: string, title: string, ok: boolean, detail?: unknown }>} */
  const steps = [];
  const step = (/** @type {string} */ id, /** @type {string} */ title, /** @type {boolean} */ ok, /** @type {unknown} */ detail) => {
    steps.push({ id, title, ok: Boolean(ok), ...(detail === undefined ? {} : { detail }) });
    process.stderr.write(`  ${ok ? '通过' : '没通过'} ${id} ${title}\n`);
  };
  /** @type {string[]} */
  const shellLogs = [];
  const log = (/** @type {string} */ line) => shellLogs.push(line);

  // 1. 平台模式的补丁与环境变量，和壳走同一段代码；起任何东西之前先核状态目录。
  /** @type {Record<string, string | undefined>} */
  const env = { PATH: process.env.PATH, LANG: 'zh_CN.UTF-8', TMPDIR: tmpDir, HOME: homeDir, [ENV.stateDir]: stateDir, [ENV.port]: String(await freePort()) };
  if (systemNode) env[ENV.hostNode] = process.execPath;
  /** @type {ReturnType<typeof planLaunch>} */
  let plan;
  try {
    plan = planLaunch({ env, isPackaged: false, resourcesPath: '', appDir: APP_DIR, bakedStateRoot: undefined, electronBinary: ELECTRON, platformConfigured: true });
    if (plan.model.mode !== 'platform') throw new Error(`应当是平台模式，现在是 ${plan.model.mode}`);
    const bases = [root, fs.realpathSync(root)];
    const inside = (/** @type {string | undefined} */ dir) => typeof dir === 'string' && bases.some((base) => path.resolve(dir).startsWith(base + path.sep));
    const hostEnv = plan.hostOptions.env;
    if (!inside(hostEnv.DSH_HOME) || !inside(hostEnv.DSH_AGENTS_HOME) || hostEnv.HOME !== homeDir || hostEnv.TMPDIR !== tmpDir) {
      throw new Error('DSH_HOME、DSH_AGENTS_HOME、HOME 或 TMPDIR 不在这次新建的临时目录里，不往下跑');
    }
  } catch (error) {
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
    throw error;
  }
  result.dsh = plan.distribution.dshVersion;
  result.runner = plan.hostOptions.electronAsNode ? 'electron-as-node' : 'system-node';
  result.overlayDisables = [...fs.readFileSync(plan.overlayFile, 'utf8').matchAll(/^- id: ([\w-]+)\n {2}disabled: true$/gm)].map((match) => match[1]);

  /** @type {import('playwright').Browser | undefined} */
  let browser;
  /** @type {import('playwright').BrowserContext | undefined} */
  let context;
  /** 用过的浏览器上下文（登录层的方式下每次登录一个），最后各自结束在平台上的登录。 */
  /** @type {import('playwright').BrowserContext[]} */
  const contexts = [];
  /** @type {AccountSession | undefined} */
  let account;
  /** @type {import('../src/model-broker').ModelBroker | undefined} */
  let broker;
  /** @type {DshHost | undefined} */
  let host;
  try {
    const config = resolvePlatformConfig({
      env: { I: endpoints.issuer, G: endpoints.gateway, C: endpoints.clients.desktop },
      envNames: { issuer: 'I', gateway: 'G', clientId: 'C', loopbackPorts: 'P' },
      baked: undefined,
    });
    if (config === null) throw new Error('环境的地址没有解析出来');

    browser = await chromium.launch({ headless: true });
    const launched = browser;
    context = await browser.newContext({ locale: 'zh-CN' });
    // 系统浏览器的方式一直用这一个；登录层的方式每次登录另开一个（见 openWindow）。
    if (via === 'browser') contexts.push(context);
    /** 最近一次登录用的浏览器上下文：查平台的会话列表要用它的登录。 */
    let browserContext = context;
    /** 浏览器这一侧看到了什么（不记口令、授权码，地址不带查询串）。 */
    /** @type {Record<string, unknown>} */
    let seen = {};
    /** @type {Promise<void> | undefined} */
    let driving;
    const origins = platformOrigins(config);
    // 登录层的 User-Agent：只含 ASCII，和发往平台的后台请求同一个（src/account/platform-fetch.js）。
    const layerUserAgent = platformUserAgent({
      appVersion: readJson(path.join(APP_DIR, 'package.json')).version,
      electronVersion: readJson(path.join(APP_DIR, 'node_modules', 'electron', 'package.json')).version,
    });
    /**
     * 照人那样在一个页面上走登录页和确认页，点「允许」以后等它回到本机回调。
     * @param {import('playwright').Page} page
     */
    const drive = async (page) => {
      const identifier = page.getByLabel('用户名、手机号或邮箱', { exact: true });
      await identifier.waitFor({ timeout: 30_000 });
      seen.loginPage = new URL(page.url()).origin + new URL(page.url()).pathname;
      await identifier.fill(admin.username);
      await page.getByLabel('密码', { exact: true }).fill(admin.password);
      await page.getByRole('button', { name: '登录', exact: true }).click();
      const consent = page.getByTestId('identity-consent');
      await consent.waitFor({ timeout: 30_000 });
      seen.consentPage = new URL(page.url()).origin + new URL(page.url()).pathname;
      seen.consentFacts = await consent.locator('dl dt').evaluateAll((terms) => terms.map((term) => [term.textContent?.trim(), term.nextElementSibling?.textContent?.trim()]));
      await page.getByRole('button', { name: '允许', exact: true }).click();
      await page.waitForURL((target) => target.hostname === '127.0.0.1' && target.pathname === '/callback', { timeout: 30_000 });
      const back = new URL(page.url());
      const code = back.searchParams.get('code');
      if (code !== null) secrets.add(code);
      seen.callback = { path: back.pathname, params: [...back.searchParams.keys()], heading: await page.locator('h1').first().textContent({ timeout: 10_000 }).catch(() => null) };
    };
    // 2. 登录状态机「打开系统浏览器」（--via browser）：换成无头 Chromium 在后台照人那样走登录页和确认页，
    //    这里马上返回，状态机接着等回调。一直用同一个浏览器上下文（和系统浏览器一样记着平台上的登录）。
    const openBrowser = (/** @type {string} */ url) => {
      driving = (async () => {
        const page = await browserContext.newPage();
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await drive(page);
        } catch (error) {
          seen.error = error instanceof Error ? error.message.split('\n')[0] : String(error);
          seen.stoppedAt = new URL(page.url()).origin + new URL(page.url()).pathname;
        } finally {
          await page.close().catch(() => {});
        }
      })();
    };
    // 2'. 窗口里的登录层（缺省）：授权地址带 display=popup；每次一个新的浏览器上下文（登录层每次打开都清 Cookie）；
    //     User-Agent 和登录层的一样；主框架的每一跳（含重定向）都按登录层的规则核一遍，记下各跳的判断。
    /** @type {import('../src/account/session').Opener} */
    const openWindow = (url, { redirectUri }) => {
      seen.authorizeDisplay = new URL(url).searchParams.get('display');
      driving = (async () => {
        const fresh = await launched.newContext({ locale: 'zh-CN', userAgent: layerUserAgent });
        contexts.push(fresh);
        browserContext = fresh;
        const page = await fresh.newPage();
        /** @type {string[]} */
        const kinds = [];
        page.on('request', (request) => {
          if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
          const decision = classifyNavigation({ url: request.url(), origins, redirectUri });
          kinds.push(decision.kind === 'block' ? `block:${decision.reason}` : decision.kind);
        });
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          seen.userAgent = await page.evaluate(() => navigator.userAgent);
          await drive(page);
        } catch (error) {
          seen.error = error instanceof Error ? error.message.split('\n')[0] : String(error);
          seen.stoppedAt = new URL(page.url()).origin + new URL(page.url()).pathname;
        } finally {
          seen.navigations = kinds;
          await page.close().catch(() => {});
        }
      })();
    };
    const signInOptions = via === 'window' ? { display: /** @type {'popup'} */ ('popup'), open: openWindow } : {};

    const session = new AccountSession({
      config,
      store: createTokenStore({ file: path.join(stateDir, 'account', 'session.json'), cipher: fakeCipher().cipher, log }),
      fetch: recordingFetch,
      openBrowser,
      pageText: callbackPageText('匠心工业智能体平台'),
      log,
    });
    account = session;

    broker = await startModelBroker({
      gateway: config.gateway,
      accessToken: (options) => session.accessTokenForBroker(options),
      fetch: recordingFetch,
      ticketFile: plan.model.ticketFile,
      log,
    });
    attachModelBroker(plan.hostOptions.env, broker);
    const ticket = fs.readFileSync(broker.ticketFile, 'utf8');
    secrets.add(ticket);
    result.ticketFileMode = (fs.statSync(broker.ticketFile).mode & 0o777).toString(8);

    host = new DshHost(plan.hostOptions);
    const started = Date.now();
    const { origin, launchUrl } = await host.start();
    result.dshReadyMs = Date.now() - started;
    const cookie = await exchangeLaunchUrl(launchUrl);

    /**
     * 调一个 DSH 的远程方法（和 Web 界面走同一个 HTTP 入口）。
     * @param {string} method
     * @param {Record<string, unknown>} args
     */
    const rpc = async (method, args) => {
      const res = await fetch(`${origin}/api/${method}`, {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method, payload: { args } }),
      });
      const text = await res.text();
      if (res.status !== 200) throw new Error(`${method} 答了 ${String(res.status)}：${text.slice(0, 500)}`);
      const reply = JSON.parse(text).result;
      if (reply?.ok !== true) throw new Error(`${method} 没有成功：${JSON.stringify(reply?.error ?? reply).slice(0, 800)}`);
      return reply.value;
    };
    const catalogModels = async () => {
      const catalog = await rpc('session/modelCatalog', {});
      return /** @type {Array<{ id: string, name: string, models: Array<{ id: string, name: string }> }>} */ (catalog.groups)
        .map((group) => ({ group: group.id, name: group.name, models: group.models.map((model) => model.id) }));
    };
    const brokerChats = () => shellLogs.filter((line) => line.startsWith('模型中转：POST v1/chat/completions')).length;
    const sessionsInPlatform = async () => {
      const res = await browserContext.request.get(new URL('api/identity/sessions', endpoints.issuer).href);
      const body = await res.json().catch(() => undefined);
      const items = Array.isArray(body?.sessions) ? body.sessions : [];
      return { status: res.status(), rows: items.map((item) => ({ client: item.client_id ?? null, kind: item.kind ?? null, device: item.device_type ?? null })) };
    };

    // 3. 没登录：目录是空的。
    const signedOutCatalog = await catalogModels();
    step('catalog-signed-out', '没登录时 DSH 的模型目录是空的', signedOutCatalog.length === 0, signedOutCatalog);

    // 4. 登录：浏览器走真的登录页和确认页。
    const signInStarted = Date.now();
    let signedIn;
    try {
      signedIn = await session.signIn(signInOptions);
    } catch (error) {
      await driving?.catch(() => {});
      step('sign-in', '在平台的登录页、确认页上登录，回到本机回调', false, { error: error instanceof Error ? error.message : String(error), browser: seen, shellLogs: shellLogs.slice(-5) });
      throw new Error('登录没有成功，后面的步骤不跑了');
    }
    await driving;
    const facts = Object.fromEntries(/** @type {Array<[string, string]>} */ (seen.consentFacts ?? []));
    step('sign-in', '在平台的登录页、确认页上登录，回到本机回调', signedIn.status === 'signedIn' && seen.callback !== undefined, {
      ms: Date.now() - signInStarted, browser: seen,
    });
    step('consent-page', '确认页上写着桌面端的名字、登录的人和工作空间', facts['应用'] === endpoints.clients.desktopName && facts['工作空间'] === endpoints.tenant.name, facts);
    if (via === 'window') {
      const kinds = /** @type {string[]} */ (seen.navigations ?? []);
      step('layer-navigation', '登录层：授权地址带 display=popup，User-Agent 只含 ASCII，每一跳都是平台自己的页面，最后一跳是本机回调',
        seen.authorizeDisplay === 'popup' && /^[\x20-\x7e]+$/.test(String(seen.userAgent)) && kinds.length >= 2
          && kinds.slice(0, -1).every((kind) => kind === 'platform') && kinds[kinds.length - 1] === 'callback',
        { display: seen.authorizeDisplay, userAgent: seen.userAgent, navigations: kinds });
    }
    step('account-view', '壳里看到的是演示管理员和演示工作空间', signedIn.name !== null && signedIn.workspace === endpoints.tenant.name, { name: signedIn.name, workspace: signedIn.workspace, persisted: signedIn.persisted });
    const platformSessions = await sessionsInPlatform();
    // 列表里是这个人的全部会话：浏览器那份（由桌面端发起的登录，端类型取桌面端登记的）和桌面端自己那份（kind 是 client）。
    const desktopRows = platformSessions.rows.filter((row) => row.client === endpoints.clients.desktop && row.kind === 'client');
    step('platform-session', '平台的会话列表里桌面端自己单独一行', desktopRows.length === 1, platformSessions);

    // 4b. 切换工作空间（登录层的方式下）：已经登录时再登录一次。登录期间原来的登录还在；新的成了才替换，原来那份让平台吊销。
    if (via === 'window') {
      const replaced = refreshTokens[refreshTokens.length - 1];
      const tokensBefore = refreshTokens.length;
      seen = {};
      const switching = session.signIn({ ...signInOptions, replace: true });
      const during = { status: session.view.status, switching: session.switching };
      let switched;
      try {
        switched = await switching;
      } catch (error) {
        await driving?.catch(() => {});
        step('switch-workspace', '切换工作空间：登录期间原来的登录还在，新的成了才替换', false, { error: error instanceof Error ? error.message : String(error), browser: seen });
        throw new Error('切换工作空间没有成功，后面的步骤不跑了');
      }
      await driving;
      step('switch-workspace', '切换工作空间：登录期间原来的登录还在，新的成了才替换',
        during.status === 'signedIn' && during.switching === true && switched.status === 'signedIn' && switched.workspace === endpoints.tenant.name
          && refreshTokens.length > tokensBefore && refreshTokens[refreshTokens.length - 1] !== replaced,
        { during, after: { status: switched.status, workspace: switched.workspace, switching: session.switching }, consentPage: seen.consentPage });
      // 原来那份的吊销是登录成了以后才发的：等会话列表里桌面端回到一行。
      let rows = [];
      const until = Date.now() + 10_000;
      while (Date.now() < until) {
        rows = (await sessionsInPlatform()).rows.filter((row) => row.client === endpoints.clients.desktop && row.kind === 'client');
        if (rows.length === 1) break;
        await delay(300);
      }
      const revokeLog = shellLogs.filter((line) => line.startsWith('切换工作空间：')).slice(-1)[0] ?? null;
      step('switch-old-revoked', '切换以后平台的会话列表里桌面端还是一行（原来那份已吊销）', rows.length === 1 && revokeLog === '切换工作空间：原来的登录已让平台吊销', { desktopRows: rows.length, log: revokeLog });
      const retryOld = await fetch(new URL('connect/token', endpoints.issuer), {
        method: 'POST',
        body: new URLSearchParams({ grant_type: 'refresh_token', client_id: endpoints.clients.desktop, refresh_token: replaced ?? '' }),
      });
      const retryOldBody = await retryOld.json().catch(() => undefined);
      // 万一没吊销，平台会发新令牌：记进秘密，免得漏进结果。
      for (const name of ['access_token', 'refresh_token', 'id_token']) if (typeof retryOldBody?.[name] === 'string') secrets.add(retryOldBody[name]);
      step('switch-old-refresh-rejected', '原来那份刷新令牌再拿去续期，平台拒绝', retryOld.status === 400 && retryOldBody?.error === 'invalid_grant', { status: retryOld.status, error: retryOldBody?.error });
    }

    // 5. 登录以后不重启 DSH，目录里就是平台开放的模型。
    const signedInCatalog = await catalogModels();
    const expectedModels = endpoints.models.map((/** @type {{ name: string }} */ model) => model.name).sort();
    step('catalog-signed-in', '登录以后不重启 DSH，目录里是平台开放给演示工作空间的模型',
      signedInCatalog.length === 1 && signedInCatalog[0].group === 'jiangxin' && JSON.stringify([...signedInCatalog[0].models].sort()) === JSON.stringify(expectedModels), signedInCatalog);

    // 6. 建会话、发一句话，等假模型的答复。
    const requestsFile = endpoints.mockModelRequests;
    const mockBefore = fs.existsSync(requestsFile) ? fs.readFileSync(requestsFile, 'utf8').split('\n').filter(Boolean).length : 0;
    const created = await rpc('session/create', { request: { cwd: workspace } });
    const sessionId = created.sessionId;
    const chatStarted = Date.now();
    await rpc('session/prompt', { request: { requestId: crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: '你好' }] } });
    let page;
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      page = await rpc('session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 20 } });
      const text = JSON.stringify(page);
      if (text.includes(MOCK_REPLY_PART) || turnErrors(page).length > 0) break;
      await delay(500);
    }
    const pageText = JSON.stringify(page);
    const mockRequests = fs.existsSync(requestsFile)
      ? fs.readFileSync(requestsFile, 'utf8').split('\n').filter(Boolean).slice(mockBefore).map((line) => JSON.parse(line)).filter((entry) => entry.path === '/v1/chat/completions')
      : [];
    step('chat', '发一句话，假模型的答复经平台出现在会话里', pageText.includes(MOCK_REPLY_PART), {
      ms: Date.now() - chatStarted, errors: turnErrors(page), ...(pageText.includes(MOCK_REPLY_PART) ? {} : { lastPage: pageText.slice(0, 3000) }),
    });
    step('upstream-request', '假模型收到的请求是平台转来的：模型名换成上游的名字，不带凭据', mockRequests.length > 0
      && mockRequests.every((entry) => entry.model === endpoints.models[0].remoteName && !Object.keys(entry.headers ?? {}).some((name) => name === 'authorization' || name === 'cookie')), {
      count: mockRequests.length, models: [...new Set(mockRequests.map((entry) => entry.model))], stream: [...new Set(mockRequests.map((entry) => entry.stream))],
      headers: [...new Set(mockRequests.flatMap((entry) => Object.keys(entry.headers ?? {})))].sort(), extraBodyKeys: [...new Set(mockRequests.flatMap((entry) => entry.extraBodyKeys ?? []))],
    });

    // 7. 退出登录：平台吊销刷新令牌，会话列表里那一行没了，目录又是空的；用过模型的会话里再发一句，出现适配器那句中文。
    const signedOut = await session.signOut();
    step('sign-out-revoked', '退出登录时平台确认吊销了刷新令牌', signedOut.revoked === true, signedOut);
    const lastRefresh = refreshTokens[refreshTokens.length - 1];
    const retry = await fetch(new URL('connect/token', endpoints.issuer), {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: endpoints.clients.desktop, refresh_token: lastRefresh ?? '' }),
    });
    const retryBody = await retry.json().catch(() => undefined);
    step('refresh-after-sign-out', '退出以后再拿那个刷新令牌续期，平台拒绝', retry.status === 400 && retryBody?.error === 'invalid_grant', { status: retry.status, error: retryBody?.error });
    const afterSessions = await sessionsInPlatform();
    step('platform-session-gone', '退出以后平台的会话列表里桌面端自己那一行没了，浏览器的登录还在',
      afterSessions.status === 200 && !afterSessions.rows.some((row) => row.client === endpoints.clients.desktop && row.kind === 'client') && afterSessions.rows.some((row) => row.kind === 'browser'),
      afterSessions);
    const signedOutAgain = await catalogModels();
    step('catalog-after-sign-out', '退出登录以后目录又是空的', signedOutAgain.length === 0, signedOutAgain);

    const before = turnErrors(await rpc('session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 20 } })).length;
    const chatsBefore = brokerChats();
    await rpc('session/prompt', { request: { requestId: crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: '你好' }] } });
    let errors = [];
    const until = Date.now() + 30_000;
    while (Date.now() < until) {
      errors = turnErrors(await rpc('session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 20 } }));
      if (errors.length > before) break;
      await delay(500);
    }
    const shown = errors.length > before ? errors[errors.length - 1] : undefined;
    step('no-models-message', '用过模型的会话里再发一句，出现「现在没有可用的模型……」，对话请求没有发到中转',
      shown?.message === NO_MODELS_TEXT && brokerChats() === chatsBefore, { message: shown?.message, code: shown?.code, brokerChatRequests: brokerChats() - chatsBefore });

    // 8. 日志里没有秘密：DSH 的日志、壳的日志、本机联调环境各进程的日志。
    const logFiles = [plan.hostOptions.logFile, ...['platform.log', 'gateway.log', 'mock-model.log', 'mock-model-requests.jsonl'].map((name) => path.join(endpoints.logs, name))];
    const texts = logFiles.filter((file) => fs.existsSync(file)).map((file) => fs.readFileSync(file, 'utf8'));
    texts.push(shellLogs.join('\n'));
    const leaks = [...secrets].filter((secret) => texts.some((text) => text.includes(secret))).length;
    step('logs-clean', '日志里没有票据、令牌、授权码和口令', leaks === 0, { secretsChecked: secrets.size, files: logFiles.length, leaks });
    result.brokerLog = shellLogs.filter((line) => line.startsWith('模型中转')).slice(-6);
    result.accountLog = shellLogs.filter((line) => /^(登录|退出登录)/.test(line)).slice(-6);
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    if (host !== undefined) result.dshLogTail = host.tail.slice(-3000);
  } finally {
    // 起了什么收什么：DSH、中转（删票据文件）、登录状态、浏览器、临时目录。
    if (host !== undefined) {
      await host.stop();
      step('dsh-stopped', 'DSH 停了、端口释放', !(await portBusy(plan.port)));
    }
    if (broker !== undefined) {
      await broker.close();
      step('ticket-removed', '票据文件删掉了', !fs.existsSync(broker.ticketFile));
    }
    account?.dispose();
    // 浏览器在平台上那份登录会话也结束掉，免得反复跑以后占满这个人的并发名额。
    if (contexts.length > 0) {
      const ended = await Promise.all(contexts.map((item) => endBrowserSession(item, endpoints.issuer).catch(() => false)));
      result.browserSessionEnded = ended.every(Boolean);
    }
    await browser?.close().catch(() => {});
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
  }

  result.steps = steps;
  const serialized = JSON.stringify(result, null, 2);
  // 结果里也不许有秘密。
  if ([...secrets].some((secret) => serialized.includes(secret))) {
    console.error('结果里出现了秘密，不打印。');
    process.exitCode = 3;
    return;
  }
  result.ok = result.error === undefined && steps.length > 0 && steps.every((item) => item.ok);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
