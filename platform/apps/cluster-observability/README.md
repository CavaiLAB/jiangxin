# `@jx/cluster-observability`：节点与可观测中心插件

管理端原生 Cordis 应用插件（应用编码 `k3s_observability`），面向 **K3s 企业集群版** 与 **单机版（含 Aspire 按需监控）** 提供统一的服务器节点运行监控、轻量调度控制及全栈可观测工作台。

## 核心能力

1. **运行总览（`obs-overview`）**：自动识别当前部署形态（K3s 集群版 / 单机 Aspire 遥测 / 单机本机监控），汇总节点就绪状态、CPU / 内存 / 磁盘总负载、OpenTelemetry 应用遥测流水线状态及七大可观测基础组件拓扑。
2. **节点与服务器（`obs-nodes`）**：在 K3s 形态下通过集群 ServiceAccount 或配置凭据实时查看各节点 CPU、内存、磁盘、Pod 容量、Conditions、承载工作负载与节点事件，并支持节点 **Cordon（封锁调度）** 与 **Uncordon（恢复调度）**；在单机形态下自动回退展示当前宿主服务器硬件与进程状态。
3. **指标监控（`obs-metrics`）**：融合 Prometheus 抓取目标与查询指标、宿主 `.NET` 运行时/GC 水位，以及 Grafana / Prometheus / Aspire Dashboard 大盘一键跳转。
4. **日志中心（`obs-logs`）**：支持按日志级别、服务名、关键字与 W3C `TraceId` 检索 ELK（Elasticsearch）集中日志与进程内 OpenTelemetry 结构化环形缓冲日志，并支持一键跳转到关联调用链。
5. **全链路追踪（`obs-traces`）**：展示跨网关、平台宿主、数据库与消息总线的分布式调用链列表与可视化瀑布图（Waterfall），支持异常链路、慢调用筛选及反向检索同链路日志。
6. **监控配置（`obs-settings`）**：清晰区分**部署环境变量/配置文件预置值**与**管理端插件运行时覆盖**，支持在线配置与加密保存 K3s、OTel Collector、Prometheus、Grafana、ELK、链路追踪及单机 Aspire 地址，提供一键组件连通性探测与恢复部署预置。

## 双模式挂载与部署预置

- 插件通过 `ctx['jx.pages']` 注册到 `@jx/console`，在「应用中心」默认开启，支持**嵌入左侧菜单**（`embed_menu`）与**独立新标签页专属工作台**（`/admin/?app=k3s_observability&section=obs-overview`）两种打开模式。
- 配套的 K3s 观测栈清单与单机版 Aspire 按需叠加清单位于仓库根 [`deploy/`](../../../deploy/README.md)。

## 检查

```bash
pnpm --filter @jx/cluster-observability typecheck
pnpm --filter @jx/console check
```

## 注册与发布

管理端构建时发现 [注册模块](src/application.ts)，并从 [应用清单](application.json) 读取入口、菜单和按钮。变更后在仓库根目录执行 `node tools/export-applications.mjs <空目录>`。将导出的 JSON 与管理端一起发布到身份服务的 `applications/` 目录。服务端仍需校验当前身份和实例归属。
