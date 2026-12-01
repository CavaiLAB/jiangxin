'use strict';

/**
 * 本机模型中转：平台模式下 DSH 调模型走这里，由它带上登录得到的访问令牌转给平台网关。不依赖 Electron。
 *
 * 为什么要中转：访问令牌只留在壳的主进程，不交给 DSH。DSH 里跑着模型和插件，不能让它拿到能代表这个人调平台的凭据。
 * DSH 拿到的只有中转的地址和一张票据：票据每次启动随机生成（32 字节随机数），写在壳状态目录里的一个文件里
 * （权限 0600），只在本机、只对这一次运行有效，退出时删掉。
 *
 * 接口和托管工作区的中转（services/workspace）一样，同一份适配器（apps/web/managed/adapter.mjs）两边都能用：
 *   GET  catalog              → 网关 GET  /api/models/available          开放给这个人的模型，答复原样转回
 *   GET  v1/models            → 网关 GET  /api/models/v1/models
 *   POST v1/chat/completions  → 网关 POST /api/models/v1/chat/completions 流式的答复一块一块原样转回
 *
 * 核对：
 *   - Host 必须是自己的 127.0.0.1:<端口>：挡住网页借域名重新绑定打进来的请求；
 *   - 带 Origin 的一律拒：DSH 的宿主进程发请求不带它，带它的是浏览器里的页面；
 *   - 票据：Authorization: Bearer <票据>，按摘要做常数时间比较；
 *   - 只认上面三条路径和各自的方法；请求体有大小上限。
 * 转发：只转请求体、Content-Type、Accept，加上访问令牌；回程只带状态码、Content-Type 和响应体，不缓冲。
 * DSH 那头断开就取消上游请求。上游答 401 时续期一次、重试一次（这时还一个字节都没转回去）。
 * 没登录：catalog 答 200 的空数组，DSH 里就没有可选的模型；v1/* 答 401 和一句中文提示。
 * 登录以后不用重启 DSH：适配器每次取目录都会重新问中转。
 * 日志里只有路径、状态码、耗时和错误码，没有令牌、票据和请求体。
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

/** 中转认的路径、方法和网关上对应的地址。 */
const ROUTES = Object.freeze({
  catalog: Object.freeze({ method: 'GET', target: '/api/models/available' }),
  'v1/models': Object.freeze({ method: 'GET', target: '/api/models/v1/models' }),
  'v1/chat/completions': Object.freeze({ method: 'POST', target: '/api/models/v1/chat/completions' }),
});

/**
 * 请求体的上限。只为护住主进程的内存，比平台网关自己的上限宽一些：
 * 超过网关上限的请求照样转过去，由网关按它的规矩拒绝。
 */
const MAX_BODY_BYTES = 8 * 1024 * 1024;

/** 票据的随机字节数。 */
const TICKET_BYTES = 32;

/**
 * 答给 DSH 的提示（OpenAI 的错误格式）。DSH 在对话里显示其中的 message，401、403 例外：
 * DSH 把这两种一律显示成它自己的「API 密钥无效」。没登录时用户实际看到什么，见 README「平台的模型」第 7 条。
 */
const TEXT = Object.freeze({
  notSignedIn: '请先登录匠心工业智能体平台（应用菜单「账号」→「登录…」），再使用平台开放的模型。',
  unavailable: '暂时连不上匠心工业智能体平台，请稍后再试。',
  badUpstream: '匠心工业智能体平台的答复不对，请稍后再试。',
  wrongHost: '这里只接受发往本机模型中转地址的请求。',
  fromPage: '模型中转不接受网页发来的请求。',
  badTicket: '模型中转的票据不对。',
  notFound: '模型中转没有这个接口。',
  wrongMethod: '模型中转的这个接口不支持这个方法。',
  tooLarge: '请求太大，模型中转不转发。',
});

class BodyTooLarge extends Error {}

/**
 * 按 OpenAI 的错误格式答一个错误：DSH 用的 SDK 取里面的 message 显示出来。
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {string} message
 * @param {string} code
 * @param {Record<string, string>} [headers]
 */
function sendError(res, status, message, code, headers = {}) {
  const type = status === 401 ? 'authentication_error' : status >= 500 ? 'api_error' : 'invalid_request_error';
  sendJson(res, status, { error: { message, type, code } }, headers);
}

/**
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {unknown} value
 * @param {Record<string, string>} [headers]
 */
function sendJson(res, status, value, headers = {}) {
  if (res.headersSent || res.destroyed) return;
  const text = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(text)),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(text);
}

/**
 * 读完请求体，超过上限就停。
 * @param {http.IncomingMessage} req
 * @param {number} limit
 * @returns {Promise<Buffer>}
 */
function readBody(req, limit) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) return Promise.reject(new BodyTooLarge());
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (/** @type {() => void} */ settle) => {
      if (done) return;
      done = true;
      settle();
    };
    req.on('data', (/** @type {Buffer} */ chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        finish(() => reject(new BodyTooLarge()));
        return;
      }
      chunks.push(chunk);
    });
    req.once('end', () => finish(() => resolve(Buffer.concat(chunks, size))));
    req.once('error', (error) => finish(() => reject(error)));
    req.once('close', () => finish(() => reject(new Error('请求在读完之前断开了'))));
  });
}

