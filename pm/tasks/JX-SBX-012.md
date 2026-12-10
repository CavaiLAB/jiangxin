---
id: JX-SBX-012
title: 修复工作桌面全屏退出并提供简体中文
status: done
stage: MX
area: SBX
wave: 7
priority: P1
type: feature
owner: "codex"
estimate: 1d
depends: [JX-SBX-011]
refs:
  - sandbox/desktop/README.md
updated: 2026-12-10
---

## 背景

解决工作桌面退出全屏后的尺寸和焦点问题，并为工作桌面提供简体中文界面。

## 验收

- [x] 全屏进入和退出后，远程画布与可用区域一致，接管键盘持续可用
- [x] 工作桌面默认使用简体中文，桌面、文件管理和办公语言资源可用
- [x] 工作桌面保留英文启动选项，断网工具套件通过

## 进度日志

- 2026-12-10 codex：创建任务
- 2026-12-10 codex：已复现退出展开后画布裁切和键盘焦点问题，开始修复与中文本地化
- 2026-12-10 codex：内嵌浏览器复测按钮和 Esc；退出后终端收到键盘输入；中文桌面与断网工具通过
- 2026-12-10 codex：已合入 PR #193，本机验证退出全屏后输入、简体中文界面和办公离线套件
