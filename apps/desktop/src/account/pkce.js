'use strict';

/**
 * 授权码流程里的随机量：PKCE 的校验串与挑战（RFC 7636，只用 S256）、state、nonce。不依赖 Electron。
 */

const crypto = require('node:crypto');

/**
 * 一段不可猜的随机串（base64url）。32 字节是 43 个字符，正好是 PKCE 校验串允许的最短长度。
 * @param {number} [bytes]
 * @returns {string}
 */
function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * @param {string} verifier
 * @returns {string}
 */
function challengeOf(verifier) {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/**
 * @returns {{ verifier: string, challenge: string, method: 'S256' }}
 */
function createPkce() {
  const verifier = randomToken(32);
  return { verifier, challenge: challengeOf(verifier), method: 'S256' };
}

module.exports = { randomToken, challengeOf, createPkce };
