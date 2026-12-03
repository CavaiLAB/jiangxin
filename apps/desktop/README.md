# 匠心工业智能体平台 · 客户端（桌面壳）

一个薄的 Electron 壳的原型，用来验证「薄壳」这条路线，还没有发布过。桌面客户端走薄壳，2026-11-27 定了；两条路线的比较见下面「两条路线」。

## 这是什么

壳做四件事：

1. 从发行目录启动已发布的 DSH `0.2.2-rc.5`（Web 模式，只听 `127.0.0.1:3182`，不自动开浏览器）；
2. 等 DSH 打印就绪行，用里面的令牌换一个认证 cookie，cookie 只放在主进程的内存里；
3. 开一个窗口装载 DSH 的 Web 界面，窗口发往本机 DSH 的请求由壳附上这个 cookie；
4. 退出时把 DSH 停干净。

配了平台地址时，壳还管登录平台这一步：在系统浏览器里登录，登录后在菜单和关于窗口里看得到是谁、在哪个工作空间，可以退出登录。见下面「登录平台」。配了平台地址、又没指定别的模型地址时，DSH 用平台开放给这个人的模型，经壳里的本机模型中转调用，见下面「平台的模型」。

壳这一层管应用名、图标、窗口、菜单、右键菜单、关于、版本号。界面里面的名称和 logo（侧栏、首页、网页标题）由品牌包换（`plugins/brand-theme/`），它装在发行目录里。壳的图标是从匠心的 logo 生成的，和 logo 一样不在代码许可之内，见 [brand 的说明](../../brand/README.md)。

有意不做的事：不登记 `dsh://`（打包产物仅声明自己的 `jiangxin://` 协议用于浏览器登录回跳），不设开机启动，不做自动更新，不往系统路径装命令行，不登录 DSH 上游的账号，不发产品分析。

## 目录

```
apps/desktop/
  src/                  壳的源码（主进程、预加载、关于窗口、启动页、模型用哪里的、本机模型中转）
  src/account/          登录平台：平台地址的配置、授权码加 PKCE、本机回调服务、令牌的存取、登录状态机、界面文字
  scripts/              准备、启动、打包、清理、验证用的脚本
  tests/                单元测试（版本号规则、隔离规则、右键菜单、残留进程的识别、登录）和自检用的界面操作脚本
  tests/helpers/        登录和模型中转测试用的假平台（本机 HTTP 服务，扮演身份服务和网关，网关上有模型服务的三个接口）与小工具
  assets/ build/        图标，由 scripts/make-icons.sh 从 brand/source/icon-1024.png 生成，入库
  docs/                 对上游桌面壳的只读盘点（换品牌的改动面、独有功能、改动频率）
  electron-builder.yml  打包配置
  runtime/              随包的发行目录，由 scripts/install-runtime.sh 从 distribution/ 同步生成，另外构建平台模型适配器（platform-models/），不入库
  release/              构建产物，不入库
  .dev/                 本机状态、缓存、日志、截图，不入库
```

## 前提

- macOS，Apple 芯片。
- 本机有 Node 和 npm，只用来装依赖、跑脚本和测试。应用运行时不用它：DSH 是用 Electron 自带的 Node 跑的。
- 能访问 npm 源（装 Electron、electron-builder 和 DSH 时要下载）。

## 第一次准备

都在 `apps/desktop/` 下执行。先 `source scripts/env.sh`：它把 npm、Electron、electron-builder 的缓存都圈在 `.dev/cache/` 里，不往 `~/.npm` 和 `~/Library/Caches` 写（bash、zsh 都可以 source）。

```bash
source scripts/env.sh
```

```bash
npm ci
```

```bash
node node_modules/electron/install.js
```

```bash
npm run runtime:install
```

```bash
npm run icons
```

说明：

- `node node_modules/electron/install.js` 这一步不能省。npm 11 默认不跑依赖包的安装脚本，Electron 44 的 npm 包也不再自带安装脚本，不手动跑就没有 Electron 的可执行文件。
- `npm run runtime:install` 从 `distribution/` 同步清单、锁文件、补丁、插件包 tarball 和启动前检查到 `runtime/`，再按锁文件装钉死版本的 DSH（约 1.3 GB，要几分钟）。npm 会提示有几个包的安装脚本没跑，在 macOS arm64 上不影响使用，原因见 `distribution/README.md` 的「安装」。
- 最后它构建平台模式用的模型适配器 `runtime/platform-models/adapter.mjs`（`scripts/build-model-adapter.js`）。源码只有一份，`apps/web/managed/adapter.mjs`，托管实例的镜像也用它；打法和镜像一样（esbuild，DSH 的包留作外部依赖，从 `runtime/node_modules` 解析）。esbuild 用仓库根锁文件里登记的版本，经 `npm exec` 取用，第一次要下载。构建完会核对产物里的每个外部依赖都在 `runtime/node_modules` 里找得到。
- 图标已经生成好入库了，换了 logo 才要重跑 `npm run icons`。

## 开发启动

联调本机平台时，在仓库根用 `pnpm dev` 启动 Aspire 17，等 Dashboard 的 `seed` 完成，在另一个终端从仓库根运行 `pnpm dev:desktop`。也可以在首次启动平台前用 `pnpm dev:desktop` 单独打开桌面壳。启动时会核对发行目录的锁文件；插件包有更新或上次安装中断时，会自动重新准备运行时。平台就绪后重启客户端会自动读取本次地址，账号和证书说明见[本机联调环境](../../tools/dev-env/README.md)。

在 `apps/desktop/` 下单独调试壳也可以运行：

```bash
npm run dev
```

第一次会把 `node_modules` 里的 Electron.app 克隆一份到 `.dev/dev-app/匠心工业智能体平台.app`，换上自己的 bundle id（`cn.jiangxin.agent.desktop.dev`）、名称和图标，再用它跑 `src/main.js`。这样开发时的进程身份也是我们自己的，不和别的 Electron 开发共用 `com.github.Electron`。

没注入版本号时，关于里显示「本地开发」。

## 打包

只出 macOS arm64 的应用包：不签名、不公证、不出安装镜像、不发布、不拷进 `/Applications`。

```bash
npm run pack:mac -- 2026.11.20-beta.1
```

产物是 `release/mac-arm64/匠心工业智能体平台.app`（约 1.6 GB，其中发行目录占 1.3 GB）。从构建目录直接运行：

```bash
npm run start:built
```

脚本实际执行的是 `electron-builder --mac --arm64 --dir --publish never --config.extraMetadata.version=<版本号>`，再加两项只属于本机构建的元数据（见「状态目录与隔离」）。

可选的环境变量：

- `JX_PACK_PLATFORM_ISSUER`、`JX_PACK_PLATFORM_GATEWAY`：预置的平台地址，写进包里以后应用启动就认这个平台。见「登录平台」。
- `JX_PACK_STATE_ROOT=<绝对路径>`：换掉写进包里的状态根目录（默认是 `apps/desktop/.dev`）。要把应用拷进「应用程序」长期用，设成不依赖构建目录的位置，比如 `~/Library/Application Support/cn.jiangxin.agent.desktop.dev`。
- `JX_PACK_MOCK_MODEL=1`：本机试用构建自带假模型。应用启动时先用 Electron 自带的 Node 起 `tools/mock-model/server.mjs`（本机空闲端口），再把它的地址和假密钥交给 DSH，不用另外开终端跑假模型。已设 `JX_MODEL_BASE_URL` 时不起；启动时 `JX_DESKTOP_MOCK_MODEL=0` 也能关掉。

```bash
JX_PACK_STATE_ROOT="$HOME/Library/Application Support/cn.jiangxin.agent.desktop.dev" JX_PACK_MOCK_MODEL=1 npm run pack:mac -- 2026.11.21-beta.2
```

打包时：

