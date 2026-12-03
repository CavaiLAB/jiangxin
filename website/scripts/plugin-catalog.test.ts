import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { missingFromMeta, parseRepoFileUrl, rewriteLinks } from './site-map.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const catalog = path.join(repo, 'docs/plugins');

function linksIn(markdown: string): string[] {
  const links: string[] = [];
  rewriteLinks(markdown, (url, kind) => {
    if (kind === 'link') links.push(url);
    return null;
  });
  return links;
}

test('网站收录所有交付的插件与示例，提供用法和有效的实现文件链接', () => {
  // 登录卡片直接注册在认证宿主里，其余按插件包或社区清单发现。
  const sources = new Map([['login-card', 'apps/console/auth/src']]);
  for (const root of ['plugins', 'examples', 'examples/plugins']) {
    for (const entry of readdirSync(path.join(repo, root), { withFileTypes: true })) {
      const folder = `${root}/${entry.name}`;
      if (!entry.isDirectory() || !['package.json', '.claude-plugin/plugin.json', '.qian-plugin/plugin.json']
        .some(manifest => existsSync(path.join(repo, folder, manifest)))) continue;
      assert.ok(!sources.has(entry.name), `插件名重复，需为 ${folder} 指定独立页面`);
      sources.set(entry.name, folder);
    }
  }

  const pages = readdirSync(catalog).filter(name => name.endsWith('.md') && name !== 'index.md');
  for (const slug of sources.keys()) assert.ok(pages.includes(`${slug}.md`), `插件缺少文档 docs/plugins/${slug}.md`);
  const index = linksIn(readFileSync(path.join(catalog, 'index.md'), 'utf8'));
  const meta = JSON.parse(readFileSync(path.join(catalog, '_meta.json'), 'utf8'));
  assert.deepEqual(missingFromMeta(meta, pages.map(name => name.slice(0, -3))), [], '插件侧栏有遗漏');

  for (const page of pages) {
    assert.ok(index.some(url => path.posix.normalize(url) === page), `插件目录未链接 ${page}`);
    const source = readFileSync(path.join(catalog, page), 'utf8');
    const sections = new Map(source.split(/^## /m).slice(1).map(section => {
      const end = section.indexOf('\n');
      return [section.slice(0, end).trim(), section.slice(end + 1).trim()];
    }));
    for (const heading of ['功能介绍', '如何使用', '代码位置']) {
      assert.ok(sections.get(heading), `${page} 缺少「${heading}」内容`);
    }
    const files = linksIn(sections.get('代码位置')!).map(parseRepoFileUrl).flatMap(link => link ? [link.path] : []);
    assert.ok(files.length > 0, `${page} 需要链接到仓库的具体文件`);
    for (const file of files) assert.ok(statSync(path.join(repo, file), { throwIfNoEntry: false })?.isFile(), `${page} 源码文件不存在 ${file}`);
    const folder = sources.get(page.slice(0, -3));
    if (folder) assert.ok(files.some(file => file.startsWith(folder + '/')), `${page} 缺少 ${folder}/ 下的源码链接`);
  }
});
