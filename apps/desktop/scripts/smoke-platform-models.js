#!/usr/bin/env node
'use strict';

/**
 * 冒烟：不开窗口，用真的 DSH（runtime/）、测试用的假平台（tests/helpers/fake-platform.js）和本机模型中转，
 * 把平台模式走一遍：
 *   1. 平台模式的补丁与环境变量（和壳走同一段代码：planLaunch、attachModelBroker），DSH 用 Electron 自带的 Node 跑；
 *   2. 没登录：DSH 的模型目录是空的；新建会话发一句话，对话请求没有发到中转（会话还没有选模型，DSH 在调适配器之前
 *      就停了，记下它报的那句）；
 *   3. 登录（假浏览器走完授权码流程）以后不重启 DSH，模型目录里就是平台开放的对话模型；
 *   4. 建一个会话、发一句话，等平台的答复出现在会话里；平台收到的请求带着登录得到的访问令牌，
 *      请求体过得了平台网关的字段白名单，DSH 那些多余的请求头没有送到平台；
 *   5. 退出登录以后目录又是空的；在刚才用过模型的会话里再发一句，会话里出现的是适配器那句「现在没有可用的模型……」
 *      （错误码是 DSH 照原文显示的那种），对话请求没有发到中转；
 *   6. 日志里没有票据和令牌；停掉以后票据文件删掉。
 * 状态全在系统临时目录里新建的目录下（JX_DESKTOP_STATE_DIR，DSH_HOME、DSH_AGENTS_HOME 由 planLaunch 指到它下面；
 * DSH 进程的 HOME、TMPDIR 也指到它下面），起任何东西之前先核一遍，跑完删掉。DSH 监听一个临时端口。
 *
 * 用法（在 apps/desktop 下，先 npm ci、node node_modules/electron/install.js、npm run runtime:install）：
 *   node scripts/smoke-platform-models.js                用 Electron 自带的 Node 跑 DSH（和壳一样）
 *   node scripts/smoke-platform-models.js --system-node  用当前这个 node 跑 DSH
 *   node scripts/smoke-platform-models.js --keep         跑完不删临时目录（看日志用）
 * 输出一份 JSON 结果，里面没有票据、令牌和 Cookie。
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { exchangeLaunchUrl } = require('../src/auth');
const { callbackPageText } = require('../src/account/messages');
const { resolvePlatformConfig } = require('../src/account/platform-config');
const { AccountSession } = require('../src/account/session');
const { createTokenStore } = require('../src/account/token-store');
const { ENV } = require('../src/config');
const { DshHost } = require('../src/host');
const { planLaunch } = require('../src/launch');
const { startModelBroker } = require('../src/model-broker');
const { attachModelBroker } = require('../src/model-mode');
const { startFakePlatform, fakeBrowser } = require('../tests/helpers/fake-platform');
const { fakeCipher } = require('../tests/helpers/local');

const APP_DIR = path.resolve(__dirname, '..');
const ELECTRON = path.join(APP_DIR, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');

/** 没有可用模型时适配器给的那句话，和 apps/web/managed/adapter.mjs 里的 noModels 一字不差。 */
const NO_MODELS_TEXT = '现在没有可用的模型：请先登录匠心工业智能体平台；已经登录的话，是平台还没有向你开放模型，请联系管理员。';

/** DSH 的对话界面不照原文显示、换成它自己文字的错误码（@deepseek-ai/dsh-client-ui-chat 的 failureMessage）。 */
const RELABELED_CODES = new Set(['ACCOUNT_SIGNED_OUT', 'INTERRUPTED', 'ACCOUNT_SIGN_IN_REQUIRED', 'QUOTA', 'ACCOUNT_QUOTA', 'AUTH']);

/**
 * 会话页里以出错结束的回合，按先后。DSH 在对话里显示的就是其中的 message（错误码不在 RELABELED_CODES 里时）。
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

/** 问系统要一个本机空闲端口。 */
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

/**
 * 本机这个端口上还有没有东西在听。
 * @param {number} port
 * @returns {Promise<boolean>}
 */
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