- 先从 `distribution/` 同步并重装 `runtime/`（`JX_PACK_SKIP_RUNTIME_SYNC=1` 跳过，这时只重新构建一次平台模型适配器），再跑 `runtime/bin/jx-preflight.mjs`，查不过不打；
- 发行目录里要有构建好的平台模型适配器（`platform-models/adapter.mjs`），没有就不打。用 `JX_PACK_DISTRIBUTION_DIR` 换了发行目录时，先用 `node scripts/build-model-adapter.js <那个目录>` 给它构建；
- 用本地 `node_modules/electron/dist`，不另下 Electron；
- `scripts/after-pack.js` 把发行目录整个放进 `Contents/Resources/runtime`（平台模型适配器跟着进去，这一步再核一遍），把 DSH、Electron、Chromium 的许可文件放进 `Contents/Resources/licenses`，把假模型放进 `Contents/Resources/mock-model/`（只是一个文件，一律放；只有打开了才会起），去掉 Electron 自带的示例应用和用不到的权限用途说明；
- 仅声明 `jiangxin://` 协议（`CFBundleURLTypes`，用于浏览器登录成功页拉回主窗口，绝不声明 `dsh://`），不带更新配置。

应用包里 1.3 GB 的发行目录里，有 LibreOffice 的原生引擎和 WASM 版各一份（加起来约 300 MB），还有别的平台用不到的东西，正式发布前要按平台裁剪。DSH 依赖的几百个 npm 包各自的许可还没有汇总，正式发布前要做。

## 版本号

规则见[协作约定](../../docs/14-governance.md)第 7 节。桌面端写不带 `v` 的形式：

| 形式 | 含义 | 例子 |
|---|---|---|
| `YYYY.M.D` | 正式版 | `2026.11.20` |
| `YYYY.M.D-N` | 当天正式版之后的补丁版 | `2026.11.20-1` |
| `YYYY.M.D-beta.N` | 测试版 | `2026.11.20-beta.1` |

- 月和日不补零。校验式（同时校验月日范围）：`^[0-9]{4}\.([1-9]|1[0-2])\.([1-9]|[12][0-9]|3[01])(-([1-9][0-9]*|beta\.[1-9][0-9]*))?$`。不合规的版本号 `pack-mac.sh` 直接拒绝；带 `v` 的会去掉 `v` 再校验。
- 打包时用 `--config.extraMetadata.version=<版本号>` 注入，界面上的版本取 `app.getVersion()`。
- `package.json` 里的 `0.0.0` 是包自己的内部版本号，永远过不了校验式，所以不带版本号打包时关于里显示「本地开发」，不会拿 `0.0.0` 顶替。
- 带 `-beta.` 的显示「测试版」标记。
- 比较新旧要按规则自己比：同一天里 `beta.N` 小于正式版，正式版小于 `-N`。按语义化版本的排序，`2026.11.20-1` 反而排在 `2026.11.20` 前面，所以不能用语义化版本的比较。以后做自动更新时用 `src/version.js` 里的比较函数。
- 关于窗口显示：产品版本、「基于 DSH 0.2.2-rc.5 构建」（读的是发行目录里实际装的版本）、DSH 的 MIT 许可全文、Electron、Chromium、Node 的版本。
- 产品版本号也作为 `JX_PRODUCT_VERSION`（带 `v`）交给 DSH，品牌包显示的是同一个版本；没注入时不设。

## 发行目录

「发行目录」是一个约定：一个目录，里面有 `package.json`（精确依赖 `@deepseek-ai/dsh`）、装好的 `node_modules`，和 `patches/`（要叠加的配置补丁，按文件名顺序）。壳只认这个约定，不关心里面配了什么。仓库里的那一份是 [`distribution/`](../../distribution/README.md)。

- 默认用 `runtime/`。它不单独维护：`scripts/install-runtime.sh` 每次从 `distribution/` 同步，再按锁文件装依赖，所以 Web 端和客户端是同一份 DSH、同一组补丁、同一个品牌包。`runtime/` 下除 `node_modules` 以外都是同步来的，不要手改。
- 运行时换一个：设 `JX_DISTRIBUTION_DIR=<绝对路径>`。
- 打包时换一个打进包里：设 `JX_PACK_DISTRIBUTION_DIR=<绝对路径>`（这时不同步，但照样要过启动前检查）。
- 壳会校验：`package.json` 里的 DSH 是精确版本，装的版本和钉的一致，不一致就不启动。
- DSH 在标准错误里报告没加载我们自己的插件（`jx-` 开头的行、`@jx/` 开头的包：版本对不上或找不到包）时，壳当成启动失败，停掉 DSH、显示失败页，不会带着 DSH 的品牌打开窗口（`src/host.js` 的 `OWN_PLUGIN_NOT_LOADED`）。

壳启动 DSH 时的补丁顺序：发行目录 `patches/` 下的文件按文件名排序，最后加一个壳自己生成的 `zz-desktop-shell.yml`。它总是改一个键：`workspace-controller` 的 `documentsDirectory`，指到状态目录下。发行目录的补丁 15 改的是同一个键，壳的排在最后，以壳的为准。平台模式下它还停掉三行、插入平台模型适配器，见「平台的模型」。

发行目录的补丁要从环境变量取值时（比如模型网关地址 `JX_MODEL_BASE_URL`），名字以 `JX_` 开头的变量原样传给 DSH；壳自己的开关（`JX_DESKTOP_*`、`JX_DISTRIBUTION_DIR`、`JX_PACK_*`）不传。别的变量默认不传，要传就用 `JX_DESKTOP_PASS_ENV` 点名。`JX_MODEL_BROKER`、`JX_MODEL_TICKET_FILE` 例外：只由壳在平台模式下给，父环境里的同名变量不传，点名也不传。

## 壳认的开关

环境变量，或者同名的命令行开关（`JX_DESKTOP_SHOW=0` 等于 `--jx-show=0`，`JX_DISTRIBUTION_DIR` 等于 `--jx-distribution-dir=`）。

| 环境变量 | 作用 |
|---|---|
| `JX_DISTRIBUTION_DIR` | 换一个发行目录 |
| `JX_DESKTOP_STATE_DIR` | 本机状态的根目录（见下） |
| `JX_DESKTOP_PORT` | DSH 的监听端口，默认 3182 |
| `JX_DESKTOP_HOST_NODE` | 用外部的 Node 跑 DSH（给 node 的绝对路径，要求 ≥ 24.9）。默认用 Electron 自带的 Node |
| `JX_DESKTOP_PASS_ENV` | 额外传给 DSH 进程的环境变量名，逗号分隔 |
| `JX_DESKTOP_SHOW` | `0`：窗口全程不显示，也不在程序坞里出现；`inactive`：显示但不抢焦点；其他：正常显示 |
| `JX_DESKTOP_SELFTEST` | 自检：给一个绝对路径的目录，壳启动后截图、写 `selftest.json`，然后退出 |
| `JX_DESKTOP_SELFTEST_STEPS` | 自检时额外跑的界面操作脚本（绝对路径）。只在开发启动和本机构建里生效 |
| `JX_DESKTOP_BLOCK_EXTERNAL` | `1`：窗口发往本机 DSH 以外的请求一律拦下（默认只记到 `logs/window-egress.log`，不拦） |
| `JX_DESKTOP_REMOTE_DEBUG_PORT` | 渲染进程的远程调试端口。9222、9229、9230 会被拒绝（留给用户自己的 DSH），可以用 9322 |
| `JX_DESKTOP_TITLEBAR` | macOS 默认使用 `hiddenInset`。欢迎页背景铺到原生窗口按钮下方，工作台顶部预留可拖动区域。设为 `default` 可切回系统标题栏。Windows 和 Linux 使用系统标题栏 |
| `JX_DESKTOP_PLATFORM_ISSUER` | 平台的身份服务（OIDC 发行方）地址，覆盖打包时预置的那个。见「登录平台」 |
| `JX_DESKTOP_PLATFORM_GATEWAY` | 平台网关的源地址，和上面那个一起给 |
| `JX_DESKTOP_PLATFORM_CLIENT_ID` | 桌面端在平台上登记的客户端编号，缺省 `jiangxin-desktop` |
| `JX_DESKTOP_PLATFORM_LOOPBACK_PORTS` | 登录回调用的本机候选端口，逗号分隔，按顺序试；不给就由系统分配一个空闲端口 |
| `JX_DESKTOP_MOCK_MODEL` | `1`：启动时先起自带的假模型，把地址和假密钥交给 DSH；`0`：不起。不给时看打包时写进包里的 `mockModel`（`JX_PACK_MOCK_MODEL=1`）。已设 `JX_MODEL_BASE_URL` 时一律不起。假模型的输出和请求日志在 `logs/`，壳退出或被强制结束时它跟着退出 |

## 状态目录与隔离

