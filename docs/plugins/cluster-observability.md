# 节点与可观测中心

## 功能介绍

`@jx/cluster-observability` 在匠心管理端以原生 Cordis 应用插件承载 K3s 集群与单机服务器的可观测与节点运行管理（应用编码 `k3s_observability`），提供运行总览、节点与服务器、指标监控、日志中心、全链路追踪与监控配置六个模块。

插件与后端 `Kun.Observability` 的多形态自动装配及仓库根的部署清单协同工作：

- **K3s 集群版**：应用统一经 OpenTelemetry 推送结构化日志、指标与分布式调用链至 OTel Collector，分发到 ELK（Elasticsearch 与 Kibana）、Prometheus、Grafana 与全链路追踪组件；管理端通过最小权限 ServiceAccount 实时展示各服务器节点的 CPU、内存、磁盘、Pod 容量、健康探针与节点事件，并支持节点 `Cordon`（封锁调度）与 `Uncordon`（恢复调度）。
- **单机版（按需 Aspire）**：支持按需挂载轻量单容器 Aspire Dashboard 汇聚 OTLP 遥测；不部署外部监控容器时自动退化为零额外组件的本机服务器实时监控与进程内有界日志/追踪环形缓冲。

## 如何使用

1. 部署时通过环境变量或 `deploy/` 下的预置清单即可开箱生效；也可在管理端「应用中心」找到「节点与可观测中心」卡片，随时启停或切换打开方式：
   - **嵌入系统菜单**：顶部一级模块栏显示「节点与可观测中心」，左侧导航展示六个功能模块，在工作区多页签内切换。
   - **在新标签页打开**：进入独立专属运维工作台（`/admin/?app=k3s_observability&section=obs-overview`）。
2. 在「节点与服务器」查看每台服务器的硬件水位、承载的 Pod 列表与健康条件；维护节点前点击「封锁调度 (Cordon)」，维护完成后点击「恢复调度 (Uncordon)」。
3. 在「指标监控」查看吞吐率、P95 延迟、异常率、宿主 GC 水位与 Prometheus 抓取目标，并一键跳转 Grafana 大盘或 Aspire 面板。
4. 在「日志中心」与「全链路追踪」按服务、级别、慢调用或 W3C `TraceId` 检索 ELK / 进程内日志与调用链瀑布图，点击 `TraceId` 可在日志与追踪之间双向关联跳转。
5. 在「监控配置」查看当前部署预置参数，在线覆盖连接地址（凭据经 DataProtection 加密保存）、执行一键组件连通性探测，或一键恢复部署预置配置。

## 代码位置

- 插件入口与六大模块路由注册见 [platform/apps/cluster-observability/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/index.tsx)。
- 同源防伪与后端运营 API 客户端见 [platform/apps/cluster-observability/src/api.ts](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/api.ts)。
- 节点与服务器监控及 Cordon/Uncordon 调度控制见 [platform/apps/cluster-observability/src/nodes.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/nodes.tsx)。
- 指标、日志、全链路瀑布图与监控配置探测分别见 [metrics.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/metrics.tsx)、[logs.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/logs.tsx)、[traces.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/traces.tsx) 与 [settings.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/cluster-observability/src/settings.tsx)。
- K3s 观测栈与单机版 Aspire 按需部署清单见 [deploy/README.md](https://github.com/CavaiLAB/jiangxin/blob/main/deploy/README.md)。
