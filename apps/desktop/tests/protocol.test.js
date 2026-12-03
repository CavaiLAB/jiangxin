'use strict';

/**
 * 自定义协议（jiangxin://open）、欢迎页法务链接映射、外链限频与取消错误判定的单测。不启动 Electron。
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const { AccountError } = require('../src/account/errors');
const {
  LEGAL_LINKS,
  PROTOCOL_OPEN_URL,
  PROTOCOL_SCHEME,
  classifyProtocolArgv,
  createRateLimiter,
  findProtocolUrlInArgv,
  isAllowedProtocolUrl,
  isCancelledError,
  resolveLegalUrl,
} = require('../src/protocol');

test('自定义协议：只认无参的 jiangxin://open 或 jiangxin://open/，拒绝其它路径、参数、控制字符与协议', () => {
  assert.equal(PROTOCOL_SCHEME, 'jiangxin');
  assert.equal(PROTOCOL_OPEN_URL, 'jiangxin://open');
  for (const ok of ['jiangxin://open', 'jiangxin://open/', 'JIANGXIN://OPEN', 'jiangxin://Open/']) {
    assert.equal(isAllowedProtocolUrl(ok), true, ok);
  }
  for (const bad of [
    '',
    null,
    undefined,
    123,
    'dsh://open',
    'jiangxin://close',
    'jiangxin://open/extra',
    'jiangxin://open?token=abc',
    'jiangxin://open?',
    'jiangxin://open#frag',
    'jiangxin://open#',
    'jiangxin://open?#',
    'jiangxin://user:pass@open',
    'jiangxin://@open',
    'jiangxin://:@open',
    'jiangxin://open:8080',
    'jiangxin://open:',
    'jiangxin://open/.',
    'jiangxin://open/..',
    'jiangxin://open\u0000',
    'jiangxin://op\nen',
    'jiangxin://op\ren',
    'jiangxin://op\ten',
    '  jiangxin://open  ',
    'https://jiangxin.example/open',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'jiangxin://' + 'a'.repeat(80),
  ]) {
    assert.equal(isAllowedProtocolUrl(bad), false, JSON.stringify(bad));
  }
});

test('second-instance 参数提取与分类：区分合法协议、非法协议与普通二次启动', () => {
  assert.equal(findProtocolUrlInArgv(null), null);
  assert.equal(findProtocolUrlInArgv(['electron', '--flag', 'dsh://open']), null);
  assert.equal(findProtocolUrlInArgv(['electron', '--flag', 'jiangxin://open?x=1']), null);
  assert.equal(findProtocolUrlInArgv(['electron', '--flag', 'jiangxin://open']), 'jiangxin://open');

  assert.equal(classifyProtocolArgv(null), 'none');
  assert.equal(classifyProtocolArgv(['electron', '--flag']), 'none');
  assert.equal(classifyProtocolArgv(['electron', 'dsh://open']), 'none');
  assert.equal(classifyProtocolArgv(['electron', 'jiangxin://open?evil=1']), 'rejected');
  assert.equal(classifyProtocolArgv(['electron', '  JIANGXIN://open ']), 'rejected');
  assert.equal(classifyProtocolArgv(['electron', '--flag', 'jiangxin://open']), 'allowed');
});

test('法务链接映射：只认 terms 与 privacy 两个键，映射到固定 https 地址', () => {
  assert.equal(resolveLegalUrl('terms'), 'https://legal.deepsingularity.cn/legal/user-privacy-policy.html');
  assert.equal(resolveLegalUrl('privacy'), 'https://legal.deepsingularity.cn/legal/privacy-policy.html');
  assert.equal(LEGAL_LINKS.terms, 'https://legal.deepsingularity.cn/legal/user-privacy-policy.html');
  assert.equal(LEGAL_LINKS.privacy, 'https://legal.deepsingularity.cn/legal/privacy-policy.html');
  for (const bad of ['https://evil.example', '', 'other', 'toString', null, undefined, 1]) {
    assert.equal(resolveLegalUrl(bad), null, String(bad));
  }
});

test('取消错误判定：只认 code === cancelled 的 AccountError', () => {
  assert.equal(isCancelledError(new AccountError('cancelled', '已取消')), true);
  assert.equal(isCancelledError(new AccountError('denied', '已拒绝')), false);
  assert.equal(isCancelledError(new Error('cancelled')), false);
  assert.equal(isCancelledError(null), false);
});

test('外链限频：窗口内达上限拒绝，过窗恢复', () => {
  let clock = 1000;
  const allow = createRateLimiter({ limit: 3, windowMs: 10_000, now: () => clock });
  assert.equal(allow(), true);
  assert.equal(allow(), true);
  assert.equal(allow(), true);
  assert.equal(allow(), false);
  clock += 9_999;
  assert.equal(allow(), false);
  clock += 1;
  assert.equal(allow(), true);
});
