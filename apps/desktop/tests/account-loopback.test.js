'use strict';

/**
 * 本机回调服务、PKCE 与日志脱敏。不启动 Electron；回调服务只听 127.0.0.1 上的临时端口，测完都关掉。
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const { test } = require('node:test');

const { MAX_HANDOFF_OPENS, startLoopback, pickLanguage, renderPage } = require('../src/account/loopback');
const { callbackPageText } = require('../src/account/messages');
const { challengeOf, createPkce, randomToken } = require('../src/account/pkce');
const { redact } = require('../src/host');
const { occupy, freePort, isListening } = require('./helpers/local');

const pageText = callbackPageText('匠心工业智能体平台', '匠心');

/**
 * 不走 fetch 的原始请求：可以自己定 Host 头和方法。
 * @param {number} port
 * @param {{ path: string, method?: string, host?: string }} options
 * @returns {Promise<number>}
 */
function rawStatus(port, { path: requestPath, method = 'GET', host }) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, path: requestPath, method, headers: host === undefined ? {} : { Host: host }, agent: false }, (response) => {
      response.resume();
      response.once('end', () => resolve(response.statusCode ?? 0));
    });
    request.once('error', reject);
    request.end();
  });
}

test('回调服务：没给候选端口时由系统分配，只听 127.0.0.1', async () => {
  const loopback = await startLoopback({ ports: [], path: '/callback', pageText });
  try {
    assert.ok(loopback.port >= 1024);
    assert.equal(loopback.redirectUri, `http://127.0.0.1:${String(loopback.port)}/callback`);
    assert.equal(await isListening(loopback.port), true);
  } finally {
    await loopback.close();
  }
  assert.equal(await isListening(loopback.port), false);
});

test('回调服务：候选端口被占时换下一个；都被占就报 no_port', async () => {
  const busy = await occupy();
  const spare = await freePort();
  try {
    const loopback = await startLoopback({ ports: [busy.port, spare], path: '/callback', pageText });
    assert.equal(loopback.port, spare);
    await loopback.close();
    await assert.rejects(startLoopback({ ports: [busy.port], path: '/callback', pageText }), { code: 'no_port' });
  } finally {
    await busy.release();
  }
});

