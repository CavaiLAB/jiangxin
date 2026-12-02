'use strict';

/**
 * 主窗口里的登录层：哪些跳转放行、启动页上画什么、视图放在哪。不依赖 Electron，方便测试。
 *
 * 登录层是主窗口上叠的一个透明底的视图，装平台的授权页（授权地址带 display=popup，认证页据此排成
 * 透明底、卡片居中的紧凑版）。底下的启动页画背景和顶部条：左边让出红绿灯、是拖动区，右边是关闭按钮。
 * 视图里只认平台自己的页面、企业 SSO 的 https 页面和这次登录的本机回调；别的一律拦下。
 * Electron 那一层在 login-view.js。
 */

const { t } = require('./account/messages');

/** 顶部条的高度。登录层的视图从它下面开始，顶部条始终是启动页自己的。 */
const TOP_BAR_HEIGHT = 44;

/**
 * 登录层视图的位置：窗口内容区去掉顶部条。
 * @param {{ width: number, height: number }} content 窗口内容区的大小
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
function viewBounds({ width, height }) {
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height) - TOP_BAR_HEIGHT);
  return { x: 0, y: TOP_BAR_HEIGHT, width: w, height: h };
}

/**
 * 平台自己的源：身份服务（授权、认证页、确认页都在它上面）和网关。照常走，顶部条不另外提示。
 * @param {{ issuer: string, gateway: string }} config
 * @returns {string[]}
 */
function platformOrigins({ issuer, gateway }) {
  return [...new Set([new URL(issuer).origin, new URL(gateway).origin])];
}

/**
 * 管理端的地址：平台的网关上 /admin/（匠心的前端宿主把管理端挂在这里）。配置里没有网关就是 null，侧栏不显示「打开管理端」。
 * @param {{ gateway: string } | null} config
 * @returns {string | null}
 */
function adminUrl(config) {
  if (config === null) return null;
  try {
    const gateway = new URL(config.gateway);
    if (gateway.protocol !== 'https:' && gateway.protocol !== 'http:') return null;
    return new URL('/admin/', gateway.origin).href;
  } catch {
    return null;
  }
}

/**
 * @typedef {{ kind: 'platform' }
 *   | { kind: 'callback' }
 *   | { kind: 'sso', host: string }
 *   | { kind: 'frame' }
 *   | { kind: 'block', reason: 'invalid' | 'scheme' | 'insecure' }} Navigation
 *   platform：平台自己的页面；callback：这次登录的本机回调；sso：别的 https 源（企业 SSO 的登录页）；
 *   frame：页面里的子框架可以去的地方；block：拦下。
 */

/**
 * 登录层里的一次跳转怎么处理。
 *
 * 主框架：
 *   - 这次登录的本机回调（源和路径都对上）→ callback：视图先藏起来，回调照常落到本机端口；
 *   - 平台自己的源 → platform；
 *   - 别的 https 源 → sso：放行，顶部条显示「企业登录 · 主机名」和「在浏览器中登录」；
 *   - 别的一律拦：不是 https 的（insecure），file:、javascript:、data:、自定义协议（scheme），解析不了的（invalid）。
 * 子框架（比如认证页里嵌的第三方扫码框）：https、平台自己的源、about:blank 与 about:srcdoc 放行，别的拦。
 * @param {object} input
 * @param {string} input.url
 * @param {string[]} input.origins 平台自己的源（platformOrigins）
 * @param {string | undefined} input.redirectUri 这次登录的本机回调地址；还不知道时不给
 * @param {boolean} [input.mainFrame] 是不是主框架，缺省是
 * @returns {Navigation}
 */
function classifyNavigation({ url, origins, redirectUri, mainFrame = true }) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return { kind: 'block', reason: 'invalid' };
  }
  if (!mainFrame) {
    if (target.protocol === 'https:' || origins.includes(target.origin) || target.href === 'about:blank' || target.href === 'about:srcdoc') {
      return { kind: 'frame' };
    }
    return { kind: 'block', reason: target.protocol === 'http:' ? 'insecure' : 'scheme' };
  }
  if (redirectUri !== undefined && isCallback(target, redirectUri)) return { kind: 'callback' };
  if (origins.includes(target.origin)) return { kind: 'platform' };
  if (target.protocol === 'https:' && target.hostname !== '') return { kind: 'sso', host: target.hostname };
  return { kind: 'block', reason: target.protocol === 'http:' ? 'insecure' : 'scheme' };
}

