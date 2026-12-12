# 算力与推理

## 功能介绍

算力与推理（`@jx/compute-inference`，应用编码 `compute_inference`）将模型管理与算力推理合一为独立可插拔的 Cordis 应用。配合最底层基础身份权限底座「匠心工业平台」即可单独组成**匠心模型推理平台**，统筹模型供应商接入、在线试验场、凭据保险库、计算节点与加速卡、模型权重文件、推理服务部署、用量对账、积分限流以及应用内自主权限管理。

## 如何使用

1. 登录「匠心工业平台」管理端，进入「应用中心」，找到「算力与推理」并点击「安装」。
2. 选择「嵌入菜单」在顶栏直接进入，或切换为「新页面打开」进入独立平台工作区 `/admin/?app=compute_inference&section=models`。
3. 在「模型服务」接入云端或自托管 GPUWorks 模型供应商并配置能力倍率与开放范围；在「保险库」集中加密托管多环境 API Key；在「计算资源」「模型文件」「推理服务」管理节点调度、模型拉取与显存评估部署；在「权限与角色」于应用内独立完成平台推理角色与空间访问授权。

## 代码位置

- 应用清单与注册入口见 [platform/apps/compute-inference/application.json](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/application.json) 与 [platform/apps/compute-inference/src/application.ts](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/src/application.ts)。
- 统一模块装配与应用内自主权限见 [platform/apps/compute-inference/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/src/index.tsx) 与 [platform/apps/compute-inference/src/permissions.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/src/permissions.tsx)。
- 模型管理、保险库与推理部署视图分别见 [model-page.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/src/model/model-page.tsx)、[vault-page.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/src/model/vault-page.tsx) 与 [deployments.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/compute-inference/src/inference/deployments.tsx)。