壳的全部本机状态都在一个根目录下，默认是 `apps/desktop/.dev/`：

| 子目录 | 内容 |
|---|---|
| `dsh-home/` | DSH 的状态目录（启动时显式设成 `DSH_HOME`） |
| `agents-home/` | 显式设成 `DSH_AGENTS_HOME`（不设的话 DSH 用 `~/.agents`） |
| `electron-user-data/` | Electron 的用户数据、会话数据、崩溃转储；单实例锁也跟着它 |
| `documents/` | DSH 默认工作区的位置（不设的话 DSH 会建 `~/Documents/deepseek-harness/default-workspace`） |
| `host-cwd/` | DSH 进程的工作目录（DSH 会读工作目录下的 `.env`，所以给它一个自己管的空目录） |
| `account/` | 壳自己的登录状态：加密后的刷新令牌（`session.json`）。不在 DSH 的目录里 |
| `generated/` | 壳生成的配置补丁 |
| `run/` | DSH 进程的记录文件（下次启动时用来清理上次没停干净的进程）；平台模式下还有本机模型中转的票据文件 `model-ticket`（权限 0600，退出时删掉） |
| `logs/` | `desktop-shell.log`（平台模式下也记模型中转的路径、状态码和耗时）、`dsh-host.log`、`window-egress.log`；起了自带假模型时还有 `mock-model.log`、`mock-model-requests.jsonl` |
| `screenshots/` | 自检的截图和结果 |

根目录怎么定：

1. 设了 `JX_DESKTOP_STATE_DIR` 就用它；
2. 开发启动用 `apps/desktop/.dev`；
3. 打好的包用打包时写进去的目录。`pack-mac.sh` 打的是本机构建，默认把 `apps/desktop/.dev` 的绝对路径写进包里，所以在访达里双击也是用这个目录；设了 `JX_PACK_STATE_ROOT` 就写它（要拷进「应用程序」长期用的时候）；
4. 打好的包里既没写、环境变量也没给时，**拒绝启动**并报错，不会退回系统默认位置。正式构建的状态放在哪里，延期，等桌面端正式发布；建议放在 `~/Library/Application Support/` 下以 bundle id 命名的目录里，不用 `~/.dsh`。

另外几条隔离规则（`src/state.js`、`src/launch.js`，测试在 `tests/isolation.test.js`）：

- 状态根目录如果落在 `~/.dsh`、`~/.agents`、`~/Documents/deepseek-harness`、上游桌面版的应用数据目录之内，拒绝启动；
- 传给 DSH 进程的环境变量走白名单，不把壳所在终端的整个环境交出去；
- 遥测关闭（`DSH_TELEMETRY_DISABLED=1`、`DSH_TELEMETRY_MODE=DISABLED`）；npm 源默认指向一个连不上的本机地址（`JX_NPM_REGISTRY` 可改），DSH 不会自己去装东西；
- 用自己的 bundle id（`cn.jiangxin.agent.desktop.dev`，开发启动也用它），打包产物仅声明并注册自己的 `jiangxin://` 自定义协议（只接受 `jiangxin://open` 用于登录回跳拉回主窗口，严禁注册 `dsh://` 或其他协议），不往系统路径装东西；
- 窗口里的外链交给系统浏览器，不开新的 Electron 窗口；页面跳转只留在本机。

`cn.jiangxin.agent.desktop.dev` 和写进包里的 `.dev` 路径只属于本机构建；正式的 bundle id、签名和公证延期，等桌面端正式发布；签名和公证要先有证书。

## 凭据交接

上游桌面壳的做法是：私有的宿主进程通过进程间通信把带令牌的地址报给主进程；主进程自己用它换 cookie、只留在内存里；界面从自定义协议装载，HTTP 由主进程带着 cookie 转发，WebSocket 由请求钩子附上 cookie。薄壳用不了私有宿主，对应的做法是：

1. 已发布的 `dsh` 启动后在标准输出打印 `dsh web: http://127.0.0.1:3182/?token=<令牌>`。上游把这一行定义成给上层程序看的就绪信号。标准输出是壳和子进程之间的私有管道，令牌只进壳的内存。
2. 主进程用这个地址请求一次，拿到 `303` 和 `Set-Cookie: dsh-auth-…`。
3. cookie 只放在主进程的变量里，不进浏览器的 cookie 存储。窗口发往 `127.0.0.1:3182` 的 HTTP 和 WebSocket 请求，由请求钩子附上它（先按主机过滤，进回调后再精确比对主机和端口）。
4. 窗口装载的是不带令牌的干净地址。

结果：页面的地址里没有令牌，页面脚本读不到 cookie，浏览器的 cookie 存储里没有它，磁盘上没有凭据。写日志之前先把令牌和 cookie 的值替换成「已隐去」（`src/host.js` 的 `redact`）。前三点每次自检都查。

壳被强杀时留下的 DSH 进程，下次启动时按记录认出来并清掉：要同时对上进程号、系统记的启动时间、命令行里入口文件路径的英文部分。注意 `ps` 在 C 语言环境下会把路径里的中文转义掉，所以不能拿带中文应用名的完整路径去比（`src/host.js` 的 `isOurHostProcess`，测试在 `tests/host-process.test.js`）。

## 登录平台

壳能登录平台，是原型：对着测试用的假平台走通了；对着本机起的真平台（[本机联调环境](../../tools/dev-env/README.md)），欢迎页和侧栏的账号行在自检里走通过（真的 Electron 窗口，只是不显示），登录与成功回跳这一段的代码也不开窗口走通过（`npm run e2e:dev-env`），见「验证」；装好的应用连部署好的平台还没有验过。登录得到的身份现在只用来调平台开放的模型（见「平台的模型」），还没有拿来做别的事。配了平台地址时，可以跳过登录查看工作区；点击业务控件、准备输入或使用业务快捷键时，桌面端会再次发起登录。平台模式下登录后才有可用模型。

### 平台地址

要两个地址：身份服务（OIDC 发行方）的地址，和网关的源地址。平台现在没有「给一个地址、查出另一个」的办法，所以两个都要给；身份服务的各个端点由它的发现文档（`/.well-known/openid-configuration`）给出，不用配。

- **打包时预置。** 一个安装包带一个默认的平台地址，写进包里（`package.json` 的 `jiangxin.platform`）：

  ```bash
  JX_PACK_PLATFORM_ISSUER=https://id.example.com JX_PACK_PLATFORM_GATEWAY=https://platform.example.com npm run pack:mac -- 2026.12.1-beta.1
  ```

  地址写错了（不是 https、只给了一个、网关带了路径）打包时就报错。另有两个可选项：`JX_PACK_PLATFORM_CLIENT_ID`、`JX_PACK_PLATFORM_LOOPBACK_PORTS`。
- **运行时覆盖。** 开发和联调时用环境变量 `JX_DESKTOP_PLATFORM_ISSUER`、`JX_DESKTOP_PLATFORM_GATEWAY`（另有 `…_CLIENT_ID`、`…_LOOPBACK_PORTS`），逐项盖过预置的。界面上没有改地址的入口。
- 两处都没给时，壳不显示登录入口，菜单「账号」里只有一行「没有配置平台地址」，其余照常。
- 地址必须是 https。只有本机回环地址（`127.0.0.1`、`localhost`、`[::1]`）可以用 http，给开发和测试用。
- 这几个环境变量是壳自己的开关，不传给 DSH 进程。

桌面端在平台上是一个不带密钥的公开客户端，编号缺省 `jiangxin-desktop`。申请的范围是 `openid offline_access qian.api`，访问令牌的受众由平台按这个客户端登记的资源给，壳不在请求里带 `resource`；登记的资源要与网关校验用的受众一致。平台一侧要先登记这个客户端：回调地址是 `http://127.0.0.1:<端口>/callback`。端口两种登记办法壳都撑得住：平台认任意端口时不用配，壳让系统分配一个空闲端口；平台只认登记的端口时，把这些端口配成候选端口，壳按顺序试，被占用就换下一个，都被占用就报错。

### 登录怎么走

授权码加 PKCE（RFC 8252、RFC 7636）。认证在系统浏览器里完成，密码在平台自己的认证页上输入，壳不经手：

