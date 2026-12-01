'use strict';

/**
 * 登录这一块里依赖 Electron 的三样：系统钥匙串、系统浏览器、发往平台的网络请求。
 * 只是薄薄的一层转接，逻辑都在同目录不依赖 Electron 的模块里（由 node --test 测）。
 */

const { safeStorage, session, shell } = require('electron');

/**
 * 刷新令牌的加密：Electron 的 safeStorage，密钥由系统钥匙串保管（macOS 钥匙串、Windows DPAPI、Linux 的密钥环）。
 *
 * available() 会去取钥匙串里的密钥（第一次会在钥匙串里建一条以应用名命名的条目），
 * 所以只在真的要存、要读令牌的时候才调用，见 token-store.js。
 * @returns {import('./token-store').Cipher}
 */
function keychainCipher() {
  return {
    available() {
      if (!safeStorage.isEncryptionAvailable()) return false;
      // Linux 上没有密钥环时 safeStorage 会退回一把写死的密钥，等于明文：当作用不了。
      if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') return false;
      return true;
    },
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
  };
}

/**
 * 用系统浏览器打开授权地址。只放行 http 和 https。
 * @param {string} url
 * @returns {Promise<void>}
 */
async function openInBrowser(url) {
  if (!['https:', 'http:'].includes(new URL(url).protocol)) throw new Error('授权地址不是 http 或 https');
  await shell.openExternal(url);
}

/**
 * 发往平台（身份服务、网关）的请求。
 *
 * 走 Chromium 的网络栈而不是 Node 自带的 fetch：这样认系统的代理设置和系统里装的根证书
 * （企业内网里自建证书的平台很常见）。用一个只在内存里的独立会话，不带、也不存任何 Cookie，
 * 和窗口的会话互不相干。
 * @type {typeof fetch}
 */
function platformFetch(input, init) {
  return /** @type {any} */ (session.fromPartition('jx-platform')).fetch(input, { ...init, credentials: 'omit', cache: 'no-store' });
}

module.exports = { keychainCipher, openInBrowser, platformFetch };
