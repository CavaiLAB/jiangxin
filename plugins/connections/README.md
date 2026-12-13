# 连接器账号页与管理页

成员打开身份服务域名下的 `/login/account/connections`，查看当前工作空间开放的连接器与本人最近 30 个 UTC 日的用量，前往第三方授权、重新授权或断开。把身份服务的 `Identity:Connections:LandingPath` 设为同一个路径。回调回来后，页面凭当前账号会话和服务端给的流程编号读取结果。工作区收到授权范围不足的错误时可链接到这一页，加 `?reason=insufficient_scope` 显示处理提示。

工作空间管理员从管理端的「工作空间管理 → 连接器」进入 `/admin/?section=connectors`。页面列出开放状态、连着的人数、成员与连接时间，以及按连接器合计的用量。停用会收回成员连接，页面先向管理员确认，写入带当前修订号。平台身份没有这个入口。服务端校验本工作空间的读取、管理权限。

两个入口都是浏览器里的 Cordis 插件。生产构建只请求各自同源的接口。页面读取数据前后与提交前都会核对账号、成员、工作空间和身份修订。切到后台、恢复浏览器缓存或身份变化时会清除原页面的待确认操作。

账号页从 `GET /api/identity/csrf`、管理页从 `GET /auth/csrf` 读取防伪令牌和同一响应里的 `connection_context`，只在当前视图的内存中保留。使用 Cookie 发起授权、断开、设置开关和收回连接时，服务端指定的防伪头携带原令牌，`X-Connection-Context` 携带原上下文。缺少上下文时仍可查阅列表，页面会拦下写操作。普通登录和其他管理接口仍只使用原有防伪头。

两页已对接 Kun 主干的账号、管理、MCP 代发和用量接口。在合并版本 `93e8c5de` 上从空库运行，两个工作空间、三个独立浏览器会话分别验证了成员授权、管理员收回和按工作空间隔离的计数。三份授权各选一个不同的假第三方账号，授权和资源请求分别由仓库内的 `tools/mock-oauth` 与 `tools/mock-connector` 接收。[Kun #211](https://github.com/CavaiLAB/kun/pull/211)

## 本机试用

在仓库根目录运行下列命令。预览进程只监听本机，分别打印账号页和管理页的地址，所有样例数据随进程退出丢弃。

```sh
pnpm install --frozen-lockfile
pnpm --filter @jx/console build
node apps/console/tests/preview-connections.mjs
```

1. 打开管理页并启用工单服务。打开账号页，点「连接」。
2. 在 `tools/mock-oauth` 提供的页面上选演示用户，允许或拒绝。浏览器回到账号页后显示结果。
3. 刷新管理页，已连接的成员会出现在表中。可以收回这条连接或停用整个连接器。成员也可以在账号页断开。操作后刷新另一页查看结果。

本机预览通过 `tools/mock-connector` 发现假授权服务，模拟一位成员和一位管理员操作页面与回调。要验证成员隔离、专用凭据库和 MCP 代发，请运行下面的 Kun 验收命令。

## 接口与检查

### 使用真实 Kun 验收两个页面

准备[本机联调环境](../../../tools/dev-env/README.md)所需的 Docker、.NET 10、Node 和 pnpm，使用提供连接器账号、管理和计数接口的 Kun 检出。在匠心仓库根运行

```sh
pnpm install --frozen-lockfile
pnpm --filter @jx/console exec playwright install chromium
JX_DEVENV_KUN_ROOT=/path/to/kun pnpm --filter @jx/console e2e:connections
```

仅验收账号、连接与管理操作时，可以在同一命令末尾加 `--management-only`。该模式跳过代发和用量断言，两条用量接口未部署时页面会显示「用量暂不可用」。

验收命令创建独立的 PostgreSQL、Redis、凭据库和两个临时工作空间，运行真实的 Kun 平台宿主与网关。身份服务、网关和假授权服务各用一个回环主机名。租户和平台两种数据库登录分别核对专库的用途标记、标记的只读权限及主密钥证明。

完整模式打开三个独立 Chromium 会话。甲工作空间的两位成员分别授权给不同的假第三方账号。同一位成员进入乙，在另一份成员身份下授权给另一个假账号。每个会话的首个 MCP 调用都用 `whoami` 核对上游实际看到的账号，随后用 `ping` 补足次数。

| 页面 | 工作空间甲 | 工作空间乙 |
|---|---|---|
| 我的连接 | 两位成员各自显示 1 次、2 次 | 同一人进入乙后显示 4 次 |
| 连接器管理 | 合计 3 次，成员表有两人 | 合计 4 次，成员表有一人 |

测试还在甲验证拒绝后重试授权、管理员收回、本人断开和停用，再回到乙确认连接仍可见、个人及管理用量仍为 4 次。结束时先停写日志的进程，检查日志后清理本次容器、卷和临时凭据。

### 客户端契约检查

账号页使用 Kun 的 `contracts/identity/v1/connections-account.openapi.json`，管理页使用 `connections-gateway.openapi.json`。目前匠心锁定的 Kun 契约标签还没有收录这两份文件，页面使用的是按接口描述整理的字段。包含两份文件的 Kun 标签发布后，按[契约同步说明](../../../contracts/README.md)生成类型，并在同一轮真实联调中核对。

```sh
pnpm --filter @jx/console exec vitest run auth/tests/account-connections.test.tsx admin/tests/connector-management.test.tsx
```

单测按两个端的正常入口覆盖跳转、确认、人员字段、请求体、状态冲突、权限收回与分页。生产构建的认证页另有 CSP 与产物隔离检查。