1. 读身份服务的发现文档，核对里面的发行方就是配置的那个，各端点和发行方同源。
2. 在 `127.0.0.1` 上临时开一个端口等回调，生成 PKCE 的校验串、`state`、`nonce`。
3. 用系统浏览器打开桌面授权地址。身份站展示客户端专用登录卡片，按管理端的配置列出可用方式；有多个工作空间的人在那里选。如果浏览器已有有效的身份会话，身份站直接显示客户端授权确认卡，上面写明当前账号和工作空间。客户端的欢迎页显示等待浏览器登录和「取消」。
   桌面端这类客户端登录时要在确认页上确认（已定），现在的做法是每次都问、不记住上次的选择：登录以后到确认页，页面上写着是哪个应用、登录的是谁、进的是哪个工作空间，点了「允许」平台才签发。这一步由平台的身份服务强制，壳这一侧不用做什么，只是等回调。
4. 认证页跳回本机的回调地址。壳只认带着本次 `state` 的那一个请求（别的答「已失效」，继续等）；回调里的 `iss` 必须是配置的发行方，不是就拒收。
5. 用授权码和 PKCE 的校验串换令牌，核对身份令牌的发行方、受众、有效期和 `nonce`。
6. 浏览器里的回调页展示居中的成功卡片：匠心品牌标识、绿色勾选与「登录成功」、「请返回 匠心 继续使用」以及匠心蓝主按钮「打开 匠心」。登录后原窗口载入工作区，用户点浏览器里的按钮时再将它拉回前台。
   - **打开客户端回跳（`src/protocol.js`）**：打包构建下「打开 匠心」指向 `jiangxin://open`（仅打包构建注册 `jiangxin` 协议，主进程通过 `open-url` 与 `second-instance` 仅接受严格的 `jiangxin://open`，不含参数/查询串/片段，只做拉回主窗口前台，严禁注册 `dsh://`）；开发启动下系统未注册自定义协议，按钮指向本次本机回调端口上的 `/open?token=<一次性256位令牌>`（校验 `Host`、`GET`、同源 `Sec-Fetch-Site` 与常数时间比对，宽限期 2 分钟且最多响应 10 次，返回 `204 No Content` 保持页面不动并把窗口拉回前台；开始新登录、退出登录或应用退出时立即关闭）。
   - **没成的几种**：在确认页上点了「拒绝」，浏览器回调页显示「已拒绝这次登录」，壳停在欢迎页并写着原因（拒绝时是「这次登录在确认页上被拒绝了。要登录，请重新登录，并在确认页上点『允许』。」）；连不上平台、发行方对不上、平台答复不对或超时，停在欢迎页并写着原因，本机回调端口随之关闭。

等回调最多等 10 分钟；超时、取消、出错都会收场，端口不留着。回调页是一张不带脚本的静态页（`Content-Security-Policy: default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'`），按浏览器的语言显示中文或英文。

### 令牌放哪

- **刷新令牌**用 Electron 的 `safeStorage` 加密后存在状态目录的 `account/session.json`，密钥由系统钥匙串保管。文件里同时记着发行方和客户端编号，平台地址换了，旧的不会被发到新地址去。
- **访问令牌和身份令牌**只在主进程的内存里。
- 都**不写进环境变量，不传给 DSH 进程，不写进 DSH 的配置或凭据文件，不进渲染进程**。页面拿到的只有展示用的信息：登录了没有、叫什么、哪个工作空间。
  - 启动页的几个调用（查询状态、登录、取消登录、直接进入、打开法务条款）只暴露给壳自己的启动页；主进程收到调用时会再核一遍是不是主窗口主框架里的启动页发的；打开法务条款只接受枚举值 `'terms' | 'privacy'`，固定映射到预设的 https 地址并经限频后交给系统浏览器。
  - DSH 的界面里只有侧栏账号行用的 `window.jiangxinDesktop.account`（见「界面」）：读展示用的信息、订阅变化、两个动作（登录、退出登录）。两个动作只在页面「用户刚操作过」（`navigator.userActivation.isActive`）时才发给主进程，没有人操作时页面脚本调用会被预加载挡下；主进程再核一遍是不是主窗口主框架、源是不是本机的 DSH，动作名不认识的不认。这道门挡不住人刚点过的几秒之内页面脚本去调，DSH 的界面里的内容又可能受模型左右，所以这里只给人在界面上本来就能做、做了也不丢数据的这两个动作，不给令牌，也不给启动页的控制。
- 平台模式下 DSH 调模型，走壳里的本机模型中转：访问令牌由同在主进程里的中转加在发往平台网关的请求上（`AccountSession` 只给它一个取令牌的方法，别处不调）。DSH 拿到的只是中转的地址和一张票据，票据只在本机、只对这一次运行有效，见「平台的模型」。
- 系统钥匙串用不了时不落盘，登录只保留到退出应用，登录成功时弹一个说明，菜单「账号」里也有一行。自检（`JX_DESKTOP_SELFTEST`）时一律当作钥匙串用不了：登录照常走，不碰系统钥匙串。
- 没登录过的人启动应用，壳不联网、也不去碰系统钥匙串：只有真的要存、要读令牌时才用到它。
- 日志里只写结果和错误码，不写令牌、授权码和授权地址；写日志前还会把 JWT 样子的串隐去（`src/host.js` 的 `redact`）。

### 登录状态与续期

- 启动时本机存着刷新令牌，就静默换一次：成了是已登录，不在启动页停留；平台明确拒绝（过期、被吊销、账号停用）就清掉、回到未登录；一时连不上平台不清，这一次先当未登录，点「登录」时先用存着的再试一次，成了就不用再登录一遍。
- 运行中在访问令牌到期前一分钟续期。平台的刷新令牌是轮换的、旧的用过即作废，所以同一时刻只发一个续期请求，新的一到手先写回磁盘。续期一时不成会重试（30 秒起每次翻倍，封顶 5 分钟）；平台明确拒绝就清掉、回到未登录。
- 要换工作空间，就退出登录后重新登录，在认证页上选；侧栏账号菜单和应用菜单「账号」里不放「切换工作空间」。已经登录时再点「登录」不另起一次登录，只回到 DSH 的界面。
- 「登录的是谁」取身份令牌里的 `name`（有工作空间的身份，是这个人在该工作空间里的成员显示名）。身份令牌里只有工作空间的编号、没有名字，名字用访问令牌经网关问一次平台表面的外壳目录（`GET /api/capabilities/shell`，取 `tenant.name`，`tenant.id` 要等于身份令牌里的 `tenant_id`）；网关的外壳聚合接口 `GET /api/shell/bootstrap` 只认浏览器的 Cookie 会话，带访问令牌是 401，不用它。平台一侧没有工作空间的账号不问。问不到不算登录失败，只是不显示工作空间，下次续期时再问。
- 身份令牌的签名壳不验：它是壳自己从令牌端点取回来的，里面的声明也只用来显示，不拿来做放行的判断。
- 桌面端登录以后，在平台的身份服务里有它自己的一份账号会话（已定），不挂在浏览器那次登录上：
  - 浏览器里退出、在浏览器里切换工作空间，桌面端都不掉线，身份还是登录时确认的那个工作空间。
  - 平台的会话列表里桌面端单独一行，本人和管理员可以单独让它下线；被下线以后，下一次续期被平台拒绝，壳清掉令牌、回到未登录。
  - 改密码、重置密码、账号或成员被停用、工作空间被冻结或到期、「全部下线」，桌面端照样跟着下线。
  - 这是身份服务一侧的行为，壳的代码不用改：壳只管续期被拒时回到未登录。说明在 [Kun 身份服务的说明](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Identity.Server/README.md)的「会话中心」。

### 界面

- 欢迎页：没登录时启动停在这一页，等用户点击「登录」跳转系统浏览器认证。另一个入口是「先不登录，直接进入」，每次启动都问，不记这个选择。底部展示《服务条款》与《隐私政策》链接，点击交给系统浏览器打开。已登录的人不停留。窗口不显示的运行（自检、验证）不问。
  页面是浅色的科技感背景（网格、淡淡的代码与工业字符、角落的神经网络连线、底部一团青色光），吉祥物站在全息底座上，三枚标签「说清要什么」「落成可运行的系统」「在反馈里继续改进」；系统设了「减少动态效果」时动效都停下。深色跟着系统。正在启动、启动失败两种状态用同一个背景，内容不变。全部写在 `src/loading.html` 里（启动页的内容安全策略不放宽：样式内联，脚本只从本地文件来）。
