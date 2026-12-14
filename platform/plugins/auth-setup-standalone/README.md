# @jx/auth-setup-standalone

匠心工业平台单机部署初始化配置插件（前后端配对后端组件 `kun.identity.setup.standalone`）。它是纯浏览器的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

向 `ctx['jx.auth.setupProfiles']` 登记 `standalone` 初始化部署形态，由登录初始化向导插件 [`@jx/auth-setup`](../auth-setup/README.md) 动态渲染，也是单机组合包 [`@jx/auth-bundle`](../auth-bundle/README.md)（`authStandaloneBundle`）的默认基础设施配置插件。

支持在首次引导中配置并实时探测：
- **PostgreSQL 数据库连接**（主机、端口、库名、用户名、密码、TLS 模式与「测试连接」实时探测）
- **可选 Redis 缓存**（开启后配置 Redis 主机、端口、口令并测试连通；关闭时使用单机进程内存缓存）
- **站点与本地存储目录**（系统显示名称、外部访问地址、本地数据目录）

## 构建与检查

```bash
pnpm --filter @jx/auth-setup-standalone check
pnpm --filter @jx/console test
```

## 现状

已有。
