'use strict';

/**
 * 自检用的界面操作脚本：欢迎页、登录层和侧栏的账号行走一圈，对着本机联调环境（tools/dev-env）里真的平台。
 *
 *   1. 欢迎页（登录层没开）截一张；
 *   2. DSH 的界面上，侧栏底部是「未登录」加「登录」；页面不经人点、直接调账号接口时，预加载不发；
 *   3. 点「登录」：主窗口回到欢迎页，打开登录层，认证页装在窗口里（授权地址带 display=popup），截一张合成图；
 *   4. 在登录层里用演示管理员登录，确认页上点「允许」：登录层收掉，回到 DSH 的界面，侧栏是这个人和工作空间；
 *   5. 点账号行：菜单弹出来，有「切换工作空间…」「打开管理端」「退出登录」，截一张；按 Esc 收起；
 *   6. 「切换工作空间…」：回到欢迎页开登录层，原来的登录还在；在登录层里按 Esc，回到 DSH 的界面，还是原来的登录；
 *   7. 「退出登录」：回到欢迎页并打开登录层，状态是没登录；按 Esc 关掉登录层，停在欢迎页；
 *   8. 「先不登录，直接进入」：回到 DSH 的界面，侧栏又是「未登录」。
 *
 * 前提：壳配了联调环境的平台地址（JX_DESKTOP_PLATFORM_ISSUER、JX_DESKTOP_PLATFORM_GATEWAY），状态目录是新的（没登录过）。
 * 演示管理员的账号从联调环境的状态目录读（JX_DEVENV_STATE，缺省是仓库的 tools/dev-env/.dev），口令只在内存里，
 * 不进结果、不进日志。自检时壳不碰系统钥匙串，登录不存到本机。
 *
 * 用法见 README.md 的「验证」一节。由 src/selftest.js 在主进程里调用。
 * 侧栏的账号行按插件自己的 data-jx-account 属性找；认证页按标签文字找输入框和按钮（中文界面），认证页的文案改了要跟着改。
 */

const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..', '..', '..');

/** 欢迎页上的元素、侧栏账号行和它的菜单。 */
const SEL = {
  row: (/** @type {'signedIn' | 'signedOut'} */ kind) => `document.querySelector('[data-jx-account="${kind}"]')`,
  signInChip: `document.querySelector('[data-jx-account="signedOut"] button')`,
  trigger: `document.querySelector('[data-jx-account="signedIn"] button[aria-haspopup="menu"]')`,
  menu: `document.querySelector('[data-jx-account-menu]')`,
  item: (/** @type {string} */ action) => `document.querySelector('[data-jx-account-menu] [data-action="${action}"]')`,
  // DSH 侧栏的收起、展开按钮（上游的界面结构，升级 DSH 后可能要跟着改）。
  sidebarToggle: `(document.querySelector('[data-sidebar-toggle]')
    ?? [...document.querySelectorAll('button')].find((b) => ['收起侧边栏', '打开侧边栏', 'Collapse sidebar'].includes(b.getAttribute('aria-label') ?? '')))`,
};

/**
 * 联调环境的演示管理员。
 * @returns {{ username: string, password: string }}
 */
function demoAdmin() {
  const state = path.resolve(process.env.JX_DEVENV_STATE ?? path.join(REPO, 'tools', 'dev-env', '.dev'));
  const endpoints = JSON.parse(fs.readFileSync(path.join(state, 'endpoints.json'), 'utf8'));
  const admin = JSON.parse(fs.readFileSync(endpoints.accounts, 'utf8')).demoAdmin;
  if (typeof admin?.username !== 'string' || typeof admin?.password !== 'string') throw new Error('联调环境的种子账号还没准备好：先让 tools/dev-env/dev-env.sh up 跑完');
  return { username: admin.username, password: admin.password };
}

/**
 * 认证页上按标签文字找输入框（页面里求值的表达式）。
 * @param {string} text
 */