/**
 * @param {URL} target
 * @param {string} redirectUri
 * @returns {boolean}
 */
function isCallback(target, redirectUri) {
  let expected;
  try {
    expected = new URL(redirectUri);
  } catch {
    return false;
  }
  return target.origin === expected.origin && target.pathname === expected.pathname;
}

/**
 * 新窗口里要打开的地址交不交给系统浏览器：只交 http 和 https（协议、隐私政策之类的链接）。
 * @param {string} url
 * @returns {boolean}
 */
function opensInBrowser(url) {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * @typedef {'closed' | 'card' | 'sso' | 'completing' | 'browser'} LayerPhase
 *   closed：没开登录层（欢迎页）；card：视图里是平台的认证页；sso：视图里是企业 SSO 的页面；
 *   completing：视图跳到了本机回调，已藏起来，正在换令牌；browser：改在系统浏览器里登录，等它回来。
 *
 * @typedef {object} LayerState
 * @property {LayerPhase} phase
 * @property {string | null} host sso 时的主机名
 * @property {string | null} notice 上一次没成的原因（回到卡片时显示在顶部条中间）
 */

/** @type {LayerState} */
const CLOSED = Object.freeze({ phase: 'closed', host: null, notice: null });

/**
 * @typedef {object} ShellLayerModel 启动页照着画的东西，文字已经按语言挑好
 * @property {boolean} faded 欢迎页的文字淡出、只留背景
 * @property {string | null} title 顶部条中间的标题
 * @property {string | null} notice 顶部条中间的提示（上一次没成的原因）
 * @property {boolean} close 顶部条右边有没有关闭按钮（Esc 同样有效）
 * @property {string | null} closeLabel 关闭按钮的无障碍名称
 * @property {string | null} openInBrowser 顶部条右边「在浏览器中登录」的文字；没有就是 null
 * @property {string | null} status 页面中间的一句状态（正在登录…）
 * @property {{ text: string, cancel: string } | null} waiting 改在系统浏览器里登录时的说明和取消按钮
 */

/**
 * 启动页上按登录层的状态画什么。
 * @param {LayerState} state
 * @param {import('./account/messages').Lang} lang
 * @returns {ShellLayerModel}
 */
function shellLayerModel(state, lang) {
  /** @type {ShellLayerModel} */
  const model = { faded: false, title: null, notice: null, close: false, closeLabel: null, openInBrowser: null, status: null, waiting: null };
  switch (state.phase) {
    case 'card':
      return { ...model, faded: true, notice: state.notice, close: true, closeLabel: t(lang, 'layerClose') };
    case 'sso':
      return {
        ...model, faded: true, close: true, closeLabel: t(lang, 'layerClose'),
        title: t(lang, 'layerSsoTitle', { host: state.host ?? '' }), openInBrowser: t(lang, 'layerOpenInBrowser'),
      };
    case 'completing':
      return { ...model, faded: true, close: true, closeLabel: t(lang, 'layerClose'), status: t(lang, 'layerCompleting') };
    case 'browser':
      return { ...model, faded: true, waiting: { text: t(lang, 'gateWaiting'), cancel: t(lang, 'gateCancel') } };
    default:
      return model;
  }
}

/**
 * 一次登录没成以后怎么办：回到卡片（重新开一次授权，原因显示在顶部条），还是关掉登录层、把原因写在欢迎页上。
 *
 * 在认证页上走过一遍才出的错（确认页上点了拒绝、回调或令牌校验不过、平台拒绝）回到卡片，人可以马上再试；
 * 连授权页都没打开就出的错（连不上平台、本机端口被占）、等太久超时，再开一次多半还是一样，关掉登录层。
 * 取消不用说。
 * @param {unknown} error
 * @returns {'retry' | 'close' | 'cancelled'}
 */
function afterFailure(error) {
  const code = /** @type {{ code?: unknown }} */ (error)?.code;
  if (code === 'cancelled') return 'cancelled';
  if (code === 'denied' || code === 'issuer_mismatch' || code === 'rejected' || code === 'bad_response') return 'retry';
  return 'close';
}

module.exports = {
  TOP_BAR_HEIGHT,
  CLOSED,
  viewBounds,
  platformOrigins,
  adminUrl,
  classifyNavigation,
  opensInBrowser,
  shellLayerModel,
  afterFailure,
};
