'use strict';

/**
 * 客户端协议唤起、欢迎页法务链接白名单与外链限频的纯逻辑判断。不依赖 Electron，方便单测直接覆盖。
 *
 * 约束：
 *   - 自定义协议只认 jiangxin://open（或 jiangxin://open/），不收任何查询串、片段、路径或凭据；绝不注册 dsh://。
 *   - 欢迎页打开法务链接只认枚举键（'terms' | 'privacy'），由主进程映射为写死的 https 地址，不接受页面传任意地址。
 */

const { AccountError } = require('./account/errors');
const { LEGAL_LINKS, PROTOCOL_OPEN_URL, PROTOCOL_SCHEME } = require('./config');

const ALLOWED_PROTOCOL_RE = new RegExp(`^${PROTOCOL_SCHEME}:\\/\\/open\\/?$`, 'i');
const PROTOCOL_SCHEME_PREFIX_RE = new RegExp(`^\\s*${PROTOCOL_SCHEME}:`, 'i');

/**
 * 校验外部经系统 URL 协议传进来的地址：只允许严格的无参 ASCII 串 jiangxin://open（或尾斜杠写法），
 * 拒绝任何空白、控制字符、查询串、片段、用户信息、端口或路径段。
 * @param {unknown} raw
 * @returns {boolean}
 */
function isAllowedProtocolUrl(raw) {
  return typeof raw === 'string' && ALLOWED_PROTOCOL_RE.test(raw);
}

/**
 * 从 second-instance 传入的参数列表里找出合法的协议唤起地址（Windows/Linux 用）。
 * @param {unknown} argv
 * @returns {string | null}
 */
function findProtocolUrlInArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (isAllowedProtocolUrl(arg)) return /** @type {string} */ (arg);
  }
  return null;
}

/**
 * 判断 second-instance 参数列表里对自定义协议的处理结论：
 *   - 'allowed'：存在合法的 jiangxin://open 地址；
 *   - 'rejected'：存在 jiangxin: 开头的参数但格式不被允许（应记录日志并忽略，不抢前台）；
 *   - 'none'：普通的二次启动（非协议唤起）。
 * @param {unknown} argv
 * @returns {'allowed' | 'rejected' | 'none'}
 */
function classifyProtocolArgv(argv) {
  if (!Array.isArray(argv)) return 'none';
  let sawScheme = false;
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    if (isAllowedProtocolUrl(arg)) return 'allowed';
    if (PROTOCOL_SCHEME_PREFIX_RE.test(arg)) sawScheme = true;
  }
  return sawScheme ? 'rejected' : 'none';
}

/**
 * 把欢迎页传来的法务链接键映射成固定 https 地址；不认识的键一律回 null。
 * @param {unknown} kind
 * @returns {string | null}
 */
function resolveLegalUrl(kind) {
  if (kind === 'terms') return LEGAL_LINKS.terms;
  if (kind === 'privacy') return LEGAL_LINKS.privacy;
  return null;
}

/**
 * 登录失败是不是用户主动取消。
 * @param {unknown} error
 * @returns {boolean}
 */
function isCancelledError(error) {
  return error instanceof AccountError && error.code === 'cancelled';
}

/**
 * 固定时间窗的简单限频器（用于限制打开系统浏览器的外链频率）。
 * @param {{ limit: number, windowMs: number, now?: () => number }} options
 * @returns {() => boolean}
 */
function createRateLimiter({ limit, windowMs, now = Date.now }) {
  /** @type {number[]} */
  const stamps = [];
  return () => {
    const current = now();
    while (stamps.length > 0 && current - stamps[0] >= windowMs) stamps.shift();
    if (stamps.length >= limit) return false;
    stamps.push(current);
    return true;
  };
}

module.exports = {
  PROTOCOL_SCHEME,
  PROTOCOL_OPEN_URL,
  LEGAL_LINKS,
  isAllowedProtocolUrl,
  findProtocolUrlInArgv,
  classifyProtocolArgv,
  resolveLegalUrl,
  isCancelledError,
  createRateLimiter,
};