/**
 * 文字的摘要。票据按摘要比，长度不同也不会提前返回。
 * @param {string} text
 * @returns {Buffer}
 */
function digest(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest();
}

/**
 * 写票据文件：先删掉可能留下的旧文件，再以 0600 新建（新建时才认权限位，原样覆盖会沿用旧文件的权限）。
 * @param {string} file
 * @param {string} ticket
 */
function writeTicket(file, ticket) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, ticket, { mode: 0o600, flag: 'wx' });
  fs.chmodSync(file, 0o600);
}

/**
 * 错误里给日志看的那一点：错误码或错误名，不带消息原文。
 * @param {unknown} error
 * @returns {string}
 */
function errorCode(error) {
  const cause = /** @type {{ cause?: { code?: unknown } }} */ (error)?.cause;
  if (typeof cause?.code === 'string') return cause.code;
  const code = /** @type {{ code?: unknown }} */ (error)?.code;
  if (typeof code === 'string') return code;
  return error instanceof Error ? error.name : 'unknown';
}

/**
 * @typedef {object} ModelBroker
 * @property {string} url 交给 DSH 的地址：http://127.0.0.1:<端口>/（带结尾斜杠）
 * @property {number} port
 * @property {string} ticketFile 票据文件的路径
 * @property {() => Promise<void>} close 停掉中转、断开在转的请求、删掉票据文件
 */

/**
 * 起中转：写好票据文件，在 127.0.0.1 的随机端口上监听。
 * @param {object} input
 * @param {string} input.gateway 平台网关的源地址（来自平台地址的配置）
 * @param {(options?: { rejected?: string }) => Promise<string | null>} input.accessToken
 *   取当前可用的访问令牌（AccountSession 的 accessTokenForBroker）。没登录给 null；
 *   rejected 是刚被平台拒掉的那一个，要换一个新的；一时拿不到就抛错
 * @param {typeof fetch} input.fetch 发往平台的请求（主进程里是 Chromium 网络栈的 platformFetch）
 * @param {string} input.ticketFile 票据文件的绝对路径（壳状态目录里）
 * @param {(line: string) => void} [input.log]
 * @param {number} [input.maxBodyBytes]
 * @returns {Promise<ModelBroker>}
 */
