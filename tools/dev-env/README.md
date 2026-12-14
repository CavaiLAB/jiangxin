# 本机联调环境

一条命令在本机起整套真的 Kun：平台宿主（身份服务同在进程里，启用模型组件）和网关，用仓库自带的假模型（[`tools/mock-model/`](../mock-model/README.md)）当模型上游；再种好平台运营、一个演示工作空间和它的管理员、桌面客户端的登记、一个模型上游和两条开放给演示工作空间的模型。桌面端、管理端和认证页都可以在本机对着它跑，不用借已部署的环境。

只给开发用，不是部署方式：宿主跑在 Development 环境，身份服务走回环地址上的 http，所有凭据都是本机随机生成的。

## 前提

- macOS。脚本按系统自带的 bash 3.2 写，另外用到系统自带的 `lsof`、`nc`、`openssl`、`curl`。
- Docker 引擎在运行。用两个镜像：`postgres:16-alpine`、`redis:7-alpine`，本机没有时 Docker 会去拉。
- .NET SDK 10，在 `PATH` 上（Kun 的 `global.json` 要 10.0.100 以上，允许滚到 10.0 里更新的功能版本）。
- Node 22.18 以上。种子脚本、签名脚本和假模型都只用 Node 自带的模块。
- Kun 的源码检出。用环境变量 `JX_DEVENV_KUN_ROOT` 指过去；不设时找本仓库旁边的 `../kun`（在 `git worktree` 中运行时会自动回溯主工作区旁边的 `../kun`，并优先匹配同主题分支的 Kun worktree）。脚本在里面构建平台宿主和网关，产物在它自己的 `bin/`、`obj/` 里，不改它的文件。
- 仓库根装好依赖：`pnpm install --frozen-lockfile`。认证页和管理端还没构建时，`up` 会构建一次。

## 用 Aspire 17 开发

在 macOS 上启动 Docker，把 Kun 和匠心分别检出到同一目录下的 `kun/` 和 `jiangxin/`。也可以在启动前设置 `JX_DEVENV_KUN_ROOT`。需要 .NET 10 SDK（含 `dnx`）、仓库指定的 pnpm 和 Node 24.9 以上。在匠心仓库根运行：

```bash
pnpm dev
```

