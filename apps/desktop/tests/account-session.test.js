'use strict';

/**
 * 登录状态机对着假平台走一遍：登录、各种拒收、超时与取消、续期与轮换写回、失效后清空、退出登录。
 * 不启动 Electron。假平台和回调服务都只听 127.0.0.1 上的临时端口；令牌文件放在系统临时目录里，测完删掉。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { redact } = require('../src/host');
const { callbackPageText } = require('../src/account/messages');
const { resolvePlatformConfig } = require('../src/account/platform-config');
const { AccountSession, MIN_RENEW_DELAY_MS, RENEW_AHEAD_MS, RETRY_BASE_MS } = require('../src/account/session');
const { createTokenStore } = require('../src/account/token-store');
const { startFakePlatform, fakeBrowser } = require('./helpers/fake-platform');
const { fakeCipher, occupy, freePort, isListening } = require('./helpers/local');

const envNames = { issuer: 'I', gateway: 'G', clientId: 'C', loopbackPorts: 'P' };

/**
 * 搭一套：假平台、假浏览器、令牌文件、状态机。
 * @param {object} [options]
 * @param {Parameters<typeof startFakePlatform>[0]} [options.platform]
 * @param {number[]} [options.loopbackPorts]
 * @param {boolean} [options.keychain] 系统钥匙串能不能用
 * @param {number} [options.loginTimeoutMs]
 * @param {(url: string) => void} [options.openBrowser] 不给就用假浏览器
 */
async function setup(options = {}) {
  const platform = await startFakePlatform(options.platform);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-account-session-'));
  const file = path.join(dir, 'account', 'session.json');
  const { cipher, state: keychain } = fakeCipher({ available: options.keychain ?? true });
  const browser = fakeBrowser();
  /** @type {string[]} */
  const logs = [];
  /** @type {string[]} */
  const opened = [];
  const config = resolvePlatformConfig({
    env: {},
    envNames,
    baked: { issuer: platform.issuer, gateway: platform.gateway, loopbackPorts: options.loopbackPorts ?? [] },
  });
  assert.ok(config !== null);

  /**
   * 新开一个状态机（相当于应用重启）：共用同一个令牌文件和同一把钥匙。
   * @param {{ now?: () => number }} [sessionOptions] now：状态机看的钟，测到期前续期时用
   */
  const createSession = (sessionOptions = {}) => {
    /** @type {Array<{ fn: () => void, ms: number, cleared: boolean }>} */
    const timers = [];
    const session = new AccountSession({
      config,
      store: createTokenStore({ file, cipher, log: (line) => logs.push(line) }),
      fetch: sessionOptions.fetch ?? fetch,
      openBrowser: (url) => {
        opened.push(url);
        (options.openBrowser ?? browser.open)(url);
      },
      pageText: callbackPageText('匠心工业智能体平台', '匠心'),
      ...(sessionOptions.openAppUrl === undefined ? {} : { openAppUrl: sessionOptions.openAppUrl }),
      ...(sessionOptions.onOpenApp === undefined ? {} : { onOpenApp: sessionOptions.onOpenApp }),
      ...(sessionOptions.openGraceMs === undefined ? {} : { openGraceMs: sessionOptions.openGraceMs }),
      log: (line) => logs.push(line),
      ...(sessionOptions.now === undefined ? {} : { now: sessionOptions.now }),
      loginTimeoutMs: options.loginTimeoutMs ?? 5_000,
      timers: {
        set: (fn, ms) => {
          const timer = { fn, ms, cleared: false };
          timers.push(timer);
          return timer;
        },
        clear: (handle) => {
          if (handle !== undefined) /** @type {{ cleared: boolean }} */ (handle).cleared = true;
        },
      },
    });
    /** @type {import('../src/account/session').AccountView[]} */
    const changes = [];
    session.on('change', (view) => changes.push(view));
    /** 还没被取消的那个定时器。 */
    const pendingTimer = () => timers.filter((timer) => !timer.cleared).at(-1);
    /** 让到点的续期跑完。 */
    const fireRenewal = async () => {
      const timer = pendingTimer();
      assert.ok(timer !== undefined, '应当定了下一次续期');
      timer.cleared = true;
      timer.fn();
      await settle(session);
    };
    return { session, changes, timers, pendingTimer, fireRenewal };
  };

  /** 文件里现在存着的刷新令牌（解密后）；没有文件是 null。 */
  const storedToken = () => {
    if (!fs.existsSync(file)) return null;
    return cipher.decrypt(Buffer.from(JSON.parse(fs.readFileSync(file, 'utf8')).data, 'base64'));
  };

  /** 日志里（脱敏前后都算）不能出现任何发出去过的令牌和授权码。 */
  const assertNoSecretsInLogs = () => {
    const text = logs.join('\n');
    for (const secret of platform.record.secrets) assert.ok(!text.includes(secret), '日志里出现了令牌或授权码');
    for (const url of opened) assert.ok(!text.includes(new URL(url).search), '日志里出现了授权地址的查询串');
    assert.equal(redact(text), text);
  };

  const cleanup = async () => {
    await platform.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };

  return { platform, config, file, keychain, browser, logs, opened, createSession, storedToken, assertNoSecretsInLogs, cleanup };
}

