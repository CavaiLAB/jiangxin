'use strict';

/**
 * 主窗口里的登录层：跳转放行、视图位置、启动页上画什么、没成以后怎么办。不启动 Electron。
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { AccountError } = require('../src/account/errors');
const {
  TOP_BAR_HEIGHT, CLOSED, viewBounds, platformOrigins, adminUrl, classifyNavigation, opensInBrowser, shellLayerModel, afterFailure,
} = require('../src/login-layer');

const origins = platformOrigins({ issuer: 'https://id.example.com/', gateway: 'https://platform.example.com' });
const redirectUri = 'http://127.0.0.1:51731/callback';
const nav = (/** @type {string} */ url, /** @type {boolean} */ mainFrame = true) => classifyNavigation({ url, origins, redirectUri, mainFrame });

test('视图放在窗口内容区去掉顶部条的地方，窗口再小也不给负数', () => {
  assert.equal(TOP_BAR_HEIGHT, 44);
  assert.deepEqual(viewBounds({ width: 1280, height: 820 }), { x: 0, y: 44, width: 1280, height: 776 });
  assert.deepEqual(viewBounds({ width: 519.6, height: 600.4 }), { x: 0, y: 44, width: 519, height: 556 });
  assert.deepEqual(viewBounds({ width: -1, height: 10 }), { x: 0, y: 44, width: 0, height: 0 });
});

test('平台自己的源：身份服务和网关，去重', () => {
  assert.deepEqual(origins, ['https://id.example.com', 'https://platform.example.com']);
  assert.deepEqual(platformOrigins({ issuer: 'http://127.0.0.1:47910/', gateway: 'http://127.0.0.1:47910' }), ['http://127.0.0.1:47910']);
});

test('管理端的地址从网关推出来；没有平台配置就没有', () => {
  assert.equal(adminUrl({ gateway: 'https://platform.example.com' }), 'https://platform.example.com/admin/');
  assert.equal(adminUrl({ gateway: 'http://127.0.0.1:47911' }), 'http://127.0.0.1:47911/admin/');
  assert.equal(adminUrl(null), null);
  assert.equal(adminUrl({ gateway: 'not a url' }), null);
  assert.equal(adminUrl({ gateway: 'ftp://platform.example.com' }), null);
});

test('主框架：平台的页面照常走，本机回调认出来，别的 https 源当企业 SSO', () => {
  assert.deepEqual(nav('https://id.example.com/connect/authorize?client_id=x'), { kind: 'platform' });
  assert.deepEqual(nav('https://id.example.com/login/?returnUrl=%2Fconnect%2Fauthorize'), { kind: 'platform' });
  assert.deepEqual(nav('https://platform.example.com/login/'), { kind: 'platform' });
  assert.deepEqual(nav('http://127.0.0.1:51731/callback?code=c&state=s&iss=x'), { kind: 'callback' });
  assert.deepEqual(nav('https://sso.corp.example/adfs/ls/?SAMLRequest=x'), { kind: 'sso', host: 'sso.corp.example' });
  assert.deepEqual(nav('https://login.example.org:8443/oauth'), { kind: 'sso', host: 'login.example.org' });
});

test('主框架：回调地址要源和路径都对上；端口、路径、协议差一点都不算', () => {
  assert.equal(nav('http://127.0.0.1:51732/callback?code=c').kind, 'block');
  assert.equal(nav('http://127.0.0.1:51731/callback/extra').kind, 'block');
  assert.equal(nav('http://localhost:51731/callback').kind, 'block');
  // 还不知道回调地址时（视图刚开），本机地址一律当不安全的拦下。
  assert.deepEqual(classifyNavigation({ url: redirectUri, origins, redirectUri: undefined }), { kind: 'block', reason: 'insecure' });
  // 回调地址本身写坏了：不认任何地址是回调。
  assert.equal(classifyNavigation({ url: redirectUri, origins, redirectUri: 'not a url' }).kind, 'block');
});

test('主框架：别的协议一律拦（不是 https 的、file:、javascript:、data:、自定义协议、解析不了的）', () => {
  assert.deepEqual(nav('http://sso.corp.example/login'), { kind: 'block', reason: 'insecure' });
  assert.deepEqual(nav('file:///etc/passwd'), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('javascript:alert(1)'), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('data:text/html,<p>x</p>'), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('dsh://open'), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('about:blank'), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('not a url'), { kind: 'block', reason: 'invalid' });
});

