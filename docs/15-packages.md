# 包与应用的去向

> 状态：2026-11-27 新写。产品负责人同一天给了产品页面的新方向（已定）：Kun 保持现有基础框架和接口，继续负责认证、会话和权限；登录、工作区和管理端等产品页面统一放到匠心重新设计，旧布局和样式可以淘汰；次序是先列清各个包的去向，再修订文档，再用登录页跑通前后端流程。这一篇是第一步里匠心这一半的清单。
>
> 「到了哪一步」一列是事实，按目录里的文件与构建脚本核对过，依据写在同一行。「去向」一列里标「已定」的出自产品负责人的裁定，其余是整理时的提议，没有拍板。Kun 那边的包、已发布的包、文档、示例和站点导航，在 Kun 的仓库里整理，这里只列匠心要接替的几样，见第 2.3 节。
>
> 认证页与微信扫码确认小程序归属管理端（已定），代码都在 `apps/console/`。认证页按第 3 节的托管方案独立构建。

## 1 怎么读

「到了哪一步」分四档：

| 档 | 指什么 |
|---|---|
| 有代码能跑 | 有源码和能执行的脚本或检查，照它的说明能在本机跑起来 |
| 只有骨架 | 有目录与配置，没有能用的功能 |
| 只有文档 | 目录里只有说明 |
| 还没有 | 目录还没有建 |

「去向」分五种：照旧；重新设计（留着这个位置，内容按新的方向重做）；新建；归并（并进别的包或目录）；归档（不再改，留作参考或退掉）。

## 2 清单

### 2.1 应用与服务

| 项 | 是什么 | 到了哪一步 | 依据 | 去向 |
|---|---|---|---|---|
| [`apps/web/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/web/README.md) | Web 端在本机的启动脚本，和放在反向代理后面的验证 | 已有。本机可使用开发模型，单机托管实例调用 Kun 开放的模型 | `start.sh`、`dev.sh` 调发行目录的启动器 `distribution/bin/jx-dsh`；`proxy-test/run.sh` 在 Docker 里做实际转发的验证 | 照旧，留作本机试用与反向代理的验证。按人托管的那部分放进新建的工作区服务（工作区服务归匠心，已定） |
| [`apps/desktop/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/desktop/README.md) | 桌面端：薄的 Electron 壳，里面跑发行目录里的 DSH | 有代码能跑，原型，没有发布过 | `src/` 下是壳的主进程与页面；`package.json` 里有 `dev`、`test`、`smoke`、`pack:mac`；`tests/` 下有单测 | 照旧。桌面端走薄壳（已定） |
| [`apps/console/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/README.md) | 管理端 | 已有登录与模型管理页面 | 浏览器 Cordis 应用、同源管理 API | 放本仓库；照匠心的设计规范重新设计，Kun 里现有的租户与成员页、平台控制台、旧的应用外壳在这里重做（已定） |
| [`apps/console/auth/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md)（认证页） | 登录、选择租户（界面上叫「选择工作空间」）、强制改密、单点登录的落点这一族页面；找回密码还没有 | 有代码能跑：已通过 Kun 的登录联调，并接入单机版网关 | `src/` 下三个落点的页面；`tests/` 下的单测；`e2e/` 下对着 Kun 联调环境的浏览器流程；`.github/workflows/auth-pages.yml` 在 CI 里跑类型检查、单测与构建 | 归入管理端（已定）。由身份服务托管，见第 3 节。什么时候换上、Kun 里那一套什么时候退，待定，见 [DSH 与企业级平台的对接](09-dsh-integration.md)第 4.1 节 |
| [`apps/console/wechat-signin/`](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/wechat-signin/README.md) | 在微信中确认电脑端的扫码登录 | 有代码能跑，支持游客预览 | `miniprogram/` 下的确认页、`prepare.mjs` 和交互测试 | 归入管理端（已定），由部署方用自己的小程序发布 |
| 工作区服务 | 接工作区域名，登录后将成员送到自己的 DSH 实例 | 已有。单机版接入租户模型目录和对话接口 | `services/workspace/`，C# |

