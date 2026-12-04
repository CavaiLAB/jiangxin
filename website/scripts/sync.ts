// 生成官网页面入口与文档总览：README.md → docs/overview.md。
//
// 宣传页与下载页引用 website/components/，三个页面入口都是生成物，不进 git。
// README 里的链接在生成时改写成站内的相对链接。
// 生成之后检查 docs/_meta.json 列全了 docs/ 顶层的页面。
//
// 用法：
//   node scripts/sync.ts

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingFromMeta, rewriteLinks, rewriteReadmeUrl } from './site-map.ts';

const MARKER = '由 website/scripts/sync.ts 生成，不要直接改';
const PAGE = /\.mdx?$/;

/** 预料之内的失败：只报一句话，不带调用栈。 */
class SyncError extends Error {}

/** 先检查所有保留路径，防止覆盖人工文件或产生同一路由的两种扩展名。 */
function assertGeneratedPagesFree(docsDir: string): void {
  for (const name of ['index.md', 'index.mdx', 'download.md', 'download.mdx', 'overview.md', 'overview.mdx']) {
    const file = path.join(docsDir, name);
    if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes(MARKER)) {
      throw new SyncError(`docs/${name} 不是生成物，不能覆盖。index、download 与 overview 是站点保留的页面名`);
    }
  }
}

/**
 * 以前的同步还把别的仓库的文档生成到 docs/frameworks/，取来的原文缓存在 website/.cache/sources/。
 * 本机还留着的就删掉：不删，前一处会被构建进站点，两处都会被 git 当成新文件。
 */
function removeOldOutputs(repoRoot: string): void {
  const docsDir = path.join(repoRoot, 'docs');
  const websiteDir = path.join(repoRoot, 'website');
  // 已经通过生成标记检查；移除旧入口和相同路由的另一种扩展名。
  for (const name of ['index.md', 'download.md', 'overview.mdx']) {
    fs.rmSync(path.join(docsDir, name), { force: true });
  }
  const frameworksDir = path.join(docsDir, 'frameworks');
  const marker = path.join(frameworksDir, '.generated');
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').includes(MARKER)) {
    fs.rmSync(frameworksDir, { recursive: true, force: true });
    console.log('删掉了以前生成的 docs/frameworks/');
  }
  const cacheDir = path.join(websiteDir, '.cache');
  const sourcesCache = path.join(cacheDir, 'sources');
  if (fs.existsSync(sourcesCache)) {
    fs.rmSync(sourcesCache, { recursive: true, force: true });
    if (fs.readdirSync(cacheDir).length === 0) fs.rmdirSync(cacheDir);
    console.log('删掉了以前的缓存 website/.cache/sources/');
  }
}

function generateOverview(repoRoot: string): void {
  const docsDir = path.join(repoRoot, 'docs');
  // 改写链接时要知道目标在不在站点里。总览这时可能还没生成，但它一定会在。
  const exists = (sitePath: string): boolean => sitePath === 'overview.md' || fs.existsSync(path.join(docsDir, sitePath));
  let body: string;
  try {
    body = rewriteLinks(fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8'), (url, kind) => rewriteReadmeUrl(url, exists, kind));
  } catch (error) {
    throw new SyncError(`README.md：${(error as Error).message}`);
  }
  // 总览的一级标题就是站点名，浏览器标题里会重复，另给一个页面标题。
  const head = body.startsWith('---') ? '' : '---\ntitle: 总览\n---\n\n';
  fs.writeFileSync(path.join(docsDir, 'overview.md'), `${head}${body.trimEnd()}\n\n<!-- ${MARKER} -->\n`);
}

function generateMarketingPages(docsDir: string): void {
  const pages = [
    { name: 'index', component: 'MarketingHome', title: '匠心工业智能体平台', description: '企业级的 AI 原生平台。人用自然语言说清要什么，智能体把它落成可运行的系统；系统上线后在人的反馈里继续改进。' },
    { name: 'download', component: 'DownloadPage', title: '下载匠心', description: '匠心客户端下载与使用指南，了解各平台的可用状态、源码和构建方式。' },
  ];
  for (const { name, component, title, description } of pages) {
    const content = `---\ntitle: ${title}\ndescription: ${description}\npageType: custom\nnavbar: false\n---\n\nimport ${component} from '../website/components/${component}';\n\n<${component} />\n\n{/* ${MARKER} */}\n`;
    fs.writeFileSync(path.join(docsDir, `${name}.mdx`), content);
  }
}

/** 一个目录下该出现在侧栏里的条目：页面（不带扩展名）与子目录。以 _ 或 . 开头的和 public 不算。 */
function sidebarEntries(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !/^[_.]/.test(entry.name) && entry.name !== 'public')
    .filter((entry) => entry.isDirectory() || PAGE.test(entry.name))
    .map((entry) => entry.name.replace(PAGE, ''));
}

/** docs/ 顶层的每个页面与目录都要列在 docs/_meta.json 里，没列的不会出现在侧栏。 */
function assertSidebarComplete(docsDir: string): void {
  const entries = sidebarEntries(docsDir);
  let missing: string[];
  try {
    missing = missingFromMeta(JSON.parse(fs.readFileSync(path.join(docsDir, '_meta.json'), 'utf8')), entries);
  } catch (error) {
    throw new SyncError(`docs/_meta.json 读不了：${(error as Error).message}`);
  }
  if (missing.length > 0) {
    throw new SyncError(`docs/_meta.json 里没有列出：${missing.join('、')}。没列出的页面不会出现在侧栏里`);
  }
}

export function syncSite(repoRoot: string): void {
  const docsDir = path.join(repoRoot, 'docs');
  assertGeneratedPagesFree(docsDir);
  removeOldOutputs(repoRoot);
  generateOverview(repoRoot);
  generateMarketingPages(docsDir);
  assertSidebarComplete(docsDir);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 0) throw new SyncError(`不认识的参数：${args.join(' ')}\n用法：node scripts/sync.ts`);
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    syncSite(repoRoot);
    console.log('已生成官网、下载页与文档总览');
  } catch (error) {
    if (!(error instanceof SyncError)) throw error;
    console.error(`同步失败：${error.message}`);
    process.exitCode = 1;
  }
}