- 侧栏的账号行：在 DSH 侧栏底部「设置」的上面，是独立的小插件 [`plugins/desktop-account`](../../plugins/desktop-account/README.md)，随发行目录装进来，只在客户端里显示（Web 端和托管实例的页面上没有 `jiangxinDesktop.account`，它什么都不注册）。
  - 已登录：头像（名字里的一个字）、名字、工作空间、上下箭头。点开往上弹的菜单：抬头（名字）、当前工作空间（只是显示）、分隔、「退出登录」。不放「切换工作空间」「打开管理端」。
  - 没登录：「未登录 / 登录后才能用平台的模型」加「登录」小按钮。
  - 侧栏收起成窄栏时只剩头像：已登录点开菜单（往右弹），没登录点了就登录。
  - 「登录」：主窗口回到欢迎页并在系统浏览器里启动登录；「退出登录」：先退出，再回到欢迎页。
- 应用菜单的「账号」：没登录是「登录…」；正在登录是一行说明和「取消登录」；已登录显示名字、工作空间和「退出登录」，做的事和侧栏账号行一样。
- 关于窗口多一行「账号」。
- 登录这一块的文字有中文、英文两套，壳里按系统语言挑。壳原有的菜单和启动页「正在启动」那几行文字还只有中文。

### 退出登录

先清本机：磁盘上的刷新令牌和内存里的令牌。再让平台吊销刷新令牌（身份服务的吊销端点，RFC 7009）；平台一侧没成（连不上、没有吊销端点）不影响本机已经退出。

退出以后主窗口回到欢迎页。

退出只退桌面端自己（已定）：平台收到吊销，连桌面端那份账号会话一起结束，会话列表里它那一行随之消失；浏览器里的登录、别的应用的登录都不动。平台一侧没成的那种情况，桌面端那份会话留在平台上，到期自己结束，也可以在会话列表里让它下线。

### 还没做的

- 装好的应用还没有连部署好的平台验过（系统钥匙串、https 的平台地址、系统注册的 `jiangxin://open` 协议拉起）。对着本机联调环境里真的身份服务：自检走的是真的 Electron 窗口（只是不显示），令牌不存（不碰钥匙串）；联调脚本里是无头的 Chromium 走系统浏览器登录与回跳，令牌存取用的是测试用的内存密钥。
- 已经发出去的访问令牌到期前（平台现在是 15 分钟）仍然有效，退出登录时壳只是把它从内存里丢掉了。
- 账号菜单的抬头只有名字：身份令牌里没有邮箱或账号名，壳也不另外去问。角色也拿不到，账号行只显示工作空间。
- 「先不登录」不记，下次启动还会问。
- 界面上不能改平台地址。
- 只在 macOS 上试过。

## 平台的模型

DSH 用哪里的模型，壳在拉起 DSH 之前定下来（`src/model-mode.js`），一次运行里不变：

| 情况 | 模式 | 做什么 |
|---|---|---|
| 设了 `JX_MODEL_BASE_URL`（打包时预置了平台地址的应用除外，见下） | 直连 | 和以前一样：走发行目录补丁 10 配的路由，直连这个地址，密钥取 `JX_MODEL_API_KEY` |
| 没设 `JX_MODEL_BASE_URL`，配置了平台地址（打包时预置，或 `JX_DESKTOP_PLATFORM_*`，见「平台地址」） | 平台 | 用平台开放给这个人的模型，见下 |
| 两样都没有 | 假模型 | 和以前一样：补丁 10 的缺省地址，或者自带的假模型（`JX_DESKTOP_MOCK_MODEL`、`JX_PACK_MOCK_MODEL`） |

平台地址配得不合法时当没配置（登录也不可用）。`desktop-shell.log` 里记着这次是哪种模式。

打包时预置了平台地址的应用不认 `JX_MODEL_BASE_URL`：给了也当没给，不传给 DSH，照平台模式走，`desktop-shell.log` 里记一行说明忽略了它（平台地址的配置这时不可用的话，按没有平台处理，也不直连）。开发启动（`npm run dev`，没打包）和没有预置平台地址的打包应用照旧认它。这一条的判断在 `src/model-mode.js`，打包与否、包里预置的平台地址都是传进去的参数，单测里直接给（`tests/model-mode.test.js`）。

平台模式下：

1. 拉起 DSH 之前，壳在 `127.0.0.1` 的随机端口上起本机模型中转（`src/model-broker.js`）。每次启动生成一张票据（32 字节随机数），写进状态目录的 `run/model-ticket`（权限 0600），退出时删掉。
2. 交给 DSH 的只有两样，都由壳固定给：中转的地址 `JX_MODEL_BROKER` 和票据文件的路径 `JX_MODEL_TICKET_FILE`。
3. 壳生成的 `zz-desktop-shell.yml` 停掉 `llm-pi-ai`、`agent-default-model`、`ui-settings-models` 三行（DSH 自己的模型路由、默认模型、设置里的「模型」页），插入平台模型适配器 `jx-workspace-models`。只停这三行，`config-editor` 和插件管理那几行不动。不起假模型。适配器写的是它在发行目录里的绝对路径：DSH 读补丁时把插入行里的绝对路径换成 file URL，相对路径按补丁文件所在的目录算，而这份补丁在状态目录里。
4. 适配器和托管实例用的是同一份（`apps/web/managed/adapter.mjs`）。它在列模型、解析模型、发起对话之前都问一次中转的 `catalog`，按答复组出 OpenAI 兼容的路由：地址是中转的 `v1/`，密钥是票据。
5. 中转的接口和托管工作区的中转一样：`GET catalog` 转网关的 `GET /api/models/available`，`GET v1/models` 转 `GET /api/models/v1/models`，`POST v1/chat/completions` 转 `POST /api/models/v1/chat/completions`。转发时带上这个人的访问令牌（快到期时先续期），只转请求体、`Content-Type` 和 `Accept`；回程只带状态码、`Content-Type` 和响应体，流式的答复一块一块转，不缓冲；DSH 那头断开就取消上游请求；平台答 401 时续期一次、重试一次。平台的错误原样转回。发往平台的请求和登录一样走 Chromium 的网络栈，认系统代理和系统根证书。这些请求的 User-Agent 一律是只含 ASCII 的 `JiangxinDesktop/<版本> Electron/<版本>`（`src/account/platform-fetch.js`）：Electron 缺省的那个里面有中文的应用名，网关转发时会把整个请求拒掉、答 502。
6. 中转只接受这样的请求：`Host` 是自己的 `127.0.0.1:<端口>`，不带 `Origin`，票据对（按摘要做常数时间比较），是上面三条路径和各自的方法，请求体不超过 8 MiB。
7. 没登录：`catalog` 答 200 的空数组，DSH 的模型选择里没有模型；中转对 `v1/*` 答 401 和一句「请先登录匠心工业智能体平台……」（OpenAI 的错误格式），不过这句只在取完目录、发出对话之间正好登录失效时才用得上，而且 DSH 把 401、403 一律显示成它自己的「API 密钥无效」，显示不出来。没登录时发消息，看到什么分两种：
   - 会话已经用过平台的模型（比如登录时用过、后来退出了登录）：适配器在发起对话之前重新取一次目录，没有可用的模型，就在对话里报「现在没有可用的模型：请先登录匠心工业智能体平台；已经登录的话，是平台还没有向你开放模型，请联系管理员。」，对话请求不发出去。托管实例用的是同一份适配器，模型被全部收回时也是这句。
   - 会话还没有选过模型（比如没登录时新建的会话）：DSH 在调适配器之前就停了，报的是它自己的英文（`agent "…" has no provider/model: …`），适配器管不到这一步。
