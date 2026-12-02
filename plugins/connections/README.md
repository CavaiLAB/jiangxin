# 连接器账号页与管理页

成员打开身份服务域名下的 `/login/account/connections`，查看当前工作空间开放的连接器与本人最近 30 个 UTC 日的用量，前往第三方授权、重新授权或断开。把身份服务的 `Identity:Connections:LandingPath` 设为同一个路径。回调回来后，页面凭当前账号会话和服务端给的流程编号读取结果。工作区收到授权范围不足的错误时可链接到这一页，加 `?reason=insufficient_scope` 显示处理提示。

工作空间管理员从管理端的「工作空间管理 → 连接器」进入 `/admin/?section=connectors`。页面列出开放状态、连着的人数、成员与连接时间，以及按连接器合计的用量。停用会收回成员连接，页面先向管理员确认，写入带当前修订号。平台身份没有这个入口。服务端校验本工作空间的读取、管理权限。

两个入口都是浏览器里的 Cordis 插件。生产构建只请求各自同源的接口。页面读取数据前后与提交前都会核对账号、成员、工作空间和身份修订。切到后台、恢复浏览器缓存或身份变化时会清除原页面的待确认操作。

账号页从 `GET /api/identity/csrf`、管理页从 `GET /auth/csrf` 读取防伪令牌和同一响应里的 `connection_context`，只在当前视图的内存中保留。使用 Cookie 发起授权、断开、设置开关和收回连接时，服务端指定的防伪头携带原令牌，`X-Connection-Context` 携带原上下文。缺少上下文时仍可查阅列表，页面会拦下写操作。普通登录和其他管理接口仍只使用原有防伪头。

已在 Kun S1-IDP-049 的本机宿主（代码 `893f0815`）上用两个独立浏览器会话验证账号与管理操作，包括默认关闭、启用、拒绝和允许授权、管理员看到两人、收回、本人断开及停用。对方身份服务与资源服务均使用仓库内的假服务。用量与代发的真实验收等待 S1-IDP-050。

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

本机预览通过 `tools/mock-connector` 发现假授权服务，只检查页面与回调。它模拟一位成员与一位管理员，不校验真实账号，不交换或保存第三方令牌。多成员隔离、真实密钥库和工作区代发由后续集成验收覆盖。

## 接口与检查

### 使用真实 Kun 验收两个页面

准备[本机联调环境](../../tools/dev-env/README.md)所需的 Docker、.NET 10、Node 和 pnpm，使用提供连接器账号、管理和计数接口的 Kun 检出。在匠心仓库根运行

```sh
pnpm install --frozen-lockfile
pnpm --filter @jx/console exec playwright install chromium
JX_DEVENV_KUN_ROOT=/path/to/kun pnpm --filter @jx/console e2e:connections
```

仅验收账号、连接与管理操作时，可以在同一命令末尾加 `--management-only`。该模式跳过代发和用量断言，两条用量接口未部署时页面会显示「用量暂不可用」。

验收命令创建独立的 PostgreSQL、Redis、凭据库和临时工作空间，运行真实的平台宿主与网关。身份服务、网关和假授权服务各用一个回环主机名。验收用租户和平台两种数据库登录分别核对专库的用途标记、标记的只读权限及主密钥证明。

浏览器分别登录两位测试成员，操作连接器开关、授权允许与拒绝、收回和断开。完整模式下，两人通过 Kun 各发起一次和两次 MCP 调用，核对本人的计数、管理员的合计三次和成员表的字段。结束时先停止写日志的进程，检查日志后清理本次容器、卷和临时凭据。

### 客户端契约检查

账号页使用 Kun 的 `contracts/identity/v1/connections-account.openapi.json`，管理页使用 `connections-gateway.openapi.json`。目前匠心锁定的 Kun 契约标签还没有收录这两份文件，页面使用的是按接口描述整理的字段。包含两份文件的 Kun 标签发布后，按[契约同步说明](../../contracts/README.md)生成类型，并在同一轮真实联调中核对。

```sh
pnpm --filter @jx/console exec vitest run auth/tests/account-connections.test.tsx admin/tests/connector-management.test.tsx
```

单测按两个端的正常入口覆盖跳转、确认、人员字段、请求体、状态冲突、权限收回与分页。生产构建的认证页另有 CSP 与产物隔离检查。