const byLabel = (text) => `([...document.querySelectorAll('label')].find((l) => l.textContent.trim() === ${JSON.stringify(text)})?.control
  ?? document.querySelector('input[aria-label=${JSON.stringify(text)}]'))`;

/**
 * 认证页上按文字找按钮（页面里求值的表达式）。
 * @param {string} text
 */
const buttonNamed = (text) => `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).trim() === ${JSON.stringify(text)})`;

/**
 * @param {object} ctx 见 src/selftest.js
 * @param {Electron.WebContents} ctx.contents 主窗口
 * @param {(contents: Electron.WebContents, js: string, options?: { timeoutMs?: number, userGesture?: boolean }) => Promise<any>} ctx.evaluate
 * @param {(line: string) => void} ctx.log
 * @param {(expression: string, timeoutMs: number) => Promise<boolean>} ctx.waitFor
 * @param {(name: string) => Promise<unknown>} ctx.capture
 * @param {(name: string, overlays: Array<{ contents: Electron.WebContents, bounds: { x: number, y: number } }>) => Promise<unknown>} ctx.captureWindow
 * @param {(ms: number) => Promise<void>} ctx.sleep
 * @param {(method: string, params: object) => Promise<any>} ctx.cdp
 * @param {any} ctx.shell 壳给的几个控制（main.js）
 */
