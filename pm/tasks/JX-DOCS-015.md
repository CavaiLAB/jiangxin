---
id: JX-DOCS-015
title: Aspire 17 本地联调与桌面端独立启动
status: done
stage: MX
area: DOCS
wave: 1
priority: P1
type: infra
owner: "cody"
estimate: 1d
depends: [JX-DOCS-009]
refs:
  - tools/dev-env/README.md
updated: 2026-12-03
---

## 背景

日常开发需要从仓库根启动带管理端、认证页和平台依赖的本机环境，并能在另一终端独立运行桌面客户端。

## 验收

- [x] 从仓库根启动 Aspire 17，管理端、认证页、数据库、网关与平台完成联调。
- [x] 桌面端从第二个终端单独启动，能登录并调用演示工作空间开放的模型。
- [x] 停止 AppHost 后资源退出，重新启动能复用数据库与账号，原有联调脚本仍可用。

## 进度日志

- 2026-12-03 cody：创建任务
- 2026-12-03 cody：开始实现 Aspire 本地开发入口
- 2026-12-03 cody：已提交 PR #162。实测管理端运营登录、两个页面自动重建、桌面独立启动和 16 项平台端到端检查，重启复用账号与数据库。
- 2026-12-03 cody：补验未信任开发证书的 Mac。Dashboard 通过回环资源服务显示 10 个资源，匿名访问要求登录，从网关链接可实际登录管理端。
- 2026-12-03 cody：完成。Aspire 17 的本地开发入口及桌面端独立启动已合入 PR #162。
