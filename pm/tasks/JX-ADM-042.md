---
id: JX-ADM-042
title: 应用清单注册、OTA 交付与设备入口适配
status: done
stage: MX
area: ADM
wave: 6
priority: P1
type: feature
owner: "cody"
estimate: 2d
depends: []
refs:
  - docs/plugins/ota-market.md
updated: 2026-12-12
---

## 背景

让原生应用声明入口和授权资源，统一控制台加载流程，补齐软件包上传与终端接入流程。

## 验收

- [x] 两种打开方式都使用应用声明，保留既有链接。
- [x] 更新包与安装程序使用对应接口，管理入口和设备入口分开。
- [x] 类型检查、相关自动化测试和构建通过。

## 进度日志

- 2026-12-12 cody：创建任务
- 2026-12-12 cody：开始
- 2026-12-12 cody：应用清单导出与兼容清单一致，四项目类型检查、管理端 150 个测试、管理端及文档构建通过。
- 2026-12-12 cody：完成。#228 已合入，核对验收项和 CI 结果通过。
