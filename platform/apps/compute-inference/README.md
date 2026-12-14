# `@jx/compute-inference`：算力与推理应用插件

匠心工业平台（管理端）原生 Cordis 应用插件（应用编码 `compute_inference`），将**模型管理**与**算力推理**合一为独立可插拔应用。搭配最底层基础权限底座「匠心工业平台」即可单独组成 **匠心模型推理平台**，无需绑定智能中心或客户端工作区。

## 核心模块

1. **模型服务（`models`）**：云厂商与自托管 GPUWorks 模型供应商接入、公开目录同步、上游实时拉取、模态能力与三位小数倍率配置、探测及开放下线。
2. **试验场（`models-playground`）**：在线多轮对话测试与所选模型组积分额度预览。
3. **保险库（`vault`）**：多环境 API Key 与配置变量集中加密托管、`.env` 导入、受控明文查看、历史版本一键回滚与供应商双向绑定。
4. **算力概览（`inference-overview`）** 与 **实时监控（`inference-monitor`）**：节点、加速卡与推理部署态势及 KV 缓存、GPU 利用率、显存、TTFT 时序监控。
5. **计算资源（`inference-compute`）**、**模型文件（`inference-files`）** 与 **推理服务（`inference-deployments`）**：节点调度 Cordon/Uncordon、加速卡占用诊断、模型权重拉取与本地登记、显存预检评估、部署扩缩与候选发布。
6. **用量分析（`inference-usage`）** 与 **积分额度（`inference-limits`）**：多维调用统计、上游对账、请求追踪、CSV 导出及积分限流规则。
7. **权限与角色（`inference-permissions`）**：应用内自主授权工作台，闭环管理平台推理角色（20 项模型管理、保险库与算力推理权限点）及企业空间角色对本应用各模块/操作的访问授权。

## 插拔装配与发布

- 默认在最低配置下 `enabled: false`；管理员在「应用中心」一键安装后，可选择**嵌入菜单**（`embed_menu`）或**新页面独立工作区**（`/admin/?app=compute_inference&section=models`）。
- 变更 [application.json](application.json) 后在仓库根目录执行 `node tools/export-applications.mjs <空目录>` 导出应用清单。

## 检查

```bash
pnpm --filter @jx/compute-inference typecheck
pnpm --filter @jx/console check
```
