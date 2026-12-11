---
id: JX-PKG-036
title: 管理端 DSH 运行时与额度档位工作台、内置个人资料插件与净化版上下文洞察集成
status: review
stage: MX
area: PKG
wave: 7
priority: P1
type: feature
owner: "antigravity"
estimate: 2d
depends: []
refs:
  - docs/09-dsh-integration.md
  - docs/10-dsh-upgrade.md
updated: 2026-12-11
---

## 背景

为支持后端统一管控 DSH 运行时版本升级、面向后期将 DSH 放入 Jx-Sandbox（CubeSandbox）免用户配置下发默认插件，并基于平台统一模型服务实现全员/个人 Token + 积分双轨统计与多档位额度分配：
1. 在管理端（`@jx/console`）新增「DSH 运行时与插件」和「用量与额度档位」两个独立模块；
2. 结合开源项目 `dsh-context`（`Apache-2.0`）实现无外联/去赞助商推广的净化版上下文洞察插件（`@jx/context-insights`）与全新的「个人资料」插件（`@jx/user-profile`，展示累计 Token、单日峰值、最长任务用时、连续天数、精选作品、全年圆点热力图、热门插件与模式/推理强度/技能洞察）；
3. 打通后端策略补丁生成与发行目录/托管实例/Jx-Sandbox 启动下发链路。

## 验收

- [x] 管理端新增「DSH 运行时与插件」（版本矩阵、升级策略、Jx-Sandbox 模板映射、默认启用插件开关与免配置补丁预览）与「用量与额度档位」（额度档位管理、成员档位分配与调额、全员大盘与单人热力图穿透）两个独立模块。
- [x] 新增 `@jx/user-profile` 个人资料插件与无外联净化的 `@jx/context-insights` 上下文洞察插件，支持对接平台模型服务个人账本与本地 V4 会话日志折叠（技能、工具/插件热度、任务时长、精选作品、编辑/私有/分享），打入 `distribution/` 并支持由后端策略控制默认启用。
- [x] 打通托管工作区与 Jx-Sandbox 启动脚本按后端下发策略叠加锁定层 `cordis.patch.yml`，并通过仓库类型检查、单测、覆盖率、版本核对与启动前检查。

## 进度日志

- 2026-12-10 antigravity：创建任务
- 2026-12-10 antigravity：认领并开始实现管理端运行时与额度工作台、个人资料插件及净化版上下文洞察集成
- 2026-12-11 antigravity：完成管理端运行时与额度档位工作台、内置个人资料与零外连洞察插件、发行目录打包及 Jx-Sandbox 启动策略下发，全量门禁通过
