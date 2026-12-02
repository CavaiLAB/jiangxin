'use strict';

/**
 * 登录这一块的界面文字与「账号」菜单的内容。不启动 Electron。
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { AccountError } = require('../src/account/errors');
const { accountMenuTemplate } = require('../src/account/menu');
const { MESSAGES, pickLang, t, errorText, accountLine, callbackPageText } = require('../src/account/messages');

test('界面文字：中文、英文两套的键一一对应，占位符也一致', () => {
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), Object.keys(MESSAGES.zh).sort());
  for (const key of /** @type {Array<keyof typeof MESSAGES.zh>} */ (Object.keys(MESSAGES.zh))) {
    const holes = (/** @type {string} */ text) => (text.match(/\{\w+\}/g) ?? []).filter((hole) => hole !== '{product}').sort();
    assert.deepEqual(holes(MESSAGES.en[key]), holes(MESSAGES.zh[key]), key);
    assert.notEqual(MESSAGES.en[key].trim(), '', key);
  }
});

test('界面文字：按系统语言挑；错误码各有一句话', () => {
  assert.equal(pickLang('zh-CN'), 'zh');
  assert.equal(pickLang('zh-Hant-TW'), 'zh');
  assert.equal(pickLang('en-US'), 'en');
  assert.equal(pickLang('ja'), 'en');
  assert.equal(pickLang(undefined), 'zh');
  assert.equal(t('zh', 'menuWorkspace', { workspace: '示例工作空间' }), '工作空间：示例工作空间');
  assert.equal(errorText('zh', new AccountError('timeout', 'x')), MESSAGES.zh.errorTimeout);
  assert.equal(errorText('en', new AccountError('rejected', 'x', { detail: 'invalid_scope' })), 'The platform did not accept this sign-in (invalid_scope).');
  assert.equal(errorText('zh', new Error('别的错误')), MESSAGES.zh.errorUnavailable);
  const page = callbackPageText('匠心工业智能体平台');
  assert.deepEqual(page('done', 'zh'), { title: '已登录 · 匠心工业智能体平台', heading: '已登录', body: '可以关掉这个页面，回到匠心工业智能体平台。' });
  assert.equal(page('stale', 'en').heading, 'This sign-in request is no longer valid');
  // 人在浏览器的确认页上点了「拒绝」：回调页照实说已拒绝，壳里的提示说清怎么再登录。
  assert.deepEqual(page('denied', 'zh'), {
    title: '已拒绝这次登录 · 匠心工业智能体平台', heading: '已拒绝这次登录',
    body: '匠心工业智能体平台没有登录。可以关掉这个页面；要登录，请回到匠心工业智能体平台里重新点「登录」。',
  });
  assert.equal(page('denied', 'en').heading, 'Sign-in denied');
  assert.equal(errorText('zh', new AccountError('denied', 'x')), '这次登录在确认页上被拒绝了。要登录，请重新登录，并在确认页上点「允许」。');
  // 登录层的顶部条与欢迎页的文字。
  assert.equal(t('zh', 'layerSsoTitle', { host: 'sso.example.com' }), '企业登录 · sso.example.com');
  assert.equal(t('en', 'layerSsoTitle', { host: 'sso.example.com' }), 'Company sign-in · sso.example.com');
  assert.equal(MESSAGES.zh.welcomeLead, '企业级的 AI 原生平台');
  assert.match(MESSAGES.zh.gateWaiting, /在浏览器里登录并点「允许」/);
  assert.match(MESSAGES.en.gateWaiting, /choose Allow/);
});

/** @type {import('../src/account/session').AccountView} */
const signedOut = { configured: true, status: 'signedOut', name: null, workspace: null, persisted: false, reason: null };

test('关于窗口里的一行：谁、哪个工作空间', () => {
  assert.equal(accountLine('zh', { ...signedOut, configured: false, status: 'unconfigured' }), '账号：没有配置平台地址');
  assert.equal(accountLine('zh', signedOut), '账号：未登录');
  assert.equal(accountLine('zh', { ...signedOut, status: 'signedIn', name: '张三', workspace: '示例工作空间', persisted: true }), '账号：张三（示例工作空间）');
  assert.equal(accountLine('en', { ...signedOut, status: 'signedIn', name: '张三', workspace: null, persisted: true }), 'Account: 张三');
  assert.equal(accountLine('en', { ...signedOut, status: 'signedIn', persisted: true }), 'Account: Signed in');
});

