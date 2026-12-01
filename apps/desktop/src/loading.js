'use strict';

/*
 * 启动页的页面脚本：状态由地址里的参数给出（state=starting|failed|login、name、message）。
 *
 * state=login 是没登录时的入口：「登录」和「先不登录，直接进入」。文字和登录状态都向主进程要
 * （window.jxShell，见 preload.js）；页面只知道登录了没有，碰不到令牌。选完以后由主进程换页。
 */

(() => {
  const params = new URLSearchParams(location.search);
  const name = params.get('name') ?? '';
  const state = params.get('state');
  const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  byId('name').textContent = name;

  if (state === 'failed') {
    document.title = `${name} 无法启动`;
    byId('status').textContent = '没能启动。可以从菜单「帮助 → 打开日志目录」查看日志。';
    byId('bar').hidden = true;
    const detail = byId('detail');
    detail.textContent = params.get('message') ?? '';
    detail.hidden = detail.textContent === '';
    return;
  }
  if (state !== 'login' || window.jxShell === undefined) {
    document.title = `${name} 正在启动`;
    return;
  }

  document.title = name;
  byId('bar').hidden = true;
  byId('status').hidden = true;

  void (async () => {
    const shell = window.jxShell;
    const info = await shell.gate();
    if (info === null) return;
    const text = info.text;
    document.documentElement.lang = info.lang === 'zh' ? 'zh-CN' : 'en';
    byId('status').textContent = text.gateTitle;
    byId('status').hidden = false;
    byId('sign-in').textContent = text.gateSignIn;
    byId('skip').textContent = text.gateSkip;
    byId('gate-hint').textContent = text.gateHint;
    byId('waiting-text').textContent = text.gateWaiting;
    byId('cancel').textContent = text.gateCancel;

    const note = byId('gate-note');
    const showNote = (/** @type {string | undefined} */ message) => {
      note.textContent = message ?? '';
      note.hidden = note.textContent === '';
    };
    /** 按登录状态切两块：选择（登录 / 先不登录），或者等浏览器。 */
    const render = (/** @type {{ status: string, reason: string | null }} */ view) => {
      const waiting = view.status === 'signingIn';
      byId('gate').hidden = waiting;
      byId('waiting').hidden = !waiting;
      if (view.reason === 'offline') showNote(text.gateOffline);
      else if (view.reason === 'expired') showNote(text.gateExpired);
    };

    byId('sign-in').addEventListener('click', async () => {
      showNote(undefined);
      const result = await shell.signIn();
      // 成了以后主进程会换页；没成就把原因写在按钮上面（自己点的取消不用说）。
      if (result.ok !== true && result.cancelled !== true) showNote(result.message);
    });
    byId('skip').addEventListener('click', () => { void shell.enter(); });
    byId('cancel').addEventListener('click', () => { void shell.cancelSignIn(); });
    shell.onAccountChange(render);
    render(info.view);
    byId('sign-in').focus();
    // 给自检用：入口已经画好。
    document.documentElement.dataset.ready = 'true';
  })();
})();
