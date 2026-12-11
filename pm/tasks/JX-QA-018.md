---
id: JX-QA-018
title: Linux CI 接入隔离共享运行器
status: review
stage: MX
area: QA
wave: 10
priority: P1
type: infra
owner: "Kimi"
estimate: 1d
depends: []
refs: []
updated: 2026-12-11
---

## 背景

将现有 Linux 工作流路由到共享的一次性隔离运行器，并通过独立分支验收。

## 验收

- [x] 十二个 Linux 工作流显式指定隔离共享运行器组。
- [x] 工作流 YAML 结构和自定义运行器标签通过校验。
- [ ] 独立分支的实际 PR 检查通过，并完成独立验收。

## 进度日志

- 2026-12-11 Kimi：创建任务
- 2026-12-11 Kimi：开始独立分支的 Linux CI 路由适配与结构验证。
- 2026-12-11 Kimi：十二个工作流路由和 actionlint 结构校验通过，提交 PR 运行实际检查并等待独立验收。
- 2026-12-11 Kimi：根据 PR 实测补齐 JavaScript 扫描的 Node 准备、Docker 构建代理参数及 HTTPS 依赖源；本地静态门和代理参数实测通过，等待基础设施调整后复验。
