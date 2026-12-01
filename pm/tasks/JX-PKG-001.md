---
id: JX-PKG-001
title: 界面包：DSH 原语优先，@jx/ui-kit 用 shadcn 加 Tailwind 补齐
status: done
stage: MX
area: PKG
wave: 9
priority: P1
type: feature
owner: ""
estimate: 5d
depends: []
refs:
  - packages/ui-kit/README.md
  - docs/16-design.md#4
  - docs/15-packages.md#2.2
updated: 2026-12-02
---

## 背景

基础组件用 shadcn 这一套、样式用 Tailwind 已定；DSH 自带的控件优先，缺的由 `@jx/ui-kit` 补齐，管理端、认证页与 DSH 插件共用一套（设计规范第 4 节）。补登，方便以后追溯。

## 验收

- [x] `@jx/ui-kit` 补齐了选择器、日期、单选组、多行文本、抽屉、数据表、字段组、口令框、提示等组件，取 `--dsw-*` 变量
- [x] 读屏名字、键盘与焦点照说明里的规矩，在真的 DSH 里核对过
- [x] 渲染测试与 React 18 的 ref 检查在 `pnpm run check` 里

## 进度日志

- 2026-12-02 claude：补登已完成的工作：随 PR #79、#102、#108、#115、#118 合入；完成
