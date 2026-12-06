import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { syncSite } from './sync.ts';

const MARKER = '由 website/scripts/sync.ts 生成，不要直接改';

function fixture(run: (repo: string, docs: string) => void): void {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'website-sync-'));
  const docs = path.join(repo, 'docs');
  fs.mkdirSync(docs);
  fs.writeFileSync(path.join(repo, 'README.md'), '# 匠心\n\n## 现状\n\n见[产品](docs/03-product.md)与[总览](README.md#现状)。\n');
  fs.writeFileSync(path.join(docs, '03-product.md'), '# 产品\n');
  fs.writeFileSync(path.join(docs, '_meta.json'), JSON.stringify(['index', 'overview', '03-product']));
  try {
    run(repo, docs);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
}

test('开发文档保留 README 正文与锚点，不生成官网组件入口', () => {
  fixture((repo, docs) => {
    syncSite(repo);
    const overview = fs.readFileSync(path.join(docs, 'overview.md'), 'utf8');
    assert.match(overview, /## 现状/);
    assert.match(overview, /\[产品\]\(03-product\.md\)/);
    assert.match(overview, /\[总览\]\(overview\.md#现状\)/);
    assert.match(overview, /title: 总览/);
    const home = fs.readFileSync(path.join(docs, 'index.md'), 'utf8');
    assert.match(home, /# 匠心开发文档/);
    assert.match(home, /\[文档总览\]\(overview\.md\)/);
    assert.doesNotMatch(home, /MarketingHome|DownloadPage/);
    assert.equal(fs.existsSync(path.join(docs, 'index.mdx')), false);
    assert.equal(fs.existsSync(path.join(docs, 'download.mdx')), false);
  });
});

test('只迁移带生成标记的旧首页，重复同步不改变页面', () => {
  fixture((repo, docs) => {
    fs.writeFileSync(path.join(docs, 'index.mdx'), `{/* ${MARKER} */}\n<MarketingHome />\n`);
    fs.writeFileSync(path.join(docs, 'download.mdx'), `{/* ${MARKER} */}\n<DownloadPage />\n`);
    syncSite(repo);
    assert.equal(fs.existsSync(path.join(docs, 'index.mdx')), false);
    assert.equal(fs.existsSync(path.join(docs, 'download.mdx')), false);
    const files = ['index.md', 'overview.md'];
    const first = files.map(name => fs.readFileSync(path.join(docs, name), 'utf8'));
    syncSite(repo);
    assert.deepEqual(files.map(name => fs.readFileSync(path.join(docs, name), 'utf8')), first);
  });
});

test('任一保留路径有人工文件时停止，既不覆盖也不提前移除旧首页', () => {
  for (const name of ['index.md', 'index.mdx', 'download.md', 'download.mdx', 'overview.md', 'overview.mdx']) {
    fixture((repo, docs) => {
      const legacy = `# 旧总览\n<!-- ${MARKER} -->\n`;
      fs.writeFileSync(path.join(docs, 'index.md'), legacy);
      fs.writeFileSync(path.join(docs, name), '# 人工内容\n');
      assert.throws(() => syncSite(repo), /不是生成物，不能覆盖/);
      assert.equal(fs.readFileSync(path.join(docs, name), 'utf8'), '# 人工内容\n');
      if (name !== 'index.md') assert.equal(fs.readFileSync(path.join(docs, 'index.md'), 'utf8'), legacy);
    });
  }
});
