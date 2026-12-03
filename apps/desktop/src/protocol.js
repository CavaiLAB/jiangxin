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

/**
 * 校验外部经系统 URL 协议传进来的地址：只允许无参的 jiangxin://open（或其尾斜杠写法）。
 * @param {unknown} raw
 * @returns {boolean}
 */
function isAllowedProtocolUrl(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 64) return false;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  return parsed.protocol === `${PROTOCOL_SCHEME}:`
    && parsed.username === ''
    && parsed.password === ''
    && parsed.port === ''
    && parsed.hostname.toLowerCase() === 'open'
    && (parsed.pathname === '' || parsed.pathname === '/')
    && parsed.search === ''
    && parsed.hash === '';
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
  resolveLegalUrl,
  isCancelledError,
  createRateLimiter,
};