async function startModelBroker({ gateway, accessToken, fetch: fetchImpl, ticketFile, log = () => {}, maxBodyBytes = MAX_BODY_BYTES }) {
  const origin = new URL(gateway).origin;
  if (!path.isAbsolute(ticketFile)) throw new Error(`票据文件必须是绝对路径：${ticketFile}`);
  const ticket = crypto.randomBytes(TICKET_BYTES).toString('base64url');
  const ticketDigest = digest(ticket);
  writeTicket(ticketFile, ticket);

  let authority = '';

  /** @param {string | string[] | undefined} header */
  const ticketMatches = (header) => {
    if (typeof header !== 'string') return false;
    const match = /^Bearer ([\x21-\x7e]{1,512})$/i.exec(header.trim());
    return match !== null && crypto.timingSafeEqual(digest(match[1]), ticketDigest);
  };

  /**
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   */
  const handle = async (req, res) => {
    const started = Date.now();
    if (req.headers.host !== authority) return sendError(res, 403, TEXT.wrongHost, 'jx_broker_host');
    if (req.headers.origin !== undefined) return sendError(res, 403, TEXT.fromPage, 'jx_broker_origin');
    if (!ticketMatches(req.headers.authorization)) return sendError(res, 401, TEXT.badTicket, 'jx_broker_ticket');

    let pathname;
    try {
      pathname = new URL(req.url ?? '/', 'http://broker.invalid').pathname;
    } catch {
      return sendError(res, 404, TEXT.notFound, 'jx_broker_not_found');
    }
    const name = pathname.slice(1);
    const route = Object.hasOwn(ROUTES, name) ? ROUTES[/** @type {keyof typeof ROUTES} */ (name)] : undefined;
    if (route === undefined) return sendError(res, 404, TEXT.notFound, 'jx_broker_not_found');
    if (req.method !== route.method) return sendError(res, 405, TEXT.wrongMethod, 'jx_broker_method', { Allow: route.method });

    const note = (/** @type {number | string} */ outcome) => {
      log(`模型中转：${route.method} ${name} → ${String(outcome)}（${String(Date.now() - started)} ms）`);
    };

    /** @type {Buffer | undefined} */
    let body;
    if (route.method === 'POST') {
      try {
        body = await readBody(req, maxBodyBytes);
      } catch (error) {
        if (!(error instanceof BodyTooLarge)) return undefined;
        note(413);
        // 剩下的请求体不读了，答完就断开这条连接。
        return sendError(res, 413, TEXT.tooLarge, 'jx_broker_too_large', { Connection: 'close' });
      }
    }

    // DSH 那头断开（取消对话、关掉了流）：上游请求一起取消。
    const upstreamAbort = new AbortController();
    res.once('close', () => {
      if (!res.writableFinished) upstreamAbort.abort();
    });

    /** @param {{ rejected?: string }} [options] */
    const token = async (options) => {
      try {
        return { value: await accessToken(options) };
      } catch (error) {
        return { error };
      }
    };

    /** @param {string} value */
    const send = (value) => {
      /** @type {Record<string, string>} */
      const headers = { Authorization: `Bearer ${value}` };
      const type = req.headers['content-type'];
      if (body !== undefined && typeof type === 'string') headers['Content-Type'] = type;
      const accept = req.headers.accept;
      if (typeof accept === 'string') headers.Accept = accept;
      return fetchImpl(`${origin}${route.target}`, {
        method: route.method,
        headers,
        ...(body === undefined ? {} : { body }),
        redirect: 'manual',
        signal: upstreamAbort.signal,
      });
    };

    // 没登录：目录是空的（DSH 里就没有可选的模型），对话答 401 和一句提示。
    const signedOut = () => {
      if (name === 'catalog') return sendJson(res, 200, []);
      note('401，没登录平台');
      return sendError(res, 401, TEXT.notSignedIn, 'jx_not_signed_in');
    };

    const first = await token();
    if ('error' in first) {
      note(`503，取令牌没有成功（${errorCode(first.error)}）`);
      return sendError(res, 503, TEXT.unavailable, 'jx_platform_unavailable');
    }
    if (first.value === null || first.value === '') return signedOut();

    /** @type {Response} */
    let upstream;
    try {
      upstream = await send(first.value);
      if (upstream.status === 401) {
        // 令牌被平台拒了（过期、被吊销）：续期一次、重试一次。这时还一个字节都没转回去。
        const next = await token({ rejected: first.value });
        if (!('error' in next) && (next.value === null || next.value === '')) {
          // 续期也被拒：登录已经失效，按没登录答。
          await upstream.body?.cancel().catch(() => {});
          return signedOut();
        }
        if (!('error' in next) && next.value !== first.value) {
          await upstream.body?.cancel().catch(() => {});
          upstream = await send(/** @type {string} */ (next.value));
        }
      }
    } catch (error) {
      if (upstreamAbort.signal.aborted) {
        note('DSH 已断开，取消了上游请求');
        return undefined;
      }
      note(`502，连不上平台（${errorCode(error)}）`);
      return sendError(res, 502, TEXT.unavailable, 'jx_platform_unavailable');
    }

    // 上游跳转之类（manual 模式下的跳转、不透明的答复）不往回转。
    if (!Number.isInteger(upstream.status) || upstream.status < 200 || upstream.status > 599 || (upstream.status >= 300 && upstream.status < 400)) {
      await upstream.body?.cancel().catch(() => {});
      note(`502，平台答了 ${String(upstream.status)}`);
      return sendError(res, 502, TEXT.badUpstream, 'jx_platform_bad_response');
    }

    /** @type {Record<string, string>} */
    const headers = { 'Cache-Control': 'no-store' };
    const type = upstream.headers.get('content-type');
    if (type !== null) headers['Content-Type'] = type;
    res.writeHead(upstream.status, headers);
    if (upstream.body === null) {
      res.end();
      if (upstream.status !== 200) note(upstream.status);
      return undefined;
    }
    try {
      await pipeline(Readable.fromWeb(/** @type {import('node:stream/web').ReadableStream} */ (upstream.body)), res);
      if (route.method === 'POST' || upstream.status !== 200) note(upstream.status);
    } catch (error) {
      if (upstreamAbort.signal.aborted) {
        note(`${String(upstream.status)}，DSH 中途断开，取消了上游请求`);
      } else {
        note(`${String(upstream.status)}，转到一半断了（${errorCode(error)}）`);
        res.destroy();
      }
    }
    return undefined;
  };

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      log(`模型中转：处理请求时出错（${errorCode(error)}）`);
      if (!res.headersSent) sendError(res, 500, TEXT.unavailable, 'jx_broker_error');
      else res.destroy();
    });
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ host: '127.0.0.1', port: 0 }, () => {
        server.removeListener('error', reject);
        resolve(undefined);
      });
    });
  } catch (error) {
    fs.rmSync(ticketFile, { force: true });
    throw error;
  }
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  authority = `127.0.0.1:${String(port)}`;

  let closing;
  return {
    url: `http://${authority}/`,
    port,
    ticketFile,
    close() {
      closing ??= new Promise((resolve) => {
        server.close(() => resolve(undefined));
        server.closeAllConnections();
      }).finally(() => {
        fs.rmSync(ticketFile, { force: true });
      });
      return closing;
    },
  };
}

module.exports = { ROUTES, MAX_BODY_BYTES, TICKET_BYTES, TEXT, startModelBroker };