8. 登录以后不用重启 DSH：适配器每次都重新问中转。不过 DSH 的界面把模型目录缓存着，只在连接重置、模型或设置变更这几种事件之后才重新取。所以先选了「先不登录」、之后从菜单登录的，壳在登录成功时把 DSH 的界面重新载入一次（输入框里没发出去的草稿 DSH 自己存着）。在启动页上登录、启动时恢复登录，都在装载界面之前，不用重新载入。退出登录不重新载入：界面里可能还列着之前的模型，在用过模型的会话里再发消息，看到的是第 7 条说的「现在没有可用的模型……」。
9. 日志里只有中转的路径、状态码、耗时和错误码，没有令牌、票据和请求体。
10. 发行目录里没有构建好的适配器时，平台模式拒绝启动并说明怎么办（先跑 `npm run runtime:install`），不退回假模型。
11. 只能使用平台开放的模型，别的路由的调用会被拒绝并提示。会话选了别的路由时，这一轮在发出去之前结束，对话里显示「这里只能使用匠心工业智能体平台开放的模型。这个会话选的模型不是平台开放的，请在模型列表里换成「匠心模型服务」下的模型。」，不重试。平台模型的路由没有接上时（比如这个名字被别处先用了），应用照常打开，所有模型调用都被拒绝，对话里显示「匠心工业智能体平台开放的模型这次没有接上，在接上之前不能调用任何模型。请联系管理员检查配置。」，DSH 的日志里记一行原因。这一条由适配器负责，托管实例用的是同一份，行为一样。

平台一侧要先准备好两件事：平台上登记桌面客户端时，它登记的资源要和网关校验的受众一致，不然网关不认桌面端的访问令牌，桌面端调模型接口会得到 401；平台的模型组件要启用，并向这个人所在的工作空间开放模型，没开放时目录是空的，发消息时看到什么见第 7 条。

还没做的、没验过的：

- 对着测试用的假平台（`npm run smoke:platform`）和本机联调环境里真的平台（`npm run e2e:dev-env`，模型上游是假模型）各走通过，DSH 都是真的；没有连部署好的平台验过。
- 单测和 `smoke:platform` 里，登录状态机和中转发往平台的请求用的是 Node 自带的 fetch，走不到应用里的 Chromium 网络栈（`platformFetch`），请求头也和应用里的不一样：缺省 User-Agent 里的中文应用名让网关答 502，就是这样漏过去的。`e2e:dev-env` 在 Electron 的主进程里跑，登录、列模型和对话都经 `platformFetch` 对着本机联调环境走；请求头另用两个发到本机回显服务的探测请求核对只含 ASCII，经网关的请求核对没有被答 502。e2e 里 DSH 发的对话是流式的（结果里记着，不是核对项），非流式的对话另外验过一次，中途取消没有单独验过。
- 登录后重新载入界面这一步没有在窗口里验过。
- 只停了第 3 条说的三行，配置编辑和插件管理照旧开着（桌面端可以自己装插件）。配置编辑（`config-editor`）不能单独停：DSH 的设置服务（`settings`）依赖它，停了以后设置服务起不来，设置的读写都会报错（实测）；托管实例也因此不停它。
- 平台的错误是平台自己的格式，不是 OpenAI 的错误格式，DSH 里显示的是状态码加平台答复的原文（冒烟时实测，比如 `503 {"type":…,"title":…,"status":503}`）。
- 会话还没有选过模型时发消息（见第 7 条），看到的是 DSH 自己的英文报错。要显示中文，得改 DSH，或者在没有模型时给会话一个假的模型名，两样都没做。

## 用 Electron 自带的 Node 跑 DSH

`ELECTRON_RUN_AS_NODE=1` 加 `--expose-internals`。后者不能省：DSH 的加载器要用 Node 内部的模块加载器，在 Electron 里只有加这个参数才拿得到；上游桌面壳也是这么跑的。Electron 44.11.5 内置 Node 24.22.3，满足 DSH 要求的 ≥ 24.9。好处是应用不依赖用户机器上装没装 Node：从访达启动时没有终端的环境，找不到系统里的 Node。也可以用 `JX_DESKTOP_HOST_NODE` 换成外部的 Node。

从程序坞或访达启动时 `PATH` 很短，壳给 DSH 的子进程补上 Homebrew 和系统的常见路径，智能体的命令行工具才找得到系统里的程序。上游的完整做法是用登录 shell 跑一次 `env`，薄壳还没做。

## 验证

```bash
npm test
```

单元测试：版本号规则、隔离规则、右键菜单、残留进程的识别、没加载自己插件时的告警识别，协议与法务链接校验（`jiangxin://open` 严格校验、argv 提取、服务条款/隐私政策映射、外链限频），登录（平台地址的配置、PKCE、授权地址的 `display`、本机回调服务含成功引导卡与开发模式 `/open` 宽限回跳、令牌的存取、登录状态机对着假平台走的各条路：正常登录，`state` 不符，发行方不符，超时，取消，端口被占时换下一个，按次换打开方式，已经登录时再登录什么都不做，续期与轮换写回，失效后清空，退出登录与关闭回跳端口，给模型中转的令牌：快到期先续期、同时来的合用一次续期、没登录给空），账号菜单的项（没有「切换工作空间」「打开管理端」），预加载那道「用户刚操作过」的门（在 `node:vm` 里跑预加载，Electron 是假的），以及平台的模型（三种模式各自的补丁和环境变量；预置了平台地址的打包应用不认 `JX_MODEL_BASE_URL`，开发启动和没有预置的照旧认；中转的票据、`Host`、`Origin`、路径与方法、请求体上限、没登录、平台答 401 后续期重试、流式透传与中途断开、只转该转的头；适配器构建脚本里取 esbuild 版本和找外部依赖）。不需要先装依赖，也不需要 `runtime/`（装好了会顺带核一下里面构建好的适配器）。这些测试会在 `127.0.0.1` 上开几个临时端口，在系统临时目录里写几个测完就删的文件；不碰系统钥匙串，不开浏览器。`test` 脚本用通配 `tests/**/*.test.js` 挑测试文件，Node 24（Electron 自带的那一版）和更新的版本都能跑。CI 的 `desktop` 工作流用 Node 24 跑 `npm test`，再在仓库根查覆盖率阈值（`node tools/check-coverage.mjs --group desktop`，阈值在 `tools/coverage-thresholds.json`）。

```bash
npm run smoke
```

不开窗口的冒烟（要先准备好 `runtime/`）：启动 DSH、等就绪、换 cookie、不带 cookie 应得 401、带 cookie 应得 200、日志里没有令牌和 cookie、能停掉、端口释放；端口被占时报「端口 3182 已经被别的程序占用」，不去动占着端口的程序。

```bash
npm run smoke:platform
```

平台模式的冒烟，也不开窗口（要先准备好 `runtime/` 和 Electron）：真的 DSH（用 Electron 自带的 Node 跑，和壳一样）加测试用的假平台加本机模型中转。核对：生成的补丁只停那三行；没登录时 DSH 的模型目录是空的，新建会话发一句话，对话请求没有发到中转（DSH 报的那句只记下来，见第 7 条）；登录以后不重启 DSH，目录里就是平台开放的对话模型；建一个会话、发一句话，平台的答复出现在会话里，平台收到的请求带着登录得到的访问令牌、过得了平台网关的字段白名单；退出登录后目录又是空的，在用过模型的会话里再发一句，会话里出现的是「现在没有可用的模型……」那句（错误码是 DSH 照原文显示的那种），对话请求没有发到中转；第 11 条：带着一条别的路由（背后是冒烟自己起的一个假上游）再起一次 DSH，选它的对话被拒绝、提示是第 11 条的第一句、不重试，假上游一次请求都没收到，平台的模型照常；平台路由的名字被先用掉时再起一次，应用照常起来、日志里记着原因，选哪条路由都被拒绝、提示是第二句，假上游一次请求都没收到；日志里没有票据和令牌；停掉以后票据文件删掉、DSH 的端口释放。状态都在系统临时目录里新建的目录下（DSH 进程的 `HOME`、`TMPDIR` 也指到那里；起 DSH 之前先核一遍 `DSH_HOME`、`DSH_AGENTS_HOME`、`HOME`、`TMPDIR` 都在里面，不在就不跑），DSH 监听一个临时端口，跑完删掉。加 `--keep` 不删，加 `--system-node` 用当前的 node 跑 DSH。

```bash
npm run e2e:dev-env
```

