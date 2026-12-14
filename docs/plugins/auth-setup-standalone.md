# 单机初始化配置

## 功能介绍

`@jx/auth-setup-standalone` 是面向单节点服务器部署的初始化配置插件（配对后端组件 `kun.identity.setup.standalone`）。插件向 `jx.auth.setupProfiles` 登记单机部署形态，提供 PostgreSQL 数据库连接、可选外部 Redis 缓存（关闭时使用单机进程内存缓存）、站点名称与本地数据目录配置及实时连接探测。

## 如何使用

在登录初始化向导中选择「单机初始化」，填写 PostgreSQL 主机、端口、数据库名与凭据并点击「测试连接」验证连通；按需开启外部 Redis 或保持单机内存缓存，核对本地数据目录后提交初始化。

## 代码位置

- 单机初始化形态描述、校验与表单视图见 [platform/plugins/auth-setup-standalone/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup-standalone/src/index.tsx)。