/** 等状态机里在路上的事情落定（续期是定时器触发的，没有可以直接 await 的东西）。 */
async function settle(/** @type {AccountSession} */ session) {
  const deadline = Date.now() + 5_000;
  let last = '';
  let stable = 0;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 15));
    const now = JSON.stringify(session.view);
    stable = now === last ? stable + 1 : 0;
    last = now;
    if (stable >= 4) return;
  }
}

/** 回调地址里的端口。 */
const callbackPort = (/** @type {string} */ authorizeUrl) => Number(new URL(/** @type {string} */ (new URL(authorizeUrl).searchParams.get('redirect_uri'))).port);

test('正常登录：浏览器回到本机回调，换到令牌，看得到是谁、在哪个工作空间', async () => {
  const env = await setup();
  try {
    const { session, changes, pendingTimer } = env.createSession();
    assert.deepEqual(session.view, { configured: true, status: 'signedOut', name: null, workspace: null, persisted: false, reason: null });

    const view = await session.signIn();
    assert.deepEqual(view, { configured: true, status: 'signedIn', name: '测试成员', workspace: '示例工作空间', persisted: true, reason: null });
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedIn']);

    // 授权请求：公开客户端、授权码加 PKCE、回调在回环地址上；不带 resource，受众由平台按登记的给。
    assert.equal(env.platform.record.authorizeRequests.length, 1);
    const request = env.platform.record.authorizeRequests[0];
    assert.equal(request.response_type, 'code');
    assert.equal(request.client_id, 'jiangxin-desktop');
    assert.equal(request.scope, 'openid offline_access qian.api');
    assert.equal(request.resource, undefined);
    assert.equal(request.code_challenge_method, 'S256');
    assert.match(request.code_challenge, /^[A-Za-z0-9_-]{43}$/);
    assert.match(request.state, /^[A-Za-z0-9_-]{43}$/);
    assert.match(request.nonce, /^[A-Za-z0-9_-]{43}$/);
    assert.match(request.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/callback$/);

    // 换码：不带密钥，带 PKCE 的校验串。
    assert.equal(env.platform.record.tokenRequests.length, 1);
    const exchange = env.platform.record.tokenRequests[0];
    assert.equal(exchange.grant_type, 'authorization_code');
    assert.equal(exchange.client_id, 'jiangxin-desktop');
    assert.equal(exchange.client_secret, undefined);
    assert.equal(exchange.redirect_uri, request.redirect_uri);
    assert.match(exchange.code_verifier, /^[A-Za-z0-9_-]{43,128}$/);

    // 浏览器那一页：登录成功卡片。
    const page = await env.browser.visits[0];
    assert.ok(!('error' in page), JSON.stringify(page));
    assert.equal(page.status, 200);
    assert.match(page.text, /登录成功/);
    assert.match(page.text, /请返回 匠心 继续使用/);

    // 回调端口用完就关。
    assert.equal(await isListening(callbackPort(env.opened[0])), false);

    // 刷新令牌加密落盘；文件里没有任何明文的令牌。
    const raw = fs.readFileSync(env.file, 'utf8');
    for (const secret of env.platform.record.secrets) assert.ok(!raw.includes(secret));
    assert.ok(env.platform.record.secrets.has(/** @type {string} */ (env.storedToken())));

    // 给界面的信息里没有令牌。
    for (const secret of env.platform.record.secrets) assert.ok(!JSON.stringify(changes).includes(secret));

    // 定了续期：访问令牌到期前一分钟。
    const timer = pendingTimer();
    assert.ok(timer !== undefined);
    assert.ok(Math.abs(timer.ms - (900_000 - RENEW_AHEAD_MS)) < 5_000, String(timer.ms));

    // 已登录时再点登录：不再开浏览器。
    assert.deepEqual(await session.signIn(), view);
    assert.equal(env.opened.length, 1);

    env.assertNoSecretsInLogs();
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('正在登录时再点登录：还是同一次，不开第二个浏览器页', async () => {
  const env = await setup();
  try {
    const { session } = env.createSession();
    const [first, second] = await Promise.all([session.signIn(), session.signIn()]);
    assert.deepEqual(first, second);
    assert.equal(env.opened.length, 1);
    assert.equal(env.platform.record.tokenRequests.length, 1);
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('窗口里的登录层：这一次用传进来的打开方式，授权地址带 display=popup，其余流程照旧', async () => {
  const env = await setup();
  try {
    const { session, changes } = env.createSession();
    /** @type {Array<{ url: string, redirectUri: string, aborted: boolean }>} */
    const viewOpens = [];
    const view = await session.signIn({
      display: 'popup',
      open: (url, info) => {
        viewOpens.push({ url, redirectUri: info.redirectUri, aborted: info.signal.aborted });
        env.browser.open(url);
      },
    });
    assert.equal(view.status, 'signedIn');
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedIn']);
    // 系统浏览器没被叫；登录层拿到的是带 display=popup 的授权地址和这次的回调地址。
    assert.equal(env.opened.length, 0);
    assert.equal(viewOpens.length, 1);
    assert.equal(new URL(viewOpens[0].url).searchParams.get('display'), 'popup');
    assert.equal(new URL(viewOpens[0].url).searchParams.get('redirect_uri'), viewOpens[0].redirectUri);
    assert.equal(viewOpens[0].aborted, false);
    assert.equal(env.platform.record.authorizeRequests[0].display, 'popup');
    // 不给 open：还是系统浏览器，不带 display。
    await session.signOut();
    await session.signIn();
    assert.equal(env.opened.length, 1);
    assert.equal(new URL(env.opened[0]).searchParams.has('display'), false);
    env.assertNoSecretsInLogs();
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('打开授权地址的那一步出错：这次登录没成，回调端口关掉', async () => {
  const env = await setup();
  try {
    const { session, changes } = env.createSession();
    /** @type {string[]} */
    const urls = [];
    await assert.rejects(session.signIn({ open: (url) => { urls.push(url); throw new Error('视图打不开'); } }), { code: 'unavailable' });
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedOut']);
    assert.equal(await isListening(callbackPort(urls[0])), false);
  } finally {
    await env.cleanup();
  }
});

test('取消登录时，交给打开方式的 signal 跟着触发', async () => {
  const env = await setup();
  try {
    const { session } = env.createSession();
    /** @type {AbortSignal | undefined} */
    let signal;
    const pending = session.signIn({ open: (_url, info) => { signal = info.signal; } });
    await settle(session);
    assert.ok(signal !== undefined && !signal.aborted);
    session.cancelSignIn();
    await assert.rejects(pending, { code: 'cancelled' });
    assert.equal(signal.aborted, true);
    assert.equal(session.view.status, 'signedOut');
  } finally {
    await env.cleanup();
  }
});

test('已经登录时再调用登录（哪怕给了打开方式）：什么都不做，令牌不动；要换工作空间是先退出再登录', async () => {
  const env = await setup();
  try {
    const { session, changes } = env.createSession();
    const before = await session.signIn();
    const oldToken = env.storedToken();
    changes.length = 0;
    /** @type {string[]} */
    const urls = [];
    assert.deepEqual(await session.signIn({ display: 'popup', open: (url) => { urls.push(url); } }), before);
    assert.deepEqual(urls, []);
    assert.deepEqual(changes, []);
    assert.equal(env.storedToken(), oldToken);
    assert.deepEqual(env.platform.record.revoked, []);
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('平台只认登记的回环端口：按候选端口依次试，被占的跳过', async () => {
  const busy = await occupy();
  const spare = await freePort();
  const env = await setup({ platform: { loopbackPorts: [busy.port, spare] }, loopbackPorts: [busy.port, spare] });
  try {
    const { session } = env.createSession();
    const view = await session.signIn();
    assert.equal(view.status, 'signedIn');
    assert.equal(callbackPort(env.opened[0]), spare);
    assert.equal(await isListening(spare), false);
    session.dispose();
  } finally {
    await busy.release();
    await env.cleanup();
  }
});

test('候选端口都被占：报 no_port，不开浏览器', async () => {
  const busy = await occupy();
  const env = await setup({ loopbackPorts: [busy.port] });
  try {
    const { session, changes } = env.createSession();
    await assert.rejects(session.signIn(), { code: 'no_port' });
    assert.equal(env.opened.length, 0);
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedOut']);
  } finally {
    await busy.release();
    await env.cleanup();
  }
});

test('state 不符：这个回调不认，登录不会完成', async () => {
  const env = await setup({ loginTimeoutMs: 400 });
  try {
    env.platform.behavior.callbackState = 'someone-elses-state';
    const { session } = env.createSession();
    await assert.rejects(session.signIn(), { code: 'timeout' });
    const page = await env.browser.visits[0];
    assert.ok(!('error' in page), JSON.stringify(page));
    assert.equal(page.status, 400);
    assert.match(page.text, /这个登录请求已失效/);
    // 没拿授权码去换令牌。
    assert.equal(env.platform.record.tokenRequests.length, 0);
    assert.equal(session.view.status, 'signedOut');
    assert.equal(env.storedToken(), null);
    assert.equal(await isListening(callbackPort(env.opened[0])), false);
    env.assertNoSecretsInLogs();
  } finally {
    await env.cleanup();
  }
});

test('iss 不符：回调不是配置的发行方给的，拒收，不换令牌', async () => {
  const env = await setup();
  try {
    const { session } = env.createSession();

    env.platform.behavior.callbackIssuer = 'https://id.attacker.example/';
    await assert.rejects(session.signIn(), { code: 'issuer_mismatch' });
    const page = await env.browser.visits[0];
    assert.ok(!('error' in page), JSON.stringify(page));
    assert.equal(page.status, 400);
    assert.match(page.text, /登录没有成功/);
    assert.equal(env.platform.record.tokenRequests.length, 0);
    assert.equal(await isListening(callbackPort(env.opened[0])), false);

    // 发现文档说回调会带 iss，结果没带：一样拒收。
    env.platform.behavior.callbackIssuer = null;
    await assert.rejects(session.signIn(), { code: 'issuer_mismatch' });
    assert.equal(env.platform.record.tokenRequests.length, 0);

    assert.equal(session.view.status, 'signedOut');
    assert.equal(env.storedToken(), null);
    env.assertNoSecretsInLogs();
  } finally {
    await env.cleanup();
  }
});

test('iss 不符：发现文档或身份令牌里的发行方不对，都不算登录成功', async () => {
  const env = await setup();
  try {
    env.platform.behavior.discoveryIssuer = 'https://id.attacker.example/';
    const first = env.createSession();
    await assert.rejects(first.session.signIn(), { code: 'issuer_mismatch' });
    assert.equal(env.opened.length, 0); // 发现文档就不对，浏览器都不开

    env.platform.behavior.discoveryIssuer = undefined;
    env.platform.behavior.idTokenIssuer = 'https://id.attacker.example/';
    const second = env.createSession();
    await assert.rejects(second.session.signIn(), { code: 'issuer_mismatch' });
    const page = await env.browser.visits[0];
    assert.ok(!('error' in page), JSON.stringify(page));
    assert.equal(page.status, 400);
    assert.equal(second.session.view.status, 'signedOut');
    assert.equal(env.storedToken(), null);
    // 换回来的那组令牌不用了，刷新令牌让平台作废。
    await settle(second.session);
    assert.equal(env.platform.record.revoked.length, 1);
    assert.equal(env.platform.liveSessions(), 0);
  } finally {
    await env.cleanup();
  }
});

test('浏览器的确认页上点了拒绝，或者平台回了别的错误', async () => {
  const env = await setup();
  try {
    const { session } = env.createSession();
    env.platform.behavior.authorizeError = 'access_denied';
    await assert.rejects(session.signIn(), { code: 'denied' });
    // 人在浏览器的确认页上点了「拒绝」：浏览器里那一页说「已拒绝这次登录」，不说成出了错；本机的回调端口已经关掉。
    const denied = await env.browser.visits[0];
    assert.ok(!('error' in denied), JSON.stringify(denied));
    assert.equal(denied.status, 400);
    assert.match(denied.text, /已拒绝这次登录/);
    assert.doesNotMatch(denied.text, /登录没有成功/);
    await assert.rejects(fetch(denied.location), /fetch failed/);
    env.platform.behavior.authorizeError = 'invalid_scope';
    await assert.rejects(session.signIn(), { code: 'rejected', detail: 'invalid_scope' });
    const rejected = await env.browser.visits[1];
    assert.ok(!('error' in rejected), JSON.stringify(rejected));
    assert.match(rejected.text, /登录没有成功/);
    assert.equal(env.platform.record.tokenRequests.length, 0);
    assert.equal(session.view.status, 'signedOut');
  } finally {
    await env.cleanup();
  }
});

test('超时：浏览器一直没回来，收场并关掉端口', async () => {
  let browserWorks = false;
  /** @type {Awaited<ReturnType<typeof setup>>} */
  const env = await setup({ loginTimeoutMs: 120, openBrowser: (url) => { if (browserWorks) env.browser.open(url); } });
  try {
    const { session, changes } = env.createSession();
    await assert.rejects(session.signIn(), { code: 'timeout' });
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedOut']);
    assert.equal(await isListening(callbackPort(env.opened[0])), false);
    // 收场以后还能再登录。
    browserWorks = true;
    assert.equal((await session.signIn()).status, 'signedIn');
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('用户取消：马上收场并关掉端口', async () => {
  const env = await setup({ openBrowser: () => {} });
  try {
    const { session, changes } = env.createSession();
    const pending = session.signIn();
    while (env.opened.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(await isListening(callbackPort(env.opened[0])), true);
    session.cancelSignIn();
    await assert.rejects(pending, { code: 'cancelled' });
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedOut']);
    assert.equal(await isListening(callbackPort(env.opened[0])), false);
    session.cancelSignIn(); // 没在登录时取消，什么都不做
  } finally {
    await env.cleanup();
  }
});

test('浏览器打不开：收场并关掉端口', async () => {
  const env = await setup({ openBrowser: () => { throw new Error('没有浏览器'); } });
  try {
    const { session } = env.createSession();
    await assert.rejects(session.signIn(), { code: 'unavailable' });
    assert.equal(session.view.status, 'signedOut');
    assert.equal(await isListening(callbackPort(env.opened[0])), false);
  } finally {
    await env.cleanup();
  }
});

test('续期：到点换一组新的，刷新令牌轮换后写回', async () => {
  const env = await setup();
  try {
    const { session, changes, fireRenewal, pendingTimer } = env.createSession();
    await session.signIn();
    const first = env.storedToken();

    await fireRenewal();
    const second = env.storedToken();
    assert.notEqual(second, first);
    assert.equal(env.platform.record.tokenRequests.at(-1)?.grant_type, 'refresh_token');
    assert.equal(env.platform.record.tokenRequests.at(-1)?.refresh_token, first);
    assert.equal(env.platform.record.tokenRequests.at(-1)?.client_secret, undefined);
    assert.equal(session.view.status, 'signedIn');
    // 展示的信息没变就不打扰界面。
    assert.deepEqual(changes.map((change) => change.status), ['signingIn', 'signedIn']);
    assert.ok(pendingTimer() !== undefined);

    await fireRenewal();
    assert.equal(env.platform.record.tokenRequests.at(-1)?.refresh_token, second);
    assert.notEqual(env.storedToken(), second);
    assert.equal(env.platform.record.familiesRevokedForReuse, 0);
    assert.equal(env.platform.liveSessions(), 1);
    env.assertNoSecretsInLogs();
    session.dispose();
    assert.equal(pendingTimer(), undefined);
  } finally {
    await env.cleanup();
  }
});

test('续期：同一时刻只发一个请求，旧的刷新令牌不会被用两次', async () => {
  const env = await setup();
  try {
    const { session, timers } = env.createSession();
    await session.signIn();
    env.platform.behavior.tokenDelayMs = 60;
    const before = env.platform.record.tokenRequests.length;
    // 两个定时器几乎同时到点（比如电脑睡醒）。
    const renew = /** @type {{ fn: () => void }} */ (timers.at(-1)).fn;
    renew();
    renew();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await settle(session);
    assert.equal(env.platform.record.tokenRequests.length - before, 1);
    assert.equal(env.platform.record.maxConcurrentTokenRequests, 1);
    assert.equal(env.platform.record.familiesRevokedForReuse, 0);
    assert.equal(session.view.status, 'signedIn');
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('重启：本机存着刷新令牌就静默换一次，不用再开浏览器', async () => {
  const env = await setup();
  try {
    const first = env.createSession();
    await first.session.signIn();
    await first.fireRenewal(); // 轮换过一次再重启，存着的得是最新的那个
    first.session.dispose();
    const stored = env.storedToken();

    const second = env.createSession();
    const view = await second.session.restore();
    assert.deepEqual(view, { configured: true, status: 'signedIn', name: '测试成员', workspace: '示例工作空间', persisted: true, reason: null });
    assert.equal(env.opened.length, 1);
    assert.equal(env.platform.record.tokenRequests.at(-1)?.refresh_token, stored);
    assert.notEqual(env.storedToken(), stored);
    assert.ok(second.pendingTimer() !== undefined);
    assert.equal(env.platform.record.familiesRevokedForReuse, 0);
    second.session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('重启：没登录过的人启动，不联网、不碰钥匙串', async () => {
  const env = await setup();
  try {
    const { session, changes } = env.createSession();
    const view = await session.restore();
    assert.equal(view.status, 'signedOut');
    assert.equal(view.reason, null);
    assert.deepEqual(changes, []);
    assert.equal(env.platform.record.tokenRequests.length, 0);
    assert.equal(env.keychain.availableCalls, 0);
  } finally {
    await env.cleanup();
  }
});

test('续期失败后清空：账号停用，本机的令牌清掉，回到未登录', async () => {
  const env = await setup();
  try {
    const { session, changes, fireRenewal, pendingTimer } = env.createSession();
    await session.signIn();
    env.platform.behavior.accountDisabled = true;
    await fireRenewal();
    assert.deepEqual(session.view, { configured: true, status: 'signedOut', name: null, workspace: null, persisted: false, reason: 'expired' });
    assert.equal(changes.at(-1)?.status, 'signedOut');
    assert.equal(fs.existsSync(env.file), false);
    assert.equal(pendingTimer(), undefined); // 不再续期
    env.assertNoSecretsInLogs();
  } finally {
    await env.cleanup();
  }
});

test('启动时换令牌被拒绝（过期、被吊销、账号停用）：清掉，回到未登录', async () => {
  const env = await setup();
  try {
    const first = env.createSession();
    await first.session.signIn();
    first.session.dispose();
    env.platform.behavior.accountDisabled = true;

    const second = env.createSession();
    const view = await second.session.restore();
    assert.equal(view.status, 'signedOut');
    assert.equal(view.reason, 'expired');
    assert.equal(fs.existsSync(env.file), false);
    assert.equal(second.pendingTimer(), undefined);
  } finally {
    await env.cleanup();
  }
});

test('平台一时连不上：不清本机的令牌；运行中过一会儿再试，启动时先当没登录', async () => {
  const env = await setup();
  try {
    const first = env.createSession();
    await first.session.signIn();
    const stored = env.storedToken();

    // 运行中续期遇到 503：还是已登录，令牌留着，30 秒后再试，再不成就翻倍。
    env.platform.behavior.tokenStatus = 503;
    await first.fireRenewal();
    assert.equal(first.session.view.status, 'signedIn');
    assert.equal(env.storedToken(), stored);
    assert.equal(first.pendingTimer()?.ms, RETRY_BASE_MS);
    await first.fireRenewal();
    assert.equal(first.pendingTimer()?.ms, RETRY_BASE_MS * 2);
    // 平台好了：续上，回到正常的节奏。
    env.platform.behavior.tokenStatus = undefined;
    await first.fireRenewal();
    assert.equal(first.session.view.status, 'signedIn');
    assert.ok((first.pendingTimer()?.ms ?? 0) > MIN_RENEW_DELAY_MS);
    first.session.dispose();
    const rotated = env.storedToken();
    assert.notEqual(rotated, stored);

    // 启动时遇到 503：没法确认，先当没登录，文件不动。
    env.platform.behavior.tokenStatus = 503;
    const second = env.createSession();
    const view = await second.session.restore();
    assert.equal(view.status, 'signedOut');
    assert.equal(view.reason, 'offline');
    assert.equal(env.storedToken(), rotated);

    // 这时点「登录」：平台好了就直接用存着的令牌，不开浏览器。
    env.platform.behavior.tokenStatus = undefined;
    const opened = env.opened.length;
    assert.equal((await second.session.signIn()).status, 'signedIn');
    assert.equal(env.opened.length, opened);
    assert.equal(env.platform.record.familiesRevokedForReuse, 0);
    second.session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('退出登录：本机清掉，平台吊销刷新令牌', async () => {
  const env = await setup();
  try {
    const { session, changes, fireRenewal, pendingTimer } = env.createSession();
    await session.signIn();
    await fireRenewal();
    const latest = env.storedToken();

    assert.deepEqual(await session.signOut(), { revoked: true });
    assert.deepEqual(session.view, { configured: true, status: 'signedOut', name: null, workspace: null, persisted: false, reason: null });
    assert.equal(changes.at(-1)?.status, 'signedOut');
    assert.equal(fs.existsSync(env.file), false);
    assert.equal(pendingTimer(), undefined);
    // 吊销的是最新的那个刷新令牌。
    assert.deepEqual(env.platform.record.revoked, [latest]);
    assert.equal(env.platform.liveSessions(), 0);

    // 重启后还是没登录。
    const again = env.createSession();
    assert.equal((await again.session.restore()).status, 'signedOut');
    env.assertNoSecretsInLogs();
  } finally {
    await env.cleanup();
  }
});

test('退出登录：平台一侧吊销不了，本机照样清掉', async () => {
  const env = await setup();
  try {
    const first = env.createSession();
    await first.session.signIn();
    env.platform.behavior.noRevocation = true;
    // 发现文档是登录时读的，已经记着吊销端点；这里让它答 404。
    assert.deepEqual(await first.session.signOut(), { revoked: false });
    assert.equal(first.session.view.status, 'signedOut');
    assert.equal(fs.existsSync(env.file), false);

    // 平台压根没有吊销端点。
    const second = env.createSession();
    await second.session.signIn();
    assert.deepEqual(await second.session.signOut(), { revoked: false });
    assert.equal(fs.existsSync(env.file), false);
  } finally {
    await env.cleanup();
  }
});

test('退出登录：正在登录时退出，登录跟着取消；没登录时退出，把存着没确认的令牌也清掉', async () => {
  const env = await setup({ openBrowser: () => {} });
  try {
    const { session } = env.createSession();
    const pending = session.signIn();
    pending.catch(() => {});
    while (env.opened.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(await session.signOut(), { revoked: false });
    await assert.rejects(pending, { code: 'cancelled' });
    assert.equal(session.view.status, 'signedOut');
    assert.equal(await isListening(callbackPort(env.opened[0])), false);
  } finally {
    await env.cleanup();
  }

  const other = await setup();
  try {
    const first = other.createSession();
    await first.session.signIn();
    first.session.dispose();
    other.platform.behavior.tokenStatus = 503;
    const second = other.createSession();
    assert.equal((await second.session.restore()).reason, 'offline');
    other.platform.behavior.tokenStatus = undefined;
    assert.deepEqual(await second.session.signOut(), { revoked: true });
    assert.equal(fs.existsSync(other.file), false);
    assert.equal(other.platform.liveSessions(), 0);
  } finally {
    await other.cleanup();
  }
});

test('系统钥匙串用不了：不落盘，只在这次运行里记着，并且说明', async () => {
  const env = await setup({ keychain: false });
  try {
    const { session, fireRenewal } = env.createSession();
    const view = await session.signIn();
    assert.equal(view.status, 'signedIn');
    assert.equal(view.persisted, false);
    assert.equal(fs.existsSync(env.file), false);
    assert.ok(env.logs.some((line) => line.includes('只保留到退出应用')));
    // 运行中照样能续期。
    await fireRenewal();
    assert.equal(session.view.status, 'signedIn');
    assert.equal(fs.existsSync(env.file), false);
    session.dispose();
    // 重启就要重新登录。
    assert.equal((await env.createSession().session.restore()).status, 'signedOut');
  } finally {
    await env.cleanup();
  }
});

test('工作空间的名字取不到：照样算登录成功，只是不显示', async () => {
  const env = await setup();
  try {
    env.platform.behavior.catalogStatus = 403;
    const { session, changes, fireRenewal } = env.createSession();
    const view = await session.signIn();
    assert.deepEqual(view, { configured: true, status: 'signedIn', name: '测试成员', workspace: null, persisted: true, reason: null });
    // 下次续期时再问一次；问到了就补上。
    env.platform.behavior.catalogStatus = 200;
    await fireRenewal();
    assert.equal(session.view.workspace, '示例工作空间');
    assert.equal(changes.at(-1)?.workspace, '示例工作空间');
    session.dispose();
  } finally {
    await env.cleanup();
  }

  // 没有工作空间的身份（平台一侧的账号）。
  const platformUser = await setup({ platform: { user: { sub: '9a9a9a9a-1111-4222-8333-444455556666', name: '平台运营', tenantId: null, tenantName: null } } });
  try {
    const { session } = platformUser.createSession();
    const view = await session.signIn();
    assert.equal(view.name, '平台运营');
    assert.equal(view.workspace, null);
    // 没有工作空间就不去问外壳目录，也不去问只认 Cookie 的聚合接口。
    assert.equal(platformUser.platform.record.catalogRequests, 0);
    assert.equal(platformUser.platform.record.bootstrapRequests, 0);
    session.dispose();
  } finally {
    await platformUser.cleanup();
  }
});

test('没有配置平台地址：没有登录这回事', async () => {
  const { cipher } = fakeCipher();
  const session = new AccountSession({
    config: null,
    store: createTokenStore({ file: path.join(os.tmpdir(), 'jx-account-unused', 'session.json'), cipher }),
    fetch: () => { throw new Error('不该联网'); },
    openBrowser: () => { throw new Error('不该开浏览器'); },
    pageText: callbackPageText('匠心工业智能体平台'),
  });
  assert.deepEqual(session.view, { configured: false, status: 'unconfigured', name: null, workspace: null, persisted: false, reason: null });
  assert.equal((await session.restore()).status, 'unconfigured');
  await assert.rejects(session.signIn(), { code: 'not_configured' });
  assert.deepEqual(await session.signOut(), { revoked: false });
  session.dispose();
});

test('给模型中转的访问令牌：没登录、没配置平台地址都是 null，不联网', async () => {
  const env = await setup();
  try {
    const { session } = env.createSession();
    assert.equal(await session.accessTokenForBroker(), null);
    assert.equal(await session.accessTokenForBroker({ rejected: 'at-whatever' }), null);
    assert.equal(env.platform.record.tokenRequests.length, 0);
  } finally {
    await env.cleanup();
  }

  const { cipher } = fakeCipher();
  const unconfigured = new AccountSession({
    config: null,
    store: createTokenStore({ file: path.join(os.tmpdir(), 'jx-account-unused', 'session.json'), cipher }),
    fetch: () => { throw new Error('不该联网'); },
    openBrowser: () => { throw new Error('不该开浏览器'); },
    pageText: callbackPageText('匠心工业智能体平台'),
  });
  assert.equal(await unconfigured.accessTokenForBroker(), null);
});

test('给模型中转的访问令牌：还新鲜就直接给，不续期；被平台拒了就续期一次换新的', async () => {
  const env = await setup();
  try {
    const { session, pendingTimer } = env.createSession();
    await session.signIn();
    const requests = env.platform.record.tokenRequests.length;

    const first = await session.accessTokenForBroker();
    assert.ok(typeof first === 'string' && first.startsWith('at-') && env.platform.record.secrets.has(first), '给的是平台发的访问令牌');
    assert.equal(await session.accessTokenForBroker(), first);
    assert.equal(env.platform.record.tokenRequests.length, requests, '还新鲜：不续期');

    // 中转说这个被平台拒了：续期一次，给新的；刷新令牌照样轮换写回。
    const stored = env.storedToken();
    const second = await session.accessTokenForBroker({ rejected: first });
    assert.ok(typeof second === 'string' && second !== first);
    assert.equal(env.platform.record.tokenRequests.length, requests + 1);
    assert.equal(env.platform.record.tokenRequests.at(-1)?.grant_type, 'refresh_token');
    assert.notEqual(env.storedToken(), stored);
    // 到点续期按新令牌的到期时间重新定。
    assert.ok(Math.abs((pendingTimer()?.ms ?? 0) - (900_000 - RENEW_AHEAD_MS)) < 5_000);

    // 别的请求也拿着旧的来说被拒：已经换过了，直接给现在的，不再续期。
    assert.equal(await session.accessTokenForBroker({ rejected: first }), second);
    assert.equal(env.platform.record.tokenRequests.length, requests + 1);
    assert.equal(env.platform.record.familiesRevokedForReuse, 0);
    assert.equal(session.view.status, 'signedIn');
    env.assertNoSecretsInLogs();
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('给模型中转的访问令牌：快到期时先续期；同时来几个只续期一次', async () => {
  // 平台发的访问令牌只有 45 秒，一拿到就在「到期前一分钟」之内。
  const env = await setup({ platform: { accessTokenSeconds: 45 } });
  try {
    const { session } = env.createSession();
    await session.signIn();
    const before = env.platform.record.tokenRequests.length;
    env.platform.behavior.tokenDelayMs = 60;
    const tokens = await Promise.all([session.accessTokenForBroker(), session.accessTokenForBroker(), session.accessTokenForBroker()]);
    assert.equal(env.platform.record.tokenRequests.length - before, 1, '三个调用合用一次续期');
    assert.equal(env.platform.record.maxConcurrentTokenRequests, 1);
    assert.equal(new Set(tokens).size, 1);
    assert.ok(typeof tokens[0] === 'string' && tokens[0].startsWith('at-'));
    assert.equal(env.platform.record.familiesRevokedForReuse, 0);
    assert.equal(session.view.status, 'signedIn');
    env.assertNoSecretsInLogs();
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('给模型中转的访问令牌：续期被平台拒绝就回到未登录；一时连不上时只给还没过期、没被拒的那个', async () => {
  const env = await setup({ platform: { accessTokenSeconds: 45 } });
  try {
    const { session, changes } = env.createSession();
    await session.signIn();
    const current = await session.accessTokenForBroker(); // 快到期：续期一次，拿到新的
    assert.ok(typeof current === 'string');

    // 平台一时连不上：手里的还没过期、也不是被拒的那个，照给；被拒的那个不再给，抛错。
    env.platform.behavior.tokenStatus = 503;
    assert.equal(await session.accessTokenForBroker(), current);
    await assert.rejects(session.accessTokenForBroker({ rejected: current }), { code: 'unavailable' });
    assert.equal(session.view.status, 'signedIn', '连不上不算登录失效');
    assert.ok(env.storedToken() !== null);

    // 账号停用：续期被拒，清掉、回到未登录，给 null。
    env.platform.behavior.tokenStatus = undefined;
    env.platform.behavior.accountDisabled = true;
    assert.equal(await session.accessTokenForBroker({ rejected: current }), null);
    assert.deepEqual(session.view, { configured: true, status: 'signedOut', name: null, workspace: null, persisted: false, reason: 'expired' });
    assert.equal(changes.at(-1)?.status, 'signedOut');
    assert.equal(fs.existsSync(env.file), false);
    assert.equal(await session.accessTokenForBroker(), null);
    env.assertNoSecretsInLogs();
  } finally {
    await env.cleanup();
  }
});

test('开发期登录成功页：点击本机 /open 唤起客户端，退出登录或 dispose 时关闭宽限端口', async () => {
  const env = await setup();
  try {
    let opened = 0;
    const { session } = env.createSession({ onOpenApp: () => { opened += 1; }, openGraceMs: 60_000 });
    await session.signIn();
    const port = callbackPort(env.opened[0]);
    const page = await env.browser.visits[0];
    assert.ok(!('error' in page));
    const match = page.text.match(/href="(\/open\?token=[A-Za-z0-9_-]+)"/);
    assert.ok(match, '开发期成功页应提供 /open 唤起链接');
    const res = await fetch(`http://127.0.0.1:${String(port)}${match[1]}`, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
    assert.equal(res.status, 204);
    assert.equal(opened, 1);
    assert.equal(await isListening(port), true);
    await session.signOut();
    assert.equal(await isListening(port), false);
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('登录状态机并发边界：change 监听里同步取消或重入不发二次登录、不开浏览器', async () => {
  const env = await setup();
  try {
    const { session } = env.createSession();
    /** @type {Promise<unknown> | undefined} */
    let reentrant;
    let firstPromise;
    session.once('change', (view) => {
      if (view.status === 'signingIn') {
        reentrant = session.signIn();
        session.cancelSignIn();
      }
    });
    firstPromise = session.signIn();
    assert.equal(reentrant, firstPromise, '同步重入应返回同一次 signIn 的 Promise');
    await assert.rejects(firstPromise, { code: 'cancelled' });
    assert.equal(env.opened.length, 0, '同步取消后不应打开浏览器');
    assert.equal(session.view.status, 'signedOut');
    session.dispose();
  } finally {
    await env.cleanup();
  }
});

test('登录状态机销毁边界：获取工作空间期间 dispose 立即关闭开发期 /open 端口且不重设续期定时器', async () => {
  const env = await setup();
  try {
    /** @type {() => void} */
    let releaseWorkspace = () => {};
    let workspaceStarted = false;
    const baseFetch = globalThis.fetch;
    const slowWorkspaceFetch = /** @type {typeof fetch} */ (async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/api/capabilities/shell')) {
        workspaceStarted = true;
        await new Promise((resolve) => {
          releaseWorkspace = () => resolve(undefined);
          init?.signal?.addEventListener('abort', () => resolve(undefined), { once: true });
        });
        if (init?.signal?.aborted) throw new Error('aborted');
      }
      return baseFetch(input, init);
    });
    const { session, pendingTimer } = env.createSession({ fetch: slowWorkspaceFetch, onOpenApp: () => {}, openGraceMs: 60_000 });
    const signing = session.signIn();
    while (!workspaceStarted) await new Promise((resolve) => setTimeout(resolve, 10));
    const port = callbackPort(env.opened[0]);
    session.dispose();
    releaseWorkspace();
    await signing.catch(() => {});
    assert.equal(await isListening(port), false, 'dispose 后开发期 /open 端口必须已关闭');
    assert.equal(pendingTimer(), undefined, 'dispose 后不得重新设置续期定时器');
  } finally {
    await env.cleanup();
  }
});

test('退出登录：onLocalSignedOut 在本机清完后立即触发，不等远端吊销耗时', async () => {
  const env = await setup();
  try {
    let releaseRevoke = () => {};
    const baseFetch = globalThis.fetch;
    const slowRevokeFetch = /** @type {typeof fetch} */ (async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/connect/revocation')) {
        await new Promise((resolve) => { releaseRevoke = () => resolve(undefined); });
      }
      return baseFetch(input, init);
    });
    const { session } = env.createSession({ fetch: slowRevokeFetch });
    await session.signIn();
    let localCleared = false;
    let revokeDone = false;
    const signOutPromise = session.signOut({ onLocalSignedOut: () => { localCleared = true; } }).then((res) => {
      revokeDone = true;
      return res;
    });
    while (!localCleared) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(session.view.status, 'signedOut');
    assert.equal(revokeDone, false, '本机清完时远端吊销尚未结束');
    releaseRevoke();
    const res = await signOutPromise;
    assert.equal(res.revoked, true);
    session.dispose();
  } finally {
    await env.cleanup();
  }
});
