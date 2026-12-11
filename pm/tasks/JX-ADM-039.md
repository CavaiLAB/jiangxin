---
id: JX-ADM-039
title: 节点与可观测中心原生应用插件及 K3s 观测栈与单机 Aspire 部署清单
status: done
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "antigravity"
estimate: 2d
depends: [JX-ADM-033]
refs:
  - docs/04-architecture.md#5.3
updated: 2026-12-11
---

## 背景

围绕 K3s 集群版与单机版（Aspire 按需监控）两种部署形态，交付「节点与可观测中心」原生应用插件（`@jx/cluster-observability`，应用编码 `k3s_observability`）及配套部署配置清单：

- 在管理端新增 `@jx/cluster-observability` 原生 Cordis 应用插件，支持在应用中心启停、支持「嵌入系统菜单 / 独立新标签页」双打开模式，同时支持部署环境变量/配置文件预置开箱即用。
- 提供六大工作台视图：运行总览（部署形态识别、集群/单机健康与监控链路拓扑）、节点与服务器（K3s 节点 CPU/内存/磁盘/Pod 负载、Conditions、节点详情与 Cordon/Uncordon 调度控制，单机版自动展示本机服务器实时运行状态）、指标监控（Prometheus 指标与 Grafana 联动）、日志中心（ELK 结构化日志与 OTel 进程内日志检索、Trace 关联）、全链路追踪（OTel 分布式追踪瀑布图与 Span 详情）、监控插件与部署配置（展示部署预置值、支持运行时覆盖连接与一键连通性探测）。
- 提供 `deploy/k3s/observability/`（OTel Collector + ELK + Prometheus + Grafana + 链路追踪 + Kun 最小权限 RBAC 与预置 ConfigMap）与 `deploy/standalone/observability/`（按需挂载轻量 Aspire Dashboard 的 Compose 叠加清单），并在 `tools/dev-env` Aspire 联调环境中打通 OTLP 自动注入。

## 验收

- [x] 新增 `@jx/cluster-observability` 管理端原生应用插件并接入 `@jx/console`，支持嵌入菜单与新标签页双打开模式，六大视图（总览、节点与服务器含 Cordon/Uncordon、指标、日志、全链路追踪、监控配置与探测）交互完整。
- [x] 提供 K3s 观测栈 Kustomize 部署清单（OTel Collector 分发至 ELK、Prometheus、Grafana 与链路追踪）及单机版 Aspire Dashboard 按需 Compose 配置，支持部署即预置生效。
- [x] 补齐插件单元测试、覆盖率校验、文档站插件目录条目与变更日志，`pnpm run check`、许可检查、Shell 脚本检查与文档站构建全部通过。

## 进度日志

- 2026-12-11 antigravity：创建任务
- 2026-12-11 antigravity：开始实施节点与可观测中心原生应用插件及 K3s / 单机 Aspire 部署配置
- 2026-12-11 antigravity：完成 @jx/cluster-observability 原生插件、双打开模式接入及 K3s 观测栈与单机 Aspire 部署清单，全量门禁与文档站构建通过
