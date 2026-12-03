'use strict';

/**
 * 自检用的界面操作脚本：欢迎页（含服务条款与隐私政策链接）、侧栏账号行与跳过进入走一圈。
 *
 *   1. 欢迎页：标题、副标题、三枚标签、「登录」、「先不登录，直接进入」以及底部「服务条款」「隐私政策」链接完整可见；
 *   2. DSH 的界面上，侧栏底部是「未登录」加「登录」；页面不经人点、直接调账号接口时，预加载不发；
 *   3. 游客点「新对话」触发客户端登录，取消后能再次跳过回到 DSH。
 *
 * 系统浏览器的真实完整登录、成功页卡片「打开 匠心」与退出吊销由 scripts/e2e-dev-env.js 覆盖。
 */

const SEL = {
  row: (/** @type {'signedIn' | 'signedOut'} */ kind) => `document.querySelector('[data-jx-account="${kind}"]')`,
};

/**
 * @param {object} ctx 见 src/selftest.js
 * @param {Electron.WebContents} ctx.contents 主窗口
 * @param {(contents: Electron.WebContents, js: string, options?: { timeoutMs?: number, userGesture?: boolean }) => Promise<any>} ctx.evaluate
 * @param {(line: string) => void} ctx.log
 * @param {(expression: string, timeoutMs: number) => Promise<boolean>} ctx.waitFor
 * @param {(name: string) => Promise<unknown>} ctx.capture
 * @param {(ms: number) => Promise<void>} ctx.sleep
 * @param {any} ctx.shell 壳给的几个控制（main.js）
 */
