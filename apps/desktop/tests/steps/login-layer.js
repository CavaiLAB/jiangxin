'use strict';

/**
 * 自检用的界面操作脚本：欢迎页（含服务条款与隐私政策链接）、侧栏账号行与跳过进入走一圈。
 *
 *   1. 欢迎页：标题、副标题、三枚标签、「登录」、「先不登录，直接进入」以及底部「服务条款」「隐私政策」链接完整可见；
 *   2. DSH 的界面上，侧栏底部是「未登录」加「登录」；页面不经人点、直接调账号接口时，预加载不发；
 *   3. 欢迎页点「先不登录，直接进入」回到 DSH 界面。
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

  try {
    log('1 欢迎页与法务链接');
    await shell.showWelcome();
    checks.welcomeShown = await welcomeReady();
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
    result.signedOutRow = await exec(`${SEL.row('signedOut')}?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
    result.sidebarSignedOut = await capture('sidebar-signed-out.png');
    result.withoutActivation = await evaluate(contents, 'window.jiangxinDesktop.account.signIn()', { userGesture: false });
    await sleep(400);
    checks.actionNeedsActivation = /** @type {any} */ (result.withoutActivation)?.reason === 'no-user-activation' && showing() === 'dsh';
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  return { ok: result.error === undefined && Object.values(checks).every(Boolean), ...result };
};
