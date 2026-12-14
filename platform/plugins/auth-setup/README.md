# @jx/auth-setup

匠心工业平台登录初始化向导插件（前后端配对后端组件 `kun.identity.setup`）。它是纯浏览器的 Cordis 插件，不进 DSH 的发行目录。

## 装在哪

静态装配进 [`@jx/auth-bundle`](../auth-bundle/README.md)，同时供认证页 [`apps/console/auth/`](../../../apps/console/auth/README.md)（`/login/setup`）与管理端 [`apps/console/admin/`](../../../apps/console/admin/README.md)（`/admin` 未初始化门禁）共用：

- 从 `ctx['jx.auth.setupProfiles']` 动态发现已挂载的初始化部署插件（[`@jx/auth-setup-standalone`](../auth-setup-standalone/README.md) 单机插件、[`@jx/auth-setup-cluster`](../auth-setup-cluster/README.md) 集群插件）；
- 当 Kun 后端处于未配置数据库的冷启动引导态（`databaseConfigured: false`）时，自动展开当前部署形态的数据库、缓存、对象存储等配置与实时连通探测，并在提交时连同超级管理员账号一并交付后端完成落盘、建表迁移与永久封口；
- 当数据库已由外部配置就绪时，默认保持单步创建超级管理员的极简体验，同时支持按需展开已挂载的单机或集群配置插件进行核验与覆盖。

## 构建与检查

```bash
pnpm --filter @jx/auth-setup check
pnpm --filter @jx/console test
```

## 现状

已有。
