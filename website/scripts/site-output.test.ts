import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inspectOutput, stampOutput, verifyOutput } from './site-output.ts';

const COMMIT = 'a'.repeat(40);

function fixture(run: (out: string) => void): void {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-output-'));
  for (const file of ['index.html', 'plugins.html', 'guide.html', 'download.html', '404.html']) {
    fs.writeFileSync(path.join(out, file), '<html><body>匠心</body></html>');
  }
  fs.mkdirSync(path.join(out, 'static'));
  try { run(out); } finally { fs.rmSync(out, { recursive: true, force: true }); }
}

test('官网只包含四个公开页面与 404，并记录构建来源', () => {
  fixture(out => {
    stampOutput('website', out, COMMIT);
    assert.doesNotThrow(() => verifyOutput('website', out, COMMIT));
    assert.throws(() => verifyOutput('website', out, 'b'.repeat(40)), /源提交/);
    assert.throws(() => verifyOutput('docs', out, COMMIT), /开发文档产物缺少/);
  });
});

test('拒绝额外页面、隐藏目录与遗漏的公开页面', () => {
  fixture(out => {
    fs.writeFileSync(path.join(out, 'overview.html'), '开发说明');
    assert.throws(() => inspectOutput('website', out), /只允许四个公开页面/);
    fs.rmSync(path.join(out, 'overview.html'));
    fs.rmSync(path.join(out, 'guide.html'));
    assert.throws(() => inspectOutput('website', out), /只允许四个公开页面/);
  });
});

test('拒绝搜索索引文件，以及混入 JS 或改名索引中的内部路由与正文', () => {
  for (const [file, contents, error] of [
    ['search_index.json', '{}', /搜索索引/],
    ['static/app.js', 'const route="/14-governance.html";', /开发文档内容/],
    ['static/data.json', '{"url":"\\/plugins\\/auth-wechat.html"}', /开发文档内容/],
    ['static/content.json', '{"body":"协作约定"}', /开发文档内容/],
  ] as const) {
    fixture(out => {
      fs.writeFileSync(path.join(out, file), contents);
      assert.throws(() => inspectOutput('website', out), error);
    });
  }
});

test('开发文档保留自己的内容与搜索，但不能使用官网的产物标记', () => {
  fixture(out => {
    for (const file of ['overview.html', '14-governance.html', 'plugins/index.html', 'search_index.json']) {
      fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
      fs.writeFileSync(path.join(out, file), '协作约定');
    }
    stampOutput('docs', out, COMMIT);
    assert.doesNotThrow(() => verifyOutput('docs', out, COMMIT));
    fs.writeFileSync(path.join(out, 'site-target.json'), JSON.stringify({ target: 'website', sourceCommit: COMMIT }));
    assert.throws(() => verifyOutput('docs', out, COMMIT), /不能发布/);
  });
});
