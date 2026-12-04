#!/usr/bin/env node
'use strict';

/**
 * 端到端验证，不开窗口：真的 Kun（tools/dev-env 起的本机联调环境）加真的 DSH（runtime/）加本机模型中转。
 * 在真的 Electron 主进程里跑：发往平台的请求和壳一样用 platformFetch（Chromium 网络栈），请求头也和应用里的一样。
 *   1. 应用名在就绪前和壳一样设成中文的产品名（缺省的 User-Agent 里带着它）；平台模式的补丁与环境变量和壳走同一段代码
 *      （planLaunch、attachModelBroker），DSH 用 Electron 自带的 Node 跑；
 *   2. 请求头：用 platformFetch 照登录状态机和中转那样发两个请求到本机的回显服务，收到的请求头全是 ASCII
 *      （平台网关把请求转给后面的服务时只收 ASCII 的请求头，见到别的整个拒掉，答 502）；
 *   3. 没登录：DSH 的模型目录是空的；
 *   4. 登录：照系统浏览器流程（display=page），把打开系统浏览器的那一步换成无头 Chromium（Playwright），在平台的登录页上用演示管理员的账号登录，
 *      在确认页上点「允许」，浏览器回到本机回调，回调页显示「登录成功 / 请返回 匠心 继续使用 / 打开 匠心」，点击按钮通过本机 /open 回跳；
 *      壳换码、核身份令牌、经网关问工作空间的名字；平台的会话列表里桌面端自己单独一行（按身份令牌里的 sid 认，共用的环境里别人的会话不算）；
 *   5. 登录以后不重启 DSH，模型目录里就是平台开放给演示工作空间的模型；
 *   6. 建会话、发一句话，等假模型的答复出现在会话里；假模型收到的请求是平台转过来的（模型名是上游的名字，不带任何凭据）；
 *   7. 退出登录：平台吊销刷新令牌（再拿它续期被拒），会话列表里桌面端自己那一行没了、这次浏览器的登录还在；目录又是空的；
 *      在用过模型的会话里再发一句，会话里出现「现在没有可用的模型……」，对话请求没有发到中转；
 *   8. 日志里没有票据、令牌、授权码和口令；停掉以后票据文件删掉、DSH 的端口释放；
 *      经网关的请求没有一个答 502（网关见到非 ASCII 的请求头就答 502；同一段时间网关日志里新增的这类报错数记作旁证）。
 *
 * 用 node 跑这个文件：它在系统临时目录里新建这次的目录，把自己交给 Electron（node_modules 里的那份）重新跑，
 * 等 Electron 退出以后删掉那个目录（Electron 退出时还会往它的用户数据目录里写，在它自己的进程里删不干净），退出码照传。
 * Ctrl-C 等信号由它转给 Electron：第一次收尾（停 DSH、还登录着就退出登录、结束浏览器在平台上的登录）以后照常写出结果，
 * 退出码是 128 加信号的编号；第二次不等收尾。
 * 先起环境：tools/dev-env/dev-env.sh up。环境的地址和种子账号从它的状态目录读（JX_DEVENV_STATE，缺省 tools/dev-env/.dev），
 * 口令只在内存里。Playwright 用仓库根工作区里装的那一份（apps/console 的开发依赖），浏览器用它自己的无头 Chromium。
 * 状态全在这次新建的目录下：Electron 的用户数据、会话数据、崩溃转储和日志在就绪前指到它下面；桌面壳这一侧的状态
 * （JX_DESKTOP_STATE_DIR；DSH_HOME、DSH_AGENTS_HOME 由 planLaunch 指到它下面；DSH 进程的 HOME、TMPDIR 也指到它下面）
 * 起任何东西之前先核一遍。不开窗口，不在程序坞里出现。DSH 监听一个临时端口。不碰系统钥匙串（令牌存取用测试用的内存密钥）。
 *
 * 用法（在 apps/desktop 下，先 npm ci、node node_modules/electron/install.js、npm run runtime:install）：
 *   node scripts/e2e-dev-env.js                用 Electron 自带的 Node 跑 DSH（和壳一样）
 *   node scripts/e2e-dev-env.js --system-node  用当前这个 node 跑 DSH（脚本本身照样在 Electron 里跑）
 *   node scripts/e2e-dev-env.js --keep         跑完不删临时目录（看日志用）
 * 输出一份 JSON 结果，里面没有票据、令牌、授权码、Cookie 和口令。
 */

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const { createRequire } = require('node:module');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { exchangeLaunchUrl } = require('../src/auth');
const { callbackPageText } = require('../src/account/messages');
const { resolvePlatformConfig } = require('../src/account/platform-config');
const { AccountSession } = require('../src/account/session');
const { createTokenStore } = require('../src/account/token-store');
const { ENV, PRODUCT_NAME, PRODUCT_SHORT_NAME } = require('../src/config');
const { DshHost, redact } = require('../src/host');
const { planLaunch } = require('../src/launch');
const { startModelBroker } = require('../src/model-broker');
const { attachModelBroker } = require('../src/model-mode');
const { fakeCipher } = require('../tests/helpers/local');

