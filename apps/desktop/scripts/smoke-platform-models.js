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
 *   6. 只能使用平台开放的模型：配置档自己那层补丁里加一条别的路由（背后是本机起的一个假上游，配了密钥、
 *      失败总是重试），重启 DSH 再登录。选那条路由的对话在发出去之前就结束，会话里出现的是适配器那句
 *      「这里只能使用匠心工业智能体平台开放的模型……」，不重试，假上游一次请求都没收到；平台的模型照常；
 *   7. 平台的路由名被别的路由先占了：同一层里换成一条和平台同名的路由（外加一条别的），再重启 DSH。
 *      应用照常起来，日志里记着平台模型的路由没有登记上；选哪条路由的对话都被挡下，会话里出现的是
 *      「匠心工业智能体平台开放的模型这次没有接上……」，假上游一次请求都没收到；
 *   8. 日志里没有票据和令牌；停掉以后票据文件删掉。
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
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { exchangeLaunchUrl } = require('../src/auth');
const { callbackPageText } = require('../src/account/messages');
const { resolvePlatformConfig } = require('../src/account/platform-config');
const { AccountSession } = require('../src/account/session');
const { createTokenStore } = require('../src/account/token-store');
const { DSH_PROFILE, ENV } = require('../src/config');
const { DshHost, redact } = require('../src/host');
const { planLaunch } = require('../src/launch');
const { startModelBroker } = require('../src/model-broker');
const { attachModelBroker } = require('../src/model-mode');
const { startFakePlatform, fakeBrowser } = require('../tests/helpers/fake-platform');
const { fakeCipher } = require('../tests/helpers/local');

/**
 * 出错时只给错误的消息（不是 Error 的转成字符串），令牌和 Cookie 先隐去。
 * @param {unknown} error
 * @returns {string}
 */
function errorText(error) {
  return redact(error instanceof Error ? error.message : String(error));
}

