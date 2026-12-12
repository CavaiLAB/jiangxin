# 集群初始化配置

## 功能介绍

`@jx/auth-setup-cluster` 是面向高可用多副本集群部署的初始化配置插件（配对后端组件 `kun.identity.setup.cluster`）。插件向 `jx.auth.setupProfiles` 登记集群部署形态，提供高可用 PostgreSQL、必选共享 Redis 缓存、对象存储（S3 / RustFS）、外部 HTTPS 签发地址、受信任反向代理网段及可选 K3s API 接入配置与逐项实时连接探测。

## 如何使用

在登录初始化向导中选择「集群初始化」，依次填写高可用 PostgreSQL、共享 Redis 与 S3/RustFS 对象存储参数并点击「测试连接」确认就绪，配置外部 HTTPS 签发地址、可信代理 CIDR 及可选 K3s API Server 地址后提交初始化。

## 代码位置

- 集群初始化形态描述、校验与表单视图见 [platform/plugins/auth-setup-cluster/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup-cluster/src/index.tsx)。