test('账号菜单：没登录给「登录…」，已登录显示名字、工作空间和「退出登录」', () => {
  /** @type {string[]} */
  const calls = [];
  const handlers = { signIn: () => calls.push('signIn'), cancelSignIn: () => calls.push('cancel'), signOut: () => calls.push('signOut') };
  const build = (/** @type {Partial<import('../src/account/session').AccountView>} */ view, /** @type {'zh' | 'en'} */ lang = 'zh') =>
    accountMenuTemplate({ view: { ...signedOut, ...view }, lang, ...handlers });
  const labels = (/** @type {ReturnType<typeof build>} */ items) => items.map((item) => item.type ?? item.label);

  assert.deepEqual(build({ configured: false, status: 'unconfigured' }), [{ label: '没有配置平台地址', enabled: false }]);

  const out = build({});
  assert.deepEqual(labels(out), ['登录…']);
  out[0].click?.();

  assert.deepEqual(labels(build({ reason: 'offline' })), ['连不上平台，暂时没法确认登录状态。', '登录…']);
  assert.deepEqual(labels(build({ reason: 'expired' })), ['上次的登录已失效，请重新登录。', '登录…']);

  const busy = build({ status: 'signingIn' });
  assert.deepEqual(labels(busy), ['正在登录…', '取消登录']);
  assert.equal(busy[0].enabled, false);
  busy[1].click?.();

  const signedIn = build({ status: 'signedIn', name: '张三', workspace: '示例工作空间', persisted: true });
  assert.deepEqual(labels(signedIn), ['张三', '工作空间：示例工作空间', 'separator', '退出登录']);
  assert.equal(signedIn[0].enabled, false);
  signedIn[3].click?.();

  // 钥匙串用不了时在菜单里说明；没取到工作空间的名字就不显示那一行。
  assert.deepEqual(
    labels(build({ status: 'signedIn', name: '张三', workspace: null, persisted: false })),
    ['张三', '登录状态只保留到退出应用（系统钥匙串不可用）', 'separator', '退出登录'],
  );
  assert.deepEqual(labels(build({ status: 'signedIn', name: 'Zhang San', workspace: 'Demo', persisted: true }, 'en')), ['Zhang San', 'Workspace: Demo', 'separator', 'Sign Out']);
  assert.deepEqual(calls, ['signIn', 'cancel', 'signOut']);
});

test('账号菜单：和侧栏一样有「切换工作空间…」「打开管理端」；推不出管理端的地址就没有那一项', () => {
  /** @type {string[]} */
  const calls = [];
  const view = { ...signedOut, status: /** @type {const} */ ('signedIn'), name: '张三', workspace: '示例工作空间', persisted: true };
  const common = { signIn: () => calls.push('signIn'), cancelSignIn: () => calls.push('cancel'), signOut: () => calls.push('signOut') };
  const labels = (/** @type {ReturnType<typeof accountMenuTemplate>} */ items) => items.map((item) => item.type ?? item.label);
  const full = accountMenuTemplate({ view, lang: 'zh', ...common, switchWorkspace: () => calls.push('switch'), openAdmin: () => calls.push('admin') });
  assert.deepEqual(labels(full), ['张三', '工作空间：示例工作空间', 'separator', '切换工作空间…', '打开管理端', 'separator', '退出登录']);
  full[3].click?.();
  full[4].click?.();
  full[6].click?.();
  assert.deepEqual(calls, ['switch', 'admin', 'signOut']);
  const noAdmin = accountMenuTemplate({ view, lang: 'en', ...common, switchWorkspace: () => {} });
  assert.deepEqual(labels(noAdmin), ['张三', 'Workspace: 示例工作空间', 'separator', 'Switch Workspace…', 'separator', 'Sign Out']);
  // 没登录时这两项不出现。
  assert.deepEqual(labels(accountMenuTemplate({ view: signedOut, lang: 'zh', ...common, switchWorkspace: () => {}, openAdmin: () => {} })), ['登录…']);
});
