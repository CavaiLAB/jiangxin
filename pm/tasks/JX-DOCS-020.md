---
id: JX-DOCS-020
title: 脱敏并归入客户端、桌面登录与界面用色三套静态 HTML 设计样张
status: review
stage: MX
area: DOCS
wave: 9
priority: P1
type: doc
owner: "antigravity"
estimate: 1d
depends: []
refs:
  - docs/22-client-design.md#12
  - docs/16-design.md#3.1
updated: 2026-12-07
---

## 背景

此前客户端界面与配色方案只有文档截图与文字说明，缺少可直接查看布局结构、间距与样式角色的静态 HTML 源文件。按产品负责人选定的范围，将客户端整体外壳（20 张画板）、桌面欢迎页与系统浏览器登录全流程样张、界面用色与对比度样张三套设计文件脱敏并转为纯标准静态 HTML 归入仓库 `design/` 目录，供后续前端开发精确对照。

## 验收

- [x] `design/client-shell/`、`design/desktop-login/`、`design/color-spec/` 三套静态 HTML 样张均无工具专有标签、生成器标识、本机路径、内部裁定号或图片 EXIF/XMP 元数据。
- [x] 样张直接复用仓库已有的 `brand/source/` 与 `plugins/brand-theme/` 标志图，不重复存放品牌原图，并在 `design/README.md` 写明品牌图标不在 MIT 许可之内。
- [x] 提供只依赖 Node 自带模块的 `design/serve.mjs` 本机预览脚本，全部路由与画板均正常加载。
- [x] 同步更新 `README.md`、`AGENTS.md`、`docs/15-packages.md`、`docs/16-design.md`、`docs/21-handover.md` 与 `docs/22-client-design.md`，通过任务看板校验与文档站死链/锚点构建检查。

## 进度日志

- 2026-12-07 antigravity：创建任务
- 2026-12-07 antigravity：开始整理三套脱敏后的静态 HTML 设计样张并接入文档索引
- 2026-12-07 antigravity：三套静态 HTML 设计样张完成脱敏、目录索引同步与本机预览校验，提交评审
