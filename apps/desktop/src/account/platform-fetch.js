'use strict';

/**
 * 发往平台（身份服务、网关）的请求怎么发。electron.js 把 Electron 的会话交进来，逻辑都在这里。
 *
 * 为什么要自己给 User-Agent：Electron 缺省的 User-Agent 里带着应用名，而应用名是中文的产品名。
 * 平台网关把请求转给后面的服务时，它的 HTTP 客户端只收 ASCII 的请求头，见到中文就整个请求作废，
 * 网关答 502，桌面端就列不出平台开放的模型。所以发往平台的请求一律带一个只含 ASCII 的 User-Agent。
 *
 * 这个文件不依赖 Electron，方便直接用 node --test 测。
 */

/** User-Agent 里的产品标识。只能用 ASCII，不能换成产品名。 */
const USER_AGENT_PRODUCT = 'JiangxinDesktop';

/** 发往平台的请求用的会话分区：只在内存里，不落盘。 */
const PLATFORM_PARTITION = 'jx-platform';

/**
 * 把一个版本号收成 User-Agent 里能放的样子：只留 HTTP 的 token 允许的字符（RFC 9110 第 5.6.2 节），
 * 收完是空的就写 0。
 * @param {unknown} value
 * @returns {string}
 */
function userAgentVersion(value) {
  const kept = typeof value === 'string' ? value.replace(/[^0-9A-Za-z!#$%&'*+.^_`|~-]/g, '') : '';
  return kept === '' ? '0' : kept;
}

/**
 * 发往平台的请求用的 User-Agent，例如 `JiangxinDesktop/2026.12.3 Electron/44.11.5`。
 * 没注入产品版本号的本机构建，app.getVersion() 是包自己的 0.0.0，照写。
 * @param {{ appVersion: unknown, electronVersion: unknown }} versions
 *   appVersion 取 app.getVersion()，electronVersion 取 process.versions.electron
 * @returns {string}
 */
function platformUserAgent({ appVersion, electronVersion }) {
  return `${USER_AGENT_PRODUCT}/${userAgentVersion(appVersion)} Electron/${userAgentVersion(electronVersion)}`;
}

/**
 * @typedef {object} PlatformSession Electron 会话里用到的两样
 * @property {typeof fetch} fetch
 * @property {(userAgent: string) => void} setUserAgent
 */

/**
 * 做一个发往平台的 fetch。
 *
 * - 会话第一次发请求时才取（Electron 要等应用就绪以后才能取会话），取到时把会话的 User-Agent 换掉；
 * - 每个请求再显式带上同一个 User-Agent：换会话的 User-Agent 和发请求走的是两条通道，
 *   第一个请求不一定赶得上，显式带上的不受这个影响；调用的一方给的 User-Agent 也被换掉；
 * - 不带、也不存任何 Cookie，不用缓存，调用的一方改不了这两样。
 * @param {object} input
 * @param {() => PlatformSession} input.session 取会话（主进程里是 session.fromPartition）
 * @param {() => string} input.userAgent 算 User-Agent（主进程里是 platformUserAgent）
 * @returns {typeof fetch}
 */
function createPlatformFetch({ session, userAgent }) {
  /** @type {{ ses: PlatformSession, ua: string } | undefined} */
  let ready;
  return (input, init) => {
    if (ready === undefined) {
      const ua = userAgent();
      const ses = session();
      ses.setUserAgent(ua);
      ready = { ses, ua };
    }
    // 传进来的是 Request 又没另给请求头时，保留它自己的请求头。
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('User-Agent', ready.ua);
    return ready.ses.fetch(input, { ...init, headers, credentials: 'omit', cache: 'no-store' });
  };
}

module.exports = { PLATFORM_PARTITION, USER_AGENT_PRODUCT, createPlatformFetch, platformUserAgent, userAgentVersion };
