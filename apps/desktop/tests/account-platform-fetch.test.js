'use strict';

/**
 * 发往平台的请求：只含 ASCII 的 User-Agent、独立会话、不带 Cookie 不用缓存。不启动 Electron，不联网。
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { PRODUCT_NAME } = require('../src/config');
const {
  PLATFORM_PARTITION, USER_AGENT_PRODUCT, createPlatformFetch, platformUserAgent, userAgentVersion,
} = require('../src/account/platform-fetch');

/** 可见的 ASCII 字符和空格，不含控制字符：平台网关转发时收得下的请求头值。 */
const ASCII_HEADER_VALUE = /^[\x20-\x7e]+$/;

/** 假会话：记下 setUserAgent 和 fetch 的调用，fetch 答一个空的 200。 */
function fakeSession() {
  /** @type {Array<{ kind: 'setUserAgent', userAgent: string } | { kind: 'fetch', input: unknown, init: RequestInit }>} */
  const calls = [];
  return {
    calls,
    /** @param {string} userAgent */
    setUserAgent(userAgent) {
      calls.push({ kind: 'setUserAgent', userAgent });
    },
    /** @type {typeof fetch} */
    async fetch(input, init) {
      calls.push({ kind: 'fetch', input, init: /** @type {RequestInit} */ (init) });
      return new Response(null, { status: 200 });
    },
  };
}

/** @param {ReturnType<typeof fakeSession>} ses */
const fetchCalls = (ses) => /** @type {Array<{ kind: 'fetch', input: unknown, init: RequestInit }>} */ (ses.calls.filter((call) => call.kind === 'fetch'));

test('User-Agent：产品标识、应用版本号、Electron 版本号，只含 ASCII', () => {
  const ua = platformUserAgent({ appVersion: '2026.12.3', electronVersion: '44.11.5' });
  assert.equal(ua, 'JiangxinDesktop/2026.12.3 Electron/44.11.5');
  assert.match(ua, ASCII_HEADER_VALUE);
  assert.equal(USER_AGENT_PRODUCT, 'JiangxinDesktop');

  // 补丁版、测试版和没注入版本号的本机构建（包自己的 0.0.0）都原样带上。
  assert.equal(platformUserAgent({ appVersion: '2026.12.3-1', electronVersion: '44.11.5' }), 'JiangxinDesktop/2026.12.3-1 Electron/44.11.5');
  assert.equal(platformUserAgent({ appVersion: '2026.12.3-beta.2', electronVersion: '44.11.5' }), 'JiangxinDesktop/2026.12.3-beta.2 Electron/44.11.5');
  assert.equal(platformUserAgent({ appVersion: '0.0.0', electronVersion: '44.11.5' }), 'JiangxinDesktop/0.0.0 Electron/44.11.5');
});

test('User-Agent：里面没有中文的产品名，产品名本身确实不是 ASCII', () => {
  // 这条守的就是出事的原因：Electron 缺省的 User-Agent 带应用名，应用名是中文的产品名。
  assert.doesNotMatch(PRODUCT_NAME, ASCII_HEADER_VALUE);
  const ua = platformUserAgent({ appVersion: '2026.12.3', electronVersion: '44.11.5' });
  assert.equal(ua.includes(PRODUCT_NAME), false);
});

test('User-Agent：版本号里 token 以外的字符一律去掉，去完是空的写 0', () => {
  assert.equal(userAgentVersion('2026.12.3'), '2026.12.3');
  assert.equal(userAgentVersion('2026.12.3 测试'), '2026.12.3');
  assert.equal(userAgentVersion('本地开发'), '0');
  assert.equal(userAgentVersion('1.2\r\nX-Injected: 1'), '1.2X-Injected1');
  assert.equal(userAgentVersion('(1/2;3)'), '123');
  assert.equal(userAgentVersion(''), '0');
  assert.equal(userAgentVersion(undefined), '0');
  assert.equal(userAgentVersion(null), '0');
  assert.equal(userAgentVersion(44), '0', '不是字符串的不认');

  // 不管给的是什么，拼出来的都只有 ASCII、只有一个空格分开两段。
  for (const [appVersion, electronVersion] of [['匠心', '四十四'], ['', undefined], ['2026.12.3\t', ' 44.11.5 '], ['a/b c', 'd\ne']]) {
    const ua = platformUserAgent({ appVersion, electronVersion });
    assert.match(ua, ASCII_HEADER_VALUE, ua);
    assert.match(ua, /^JiangxinDesktop\/\S+ Electron\/\S+$/, ua);
  }
  assert.equal(platformUserAgent({ appVersion: '匠心', electronVersion: undefined }), 'JiangxinDesktop/0 Electron/0');
});

