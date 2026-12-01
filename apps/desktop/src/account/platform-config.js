'use strict';

/**
 * 平台地址的配置：桌面壳登录哪个平台。不依赖 Electron。
 *
 * 来源有两处，环境变量优先：
 *   1. 打包时写进应用的一份小配置（package.json 的 jiangxin.platform，见 scripts/pack-mac.sh）；
 *   2. 环境变量（开发和联调时用），逐项覆盖上面那份。
 *
 * 平台现在没有「给一个地址、查出另外几个」的办法：身份服务和网关各有各的地址，
 * 所以配置里两个都要给。身份服务的各个端点由它的发现文档给出，不写在这里。
 * 两处都没给发行方和网关时，就是没配置：壳不显示登录入口，其余照常。
 */

/** 桌面端在平台上登记的客户端编号（不带密钥的公开客户端）。 */
const DEFAULT_CLIENT_ID = 'jiangxin-desktop';

/** 申请的范围：身份、刷新令牌、平台接口。和托管工作区用的一致。 */
const DEFAULT_SCOPES = Object.freeze(['openid', 'offline_access', 'qian.api']);

/** 本机回调的路径。回调地址是 http://127.0.0.1:<端口><这个路径>。 */
const DEFAULT_REDIRECT_PATH = '/callback';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * @param {unknown} raw
 * @param {string} label
 * @param {{ originOnly: boolean }} options
 * @returns {URL}
 */
function parseAddress(raw, label, { originOnly }) {
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error(`${label}没有给出`);
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error(`${label}不是合法的地址`);
  }
  // 只有本机回环地址可以用 http（开发和测试）；别的一律要 https。
  const secure = url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  if (!secure) throw new Error(`${label}必须是 https 地址`);
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    throw new Error(`${label}不能带账号、查询串或片段`);
  }
  if (originOnly && url.pathname !== '/') throw new Error(`${label}只写到主机和端口，不带路径`);
  return url;
}

/**
 * 候选的本机回调端口。可以是数组、逗号分隔的字符串，或者单个数字。
 * 空表示不限定，由系统分配一个空闲端口。
 * @param {unknown} raw
 * @returns {number[]}
 */
function parsePorts(raw) {
  if (raw === undefined || raw === null || raw === '') return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  /** @type {number[]} */
  const ports = [];
  for (const item of items) {
    const text = String(item).trim();
    if (text === '') continue;
    const port = Number(text);
    if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
      throw new Error(`本机回调端口必须是 1024 到 65535 之间的整数，现在是 ${JSON.stringify(text)}`);
    }
    if (!ports.includes(port)) ports.push(port);
  }
  return ports;
}

/**
 * @param {unknown} raw
 * @returns {string[] | undefined}
 */
function parseScopes(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const items = (Array.isArray(raw) ? raw.map(String) : String(raw).split(/[\s,]+/)).map((item) => item.trim()).filter((item) => item !== '');
  if (items.some((item) => !/^[\x21\x23-\x5b\x5d-\x7e]+$/.test(item))) throw new Error('申请的范围里有不合法的字符');
  return items.length === 0 ? undefined : [...new Set(items)];
}

/**
 * 安装包里有没有预置平台地址：打包时写进 package.json 的 jiangxin.platform 里给了身份服务或网关的地址。
 * 只看给没给，不校验；写错了由 resolvePlatformConfig 报出来。
 * @param {unknown} baked 打包时写进应用的那份
 * @returns {boolean}
 */
function hasPlatformPreset(baked) {
  if (typeof baked !== 'object' || baked === null) return false;
  const preset = /** @type {Record<string, unknown>} */ (baked);
  const given = (/** @type {unknown} */ value) => (typeof value === 'string' ? value.trim() !== '' : value !== undefined && value !== null);
  return given(preset.issuer) || given(preset.gateway);
}

/**
 * @typedef {object} PlatformConfig
 * @property {string} issuer 身份服务（OIDC 发行方）的地址
 * @property {string} gateway 网关的源地址，不带结尾斜杠；也是访问令牌的受众
 * @property {string} clientId
 * @property {string[]} scopes
 * @property {number[]} loopbackPorts 候选的本机回调端口；空表示由系统分配
 * @property {string} redirectPath
 * @property {'env' | 'baked'} source
 */

/**
 * @param {object} input
 * @param {Record<string, string | undefined>} input.env
 * @param {{ issuer: string, gateway: string, clientId: string, loopbackPorts: string }} input.envNames 四个环境变量的名字
 * @param {unknown} input.baked 打包时写进应用的那份（package.json 的 jiangxin.platform）
 * @returns {PlatformConfig | null} 没配置时是 null
 * @throws {Error} 配了但不合法时
 */
function resolvePlatformConfig({ env, envNames, baked }) {
  const preset = typeof baked === 'object' && baked !== null ? /** @type {Record<string, unknown>} */ (baked) : {};
  let source = /** @type {'env' | 'baked'} */ ('baked');
  const pick = (/** @type {string} */ envName, /** @type {unknown} */ fallback) => {
    const value = env[envName];
    if (value !== undefined && value.trim() !== '') {
      source = 'env';
      return value;
    }
    return fallback;
  };

  const issuerRaw = pick(envNames.issuer, preset.issuer);
  const gatewayRaw = pick(envNames.gateway, preset.gateway);
  const missing = (/** @type {unknown} */ value) => value === undefined || value === null || value === '';
  if (missing(issuerRaw) && missing(gatewayRaw)) return null;

  const issuer = parseAddress(issuerRaw, '身份服务的地址', { originOnly: false });
  const gateway = parseAddress(gatewayRaw, '网关的地址', { originOnly: true });

  const clientId = String(pick(envNames.clientId, preset.clientId) ?? DEFAULT_CLIENT_ID).trim();
  if (!/^[A-Za-z0-9._:-]{1,200}$/.test(clientId)) throw new Error('客户端编号不合法');

  const redirectPath = missing(preset.redirectPath) ? DEFAULT_REDIRECT_PATH : String(preset.redirectPath);
  if (!/^\/[A-Za-z0-9._~/-]*$/.test(redirectPath) || redirectPath.includes('//')) throw new Error('本机回调的路径不合法');

  return {
    issuer: issuer.href,
    gateway: gateway.origin,
    clientId,
    scopes: parseScopes(preset.scopes) ?? [...DEFAULT_SCOPES],
    loopbackPorts: parsePorts(pick(envNames.loopbackPorts, preset.loopbackPorts)),
    redirectPath,
    source,
  };
}

module.exports = { DEFAULT_CLIENT_ID, DEFAULT_SCOPES, DEFAULT_REDIRECT_PATH, hasPlatformPreset, parsePorts, resolvePlatformConfig };
