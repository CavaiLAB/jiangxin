'use strict';

/**
 * 登录时临时开在本机回环地址上的回调服务（RFC 8252 第 7.3 节）。不依赖 Electron。
 *
 * 只听 127.0.0.1，只认回调路径（以及开发期登录成功后的临时 /open 唤起路径）、只认 GET；
 * 等到带着本次 state 的那一个请求就交给调用方，调用方换完令牌后再决定给浏览器显示「登录成功」还是「没有成功」。
 *
 * 成功页画成居中白卡（品牌标识、绿勾「登录成功」、「请返回 匠心 继续使用」、全宽「打开 匠心」按钮），
 * 打包版按钮走 jiangxin://open 协议唤起客户端，开发期未注册协议时回退为带一次性随机令牌的本机 /open 接口。
 * 用完必须 close()，端口不留着。
 */

const crypto = require('node:crypto');
const http = require('node:http');

const { isAllowedProtocolUrl } = require('../protocol');
const { AccountError } = require('./errors');

const HOST = '127.0.0.1';
/** 开发期登录成功后保留 /open 唤起端点的默认时长（毫秒）。 */
const DEFAULT_OPEN_GRACE_MS = 2 * 60_000;
/** 单次登录成功页最多允许经 /open 唤起应用的次数。 */
const MAX_HANDOFF_OPENS = 10;

/**
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);
}

/**
 * 只允许安全的「打开客户端」链接：无参的 jiangxin://open 协议地址，或同源相对路径 /open?token=...。
 * @param {string | undefined} href
 * @returns {string | null}
 */
function safeOpenHref(href) {
  if (typeof href !== 'string' || href === '') return null;
  if (isAllowedProtocolUrl(href)) return href;
  if (/^\/open\?token=[A-Za-z0-9_-]{32,128}$/.test(href)) return href;
  return null;
}

/**
 * 常量时间比对两个字符串。
 * @param {string} actual
 * @param {string} expected
 * @returns {boolean}
 */