test('平台的 fetch：第一次发请求时才取会话、换会话的 User-Agent，只做一次', async () => {
  const ses = fakeSession();
  let sessions = 0;
  let agents = 0;
  const platformFetch = createPlatformFetch({
    session: () => {
      sessions += 1;
      return ses;
    },
    userAgent: () => {
      agents += 1;
      return 'JiangxinDesktop/2026.12.3 Electron/44.11.5';
    },
  });
  // 建的时候什么都不碰（那时 Electron 可能还没就绪）。
  assert.equal(sessions, 0);
  assert.equal(agents, 0);

  await platformFetch('https://platform.example.com/api/models/available');
  await platformFetch('https://platform.example.com/api/capabilities/shell');
  assert.equal(sessions, 1);
  assert.equal(agents, 1);
  assert.deepEqual(ses.calls.map((call) => call.kind), ['setUserAgent', 'fetch', 'fetch'], '先换会话的 User-Agent，再发请求');
  assert.equal(/** @type {{ userAgent: string }} */ (ses.calls[0]).userAgent, 'JiangxinDesktop/2026.12.3 Electron/44.11.5');
  assert.equal(PLATFORM_PARTITION, 'jx-platform');
});

test('平台的 fetch：每个请求都显式带上 User-Agent，调用的一方给的换掉，别的请求头照留', async () => {
  const ses = fakeSession();
  const ua = platformUserAgent({ appVersion: '2026.12.3', electronVersion: '44.11.5' });
  const platformFetch = createPlatformFetch({ session: () => ses, userAgent: () => ua });

  // 三种写法的请求头：普通对象、Headers、键值对的数组。
  // （调用的一方给不了中文的请求头：Headers 只收单字节的值，会直接抛错。出事的那个中文 User-Agent 是 Chromium 自己加的。）
  await platformFetch('https://platform.example.com/api/models/available', {
    headers: { Authorization: 'Bearer a.b.c', Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Electron/44.11.5' },
  });
  await platformFetch('https://id.example.com/connect/token', {
    method: 'POST',
    headers: new Headers({ 'Content-Type': 'application/x-www-form-urlencoded', 'user-agent': 'OpenAI/JS 9.9.9' }),
    body: 'grant_type=refresh_token',
  });
  await platformFetch(new URL('https://platform.example.com/api/capabilities/shell'), { headers: [['Accept', 'application/json']] });
  await platformFetch('https://id.example.com/.well-known/openid-configuration');

  const calls = fetchCalls(ses);
  assert.equal(calls.length, 4);
  for (const { init } of calls) {
    const headers = /** @type {Headers} */ (init.headers);
    assert.ok(headers instanceof Headers);
    assert.equal(headers.get('user-agent'), ua);
    for (const [name, value] of headers) assert.match(value, ASCII_HEADER_VALUE, `${name} 只含 ASCII`);
  }
  const first = /** @type {Headers} */ (calls[0].init.headers);
  assert.equal(first.get('authorization'), 'Bearer a.b.c');
  assert.equal(first.get('accept'), 'application/json');
  const second = /** @type {Headers} */ (calls[1].init.headers);
  assert.equal(second.get('content-type'), 'application/x-www-form-urlencoded');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.body, 'grant_type=refresh_token');
  assert.equal(/** @type {Headers} */ (calls[2].init.headers).get('accept'), 'application/json');
  assert.deepEqual([.../** @type {Headers} */ (calls[3].init.headers).keys()], ['user-agent'], '没给请求头的只多一个 User-Agent');
});

test('平台的 fetch：传 Request 又没另给请求头时，保留它自己的请求头', async () => {
  const ses = fakeSession();
  const platformFetch = createPlatformFetch({ session: () => ses, userAgent: () => 'JiangxinDesktop/0.0.0 Electron/44.11.5' });
  const request = new Request('https://platform.example.com/api/models/available', { headers: { Authorization: 'Bearer a.b.c', 'User-Agent': 'Mozilla/5.0' } });

  await platformFetch(request);
  const [{ input, init }] = fetchCalls(ses);
  assert.equal(input, request, '地址或 Request 原样交给会话');
  const headers = /** @type {Headers} */ (init.headers);
  assert.equal(headers.get('authorization'), 'Bearer a.b.c');
  assert.equal(headers.get('user-agent'), 'JiangxinDesktop/0.0.0 Electron/44.11.5');
});

test('平台的 fetch：不带 Cookie、不用缓存，调用的一方改不了；别的选项照传', async () => {
  const ses = fakeSession();
  const platformFetch = createPlatformFetch({ session: () => ses, userAgent: () => 'JiangxinDesktop/0.0.0 Electron/44.11.5' });
  const signal = new AbortController().signal;

  const response = await platformFetch('https://platform.example.com/api/chat', {
    method: 'POST',
    body: '{}',
    redirect: 'manual',
    signal,
    credentials: 'include',
    cache: 'force-cache',
  });
  assert.equal(response.status, 200, '会话的答复原样交回');
  const [{ input, init }] = fetchCalls(ses);
  assert.equal(input, 'https://platform.example.com/api/chat');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.method, 'POST');
  assert.equal(init.body, '{}');
  assert.equal(init.redirect, 'manual');
  assert.equal(init.signal, signal);
});
