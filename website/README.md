# 官网与文档站

用 [Rspress](https://rspress.rs) 提供匠心宣传首页、客户端下载页与平台文档。文档来源是根目录的 `README.md` 与 `docs/`。

文档只有一份，以 Markdown 放在仓库里，在 GitHub 上直接能读。站点不另存副本，也不要求文档换写法。

## 怎么跑

需要 Node 22.18 以上、pnpm。在本目录下：

```bash
pnpm install
```

```bash
pnpm dev
```

```bash
pnpm build
```

```bash
pnpm preview
```

`pnpm dev` 是本机预览，改 `docs/` 下的文件会即时刷新。`pnpm build` 的产物在 `doc_build/`，`pnpm preview` 用来看构建产物。

## 页面从哪来

| 站点里的页面 | 来源 | 在 git 里 |
|---|---|---|
| 宣传首页 `/` | `components/MarketingHome.tsx` | 页面入口生成到 `docs/index.mdx`，不进 git |
| 下载页 `/download.html` | `components/DownloadPage.tsx` | 页面入口生成到 `docs/download.mdx`，不进 git |
| 文档总览 `/overview.html` | 根目录的 `README.md` | 生成到 `docs/overview.md`，不进 git |
| 平台文档 | `docs/` | 就是原文件 |

`pnpm dev` 与 `pnpm build` 开头都会先同步一次，生成官网页面入口和文档总览。单独同步用 `pnpm sync`。

改了根目录的 `README.md`，要重新同步才看得到；`docs/` 下的文件不用。

## 宣传与下载页面

宣传首页由 `components/MarketingHome.tsx` 展示，下载页由 `components/DownloadPage.tsx` 展示，两页共用 `components/SiteShell.tsx` 的导航和页脚。修改页面后运行 `pnpm typecheck` 与 `pnpm build`，并检查桌面和窄屏布局、键盘操作与链接。

产品预览复用 `docs/_images/client-design/` 的设计图，页面上标明为设计示意。吉祥物 `docs/_images/website/mascot.png` 来自 `brand/source/icon-512.png`，品牌图片不在代码的 MIT 许可内。

下载页按实际发行状态展示：当前没有公开客户端安装包，macOS 仅提供本机构建指南；源码 ZIP 单独标明用途。发布正式安装包后，在 `DownloadPage.tsx` 中更新对应平台的下载链接、版本和系统要求，不用占位链接冒充可用下载。

## 链接

文档里的链接照 GitHub 上点得开的写法写，站点在生成时改写：

| 文档里的写法 | 在站点里 |
|---|---|
| 相对路径，如 `docs/04-architecture.md` | 站内对应的页面 |
| 本仓库主干上的文档的完整地址，如 `https://github.com/CavaiLAB/jiangxin/blob/main/README.md` | 站内那一份；站点里没有这一页就仍去 GitHub |
| 根目录的 `README.md` 里用相对路径指向不进站点的文件，如 `AGENTS.md` | GitHub 上的地址 |
| 别的仓库的地址、指向仓库本身的地址、写了提交号的地址 | 不动 |

死链和失效的锚点会让 `pnpm build` 失败。

几条约束：

- 文档只收录根目录的 `README.md` 和 `docs/`；宣传与下载页的组件在 `components/`。图片要放在 `docs/` 下。
- 链接用 Markdown 的写法。直接写的 HTML `<a>` 标签不会被改写。
- `docs/index.mdx`、`docs/download.mdx` 和 `docs/overview.md` 留给生成物，不要手改。同步脚本只迁移带生成标记的旧 `docs/index.md`；遇到人工同名文件会停止，不会覆盖。
- 根目录 `README.md` 的文档链接指向文档总览，保留正文与锚点；宣传首页和下载页独立使用完整页面布局。
- `docs/` 里的文档要指向根目录的 `README.md` 时，写完整的 GitHub 地址。

## 图

图用 Mermaid 语法写在 `` ```mermaid `` 代码块里。同一份源码有两处渲染：

| 在哪里看 | 谁渲染 |
|---|---|
| GitHub 上 | GitHub 自己 |
| 站点上 | 构建时用 [Pele](https://github.com/obsidianmd/pele) 渲染成静态 SVG，页面不带图表脚本 |

两边排出来的样子不一样。写图的时候以意思清楚为准，不必为了某一边的排法去调节点的顺序。

- 颜色与字体跟着站点的主题走，亮色暗色自动切换。对应关系在 `styles/diagrams.css`。
- 图按正文一栏的宽度排版，横排的图太宽时会改成竖排。窗口窄的时候图先缩小，缩到原大小的四分之三为止，再窄就横向滚动。这几个数在 `scripts/diagrams.ts` 的开头。
- 图画不出来会让 `pnpm build` 失败，报出是哪个文件的第几行。Pele 对齐的是 Mermaid 12.1 的语法，GitHub 上能显示的写法它不一定都认。
- 改了图，跑一次 `pnpm dev` 或 `pnpm build`，看看站点上的样子。

## 导航与侧栏

- 顶部导航在 `docs/_nav.json`，侧栏在 `docs/_meta.json`。
- `docs/` 顶层新增页面或目录，要在 `docs/_meta.json` 里登记，没登记的同步时会报错。
- 导航里的「Kun」打开 [Kun 开发文档](https://kun.zcclaw.cn/)。

## 插件目录

顶部导航的「插件」打开 [插件目录](../docs/plugins/index.md)。每个插件有独立页面，正文放在 `docs/plugins/<插件名>.md`。从[微信扫码登录](../docs/plugins/auth-wechat.md)可以看到完整写法。

1. 写「功能介绍」，交代插件做什么、装在哪个宿主。
2. 写「如何使用」，给出使用者能照做的菜单路径或命令，交代权限、配置和成功后能看到什么。
3. 写「代码位置」，用完整的 GitHub 文件链接指到注册入口、页面或服务的实现。一个包有几个使用入口时，分别注明。
4. 在同一 PR 更新 `docs/plugins/index.md` 和 `docs/plugins/_meta.json`，分别供总览和侧栏使用。入口或用法改变时更新对应页面，移除插件时一并清理条目。

在 `website/` 下运行 `pnpm test` 核对插件是否已收录、三项内容和源码文件是否齐全，再用 `pnpm build` 检查站内导航与链接。

## 部署

站点部署在 K3s，公网入口是 [匠心官网](https://jiangxin.zcclaw.cn/)。根目录的 `README.md`、`docs/`、`website/` 或 `.github/workflows/docs-site.yml` 在 `main` 上有变更时，CI 把构建产物发布到本仓库的 `docs-site` 分支，部署环境从这个分支取内容。

- 部署清单不在本仓库。
- `docs-site` 分支是发布产物，只有一个提交，每次发布强推。分支的内容整个换成这次的构建产物，上一次有、这次没有的页面不会留下。不要在上面提交东西。
- 站点上的 `/build-info.json` 记录它取自 `main` 的哪个提交、什么时候发布的。
- 要部署在子路径下，构建时用 `DOCS_BASE` 指定，例如 `DOCS_BASE=/jiangxin/ pnpm build`。现在的部署用的是根路径。

需要重新发布时，在 GitHub Actions 的 `docs-site` 工作流中选择 `Run workflow`，分支选 `main`。本地也可以在干净的主干检出中运行下面的命令。如果构建期间主干又有提交，发布脚本会核对上述四处输入是否仍与最新主干一致。

```bash
pnpm site:publish
```

## CI

每个 PR 都运行类型检查、脚本自测和站点构建。死链与失效的锚点会导致构建失败。合并后按「部署」一节中的路径触发自动发布。

## 还没做的

- PR 预览。现在 PR 上只构建和检查，不发布预览。

## 改这里的脚本

```bash
pnpm test
```

```bash
pnpm typecheck
```

脚本在 `scripts/` 下：

| 文件 | 做什么 |
|---|---|
| `sync.ts` | 同步：生成宣传页、下载页入口与 README 文档总览，检查 `docs/_meta.json` 列全了页面 |
| `site-map.ts` | 仓库里的文件对应站点里的哪个页面，文档总览里的链接怎么改写 |
| `remark-repo-links.ts` | 构建时把 `docs/` 里指向本仓库文档的完整 GitHub 地址改成站内的 |
| `diagrams.ts` | 把 Mermaid 语法的图渲染成静态 SVG；排版宽度这几个参数在这里 |
| `remark-diagrams.ts` | 构建时把 `` ```mermaid `` 代码块换成渲染好的图 |
| `publish.sh` | 把构建产物发布到 `docs-site` 分支；`publish.test.sh` 是它的自测，用一个临时的假远端跑 |

图表的样式在 `styles/diagrams.css`。
