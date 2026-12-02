'use strict';

/**
 * 平台地址的配置：从哪来、怎么校验。不启动 Electron，不联网。
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { ENV } = require('../src/config');
const { DEFAULT_CLIENT_ID, DEFAULT_SCOPES, hasPlatformPreset, parsePorts, resolvePlatformConfig } = require('../src/account/platform-config');

const envNames = {
  issuer: ENV.platformIssuer,
  gateway: ENV.platformGateway,
  clientId: ENV.platformClientId,
  loopbackPorts: ENV.platformLoopbackPorts,
};

test('平台地址：两处都没给就是没配置', () => {
  assert.equal(resolvePlatformConfig({ env: {}, envNames, baked: undefined }), null);
  assert.equal(resolvePlatformConfig({ env: {}, envNames, baked: {} }), null);
});

test('安装包里有没有预置平台地址：给了身份服务或网关的地址就算，只看给没给', () => {
  assert.equal(hasPlatformPreset({ issuer: 'https://id.example.com', gateway: 'https://platform.example.com' }), true);
  assert.equal(hasPlatformPreset({ gateway: 'https://platform.example.com' }), true, '只给了一个也算预置（地址不全由 resolvePlatformConfig 报错）');
  assert.equal(hasPlatformPreset({ issuer: 'not a url' }), true, '不校验地址');
  assert.equal(hasPlatformPreset(undefined), false);
  assert.equal(hasPlatformPreset(null), false);
  assert.equal(hasPlatformPreset('https://id.example.com'), false);
  assert.equal(hasPlatformPreset({}), false);
  assert.equal(hasPlatformPreset({ issuer: '', gateway: '  ' }), false, '空白等于没给');
  assert.equal(hasPlatformPreset({ clientId: 'jiangxin-desktop' }), false, '只有客户端编号不算');
});

test('平台地址：用打包时写进去的那份，缺省的客户端编号与范围', () => {
  const config = resolvePlatformConfig({
    env: {},
    envNames,
    baked: { issuer: 'https://id.example.com', gateway: 'https://platform.example.com/' },
  });
  assert.deepEqual(config, {
    issuer: 'https://id.example.com/',
    gateway: 'https://platform.example.com',
    clientId: DEFAULT_CLIENT_ID,
    scopes: [...DEFAULT_SCOPES],
    loopbackPorts: [],
    redirectPath: '/callback',
    source: 'baked',
  });
  assert.equal(DEFAULT_CLIENT_ID, 'jiangxin-desktop');
});

test('平台地址：环境变量逐项覆盖打包时写进去的那份', () => {
  const config = resolvePlatformConfig({
    env: {
      [ENV.platformIssuer]: 'http://127.0.0.1:5100/',
      [ENV.platformGateway]: 'http://127.0.0.1:5200',
      [ENV.platformClientId]: 'jiangxin-desktop-dev',
      [ENV.platformLoopbackPorts]: '51731, 51732,51731',
    },
    envNames,
    baked: { issuer: 'https://id.example.com', gateway: 'https://platform.example.com', loopbackPorts: '40001' },
  });
  assert.equal(config?.issuer, 'http://127.0.0.1:5100/');
  assert.equal(config?.gateway, 'http://127.0.0.1:5200');
  assert.equal(config?.clientId, 'jiangxin-desktop-dev');
  assert.deepEqual(config?.loopbackPorts, [51731, 51732]);
  assert.equal(config?.source, 'env');
});

test('平台地址：不合法的配置直接报错，不带着走', () => {
  const baked = { issuer: 'https://id.example.com', gateway: 'https://platform.example.com' };
  const resolve = (/** @type {Record<string, unknown>} */ override) => () => resolvePlatformConfig({ env: {}, envNames, baked: { ...baked, ...override } });
  assert.throws(resolve({ issuer: 'http://id.example.com' }), /https/); // 不是回环地址不能用 http
  assert.throws(resolve({ gateway: undefined }), /网关的地址没有给出/); // 只给一个不行
  assert.throws(resolve({ gateway: 'https://platform.example.com/api' }), /不带路径/);
  assert.throws(resolve({ issuer: 'https://user:pw@id.example.com' }), /不能带账号/);
  assert.throws(resolve({ issuer: 'https://id.example.com/?x=1' }), /不能带账号、查询串/);
  assert.throws(resolve({ clientId: 'bad id' }), /客户端编号/);
  assert.throws(resolve({ loopbackPorts: '80' }), /1024 到 65535/);
  assert.throws(resolve({ loopbackPorts: 'abc' }), /1024 到 65535/);
});

test('候选端口：数组、逗号分隔的字符串、单个数字都认；空就是由系统分配', () => {
  assert.deepEqual(parsePorts(undefined), []);
  assert.deepEqual(parsePorts(''), []);
  assert.deepEqual(parsePorts(51731), [51731]);
  assert.deepEqual(parsePorts('51731,51732'), [51731, 51732]);
  assert.deepEqual(parsePorts([51731, '51732']), [51731, 51732]);
});

test('平台地址的环境变量是壳自己的开关，不传给 DSH 进程', () => {
  // launch.js 透传 JX_ 开头的变量时，跳过 JX_DESKTOP_ 开头的和壳自己登记的（config.js 的 ENV）。两条这里都要占住。
  const shellOwn = new Set(Object.values(ENV));
  for (const name of Object.values(envNames)) {
    assert.match(name, /^JX_DESKTOP_PLATFORM_/);
    assert.ok(shellOwn.has(name), name);
  }
});