const APP_DIR = path.resolve(__dirname, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const ELECTRON = path.join(APP_DIR, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');
const DEV_ENV_STATE = path.resolve(process.env.JX_DEVENV_STATE ?? path.join(REPO, 'tools', 'dev-env', '.dev'));
/** 外层的 node 交给 Electron 的：这次新建的临时目录。 */
const ROOT_ENV = 'JX_DESKTOP_E2E_ROOT';
/** 外层的 node 交给 Electron 的：--system-node 时它自己的路径。 */
const SYSTEM_NODE_ENV = 'JX_DESKTOP_E2E_SYSTEM_NODE';

/** 没有可用模型时适配器给的那句话，和 apps/web/managed/adapter.mjs 里的 noModels 一字不差。 */
const NO_MODELS_TEXT = '现在没有可用的模型：请先登录匠心工业智能体平台；已经登录的话，是平台还没有向你开放模型，请联系管理员。';
/** 假模型对普通问题的固定答复里的一段（tools/mock-model/server.mjs 的 PLAIN_REPLY）。 */
const MOCK_REPLY_PART = '演示用的本机假模型';
/** 网关把请求转给后面的服务时，请求头里有 ASCII 以外的字符，网关日志里记的就是这句（.NET 的 HttpClient 抛的错）。 */
const GATEWAY_NON_ASCII_ERROR = 'Request headers must contain only ASCII characters';

/**
 * @typedef {object} Prepared 不用起任何东西就能备好的
 * @property {boolean} keep 跑完不删临时目录
 * @property {string | undefined} systemNode --system-node 时跑 DSH 用的 node
 * @property {any} endpoints 本机联调环境的地址（状态目录里的 endpoints.json）
 * @property {any} accounts 种子账号，口令只在内存里
 * @property {any} chromium Playwright 的 chromium
 */

/**
 * @typedef {object} Control run 和主进程里接信号、接错的那一段共用的
 * @property {(() => Promise<void>) | undefined} cleanup 收尾，只跑一次；run 在起任何东西之前交出来
 * @property {Set<string>} secrets 口令、令牌、授权码、票据：往外写的东西里都要隐去
 * @property {NodeJS.Signals | 'quit' | undefined} interrupted 收到的信号；Electron 被要求退出时是 quit
 */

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

/** @param {unknown} error */
const errorMessage = (error) => (error instanceof Error ? error.message : String(error));

/**
 * 全是 ASCII。Node 按 latin1 解请求头，一个字节一个字符，ASCII 以外的字节在这里就是大于 0x7F 的字符。
 * @param {string} value
 */
const isAscii = (value) => [...value].every((char) => /** @type {number} */ (char.codePointAt(0)) < 0x80);

/**
 * 身份令牌里的 sid。平台给公开客户端（桌面端）签的令牌里，sid 是它自己那份会话的标识，和平台会话列表里那一行的 id 是同一个。
 * 只在内存里拿来比，不打印。
 * @param {string} idToken
 * @returns {string | undefined}
 */
function sessionIdOf(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return typeof payload?.sid === 'string' && payload.sid !== '' ? payload.sid : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 按 latin1 解出来的请求头还原成 UTF-8 的文字，给人看。
 * @param {string} value
 */
const asUtf8 = (value) => Buffer.from(value, 'latin1').toString('utf8');

/**
 * 往外写之前隐去秘密：已知的口令、令牌、授权码、票据，外加地址里的令牌、认证 Cookie 和像 JWT 的串。
 * @param {string} text
 * @param {Set<string>} secrets
 */
function scrub(text, secrets) {
  let out = redact(text);
  for (const secret of secrets) if (secret !== '') out = out.split(secret).join('<已隐去>');
  return out;
}

/**
 * 因为信号停下时的退出码：128 加信号的编号（SIGINT 是 130）；Electron 被要求退出（quit）算 1。
 * @param {NodeJS.Signals | 'quit'} reason
 */
const exitCodeFor = (reason) => (reason === 'quit' ? 1 : 128 + (os.constants.signals[reason] ?? 0));

/**
 * 给一个承诺加时限，到时没有落定就当失败。
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms) {
  return Promise.race([promise, delay(ms).then(() => Promise.reject(new Error(`${String(ms / 1000)} 秒没有完成`)))]);
}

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

/**
 * 壳发往平台的请求实际带了哪些请求头：用 platformFetch 照登录状态机和中转那样发两个请求到本机的回显服务
 * （GET 带 Accept 和令牌；POST 带 JSON 的请求体），回显服务按收到的原样记下请求头。
 * Chromium 自己加的那些（User-Agent、Accept-Language 等）也在里面，Node 自带的 fetch 不经过这一层。
 * @param {typeof fetch} platformFetch
 * @returns {Promise<{ ok: boolean, detail: Record<string, unknown> }>}
 */
async function probeRequestHeaders(platformFetch) {
  /** @type {Array<{ method: string, headers: Array<[string, string]> }>} */
  const received = [];
  /** @type {string[]} */
  const rejected = [];
  const server = http.createServer((req, res) => {
    /** @type {Array<[string, string]>} */
    const headers = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push([req.rawHeaders[i], req.rawHeaders[i + 1]]);
    received.push({ method: req.method ?? '', headers });
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  // 请求头不合 HTTP 的语法，Node 的解析器拒收：记下解析器的错误码（HPE_ 开头）。连接被重置这类不算。
  server.on('clientError', (error, socket) => {
    const code = String(/** @type {NodeJS.ErrnoException} */ (error).code ?? '');
    if (code.startsWith('HPE_')) rejected.push(code);
    socket.destroy();
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  const url = `http://127.0.0.1:${String(/** @type {net.AddressInfo} */ (server.address()).port)}/probe`;
  const authorization = 'Bearer e2e-header-probe';
  /** @type {string[]} */
  const errors = [];
  try {
    for (const init of [
      { method: 'GET', headers: { Accept: 'application/json', Authorization: authorization } },
      { method: 'POST', headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json', Authorization: authorization }, body: '{}' },
    ]) {
      try {
        const response = await platformFetch(url, init);
        await response.arrayBuffer();
      } catch (error) {
        errors.push(`${init.method}：${errorMessage(error)}`);
      }
    }
  } finally {
    // Chromium 会留着空闲的连接，先断开，不然 close 要等它自己断。
    server.closeAllConnections();
    server.close();
  }
  const requests = received.map(({ method, headers }) => ({
    method,
    headers: headers.map(([name]) => name),
    nonAscii: headers.filter(([name, value]) => !isAscii(name) || !isAscii(value)).map(([name, value]) => ({ name: asUtf8(name), value: asUtf8(value) })),
  }));
  const userAgent = received[0]?.headers.find(([name]) => name.toLowerCase() === 'user-agent')?.[1];
  const ok = errors.length === 0 && rejected.length === 0
    && ['GET', 'POST'].every((method) => requests.some((item) => item.method === method))
    && requests.every((item) => item.nonAscii.length === 0);
  return {
    ok,
    detail: { userAgent: userAgent === undefined ? null : asUtf8(userAgent), requests, ...(errors.length > 0 ? { errors } : {}), ...(rejected.length > 0 ? { rejected } : {}) },
  };
}

/**
 * 一个日志文件从 start 往后新写的部分，只读这一段。文件变短了（被截断或换过）从头读；读不了返回 undefined。
 * @param {string} file
 * @param {number} start
 * @returns {string | undefined}
 */
function readAppended(file, start) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const { size } = fs.fstatSync(fd);
      const from = size >= start ? start : 0;
      const buffer = Buffer.alloc(size - from);
      const read = fs.readSync(fd, buffer, 0, buffer.length, from);
      return buffer.subarray(0, read).toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return undefined;
  }
}

/**
 * 不用起任何东西就能查的：命令行参数、本机联调环境的地址和种子账号、Playwright、--system-node 要用的 node。
 * @returns {Prepared}
 */
function prepare() {
  /** @type {string | undefined} */
  let systemNode;
  if (process.argv.includes('--system-node')) {
    systemNode = process.env[SYSTEM_NODE_ENV];
    if (systemNode === undefined || !fs.existsSync(systemNode)) throw new Error('--system-node 要用 node 起：node scripts/e2e-dev-env.js --system-node');
  }
  const endpointsFile = path.join(DEV_ENV_STATE, 'endpoints.json');
  if (!fs.existsSync(endpointsFile)) throw new Error(`没找到本机联调环境（${endpointsFile}）：先 tools/dev-env/dev-env.sh up`);
  const endpoints = readJson(endpointsFile);
  const accounts = readJson(endpoints.accounts);
  if (typeof accounts.demoAdmin?.password !== 'string') throw new Error('种子账号还没准备好：先让 tools/dev-env/dev-env.sh up 跑完');
  const { chromium } = loadPlaywright();
  return { keep: process.argv.includes('--keep'), systemNode, endpoints, accounts, chromium };
}

/**
 * 在 Electron 的主进程里、应用就绪以后跑全部步骤。
 * @param {object} input
 * @param {Electron.App} input.app
 * @param {typeof fetch} input.platformFetch 壳发往平台的请求（src/account/electron.js 里的那个）
 * @param {Prepared} input.prepared
 * @param {string} input.root 这次新建的临时目录（外层的 node 建，Electron 退出以后它删）
 * @param {Control} input.control 收尾的办法和秘密交到这里；收到信号时从这里知道
 * @returns {Promise<{ code: number, stream: NodeJS.WriteStream, text: string }>}
 */
async function run({ app, platformFetch, prepared, root, control }) {
  const { keep, systemNode, endpoints, accounts, chromium } = prepared;
  const admin = accounts.demoAdmin;

  // 秘密只在内存里：口令、令牌、授权码、票据。最后拿来查日志和结果里有没有漏出去；往外写的东西里也都隐去。
  const secrets = control.secrets;
  for (const value of [admin.password, accounts.operator?.password]) if (typeof value === 'string') secrets.add(value);
  /** 刷新令牌按先后记下，退出登录以后拿最后一个去试续期。 */
  /** @type {string[]} */
  const refreshTokens = [];
  /** 这次桌面端自己那份会话的标识（身份令牌里的 sid），拿来在平台的会话列表里认出自己那一行。不打印。 */
  /** @type {string | undefined} */
  let desktopSession;
  const gatewayOrigin = new URL(endpoints.gateway).origin;
  /** 经网关的请求答了什么（只记方法、路径和状态码）。 */
  /** @type {Array<{ method: string, path: string, status: number }>} */
  const gatewayCalls = [];
  /**
   * 交给登录状态机和中转的 fetch：就是壳里的 platformFetch（Chromium 网络栈），外面包一层：
   * 令牌端点的答复里的令牌记进 secrets，经网关的请求记下答了什么。
   * @type {typeof fetch}
   */
  const recordingFetch = async (input, init) => {
    const response = await platformFetch(input, init);
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.origin === gatewayOrigin) gatewayCalls.push({ method: init?.method ?? (input instanceof Request ? input.method : 'GET'), path: url.pathname, status: response.status });
    if (url.pathname === '/connect/token' && response.ok) {
      const body = await response.clone().json().catch(() => undefined);
      for (const name of ['access_token', 'refresh_token', 'id_token']) if (typeof body?.[name] === 'string') secrets.add(body[name]);
      if (typeof body?.refresh_token === 'string') refreshTokens.push(body.refresh_token);
      if (typeof body?.id_token === 'string') desktopSession ??= sessionIdOf(body.id_token);
    }
    return response;
  };

  const stateDir = path.join(root, 'state');
  const homeDir = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  const tmpDir = path.join(root, 'tmp');
  for (const dir of [homeDir, workspace, tmpDir]) fs.mkdirSync(dir, { recursive: true });

  /** @type {Record<string, unknown>} */
  const result = {
    environment: { issuer: endpoints.issuer, gateway: endpoints.gateway },
    electron: { version: process.versions.electron, appName: app.getName() },
    stateDir: keep ? stateDir : '（跑完已删）',
  };
  /** @type {Array<{ id: string, title: string, ok: boolean, detail?: unknown }>} */
  const steps = [];
  const step = (/** @type {string} */ id, /** @type {string} */ title, /** @type {boolean} */ ok, /** @type {unknown} */ detail) => {
    steps.push({ id, title, ok: Boolean(ok), ...(detail === undefined ? {} : { detail }) });
    process.stderr.write(`  ${ok ? '通过' : '没通过'} ${id} ${title}\n`);
  };
  /** @type {string[]} */
  const shellLogs = [];
  const log = (/** @type {string} */ line) => shellLogs.push(line);
  // 网关日志先记下现在有多长，最后只看这次跑的时候新写的部分。
  const gatewayLog = path.join(endpoints.logs, 'gateway.log');
  const gatewayLogStart = fs.existsSync(gatewayLog) ? fs.statSync(gatewayLog).size : 0;

  // 1. 平台模式的补丁与环境变量，和壳走同一段代码（DSH 也和壳一样用 Electron 自己的可执行文件以 Node 模式跑）；
  //    起任何东西之前先核状态目录。
  /** @type {Record<string, string | undefined>} */
  const env = { PATH: process.env.PATH, LANG: 'zh_CN.UTF-8', TMPDIR: tmpDir, HOME: homeDir, [ENV.stateDir]: stateDir, [ENV.port]: String(await freePort()) };
  if (systemNode !== undefined) env[ENV.hostNode] = systemNode;
  const plan = planLaunch({ env, isPackaged: false, resourcesPath: '', appDir: APP_DIR, bakedStateRoot: undefined, electronBinary: process.execPath, platformConfigured: true });
  if (plan.model.mode !== 'platform') throw new Error(`应当是平台模式，现在是 ${plan.model.mode}`);
  const bases = [root, fs.realpathSync(root)];
  const inside = (/** @type {string | undefined} */ dir) => typeof dir === 'string' && bases.some((base) => path.resolve(dir).startsWith(base + path.sep));
  const hostEnv = plan.hostOptions.env;
  if (!inside(hostEnv.DSH_HOME) || !inside(hostEnv.DSH_AGENTS_HOME) || hostEnv.HOME !== homeDir || hostEnv.TMPDIR !== tmpDir) {
    throw new Error('DSH_HOME、DSH_AGENTS_HOME、HOME 或 TMPDIR 不在这次新建的临时目录里，不往下跑');
  }
  if (!(/** @type {const} */ (['userData', 'sessionData', 'crashDumps', 'logs'])).every((name) => inside(app.getPath(name)))) {
    throw new Error('Electron 的用户数据、会话数据、崩溃转储或日志目录不在这次新建的临时目录里，不往下跑');
  }
  result.dsh = plan.distribution.dshVersion;
  result.runner = plan.hostOptions.electronAsNode ? 'electron-as-node' : 'system-node';
  result.overlayDisables = [...fs.readFileSync(plan.overlayFile, 'utf8').matchAll(/^- id: ([\w-]+)\n {2}disabled: true$/gm)].map((match) => match[1]);

  /** @type {import('playwright').Browser | undefined} */
  let browser;
  /** @type {import('playwright').BrowserContext | undefined} */
  let context;
  /** @type {AccountSession | undefined} */
  let account;
  /** @type {import('../src/model-broker').ModelBroker | undefined} */
  let broker;
  /** @type {DshHost | undefined} */
  let host;
  /** 收过的不再收。 */
  /** @type {Set<unknown>} */
  const cleaned = new Set();
  /** @type {Promise<void>} */
  let cleaning = Promise.resolve();
  // 起了什么收什么。正常跑完、中途出错、收到信号、出了没接住的错都走这一段；可以调好几次，一次接一次，每次只收还没收过的
  // （收到信号时正在起的东西，起来以后由下一次收）。还登录着就先退出登录（平台吊销刷新令牌），免得在共用的环境里留下桌面端的会话。
  // 临时目录由外层的 node 在 Electron 退出以后删。
  const cleanup = () => (cleaning = cleaning.then(async () => {
    /** 起了、以前没收过的：记下，这次收。 */
    const due = (/** @type {unknown} */ thing) => {
      if (thing === undefined || cleaned.has(thing)) return false;
      cleaned.add(thing);
      return true;
    };
    /** @param {string} what @param {() => Promise<unknown>} action */
    const attempt = async (what, action) => {
      try {
        await action();
      } catch (error) {
        result.cleanupErrors = [.../** @type {string[]} */ (result.cleanupErrors ?? []), `${what}：${errorMessage(error)}`];
      }
    };
    const current = account;
    if (current !== undefined && due(current)) {
      if (current.view.status === 'signedIn') {
        await attempt('退出登录', async () => {
          result.signedOutInCleanup = (await withTimeout(current.signOut(), 15_000)).revoked;
        });
      }
      current.dispose();
    }
    const dsh = host;
    if (dsh !== undefined && due(dsh)) {
      await attempt('停 DSH', async () => {
        await dsh.stop();
        step('dsh-stopped', 'DSH 停了、端口释放', !(await portBusy(plan.port)));
      });
    }
    const relay = broker;
    if (relay !== undefined && due(relay)) {
      await attempt('停模型中转', async () => {
        await relay.close();
        step('ticket-removed', '票据文件删掉了', !fs.existsSync(relay.ticketFile));
      });
    }
    // 浏览器在平台上那份登录会话也结束掉，免得反复跑以后占满这个人的并发名额。
    const ctx = context;
    if (ctx !== undefined && due(ctx)) result.browserSessionEnded = await withTimeout(endBrowserSession(ctx, endpoints.issuer), 15_000).catch(() => false);
    const chrome = browser;
    if (chrome !== undefined && due(chrome)) await chrome.close().catch(() => {});
  }));
  control.cleanup = cleanup;
  /** 收到信号以后不再起新的东西、不再往下跑。 */
  const checkpoint = () => {
    if (control.interrupted !== undefined) throw new Error(`收到 ${control.interrupted}，不往下跑了`);
  };
  try {
    const config = resolvePlatformConfig({
      env: { I: endpoints.issuer, G: endpoints.gateway, C: endpoints.clients.desktop },
      envNames: { issuer: 'I', gateway: 'G', clientId: 'C', loopbackPorts: 'P' },
      baked: undefined,
    });
    if (config === null) throw new Error('环境的地址没有解析出来');

    // 2. 请求头：壳发往平台的请求实际带着的请求头全是 ASCII。
    const headers = await probeRequestHeaders(platformFetch);
    step('platform-headers-ascii', '壳发往平台的请求（platformFetch，走 Chromium 网络栈）请求头全是 ASCII', headers.ok, headers.detail);
    checkpoint();

    // 信号由主进程里那一段自己接（见 runInElectron），不让 Playwright 接管：它装的处理会顶掉 Electron 的，收到 SIGTERM 只关浏览器。
    browser = await chromium.launch({ headless: true, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
    context = await browser.newContext({ locale: 'zh-CN' });
    checkpoint();
    const browserContext = context;
    /** 浏览器这一侧看到了什么（不记口令、授权码，地址不带查询串）。 */
    /** @type {Record<string, unknown>} */
    const seen = {};
    /** @type {Promise<void> | undefined} */
    let driving;
    let openAppClicks = 0;
    /**
     * 照人那样在一个页面上走登录页和确认页，点「允许」以后等它回到本机回调，并验证登录成功卡片与「打开 匠心」按钮。
     * @param {import('playwright').Page} page
     */
    const drive = async (page) => {
      const card = page.locator('[data-layout="desktop"] .jx-compact-card');
      const identifier = card.getByLabel('用户名、手机号或邮箱', { exact: true });
      const passwordMethod = card.getByRole('button', { name: '账号密码', exact: true });
      await identifier.or(passwordMethod).first().waitFor({ timeout: 30_000 });
      seen.defaultLogin = await card.getByRole('heading').innerText();
      seen.loginMethods = await card.getByRole('list', { name: '其他登录方式' }).getByRole('button').allTextContents();
      step('login-channels-visible', '真实浏览器默认扫码，手机号、邮箱、企业 SSO 和密码入口均保留',
        seen.defaultLogin === '微信扫码登录' && ['手机号', '邮箱', '企业 SSO', '账号密码'].every(method => /** @type {string[]} */ (seen.loginMethods).includes(method)));
      if (await passwordMethod.isVisible()) await passwordMethod.click();
      seen.clientLogin = await card.getByRole('heading', { name: '账号密码登录' }).isVisible();
      seen.loginPage = new URL(page.url()).origin + new URL(page.url()).pathname;
      await identifier.fill(admin.username);
      await page.getByLabel('密码', { exact: true }).fill(admin.password);
      await card.getByRole('checkbox', { name: /我已阅读并同意/ }).check();
      await card.getByRole('button', { name: '登录', exact: true }).click();
      const consent = page.getByTestId('identity-consent');
      await consent.waitFor({ timeout: 30_000 });
      seen.consentPage = new URL(page.url()).origin + new URL(page.url()).pathname;
      seen.clientConsent = await page.locator('[data-layout="desktop"] .jx-cc-brand').isVisible();
      seen.consentFacts = await consent.locator('dl dt').evaluateAll((terms) => terms.map((term) => [term.textContent?.trim(), term.nextElementSibling?.textContent?.trim()]));
      await page.getByRole('button', { name: '允许', exact: true }).click();
      await page.waitForURL((target) => target.hostname === '127.0.0.1' && target.pathname === '/callback', { timeout: 30_000 });
      const back = new URL(page.url());
      const code = back.searchParams.get('code');
      if (code !== null) secrets.add(code);
      const heading = await page.locator('h1').first().textContent({ timeout: 10_000 }).catch(() => null);
      const openLink = page.getByRole('link', { name: `打开 ${PRODUCT_SHORT_NAME}`, exact: true });
      const openHref = await openLink.getAttribute('href').catch(() => null);
      const opensBeforeClick = openAppClicks;
      let openStatus = null;
      if (openHref !== null && openHref.startsWith('/open?token=')) {
        const token = new URL(openHref, back.origin).searchParams.get('token');
        if (token !== null) secrets.add(token);
        const [openResponse] = await Promise.all([
          page.waitForResponse((res) => new URL(res.url()).pathname === '/open', { timeout: 10_000 }),
          openLink.click({ noWaitAfter: true }),
        ]);
        openStatus = openResponse.status();
      }
      seen.callback = {
        path: back.pathname,
        params: [...back.searchParams.keys()],
        heading,
        hasOpenButton: openHref !== null,
        stayedOnSuccess: opensBeforeClick === 0 && page.url() === back.href && await openLink.isVisible(),
        openStatus,
      };
    };
    // 登录状态机「打开系统浏览器」：换成无头 Chromium 在后台照人那样走登录页和确认页，这里马上返回，状态机接着等回调。
    const openBrowser = (/** @type {string} */ url) => {
      seen.authorizeDisplay = new URL(url).searchParams.get('display');
      driving = (async () => {
        const page = await browserContext.newPage();
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await drive(page);
        } catch (error) {
          seen.error = error instanceof Error ? error.message.split('\n')[0] : String(error);
          seen.stoppedAt = new URL(page.url()).origin + new URL(page.url()).pathname;
          account?.cancelSignIn();
        } finally {
          await page.close().catch(() => {});
        }
      })();
    };

    const session = new AccountSession({
      config,
      store: createTokenStore({ file: path.join(stateDir, 'account', 'session.json'), cipher: fakeCipher().cipher, log }),
      fetch: recordingFetch,
      openBrowser,
      pageText: callbackPageText(PRODUCT_NAME, PRODUCT_SHORT_NAME),
      onOpenApp: () => { openAppClicks += 1; },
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
    checkpoint();

    host = new DshHost(plan.hostOptions);
    const started = Date.now();
    const { origin, launchUrl } = await host.start();
    result.dshReadyMs = Date.now() - started;
    const cookie = await exchangeLaunchUrl(launchUrl);
    checkpoint();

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
    /**
     * 平台的会话列表：演示管理员名下的全部会话，共用的环境里可能还有别人的（别的桌面端、浏览器）。
     * 这次自己的两行这样认：桌面端那一行的 id 是身份令牌里的 sid（mine），浏览器那一行带 current。结果里不放会话的 id。
     */
    const sessionsInPlatform = async () => {
      const res = await browserContext.request.get(new URL('api/identity/sessions', endpoints.issuer).href);
      const body = await res.json().catch(() => undefined);
      const items = Array.isArray(body?.sessions) ? body.sessions : [];
      return {
        status: res.status(),
        rows: items.map((item) => ({
          client: item.client_id ?? null, kind: item.kind ?? null, device: item.device_type ?? null, created: item.created_at ?? null,
          mine: desktopSession !== undefined && item.id === desktopSession, current: item.current === true,
        })),
      };
    };

    // 3. 没登录：目录是空的。
    const signedOutCatalog = await catalogModels();
    step('catalog-signed-out', '没登录时 DSH 的模型目录是空的', signedOutCatalog.length === 0, signedOutCatalog);

    // 4. 登录：浏览器走真的登录页和确认页。
    checkpoint();
    const signInStarted = Date.now();
    let signedIn;
    try {
      signedIn = await session.signIn();
    } catch (error) {
      await driving?.catch(() => {});
      step('sign-in', '在平台的登录页、确认页上登录，回到本机回调', false, { error: error instanceof Error ? error.message : String(error), browser: seen, shellLogs: shellLogs.slice(-5) });
      throw new Error('登录没有成功，后面的步骤不跑了');
    }
    await driving;
    const facts = Object.fromEntries(/** @type {Array<[string, string]>} */ (seen.consentFacts ?? []));
    const cb = /** @type {{ heading?: string, hasOpenButton?: boolean, stayedOnSuccess?: boolean, openStatus?: number | null } | undefined} */ (seen.callback);
    step('sign-in', '在平台的登录页、确认页上登录，回到本机回调并显示登录成功卡片',
      signedIn.status === 'signedIn' && seen.authorizeDisplay === 'page' && seen.clientLogin === true && seen.clientConsent === true && cb?.heading === '登录成功' && cb?.hasOpenButton === true && cb?.stayedOnSuccess === true && cb?.openStatus === 204 && openAppClicks === 1,
      { ms: Date.now() - signInStarted, openAppClicks, browser: seen });
    step('consent-page', '确认页上写着桌面端的名字、登录的人和工作空间', facts['应用'] === endpoints.clients.desktopName && facts['工作空间'] === endpoints.tenant.name, facts);
    step('account-view', '壳里看到的是演示管理员和演示工作空间', signedIn.name !== null && signedIn.workspace === endpoints.tenant.name, { name: signedIn.name, workspace: signedIn.workspace, persisted: signedIn.persisted });
    const platformSessions = await sessionsInPlatform();
    // 这次登录在列表里有两行：浏览器那份（由桌面端发起的登录，端类型取桌面端登记的）和桌面端自己那份（kind 是 client）。
    // 只看桌面端自己那一行（按 sid 认），别人的会话不算。
    const mine = platformSessions.rows.filter((row) => row.mine);
    step('platform-session', '平台的会话列表里桌面端自己单独一行（按身份令牌里的 sid 认，别人的会话不算）',
      mine.length === 1 && mine[0].client === endpoints.clients.desktop && mine[0].kind === 'client',
      { ...platformSessions, sidFromIdToken: desktopSession !== undefined });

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
    step('platform-session-gone', '退出以后平台的会话列表里桌面端自己那一行没了，这次浏览器的登录还在（别人的会话不算）',
      afterSessions.status === 200 && desktopSession !== undefined && !afterSessions.rows.some((row) => row.mine)
        && afterSessions.rows.some((row) => row.current && row.kind === 'browser'),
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
    await cleanup();
  }

  // 经网关的请求有没有被答 502：网关转发时见到非 ASCII 的请求头就答 502。前面哪一步出了错也照样查。
  // 只看这次自己的请求；网关日志里同一段时间新增的「请求头只能是 ASCII」报错数记作旁证（环境是共用的，别人的请求也会算进来）。
  const answered502 = gatewayCalls.filter((call) => call.status === 502);
  const appended = readAppended(gatewayLog, gatewayLogStart);
  step('gateway-no-502', '经网关的请求没有一个答 502（网关转发时见到非 ASCII 的请求头就答 502）', gatewayCalls.length > 0 && answered502.length === 0, {
    requests: gatewayCalls.length,
    answered502,
    logNonAsciiErrors: appended === undefined ? null : appended.split(GATEWAY_NON_ASCII_ERROR).length - 1,
  });
  if (control.interrupted !== undefined) result.interrupted = control.interrupted;

  result.steps = steps;
  const serialized = JSON.stringify(result, null, 2);
  // 结果里也不许有秘密。
  if ([...secrets].some((secret) => serialized.includes(secret))) return { code: 3, stream: process.stderr, text: '结果里出现了秘密，不打印。' };
  result.ok = result.error === undefined && result.interrupted === undefined && steps.length > 0 && steps.every((item) => item.ok);
  return { code: result.ok ? 0 : 1, stream: process.stdout, text: JSON.stringify(result, null, 2) };
}

/**
 * 在 Electron 的主进程里：就绪前定应用名和目录（和 src/main.js 一样），就绪后跑全部步骤，写出结果再退出。
 */
function runInElectron() {
  const { app } = require('electron');
  const { platformFetch } = require('../src/account/electron');
  /** @type {Control} */
  const control = { cleanup: undefined, secrets: new Set(), interrupted: undefined };
  let finished = false;
  /**
   * 写完再退出（写到管道里是异步的，直接 app.exit 会把没写完的截掉）。往外写的都先隐去秘密。
   * @param {number} code
   * @param {NodeJS.WriteStream} stream
   * @param {string} text
   */
  const finish = (code, stream, text) => {
    if (finished) return;
    finished = true;
    stream.write(`${scrub(text, control.secrets)}\n`, () => app.exit(code));
  };
  /**
   * 收尾（最多等 30 秒）以后结束。
   * @param {number} code
   * @param {string} text
   */
  const cleanupThenFinish = (code, text) => {
    const cleaning = control.cleanup === undefined ? Promise.resolve() : control.cleanup().catch(() => {});
    void Promise.race([cleaning, delay(30_000)]).then(() => finish(code, process.stderr, text));
  };
  // 没接住的错：收尾以后退出。不接的话 Electron 会弹一个错误对话框，一直等人点。
  const crash = (/** @type {unknown} */ error) => cleanupThenFinish(1, error instanceof Error ? error.stack ?? error.message : String(error));
  process.on('uncaughtException', crash);
  process.on('unhandledRejection', crash);
  /** 就绪以前出错：同步写、同步退出，不等 Chromium 起来。 */
  const bail = (/** @type {string} */ message) => {
    finished = true;
    fs.writeSync(2, `${message}\n`);
    app.exit(1);
  };

  // 这次的临时目录由外层的 node 新建、跑完删，这里只认它交过来的、还空着的那个。
  const root = process.env[ROOT_ENV] ?? '';
  if (root === '' || !fs.existsSync(root) || fs.readdirSync(root).length > 0) {
    bail('要用 node 起：node scripts/e2e-dev-env.js（它新建这次的临时目录，跑完删掉）');
    return;
  }
  const electronDir = path.join(root, 'electron');
  // 和 src/main.js 一样，就绪前：应用名设成中文的产品名（缺省的 User-Agent 里带着它，请求头那一步要的就是这个条件）；
  // 用户数据、会话数据、崩溃转储、日志都指到这次新建的临时目录，不用系统默认的 ~/Library/Application Support/<应用名>。
  app.setName(PRODUCT_NAME);
  app.setPath('userData', electronDir);
  app.setPath('sessionData', electronDir);
  app.setPath('crashDumps', path.join(electronDir, 'Crashpad'));
  app.setAppLogsPath(path.join(electronDir, 'logs'));
  // 不开窗口，也不在程序坞里冒图标、不抢前台。
  if (process.platform === 'darwin') app.setActivationPolicy('accessory');
  /** @type {Prepared} */
  let prepared;
  try {
    prepared = prepare();
  } catch (error) {
    bail(errorMessage(error));
    return;
  }

  /**
   * 收到信号：第一次收尾（停 DSH、退出登录，跑着的那一步随之失败），run 照常写出结果再退出；第二次不等收尾。
   * @param {NodeJS.Signals | 'quit'} reason
   */
  const interrupt = (reason) => {
    if (control.interrupted !== undefined) {
      fs.writeSync(2, `又收到 ${reason}，不等收尾，直接退出\n`);
      app.exit(exitCodeFor(reason));
      return;
    }
    control.interrupted = reason;
    fs.writeSync(2, `收到 ${reason}：收尾以后退出（再来一次就不等收尾）\n`);
    if (control.cleanup === undefined) {
      finish(exitCodeFor(reason), process.stderr, '还没起任何东西，直接退出');
      return;
    }
    void control.cleanup().catch(() => {});
    // 收尾以后 run 很快就会结束；万一卡住，30 秒后不再等它。
    setTimeout(() => cleanupThenFinish(exitCodeFor(reason), '收到信号 30 秒以后还没结束，直接退出'), 30_000);
  };
  // Electron 被要求退出（app.quit，比如就绪以前收到信号走了它自己的处理）：没跑完就不能按 0 退出。
  app.on('will-quit', (event) => {
    if (finished) return;
    event.preventDefault();
    interrupt('quit');
  });
  const codeFor = (/** @type {number} */ code) => (control.interrupted === undefined ? code : exitCodeFor(control.interrupted));
  app.whenReady()
    .then(() => {
      // 就绪以后才接信号：这时 Chromium 自己的信号处理已经装好，接在它后面才顶得掉。
      for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) process.on(signal, () => interrupt(signal));
      return run({ app, platformFetch, prepared, root, control });
    })
    .then(({ code, stream, text }) => finish(codeFor(code), stream, text), (error) => cleanupThenFinish(codeFor(1), errorMessage(error)));
}

/**
 * 用 node 跑这个文件时：新建这次的临时目录，把这个文件交给 Electron 重新跑（壳发往平台的请求走的 Chromium 网络栈
 * 只在 Electron 的主进程里有），等它退出，删掉临时目录（--keep 时不删），退出码照传。
 * 临时目录在这里删：Electron 退出时还会往它的用户数据目录里写东西，在它自己的进程里删不干净。
 */
function relaunchInElectron() {
  if (!fs.existsSync(ELECTRON)) {
    console.error(`没有 Electron 的可执行文件：${ELECTRON}（先 npm ci、node node_modules/electron/install.js）`);
    process.exitCode = 1;
    return;
  }
  const keep = process.argv.includes('--keep');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-e2e-dev-env-'));
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env, [ROOT_ENV]: root };
  // 设了它，Electron 就当成 Node 跑，没有主进程。
  delete env.ELECTRON_RUN_AS_NODE;
  delete env[SYSTEM_NODE_ENV];
  if (process.argv.includes('--system-node')) env[SYSTEM_NODE_ENV] = process.execPath;
  // 放进它自己的进程组：终端里按 Ctrl-C 只到这里，由这里转一次，Electron 好按顺序收尾（DSH、登录、浏览器）。
  const child = spawn(ELECTRON, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env, detached: true });
  /** @type {NodeJS.Signals | undefined} */
  let forwarded;
  const forward = (/** @type {NodeJS.Signals} */ signal) => {
    forwarded ??= signal;
    child.kill(signal);
  };
  const signals = /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP']);
  for (const signal of signals) process.on(signal, forward);
  let ended = false;
  const end = (/** @type {number} */ code) => {
    if (ended) return;
    ended = true;
    for (const signal of signals) process.off(signal, forward);
    // 转过信号的，不管 Electron 怎么退出的，都不算跑通。
    let exitCode = forwarded !== undefined && code === 0 ? exitCodeFor(forwarded) : code;
    if (keep) {
      console.error(`临时目录留着：${root}`);
    } else {
      try {
        // DSH 刚收到停止信号时可能还在写日志，碰上了就重试几次。
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch (error) {
        console.error(`临时目录没删干净（${errorMessage(error)}）：${root}`);
        if (exitCode === 0) exitCode = 1;
      }
    }
    process.exitCode = exitCode;
  };
  child.on('error', (error) => {
    console.error(`Electron：${error.message}`);
    // 没起来（没有进程号）就收尾；起来了的等它退出。
    if (child.pid === undefined) end(1);
  });
  child.once('exit', (code, signal) => {
    if (signal !== null) console.error(`Electron 被 ${signal} 结束了`);
    end(signal !== null ? exitCodeFor(signal) : code ?? 1);
  });
}

if (process.type === 'browser') {
  runInElectron();
} else if (process.versions.electron !== undefined) {
  console.error('要在 Electron 的主进程里跑：用 node scripts/e2e-dev-env.js 起，别设 ELECTRON_RUN_AS_NODE');
  process.exitCode = 1;
} else {
  relaunchInElectron();
}
