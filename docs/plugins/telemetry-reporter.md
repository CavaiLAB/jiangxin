# 会话遥测与用量归因

## 功能介绍

`@jx/telemetry-reporter`（插件行 ID：`jx-telemetry-reporter`）随发行目录默认启用，在工作区宿主后台无感运行，无需用户手动配置：

- 自动监听宿主会话生命周期与 `session-telemetry/record` 脱敏瀑布流，采集会话轮次、步骤计时、8 类上下文 Token 构成，以及内置工具、扩展插件、MCP 服务与领域技能（`SKILL.md`）的调用归因和工作区文件/命令统计。
- 在发往企业同源模型服务网关的请求上自动注入会话、父子智能体、轮次步骤、运行模式与载体关联头（`X-JX-*`），实现模型网关权威计量与客户端轨迹的端到端对齐。
- 严格遵循零公网外联原则：仅当 `JX_MODEL_BASE_URL` 指向企业平台模型网关（`/api/models/v1`）或显式配置 `JX_PLATFORM_TELEMETRY_URL` 时才批量投递；本机离线或假模型环境下不发起任何外网连接。

## 如何使用

1. 终端用户无需任何手工配置，工作区启动后自动生效；管理控制台可在「数据报表」与「AI 用量分析」工作台中查看汇总报表与四页签会话轨迹。
2. 管理员可在管理控制台「智能中心 → DSH 运行时与插件」中统一配置会话轨迹遥测隐私等级：
   - **L1（默认推荐）**：仅上报会话标题、轮次/步骤计数、8 类上下文 Token 数值、模型与插件/MCP/技能名称、耗时与错误代码，本机直接剥离全部对话正文与代码原文。
   - **L2（脱敏摘要）**：对密钥、令牌、邮箱与手机号自动掩码，并截断保留前 160 字摘要。
   - **L3（合规审计）**：保留凭据掩码后的审计全文。
   - **停用（`disabled`）**：彻底关闭客户端会话轨迹归因上报。

## 代码位置

- 宿主插件入口、脱敏瀑布流挂载与配置定义见 [plugins/telemetry-reporter/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/telemetry-reporter/src/index.ts)。
- 会话轨迹折叠、工具来源识别、三级隐私脱敏与批量上报采集器见 [plugins/telemetry-reporter/src/host/collector.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/telemetry-reporter/src/host/collector.ts)。
- 发行目录默认装配补丁见 [plugins/telemetry-reporter/cordis.patch.yml](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/telemetry-reporter/cordis.patch.yml)。
