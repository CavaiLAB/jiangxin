'use strict';

/**
 * 主窗口的预加载脚本（沙箱里跑，只能用 electron 的一小部分，不能引用自己的其他文件）。
 *
 * 给 DSH 的界面暴露 jiangxinDesktop：几项只读信息（品牌包 plugins/brand-theme 显示版本用）；
 * 配了平台地址时再加 account（侧栏底部的账号行 plugins/desktop-account 用）。
 * 客户端版本来自主进程的 app.getVersion()，经启动参数交过来；不拿 Electron 自己的版本号冒充客户端版本。
 *
 * account 这条路给得很窄（DSH 的界面可能受模型左右）：读到的只有展示用的信息，没有令牌；
 * 四个动作只在用户刚有过操作（navigator.userActivation.isActive）时才发给主进程，
 * 主进程再核一遍发送方是主窗口的主框架、页面是本机的 DSH（src/account/bridge.js）。
 *
 * 给壳自己的启动页（file: 协议）暴露 jxShell：欢迎页上的登录入口和登录层的顶部条用的几个调用。
 *
 * 注意：这里有意不去模仿上游桌面壳的预加载对象（dshDesktop 等）。那是上游内部接口，
 * 半套模仿会让 Web 客户端误以为自己在上游桌面壳里。
 */

const { contextBridge, ipcRenderer } = require('electron');

/**
 * @param {string} prefix
 * @returns {string | undefined}
 */
function readArg(prefix) {
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit === undefined ? undefined : hit.slice(prefix.length);
}

/**
 * 用户刚有过操作（点击、按键）没有。页面脚本自己调用、或者过了几秒才调用的都不算。
 * @returns {boolean}
 */
function userActivated() {
  try {
    return globalThis.navigator?.userActivation?.isActive === true;
  } catch {
    return false;
  }
}

/** @type {Record<string, unknown>} */
const desktop = {
  /** 壳的种类：thin 表示薄壳（窗口里装的是 DSH 的 Web 界面）。 */
  shell: 'thin',
  platform: process.platform,
  /** app.getVersion() 的原值。没注入产品版本号时是包自己的内部版本号。 */
  appVersion: readArg('--jx-app-version='),
  /** 给人看的版本：合规的产品版本号，或者「本地开发」。 */
  displayVersion: readArg('--jx-display-version='),
  /** 里面跑的 DSH 版本。 */
  dshVersion: readArg('--jx-dsh-version='),
};

if (location.protocol !== 'file:' && readArg('--jx-account=') === '1') {
  /**
   * 一个动作：用户刚有过操作才发，不然直接答没发。
   * @param {string} name
   * @returns {() => Promise<unknown>}
   */
  const action = (name) => () => {
    if (!userActivated()) return Promise.resolve({ ok: false, reason: 'no-user-activation' });
    return ipcRenderer.invoke('jx-desktop:account-action', name);
  };
  desktop.account = Object.freeze({
    /** 当前的账号：{ status, name, workspace, admin }。没有令牌。 */
    get: () => ipcRenderer.invoke('jx-desktop:account-get'),
    /**
     * 账号变了叫一声。返回取消订阅的函数。
     * @param {(view: unknown) => void} listener
     * @returns {() => void}
     */
    subscribe: (listener) => {
      if (typeof listener !== 'function') return () => {};
      const handler = (/** @type {unknown} */ _event, /** @type {unknown} */ view) => {
        try {
          listener(view);
        } catch {
          // 页面自己的错误不影响别的订阅。
        }
      };
      ipcRenderer.on('jx-desktop:account-changed', handler);
      return () => {
        ipcRenderer.removeListener('jx-desktop:account-changed', handler);
      };
    },
    signIn: action('signIn'),
    switchWorkspace: action('switchWorkspace'),
    openAdmin: action('openAdmin'),
    signOut: action('signOut'),
  });
}

contextBridge.exposeInMainWorld('jiangxinDesktop', Object.freeze(desktop));

/**
 * 启动页上的登录入口和登录层的顶部条用的几个调用。只在壳自己的页面（file: 协议的启动页）里才有；
 * DSH 的界面里没有这个对象，主进程收到调用时也会再核一遍是不是启动页发的。
 * 页面拿到的只有展示用的信息（登录了没有、叫什么、哪个工作空间），拿不到任何令牌。
 */
if (location.protocol === 'file:') {
  /**
   * 订阅主进程发来的一种事件。
   * @param {string} channel
   * @returns {(listener: (value: unknown) => void) => void}
   */
  const on = (channel) => (listener) => {
    ipcRenderer.on(channel, (_event, value) => listener(value));
  };
  contextBridge.exposeInMainWorld('jxShell', Object.freeze({
    /** 文字、当前的登录状态和登录层的状态。 */
    gate: () => ipcRenderer.invoke('jx-shell:gate'),
    /** 打开登录层（窗口里的登录）。 */
    openLogin: () => ipcRenderer.invoke('jx-shell:open-login'),
    /** 关掉登录层：取消这次登录（顶部条的关闭按钮、Esc）。 */
    closeLogin: () => ipcRenderer.invoke('jx-shell:close-login'),
    /** 企业登录页在窗口里走不通时，改在系统浏览器里登录。 */
    openInBrowser: () => ipcRenderer.invoke('jx-shell:login-in-browser'),
    /** 取消在系统浏览器里的那次登录。 */
    cancelSignIn: () => ipcRenderer.invoke('jx-shell:cancel-sign-in'),
    /** 先不登录，直接进入。 */
    enter: () => ipcRenderer.invoke('jx-shell:enter'),
    /** 登录状态变了的时候叫一声。 */
    onAccountChange: on('jx-shell:account-changed'),
    /** 登录层的状态变了的时候叫一声（顶部条、欢迎页的文字要跟着变）。 */
    onLayerChange: on('jx-shell:layer'),
  }));
}
