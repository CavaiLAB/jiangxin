'use strict';

/**
 * DSH 界面里的账号行（plugins/desktop-account）和主进程之间的约定。不依赖 Electron，方便测试。
 *
 * DSH 的界面可能受模型左右，所以这条路给得很窄：
 *   - 读：只有展示用的四样（登录了没有、名字、工作空间、有没有管理端），没有令牌，也没有平台上的各种编号；
 *   - 动作：只有四个（登录、切换工作空间、打开管理端、退出登录），都是低风险的；
 *     预加载只在用户刚有过操作（navigator.userActivation.isActive）时才发，主进程再核发送方是主窗口的
 *     主框架、页面是本机的 DSH。
 */

/** DSH 界面能发的四个动作。 */
const ACCOUNT_ACTIONS = Object.freeze(/** @type {const} */ (['signIn', 'switchWorkspace', 'openAdmin', 'signOut']));

/** @typedef {typeof ACCOUNT_ACTIONS[number]} AccountAction */

/**
 * @param {unknown} value
 * @returns {value is AccountAction}
 */
function isAccountAction(value) {
  return typeof value === 'string' && /** @type {readonly string[]} */ (ACCOUNT_ACTIONS).includes(value);
}

/**
 * @typedef {object} BridgeView 给 DSH 界面里的账号行看的
 * @property {import('./session').AccountStatus} status
 * @property {string | null} name 登录的人的显示名
 * @property {string | null} workspace 工作空间的名字
 * @property {boolean} admin 菜单里有没有「打开管理端」
 */

/**
 * 从登录状态挑出账号行能看的那几样。
 * @param {import('./session').AccountView} view
 * @param {{ adminUrl: string | null }} options
 * @returns {BridgeView}
 */
function bridgeView(view, { adminUrl }) {
  const signedIn = view.status === 'signedIn';
  return {
    status: view.status,
    name: signedIn ? view.name : null,
    workspace: signedIn ? view.workspace : null,
    admin: signedIn && adminUrl !== null,
  };
}

/**
 * 一次调用是不是主窗口里本机 DSH 的界面发的：发送方是主窗口、是主框架（不是页面里嵌的子框架）、页面的源是本机 DSH。
 * @param {object} input
 * @param {boolean} input.fromMainWindow 发送方是主窗口的 webContents
 * @param {boolean} input.fromMainFrame 发送的框架是主窗口的主框架
 * @param {string | undefined} input.frameUrl 发送的框架现在的地址
 * @param {string | undefined} input.dshOrigin 本机 DSH 的源；还没起来是 undefined
 * @returns {boolean}
 */
function fromDshPage({ fromMainWindow, fromMainFrame, frameUrl, dshOrigin }) {
  if (!fromMainWindow || !fromMainFrame || frameUrl === undefined || dshOrigin === undefined) return false;
  try {
    return new URL(frameUrl).origin === dshOrigin;
  } catch {
    return false;
  }
}

module.exports = { ACCOUNT_ACTIONS, isAccountAction, bridgeView, fromDshPage };
