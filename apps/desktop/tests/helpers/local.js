'use strict';

/**
 * 登录相关测试共用的小工具：占端口、查端口、测试用的加密。
 */

const crypto = require('node:crypto');
const net = require('node:net');

/** 占住一个本机端口，返回端口号和放开它的函数。 */
async function occupy() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen({ host: '127.0.0.1', port: 0 }, () => resolve(undefined)));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  return { port, release: () => new Promise((resolve) => server.close(() => resolve(undefined))) };
}

/** 找一个现在空着的端口（占一下马上放开）。 */
async function freePort() {
  const { port, release } = await occupy();
  await release();
  return port;
}

/** 端口上还有没有人在听。 */
function isListening(/** @type {number} */ port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

/** 测试用的加密：AES，密钥在内存里。真的那一层是系统钥匙串保管密钥的 safeStorage。 */
function fakeCipher({ available = true } = {}) {
  const key = crypto.randomBytes(32);
  const state = { available, availableCalls: 0 };
  return {
    state,
    cipher: {
      available: () => { state.availableCalls += 1; return state.available; },
      encrypt: (/** @type {string} */ text) => {
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv('aes-256-ctr', key, iv);
        return Buffer.concat([iv, cipher.update(text, 'utf8'), cipher.final()]);
      },
      decrypt: (/** @type {Buffer} */ data) => {
        const decipher = crypto.createDecipheriv('aes-256-ctr', key, data.subarray(0, 16));
        return Buffer.concat([decipher.update(data.subarray(16)), decipher.final()]).toString('utf8');
      },
    },
  };
}

module.exports = { occupy, freePort, isListening, fakeCipher };