function fixedEqual(actual, expected) {
  const left = Buffer.from(actual, 'utf8');
  const right = Buffer.from(expected, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * 回调页。一张静态页，不带脚本，不引用任何外部资源，纯 HTML + 内联 CSS/SVG。
 * @param {{ lang: string, kind?: PageKind, brand?: string, title: string, heading: string, body: string, openLabel?: string, openHref?: string }} page
 * @returns {string}
 */
function renderPage({ lang, kind = 'done', brand = '匠心', title, heading, body, openLabel, openHref }) {
  const safeHref = kind === 'done' ? safeOpenHref(openHref) : null;
  const cta = safeHref !== null && typeof openLabel === 'string' && openLabel !== ''
    ? `<a class="cta" href="${escapeHtml(safeHref)}">${escapeHtml(openLabel)}</a>`
    : '';
  const statusIcon = kind === 'done'
    ? '<span class="badge ok" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg></span>'
    : '<span class="badge err" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/></svg></span>';
  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(lang)}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    '<style>',
    ':root { color-scheme: light dark; --bg-a: #f4fbfa; --bg-b: #f7faff; --grid: rgba(22, 100, 255, 0.045); --card: #ffffff; --card-border: rgba(15, 23, 42, 0.06); --shadow: 0 24px 64px rgba(15, 23, 42, 0.08); --fg: #111827; --muted: #6b7280; --ok: #16a34a; --err: #dc2626; --cta-bg: #111827; --cta-hover: #1f2937; --cta-fg: #ffffff; }',
    '@media (prefers-color-scheme: dark) { :root { --bg-a: #11161b; --bg-b: #16181f; --grid: rgba(56, 189, 248, 0.06); --card: #1d2027; --card-border: rgba(255, 255, 255, 0.08); --shadow: 0 24px 64px rgba(0, 0, 0, 0.45); --fg: #f3f4f6; --muted: #9ca3af; --ok: #22c55e; --err: #f87171; --cta-bg: #f3f4f6; --cta-hover: #e5e7eb; --cta-fg: #111827; } }',
    '* { box-sizing: border-box; }',
    'html, body { height: 100%; margin: 0; }',
    'body { background: radial-gradient(circle at 20% 20%, var(--bg-a), transparent 60%), radial-gradient(circle at 80% 80%, var(--bg-b), transparent 60%), linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px), var(--bg-a); background-size: auto, auto, 32px 32px, 32px 32px, auto; color: var(--fg); font: 15px/1.6 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif; display: flex; align-items: center; justify-content: center; padding: 24px; }',
    '.card { width: 100%; max-width: 440px; min-height: 400px; background: var(--card); border: 1px solid var(--card-border); border-radius: 22px; box-shadow: var(--shadow); padding: 56px 40px 48px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }',
    '.brand { display: inline-flex; align-items: center; gap: 12px; margin-bottom: 56px; }',
    '.mark { width: 42px; height: 42px; border-radius: 12px; background: linear-gradient(135deg, #1664ff 0%, #12b8d0 55%, #2fd4c8 100%); display: inline-flex; align-items: center; justify-content: center; color: #ffffff; box-shadow: 0 8px 20px rgba(22, 100, 255, 0.22); flex-shrink: 0; }',
    '.brand-name { font-size: 22px; font-weight: 700; letter-spacing: 0.4px; color: var(--fg); }',
    '.status-row { display: inline-flex; align-items: center; justify-content: center; gap: 10px; margin: 0; }',
    '.badge { width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: #ffffff; flex-shrink: 0; }',
    '.badge.ok { background: var(--ok); }',
    '.badge.err { background: var(--err); }',
    'h1 { font-size: 20px; font-weight: 600; margin: 0; color: var(--fg); }',
    '.sub { margin: 10px 0 0; font-size: 14px; color: var(--muted); }',
    '.cta { margin-top: 32px; display: inline-flex; align-items: center; justify-content: center; width: 100%; height: 48px; border-radius: 12px; background: var(--cta-bg); color: var(--cta-fg); font-size: 15px; font-weight: 600; text-decoration: none; transition: background-color 140ms ease, transform 120ms ease; }',
    '.cta:hover { background: var(--cta-hover); }',
    '.cta:active { transform: scale(0.99); }',
    '.cta:focus-visible { outline: 2px solid #1664ff; outline-offset: 3px; }',
    '@media (max-width: 480px) { .card { padding: 44px 24px 36px; min-height: 360px; } .brand { margin-bottom: 42px; } }',
    '</style>',
    '</head>',
    '<body>',
    '<main class="card">',
    '<div class="brand">',
    '<span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg></span>',
    `<span class="brand-name">${escapeHtml(brand)}</span>`,
    '</div>',
    `<div class="status-row">${statusIcon}<h1>${escapeHtml(heading)}</h1></div>`,
    `<p class="sub">${escapeHtml(body)}</p>`,
    cta,
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/**
 * 按浏览器的语言偏好挑中文还是英文：第一个偏好是中文就用中文，否则英文；没给就用中文。
 * @param {string | undefined} acceptLanguage
 * @returns {'zh' | 'en'}
 */
function pickLanguage(acceptLanguage) {
  if (acceptLanguage === undefined || acceptLanguage.trim() === '') return 'zh';
  return /^\s*zh\b/i.test(acceptLanguage) ? 'zh' : 'en';
}

/**
 * @param {http.Server} server
 * @param {number} port
 * @returns {Promise<void>}
 */
function listenOn(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (/** @type {Error} */ error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ host: HOST, port, exclusive: true });
  });
}

/**
 * @typedef {'done' | 'failed' | 'denied' | 'stale'} PageKind
 * @typedef {{ kind?: PageKind, brand?: string, title: string, heading: string, body: string, openLabel?: string }} PageContent
 * @typedef {(kind: PageKind, lang: 'zh' | 'en') => PageContent} PageText
 * @typedef {{ params: URLSearchParams, respond: (kind: 'done' | 'failed' | 'denied') => void }} LoopbackCallback
 */