async function main() {
  const keep = process.argv.includes('--keep');
  const systemNode = process.argv.includes('--system-node');
  if (!systemNode && !fs.existsSync(ELECTRON)) throw new Error(`没有 Electron 的可执行文件：${ELECTRON}（先 npm ci、node node_modules/electron/install.js，或加 --system-node）`);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-smoke-platform-'));
  const stateDir = path.join(root, 'state');
  const homeDir = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  // DSH 自己的临时文件（溢出目录、原生模块缓存）也放进来，跑完一起删。
  const tmpDir = path.join(root, 'tmp');
  for (const dir of [homeDir, workspace, tmpDir]) fs.mkdirSync(dir, { recursive: true });

  /** @type {Record<string, unknown>} */
  const result = { stateDir: keep ? stateDir : '（跑完已删）' };
  /** @type {string[]} */
  const shellLogs = [];
  const log = (/** @type {string} */ line) => shellLogs.push(line);

  // 1. 平台模式的补丁与环境变量，和壳走同一段代码。平台地址是壳自己的设置，本来就不传给 DSH，
  //    planLaunch 只看「配置了平台」这一点，所以这里不用先起假平台。
  /** @type {Record<string, string | undefined>} */
  const env = {
    PATH: process.env.PATH,
    LANG: 'zh_CN.UTF-8',
    TMPDIR: tmpDir,
    HOME: homeDir,
    [ENV.stateDir]: stateDir,
    [ENV.port]: String(await freePort()),
  };
  if (systemNode) env[ENV.hostNode] = process.execPath;
  /** @type {ReturnType<typeof planLaunch>} */
  let plan;
  try {
    plan = planLaunch({ env, isPackaged: false, resourcesPath: '', appDir: APP_DIR, bakedStateRoot: undefined, electronBinary: ELECTRON, platformConfigured: true });
    if (plan.model.mode !== 'platform') throw new Error(`应当是平台模式，现在是 ${plan.model.mode}`);
    // 起任何东西之前先核：DSH 的状态目录、共享智能体配置目录和 HOME 都在这次新建的临时目录里。
    const bases = [root, fs.realpathSync(root)];
    const inside = (/** @type {string | undefined} */ dir) => typeof dir === 'string' && bases.some((base) => path.resolve(dir).startsWith(base + path.sep));
    const hostEnv = plan.hostOptions.env;
    if (!inside(hostEnv.DSH_HOME) || !inside(hostEnv.DSH_AGENTS_HOME) || hostEnv.HOME !== homeDir) {
      throw new Error('DSH_HOME、DSH_AGENTS_HOME 或 HOME 不在这次新建的临时目录里，不往下跑');
    }
  } catch (error) {
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
    throw error;
  }
  result.modelMode = plan.model.mode;
  result.runner = plan.hostOptions.electronAsNode ? 'electron-as-node' : 'system-node';
  result.dsh = plan.distribution.dshVersion;
  result.overlayDisables = [...fs.readFileSync(plan.overlayFile, 'utf8').matchAll(/^- id: ([\w-]+)\n {2}disabled: true$/gm)].map((match) => match[1]);

  const platform = await startFakePlatform();
  /** @type {AccountSession | undefined} */
  let account;
  /** @type {import('../src/model-broker').ModelBroker | undefined} */
  let broker;
  /** @type {DshHost | undefined} */
  let host;
  try {
    const config = resolvePlatformConfig({
      env: { I: platform.issuer, G: platform.gateway },
      envNames: { issuer: 'I', gateway: 'G', clientId: 'C', loopbackPorts: 'P' },
      baked: undefined,
    });
    if (config === null) throw new Error('假平台的地址没有解析出来');
    const browser = fakeBrowser();
    const session = new AccountSession({
      config,
      store: createTokenStore({ file: path.join(stateDir, 'account', 'session.json'), cipher: fakeCipher().cipher, log }),
      fetch,
      openBrowser: (url) => browser.open(url),
      pageText: callbackPageText('匠心工业智能体平台'),
      log,
    });
    account = session;

    broker = await startModelBroker({
      gateway: config.gateway,
      accessToken: (options) => session.accessTokenForBroker(options),
      fetch,
      ticketFile: plan.model.ticketFile,
      log,
    });
    attachModelBroker(plan.hostOptions.env, broker);
    const ticket = fs.readFileSync(broker.ticketFile, 'utf8');
    result.ticketFileMode = (fs.statSync(broker.ticketFile).mode & 0o777).toString(8);

    host = new DshHost(plan.hostOptions);
    const started = Date.now();
    const { origin, launchUrl } = await host.start();
    result.readyMs = Date.now() - started;
    result.dshPid = host.pid;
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

    // 2. 没登录：目录是空的。
    result.catalogSignedOut = await catalogModels();

    // 中转收到过几次对话请求（每次 POST 都记一行日志）。
    const brokerChats = () => shellLogs.filter((line) => line.startsWith('模型中转：POST v1/chat/completions')).length;
    /**
     * 在会话里发一句话，等出现一个新的出错回合，取它的错误。
     * @param {string} id 会话
     */
    const promptExpectingError = async (id) => {
      const address = { kind: 'session', sessionId: id };
      const before = turnErrors(await rpc('session/page', { request: { address, maxMessages: 20 } })).length;
      const chatsBefore = brokerChats();
      await rpc('session/prompt', { request: { requestId: crypto.randomUUID(), sessionId: id, mode: 'queue', content: [{ type: 'text', text: '你好' }] } });
      let page;
      let errors = [];
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        page = await rpc('session/page', { request: { address, maxMessages: 20 } });
        errors = turnErrors(page);
        if (errors.length > before) break;
        await delay(500);
      }
      const error = errors.length > before ? errors[errors.length - 1] : undefined;
      return {
        message: error?.message,
        code: error?.code,
        brokerChatRequests: brokerChats() - chatsBefore,
        ...error === undefined ? { lastPage: JSON.stringify(page).slice(0, 3000) } : {},
      };
    };

    // 没登录时新建会话、发一句话：会话还没有选模型，DSH 在调适配器之前就停了，对话请求没有发到中转。
    // 它报的是 DSH 自己的那句，只记下来（README「平台的模型」第 7 条）。
    const fresh = await rpc('session/create', { request: { cwd: workspace } });
    result.signedOutNewSession = await promptExpectingError(fresh.sessionId);

    // 3. 登录以后不重启 DSH：目录里就有平台开放的对话模型。
    await session.signIn();
    result.catalogSignedIn = await catalogModels();

    // 4. 建会话、发一句话，等平台的答复出现在会话里（出错时 DSH 可能还在重试，等到超时再把内容带出来看）。
    const created = await rpc('session/create', { request: { cwd: workspace } });
    const sessionId = created.sessionId;
    await rpc('session/prompt', { request: { requestId: crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: '你好' }] } });
    const reply = platform.behavior.chatReply;
    let page;
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      page = await rpc('session/page', { request: { address: { kind: 'session', sessionId }, maxMessages: 20 } });
      if (JSON.stringify(page).includes(reply)) break;
      await delay(500);
    }
    const pageText = JSON.stringify(page);
    result.replyInSession = pageText.includes(reply);
    if (!result.replyInSession) result.lastPage = pageText.slice(0, 4000);

    const chats = platform.record.modelRequests.filter((request) => request.path === '/api/models/v1/chat/completions');
    const current = await session.accessTokenForBroker();
    result.platformChats = chats.map((request) => {
      const body = /** @type {Record<string, unknown> | undefined} */ (request.body);
      return {
        status: request.status,
        model: body?.model,
        stream: body?.stream,
        fields: body === undefined ? [] : Object.keys(body).sort(),
        tokenIsAccountToken: request.token === current,
        tokenIsTicket: request.token === ticket,
        forwardedHeaders: Object.keys(request.headers).sort(),
      };
    });
    result.catalogRequests = platform.record.modelRequests.filter((request) => request.path === '/api/models/available').map((request) => request.status);

    // 5. 退出登录以后目录又是空的；在刚才用过模型的会话里再发一句：适配器在发对话之前取到空目录，
    //    会话里出现的是它那句中文，对话请求没有发到中转。
    await session.signOut();
    result.catalogAfterSignOut = await catalogModels();
    const afterSignOut = await promptExpectingError(sessionId);
    result.signedOutUsedSession = { shown: afterSignOut.message === NO_MODELS_TEXT, ...afterSignOut };

    // 日志里没有票据和令牌。
    const dshLog = fs.readFileSync(plan.hostOptions.logFile, 'utf8');
    const allLogs = `${dshLog}\n${shellLogs.join('\n')}`;
    result.logsLeakTicket = allLogs.includes(ticket);
    result.logsLeakTokens = [...platform.record.secrets].some((secret) => allLogs.includes(secret));
    result.adapterLoadProblems = dshLog.split('\n').filter((line) => line.includes('jx-workspace-models') && /fail|error|disabl/i.test(line)).slice(0, 5);
    result.brokerLog = shellLogs.filter((line) => line.startsWith('模型中转')).slice(-10);
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    if (host !== undefined) result.dshLogTail = host.tail.slice(-3000);
  } finally {
    // 起了什么收什么：DSH、中转（删票据文件）、登录状态、假平台、临时目录。
    if (host !== undefined) {
      await host.stop();
      result.portFreeAfterStop = !(await portBusy(plan.port));
    }
    if (broker !== undefined) {
      await broker.close();
      result.ticketFileRemoved = !fs.existsSync(broker.ticketFile);
    }
    account?.dispose();
    await platform.close();
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
  }

  const newSessionCheck = /** @type {{ brokerChatRequests?: number } | undefined} */ (result.signedOutNewSession);
  const usedSessionCheck = /** @type {{ shown?: boolean, code?: unknown, brokerChatRequests?: number } | undefined} */ (result.signedOutUsedSession);
  const ok = result.error === undefined
    && Array.isArray(result.catalogSignedOut) && result.catalogSignedOut.length === 0
    && newSessionCheck?.brokerChatRequests === 0
    && usedSessionCheck?.shown === true && !RELABELED_CODES.has(String(usedSessionCheck.code)) && usedSessionCheck.brokerChatRequests === 0
    && JSON.stringify(result.catalogSignedIn) === JSON.stringify([{ group: 'jiangxin', name: '匠心模型服务', models: ['sample-chat'] }])
    && result.replyInSession === true
    && Array.isArray(result.platformChats) && result.platformChats.length > 0
    && result.platformChats.every((chat) => chat.status === 200 && chat.tokenIsAccountToken && !chat.tokenIsTicket
      && !chat.forwardedHeaders.some((name) => name.startsWith('x-stainless') || name === 'cookie' || name === 'origin'))
    && Array.isArray(result.catalogAfterSignOut) && result.catalogAfterSignOut.length === 0
    && result.logsLeakTicket === false && result.logsLeakTokens === false
    && result.portFreeAfterStop === true
    && result.ticketFileRemoved === true;
  result.ok = ok;
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
