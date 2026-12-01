'use strict';

/**
 * 登录时临时开在本机回环地址上的回调服务（RFC 8252 第 7.3 节）。不依赖 Electron。
 *
 * 只听 127.0.0.1，只认一个路径、只认 GET；等到带着本次 state 的那一个请求就交给调用方，
 * 调用方换完令牌后再决定给浏览器显示「已登录」还是「没有成功」。用完必须 close()，端口不留着。
 *
 * 端口两种给法都撑得住：给了候选端口就按顺序试，被占用就换下一个；没给就让系统分配一个空闲端口。
 */

const http = require('node:http');

const { AccountError } = require('./errors');

const HOST = '127.0.0.1';

/**
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);
}

/**
 * 回调页。一张静态页，不带脚本，不引用任何外部资源。
 * @param {{ lang: string, title: string, heading: string, body: string }} page
 * @returns {string}
 */
function renderPage({ lang, title, heading, body }) {
  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(lang)}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    '<style>',
    ':root { color-scheme: light dark; --bg: #ffffff; --fg: #16181d; --muted: #5b616e; }',
    '@media (prefers-color-scheme: dark) { :root { --bg: #1b1b1c; --fg: #f1f2f4; --muted: #a3a8b3; } }',
    'html, body { height: 100%; margin: 0; }',
    'body { background: var(--bg); color: var(--fg); font: 14px/1.6 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;',
    '  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 0 24px; text-align: center; }',
    'h1 { font-size: 20px; font-weight: 600; margin: 0; }',
    'p { margin: 0; color: var(--muted); }',
    '</style>',
    '</head>',
    '<body>',
    `<h1>${escapeHtml(heading)}</h1>`,
    `<p>${escapeHtml(body)}</p>`,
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
 * @typedef {(kind: PageKind, lang: 'zh' | 'en') => { title: string, heading: string, body: string }} PageText
 * @typedef {{ params: URLSearchParams, respond: (kind: 'done' | 'failed' | 'denied') => void }} LoopbackCallback
 */

/**
 * 开回调服务。
 * @param {object} input
 * @param {number[]} input.ports 候选端口；空数组表示由系统分配
 * @param {string} input.path 回调路径，比如 /callback
 * @param {PageText} input.pageText 回调页上的文字
 * @returns {Promise<{
 *   port: number,
 *   redirectUri: string,
 *   waitForCallback: (options: { state: string, timeoutMs: number, signal?: AbortSignal }) => Promise<LoopbackCallback>,
 *   close: () => Promise<void>,
 * }>}
 * @throws {AccountError} no_port：候选端口都被占用
 */
async function startLoopback({ ports, path, pageText }) {
  /** @type {{ state: string, resolve: (callback: LoopbackCallback) => void } | undefined} */
  let waiter;
  /** 已经交出去、还没答复浏览器的那个请求。close() 时要替它收尾。 */
  /** @type {(() => void) | undefined} */
  let finishPending;

  /**
   * @param {http.ServerResponse} response
   * @param {number} status
   * @param {PageKind} kind
   * @param {'zh' | 'en'} lang
   */
  const send = (response, status, kind, lang) => {
    if (response.writableEnded) return;
    const body = renderPage({ lang: lang === 'zh' ? 'zh-CN' : 'en', ...pageText(kind, lang) });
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
      response.writeHead(status, { 'Content-Length': 0, 'Cache-Control': 'no-store', Connection: 'close' });
      response.end();
    };
    // 只认发给本机这个端口的请求：别的 Host 一律不理（挡住借域名解析指到本机的页面）。
    if (request.headers.host !== `${HOST}:${String(boundPort)}`) return plain(400);
    let url;
    try {
      url = new URL(request.url ?? '/', `http://${HOST}:${String(boundPort)}`);
    } catch {
      return plain(400);
    }
    if (url.pathname !== path) return plain(404);
    if (request.method !== 'GET') return plain(405);

    const lang = pickLanguage(request.headers['accept-language']);
    const states = url.searchParams.getAll('state');
    // state 对不上的请求不是这一次登录的回调（旧标签页，或者别的程序在试探）：答一张「已失效」，继续等真正的那一个。
    if (waiter === undefined || states.length !== 1 || states[0] !== waiter.state) return send(response, 400, 'stale', lang);

    const { resolve } = waiter;
    waiter = undefined;
    finishPending = () => send(response, 400, 'failed', lang);
    resolve({
      params: url.searchParams,
      respond: (kind) => {
        finishPending = undefined;
        send(response, kind === 'done' ? 200 : 400, kind, lang);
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

module.exports = { HOST, startLoopback, renderPage, pickLanguage };
