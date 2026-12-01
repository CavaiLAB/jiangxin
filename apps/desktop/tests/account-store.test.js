'use strict';

/**
 * 刷新令牌在本机的存取。加密用内存里的假实现，不碰系统钥匙串；文件写在系统临时目录里，测完删掉。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { createTokenStore } = require('../src/account/token-store');
const { fakeCipher } = require('./helpers/local');

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jx-account-store-'));
  return { dir, file: path.join(dir, 'account', 'session.json'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const owner = { issuer: 'https://id.example.com/', clientId: 'jiangxin-desktop' };

test('令牌存取：落盘的是密文，权限只给本人，能原样取回', () => {
  const { file, cleanup } = tempFile();
  try {
    const { cipher } = fakeCipher();
    const store = createTokenStore({ file, cipher });
    assert.equal(store.load(owner), null);
    assert.equal(store.save(owner, 'refresh-token-value-1'), true);
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes('refresh-token-value-1'));
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(store.load(owner), 'refresh-token-value-1');
    // 轮换后写回：新的盖掉旧的，不留临时文件。
    assert.equal(store.save(owner, 'refresh-token-value-2'), true);
    assert.equal(store.load(owner), 'refresh-token-value-2');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['session.json']);
    store.clear();
    assert.equal(fs.existsSync(file), false);
    assert.equal(store.load(owner), null);
    store.clear(); // 没有文件时清也不出错
  } finally {
    cleanup();
  }
});

test('令牌存取：没有文件时不去碰加密那一层（没登录过的人不会动到系统钥匙串）', () => {
  const { file, cleanup } = tempFile();
  try {
    const { cipher, state } = fakeCipher();
    const store = createTokenStore({ file, cipher });
    assert.equal(store.load(owner), null);
    store.clear();
    assert.equal(state.availableCalls, 0);
  } finally {
    cleanup();
  }
});

test('令牌存取：加密用不了就不落盘，已有的旧文件一并删掉', () => {
  const { file, cleanup } = tempFile();
  try {
    const { cipher, state } = fakeCipher();
    const store = createTokenStore({ file, cipher });
    assert.equal(store.save(owner, 'old-token'), true);
    state.available = false;
    // 钥匙串一时用不了：读不出来，文件先留着。
    assert.equal(store.load(owner), null);
    assert.equal(fs.existsSync(file), true);
    // 这时候再存：不落盘，旧文件删掉。
    assert.equal(store.save(owner, 'new-token'), false);
    assert.equal(fs.existsSync(file), false);
  } finally {
    cleanup();
  }
});

test('令牌存取：别的平台地址留下的、解不开的、格式不认识的，一律删掉当作没有', () => {
  const { file, cleanup } = tempFile();
  try {
    const { cipher } = fakeCipher();
    const store = createTokenStore({ file, cipher });

    store.save(owner, 'token-for-a');
    assert.equal(store.load({ ...owner, issuer: 'https://other.example.com/' }), null);
    assert.equal(fs.existsSync(file), false);

    store.save(owner, 'token-for-a');
    assert.equal(store.load({ ...owner, clientId: 'another-client' }), null);
    assert.equal(fs.existsSync(file), false);

    // 换了密钥（另一个 cipher）解出来是乱码或报错：不能当令牌用。
    store.save(owner, 'token-for-a');
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...record, data: '' }));
    assert.equal(store.load(owner), null);
    assert.equal(fs.existsSync(file), false);

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'not json');
    assert.equal(store.load(owner), null);
    assert.equal(fs.existsSync(file), false);

    assert.throws(() => createTokenStore({ file: 'relative/path', cipher }), /绝对路径/);
  } finally {
    cleanup();
  }
});