### 2.2 包、插件与样板

| 项 | 是什么 | 到了哪一步 | 依据 | 去向 |
|---|---|---|---|---|
| [`packages/brand-theme/`](https://github.com/CavaiLAB/jiangxin/blob/main/packages/brand-theme/README.md)（`@jx/brand-theme`） | 品牌包：把 DSH 界面上的名称、标志、主题色和文案换成匠心的 | 有代码能跑，装在发行目录里 | `src/` 下有宿主与浏览器两半；`pnpm run check` 跑类型检查、单测、构建；发行目录里有它的打包件和生成的补丁 `70-jx-brand-theme.yml` | 照旧。配色现在是从 logo 取样的初稿，设计规范定稿以后跟着改（提议） |
| [`packages/enterprise-workbench/`](https://github.com/CavaiLAB/jiangxin/blob/main/packages/enterprise-workbench/README.md)（`@jx/enterprise-workbench`） | 企业插件的样板：自己的后端接口加一个整页面板，设备台账的数据是假的 | 有代码能跑，作为样板装在发行目录里 | `src/` 下有宿主、浏览器两半和共用的协议；`tests/` 下两组单测；发行目录里有打包件和补丁 `80-sample-jx-enterprise-workbench.yml` | 照旧，当写插件的模板。包的说明写着正式发行前从发行目录拿掉 |
| [`packages/ui-kit/`](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)（`@jx/ui-kit`） | 界面组件包：shadcn 生成的基础组件、手写的数据表格和抽屉，和插件的构建脚本 `jx-dsh-plugin-build`；另有不依赖 DSH 的一组 `standalone/`。源码库，不是插件 | 有代码能跑 | `src/` 下给插件用的组件；`standalone/` 下的样式变量与基础组件，认证页在用；`tests/` 下五组单测；`tools/build-plugin.mjs` 是构建脚本 | 照旧，是匠心各处页面共用的组件层。基础组件用 shadcn 加 Tailwind，放这个包（已定）；做成一个插件、各插件共用一份（已定，工作线 9）。认证页和管理端不在 DSH 里跑：把不依赖 DSH 的基础组件分成 `standalone/` 一组，是提议，已照此实现，见第 3 节 |
| 以后可能加的四个包：`dsh-compat`、`enterprise-auth`、`enterprise-policy`、`enterprise-audit` | DSH 实例一侧的兼容层、登录对接、工具护栏、审计 | 只有文档 | 只写在 [packages 的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/README.md)里，名字和分工是提议 | 照旧作提议。`enterprise-auth` 管的是 DSH 实例一侧，认证页不放进它（提议） |

### 2.3 Kun 里由匠心接替的页面

Kun 的仓库里有几样产品页面，都是 Kun 的 pnpm 工作区里不发布的私有包，装的是已归档的 Qian 发布的包。新方向以后由匠心接替；它们在 Kun 里留不留、什么时候退，由 Kun 的仓库列，退掉的时点到时再问产品负责人。

| Kun 里的 | 是什么 | 匠心这边接替的 |
|---|---|---|
| `packages/qian-identity-ui` | 认证页族：登录、多租户选择、强制改密、连接器落点。构建产物由身份服务在 `/login` 下同源托管 | 匠心的认证页（已定放匠心重新设计），在 `apps/console/auth/`，本机跑通了。部署里换上新页面以前登录照它用，这是整理时的读法；什么时候换、它什么时候退，待定 |
| `packages/qian-tenancy-signup-ui` | 租户自助开通的申请人公开页（注册并申请开通）与平台运营的申请页 | 申请人公开页也是给人看的产品页面，随产品页面一起到匠心重做，这是整理时的读法，待定；现在登录页上的「申请开通」仍链到它。运营的申请页并进管理端（提议） |
| `apps/qian-shell`、`packages/qian-shell-kit`、`packages/qian-tenancy-ui` | 旧的应用外壳、外壳的接线、租户与成员页 | 管理端。旧外壳、租户与成员页在匠心的管理端里重做（已定） |

### 2.4 发行、工具与站点

| 项 | 是什么 | 到了哪一步 | 依据 | 去向 |
|---|---|---|---|---|
| [`distribution/`](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md) | 发行目录：钉死版本的 DSH、以打包件装入的插件包、配置补丁、启动器与启动前检查。Web 端和桌面端共用 | 有代码能跑 | `npm ci --ignore-scripts` 以后 `node bin/jx-preflight.mjs` 能过；`vendor/` 下两个打包件；`patches/` 下 11 个配置补丁；`scripts/vendor-packages.sh` 重打插件包 | 照旧。检查接进 CI（已定），还没有做 |
| [`patches/`](https://github.com/CavaiLAB/jiangxin/blob/main/patches/README.md) | 对 DSH 源码的补丁 | 只有骨架：两个样例，没有用于任何构建 | 两个 `.patch` 文件；`apps/desktop/scripts/check-patches.sh` 只检查它们能不能打上 | 照旧。原则上不改 DSH 的源码 |
| [`contracts/`](https://github.com/CavaiLAB/jiangxin/blob/main/contracts/README.md) | 以后从 Kun 的契约生成的类型 | 只有文档 | 目录里只有 `README.md` | 照旧占位。认证页要调的账号接口进了 Kun 的公开契约以后，类型从那里生成到这里（提议）；现在认证页里的类型是照身份服务的说明手写的 |
| [`brand/`](https://github.com/CavaiLAB/jiangxin/blob/main/brand/README.md) | 匠心 logo 的原图，不在任何代码许可之内 | 有原图 | `source/` 下五张图 | 照旧。认证页、管理端和品牌包用同一份原图（提议）；认证页已照此实现 |
| [`tools/mock-model/`](https://github.com/CavaiLAB/jiangxin/blob/main/tools/mock-model/README.md) | 本机的假模型服务 | 有代码能跑 | `server.mjs`，只用 Node 自带模块 | 照旧 |
| `tools/check-shell-vars.mjs` | 查 shell 脚本里变量后面紧跟中文的写法 | 有代码能跑 | 单个脚本，`AGENTS.md` 里写了什么时候跑 | 照旧 |
| [`tests/egress/`](https://github.com/CavaiLAB/jiangxin/blob/main/tests/egress/README.md) | 外联检查：在不通外网的容器网络里看实例想连哪些地址 | 有代码能跑，要 Docker | `run.sh`、`build-images.sh` 与三份镜像定义 | 照旧 |
| [`website/`](https://github.com/CavaiLAB/jiangxin/blob/main/website/README.md) | 文档站，只放本仓库的文档 | 有代码能跑，CI 在构建 | `pnpm build`；`.github/workflows/docs-site.yml` 在每个 PR 上构建、合并后发布 | 照旧。加上给大模型的入口，见[在平台上做开发](11-development.md)第 10 节（提议） |
| `.github/workflows/` | CI | 文档站、管理端与组件包、工作区的检查 | `docs-site.yml`、`auth-pages.yml`、`workspace.yml`。其中 `auth-pages.yml` 检查 `apps/console/` 下的管理界面、认证页、微信确认小程序和共用的 `packages/ui-kit/` | 照旧。产品代码的检查接进 CI（已定） |
| `deploy/` | 产品的部署清单 | 还没有 | 目录没有建 | 新建。放这里、只有一套、企业版与单机版共用（已定） |
| `docs/` | 平台的文档 | 有 | 本站 | 照旧 |

本仓库里没有 Qian 的包要归档：匠心的代码不装 `@cavailab/qian-*`。

## 3 认证页、管理端与工作区各在哪

| | 放在哪 | 状态 |
|---|---|---|
| 管理端 | `apps/console/` | 已实现登录与模型服务管理 |
| 认证页 | `apps/console/auth/`，独立构建成静态页面，由 Kun 身份服务在自己的域名下通过 `/login/` 同源托管 | 归属管理端，认证与会话由 Kun 负责（已定）。托管方案已在本机联调环境跑通 |
| 微信扫码确认小程序 | `apps/console/wechat-signin/`，由微信打开 `pages/confirm/index` 确认登录 | 归属管理端（已定），随部署方的小程序独立发布 |
| Agent 工作区 | 界面是 DSH 自己的客户端（已定），从 `distribution/` 启动；Web 端前面是工作区服务 | 工作区服务由匠心维护，C# 实现在 `services/workspace/` |

认证页独立构建，由身份服务托管，依据如下。

- **凭据只在身份服务的域名里。** Kun 的认证页规格（草案）写的原则是：密码、验证码、选择租户用的票据只在身份服务同源的页面与 HttpOnly 的 cookie 里流转，不经过别的应用的脚本。所以认证页要和身份服务同源。
- **Kun 现在就能托管别人构建的认证页。** 身份服务有一个配置项指向认证页的构建产物目录，在 `/login` 下同源托管，现有的那一套就是这样装上去的。照现在的代码看，换成匠心构建的产物，不用为此改 Kun 的代码；新页面要守它的托管约定：产物以 `/login/` 为基路径，根上要有 `index.html`，`/login`、`/login/select-tenant`、`/login/connector/{connectorId}` 这些页面路由都回到这个入口。见 Kun [身份服务的说明](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Identity.Server/README.md)。在本机的联调环境里试过：换上匠心的产物，Kun 的代码一行没改；联调宿主把托管目录写死在 Kun 检出里的一个路径上，要把产物放进那里，做法见[认证页的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md)。
- **返回发起登录的应用。** 管理界面由网关在 `/admin/` 提供。管理端和工作区都可以发起登录，认证页完成身份验证后返回发起方。

三者共用什么（提议，除标了已定的）：

| 共用的 | 怎么用 |
|---|---|
| 基础组件 | `@jx/ui-kit`，shadcn 加 Tailwind（已定）。它原来只按 DSH 插件写：抽屉的壳是 DSH 的弹窗，数据表格用了 DSH 的控件，几处样式照 DSH 量出来，构建脚本产出的是 DSH 插件。认证页和管理端不在 DSH 里跑，所以把不依赖 DSH 的基础组件分成 `standalone/` 一组，由用它的应用各自打包，提议，已照此实现：认证页在用，两个插件包的构建产物没有变；管理端同样使用这一组 |
| 设计规范 | 同一份，见[设计规范](16-design.md)。规范还是底稿；登录页用到的部分有了第一版，是提议 |
| 品牌 | 同一份 logo 原图与产品名（已定用匠心的名称与 logo）。品牌包是 DSH 插件，认证页和管理端不装它，从 `brand/` 取原图，配色取设计规范里的那一套；认证页已照此实现 |
| 登录状态 | 照 Kun 现有的做法，各自做依赖方：浏览器在身份服务那里登录一次，身份服务的域名上留下单点登录的会话；管理端经 Kun 的网关、工作区服务用 Kun 的登录组件，各自走授权码流程换自己的会话，已经登录过就不用再输一遍。令牌不进浏览器的脚本。哪个页面都不另存一套用户 |

## 4 用登录页跑通前后端：匠心这一侧先要有什么

用登录页跑通前后端流程（已定）。下面是匠心这一侧要先有的东西，是提议；「等不等 Kun」一列写明哪几样要等 Kun，「现在」一列是按这张表做了以后的事实。

| 要先有的 | 是什么 | 等不等 Kun | 现在 |
|---|---|---|---|
| 登录页的设计 | 设计规范里登录页的模板：版式、状态、错误态、深浅色、中英文 | 不等 | 第一版有了，是提议，见[设计规范](16-design.md)第 3、5.1 节 |
| 认证页的应用 | `apps/console/auth/`：构建、本机预览、单测，产物能被身份服务托管 | 不等 | 有了 |
| 能在 DSH 以外用的基础组件 | 见第 3 节「基础组件」一行 | 不等 | 有了：`@jx/ui-kit/standalone` |
| 调哪些接口 | 身份服务的账号接口（在 `/api/identity` 下：取防伪令牌、登录、选择租户、改密、列连接器等）与 OpenID Connect 的协议端点。接口已有，写在身份服务的说明里 | 要等：账号接口还没有进 Kun 的公开契约。进了以后从契约生成类型放 `contracts/` | 照身份服务的说明手写了封装与类型，契约还没有 |
| 错误怎么显示 | 结构化错误按 Kun 冻结的契约；页面按错误码分支 | 部分要等：认证相关的错误码在 Kun 的认证页规格里还是提案，要先登记 | 页面按错误码出中英文文案；错误码的登记还在等 Kun |
| 本机怎么起 | 构建认证页，起 Kun 的身份服务或本机联调的宿主，让它托管这份产物，再起一个最小的依赖方 | 要等：托管目录怎么配、本机联调的宿主怎么起，要写进 Kun 的使用文档 | 本机能起：把产物放进 Kun 联调宿主托管的目录、让它跳过自己的那一套，见认证页的说明。Kun 的使用文档还没有写 |
| 登录以后到哪 | 已定的是普通用户进工作区、管理员进管理端、入口页兜底。跑通这一步时工作区服务和管理端都还没有，用一个最小的依赖方页面显示当前的人与租户、能登出 | 不等 | 没有另做依赖方页面：用的是 Kun 联调环境里的外壳（经网关），它显示当前的人与租户、能登出 |
| 品牌 | 新页面直接用匠心的名称与 logo | 不等 | 有了 |
| 验收 | 浏览器打开依赖方，跳到匠心的登录页（在身份服务的域名下），账号密码登录；有几个租户时选择租户；回到依赖方，显示当前的人与租户；登出。密码错、限流这些错误态照 Kun 的规则显示；页面里没有 Qian 的包；过一遍自动的无障碍检查 | 不等 | 在本机对 Kun 的联调环境跑过：登录、选择、切换、退出后重新登录、强制改密、密码错与锁定、单点登录都过；限流只在单测里；页面里没有 Qian 的包，构建后自动核对；自动的无障碍检查没有严重问题；Kun 现有的外壳验收换上新页面以后也全过。浏览器流程要真实的身份服务，在本机跑，CI 里只跑类型检查、单测与构建 |

认证页的其余几页排在登录页跑通以后：2026-11-27 的答复里定了先做找回密码与验证码登录，其余随后；和新方向合起来，登录页先跑通，再做这两样，这是整理时的读法，见[路线](13-roadmap.md)第 2.4 节。

## 5 在哪里

| 主题 | 在哪里 |
|---|---|
| 各端是什么、登录以后到哪 | [产品形态](03-product.md) |
| 匠心、Kun、DSH 各管什么 | [总体架构](04-architecture.md)第 2 节 |
| 登录怎么接、认证页现在怎么托管 | [DSH 与企业级平台的对接](09-dsh-integration.md)第 4 节 |
| 认证页的代码、本机怎么起、怎么验收 | [认证页的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md) |
| 三步的次序 | [路线](13-roadmap.md)第 2.4 节 |
| 界面怎么设计 | [设计规范](16-design.md) |
| 开发者和 Agent 从哪里找组件、接口与示例 | [在平台上做开发](11-development.md)第 10 节 |
