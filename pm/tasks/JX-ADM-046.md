---
id: JX-ADM-046
title: 登录与初始化全面插件化：拆分登录界面、初始化向导、单机/集群初始化配置及独立认证渠道组合包
status: review
stage: MX
area: ADM
wave: 6
priority: P0
type: feature
owner: "antigravity"
estimate: 2d
depends:
  - JX-ADM-045
refs:
  - docs/15-packages.md
updated: 2026-12-12
---

## 背景

贯彻「一切皆插件」架构，从登录与初始化入口梳理管理端与认证页底座：
1. 登录界面独立为 Cordis 插件（`@jx/auth-login`），供 `/login/` 与 `/admin/` 统一复用，消除宿主内硬编码与重复登录界面代码；
2. 登录初始化向导独立为 Cordis 插件（`@jx/auth-setup`）；
3. 初始化基础设施配置拆分为独立的「单机初始化插件」（`@jx/auth-setup-standalone`，配置 PostgreSQL 并实时探测连通性、可选 Redis/本地数据目录、站点信息与超管账号）与「集群初始化插件」（`@jx/auth-setup-cluster`，配置高可用 PostgreSQL、必填 Redis、S3/RustFS 对象存储、外部域名与可信代理 CIDR、可选 K3s 接入与超管账号）；
4. 各登录渠道彻底拆为独立插件（`@jx/auth-password`、`@jx/auth-email`、`@jx/auth-sms`、`@jx/auth-wechat`、`@jx/auth-sso`），并通过 `@jx/auth-bundle` 与 Kun 后端组件形成一一配对的组合包。

## 验收

- [x] `@jx/platform` 提供 `jx.auth.login`、`jx.auth.setup`、`jx.auth.setupProfiles`、`jx.auth.channels` 及前后端配对组合包契约，`platform/plugins/*` 下各登录与初始化插件均独立成包并可按需装配。
- [x] 单机与集群初始化插件均支持配置数据库等必要基础设施并实时调用连通性测试接口，`/login/` 与 `/admin/` 共用同一套登录与初始化插件，严格满足 CSP、无障碍（axe 零阻断）与无写死回环地址门禁。
- [x] 全量类型检查、单元测试、覆盖率阈值、许可白名单与官网/文档站双构建全部通过。

## 进度日志

- 2026-12-12 antigravity：创建任务
- 2026-12-12 antigravity：开始：扩展 @jx/platform 认证与初始化插件契约，准备拆分登录界面、初始化向导及单机/集群与渠道插件组合包
- 2026-12-12 antigravity：完成登录界面、初始化向导、单机/集群初始化配置及独立认证渠道组合包改造，全量门禁与官网/文档站双构建全部通过
