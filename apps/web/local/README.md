# 本机连接单机版

在 Mac 上用 Ego Lite 打开单机版 Web 管理端，登录 Kun、管理上游服务和开放模型。管理端由现场网关提供，只需本机 Docker Compose 和 Ego Lite。单机版的成员用桌面工作区，在自己的电脑上运行 DSH；单机版不带托管的 Web 工作区（已定）。

## 启动管理端

1. 进入本目录，执行 `(umask 077 && cp .env.example .env)`。在 `.env` 填写现场 IP、HTTPS 端口、身份服务和网关的证书主机名，以及现场 CA 公钥文件的位置。容器的 nginx 用户需要能读取 CA 公钥。
2. 运行 `./open.command`。Ego Lite 会打开 `http://admin.jx.localhost:3180/admin/`。从 `http://localhost:3180/` 也能进入管理端。身份服务使用 `id.jx.localhost`，两个主机分别保存自己的 Cookie。
3. 要停止本机入口，在本目录执行 `docker compose stop web`。

Compose 从 `compose.yaml` 和同目录的 `.env` 读取配置，进程环境中的同名变量优先。`JX_LOCAL_PORT` 控制回环端口。代理通过 `JX_SITE_IP` 连接现场，用各服务的主机名校验 TLS 证书。授权码和登录会话由 Kun 签发、验证。

## 预览本机构建的管理端

在仓库根目录运行 `pnpm --filter @jx/console build`（首次安装见[管理端说明](../../console/README.md)）。在本目录的 `.env` 设置 `COMPOSE_FILE=compose.yaml:compose.console.yaml`，再运行 `./open.command`。管理端（`apps/console/dist/admin/`）与认证页（`apps/console/dist/auth/`）静态资源均由本机提供，登录校验、会话和模型数据继续使用现场 Kun。前端重新构建后刷新页面即可看到修改。也开发托管前端时，将 `compose.workspace.yaml` 追加到同一个 `COMPOSE_FILE`。

## 联调托管工作区的过渡实现

托管的 Web 工作区只在企业版；仓库里现在的工作区服务是过渡的实现，见 [Web 端的说明](../README.md)第 4 节。这一节只用于联调它：现场装了这套过渡实现、已为成员分配专属 DSH 实例时，在 `.env` 设置 `JX_WORKSPACE_HOST`，用 `./open.command --workspace` 打开 `http://work.jx.localhost:3180/`。页面、文件、对话和开放模型都来自现场。

要联调本机的工作区前端资源，在仓库的 `distribution/` 执行 `npm ci --ignore-scripts`，并在 `.env` 设置 `COMPOSE_FILE=compose.yaml:compose.workspace.yaml`。再运行工作区启动器，本机将提供对应的静态资源。

## 连接数据库和缓存

这一节和 `data-access.compose.yaml` 只用于开发，不得用于正式环境。

需要直连数据层时，在同一份 `.env` 填写分配的开发账号。数据库口令只注入 `psql` 容器，Redis 口令只注入 `redis` 容器。工作区访问业务数据和模型继续经过 Kun 的成员权限校验。

```sh
docker compose run --rm psql -c 'select current_database(), current_user, current_schema()'
docker compose run --rm redis PING
```

默认端口分别为 PostgreSQL 的 `5432` 和 Redis 的 `6379`。交互式 PostgreSQL 会话使用 `docker compose run --rm psql`。Redis 命令跟在 `redis` 后面。修改 `.env` 后，数据工具会在下次运行时读取新值，重新运行启动器会更新 Web 服务。

现场的数据层如果只有内部 Docker 网络，可在现有 Compose 项目上叠加 `data-access.compose.yaml`，并在现场的 `.env` 将 `JX_DATA_BIND_IP` 设为专用内网接口的地址。覆盖文件给两个服务增加一条支持发布端口的桥接网络，并保留原有数据网络和持久卷。数据账号与 Redis 键范围由现场分配。