test('回调服务：等到带着本次 state 的请求才交出去，答复由调用方定', async () => {
  const loopback = await startLoopback({ ports: [], path: '/callback', pageText });
  try {
    const waiting = loopback.waitForCallback({ state: 'right-state', timeoutMs: 5_000 });

    // 别的路径、别的方法、别的 Host 都不理。
    assert.equal(await rawStatus(loopback.port, { path: '/' }), 404);
    assert.equal(await rawStatus(loopback.port, { path: '/favicon.ico' }), 404);
    assert.equal(await rawStatus(loopback.port, { path: '/callback?state=right-state&code=x', method: 'POST' }), 405);
    assert.equal(await rawStatus(loopback.port, { path: '/callback?state=right-state&code=x', host: 'attacker.example' }), 400);

    // state 对不上：答「已失效」，继续等。
    const stale = await fetch(`${loopback.redirectUri}?state=wrong&code=x`, { headers: { 'Accept-Language': 'zh-CN' } });
    assert.equal(stale.status, 400);
    assert.match(await stale.text(), /这个登录请求已失效/);
    // 同一个参数给了两次也不认。
    assert.equal(await rawStatus(loopback.port, { path: '/callback?state=right-state&state=right-state&code=x' }), 400);

    const visit = fetch(`${loopback.redirectUri}?state=right-state&code=the-code&iss=https%3A%2F%2Fid.example.com%2F`, { headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
    const callback = await waiting;
    assert.equal(callback.params.get('code'), 'the-code');
    assert.equal(callback.params.get('iss'), 'https://id.example.com/');
    callback.respond('done');
    const page = await visit;
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
    const csp = page.headers.get('content-security-policy') ?? '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /img-src data:;/);
    const html = await page.text();
    assert.match(html, /<html lang="en">/);
    assert.match(html, /Signed in/);
    assert.ok(!html.includes('the-code'));
    assert.ok(!html.includes('right-state'));
    assert.ok(!html.includes('<script'));

    // 已经交出去一次以后，再来的请求（哪怕 state 一样）不再认。
    assert.equal(await rawStatus(loopback.port, { path: '/callback?state=right-state&code=again' }), 400);
  } finally {
    await loopback.close();
  }
  assert.equal(await isListening(loopback.port), false);
});

test('回调服务：超时与取消都能收场', async () => {
  const loopback = await startLoopback({ ports: [], path: '/callback', pageText });
  try {
    await assert.rejects(loopback.waitForCallback({ state: 's', timeoutMs: 30 }), { code: 'timeout' });

    const controller = new AbortController();
    const waiting = loopback.waitForCallback({ state: 's', timeoutMs: 5_000, signal: controller.signal });
    controller.abort();
    await assert.rejects(waiting, { code: 'cancelled' });

    const aborted = new AbortController();
    aborted.abort();
    await assert.rejects(loopback.waitForCallback({ state: 's', timeoutMs: 5_000, signal: aborted.signal }), { code: 'cancelled' });
  } finally {
    await loopback.close();
  }
});

test('回调服务：关掉时还在等的会收场，没答复的浏览器请求也有个交代', async () => {
  const loopback = await startLoopback({ ports: [], path: '/callback', pageText });
  const waiting = loopback.waitForCallback({ state: 's', timeoutMs: 5_000 });
  const visit = fetch(`${loopback.redirectUri}?state=s&code=c`, { headers: { 'Accept-Language': 'zh-CN' } });
  await waiting; // 交出去了，但调用方没来得及答复
  await loopback.close();
  const page = await visit;
  assert.equal(page.status, 400);
  assert.match(await page.text(), /登录没有成功/);
  assert.equal(await isListening(loopback.port), false);

  const other = await startLoopback({ ports: [], path: '/callback', pageText });
  const pending = other.waitForCallback({ state: 's', timeoutMs: 5_000 });
  await other.close();
  await assert.rejects(pending, { code: 'cancelled' });
  await other.close(); // 关两次不出错
});

test('回调页：按浏览器的语言偏好挑中英文，文字做了转义，只放行安全的打开客户端链接', () => {
  assert.equal(pickLanguage(undefined), 'zh');
  assert.equal(pickLanguage('zh-CN,zh;q=0.9,en;q=0.8'), 'zh');
  assert.equal(pickLanguage('en-US,en;q=0.9,zh;q=0.8'), 'en');
  assert.equal(pickLanguage('fr'), 'en');
  const html = renderPage({ lang: 'zh-CN', kind: 'done', brand: '匠<心', title: 'a<b', heading: '<script>x</script>', body: '"引号" & 符号', openLabel: '打开 匠心', openHref: 'jiangxin://open' });
  assert.ok(!html.includes('<script>x'));
  assert.match(html, /&#60;script&#62;/);
  assert.match(html, /&#34;引号&#34; &#38; 符号/);
  assert.match(html, /href="jiangxin:\/\/open"/);
  assert.match(html, /打开 匠心/);
  // 不安全链接或非成功页一律不渲染按钮。
  const badHref = renderPage({ lang: 'zh-CN', kind: 'done', title: 'ok', heading: 'ok', body: 'ok', openLabel: '打开', openHref: 'javascript:alert(1)' });
  assert.ok(!badHref.includes('class="cta"'));
  const failPage = renderPage({ lang: 'zh-CN', kind: 'failed', title: 'fail', heading: 'fail', body: 'fail', openLabel: '打开', openHref: 'jiangxin://open' });
  assert.ok(!failPage.includes('class="cta"'));
});

test('回调成功页：打包版直接生成 jiangxin://open 按钮，不保留开发期 /open 端口', async () => {
  const loopback = await startLoopback({ ports: [], path: '/callback', pageText, openUrl: 'jiangxin://open' });
  try {
    const waiting = loopback.waitForCallback({ state: 's1', timeoutMs: 5_000 });
    const visit = fetch(`${loopback.redirectUri}?state=s1&code=c1`, { headers: { 'Accept-Language': 'zh-CN' } });
    const cb = await waiting;
    cb.respond('done');
    const html = await (await visit).text();
    assert.match(html, /登录成功/);
    // 打包版回调答复送出后立即关闭端口，成功页仍能显示随包提供的匠心图标。
    const icon = fs.readFileSync(require.resolve('../assets/icon-64.png')).toString('base64');
    assert.ok(html.includes(`src="data:image/png;base64,${icon}"`));
    assert.match(html, /匠心工业智能体平台<\/span>/);
    assert.match(html, /请返回 匠心 继续使用/);
    assert.match(html, /href="jiangxin:\/\/open"/);
    assert.match(html, />打开 匠心<\/a>/);
    assert.equal(loopback.hasHandoff(), false);
  } finally {
    await loopback.close();
  }
});

test('回调成功页：开发期生成带随机令牌的 /open 唤起按钮，拒绝错误令牌、跨站与超限调用', async () => {
  let opened = 0;
  const loopback = await startLoopback({ ports: [], path: '/callback', pageText, onOpen: () => { opened += 1; }, openGraceMs: 60_000 });
  try {
    const waiting = loopback.waitForCallback({ state: 's2', timeoutMs: 5_000 });
    const visit = fetch(`${loopback.redirectUri}?state=s2&code=c2`, { headers: { 'Accept-Language': 'zh-CN' } });
    const cb = await waiting;
    cb.respond('done');
    const html = await (await visit).text();
    assert.equal(loopback.hasHandoff(), true);
    const match = html.match(/href="(\/open\?token=[A-Za-z0-9_-]+)"/);
    assert.ok(match, '成功页应含同源 /open?token=... 按钮');
    const openPath = match[1];
    const origin = `http://127.0.0.1:${String(loopback.port)}`;

    // 错误方法（带 Allow: GET）、错误令牌、跨站请求与协议相对路径全部拒绝。
    const postRes = await fetch(`${origin}${openPath}`, { method: 'POST' });
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.get('allow'), 'GET');
    assert.equal((await fetch(`${origin}/open?token=wrong`)).status, 403);
    assert.equal((await fetch(`${origin}${openPath}`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await fetch(`${origin}//evil.example/open?token=x`)).status, 400);
    assert.equal(opened, 0);

    // 合法同源请求唤起应用并返回 204（且不带 Content-Length），达上限后返回 429。
    for (let i = 0; i < MAX_HANDOFF_OPENS; i += 1) {
      const res = await fetch(`${origin}${openPath}`, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get('content-length'), null);
    }
    assert.equal(opened, MAX_HANDOFF_OPENS);
    assert.equal((await fetch(`${origin}${openPath}`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).status, 429);
  } finally {
    await loopback.close();
  }
  assert.equal(loopback.hasHandoff(), false);
  assert.equal(await isListening(loopback.port), false);
});

test('回调成功页：openUrl 不接受相对路径冒充协议地址；close 后 respond 不再泄漏宽限端口', async () => {
  let opened = 0;
  const loopback = await startLoopback({
    ports: [],
    path: '/callback',
    pageText,
    openUrl: `/open?token=${'a'.repeat(40)}`,
    onOpen: () => { opened += 1; },
    openGraceMs: 60_000,
  });
  try {
    const waiting = loopback.waitForCallback({ state: 's3', timeoutMs: 5_000 });
    const visit = fetch(`${loopback.redirectUri}?state=s3&code=c3`).then(async (response) => ({
      status: response.status, body: await response.text(),
    }));
    const cb = await waiting;
    await loopback.close();
    cb.respond('done');
    const page = await visit;
    assert.equal(page.status, 400);
    assert.doesNotMatch(page.body, /class="cta"/);
    assert.equal(loopback.hasHandoff(), false);
    assert.equal(opened, 0);
  } finally {
    await loopback.close();
  }
});

test('PKCE：校验串够长，挑战是它的 SHA-256（base64url），每次都不一样', () => {
  const pkce = createPkce();
  assert.equal(pkce.method, 'S256');
  assert.match(pkce.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(pkce.challenge, crypto.createHash('sha256').update(pkce.verifier).digest('base64url'));
  assert.equal(challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'); // RFC 7636 附录 B
  assert.notEqual(createPkce().verifier, pkce.verifier);
  assert.notEqual(randomToken(), randomToken());
});

test('日志脱敏：JWT 样子的令牌写日志前隐去', () => {
  const jwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl';
  const jwe = 'eyJhbGciOiJSU0EtT0FFUCJ9.a2V5.aXY.Y2lwaGVy.dGFn';
  const line = redact(`出错了：Bearer ${jwt} 和 ${jwe}，code=1`);
  assert.ok(!line.includes(jwt) && !line.includes(jwe), line);
  assert.match(line, /code=1/);
  assert.equal(redact('普通的一行，没有令牌'), '普通的一行，没有令牌');
});
