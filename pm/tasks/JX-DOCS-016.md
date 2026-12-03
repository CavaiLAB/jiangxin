---
id: JX-DOCS-016
title: 桌面开发启动跟随当前 Aspire 实例的动态端口
status: done
stage: MX
area: DOCS
wave: 7
priority: P1
type: fix
owner: "cody"
estimate: 1d
depends: [JX-DOCS-015]
refs:
  - tools/dev-env/README.md
updated: 2026-12-03
---

## 背景

从仓库根分别运行 pnpm dev 和 pnpm dev:desktop 时，桌面端应使用本次 Aspire 为 platform 和 gateway 发布的地址，登录时加载当前检出的页面。

## 验收

- [x] 在两组不同端口上核对桌面端与当前 Aspire 实例一致，先前运行留下的地址不会把桌面端带到另一套环境。
- [x] 桌面启动器读取并显示同一实例的身份服务与网关，联调登录进入当前检出的桌面专用卡片。
- [x] 已有登录页产物时，Aspire 在启动身份服务前用当前源码重新构建。验证实际托管的前端文件及原后台脚本的端口选择。

## 进度日志

- 2026-12-03 cody：创建任务
- 2026-12-03 cody：核对双终端启动、端口选择与身份页产物。
- 2026-12-03 cody：按确认的规则从本次 Aspire 资源取得动态端点。
- 2026-12-03 cody：两套真实 Aspire 分别启动桌面端并点击登录，已核对当次发布的地址、客户端卡片和托管文件，提交独立验收。
- 2026-12-03 cody：完成，已合入 PR #170。两组实际端点的桌面欢迎页登录、旧状态拒用和当前构建文件均通过独立验收。
