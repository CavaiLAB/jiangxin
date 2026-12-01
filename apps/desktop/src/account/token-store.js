'use strict';

/**
 * 刷新令牌在本机怎么存。不依赖 Electron：加密由传进来的 cipher 做（壳里是系统钥匙串保管密钥的那一层）。
 *
 * 规矩：
 *   - 落盘的只有加密后的刷新令牌，放在状态目录下壳自己的子目录里，不在 DSH 够得着的配置或凭据文件里；
 *   - 加密用不了就不落盘，令牌只留在这一次运行的内存里（由调用方拿着），已有的旧文件一并删掉；
 *   - 文件里记着是哪个发行方、哪个客户端的令牌：平台地址换了，旧令牌不会被发到新地址去；
 *   - 没有文件时不去碰 cipher：没登录过的人启动应用，不会因此动到系统钥匙串。
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE_VERSION = 1;

/**
 * @typedef {object} Cipher
 * @property {() => boolean} available 现在能不能加密（会碰系统钥匙串，按需调用）
 * @property {(text: string) => Buffer} encrypt
 * @property {(data: Buffer) => string} decrypt
 */

/**
 * @typedef {object} TokenStore
 * @property {(owner: { issuer: string, clientId: string }) => string | null} load 取出存着的刷新令牌；没有、读不了或不属于这个发行方时是 null
 * @property {(owner: { issuer: string, clientId: string }, token: string) => boolean} save 落盘成功返回 true；加密用不了或写不进去返回 false
 * @property {() => void} clear
 */

/**
 * @param {object} input
 * @param {string} input.file 文件的绝对路径
 * @param {Cipher} input.cipher
 * @param {(line: string) => void} [input.log]
 * @returns {TokenStore}
 */
function createTokenStore({ file, cipher, log = () => {} }) {
  if (!path.isAbsolute(file)) throw new Error(`令牌文件必须是绝对路径：${file}`);

  const clear = () => {
    for (const target of [file, `${file}.tmp`]) {
      try {
        fs.rmSync(target, { force: true });
      } catch (error) {
        log(`删除本机的登录状态文件失败：${/** @type {NodeJS.ErrnoException} */ (error).code ?? '未知错误'}`);
      }
    }
  };

  const available = () => {
    try {
      return cipher.available();
    } catch {
      return false;
    }
  };

  return {
    load({ issuer, clientId }) {
      let raw;
      try {
        raw = fs.readFileSync(file, 'utf8');
      } catch {
        return null;
      }
      /** @type {any} */
      let record;
      try {
        record = JSON.parse(raw);
      } catch {
        record = undefined;
      }
      if (record?.version !== FILE_VERSION || typeof record.data !== 'string' || record.issuer !== issuer || record.clientId !== clientId) {
        // 格式不认识，或者是别的平台地址留下的：没有用了。
        clear();
        return null;
      }
      // 钥匙串一时用不了：文件先留着，这一次当作没有。
      if (!available()) return null;
      try {
        const token = cipher.decrypt(Buffer.from(record.data, 'base64'));
        if (token !== '') return token;
      } catch {
        // 解不开（钥匙串里的密钥换了）：落到下面删掉。
      }
      clear();
      return null;
    },

    save({ issuer, clientId }, token) {
      if (!available()) {
        clear();
        return false;
      }
      try {
        const data = cipher.encrypt(token).toString('base64');
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        // 先写临时文件再改名：写到一半断电不会留下半个文件，也不会把上一个令牌先抹掉。
        fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ version: FILE_VERSION, issuer, clientId, data })}\n`, { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
        return true;
      } catch (error) {
        log(`保存本机的登录状态失败：${/** @type {NodeJS.ErrnoException} */ (error).code ?? '未知错误'}`);
        clear();
        return false;
      }
    },

    clear,
  };
}

module.exports = { createTokenStore };
