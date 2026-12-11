# 托管 Web 工作区服务

托管的 Web 工作区只在企业版，实例跑在 CubeSandbox 里（已定），这一套还没有做。单机版只有 Web 管理端加桌面工作区，不带托管的 Web 工作区，也不作选配（已定）。

这里是一版过渡的实现：实例是普通容器，按名单预先分配，没分配到的人进不去。这是过渡做法，不是定案，留作联调和验证；按需启动、空闲回收和集群调度都没有做。见[产品形态](../../docs/03-product.md)第 2 节。

托管工作区服务接入 Kun 的授权码登录流程，为已分配实例的租户成员转发 DSH 网页、WebSocket 和模型请求。上游推理服务由管理员在 Kun 侧登记。交付的工作区镜像包含门户或 DSH 运行时。

## 构建

从项目根目录运行。构建机需要 .NET 10，以及和网关配套的 Kun 源码检出。当前接口基线是 Kun 主干提交 `dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0`。工作区使用其中的身份客户端和配置组件。

直接引用 Kun 的源码来构建，和「两个仓库之间不做跨仓库的源码引用」（已定）不合，是临时做法：要用的这几个 Kun 包还没有发版。Kun 发版以后改回按钉住的版本装发布的包，见[协作约定](../../docs/14-governance.md)第 1 节。

```sh
dotnet publish services/workspace/Workspace.csproj -c Release -r linux-arm64 \
  --self-contained false -p:KunRoot="$KUN_CHECKOUT" -o "$BUILD_DIR/app"
docker build -f services/workspace/Dockerfile -t jx-workspace-portal "$BUILD_DIR"
docker build -f apps/web/managed/Dockerfile -t jx-workspace-dsh .
```

## 配置与数据流

1. 为工作区登记独立的 OIDC 客户端，回调为工作区源地址的 `/auth/callback`，资源受众为 Kun 网关源地址。浏览器使用 HTTPS。门户通过可信边缘代理接收原始协议。
2. 在门户 `appsettings.json` 的 `Workspace` 节配置 `Origin`、`Issuer`、`Gateway`、`ClientId`、`EdgeAddress`、`SecretsRoot`、`RedisFile` 和 `ProtectionKeys`。在 `SecretsRoot/jiangxin/identity/client-secret` 挂载客户端密钥的原始字节。为门户单独分配 Redis 用户，键前缀为 `kun:workspace:`，数据保护密钥持久化。
3. `Instances` 是预先分配的实例清单，每项包含 `Tenant`、`Subject`、`Address`、`TokenFile` 和 `TicketFile`。前两项来自 Kun 的成员身份。每项使用独立的 DSH 容器、私有网络、`/state` 数据卷和随机模型票据。门户与实例共享可读取启动令牌的目录，DSH 将令牌写入 `/run/instance/startup-token`。票据文件与启动令牌分开挂载。
4. 门户监听两个端口。边缘代理只转发浏览器入口及 WebSocket 到 8080。DSH 在自己的私有网络中访问 8081 的 `/model/`。实例设置 `JX_WORKSPACE_URL`、`JX_MODEL_BROKER` 和 `JX_MODEL_TICKET_FILE`。其私有网络内只有自己的实例与门户。
5. 浏览器登录时门户核对租户、成员和实例归属，在服务端交换 DSH 启动令牌。DSH 拉取目录和发起对话时，门户再次核对实例票据和仍然有效的成员会话，使用该会话的访问令牌请求 Kun。Kun 在转发前复查开放范围与逻辑模型名。平台凭据只挂载在 Kun。

门户按租户 ID 和用户 ID 匹配实例。已登录的成员没有匹配实例时返回 403。不同成员使用各自的工作目录和对话历史，容器重启后仍可恢复。

同一账号在同一租户从多个标签页或设备进入，会回到同一个实例。每个实例只绑定最近一次访问对应的登录会话，用于向 Kun 请求模型。如果该会话退出，模型请求可能返回 401，另一台仍登录的设备再次访问工作区即可重新绑定。

门户重启后，成员再次访问即可绑定当前会话。管理员在管理端发布或下线模型后，模型选择器再次取目录时会反映变更，已有会话的下一次调用也会重新授权。

## 托管实例的连接器

运维在门户的 `Workspace.Connectors` 登记连接器编号和允许模型使用的工具。编号与 Kun 登记一致。例如，在 `Workspace` 下增加以下配置。

```json
{ "Connectors": [{ "Id": "work-orders", "ModelTools": ["whoami"] }] }
```

将同一连接器的工具名、说明和入参规范只读挂载到实例的 `/etc/jiangxin/connectors.json`。格式见 [测试清单](../../apps/web/managed/test-connectors.json)。部署时将 `accountOrigin` 设为成员账号页的 HTTPS 源地址。在每个实例的独立内网把门户命名为 `workspace-portal`。将该实例独有的随机票据只读挂载到 `/run/secrets/workspace-ticket`，门户的对应 `TicketFile` 指向同一票据。票据和清单由部署人员管理，实例以非 root 身份使用只读根文件系统运行。实例只有到本内网门户的路由。

1. 成员访问门户。门户验证浏览器会话、已签名的发行方、租户、用户、成员关系、身份服务会话与身份修订，并将这些值绑定到分配的实例。
2. DSH 从只读清单登记模型工具。调用只送到 `http://workspace-portal:8081/connectors/{id}/mcp`。门户用实例票据认出绑定，再检查 Kun 会话及本次令牌的签名。它只向已配置的 Kun 网关 `/api/connections/{id}/mcp` 发送成员访问令牌和 MCP 所需请求头。第三方凭据由 Kun 管理。
3. 对每次工具调用，门户通过这个成员和连接器读取当前完整目录，核对部署登记、模型可见性和实际方法、入参镜像。工具目录仅由门户读取。成功的工具答复支持流式返回。使用有状态协议的连接器会收到自己的上游会话标识，实例只能见到当前成员绑定和连接器专用的随机标识。协议结束后回收，闲置一小时失效。
4. 登录、成员关系、身份修订发生变化，旧绑定的 WebSocket、模型流和连接器流会停止。连接器不可用时，对话展示 Kun 错误码及成员可以采取的操作。成员的账号页在 `/login/account/connections`。

**轮换或撤销实例票据。** 在控制面生成新票据，原子替换门户读取的文件，也可删除该文件以撤销。门户每次请求重读票据，进行中的长连接每两秒重查。票据读入、解码或会话验证失败会撤销当前绑定。轮换时，请确保容器能从只读目录投射取得新文件，或者重新挂载新的文件，再重启该实例。成员随后重新访问门户即可绑定新会话。撤销时让票据文件保持缺失，原实例的新请求和在途流均会停止。

在仓库根目录可以分别验证真实门户和托管 DSH。门户检查通过三份本机签名会话验证多人、多租户、票据和协议会话隔离。托管镜像检查在隔离内网从对话调用仓库的假连接器，并核对七类错误指引。

```sh
dotnet run --project tests/workspace-connectors/Workspace.Connector.Checks.csproj -p:KunRoot="$KUN_CHECKOUT"
docker build -f apps/web/managed/Dockerfile -t jx-workspace-dsh .
bash apps/web/managed/check-connectors.sh jx-workspace-dsh
```

目前托管实例开放已登记的模型工具。交互界面的后续接入条件见 [MCP Apps 插件说明](../../plugins/mcp-apps/README.md#托管工作区)。
