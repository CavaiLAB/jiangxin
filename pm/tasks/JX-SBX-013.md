---
id: JX-SBX-013
title: 修复工作桌面的全屏退出按钮
status: review
stage: MX
area: SBX
wave: 7
priority: P1
type: fix
owner: "codex"
estimate: 0.5d
depends: [JX-SBX-012]
refs:
  - sandbox/desktop/README.md
updated: 2026-12-10
---

## 背景

工作桌面进入全屏后，桌面宿主中的顶部「退出全屏」按钮有时无法操作。需要在全屏画面中提供可点击的退出入口，并在退出后恢复验证页和远程桌面的操作。

## 验收

- [x] 仅查看时，在原生全屏和页内全屏中均可点击「退出全屏」恢复窗口布局。
- [x] 接管时可以退出全屏并继续向远程桌面输入。Esc 可以退出全屏。

## 进度日志

- 2026-12-10 codex：创建任务
- 2026-12-10 codex：排查验证页在原生全屏中的退出操作
- 2026-12-10 codex：本机验证两种全屏均可点击退出，接管退出后远程终端收到按键