/**
 * 开回调服务。
 * @param {object} input
 * @param {number[]} input.ports 候选端口；空数组表示由系统分配
 * @param {string} input.path 回调路径，比如 /callback
 * @param {PageText} input.pageText 回调页上的文字
 * @param {string} [input.openUrl] 打包版按钮用的协议地址（如 jiangxin://open）；给定后不保留开发期 /open 窗口
 * @param {() => void} [input.onOpen] 开发期未注册系统协议时，浏览器点「打开 匠心」触发的本机唤起回调
 * @param {number} [input.openGraceMs] 开发期保留 /open 的宽限时长（毫秒），缺省 2 分钟
 * @returns {Promise<{
 *   port: number,
 *   redirectUri: string,
 *   hasHandoff: () => boolean,
 *   waitForCallback: (options: { state: string, timeoutMs: number, signal?: AbortSignal }) => Promise<LoopbackCallback>,
 *   close: () => Promise<void>,
 * }>}
 * @throws {AccountError} no_port：候选端口都被占用
 */
async function startLoopback({ ports, path, pageText, openUrl, onOpen, openGraceMs = DEFAULT_OPEN_GRACE_MS }) {
  const safeProtocolUrl = isAllowedProtocolUrl(openUrl) ? openUrl : undefined;
  /** @type {{ state: string, resolve: (callback: LoopbackCallback) => void } | undefined} */
  let waiter;
  /** 已经交出去、还没答复浏览器的那个请求。close() 时要替它收尾。 */
  /** @type {(() => void) | undefined} */
  let finishPending;
  /** 开发期登录成功后签发的 /open 随机令牌；只在无协议地址且提供了 onOpen 时启用。 */
  /** @type {string | undefined} */
  let handoffToken;
  let handoffUses = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let handoffTimer;

  /**
   * @param {http.ServerResponse} response
   * @param {number} status
   * @param {PageKind} kind
   * @param {'zh' | 'en'} lang
   * @param {string | undefined} openHref
   */
  const send = (response, status, kind, lang, openHref = undefined) => {
    if (response.writableEnded) return;
    const body = renderPage({ lang: lang === 'zh' ? 'zh-CN' : 'en', kind, ...pageText(kind, lang), openHref });
    response.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      Connection: 'close',
    });
    response.end(body);
  };

  /** @type {number} */
  let boundPort = 0;
  const server = http.createServer((request, response) => {
    const plain = (/** @type {number} */ status) => {
      /** @type {import('node:http').OutgoingHttpHeaders} */
      const headers = { 'Cache-Control': 'no-store', Connection: 'close' };
      if (status !== 204) headers['Content-Length'] = 0;
      if (status === 405) headers.Allow = 'GET';
      response.writeHead(status, headers);
      response.end();
    };
    // 只认发给本机这个端口的请求：别的 Host 一律不理（挡住借域名解析指到本机的页面）。
    if (request.headers.host !== `${HOST}:${String(boundPort)}`) return plain(400);
    // 只接受 origin-form 相对路径（拒绝绝对 URI 或协议相对路径 //evil.com/...）。
    if (typeof request.url !== 'string' || !request.url.startsWith('/') || request.url.startsWith('//')) return plain(400);
    let url;
    try {
      url = new URL(request.url, `http://${HOST}:${String(boundPort)}`);
    } catch {
      return plain(400);
    }

    // 开发期成功页里的「打开 匠心」按钮：经带随机令牌的同源 GET /open 拉起客户端窗口。
    if (url.pathname === '/open' && handoffToken !== undefined) {
      if (request.method !== 'GET') return plain(405);
      const fetchSite = request.headers['sec-fetch-site'];
      if (typeof fetchSite === 'string' && fetchSite !== 'same-origin' && fetchSite !== 'none') return plain(403);
      const tokens = url.searchParams.getAll('token');
      if (tokens.length !== 1 || !fixedEqual(tokens[0], handoffToken)) return plain(403);
      if (handoffUses >= MAX_HANDOFF_OPENS) return plain(429);
      handoffUses += 1;
      try {
        onOpen?.();
      } catch {
        // 唤起回调异常不影响浏览器停留在成功页。
      }
      return plain(204);
    }

    if (url.pathname !== path) return plain(404);
    if (request.method !== 'GET') return plain(405);

    const lang = pickLanguage(request.headers['accept-language']);
    const states = url.searchParams.getAll('state');
    // state 对不上的请求不是这一次登录的回调（旧标签页，或者别的程序在试探）：答一张「已失效」，继续等真正的那一个。
    if (waiter === undefined || states.length !== 1 || !fixedEqual(states[0], waiter.state)) return send(response, 400, 'stale', lang);

    const { resolve } = waiter;
    waiter = undefined;
    finishPending = () => send(response, 400, 'failed', lang);
    resolve({
      params: url.searchParams,
      respond: (kind) => {
        if (closed || response.writableEnded) return;
        finishPending = undefined;
        /** @type {string | undefined} */
        let openHref;
        if (kind === 'done') {
          if (safeProtocolUrl !== undefined) {
            openHref = safeProtocolUrl;
          } else if (typeof onOpen === 'function' && openGraceMs > 0) {
            handoffToken = crypto.randomBytes(32).toString('base64url');
            openHref = `/open?token=${handoffToken}`;
            handoffTimer = setTimeout(() => { void close(); }, openGraceMs);
            handoffTimer.unref();
          }
        }
        send(response, kind === 'done' ? 200 : 400, kind, lang, openHref);
      },
    });
  });
  // 回调只是一次很小的 GET，不需要长连接，也不给慢请求留时间。
  server.keepAliveTimeout = 0;
  server.headersTimeout = 10_000;
  server.requestTimeout = 10_000;
  server.maxHeadersCount = 64;

  let bound = false;
  for (const port of ports.length === 0 ? [0] : ports) {
    try {
      await listenOn(server, port);
      bound = true;
      break;
    } catch (error) {
      const code = /** @type {NodeJS.ErrnoException} */ (error).code;
      // 被占用（或者这个端口不让用）就换下一个候选；别的错误不是换端口能解决的。
      if (code !== 'EADDRINUSE' && code !== 'EACCES') throw new AccountError('unavailable', `本机回调服务没能启动：${String(code)}`, { cause: error });
    }
  }
  if (!bound) throw new AccountError('no_port', `候选的本机回调端口都被占用了：${ports.join('、')}`);
  boundPort = /** @type {import('node:net').AddressInfo} */ (server.address()).port;

  let closed = false;
  /** @type {(() => void) | undefined} */
  let stopWaiting;
  const close = async () => {
    if (closed) return;
    closed = true;
    clearTimeout(handoffTimer);
    handoffTimer = undefined;
    handoffToken = undefined;
    stopWaiting?.();
    finishPending?.();
    finishPending = undefined;
    await new Promise((resolve) => {
      server.close(() => resolve(undefined));
      // 还开着的连接（浏览器的预连接等）直接断掉，端口马上放出来。
      server.closeAllConnections();
    });
  };

  return {
    port: boundPort,
    redirectUri: `http://${HOST}:${String(boundPort)}${path}`,
    hasHandoff: () => !closed && handoffToken !== undefined,
    waitForCallback: ({ state, timeoutMs, signal }) =>
      new Promise((resolve, reject) => {
        if (closed) return reject(new AccountError('cancelled', '回调服务已经关了'));
        if (signal?.aborted) return reject(new AccountError('cancelled', '登录被取消了'));
        const cleanup = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          stopWaiting = undefined;
          waiter = undefined;
        };
        const onAbort = () => {
          cleanup();
          reject(new AccountError('cancelled', '登录被取消了'));
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(new AccountError('timeout', '等浏览器回调超时了'));
        }, timeoutMs);
        signal?.addEventListener('abort', onAbort, { once: true });
        stopWaiting = onAbort;
        waiter = {
          state,
          resolve: (callback) => {
            cleanup();
            resolve(callback);
          },
        };
      }),
    close,
  };
}

module.exports = { HOST, DEFAULT_OPEN_GRACE_MS, MAX_HANDOFF_OPENS, startLoopback, renderPage, pickLanguage };