test('子框架：https、平台的源、about:blank 与 about:srcdoc 放行，别的拦', () => {
  assert.deepEqual(nav('https://open.weixin.example/qrconnect', false), { kind: 'frame' });
  assert.deepEqual(classifyNavigation({ url: 'http://127.0.0.1:47910/x', origins: ['http://127.0.0.1:47910'], redirectUri, mainFrame: false }), { kind: 'frame' });
  assert.deepEqual(nav('about:blank', false), { kind: 'frame' });
  assert.deepEqual(nav('about:srcdoc', false), { kind: 'frame' });
  assert.deepEqual(nav('http://tracker.example/pixel', false), { kind: 'block', reason: 'insecure' });
  assert.deepEqual(nav('file:///tmp/x', false), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('javascript:void(0)', false), { kind: 'block', reason: 'scheme' });
  assert.deepEqual(nav('::', false), { kind: 'block', reason: 'invalid' });
});

test('新窗口：只把 http、https 交给系统浏览器', () => {
  assert.equal(opensInBrowser('https://platform.example.com/terms'), true);
  assert.equal(opensInBrowser('http://example.com/privacy'), true);
  assert.equal(opensInBrowser('file:///etc/passwd'), false);
  assert.equal(opensInBrowser('javascript:alert(1)'), false);
  assert.equal(opensInBrowser('mailto:a@example.com'), false);
  assert.equal(opensInBrowser('nonsense'), false);
});

test('启动页上画什么：卡片时只有关闭；企业 SSO 时标题加「在浏览器中登录」；换令牌时中间说正在登录', () => {
  assert.deepEqual(shellLayerModel(CLOSED, 'zh'), {
    faded: false, title: null, notice: null, close: false, closeLabel: null, openInBrowser: null, status: null, waiting: null,
  });
  assert.deepEqual(shellLayerModel({ phase: 'card', host: null, notice: null }, 'zh'), {
    faded: true, title: null, notice: null, close: true, closeLabel: '关闭登录', openInBrowser: null, status: null, waiting: null,
  });
  assert.equal(shellLayerModel({ phase: 'card', host: null, notice: '这次登录在确认页上被拒绝了。' }, 'zh').notice, '这次登录在确认页上被拒绝了。');
  assert.deepEqual(shellLayerModel({ phase: 'sso', host: 'sso.corp.example', notice: null }, 'zh'), {
    faded: true, title: '企业登录 · sso.corp.example', notice: null, close: true, closeLabel: '关闭登录', openInBrowser: '在浏览器中登录', status: null, waiting: null,
  });
  assert.equal(shellLayerModel({ phase: 'sso', host: 'sso.corp.example', notice: null }, 'en').openInBrowser, 'Sign in with browser');
  assert.deepEqual(shellLayerModel({ phase: 'completing', host: null, notice: null }, 'zh'), {
    faded: true, title: null, notice: null, close: true, closeLabel: '关闭登录', openInBrowser: null, status: '正在登录…', waiting: null,
  });
  const browser = shellLayerModel({ phase: 'browser', host: null, notice: null }, 'zh');
  assert.equal(browser.close, false);
  assert.equal(browser.faded, true);
  assert.match(browser.waiting?.text ?? '', /在浏览器里登录并点「允许」/);
  assert.equal(browser.waiting?.cancel, '取消');
});

test('没成以后：在认证页上走过一遍才出的错回到卡片；连不上、端口被占、超时关掉登录层；取消不用说', () => {
  for (const code of ['denied', 'issuer_mismatch', 'rejected', 'bad_response']) assert.equal(afterFailure(new AccountError(code, 'x')), 'retry', code);
  for (const code of ['unavailable', 'no_port', 'timeout', 'not_configured']) assert.equal(afterFailure(new AccountError(code, 'x')), 'close', code);
  assert.equal(afterFailure(new AccountError('cancelled', 'x')), 'cancelled');
  assert.equal(afterFailure(new Error('别的')), 'close');
  assert.equal(afterFailure(undefined), 'close');
});
