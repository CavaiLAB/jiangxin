'use strict';

/**
 * 主窗口的预加载脚本与账号行的约定：DSH 的界面看得到什么、什么时候发得出动作；主进程认哪些发送方。
 * 预加载脚本在沙箱里跑、只能用 electron 的几样，这里在 vm 里用假的 electron 跑它的源码，不启动 Electron。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const { ACCOUNT_ACTIONS, isAccountAction, bridgeView, fromDshPage } = require('../src/account/bridge');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');

/** vm 里造的对象原型不同，比之前转成普通对象。 */
const plain = (/** @type {unknown} */ value) => JSON.parse(JSON.stringify(value));

/**
 * 在一个假的页面里跑预加载脚本。
 * @param {{ protocol: string, account?: boolean, active?: boolean | (() => boolean), noActivation?: boolean }} page
 */
function load({ protocol, account = true, active = false, noActivation = false }) {
  /** @type {Record<string, any>} */
  const exposed = {};
  /** @type {Array<{ channel: string, args: unknown[] }>} */
  const invoked = [];
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  const electron = {
    contextBridge: { exposeInMainWorld: (/** @type {string} */ name, /** @type {unknown} */ api) => { exposed[name] = api; } },
    ipcRenderer: {
      invoke: (/** @type {string} */ channel, /** @type {unknown[]} */ ...args) => {
        invoked.push({ channel, args });
        return Promise.resolve({ ok: true });
      },
      on: (/** @type {string} */ channel, /** @type {Function} */ fn) => {
        if (!listeners.has(channel)) listeners.set(channel, new Set());
        listeners.get(channel)?.add(fn);
      },
      removeListener: (/** @type {string} */ channel, /** @type {Function} */ fn) => { listeners.get(channel)?.delete(fn); },
    },
  };
  const userActivation = {};
  Object.defineProperty(userActivation, 'isActive', { get: () => (typeof active === 'function' ? active() : active) });
  const context = vm.createContext({
    require: (/** @type {string} */ name) => {
      if (name !== 'electron') throw new Error(`预加载脚本不该引用 ${name}`);
      return electron;
    },
    process: {
      platform: 'darwin',
      argv: ['electron', '--jx-app-version=0.0.0', '--jx-display-version=本地开发', '--jx-dsh-version=0.2.2-rc.5', ...(account ? ['--jx-account=1'] : [])],
    },
    location: { protocol },
    navigator: noActivation ? {} : { userActivation },
  });
  vm.runInContext(SOURCE, context, { filename: 'preload.js' });
  /** 主进程往页面发一次事件。 */
  const emit = (/** @type {string} */ channel, /** @type {unknown} */ value) => {
    for (const fn of listeners.get(channel) ?? []) fn({}, value);
  };
  return { exposed, invoked, listeners, emit };
}

test('DSH 的界面：只读信息照旧；配了平台地址才有 account，没有 jxShell', () => {
  const page = load({ protocol: 'http:' });
  assert.equal(page.exposed.jiangxinDesktop.shell, 'thin');
  assert.equal(page.exposed.jiangxinDesktop.displayVersion, '本地开发');
  assert.equal(page.exposed.jiangxinDesktop.dshVersion, '0.2.2-rc.5');
  assert.deepEqual(Object.keys(page.exposed.jiangxinDesktop.account).sort(), ['get', 'signIn', 'signOut', 'subscribe']);
  assert.ok(Object.isFrozen(page.exposed.jiangxinDesktop));
  assert.ok(Object.isFrozen(page.exposed.jiangxinDesktop.account));
  assert.equal(page.exposed.jxShell, undefined);
  // 没配平台地址（壳没给 --jx-account=1）：没有账号行可用。
  assert.equal(load({ protocol: 'http:', account: false }).exposed.jiangxinDesktop.account, undefined);
  // blob:、data:、about: 等非 http/https 协议不暴露 account。
  for (const protocol of ['blob:', 'data:', 'about:']) {
    assert.equal(load({ protocol }).exposed.jiangxinDesktop.account, undefined, protocol);
  }
});

test('DSH 的界面：两个动作只在用户刚有过操作时才发给主进程', async () => {
  let active = false;
  const page = load({ protocol: 'http:', active: () => active });
  const api = page.exposed.jiangxinDesktop.account;
  for (const name of ['signIn', 'signOut']) {
    assert.deepEqual(plain(await api[name]()), { ok: false, reason: 'no-user-activation' }, name);
  }
  assert.deepEqual(page.invoked, []);
  active = true;
  for (const name of ['signIn', 'signOut']) await api[name]();
  assert.deepEqual(page.invoked, ['signIn', 'signOut'].map((name) => ({ channel: 'jx-desktop:account-action', args: [name] })));
  // 读账号不要求用户操作。
  await api.get();
  assert.deepEqual(page.invoked.at(-1), { channel: 'jx-desktop:account-get', args: [] });
});

