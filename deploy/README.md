# 部署与可观测配置清单（deploy/）

本目录提供平台在 **K3s 企业集群版** 与 **单机版（Docker Compose / Aspire 按需遥测）** 两种部署形态下的可观测基础组件与开箱预置配置，与管理端原生应用插件 `@jx/cluster-observability`（应用编码 `k3s_observability`）及 Kun 宿主的 `AddKunHostObservability` 自动识别机制配套工作。

## 目录结构

| 路径 | 适用形态 | 说明 |
|---|---|---|
| [`k3s/observability/`](k3s/observability/) | K3s 集群版 | Kustomize 清单：最小权限节点查看与 Cordon 调度 RBAC、OpenTelemetry Collector、Prometheus + Node Exporter、Grafana、ELK（Elasticsearch + Kibana + Filebeat）与 Jaeger 全链路追踪，以及注入 Kun 宿主的预置 `ConfigMap` |
| [`standalone/observability/`](standalone/observability/) | 单机版 | 按需叠加的 Docker Compose 清单：一键挂载轻量单容器 Aspire Dashboard 接收 OTLP 日志、指标与链路追踪；不挂载时单机版自动退化为零额外组件的本机服务器与进程内缓冲监控 |

## 两种形态的自动切换约定

1. **K3s 集群版（`Observability:Edition=k3s` 或自动检测到集群 ServiceAccount）**
   - `Kun.Platform.Host` 与 `Kun.Gateway.Host` 通过 OTLP 统一将结构化日志、运行时指标与全链路追踪（含 `tenant.id`、`user.id` 上下文）推送至集群内 `otel-collector.observability.svc.cluster.local:4317`。
   - OpenTelemetry Collector 统一分发：日志写入 Elasticsearch（Kibana 检索），指标汇入 Prometheus（连同 `node-exporter` 服务器指标供 Grafana 展示），调用链写入 Jaeger / Tempo。
   - 平台宿主通过只读加节点调度 `patch` 的最小权限 `ClusterRole` 读取 `/api/v1/nodes`、Metrics Server、Pod 分布与事件，并在管理端提供实时服务器状态监控与节点 `Cordon` / `Uncordon` 调度控制。

2. **单机版（`Observability:Edition=standalone-aspire` 或 `standalone`）**
   - **按需启用 Aspire 监控**：通过 `compose.observability.aspire.yaml`（或本地 `pnpm dev` 的 Aspire 17 宿主）注入 `OTEL_EXPORTER_OTLP_ENDPOINT`，单容器即可查看结构化日志、指标与分布式追踪。
   - **轻量本机模式**：不部署外部监控容器时，宿主自动关闭外部 OTLP 导出（避免无效重试开销），保留本机服务器 CPU / 内存 / 磁盘 / 网络实时采集与进程内有界环形缓冲，管理端「节点与可观测中心」依然可即时查看服务器状态、最近日志与调用链瀑布图。

## 快速部署

### K3s 集群版

```bash
kubectl apply -k deploy/k3s/observability
```

将 `kun-observability-preset` ConfigMap 通过 `envFrom` 挂载至 `Kun.Platform.Host` 与 `Kun.Gateway.Host` Deployment，并将平台宿主绑定到授权了 `kun-cluster-observability-operator` ClusterRole 的 ServiceAccount，即可开箱生效；管理员亦可在管理端「节点与可观测中心 → 监控配置」页面查看预置项或按需覆盖外部现有 ELK / Prometheus / Grafana 地址。

### 单机版（按需开启 Aspire Dashboard）

```bash
cp deploy/standalone/observability/.env.example .env.observability
docker compose --env-file .env.observability \
  -f apps/web/local/compose.yaml \
  -f deploy/standalone/observability/compose.observability.aspire.yaml up -d
```
