# @jx/auth-setup-cluster

匠心工业平台集群高可用部署初始化配置插件（前后端配对后端组件 `kun.identity.setup.cluster`）。它是纯浏览器的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

向 `ctx['jx.auth.setupProfiles']` 登记 `cluster` 初始化部署形态，由登录初始化向导插件 [`@jx/auth-setup`](../auth-setup/README.md) 动态渲染，也是集群组合包 [`@jx/auth-bundle`](../auth-bundle/README.md)（`authClusterBundle`）的基础设施配置插件。

支持在首次引导中配置并实时探测：
- **高可用 PostgreSQL 数据库**（含实时连通探测）
- **必选共享 Redis 缓存**（支撑多副本会话与防重放票据，含实时连通探测）
- **对象存储（S3 / RustFS）**（端点、区域、桶名、访问密钥、路径风格开关与实时连通探测）
- **集群网络与可选 K3s API 接入**（外部 HTTPS 签发地址、受信任反向代理网段 CIDR、K3s API Server 预设与连通探测）

## 构建与检查

```bash
pnpm --filter @jx/auth-setup-cluster check
pnpm --filter @jx/console test
```

## 现状

已有。