对着本机起的真平台走一遍，也不开窗口：先在仓库根用 `tools/dev-env/dev-env.sh up` 起[本机联调环境](../../tools/dev-env/README.md)（真的 Kun 平台宿主、身份服务和网关，模型上游是假模型），再准备好 `runtime/` 和 Electron。脚本把自己交给 Electron 重新跑，在 Electron 的主进程里走一遍：应用名在就绪前和壳一样设成中文的产品名，不开窗口，也不在程序坞里出现。地址和种子账号从环境的状态目录读（`JX_DEVENV_STATE`，缺省 `tools/dev-env/.dev`），口令只在内存里；浏览器用仓库根装的 Playwright 带的无头 Chromium。补丁、环境变量、登录状态机、令牌存取、模型中转和 DSH 都和壳走同一段代码，发往平台的请求也和壳一样用 `platformFetch`（Chromium 网络栈），请求头和应用里的一样；只换了两处：「打开系统浏览器」换成无头 Chromium，令牌存取用测试用的内存密钥。User-Agent 里的应用版本号是 Electron 自己的（脚本不是从 `package.json` 起的）。核对：`platformFetch` 发到本机回显服务的请求（一个 GET、一个带 JSON 请求体的 POST），收到的请求头全是 ASCII（网关转发时只收 ASCII 的请求头，见到别的答 502）；没登录时 DSH 的模型目录是空的；在系统浏览器的客户端专用登录卡片上用演示工作空间的管理员登录，确认页上写着桌面端的名字和工作空间，点「允许」后回到本机回调，网页显示「登录成功」卡片与「打开 匠心」按钮，点击按钮经开发回跳 `/open`（返回 204）触发壳的回跳回调，壳里显示的是这个人和这个工作空间，平台的会话列表里桌面端自己单独一行（按身份令牌里的 `sid` 认，共用环境里别人的会话不算）；不重启 DSH，目录里就是平台开放给演示工作空间的两条模型；发一句话，假模型的答复经平台出现在会话里，假模型收到的请求用的是上游的模型名、不带任何凭据；退出登录时平台确认吊销，再拿那个刷新令牌续期被拒，会话列表里桌面端自己那一行没了、这次浏览器的登录（带 `current` 的那一行）还在；目录又是空的，在用过模型的会话里再发一句，出现「现在没有可用的模型……」那句，对话请求没有发到中转；DSH 的日志、壳的日志和环境各进程的日志里没有票据、令牌、授权码和口令；停掉以后票据文件删掉、DSH 的端口释放；最后，经网关的请求（登录时问工作空间、模型目录、对话）没有一个答 502（网关转发时见到非 ASCII 的请求头就答 502），网关日志里同一段时间新增的「请求头只能是 ASCII」报错数记在结果里作旁证（环境是共用的，别人的请求也算在内）。状态都在系统临时目录里新建的目录下：Electron 的用户数据、会话数据、崩溃转储和日志在就绪前指到那里，桌面壳这一侧的状态和 `smoke:platform` 一样起之前先核一遍；这个目录由外层的 node 在 Electron 退出以后删（Electron 退出时还会往用户数据目录里写）。无头 Chromium 的配置目录是 Playwright 另建的，也在系统临时目录里。用的是 `node_modules` 里那份 Electron，和直接跑它一样，macOS 会更新 Electron 通用的偏好设置（`com.github.Electron`）。一次运行会在平台上给演示管理员多建两个会话（浏览器的和桌面端的），跑完都会结束；平台缺省每人最多同时 5 个会话，超了踢掉最早建的，演示管理员又是共用的账号，别人正用着的时候留意。按 Ctrl-C（或发 SIGTERM）时先收尾：停 DSH，还登录着就退出登录，结束浏览器在平台上的登录，然后照常写出结果，退出码是 128 加信号的编号；再按一次就不等收尾。加 `--keep` 不删临时目录，加 `--system-node` 用当前的 node 跑 DSH（脚本本身照样在 Electron 里跑）。

自检（窗口全程不显示，不打扰人）。开发启动：

```bash
JX_DESKTOP_SHOW=0 JX_DESKTOP_SELFTEST="$PWD/.dev/screenshots/dev" bash scripts/dev.sh
```

构建产物：

```bash
JX_DESKTOP_SHOW=0 JX_DESKTOP_SELFTEST="$PWD/.dev/screenshots/built-first-run" bash scripts/run-built.sh
```

自检会截主窗口和关于窗口的图，在 `selftest.json` 里记一份事实和检查结果（窗口标题、页面地址里没有令牌、页面读不到认证 cookie、浏览器的 cookie 存储里没有它、只装载了本机资源、关于里的名称、版本、「基于 DSH … 构建」、MIT 声明），全部通过时退出码为 0。

带模型的整条链路（在窗口里发一条消息、等回复，顺带检查输入框的右键菜单）要用仓库的发行目录和本机假模型。先起假模型（端口用 3192，和 Web 端的 3190 错开）：

```bash
MOCK_MODEL_PORT=3192 node ../../tools/mock-model/server.mjs
```

再另开一个终端跑自检：

```bash
JX_DISTRIBUTION_DIR="$(cd ../../distribution && pwd)" JX_MODEL_BASE_URL=http://127.0.0.1:3192/v1 JX_MODEL_API_KEY=jx-local-mock-key-not-a-secret JX_DESKTOP_SHOW=0 JX_DESKTOP_SELFTEST="$PWD/.dev/screenshots/built-chat" JX_DESKTOP_SELFTEST_STEPS="$PWD/tests/steps/chat-roundtrip.js" bash scripts/run-built.sh
```

`JX_MODEL_API_KEY` 的值是约定的假值，不是密钥。跑完把假模型停掉（Ctrl-C）。打包时预置了平台地址的应用不认 `JX_MODEL_BASE_URL`（见「平台的模型」），这条要用没有预置平台地址的构建跑。

欢迎页、法务链接与侧栏账号行走一圈（`tests/steps/login-layer.js`），对着本机联调环境：状态目录要新的（没登录过），端口和别人的错开。演示管理员的账号从联调环境的状态目录读（`JX_DEVENV_STATE`），口令只在内存里，不进结果和日志：

```bash
JX_DESKTOP_STATE_DIR="$(mktemp -d)" JX_DESKTOP_PORT=3293 JX_DESKTOP_PLATFORM_ISSUER=http://127.0.0.1:47910/ JX_DESKTOP_PLATFORM_GATEWAY=http://127.0.0.1:47911 JX_DESKTOP_SHOW=0 JX_DESKTOP_SELFTEST="$PWD/.dev/screenshots/login-layer" JX_DESKTOP_SELFTEST_STEPS="$PWD/tests/steps/login-layer.js" bash scripts/dev.sh
```

依次核对并截图：欢迎页及底部《服务条款》《隐私政策》链接；「先不登录，直接进入」后侧栏底部是「未登录」加「登录」，页面脚本不经人点直接调账号接口被挡下；经系统浏览器（自检里用无头 Chromium 模拟）登录、确认页上点「允许」，回调页展示「登录成功 / 打开 匠心」，侧栏变为这个人和工作空间；账号菜单：抬头是名字、下面是工作空间，可点的只有「退出登录」，Esc 收起；侧栏收起成窄栏时只剩头像、菜单往右弹；「退出登录」回到欢迎页；「先不登录，直接进入」回到 DSH 的界面。中途没过、还登录着时最后会退出登录，免得在联调环境里留下这次的登录。自检时壳不碰系统钥匙串，登录不存到本机。

还没试过的：电脑操作、Office 相关能力、「用别的应用打开」在薄壳里好不好用（它们都在 DSH 这一侧，`dsh web` 一样带着）；人工把应用完整走一遍；签名、公证，以及拷到别的机器上运行。

和上游源码有关的两个检查：

```bash
bash scripts/check-patches.sh
```

仓库根下 `patches/` 里的补丁还能不能干净地打到钉死的上游源码上。要先把 DSH 的源码按标签 `dsh-v0.2.2-rc.5` 检出到仓库根的 `upstream/dsh-ref`（不入库），或者把源码目录作为参数传进去；脚本只读，不改源码。

```bash
node scripts/upstream-churn.mjs
```

上游在我们关心的那些文件上改得多不多。它从 GitHub 按标签下载指定文件的各个版本来比对（只下载、不执行），结果在 `.dev/upstream-history/churn.md`。

## 两条路线

桌面客户端有两条路，2026-11-27 定了走甲：

- **甲：薄壳。** 自己写一个薄的 Electron 壳，里面跑 npm 上已发布的 `dsh`，窗口里装它的 Web 界面。就是这个目录。
- **乙：从源码构建上游桌面壳。** 上游的桌面壳（`@deepseek-ai/dsh-desktop`、`@deepseek-ai/dsh-desktop-host`）没有发布到 npm，只在它的源码仓库里，要从钉死的源码自己构建，用补丁换品牌、关掉账号登录和外联。

