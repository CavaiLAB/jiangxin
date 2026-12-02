# 匠心工业智能体平台 · Web 端

用发行目录（[`distribution/`](../../distribution/README.md)）里钉死版本的 DSH（`@deepseek-ai/dsh@0.2.2-rc.5`）跑 Web 端。DSH 本身一行不改，我们的东西只有发行目录里的插件包、配置补丁和启动器，以及这里的启动脚本。

发行目录里装着品牌包和插件样板，所以界面是「匠心工业智能体平台」的名称、标志和主题色，侧栏多一个「设备台账」（样板，数据是假的）。桌面客户端用的也是同一个发行目录。

| 文件 | 作用 |
|---|---|
| `start.sh` | 启动 Web 端 |
| `dev.sh` | 本机试用：先起假模型，再起 Web 端 |
| `proxy-test/` | 放在反向代理后面的验证：nginx 配置模板、容器里的实际转发、浏览器脚本 |

## 1 在本机起来

前提：Node ≥ 24.9。只是起 Web 端不需要 pnpm，也不需要 Docker（外联检查和反向代理验证才需要 Docker）。在仓库根目录：

```bash
cd distribution && npm ci --ignore-scripts
```

```bash
apps/web/dev.sh
```

`dev.sh` 先起假模型（`127.0.0.1:3190`），再起 Web 端（`127.0.0.1:3180`），`Ctrl+C` 一起停。也可以分两个终端：`node tools/mock-model/server.mjs` 和 `apps/web/start.sh`。

然后：

1. 打开终端里打印的 `http://127.0.0.1:3180/?token=…`。令牌是这一个进程的访问凭据，不要外传；进程重启就换新的。打开以后，地址里的令牌会被换成会话 cookie，之后用不带令牌的地址。
2. 第一次打开会弹「预览版说明」，点「继续」。
3. 输入「请读文件 jiangxin-demo.txt」。假模型会回一次工具调用，DSH 用 `read` 工具读默认工作区里的演示文件，假模型再根据工具结果回一段文字（「工具调用已完成……读到的内容开头是……」）。普通问题会收到一段固定回复。

本机状态都在仓库目录里：

| 东西 | 位置 |
|---|---|
| DSH 状态目录（`DSH_HOME`） | `distribution/.dev/home` |
| 共享智能体目录（`DSH_AGENTS_HOME`） | `distribution/.dev/agents-home` |
| 默认工作区 | `distribution/.dev/home/documents/deepseek-harness/default-workspace` |
| DSH 进程的工作目录 | `distribution/.dev/workspace` |
| 假模型的请求日志 | `tools/mock-model/.dev/requests.jsonl` |

重来一遍：停掉服务，删掉 `distribution/.dev/home`。

## 2 启动脚本做了什么

`start.sh` 只做三件事：进工作目录、给假模型一个假密钥、调用发行目录的启动器：

```text
distribution/bin/jx-dsh --profile web --host 127.0.0.1 --port 3180 --no-open [你给的其余参数]
```

启动器管状态目录、补丁、外联相关的环境变量、产品版本号和启动前检查，见 [distribution/README.md](../../distribution/README.md)。这里常用的环境变量：

| 变量 | 默认 | 作用 |
|---|---|---|
| `JX_WEB_HOST`、`JX_WEB_PORT` | `127.0.0.1`、`3180` | 监听地址与端口（`start.sh`） |
| `JX_WORKSPACE` | `distribution/.dev/workspace` | DSH 进程的工作目录（`start.sh`） |
| `JX_MODEL_BASE_URL` | `http://127.0.0.1:3190/v1` | 模型网关地址 |
| `JX_MODEL_API_KEY` | 一个假值 | 模型网关密钥（`start.sh` 给假模型用） |
| `JX_PRODUCT_VERSION`、`JX_PRODUCT_COMMIT` | 不设，显示「本地开发」 | 产品版本号与提交 |
| `JX_DISTRIBUTION_DIR` | 仓库的 `distribution/` | 换一个发行目录 |
| `DSH_HOME`、`DSH_AGENTS_HOME` | `distribution/.dev/…` | 状态目录 |

带版本号启动：

```bash
JX_PRODUCT_VERSION=v2026.11.20 JX_PRODUCT_COMMIT=abc1234 apps/web/start.sh
```

## 3 放在反向代理后面

```bash
apps/web/start.sh --host <实例自己的 IP> --public-url https://jx.example.com/ui/ --trusted-host jx.example.com
```

| 参数 | 作用 | 注意 |
|---|---|---|
| `--host` | 监听地址 | 必须是本机一个具体的 IP，`0.0.0.0` 会被拒绝；非回环又是明文 HTTP 时，启动会打印警告 |
| `--public-url` | 打印和打开的地址、`DSH_WEB_URL`、给智能体的运行时上下文里的地址 | 只是告诉别人从哪里进，不授予任何信任 |
| `--trusted-host` | 请求的 `Host` 额外接受的名字（可重复；不带端口时匹配任意端口） | 不加的话，经代理过来的 API 请求都是 `403` |
| `--tls-cert`、`--tls-key` | 监听端自己上 HTTPS | 也可以在代理上终止 TLS |

代理必须做到这几条（对应 DSH 文档 `docs/user/guide/public-deployments.md`）：