module.exports = async function welcomeAndAccount({ contents, evaluate, log, waitFor, capture, sleep, shell }) {
  const exec = (/** @type {string} */ js) => evaluate(contents, js, { userGesture: false, timeoutMs: 15_000 });
  /** @type {Record<string, unknown>} */
  const result = {};
  /** @type {Record<string, boolean>} */
  const checks = {};
  result.checks = checks;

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
  const dismissNotice = () => exec(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const button = dialog && [...dialog.querySelectorAll('button')].find((b) => ['继续', 'Continue'].includes(b.innerText.trim()));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  const dshWithRow = async (/** @type {'signedIn' | 'signedOut'} */ kind, /** @type {number} */ timeoutMs) => {
    const ok = await until(() => showing() === 'dsh', timeoutMs) && await waitFor(`${SEL.row(kind)} !== null`, timeoutMs);
    await dismissNotice().catch(() => false);
    return ok;
  };
  const welcomeReady = () => until(async () => showing() === 'shell'
    && await exec(`document.documentElement.dataset.ready === 'true' && document.body.dataset.state === 'login'`), 15_000);

  const { app, BrowserWindow, shell: browser } = require('electron');
  const titlebar = process.env.JX_DESKTOP_TITLEBAR || app.commandLine.getSwitchValue('jx-titlebar') || 'hiddenInset';
  const inset = process.platform === 'darwin' && titlebar === 'hiddenInset';
  const openExternal = browser.openExternal;
  let browserRequests = 0;
  const cancelAndReenter = async () => {
    const cancelled = await exec(`(() => { const b = document.querySelector('#cancel'); if (!b?.getClientRects().length) return false; b.click(); return true; })()`)
      && await until(() => !shell.gate().waiting && shell.account()?.status === 'signedOut', 5000);
    if (!cancelled) return false;
    await exec("document.getElementById('skip').click()");
    return dshWithRow('signedOut', 30_000);
  };
  try {
    // 界面自检只记录壳发起的系统浏览器调用，保留真实的发现、登录等待与取消。
    browser.openExternal = async () => { browserRequests++; };
    log('1 欢迎页与法务链接');
    await shell.showWelcome();
    checks.welcomeShown = await welcomeReady();
    checks.welcomeTitlebar = await exec("document.body.classList.contains('inset')") === inset;
    if (inset) {
      const window = BrowserWindow.fromWebContents(contents);
      const point = window?.getWindowButtonPosition();
      checks.nativeWindowButtons = point?.x === 16 && point.y === 16
        && window.getBounds().y === window.getContentBounds().y;
    }
    await sleep(600);
    result.welcome = await capture('welcome.png');
    result.welcomeText = await exec(`({
      title: document.getElementById('welcome-title').textContent,
      lead: document.getElementById('welcome-lead').textContent,
      chips: ['chip-ask', 'chip-build', 'chip-improve'].map((id) => document.getElementById(id).textContent),
      signIn: document.getElementById('sign-in').textContent,
      skip: document.getElementById('skip').textContent,
      termsText: document.getElementById('legal-terms').textContent,
      termsHref: document.getElementById('legal-terms').getAttribute('href'),
      privacyText: document.getElementById('legal-privacy').textContent,
      privacyHref: document.getElementById('legal-privacy').getAttribute('href'),
    })`);
    const wt = /** @type {any} */ (result.welcomeText);
    checks.welcomeLegalLinks = wt?.termsHref === 'https://legal.deepsingularity.cn/legal/user-privacy-policy.html'
      && wt?.privacyHref === 'https://legal.deepsingularity.cn/legal/privacy-policy.html';

    log('2 点「先不登录，直接进入」并核对侧栏未登录账号行与激活门禁');
    checks.skipped = await exec(`(() => { const b = document.getElementById('skip'); if (!b || b.hidden) return false; b.click(); return true; })()`);
    checks.signedOutRow = await dshWithRow('signedOut', 30_000);
    if (inset) {
      checks.workspaceTitlebar = await exec(`(() => {
        const height = navigator.windowControlsOverlay.getTitlebarAreaRect().height;
        const toggle = document.querySelector('[data-sidebar-toggle]');
        return height > 0 && document.body.getBoundingClientRect().top === height
          && toggle?.getBoundingClientRect().top >= height
          && getComputedStyle(document.documentElement, '::before').webkitAppRegion === 'drag';
      })()`);
    }
    result.signedOutRow = await exec(`${SEL.row('signedOut')}?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
    result.sidebarSignedOut = await capture('sidebar-signed-out.png');
    result.withoutActivation = await evaluate(contents, 'window.jiangxinDesktop.account.signIn()', { userGesture: false });
    await sleep(400);
    checks.actionNeedsActivation = /** @type {any} */ (result.withoutActivation)?.reason === 'no-user-activation' && showing() === 'dsh';
    log('3 游客点击新对话触发登录，取消并回到工作区');
    const point = await exec(`(() => {
      const button = document.querySelector('[data-slot="sidebar.session.action"] button');
      if (!button) return null;
      const rect = button.getBoundingClientRect();
      const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2);
      return button.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    })()`);
    if (!point) throw new Error('未找到可点击的新对话按钮');
    contents.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 });
    contents.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 });
    checks.guestLogin = await until(() => showing() === 'shell' && shell.gate().waiting && browserRequests === 1, 15_000);
    if (!checks.guestLogin) throw new Error('点击业务控件后未进入浏览器登录等待状态');
    checks.canBrowseAfterCancel = await cancelAndReenter();

    // DSH 的 Web 组合在 macOS、Windows 注册了打开设置的默认快捷键。
    if (process.platform === 'darwin' || process.platform === 'win32') {
      log('4 游客按打开设置的全局快捷键，验证登录等待与取消');
      const modifiers = /** @type {Electron.KeyboardInputEvent['modifiers']} */ (['alt', process.platform === 'darwin' ? 'meta' : 'control']);
      contents.sendInputEvent({ type: 'keyDown', keyCode: ',', modifiers });
      contents.sendInputEvent({ type: 'keyUp', keyCode: ',', modifiers });
      checks.guestShortcutLogin = await until(() => showing() === 'shell' && shell.gate().waiting && browserRequests === 2, 15_000);
      if (!checks.guestShortcutLogin) throw new Error('设置快捷键未触发登录');
      checks.canBrowseAfterShortcut = await cancelAndReenter();
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  } finally {
    browser.openExternal = openExternal;
  }
  return { ok: result.error === undefined && Object.values(checks).every(Boolean), ...result };
};
