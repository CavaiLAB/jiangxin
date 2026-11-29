# 本机连接单机版

这套配置让 Mac 上的 Ego Lite 打开已部署的单机工作区，直接使用现场成员、会话和开放模型。Compose 用 `compose.yaml` 和同目录的 `.env` 启动，进程环境中的同名变量优先。前端使用发行目录里的静态资源，工作区和管理端的 API 经 TLS 连接到配置的现场 IP。

## 启动

1. 在仓库的 `distribution/` 下执行 `npm ci --ignore-scripts`，本机需要 Docker Compose 和 Ego Lite。
2. 进入本目录，执行 `(umask 077 && cp .env.example .env)`。在 `.env` 填写现场 IP、HTTPS 端口、三个证书主机名、现场 CA 公钥文件位置和开发数据账号。容器的 nginx 用户需要能读取 CA 公钥。
3. 运行 `./open.command` 打开工作区，或用 `./open.command --admin` 打开管理端。默认入口分别是 `http://work.jx.localhost:3180/` 和 `http://admin.jx.localhost:3180/admin/`。身份服务使用 `id.jx.localhost`。三个应用的回环主机名各自保存自己的 Cookie，端口由 `JX_LOCAL_PORT` 配置。`http://localhost:3180/` 也会跳转到工作区。

现场证书的校验和 SNI 使用各服务的主机名，TCP 连接使用 `JX_SITE_IP`。授权码、Cookie 和会话由原服务签发并验证。入口仅监听本机回环地址。停止预览可在本目录执行 `docker compose stop web`。

## 连接数据库和缓存

数据客户端与前端使用同一份 `.env`。数据库口令只注入 `psql` 容器，Redis 口令只注入 `redis` 容器。工作区访问业务数据和模型继续经过 Kun 的成员权限校验。

```sh
docker compose run --rm psql -c 'select current_database(), current_user, current_schema()'
docker compose run --rm redis PING
```

默认端口分别为 PostgreSQL 的 `5432` 和 Redis 的 `6379`。交互式 PostgreSQL 会话使用 `docker compose run --rm psql`。Redis 命令跟在 `redis` 后面。修改 `.env` 后，数据工具会在下次运行时读取新值，重新运行启动器会更新 Web 服务。

现场的数据层如果只有内部 Docker 网络，可在现有 Compose 项目上叠加 `data-access.compose.yaml`，并在现场的 `.env` 将 `JX_DATA_BIND_IP` 设为专用内网接口的地址。覆盖文件给两个服务增加一条支持发布端口的桥接网络，并保留原有数据网络和持久卷。数据账号与 Redis 键范围由现场分配。
