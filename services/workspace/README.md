# 托管 Web 工作区服务

托管的 Web 工作区只在企业版，实例跑在 CubeSandbox 里（已定），这一套还没有做。单机版只有 Web 管理端加桌面工作区，不带托管的 Web 工作区，也不作选配（已定）。

这里是一版过渡的实现：实例是普通容器，按名单预先分配，没分配到的人进不去。这是过渡做法，不是定案，留作联调和验证；按需启动、空闲回收和集群调度都没有做。见[产品形态](../../docs/03-product.md)第 2 节。

托管工作区服务接入 Kun 的授权码登录流程，为已分配实例的租户成员转发 DSH 网页、WebSocket 和模型请求。上游推理服务由管理员在 Kun 侧登记。交付的工作区镜像包含门户或 DSH 运行时。

## 构建

从项目根目录运行。构建机需要 .NET 10，以及和网关配套的 Kun 源码检出。当前接口基线是 Kun 主干提交 `dceda2f5c65f5c3b2cc5fd3ba7c0fdb715a665f4`。工作区使用其中的身份客户端和配置组件。

直接引用 Kun 的源码来构建，和「两个仓库之间不做跨仓库的源码引用」（已定）不合，是临时做法：要用的这几个 Kun 包还没有发版。Kun 发版以后改回按钉住的版本装发布的包，见[协作约定](../../docs/14-governance.md)第 1 节。

```sh
dotnet publish services/workspace/Workspace.csproj -c Release -r linux-arm64 \
  --self-contained false -p:KunRoot="$KUN_CHECKOUT" -o "$BUILD_DIR/app"
docker build -f services/workspace/Dockerfile -t jx-workspace-portal "$BUILD_DIR"
docker build -f apps/web/managed/Dockerfile -t jx-workspace-dsh .
```

## 配置与数据流

1. 为工作区登记独立的 OIDC 客户端，回调为工作区源地址的 `/auth/callback`，资源受众为 Kun 网关源地址。浏览器使用 HTTPS。门户通过可信边缘代理接收原始协议。
2. 在门户 `appsettings.json` 的 `Workspace` 节配置 `Origin`、`Issuer`、`Gateway`、`ClientId`、`EdgeAddress`、`SecretsRoot`、`RedisFile` 和 `ProtectionKeys`。在 `SecretsRoot/qian/identity/client-secret` 挂载客户端密钥的原始字节。为门户单独分配 Redis 用户，键前缀为 `qian:workspace:`，数据保护密钥持久化。
3. `Instances` 是预先分配的实例清单，每项包含 `Tenant`、`Subject`、`Address`、`TokenFile` 和 `TicketFile`。前两项来自 Kun 的成员身份。每项使用独立的 DSH 容器、私有网络、`/state` 数据卷和随机模型票据。门户与实例共享可读取启动令牌的目录，DSH 将令牌写入 `/run/instance/startup-token`。票据文件与启动令牌分开挂载。
4. 门户监听两个端口。边缘代理只转发浏览器入口及 WebSocket 到 8080。DSH 在自己的私有网络中访问 8081 的 `/model/`。实例设置 `JX_WORKSPACE_URL`、`JX_MODEL_BROKER` 和 `JX_MODEL_TICKET_FILE`。其私有网络内只有自己的实例与门户。
5. 浏览器登录时门户核对租户、成员和实例归属，在服务端交换 DSH 启动令牌。DSH 拉取目录和发起对话时，门户再次核对实例票据和仍然有效的成员会话，使用该会话的访问令牌请求 Kun。Kun 在转发前复查开放范围与逻辑模型名。平台凭据只挂载在 Kun。

门户按租户 ID 和用户 ID 匹配实例。已登录的成员没有匹配实例时返回 403。不同成员使用各自的工作目录和对话历史，容器重启后仍可恢复。

同一账号在同一租户从多个标签页或设备进入，会回到同一个实例。每个实例只绑定最近一次访问对应的登录会话，用于向 Kun 请求模型。如果该会话退出，模型请求可能返回 401，另一台仍登录的设备再次访问工作区即可重新绑定。

门户重启后，成员再次访问即可绑定当前会话。管理员在管理端发布或下线模型后，模型选择器再次取目录时会反映变更，已有会话的下一次调用也会重新授权。