命令通过 .NET 运行项目钉住的 Aspire CLI 17.0.1。第一次会下载所需的工具和镜像、准备前端依赖并构建 Kun。Dashboard 和资源服务通过本机回环 HTTP 通信，终端给出带登录令牌的 Dashboard 链接。等 `gateway` 就绪后，在 Dashboard 的 `gateway` 上点「管理端」：首次启动数据库尚未创建超级管理员，直接在页面右侧填写用户名和密码完成超级管理员初始化，随后原地登录进入管理端。若希望启动时自动预置平台运营 `ops`、演示工作空间 `demo`（管理员 `demoadmin`）和模拟模型数据，可运行 `JX_DEVENV_AUTO_SEED=1 pnpm dev` 并等 `seed` 成功退出。管理端使用本机网关的 HTTPS 证书，浏览器第一次访问会提示确认。AppHost 的项目格式见 [Aspire 官方 C# 示例](https://aspire.dev/get-started/aspire-sdk/)。

需要联调桌面端时，在**另一个终端**的匠心仓库根运行：

```bash
pnpm dev:desktop
```

第一次运行会安装 Electron 与 DSH。检测到本机 Aspire 正在运行时，桌面端读取该实例的身份服务和网关地址。也可以先单独打开桌面壳，平台就绪后退出并重新启动客户端即可联调。用演示工作空间管理员 `demoadmin` 登录后可调用本机开放的模型。连接另一套开发平台时，可以显式传入 `JX_DESKTOP_PLATFORM_ISSUER` 和 `JX_DESKTOP_PLATFORM_GATEWAY` 两个地址。

- Dashboard 中可以看 PostgreSQL、Redis、模型上游、Kun 平台宿主和网关的状态、日志，`migrate` 是一次性任务（设 `JX_DEVENV_AUTO_SEED=1` 时还会跑一次性任务 `seed`，在平台和网关的健康检查通过后写入种子数据）。
- Aspire 每次启动先构建当前检出的登录页与管理端，然后启动平台服务。`admin-watch` 和 `auth-watch` 继续监听源码，改完等对应资源打印构建完成即可刷新。
- Aspire 的本机身份服务固定在 `http://127.0.0.1:54562/`。从桌面欢迎页点「登录」，浏览器会在这个地址打开本次授权请求。Dashboard 的 `platform` 显示同一端口。若端口已被其他服务占用，启动会报错。可用 `lsof -nP -iTCP:54562 -sTCP:LISTEN` 查看占用者。网关及管理端使用本次实例发布的 `gateway` 地址。
- 桌面欢迎页的「登录」会在身份服务的 `/login` 打开客户端卡片。平台会检查每个已为客户端打开的渠道是否可用。所有渠道均不可用时会回退到账号密码，因此只显示一种方式。平台超管可以在管理端「服务管理 → 登录方式」查看各渠道的具体原因。微信扫码还需要为身份服务配置小程序，见[微信扫码登录确认页](../../plugins/auth-wechat/miniprogram/README.md)。
- 默认状态目录是 `tools/dev-env/aspire/.dev/`。登录口令在该目录的 `accounts.json`，`endpoints.json` 记录地址与发布它的 AppHost 进程。桌面端自动连接当前持有该目录的实例。自定义 `JX_DEVENV_STATE` 时，两个终端设置同一目录。
- 从旧版升级时，先运行 `pnpm dev:stop`，再运行 `pnpm dev`。数据库卷和账号会保留。完全退出桌面端（macOS 使用 ⌘Q）后运行 `pnpm dev:desktop`，即可读取本次实例的身份服务和网关地址。
- 在运行 `pnpm dev` 的终端按 Ctrl+C 停止这组服务。需要留在后台时用 `pnpm dev --detach` 启动，之后在同一检出目录运行 `pnpm dev:stop`。数据库卷和状态目录会保留，下次启动沿用已有账号和数据。下方后台脚本使用独立的默认目录和数据库卷。

## 用后台脚本联调

都在仓库根下执行。

```bash
JX_DEVENV_KUN_ROOT=<Kun 的检出目录> tools/dev-env/dev-env.sh up
```

```bash
tools/dev-env/dev-env.sh status
```

```bash
tools/dev-env/dev-env.sh env
```

```bash
tools/dev-env/dev-env.sh down
```

```bash
tools/dev-env/dev-env.sh down --purge
```

- `up`：起整套环境，起完打印各个地址、各端要设的环境变量和账号文件在哪。已经在运行时不重起。
- `status`：容器、进程、各个端口上的服务是不是都在；都在时退出码为 0。
- `env`：再打印一遍各端怎么接上来。
- `down`：停自己起的进程，删自己的容器。数据库的数据留在卷里，状态目录（口令、证书、账号）也留着，下次 `up` 接着用。
- `down --purge`：再删掉数据库的卷和整个状态目录，下次 `up` 从空库开始。

起一次的时间（Apple 芯片的 Mac，镜像已在本机、Kun 已构建过）：新库和已有数据都在 20 到 30 秒之间。第一次构建 Kun 还要另加还原 NuGet 包和编译的时间。

## 起了什么

下表是直接运行后台脚本 `dev-env.sh up` 时的端口。通过 `pnpm dev` 启动 Aspire 时，身份服务固定使用 54562。

| 服务 | 缺省端口 | 换端口的环境变量 | 说明 |
|---|---|---|---|
| 平台宿主，同进程的身份服务 | 47910 | `JX_DEVENV_IDENTITY_PORT` | OIDC 发行方是 `http://127.0.0.1:47910/`；登录页、确认页（`/login`）由身份服务托管 |
| 网关（HTTP） | 47911 | `JX_DEVENV_GATEWAY_PORT` | 桌面端和脚本走这里，请求带访问令牌 |
| 网关（HTTPS） | 47912 | `JX_DEVENV_GATEWAY_TLS_PORT` | 浏览器里的管理端走这里，`https://localhost:47912/admin/` |
| 假模型上游 | 47913 | `JX_DEVENV_MODEL_PORT` | `http://127.0.0.1:47913/v1`，平台的模型组件只批准这一个出口 |
| PostgreSQL 16 | 47914 | `JX_DEVENV_PG_PORT` | 容器 `jx-devenv-pg`，数据在卷 `jx-devenv-pgdata` |
| Redis 7 | 47915 | `JX_DEVENV_REDIS_PORT` | 容器 `jx-devenv-redis`，不落盘 |

- 都只绑回环地址（网关的 HTTPS 绑 `localhost`）。
- 起之前逐个探测端口。设了环境变量就用它，被占用就报错；没设先用上次用过的，再从缺省值往上找空闲的，跳过 3180、3182、3190、9222 这类本机别的东西常用的端口。这次用的端口记在状态目录的 `ports.env`，`up` 结束时打印出来。
- 容器和卷的名字都以 `jx-devenv-` 开头，带标签 `cn.jiangxin.dev-env=1`。脚本只动这几个名字、带这个标签的。

身份服务上登记的三个客户端：

| 客户端编号 | 类型 | 回调 | 用途 |
|---|---|---|---|
| `jiangxin-gateway` | 带密钥 | `https://localhost:47912/auth/callback` | 网关替浏览器登录（管理端） |
| `jiangxin-desktop` | 公开客户端 | `http://127.0.0.1/callback`，任意端口 | 桌面端，确认页上显示「匠心工业智能体平台桌面端」 |
| `jx-devenv-seed` | 公开客户端 | `http://127.0.0.1/callback`，任意端口 | 种子脚本 |

三个客户端登记的资源都是网关校验的受众 `https://gateway.jx-devenv.localhost`。它只是一个标识，不用解析得到；桌面端登录时不带 `resource`，拿到的访问令牌受众就是它。

## up 做了什么

1. 检查前提。
2. 准备状态目录 `tools/dev-env/.dev/`（`JX_DEVENV_STATE` 可以换）。它在仓库的忽略清单里，目录权限 0700，里面的文件 0600。数据库各个角色的口令、身份服务的签名与加密证书、网关的客户端密钥、网关 HTTPS 用的自签名证书、系统组件修订的签名钥，都在这里随机生成，之后沿用。
3. 构建认证页与管理端（没构建过时），构建 Kun 的平台宿主与网关（Release）。
4. 生成系统组件修订的签名清单（`lib/sign-system-revisions.mjs`）：口径和 Kun 的 `scripts/sign-system-revisions.py` 一样，改用 Node 自带的 crypto，本机不用装 Python 的 cryptography 包；算得对不对由下一步的安装 Job 把关。
5. 起两个容器。新库先照平台宿主的部署要求建角色：应用登录、迁移属主、两个平台登录、审计函数属主、网关原生审计的三个角色，库的 `CONNECT` 收回 `PUBLIC` 后逐个授予。
6. 跑平台宿主的三个一次性 Job：迁移（`--migrate-only`）、系统组件修订（`--install-system-revisions`）、引导首个平台运营（`--bootstrap-operator`，只在新库上跑一次）。引导口令照 Kun 的做法从状态目录里的文件读。
7. 起假模型、平台宿主、网关，等各自就绪。平台宿主：同进程身份分支、模型组件打开、出口只批准假模型。网关：只读宿主配置，不连 Apollo；用 Kun 交付的路由表，簇地址换成本机的平台宿主；限流放宽到每分钟一万次，免得本机调试时撞上。
8. 种子数据（`lib/seed.mjs`，可以单独重跑：`node tools/dev-env/lib/seed.mjs tools/dev-env/.dev`）：
   - 本机演示使用多工作空间模式。平台运营 `ops` 以独立平台身份首登，引导口令换成新生成的，引导口令的文件随之删掉；
   - 开「演示工作空间」（代码 `demo`）和它的管理员 `demoadmin`，激活；管理员也完成首登；
   - 登记模型上游 `mock` 指向假模型，建两条对话模型 `jx-mock-chat`、`jx-mock-chat-long`（上游模型都是 `jx-mock-1`），只开放给演示工作空间；
   - 自查：演示管理员经网关列开放的模型、读工作空间的名字、问一句话，答复应当来自假模型。

   平台运营调运营接口时，用种子客户端照桌面端的方式登录（授权码加 PKCE，确认页上的「允许」用身份服务的接口提交），拿访问令牌经网关调；用完吊销刷新令牌、结束这次登录。做过的步骤记在 `seed.json` 里，重跑时跳过。
9. 打印各端怎么接上来。

账号与口令在状态目录的 `accounts.json`（只有自己能读），不打印、不写日志：平台运营 `ops` 用来登管理端，演示管理员 `demoadmin` 用来登桌面端。日志在状态目录的 `logs/`：三个常驻进程各一个，Job 和构建的在 `logs/jobs/` 与 `build-*.log`，假模型收到的每个请求在 `mock-model-requests.jsonl`。

## 各端怎么接上来

### 桌面端

在 `apps/desktop` 下设这两个环境变量，再照它的说明 `npm run dev`：

```bash
export JX_DESKTOP_PLATFORM_ISSUER=http://127.0.0.1:47910/
export JX_DESKTOP_PLATFORM_GATEWAY=http://127.0.0.1:47911
```

客户端编号用缺省的 `jiangxin-desktop`。不要同时设 `JX_MODEL_BASE_URL`，设了就不走平台的模型。端口换过的话以 `up` 打印的为准。

不开窗口的端到端验证（真的 Kun 加真的 DSH，登录页和确认页用无头浏览器点），在 `apps/desktop` 下：

```bash
npm run e2e:dev-env
```

它核对的各步见 [桌面端的说明](../../apps/desktop/README.md)「验证」。

### 管理端

浏览器打开 `https://localhost:47912/admin/`，用平台运营登录。证书是这套环境自己签的，浏览器会提示不安全，确认继续即可。网关托管的就是 `apps/console/dist/admin/`，改了管理端在仓库根执行 `pnpm --filter @jx/console build:admin`，刷新页面就是新的。

管理端只能走 HTTPS 的地址。用 HTTP 的地址登录会停在「登录请求已失效」：网关替浏览器登录的回调登记的是 HTTPS 的那个，而且它的会话 Cookie 和防伪令牌只认 HTTPS。

### 认证页

身份服务直接托管 `apps/console/dist/auth/`。改了认证页在仓库根执行 `pnpm --filter @jx/console build:auth`，刷新页面就是新的，不用重起环境。改页面时要热更新，也可以起开发服务器，把接口代理到这里的身份服务：

```bash
JX_AUTH_DEV_API=http://127.0.0.1:47910 pnpm --filter @jx/console dev:auth
```

开发服务器在 `http://127.0.0.1:5179/login/`（`JX_AUTH_DEV_PORT` 可改）。从桌面端或管理端发起的登录，走的是身份服务托管的那一份。

### 直连数据库

```bash
docker exec -it jx-devenv-pg psql -U jx_admin -d jiangxin
```

这是超级用户，只在本机开发时用。

## 证书

- 桌面端不用证书：身份服务和网关都给了回环地址上的 http，桌面端只对回环地址认 http（见桌面端说明的「平台地址」）。身份服务在 Development 环境、发行方是回环地址时可以走 http；网关上桌面端要用的接口只认访问令牌，在 HTTP 监听上照常能用。所以不用往系统钥匙串或系统信任库里装证书，产品代码里也不用加放过证书错误的东西。
- 浏览器里的管理端要 HTTPS：网关替浏览器登录用的会话 Cookie 只走 HTTPS，取防伪令牌的接口在 HTTP 上直接报错（网关的配置里没有放开这一条的开关）。所以网关另开一个 HTTPS 监听，证书由 `up` 生成在状态目录里（`gateway-tls.crt`，`localhost` 与 `127.0.0.1`，一年有效，快到期时 `up` 重新生成），只交给网关进程。浏览器提示不安全时确认继续；不要把它装进系统信任库。

## 停

`down` 只停这套环境自己起的进程：进程号、启动时间和命令行特征记在状态目录的 `run/` 里，三样都对上才停；先发 SIGTERM，30 秒没停再强制结束。不按名字或模式找进程。容器只删 `jx-devenv-pg`、`jx-devenv-redis`，而且要带这套环境的标签。停完核对端口都已释放。

## 环境变量

| 变量 | 缺省 | 作用 |
|---|---|---|
| `JX_DEVENV_KUN_ROOT` | 本仓库旁边的 `../kun` | Kun 的源码检出 |
| `JX_DEVENV_STATE` | `tools/dev-env/.dev` | 状态目录 |
| `JX_DEVENV_INSTANCE` | 不设 | 独立实例的容器与卷名称包含实例名和状态路径摘要，同时指定新的 `JX_DEVENV_STATE`。首次启动后，状态目录会记住实例名。 |
| `JX_DEVENV_*_PORT` | 见上表 | 指定端口 |
| `JX_DEVENV_SKIP_BUILD` | 不设 | 设成 `1`：不构建 Kun，直接用已经构建好的宿主 |
| `JX_DEVENV_BUILD_PAGES` | 不设 | 设成 `1`：重新构建认证页与管理端 |
| `JX_DEVENV_PG_IMAGE`、`JX_DEVENV_REDIS_IMAGE` | `postgres:16-alpine`、`redis:7-alpine` | 换镜像 |

## 常见问题

- **端口被占用**：没设端口变量时脚本自己往上找；设了就换一个。用了哪些端口看 `up` 的输出或 `env`。
- **说已经在运行**：先 `status` 看看，要重起就 `down` 再 `up`。重启过电脑以后，进程没了、容器停着，直接 `up` 就行，停着的容器会删掉重建，数据在卷里。
- **构建 Kun 失败**：看状态目录的 `logs/build-kun.log`。常见的是 .NET SDK 版本不够，或者 `JX_DEVENV_KUN_ROOT` 没指对。
- **某个 Job 失败**：看 `logs/jobs/` 下对应的日志。Kun 换了版本、库里的结构对不上时，最省事的是 `down --purge` 再 `up`。
- **种子数据没做完**：修好以后单独重跑 `node tools/dev-env/lib/seed.mjs tools/dev-env/.dev`，做过的步骤会跳过。
- **数据库的卷还在，状态目录没了**：口令对不上，`up` 会停下来，先 `down --purge`。
- **端到端验证找不到浏览器**：在仓库根执行 `pnpm --filter @jx/console exec playwright install chromium`。
- **网关为什么在它的构建目录里起**：网关宿主从当前目录读 `appsettings.json`（路由表在里面），所以脚本把工作目录设成它的 `bin/Release/net10.0/`。平台宿主从程序目录读，不受影响。

## 托管连接器端到端验收

在匠心检出目录安装本仓库锁定的 pnpm 依赖，准备 Docker 和 Kun 要求的 .NET 10 SDK。使用包含 S1-QA-035 和 S1-IDP-052 的 Kun 检出，最低已验证提交为 `d3fb7d144cd49ed2cdccd43eb91a21df2f3d0078`。

```bash
JX_DEVENV_KUN_ROOT=/path/to/kun bash tools/dev-env/test-hosted-connectors.sh
```

脚本构建 Kun 的平台与网关、工作区门户、托管 DSH 镜像和网页。验收容器在独立内网运行真实组件、PostgreSQL、Redis 及仓库的三个假服务。每位测试成员有自己的浏览器、DSH 实例和私网。登录服务、网关、门户及假授权页使用相互独立的源。浏览器和服务在本轮信任临时 CA，结束时回收测试容器、网络、数据库卷和临时目录。在本机已有同版构建时，可设 `JX_DEVENV_SKIP_BUILD=1` 复用托管程序和页面，设 `JX_HOSTED_DSH_IMAGE` 复用自行构建的同版 DSH 镜像。

管理员在页面启用连接器，甲的两名成员及乙的同一自然人分别连接到三个假账号。每次工具对话都核对假模型发起的工具调用、假连接器实际认出的账号、模型收到的结果和对话结束。验收还会拒绝一次授权、令刷新端点暂时失败、在假授权服务器吊销令牌、从成员页断开，并停用甲的连接器后再调用乙。第一次代发与再次代发使用 Kun 维护的只读 SQL 核对专库读取审计。

扫描器在验收进程内匹配本轮实际签发的访问令牌和刷新令牌，核对成员访问令牌的签名与归属。它读取实例可写文件、实际 DSH 进程环境、标准输出、标准错误和各次完整对话，并读取服务最终日志。阳性对照使用独立的普通标记。实例只拿自己的门户票据。

本机已有依赖和镜像时，从构建到清理实测 89 秒，其中包括一次真实的 30 秒刷新冷却。第一次运行还需下载安装依赖及镜像。这条命令覆盖本机 Docker 与 Chromium。生产独立出口部署、其他浏览器、自动连接与托管交互界面各有单独的验收范围。

## 文件

| 文件 | 作用 |
|---|---|
| `dev-env.sh` | 入口：`up`、`down`、`status`、`env` |
| `lib/launch.mjs` | 在后台起常驻进程，脱离当前终端，记下真正干活的那个进程号 |
| `lib/sign-system-revisions.mjs` | 系统组件修订的签名清单 |
| `lib/seed.mjs` | 种子数据与自查 |
