---
id: JX-ADM-040
title: 管理端数据报表与 AI 用量深度分析工作台、内置零外联遥测归因插件及个人积分历史
status: done
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "antigravity"
estimate: 2d
depends:
  - JX-PKG-036
refs:
  - docs/04-architecture.md
  - docs/09-dsh-integration.md
updated: 2026-12-11
---

## 背景

围绕企业级多维运营统计与精细化 AI 调用可观测需求：
1. 在管理端（`@jx/console`「智能中心」）新增独立的「数据报表」（飞书式分模块数据概览 + 员工/部门横向对比 + 插件/MCP/技能启用覆盖率与调用健康度 + 工作区与 Jx-Sandbox 产出）与「AI 用量分析」（整体与个人用量效率大盘、8 类上下文 Token 去向、按日与任务会话聚合的「积分历史」账本、全量请求级详细调用日志、融合 DSH 内置 Trajectory 与 `dsh-context` 编队/上下文演变的会话轨迹抽屉），并与「用量与额度档位」「DSH 运行时与插件」联动；
2. 基于 DSH 官方 `@deepseek-ai/dsh-session-telemetry` 与 `'session-telemetry/record'` 脱敏瀑布流新增零公网外联内置遥测归因插件 `@jx/telemetry-reporter`（自动注入 `X-JX-*` 网关关联头并按 L1/L2/L3 隐私级别上报会话与工具/插件/技能摘要至企业自有模型网关）；
3. 在 `@jx/user-profile` 个人资料页同步提供个人「积分历史」收支流水与会话扣费下钻视图。

## 验收

- [x] 管理端新增「数据报表」（`DataReports.tsx`）与「AI 用量分析」（`AiUsageAnalytics.tsx`）两个独立工作台，完整支持日期/组织部门树/DSH 版本与载体/额度档位四维筛选、五大模块概览与详情下钻、整体与个人 8 类上下文构成、积分历史、详细调用日志及会话轨迹（Trajectory 时间线 + 上下文演变 + Subagent 编队 + 文件命令摘要）抽屉，并在「DSH 运行时与插件」中支持配置 L1/L2/L3 轨迹隐私等级。
- [x] 新增零公网外联内置插件 `@jx/telemetry-reporter` 并打入 `distribution/` 发行补丁，挂载 DSH 会话遥测脱敏瀑布流、工具插件/MCP/技能来源识别及同源模型网关请求关联头，同时在 `@jx/user-profile` 个人资料页集成按日期与会话聚合的「积分历史」账单与轨迹下钻。
- [x] 补齐管理端与插件单元测试、覆盖率校验、零外联门禁、发行版补丁基线与插件文档，全部检查通过并完成 DSH 实机联调验收。

## 进度日志

- 2026-12-11 antigravity：创建任务
- 2026-12-11 antigravity：认领并开始实施数据报表与 AI 用量分析双工作台、@jx/telemetry-reporter 零外联遥测插件及个人积分历史
- 2026-12-11 antigravity：完成双工作台、`@jx/telemetry-reporter` 发行版集成与 `@jx/user-profile` 积分历史，通过前端单测、覆盖率、许可、发行目录四层锁定、品牌审计、文档站构建及真实 DSH `0.2.2-rc.5` 浏览器联调验收