const APP_DIR = path.resolve(__dirname, '..');
const ELECTRON = path.join(APP_DIR, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');

/** 没有可用模型时适配器给的那句话，和 apps/web/managed/adapter.mjs 里的 noModels 一字不差。 */
const NO_MODELS_TEXT = '现在没有可用的模型：请先登录匠心工业智能体平台；已经登录的话，是平台还没有向你开放模型，请联系管理员。';
/** 闸挡下调用时适配器给的两句话，和 apps/web/managed/adapter.mjs 里的 refusals 一字不差。 */
const PLATFORM_ONLY = { code: 'PLATFORM_ONLY', text: '这里只能使用匠心工业智能体平台开放的模型。这个会话选的模型不是平台开放的，请在模型列表里换成「匠心模型服务」下的模型。' };
const ROUTE_MISSING = { code: 'PLATFORM_ROUTE_MISSING', text: '匠心工业智能体平台开放的模型这次没有接上，在接上之前不能调用任何模型。请联系管理员检查配置。' };
/** 平台模型的路由没有登记上时，适配器记在 DSH 日志里的那一行的开头。 */
const ROUTE_MISSING_LOG = 'jx-workspace-models: 平台模型的路由没有登记上';

/** 另加的那条路由背后的假上游答的话。会话里出现它，就是调用漏出去了。 */
const OWN_REPLY = '这是另加路由的上游给的回答。';
/** 另加的那条路由的密钥从这个变量取（写在 DSH_HOME 的 .env 里，值是每次随机生成的）。 */
const OWN_KEY_ENV = 'SMOKE_OWN_ROUTE_KEY';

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

/**
 * 一个本机的 OpenAI 兼容服务，扮演配置里另加的那条路由背后的上游：每个请求都记一笔，对话答一句固定的话。
 * @returns {Promise<{ baseURL: string, requests: string[], close: () => Promise<void> }>}
 */
async function startOwnUpstream() {
  /** @type {string[]} */
  const requests = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      requests.push(`${String(req.method)} ${String(req.url)}`);
      if (req.method === 'POST' && String(req.url).endsWith('/chat/completions')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const chunk = (/** @type {Record<string, unknown>} */ delta, /** @type {string | null} */ finish) => `data: ${JSON.stringify({
          id: 'own-1', object: 'chat.completion.chunk', created: 0, model: 'own-model', choices: [{ index: 0, delta, finish_reason: finish }],
        })}\n\n`;
        res.write(chunk({ role: 'assistant', content: OWN_REPLY }, null));
        res.write(chunk({}, 'stop'));
        res.end('data: [DONE]\n\n');
        return;
      }
      res.writeHead(404).end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const { port } = /** @type {net.AddressInfo} */ (server.address());
  return {
    baseURL: `http://127.0.0.1:${String(port)}/v1`,
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * 配置档自己那层补丁里的一行：插入一个 llm-pi-ai，带几条指向假上游的路由。密钥从 OWN_KEY_ENV 取，失败总是重试。
 * @param {string} baseURL
 * @param {string[]} providers 路由名
 * @returns {string}
 */
function ownRouteRow(baseURL, providers) {
  const lines = ['- insert:', '    - id: smoke-own-route', '      name: "@deepseek-ai/dsh-llm-pi-ai"', '      config:', '        providers:'];
  for (const id of providers) {
    lines.push(
      `          ${id}:`,
      `            displayName: 另加的路由 ${id}`,
      '            api: openai-completions',
      `            baseURL: ${JSON.stringify(baseURL)}`,
      `            apiKeyEnv: ${OWN_KEY_ENV}`,
      '            retryPolicy:',
      '              mode: always',
      '            compat:',
      '              supportsDeveloperRole: false',
      '              maxTokensField: max_tokens',
      '            models:',
      '              - id: own-model',
      '                name: 另加的模型',
      '                contextWindow: 8192',
      '                maxTokens: 1024',
      '                reasoningEfforts: false',
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * 写配置档自己那层补丁（DSH 第一次启动时建出来）：原来只有空列表或注释时整个换掉，否则接在后面。
 * 同一次冒烟里第二次写时，换掉上一次加的那一行。
 * @param {string} file
 * @param {string} row
 * @param {string | undefined} original 第一次写之前的原文
 */
function writeUserLayer(file, row, original) {
  const body = (original ?? '').split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n').trim();
  const kept = body === '' || body === '[]' ? '' : `${(original ?? '').replace(/\s*$/, '')}\n`;
  fs.writeFileSync(file, kept + row, { mode: 0o600 });
}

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
    if (!inside(hostEnv.DSH_HOME) || !inside(hostEnv.DSH_AGENTS_HOME) || hostEnv.HOME !== homeDir || !inside(hostEnv.TMPDIR)) {
      throw new Error('DSH_HOME、DSH_AGENTS_HOME、HOME 或 TMPDIR 不在这次新建的临时目录里，不往下跑');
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
  /** @type {Awaited<ReturnType<typeof startOwnUpstream>> | undefined} */
  let ownUpstream;
  /** @type {number[]} */
  const dshPids = [];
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

    /**
     * 起 DSH，换 Cookie，给一个调远程方法的函数（和 Web 界面走同一个 HTTP 入口）。
     * @returns {Promise<{ rpc: (method: string, args: Record<string, unknown>) => Promise<any>, readyMs: number }>}
     */
    const startDsh = async () => {
      const current = new DshHost(plan.hostOptions);
      host = current;
      const started = Date.now();
      const { origin, launchUrl } = await current.start();
      const readyMs = Date.now() - started;
      if (current.pid !== undefined) dshPids.push(current.pid);
      const cookie = await exchangeLaunchUrl(launchUrl);
      const rpc = async (/** @type {string} */ method, /** @type {Record<string, unknown>} */ args) => {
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
      return { rpc, readyMs };
    };

    let { rpc, readyMs } = await startDsh();
    result.readyMs = readyMs;
    result.dshPid = host?.pid;

    const catalogModels = async () => {
      const catalog = await rpc('session/modelCatalog', {});
      return /** @type {Array<{ id: string, name: string, models: Array<{ id: string, name: string }> }>} */ (catalog.groups)
        .map((group) => ({ group: group.id, name: group.name, models: group.models.map((model) => model.id) }));
    };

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
      const pageText = JSON.stringify(page);
      return {
        message: error?.message,
        code: error?.code,
        brokerChatRequests: brokerChats() - chatsBefore,
        // 别的路由的上游答的话出现在会话里，就是调用漏出去了。
        ownReplyShown: pageText.includes(OWN_REPLY),
        ...error === undefined ? { lastPage: pageText.slice(0, 3000) } : {},
      };
    };
    /**
     * 新建一个会话、选定模型、发一句话，等出错的回合。
     * @param {string} provider
     * @param {string} model
     */
    const promptWithModelExpectingError = async (provider, model) => {
      const created = await rpc('session/create', { request: { cwd: workspace } });
      await rpc('session/selectModel', { request: { sessionId: created.sessionId, provider, model } });
      return { provider, model, ...await promptExpectingError(created.sessionId) };
    };
    /**
     * 在会话里发一句话，等平台的答复出现（出错时 DSH 可能还在重试，等到超时再把内容带出来看）。
     * @param {string} sessionId
     */
    const promptExpectingPlatformReply = async (sessionId) => {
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
      return { replied: pageText.includes(reply), pageText };
    };

    // 2. 没登录：目录是空的。
    result.catalogSignedOut = await catalogModels();

    // 没登录时新建会话、发一句话：会话还没有选模型，DSH 在调适配器之前就停了，对话请求没有发到中转。
    // 它报的是 DSH 自己的那句，只记下来（README「平台的模型」第 7 条）。
    const fresh = await rpc('session/create', { request: { cwd: workspace } });
    result.signedOutNewSession = await promptExpectingError(fresh.sessionId);

    // 3. 登录以后不重启 DSH：目录里就有平台开放的对话模型。
    await session.signIn();
    result.catalogSignedIn = await catalogModels();

    // 4. 建会话、发一句话，等平台的答复出现在会话里。
    const created = await rpc('session/create', { request: { cwd: workspace } });
    const sessionId = created.sessionId;
    const firstChat = await promptExpectingPlatformReply(sessionId);
    result.replyInSession = firstChat.replied;
    if (!firstChat.replied) result.lastPage = firstChat.pageText.slice(0, 4000);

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
    result.adapterLoadProblems = fs.readFileSync(plan.hostOptions.logFile, 'utf8').split('\n')
      .filter((line) => line.includes('jx-workspace-models') && /fail|error|disabl/i.test(line)).slice(0, 5);

    // 6. 只能使用平台开放的模型。配置档自己那层补丁里加一条别的路由，密钥写进 DSH_HOME 的 .env，重启 DSH 才生效。
    ownUpstream = await startOwnUpstream();
    const dshHome = /** @type {string} */ (plan.hostOptions.env.DSH_HOME);
    const userLayer = path.join(dshHome, 'profiles', DSH_PROFILE, 'cordis.patch.yml');
    if (!fs.existsSync(path.dirname(userLayer))) throw new Error('DSH 第一次启动以后应当建出配置档的目录');
    const userLayerOriginal = fs.existsSync(userLayer) ? fs.readFileSync(userLayer, 'utf8') : undefined;
    fs.writeFileSync(path.join(dshHome, '.env'), `${OWN_KEY_ENV}=${crypto.randomBytes(24).toString('base64url')}\n`, { mode: 0o600 });
    writeUserLayer(userLayer, ownRouteRow(ownUpstream.baseURL, ['mine']), userLayerOriginal);
    await host?.stop();
    ({ rpc } = await startDsh());
    await session.signIn();
    // 列得出另加的模型，说明那一行装上了、密钥也取得到：没有闸的话，这条路由是能用的。
    result.ownRouteCatalog = await catalogModels();
    result.ownRouteChat = await promptWithModelExpectingError('mine', 'own-model');
    const platformAfterOwn = await rpc('session/create', { request: { cwd: workspace } });
    await rpc('session/selectModel', { request: { sessionId: platformAfterOwn.sessionId, provider: 'jiangxin', model: 'sample-chat' } });
    result.platformReplyWithOwnRoute = (await promptExpectingPlatformReply(platformAfterOwn.sessionId)).replied;
    result.ownUpstreamRequestsWithOwnRoute = [...ownUpstream.requests];

    // 7. 平台的路由名被先占了：同一层里换成一条和平台同名的路由，外加一条别的，再重启 DSH。
    writeUserLayer(userLayer, ownRouteRow(ownUpstream.baseURL, ['jiangxin', 'mine']), userLayerOriginal);
    const logBefore = fs.readFileSync(plan.hostOptions.logFile, 'utf8').length;
    await host?.stop();
    ({ rpc } = await startDsh());
    const takenLog = fs.readFileSync(plan.hostOptions.logFile, 'utf8').slice(logBefore);
    result.routeTakenLogged = takenLog.includes(ROUTE_MISSING_LOG);
    // 应用照常：会话服务和模型目录都在。
    result.routeTakenCatalog = await catalogModels();
    result.routeTakenChats = [
      await promptWithModelExpectingError('jiangxin', 'own-model'),
      await promptWithModelExpectingError('mine', 'own-model'),
    ];
    result.ownUpstreamRequests = [...ownUpstream.requests];

    // 8. 日志里没有票据和令牌（三次启动的日志都在同一个文件里）。
    const dshLog = fs.readFileSync(plan.hostOptions.logFile, 'utf8');
    const allLogs = `${dshLog}\n${shellLogs.join('\n')}`;
    result.logsLeakTicket = allLogs.includes(ticket);
    result.logsLeakTokens = [...platform.record.secrets].some((secret) => allLogs.includes(secret));
    result.brokerLog = shellLogs.filter((line) => line.startsWith('模型中转')).slice(-10);
  } catch (error) {
    result.error = errorText(error);
    if (host !== undefined) result.dshLogTail = host.tail.slice(-3000);
  } finally {
    // 起了什么收什么：DSH、中转（删票据文件）、登录状态、假平台、假上游、临时目录。
    if (host !== undefined) {
      await host.stop();
      result.portFreeAfterStop = !(await portBusy(plan.port));
    }
    result.dshPids = dshPids;
    if (broker !== undefined) {
      await broker.close();
      result.ticketFileRemoved = !fs.existsSync(broker.ticketFile);
    }
    account?.dispose();
    await platform.close();
    await ownUpstream?.close();
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
  }

  /**
   * 挡下的那一轮：错误码和那句话都对，DSH 照原文显示，中转和假上游都没收到对话请求，会话里没有假上游的回答。
   * @param {unknown} check
   * @param {{ code: string, text: string }} expected
   */
  const refused = (check, expected) => {
    const item = /** @type {{ message?: unknown, code?: unknown, brokerChatRequests?: number, ownReplyShown?: boolean } | undefined} */ (check);
    return item?.code === expected.code && item.message === expected.text && !RELABELED_CODES.has(expected.code)
      && item.brokerChatRequests === 0 && item.ownReplyShown === false;
  };
  const groupsOf = (/** @type {unknown} */ catalog) => (Array.isArray(catalog) ? catalog.map((group) => `${group.group}:${group.models.join(',')}`).sort() : []);
  const newSessionCheck = /** @type {{ brokerChatRequests?: number } | undefined} */ (result.signedOutNewSession);
  const usedSessionCheck = /** @type {{ shown?: boolean, code?: unknown, brokerChatRequests?: number } | undefined} */ (result.signedOutUsedSession);
  const routeTakenChats = /** @type {unknown[] | undefined} */ (result.routeTakenChats);
  result.checks = {
    signedOut: Array.isArray(result.catalogSignedOut) && result.catalogSignedOut.length === 0 && newSessionCheck?.brokerChatRequests === 0
      && usedSessionCheck?.shown === true && !RELABELED_CODES.has(String(usedSessionCheck.code)) && usedSessionCheck.brokerChatRequests === 0
      && Array.isArray(result.catalogAfterSignOut) && result.catalogAfterSignOut.length === 0,
    platformChat: JSON.stringify(result.catalogSignedIn) === JSON.stringify([{ group: 'jiangxin', name: '匠心模型服务', models: ['sample-chat'] }])
      && result.replyInSession === true
      && Array.isArray(result.platformChats) && result.platformChats.length > 0
      && result.platformChats.every((chat) => chat.status === 200 && chat.tokenIsAccountToken && !chat.tokenIsTicket
        && !chat.forwardedHeaders.some((/** @type {string} */ name) => name.startsWith('x-stainless') || name === 'cookie' || name === 'origin')),
    // 6：另加的路由列得出来（装上了、密钥取得到），选它被挡下（PLATFORM_ONLY，不重试），平台的模型照常，假上游没收到请求。
    ownRouteRefused: JSON.stringify(groupsOf(result.ownRouteCatalog)) === JSON.stringify(['jiangxin:sample-chat', 'mine:own-model'])
      && refused(result.ownRouteChat, PLATFORM_ONLY)
      && result.platformReplyWithOwnRoute === true
      && Array.isArray(result.ownUpstreamRequestsWithOwnRoute) && result.ownUpstreamRequestsWithOwnRoute.length === 0,
    // 7：应用照常起来、日志里记着没登记上，两条路由都被挡下（PLATFORM_ROUTE_MISSING），假上游没收到请求。
    routeTakenRefused: result.routeTakenLogged === true
      && JSON.stringify(groupsOf(result.routeTakenCatalog)) === JSON.stringify(['jiangxin:own-model', 'mine:own-model'])
      && Array.isArray(routeTakenChats) && routeTakenChats.length === 2 && routeTakenChats.every((chat) => refused(chat, ROUTE_MISSING))
      && Array.isArray(result.ownUpstreamRequests) && result.ownUpstreamRequests.length === 0,
    noLeaks: result.logsLeakTicket === false && result.logsLeakTokens === false,
    cleanedUp: result.portFreeAfterStop === true && result.ticketFileRemoved === true,
  };
  const ok = result.error === undefined && Object.values(/** @type {Record<string, boolean>} */ (result.checks)).every(Boolean);
  result.ok = ok;
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(errorText(error));
  process.exitCode = 1;
});
