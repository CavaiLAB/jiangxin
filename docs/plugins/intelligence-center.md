# 智能中心

## 功能介绍

智能中心（`@jx/intelligence-center`，应用编码 `intelligence_center`）是面向企业智能体协同治理的独立可插拔 Cordis 应用，包含智能服务编排、DSH 运行时策略与插件锁定、插件与 MCP 治理中心、数据报表、AI 用量分析、成员额度档位及应用内角色与智能体访问授权。

## 如何使用

1. 登录「匠心工业平台」管理端，在「应用中心」安装并启用「智能中心」。
2. 可通过顶栏一级模块「智能中心」或新页面工作区 `/admin/?app=intelligence_center&section=agent-services` 进入。
3. 在「智能服务」「DSH 运行时与插件」「插件中心」配置智能体与连接器分发，在「数据报表」「AI 用量分析」「用量与额度档位」查看多粒度消耗与会话轨迹，并在「权限与授权」内独立为空间角色分配模块与智能体调用权限。

## 代码位置

- 应用清单与注册模块见 [platform/apps/intelligence-center/application.json](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/application.json) 与 [platform/apps/intelligence-center/src/application.ts](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/src/application.ts)。
- 页面注册与应用内自主授权见 [platform/apps/intelligence-center/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/src/index.tsx) 与 [platform/apps/intelligence-center/src/permissions.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/src/permissions.tsx)。
- 智能服务、插件中心与 AI 用量分析分别见 [AgentServices.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/src/AgentServices.tsx)、[PluginMarketplace.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/src/PluginMarketplace.tsx) 与 [AiUsageAnalytics.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/apps/intelligence-center/src/AiUsageAnalytics.tsx)。
