---
id: JX-SBX-001
title: jx-sandbox 桌面底座：XFCE 桌面镜像与本机接管验证页
status: done
stage: MX
area: SBX
wave: 7
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - sandbox/desktop/README.md
updated: 2026-12-02
---

## 背景

基于 CubeSandbox 的单容器 XFCE 桌面，人和 Agent 操作同一个 X 显示：浏览器默认只看，点「接管」后能用键盘鼠标，点「我完成了」交还。补登，方便以后追溯。

## 验收

- [x] 桌面镜像从 CubeSandbox v0.8.0 的桌面示例改出，衍生文件注明版权与改动，附 NOTICE 与许可文本
- [x] 验证页默认只看，接管与交还连续多轮可用
- [x] Agent 能在容器里移动鼠标、输入文字、截图

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #113 合入；完成
