import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rspress/core';

const here = path.dirname(fileURLToPath(import.meta.url));

// 官网只扫描四个公开页面；开发文档由 rspress.docs.config.ts 独立构建。
export default defineConfig({
  root: path.join(here, 'pages'),
  outDir: path.join(here, 'site_build'),
  base: process.env.SITE_BASE ?? '/',
  siteOrigin: 'https://zcclaw.cn',
  lang: 'zh',
  title: '匠心工业智能体平台',
  description: '企业级的 AI 原生平台。人用自然语言说清要什么，智能体把它落成可运行的系统；系统上线后在人的反馈里继续改进。',
  route: { cleanUrls: false },
  search: false,
  llms: false,
  markdown: { link: { checkDeadLinks: true, checkAnchors: true } },
  builderConfig: {
    performance: { buildCache: false },
    // 视频和字幕都作为独立资源输出，字幕不使用 data URL。
    output: { dataUriLimit: { media: 0 } },
  },
  themeConfig: { nav: [], sidebar: {}, enableScrollToTop: false },
});