| | 甲：薄壳 | 乙：从源码构建上游桌面壳 |
|---|---|---|
| 改上游源码 | 不改 | 最小的一组约 25 个补丁文件、125～130 行，落在 11 个代码文件和 3 个资源文件上；连 Windows、签名、发布链路一起约 60 个文件、265～290 行 |
| DSH 从哪来 | npm 上发布的包，和 Web 端同一份 | 自己从源码构建，要维护一条源码构建和打包的流水线 |
| 和发行目录的约定 | 直接对上 | 上游私有宿主启动 profile 时写死了 `patchFiles: []`，要补丁才能接 |
| 和用户自己装的上游桌面版共存 | 已经隔开 | `~/.dsh`、用户数据目录名、`dsh://`、`/usr/local/bin/dsh` 四处都要补丁才隔得开 |
| 版本号 | 直接用日历版本号 | 上游要求桌面版本号续写 DSH 的版本号，要补丁放开 |
| 外观 | macOS 使用隐藏标题栏和原生窗口按钮，其余平台使用系统标题栏 | 原生外观（隐藏标题栏、毛玻璃） |
| 依赖的上游面 | 13 个点：公开的命令行参数、环境变量、就绪行、令牌换 cookie、一个配置键 | 整个私有的桌面壳，它的变化不进升级指南 |
| 升级时断的概率（按 2026-09-24 到 11-18 的 20 个版本） | 这 13 个点一个都没断过 | 按小版本线算的 3 次升级里，打包配置的补丁落点断了 2～3 次（应用名 2 次，麦克风说明 3 次）；`0.2.2` 这条线把界面语言从 2 种加到 8 种，文案补丁要整个重做 |
| 每次升级 DSH 的工夫（两边都是推断，不是实测） | 半天以内：改版本、重装、跑测试和自检、看升级指南里有没有碰 `dsh web` 的条目、重新打包 | 一到三天：换源码、逐个核对补丁、检查新增的文案和外联、全仓库构建与打包，另有一条构建流水线要长期维护 |

定了走甲（2026-11-27），当时比较的三条理由：甲不改上游，依赖的面小而且稳；乙和我们的约定处处对不上，每一处都要补丁；乙多出来的功能里有 8 项第一版用不上或者本来就要关掉（欢迎窗口、上游账号登录、平台用量页、强制更新、产品分析、命令行安装、`dsh://`、设备信息）。

甲的代价：外观是「浏览器页面装在标准窗口里」；界面不知道自己在桌面壳里，目录选择、文件拖放、下载、快捷键走的是浏览器那一套；原生能力要自己补。界面认桌面环境，靠的是上游预加载脚本打的 `<html data-platform>` 标记和注入的 `dshDesktop` 对象，都是私有约定，而且互相牵连（只补 `data-platform`，快捷键服务会在启动时报错），所以薄壳不去冒充桌面环境。

乙里有价值而甲现在没有的，可以按需要在薄壳里一样一样补：

| 功能 | 薄壳现在 | 补的时候要注意 |
|---|---|---|
| 退出前问有没有任务在跑 | 没有，⌘Q 直接停 | 上游走的是私有的进程间通信，`dsh web` 没有对应的接口。可以先做成「退出前总是确认一次」 |
| 读登录 shell 的环境 | 只补了常见路径 | 上游用登录 shell 跑一次 `env` |
| 下载 | 没有专门处理 | 界面里的下载靠 `<a download>`，在壳里会走 Electron 的下载流程，要验证 |
| 目录选择框附着在窗口上、拖入文件夹、菜单跟随界面语言 | 走浏览器的行为 | 可以借用上游的页面全局 `__DSH_DIRECTORY_PICKER__`、`__DSH_HOST_PATHS__`、`__DSH_LOCALE__`，都是私有约定，升级时要自己盯 |
| 侧栏毛玻璃 | macOS 已有隐藏标题栏，侧栏使用主题底色 | 上游的毛玻璃布局依赖 `data-platform` 标记和键盘桥 |
| 随包的 Python 和常用库 | 用用户机器上的 Python | 做 Office 和数据处理的场景会需要；相关配置行还按 profile 名关着，要用补丁打开 |
| 插件管理用的 pnpm | 要求 `PATH` 上有 `pnpm` | 现在 npm 源指向连不上的地址，装插件本来就是关的；接自己的插件源时要随包带 pnpm |
| 端口 | 固定 3182，界面的本地设置按来源（含端口）存 | 要么被占时换端口（本地设置会丢），要么照上游用自定义协议装载界面、HTTP 由主进程转发、端口交给系统 |
| cookie 过期 | 过期以后要重新换，这段逻辑没写 | |
| DSH 运行中崩溃 | 只显示失败页 | 可以自动重启 |
| 自动更新 | 手动装新版 | 版本比较用 `src/version.js` 里的函数 |
| Windows | 只做了 macOS | 代码里留了平台分支，没有测过 |

什么时候回头看乙：上游把桌面壳发布成包，或者给它加了换品牌的配置（产品名抽成常量、协议名可配、配置补丁能传进去）；或者产品明确要求原生外观和几样桌面独有的功能，而且在薄壳里补的成本超过了维护补丁的成本。

更细的盘点在 `docs/`：[换品牌的改动面](docs/upstream-rebrand-surface.md)（118 条，带文件和行号）、[上游桌面壳独有的功能](docs/desktop-only-features.md)（38 项）、[上游改动频率](docs/upstream-churn.md)。仓库根的 `patches/` 里有两个乙用的样例补丁。

## 接触面

薄壳碰到的 DSH 的命令行、HTTP、环境变量、配置键和文件，列在 [`distribution/docs/touchpoints.md`](../../distribution/docs/touchpoints.md) 第 3 节。升级 DSH 时：

1. 改 `distribution/package.json` 里的精确版本（见 `distribution/README.md` 的「升级 DSH」），`npm run runtime:install`。
2. `npm test`、`npm run smoke`、自检（含对话那一条）。启动参数、就绪行、换 cookie 由冒烟和自检直接检查。
3. 看新版本的升级指南里有没有碰 `dsh web` 的参数、就绪行、认证、profile 和补丁叠加、`DSH_HOME` 的条目。
4. 重新打包。

自检里按界面文案找元素的那几行（「继续」「发送消息」）在上游改文案时要跟着改，它们只在测试里。

`tests/isolation.test.js` 里有一条单测写死了钉的版本号，换版本时跟着改，不然 `npm test` 不过，漏改的由 `distribution/scripts/check-dsh-version.mjs` 查出来。

## 清理

```bash
npm run clean
```

不带参数只列出可清的东西。要清就点名：

```bash
npm run clean -- --state
```

```bash
npm run clean -- --build
```

```bash
npm run clean -- --cache
```

```bash
npm run clean -- --system
```

```bash
npm run clean -- --all
```

- `--state`：`.dev/` 下的状态、日志、截图；
- `--build`：`release/` 和开发用的应用包；
- `--cache`：下载缓存；
- `--system`：系统替这个 bundle id 自动建的条目，并从启动服务里注销两个应用包。

系统自动建的条目都以 `cn.jiangxin.agent.desktop.dev` 命名，`--system` 做的就是下面几条：

```bash
defaults delete cn.jiangxin.agent.desktop.dev
```

```bash
rm -rf ~/Library/Preferences/cn.jiangxin.agent.desktop.dev.plist ~/Library/"Saved Application State"/cn.jiangxin.agent.desktop.dev.savedState ~/Library/Caches/cn.jiangxin.agent.desktop.dev ~/Library/HTTPStorages/cn.jiangxin.agent.desktop.dev ~/Library/HTTPStorages/cn.jiangxin.agent.desktop.dev.binarycookies ~/Library/WebKit/cn.jiangxin.agent.desktop.dev
```

```bash
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$PWD/release/mac-arm64/匠心工业智能体平台.app"
```

清理脚本只认 `cn.jiangxin.agent.desktop.dev` 这一个名字，不碰机器上名字相近的别的条目。

要把这个原型从机器上彻底去掉：先 `npm run clean -- --all`，再删掉 `apps/desktop/node_modules` 和 `apps/desktop/runtime/`。它没有往别处装过东西。
