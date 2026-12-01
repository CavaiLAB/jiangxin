---
id: JX-DSK-001
title: 桌面壳原型：薄 Electron 壳、本机实例的凭据交接、自带假模型的试用构建
status: done
stage: MX
area: DSK
wave: 7
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - apps/desktop/README.md
  - docs/09-dsh-integration.md#4.3
  - docs/03-product.md#2
updated: 2026-12-02
---

## 背景

桌面端走薄壳已定。壳启动发行目录里的 DSH，从就绪行拿到令牌换成认证 cookie，cookie 只放在壳的主进程里；本机试用的构建可以自带假模型。补登，方便以后追溯。

## 验收

- [x] 壳随包带发行目录，打包前跑启动前检查
- [x] 页面的地址里没有令牌，页面脚本读不到 cookie，磁盘上没有凭据
- [x] 本机试用的构建自带假模型

## 进度日志

- 2026-12-02 claude：补登已完成的工作：壳随 PR #59 合入，自带假模型的试用构建随 PR #63 合入；完成
