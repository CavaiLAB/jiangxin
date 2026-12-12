# `@jx/intelligence-center`：智能中心应用插件

匠心工业平台（管理端）原生 Cordis 应用插件（应用编码 `intelligence_center`），将企业智能体协同治理从平台底座解耦为独立可插拔应用。最低配置或纯算力推理/纯 OTA 部署下默认不启用；在「应用中心」一键安装启用后，即可挂载为顶栏/侧栏菜单或作为独立页面工作区（`/admin/?app=intelligence_center&section=agent-services`）运行。

## 核心模块

1. **智能服务（`agent-services`）**：企业智能体服务定义、提示词模板与能力边界管理。
2. **DSH 运行时与插件（`dsh-runtime`）**：客户端运行时配置锁定、插件组合基线与版本治理。
3. **插件中心（`plugins` / `mcp-services`）**：技能包、连接器与 MCP 服务发现、安全扫描、审批上架与空间级分发策略。
4. **数据报表（`data-reports`）** 与 **AI 用量分析（`ai-usage-analytics`）**：采用率报表、多粒度 Token 时序、提示缓存复用诊断、限流水位、压缩分析与单会话轨迹下钻。
5. **用量与额度档位（`usage-quotas`）**：成员额度档位定义、空间默认档位及个人积分收支核查。
6. **权限与授权（`intelligence-permissions`）**：智能中心应用内独立授权工作台，自治管理各空间角色对智能中心模块、动作及智能体服务的访问授权。

## 检查

```bash
pnpm --filter @jx/intelligence-center typecheck
pnpm --filter @jx/console check
```