test('DSH 的界面：取不到 userActivation（或读它出错）一律当没有操作', async () => {
  const none = load({ protocol: 'http:', noActivation: true });
  assert.deepEqual(plain(await none.exposed.jiangxinDesktop.account.signOut()), { ok: false, reason: 'no-user-activation' });
  const throwing = load({ protocol: 'http:', active: () => { throw new Error('x'); } });
  assert.deepEqual(plain(await throwing.exposed.jiangxinDesktop.account.signOut()), { ok: false, reason: 'no-user-activation' });
  assert.deepEqual([...none.invoked, ...throwing.invoked], []);
});

test('DSH 的界面：订阅账号变化，可以取消；页面自己的错误不影响别人', () => {
  const page = load({ protocol: 'http:' });
  const api = page.exposed.jiangxinDesktop.account;
  /** @type {unknown[]} */
  const seen = [];
  const stop = api.subscribe((/** @type {unknown} */ view) => seen.push(view));
  api.subscribe(() => { throw new Error('页面里的错'); });
  page.emit('jx-desktop:account-changed', { status: 'signedIn' });
  assert.deepEqual(seen, [{ status: 'signedIn' }]);
  stop();
  page.emit('jx-desktop:account-changed', { status: 'signedOut' });
  assert.deepEqual(seen, [{ status: 'signedIn' }]);
  // 给的不是函数：什么都不挂，返回的取消函数也能调。
  const before = page.listeners.get('jx-desktop:account-changed')?.size;
  api.subscribe('not a function')();
  assert.equal(page.listeners.get('jx-desktop:account-changed')?.size, before);
});

test('壳自己的启动页：有 jxShell，没有 account', async () => {
  const page = load({ protocol: 'file:' });
  assert.equal(page.exposed.jiangxinDesktop.account, undefined);
  const shell = page.exposed.jxShell;
  assert.deepEqual(Object.keys(shell).sort(), ['cancelSignIn', 'enter', 'gate', 'onAccountChange', 'onGateChange', 'openLegal', 'signIn']);
  await shell.gate();
  await shell.signIn();
  await shell.cancelSignIn();
  await shell.enter();
  await shell.openLegal('terms');
  assert.deepEqual(page.invoked.map((call) => call.channel), [
    'jx-shell:gate', 'jx-shell:sign-in', 'jx-shell:cancel-sign-in', 'jx-shell:enter', 'jx-shell:open-legal',
  ]);
  assert.deepEqual(page.invoked.at(-1)?.args, ['terms']);
  /** @type {unknown[]} */
  const events = [];
  shell.onGateChange((/** @type {unknown} */ value) => events.push(value));
  shell.onAccountChange((/** @type {unknown} */ value) => events.push(['account', value]));
  page.emit('jx-shell:gate-state', { waiting: true, note: null });
  page.emit('jx-shell:account-changed', { status: 'signedIn' });
  assert.deepEqual(events, [{ waiting: true, note: null }, ['account', { status: 'signedIn' }]]);
});

test('账号行能看的只有三样，没登录时名字和工作空间都是空的', () => {
  const view = { configured: true, status: /** @type {const} */ ('signedIn'), name: '张三', workspace: '示例工作空间', persisted: true, reason: null };
  assert.deepEqual(bridgeView(view), { status: 'signedIn', name: '张三', workspace: '示例工作空间' });
  assert.deepEqual(
    bridgeView({ ...view, status: 'signedOut', name: '残留', workspace: '残留', persisted: false, reason: 'expired' }),
    { status: 'signedOut', name: null, workspace: null },
  );
  assert.equal(bridgeView({ ...view, status: 'unconfigured', configured: false }).status, 'unconfigured');
});

test('动作只认两个名字：切换工作空间、打开管理端都不再有', () => {
  assert.deepEqual([...ACCOUNT_ACTIONS], ['signIn', 'signOut']);
  for (const name of ACCOUNT_ACTIONS) assert.equal(isAccountAction(name), true);
  for (const value of ['switchWorkspace', 'openAdmin', 'quit', 'signout', '', undefined, null, 1, { name: 'signIn' }]) assert.equal(isAccountAction(value), false);
});

test('主进程只认主窗口主框架里本机 DSH 的界面发来的调用', () => {
  const ok = { fromMainWindow: true, fromMainFrame: true, frameUrl: 'http://127.0.0.1:3182/session/abc', dshOrigin: 'http://127.0.0.1:3182' };
  assert.equal(fromDshPage(ok), true);
  assert.equal(fromDshPage({ ...ok, fromMainWindow: false }), false);
  assert.equal(fromDshPage({ ...ok, fromMainFrame: false }), false);
  assert.equal(fromDshPage({ ...ok, frameUrl: 'http://127.0.0.1:3183/' }), false);
  assert.equal(fromDshPage({ ...ok, frameUrl: 'blob:http://127.0.0.1:3182/11111111-2222-3333-4444-555555555555' }), false);
  assert.equal(fromDshPage({ ...ok, frameUrl: 'file:///Applications/x/loading.html' }), false);
  assert.equal(fromDshPage({ ...ok, frameUrl: 'https://evil.example/' }), false);
  assert.equal(fromDshPage({ ...ok, frameUrl: undefined }), false);
  assert.equal(fromDshPage({ ...ok, frameUrl: 'not a url' }), false);
  assert.equal(fromDshPage({ ...ok, dshOrigin: undefined }), false);
});
