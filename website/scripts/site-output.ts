// 官网与开发文档的产物隔离校验；发布前也重新执行，避免两个 artifact 混推。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export type SiteTarget = 'website' | 'docs';
const MANIFEST = 'site-target.json';
const PUBLIC_HTML = ['404.html', 'download.html', 'guide.html', 'index.html', 'plugins.html'];
const DOCS_REQUIRED = ['index.html', 'overview.html', '14-governance.html', 'plugins/index.html'];
const TEXT_FILE = /\.(?:html|js|json|map|txt|md|mdx)$/i;
// 文档路由不能藏在 JS、JSON 或另一个名字的搜索索引里。
const INTERNAL_ROUTE = /(?:\/?(?:\d{2}-[a-z][\w-]*|overview|glossary)\.(?:html|mdx?)|\/plugins\/[\w-]+\.(?:html|mdx?))/;
const INTERNAL_TEXT = ['协作约定', 'Co-Authored-By:', 'AGENTS.md', '## 进度日志'];

function artifactFiles(dir: string, relative = ''): string[] {
  return fs.readdirSync(path.join(dir, relative), { withFileTypes: true }).flatMap(entry => {
    const name = path.posix.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`产物中不允许符号链接：${name}`);
    return entry.isDirectory() ? artifactFiles(dir, name) : [name];
  });
}

export function inspectOutput(target: SiteTarget, outputDir: string): void {
  const files = artifactFiles(outputDir);
  const html = files.filter(file => file.endsWith('.html')).sort();
  if (target === 'docs') {
    for (const file of DOCS_REQUIRED) {
      if (!files.includes(file)) throw new Error(`开发文档产物缺少 ${file}`);
    }
    return;
  }
  if (JSON.stringify(html) !== JSON.stringify(PUBLIC_HTML)) {
    throw new Error(`官网只允许四个公开页面与 404.html，实际为：${html.join('、')}`);
  }
  for (const file of files) {
    if (/search[_-]?index/i.test(file)) throw new Error(`官网不能包含搜索索引：${file}`);
    if (!TEXT_FILE.test(file)) continue;
    const text = fs.readFileSync(path.join(outputDir, file), 'utf8').replaceAll('\\/', '/');
    const internal = text.match(INTERNAL_ROUTE)?.[0] ?? INTERNAL_TEXT.find(marker => text.includes(marker));
    if (internal) throw new Error(`官网产物 ${file} 含有开发文档内容：${internal}`);
  }
}

export function stampOutput(target: SiteTarget, outputDir: string, sourceCommit: string): void {
  inspectOutput(target, outputDir);
  fs.writeFileSync(path.join(outputDir, MANIFEST), `${JSON.stringify({ target, sourceCommit })}\n`);
}

export function verifyOutput(target: SiteTarget, outputDir: string, sourceCommit: string): void {
  inspectOutput(target, outputDir);
  const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, MANIFEST), 'utf8')) as Record<string, unknown>;
  if (manifest.target !== target) throw new Error(`产物目标是 ${String(manifest.target)}，不能发布到 ${target}`);
  if (manifest.sourceCommit !== sourceCommit) throw new Error('产物源提交与当前检出不一致，请重新构建');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [target, outputDir, mode, ...extra] = process.argv.slice(2);
    if ((target !== 'website' && target !== 'docs') || !outputDir || (mode !== undefined && mode !== '--stamp') || extra.length) {
      throw new Error('用法：node scripts/site-output.ts <website|docs> <产物目录> [--stamp]');
    }
    const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    if (mode === '--stamp') stampOutput(target, outputDir, sourceCommit);
    else verifyOutput(target, outputDir, sourceCommit);
    console.log(`${target} 产物隔离与来源检查通过`);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
