import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rspress/core';
import { remarkDiagrams } from './scripts/remark-diagrams.ts';
import { remarkRepoLinks } from './scripts/remark-repo-links.ts';
import { REPO_URL } from './scripts/site-map.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

// 开发文档独立构建，不包含官网页面。
const docsDir = path.join(here, '..', 'docs');

// 部署在子路径下时用 DOCS_BASE 指定，例如 /jiangxin/
const base = process.env.DOCS_BASE ?? '/';

// 导航写在 docs/_nav.json，侧栏写在 docs/_meta.json：两个文件都在时，Rspress 给整站生成一张侧栏。
// 配置里一旦写 nav 或 sidebar，它就不再读这两个文件。
export default defineConfig({
  root: docsDir,
  outDir: path.join(here, 'doc_build'),
  siteOrigin: 'https://jiangxin.zcclaw.cn',
  base,
  lang: 'zh',
  title: '匠心开发文档',
  description: '匠心平台的架构、插件与开发说明。',
  logoText: '匠心工业智能体平台',
  // 产物里的链接带 .html，任何静态服务器都能直接打开
  route: { cleanUrls: false },
  markdown: {
    // 死链与失效的锚点在构建时报错
    link: { checkDeadLinks: true, checkAnchors: true },
    remarkPlugins: [
      [remarkRepoLinks, { docsDir }],
      // ```mermaid 代码块在构建时渲染成静态 SVG，页面不带图表脚本
      [remarkDiagrams, { docsDir }],
    ],
  },
  // 图表的颜色与字体接到站点的主题上
  globalStyles: path.join(here, 'styles', 'diagrams.css'),
  // 不用持久的构建缓存：缓存命中的页面不会重新编译，指向它的失效锚点就查不出来。
  // 站点很小，每次全量构建只要一两秒。
  builderConfig: { performance: { buildCache: false } },
  themeConfig: {
    socialLinks: [{ icon: 'github', mode: 'link', content: REPO_URL }],
    enableScrollToTop: true,
  },
});
