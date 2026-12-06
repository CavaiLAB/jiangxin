# 官网与开发文档

官网与开发文档共用 Rspress 和依赖，但分别扫描内容、构建和发布。官网面向使用者，只提供首页、插件、使用说明和客户端下载四个页面；开发文档保留完整的平台、架构、插件实现与开发资料。

| | 官网 | 开发文档 |
|---|---|---|
| 站点入口 | [匠心官网](https://zcclaw.cn/) | [匠心开发文档](https://jiangxin.zcclaw.cn/) |
| 配置 | `rspress.config.ts` | `rspress.docs.config.ts` |
| 内容根目录 | `pages/` | 仓库根的 `docs/` |
| 构建目录 | `site_build/` | `doc_build/` |
| 搜索 | 关闭，不生成文档搜索索引 | 保留文档搜索 |
| 发布 | 独立的官网托管构建 | `docs-site` 产物分支 |

文档只有一份，以 Markdown 放在仓库里，在 GitHub 上也能直接读。官网不复制开发文档、不提供文档导航，也不把它们打入浏览器脚本或搜索索引。

## 怎么跑

需要 Node 24 与本目录 `package.json` 指定版本的 pnpm，在本目录执行：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

常用命令：

| 命令 | 用途 |
|---|---|
| `pnpm dev` | 官网开发服务器 |
| `pnpm dev:docs` | 同步并启动开发文档服务器 |
| `pnpm build` | 只构建官网，生成 `site_build/` 并校验隔离边界 |
| `pnpm build:docs` | 构建开发文档，生成 `doc_build/` |
| `pnpm build:all` | 先构建官网，再构建开发文档；CI 使用此命令 |
| `pnpm preview` | 预览官网产物 |
| `pnpm preview:docs` | 预览开发文档产物 |
| `pnpm sync` | 只同步开发文档入口与 README 总览 |

官网子路径用 `SITE_BASE`，开发文档子路径用 `DOCS_BASE`，例如 `SITE_BASE=/jiangxin/ pnpm build`。官网的 canonical 地址始终指向正式域名 `https://zcclaw.cn`。

## 官网页面

| 页面 | 入口 | 组件 |
|---|---|---|
| 首页 `/` | `pages/index.mdx` | `components/MarketingHome.tsx` |
| 插件 `/plugins.html` | `pages/plugins.mdx` | `components/PluginsPage.tsx` |
| 使用说明 `/guide.html` | `pages/guide.mdx` | `components/GuidePage.tsx` |
| 下载客户端 `/download.html` | `pages/download.mdx` | `components/DownloadPage.tsx` |

四个页面共用 `components/SiteShell.tsx` 的导航和页脚。导航为首页、应用场景、插件、使用说明和下载客户端；应用场景定位到首页对应区域。官网组件里的链接要用 `siteLink()` 处理部署子路径，不链入开发文档的总览、路线、源码说明或工程资料。

产品预览按需引用 `docs/_images/client-design/` 中的设计图，并标明为界面示意。吉祥物 `docs/_images/website/mascot.png` 来自 `brand/source/icon-512.png`，品牌图片不在代码的 MIT 许可内。导入图片不会让 `docs/` 中的 Markdown 页面进入官网构建。

下载页按实际发行状态展示，公开安装包没有发布时直接说明，不用占位链接冒充可用下载。正式发版后更新对应平台的真实下载地址、版本和系统要求。

修改页面后运行类型检查和构建，并检查桌面与窄屏布局、键盘操作、链接以及文字对比度。

## 开发文档来源

| 页面 | 来源 | 生成物 |
|---|---|---|
| 文档根页 `/` | 同步脚本生成的开发资料入口 | `docs/index.md` |
| 文档总览 `/overview.html` | 根目录的 `README.md` | `docs/overview.md` |
| 平台与插件开发文档 | `docs/` | 不复制原文 |

两个生成入口不进 Git，不要手改。同步脚本会清理带生成标记的旧官网入口 `docs/index.mdx` 和 `docs/download.mdx`；遇到人工同名文件会停止，避免误删。

README 的站内链接继续指向 `/overview.html`，正文与原有锚点保留。文档站的页面路径保持原样，官网的四个页面不占用文档站路由。

文档链接照 GitHub 上点得开的写法写，构建时改写：

- README 中指向 `docs/` 的相对链接转换为站内页面。
- 指向本仓库 `main` 上文档的完整 GitHub 地址，在文档站中存在时转换为站内地址。
- README 中指向不进站点的仓库文件，转换为 GitHub 地址。
- 别的仓库、仓库首页或钉住提交的链接保持原样。
- `docs/` 中指向 `docs/` 以外的文件，使用完整的 GitHub 地址。

死链和失效锚点会让文档构建失败。顶部导航在 `docs/_nav.json`，侧栏在 `docs/_meta.json`；新增文档页面或目录须登记侧栏。

## 图与插件目录

Mermaid 代码块由 `scripts/remark-diagrams.ts` 在构建时渲染成静态 SVG，颜色随文档主题切换；样式位于 `styles/diagrams.css`。语法或绘图错误会中止构建并报出源文件和行号。

每做一个插件，仍须在[插件开发目录](../docs/plugins/index.md)登记独立页面，写清功能介绍、如何使用和代码位置，同时更新 `docs/plugins/index.md` 与 `docs/plugins/_meta.json`。使用入口或源码位置改变时同步更新。官网的插件介绍面向普通使用者，独立于这些开发资料。

## 构建隔离检查

`build:site` 和 `build:docs` 完成后执行 `scripts/site-output.ts`：

- 官网产物只能有四个公开 HTML 页面和框架的 `404.html`。
- 官网不得包含搜索索引文件；HTML、JS、JSON、文本和源码映射中也不得混入内部文档路由与工程正文标记。
- 开发文档产物必须保留首页、总览、协作约定与插件目录，避免以删掉文档来满足官网隔离。
- 每份产物写入 `site-target.json`，标明 `website` 或 `docs` 以及源提交。

开发文档发布前重新执行检查，确认产物目标和源提交都正确。只改导航、在构建后删几个 HTML 文件，或互换两个 artifact，都不能通过对应检查。

## 部署

官网由独立的 Cloudflare Worker `jiangxin-website` 托管。连接 `CavaiLAB/jiangxin` 仓库，生产分支为 `main`、根目录为 `website`，关闭其他分支的自动预览部署。构建命令与部署命令分别为：

```bash
pnpm install --frozen-lockfile && pnpm build
npx wrangler deploy
```

`wrangler.jsonc` 将 `site_build/` 配置为静态资源目录，并声明 `zcclaw.cn` 为此 Worker 的自定义域名；`workers_dev: true` 保留独立预览地址。Wrangler 版本固定在本项目的开发依赖中。`html_handling: none` 保留 `.html` 页面地址，`pages/public/_redirects` 将根路径 `/` 内部重写到 `/index.html`；未知页面使用 `404.html`。可用 `pnpm exec wrangler dev` 检查与部署一致的静态路由。

自定义域名只声明 `zcclaw.cn`；已有 Worker 上的其他域名继续使用原配置。官网发布不经过 `docs-site` 分支，也不部署 `doc_build/`。CI 的 `public-website` artifact 用于检查与留档，生产官网由 Cloudflare 从 `main` 独立构建发布。

开发文档仍由 `.github/workflows/docs-site.yml` 发布：在 PR 中对两个站点运行类型检查、脚本测试和构建，上传 `public-website` 与 `docs-site` 两份独立 artifact；主干触发发布时仅取 `docs-site` artifact，推送到 `docs-site` 分支。原开发文档部署继续从此分支拉取。

`docs-site` 分支是发布产物，只有一个提交，每次整体替换，上次有而本次没有的文件不会残留。不要直接修改该分支。`build-info.json` 记录实际源提交和发布时间。

需要重发开发文档时，可以在干净的主干检出运行：

```bash
pnpm docs:publish
```

发布脚本核对构建来源、主干历史、站点输入变化及分支租约；构建后主干的站点输入已经更新时会拒绝旧产物。脚本固定发布开发文档，不接受官网 artifact。

## 检查

```bash
pnpm typecheck
pnpm test
pnpm build:all
```

`scripts/sync.test.ts` 检查迁移保护与 README 锚点；`site-output.test.ts` 检查产物隔离、搜索索引和来源标记；`publish.test.sh` 使用临时的假远端检查发布与防陈旧行为，不操作真实远端。插件登记、文档链接和图表也有对应测试。