1. 原样保留浏览器看到的 `Host`，不要改成上游地址。
2. 去掉挂载前缀：`/ui/api/...` 到 DSH 时要变成 `/api/...`。
3. 转发 WebSocket 升级（`/api/remote.mux`）。
4. 把 cookie 的 `Path=/` 改成挂载点，并在 HTTPS 这一段加上 `Secure`（DSH 监听明文 HTTP 时不会自己加）。
5. 把 `/ui` 重定向到 `/ui/`：只有挂载点本身能用令牌换 cookie。

nginx 的写法见 [`proxy-test/nginx.conf.template`](proxy-test/nginx.conf.template)。

### 实际转发验证

```bash
apps/web/proxy-test/run.sh
```

要 Docker，复用外联检查的镜像（先跑一次 `tests/egress/build-images.sh`）。`run.sh` 里写着那个镜像的标签，标签里带着钉的 DSH 版本，升级 DSH 时跟着改，见[外联检查的说明](../../tests/egress/README.md)「怎么跑」。在一个不通外网的 Docker 网络里起假 DNS、假模型、DSH（我们的发行配置，`--public-url https://jx.example.test/ui/ --trusted-host jx.example.test`）、nginx（HTTPS，自签证书）和无头浏览器，结果写在 `apps/web/proxy-test/.dev/<时间>/`。它检查：

| 检查 | 期望 |
|---|---|
| DSH 打印的地址 | 公开地址带令牌：`https://jx.example.test/ui/?token=…` |
| 浏览器打开这个地址 | 换到 cookie，落在不带令牌的 `https://jx.example.test/ui/` |
| cookie 属性 | `Path=/ui/`，带 `Secure`、`HttpOnly`、`SameSite=Strict` |
| WebSocket | 经代理建立：`wss://jx.example.test/ui/api/remote.mux` |
| 界面的 API 请求 | 全部 `200` |
| 一轮带工具调用的对话 | 假模型根据 `read` 工具读到的演示文件作答 |
| `GET /ui` | `301` 到 `/ui/` |
| 经代理、`Host` 可信、没带 cookie 的 API 请求 | `401` |
| 经代理、`Host` 改成不在 `--trusted-host` 里的名字 | `403` |
| 不经代理直接访问 DSH 的端口、没带 cookie | `401` |
| 带令牌访问 `/ui/index.html` | `401`，不发 cookie |

## 4 托管工作区的过渡实现

托管的 Web 工作区只在企业版，实例跑在 CubeSandbox 里（已定），这一套还没有做。单机版只有 Web 管理端加桌面工作区，不带托管的 Web 工作区，也不作选配（已定）。

仓库里现在有一版过渡的实现，用普通容器、按名单预先分配实例，不是定案，留作联调和验证。它使用独立域名。浏览器经过[工作区服务](../../services/workspace/README.md)登录，服务按已验证的租户和用户，把请求送到这个人的 DSH 实例。名单上的每个成员独占实例、网络和持久化目录，没分配到的人进不去。

托管实例使用 `managed/` 的发行补丁。模型选择器从 Kun 读取当前租户已开放的对话模型。发送时 Kun 重新检查发布状态，把逻辑模型名换成上游模型名，直接调用管理端配置的上游。浏览器和 DSH 均只使用工作区自己的会话或模型票据。

托管实例只能使用平台开放的模型，别的路由的调用会被拒绝并提示，提示的话和桌面端一样，见[桌面端的说明](../desktop/README.md#平台的模型)第 11 条。实例的设置照常可以读写，语言等偏好存在实例里，重启以后还在。托管实例不提供 MCP 服务器的管理，权限的默认值由平台固定，设置里的其余项照常可用。

镜像里的冒烟（`managed/smoke.mjs`，CI 的 `workspace` 工作流在镜像里跑它）经部署用的启动器把实例起三次，状态目录一直留着：开放的模型与它的变更、设置的读写（没有 MCP 服务器的管理，权限的默认值改不了）、平台模型的一轮对话；带一条别的路由重启以后，选它的对话被拒绝、它背后的假上游一次请求都没收到、平台的模型照常、存过的设置还在；平台路由的名字被先用掉时，实例照常起来，所有模型调用都被拒绝。权限那一行是照抄 DSH 自带的，冒烟起实例之前先核对两边一样，升级 DSH 时上游改了就会失败，见[接触面清单](../../distribution/docs/touchpoints.md)。

托管实例的产品版本号由部署时的环境变量给：容器里设 `JX_PRODUCT_VERSION`（可以再加 `JX_PRODUCT_COMMIT`），启动脚本原样交给启动器，写法见第 2 节的表。镜像本身不带版本号，没设时「设置 → 通用」底下显示「本地开发」。

过渡实现要先为成员配置实例。跑在 CubeSandbox 里、按需启动、空闲回收和集群调度都还没有做。上面的本机开发脚本可以继续用假模型验证发行目录。

## 5 本机前端连接已部署的单机版

在 Mac 上运行 `local/open.command`，Ego Lite 默认打开 Web 管理端。登录、上游和模型目录使用现场 Kun。单机版的成员用桌面端。现场装了托管工作区的过渡实现时，可以用 `--workspace` 进入它的专属域名联调。本机数据客户端可以通过内网地址直接访问 PostgreSQL 和 Redis，这一项只用于开发，不得用于正式环境。详见[本机配置](local/README.md)。
