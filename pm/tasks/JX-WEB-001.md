---
id: JX-WEB-001
title: Web 端在本机起实例与反向代理的验证
status: done
stage: MX
area: WEB
wave: 7
priority: P1
type: feature
owner: ""
estimate: 3d
depends: []
refs:
  - apps/web/README.md
  - docs/09-dsh-integration.md#4.2
updated: 2026-12-02
---

## 背景

Web 端的启动脚本经启动器在本机起一个实例；DSH 放在反向代理后面的五条要求有逐条的写法，并在 Docker 里做实际转发的验证。补登，方便以后追溯。

## 验收

- [x] `apps/web/dev.sh` 用假模型在本机起 Web 端
- [x] `apps/web/proxy-test/run.sh` 在 Docker 里验证令牌换 cookie、cookie 的属性、WebSocket 与没带凭据时的应答

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #59 合入；完成