module.exports = async function loginLayer({ contents, evaluate, log, waitFor, capture, captureWindow, sleep, cdp, shell }) {
  const admin = demoAdmin();
  // 在主窗口的页面里查东西。不算作用户操作：账号接口那道门认的就是「用户刚操作过」，查询不能替人开门。
  const exec = (/** @type {string} */ js) => evaluate(contents, js, { userGesture: false, timeoutMs: 15_000 });
  /** @type {Record<string, unknown>} */
  const result = {};
  /** @type {Record<string, boolean>} */
  const checks = {};
  result.checks = checks;

  /** 在主进程里反复看一个条件，直到成立或超时。 */
  const until = async (/** @type {() => unknown} */ check, /** @type {number} */ timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await check()) return true;
      } catch {
        // 页面还在跳转，稍后再试。
      }
      await sleep(200);
    }
    return false;
  };
  const showing = () => {
    try {
      return new URL(contents.getURL()).protocol === 'file:' ? 'shell' : 'dsh';
    } catch {
      return 'none';
    }
  };
  const view = () => {
    const c = shell.loginContents();
    if (c === undefined || c.isDestroyed()) throw new Error('登录层没开着');
    return /** @type {Electron.WebContents} */ (c);
  };
  const inView = (/** @type {string} */ js) => evaluate(view(), js);
  const waitInView = (/** @type {string} */ expression, /** @type {number} */ timeoutMs) => until(() => inView(`Boolean(${expression})`), timeoutMs);
  // 在登录层里按 Esc。只发按下：壳在按下时就把登录层收掉了，视图等不到松开。
  const escapeInView = () => { view().sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); };
  const layerShot = (/** @type {string} */ name) => captureWindow(name, [{ contents: view(), bounds: shell.loginBounds() }]);
  /** 只留地址的源和路径（查询串里有 state 之类）。 */
  const where = (/** @type {string} */ url) => {
    try {
      const parsed = new URL(url);
      return parsed.origin + parsed.pathname;
    } catch {
      return null;
    }
  };

  /** 用调试协议点一下（真的输入事件，页面认作人点的）。 */
  const click = async (/** @type {string} */ selector) => {
    const point = await exec(`(() => { const el = ${selector}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (point === null) return false;
    const base = { x: Math.round(point.x), y: Math.round(point.y), button: 'left', clickCount: 1 };
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: base.x, y: base.y });
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: 1, ...base });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', buttons: 0, ...base });
    return true;
  };
  const pressEscape = async () => {
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  };
  /** 首次启动的「预览版说明」挡在上面时点「继续」关掉。 */
  const dismissNotice = () => exec(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const button = dialog && [...dialog.querySelectorAll('button')].find((b) => ['继续', 'Continue'].includes(b.innerText.trim()));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  /** 等主窗口里是 DSH 的界面，侧栏账号行是给定的样子。 */
  const dshWithRow = async (/** @type {'signedIn' | 'signedOut'} */ kind, /** @type {number} */ timeoutMs) => {
    const ok = await until(() => showing() === 'dsh', timeoutMs) && await waitFor(`${SEL.row(kind)} !== null`, timeoutMs);
    await dismissNotice().catch(() => false);
    return ok;
  };
  const welcomeReady = () => until(async () => showing() === 'shell'
    && await exec(`document.documentElement.dataset.ready === 'true' && document.body.dataset.state === 'login'`), 15_000);

  try {
    // 1. 欢迎页，登录层没开。
    log('1 欢迎页');
    await shell.showWelcome();
    checks.welcomeShown = await welcomeReady();
    await sleep(800);
    result.welcome = await capture('welcome.png');
    result.welcomeText = await exec(`({
      title: document.getElementById('welcome-title').textContent,
      lead: document.getElementById('welcome-lead').textContent,
      chips: ['chip-ask', 'chip-build', 'chip-improve'].map((id) => document.getElementById(id).textContent),
      signIn: document.getElementById('sign-in').textContent,
      skip: document.getElementById('skip').textContent,
    })`);

    // 2. DSH 的界面，没登录。
    log('2 没登录时的侧栏');
    await shell.goToDsh();
    checks.signedOutRow = await dshWithRow('signedOut', 30_000);
    result.signedOutRow = await exec(`${SEL.row('signedOut')}?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
    result.sidebarSignedOut = await capture('sidebar-signed-out.png');
    // 页面不经人点直接调：预加载不发，登录层不开。
    result.withoutActivation = await evaluate(contents, 'window.jiangxinDesktop.account.signIn()', { userGesture: false });
    await sleep(500);
    checks.actionNeedsActivation = /** @type {any} */ (result.withoutActivation)?.reason === 'no-user-activation' && shell.layer().phase === 'closed' && showing() === 'dsh';

    // 3. 点「登录」：回到欢迎页、打开登录层。
    log('3 点「登录」');
    checks.clickedSignIn = await click(SEL.signInChip);
    checks.layerOpened = await until(() => showing() === 'shell' && shell.layer().phase === 'card', 15_000);
    checks.loginPageLoaded = await waitInView(`document.readyState === 'complete' && ${byLabel('用户名、手机号或邮箱')}`, 30_000);
    const loginUrl = view().getURL();
    result.loginPage = where(loginUrl);
    // 授权地址带 display=popup：认证页的地址里带着登录完要回去的授权地址，解析出来看它的参数。
    checks.displayPopup = [...new URL(loginUrl).searchParams.values()].some((value) => {
      try {
        return new URL(value, loginUrl).searchParams.get('display') === 'popup';
      } catch {
        return false;
      }
    });
    result.userAgent = await inView('navigator.userAgent');
    checks.asciiUserAgent = /^[\x20-\x7e]+$/.test(String(result.userAgent));
    result.shellTopBar = await exec(`({
      faded: document.body.classList.contains('faded'),
      close: !document.getElementById('close-layer').hidden,
      closeLabel: document.getElementById('close-layer').getAttribute('aria-label'),
      openInBrowser: !document.getElementById('open-in-browser').hidden,
      focused: document.activeElement?.id || document.activeElement?.tagName || null,
      focusRing: document.querySelector(':focus-visible')?.id ?? null,
    })`);
    checks.welcomeFaded = /** @type {any} */ (result.shellTopBar).faded === true && /** @type {any} */ (result.shellTopBar).close === true;
    await sleep(1500);
    result.loginLayer = await layerShot('login-layer.png');

    // 4. 在登录层里登录，确认页上点「允许」。
    log('4 在登录层里登录');
    const c = view();
    c.debugger.attach('1.3');
    try {
      // 窗口不显示时页面没有焦点，输入框不收字；让它当作有焦点，经调试协议输入（和人打字走同一条路径）。
      await c.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
      const type = async (/** @type {string} */ label, /** @type {string} */ text) => {
        const focused = await inView(`(() => { const el = ${byLabel(label)}; if (!el) return false; el.focus(); return document.activeElement === el; })()`);
        if (focused) await c.debugger.sendCommand('Input.insertText', { text });
        return focused;
      };
      checks.typedUsername = await type('用户名、手机号或邮箱', admin.username);
      checks.typedPassword = await type('密码', admin.password);
      checks.submitted = await inView(`(() => { const b = ${buttonNamed('登录')}; if (!b) return false; b.click(); return true; })()`);
      checks.consentShown = await waitInView(`document.querySelector('[data-testid="identity-consent"]')`, 30_000);
      result.consentPage = where(view().getURL());
      result.consentFacts = await inView(`[...document.querySelectorAll('[data-testid="identity-consent"] dl dt')].map((dt) => [dt.textContent.trim(), dt.nextElementSibling?.textContent.trim() ?? null])`);
      await sleep(800);
      result.consent = await layerShot('consent.png');
      checks.allowed = await inView(`(() => { const b = ${buttonNamed('允许')}; if (!b) return false; b.click(); return true; })()`);
    } finally {
      try {
        if (!c.isDestroyed()) c.debugger.detach();
      } catch {
        // 视图已经收掉了。
      }
    }
    log('4 等登录完成');
    checks.signedIn = await until(() => shell.account()?.status === 'signedIn', 30_000);
    checks.layerClosedAfterSignIn = await until(() => shell.layer().phase === 'closed' && shell.loginContents() === undefined, 15_000);
    log('4 等 DSH 的界面和已登录的账号行');
    checks.signedInRow = await dshWithRow('signedIn', 30_000);
    // 平台模式下刚登录会重新载入一次界面：等它稳定下来。
    await sleep(2500);
    await dshWithRow('signedIn', 15_000);
    const account = shell.account();
    result.account = { status: account?.status, hasName: typeof account?.name === 'string', workspace: account?.workspace ?? null, persisted: account?.persisted };
    result.signedInRow = await exec(`${SEL.row('signedIn')}?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
    checks.rowShowsNameAndWorkspace = typeof account?.name === 'string' && String(result.signedInRow).includes(account.name)
      && (account.workspace === null || String(result.signedInRow).includes(account.workspace));
    result.sidebarSignedIn = await capture('sidebar-signed-in.png');

    // 5. 账号菜单。
    log('5 账号菜单');
    const openMenu = async () => {
      if (!(await click(SEL.trigger))) return false;
      return waitFor(`${SEL.menu} !== null`, 5000);
    };
    checks.menuOpened = await openMenu();
    await sleep(400);
    result.menu = await exec(`(() => {
      const menu = ${SEL.menu};
      if (!menu) return null;
      return {
        text: menu.innerText.replace(/\\s+/g, ' ').trim(),
        actions: [...menu.querySelectorAll('[role="menuitem"]')].map((item) => item.dataset.action),
      };
    })()`);
    const actions = /** @type {any} */ (result.menu)?.actions ?? [];
    checks.menuItems = JSON.stringify(actions) === JSON.stringify(['switchWorkspace', 'openAdmin', 'signOut'])
      || JSON.stringify(actions) === JSON.stringify(['switchWorkspace', 'signOut']);
    result.accountMenu = await capture('account-menu.png');
    await pressEscape();
    checks.menuClosedByEscape = await waitFor(`${SEL.menu} === null`, 3000);

    // 5b. 侧栏收起成窄栏：账号行只剩头像，点头像菜单往右弹；再展开回去。
    log('5b 收起的侧栏');
    checks.sidebarCollapsed = await click(SEL.sidebarToggle)
      && await waitFor(`${SEL.trigger}?.getBoundingClientRect().width <= 40`, 5000);
    await sleep(600);
    result.sidebarRail = await capture('sidebar-rail.png');
    checks.railMenuOpened = await openMenu();
    await sleep(400);
    result.railMenuBox = await exec(`(() => { const m = ${SEL.menu}?.getBoundingClientRect(); const t = ${SEL.trigger}?.getBoundingClientRect(); return m && t ? { menuLeft: Math.round(m.left), triggerRight: Math.round(t.right) } : null; })()`);
    checks.railMenuOpensRight = /** @type {any} */ (result.railMenuBox)?.menuLeft >= /** @type {any} */ (result.railMenuBox)?.triggerRight;
    result.railMenu = await capture('rail-menu.png');
    await pressEscape();
    checks.railMenuClosed = await waitFor(`${SEL.menu} === null`, 3000);
    checks.sidebarExpanded = await click(SEL.sidebarToggle)
      && await waitFor(`${SEL.trigger}?.getBoundingClientRect().width > 100`, 5000);
    // 等展开的动画走完，账号行停在最后的位置上再点。
    await sleep(800);

    // 6. 切换工作空间：原来的登录先留着；在登录层里按 Esc 取消，回到 DSH 的界面，还是原来的登录。
    log('6 切换工作空间后取消');
    checks.menuOpenedForSwitch = await openMenu();
    checks.clickedSwitch = await click(SEL.item('switchWorkspace'));
    checks.switchLayerOpened = await until(() => showing() === 'shell' && shell.layer().phase === 'card', 15_000);
    checks.keptLoginWhileSwitching = shell.account()?.status === 'signedIn';
    checks.switchPageLoaded = await waitInView(`document.readyState === 'complete' && ${byLabel('用户名、手机号或邮箱')}`, 30_000);
    escapeInView();
    checks.switchCancelledBackToDsh = await until(() => shell.layer().phase === 'closed', 10_000) && await dshWithRow('signedIn', 30_000);
    checks.stillSignedInAfterCancel = shell.account()?.status === 'signedIn';

    // 7. 退出登录：回到欢迎页并打开登录层；Esc 关掉登录层，停在欢迎页。
    log('7 退出登录');
    checks.menuOpenedForSignOut = await openMenu();
    checks.clickedSignOut = await click(SEL.item('signOut'));
    checks.signedOut = await until(() => shell.account()?.status === 'signedOut', 15_000);
    checks.layerAfterSignOut = await until(() => showing() === 'shell' && shell.layer().phase === 'card', 15_000);
    checks.loginPageAfterSignOut = await waitInView(`document.readyState === 'complete' && ${byLabel('用户名、手机号或邮箱')}`, 30_000);
    await sleep(1200);
    result.afterSignOut = await layerShot('after-sign-out.png');
    escapeInView();
    checks.escapeClosedLayer = await until(() => shell.layer().phase === 'closed' && shell.loginContents() === undefined, 10_000);
    checks.stayedOnWelcome = showing() === 'shell'
      && await exec(`!document.body.classList.contains('faded') && !document.getElementById('welcome').hidden`);
    await sleep(600);
    result.welcomeAfterEscape = await capture('welcome-after-escape.png');

    // 8. 「先不登录，直接进入」。
    log('8 先不登录，直接进入');
    checks.skipped = await exec(`(() => { const b = document.getElementById('skip'); if (!b || b.hidden) return false; b.click(); return true; })()`);
    checks.backToDshSignedOut = await dshWithRow('signedOut', 30_000);

    log(`完成：${JSON.stringify(checks)}`);
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  } finally {
    // 中途没过、还登录着：退出登录，免得在大家共用的联调环境里留下这次的登录。
    if (shell.account()?.status === 'signedIn') await shell.signOut().catch(() => {});
  }
  // 结果里不许有口令。
  const serialized = JSON.stringify(result);
  checks.noSecretInResult = !serialized.includes(admin.password);
  if (!checks.noSecretInResult) return { ok: false, error: '结果里出现了口令，不写出来' };
  return { ok: result.error === undefined && Object.values(checks).every(Boolean), ...result };
};
