# 第三方代码与许可

认证页自己的代码用 MIT 许可，全文见仓库根目录的 `LICENSE`。下面这些是别人的代码，各按各的许可。

## 构建时打进产物的

`pnpm build` 把下面的包打进 `dist/assets/` 下的脚本；样式是 Tailwind 编出来的，文件开头带着它自己的许可注释。组件的源码来自 `packages/ui-kit/standalone/`，其中 shadcn 生成的部分见那个包的 `NOTICE.md`。

| 包 | 版本 | 许可 | 版权 |
|---|---|---|---|
| `react`、`react-dom`、`scheduler` | 18.3.1、18.3.1、0.23.2 | MIT | Copyright (c) Facebook, Inc. and its affiliates. |
| `@base-ui/react`、`@base-ui/utils` | 1.9.0、0.5.0 | MIT | Copyright (c) 2019 Material-UI SAS |
| `@floating-ui/utils` | 0.2.12 | MIT | Copyright (c) 2021-present Floating UI contributors |
| `lucide-react` | 1.70.0 | ISC | Copyright (c) 2026 Lucide Icons and Contributors |
| `class-variance-authority` | 0.7.1 | Apache-2.0 | Copyright 2022 Joe Bell |
| `cn`、`clsx` | 0.5.2、2.1.1 | MIT | Copyright (c) 2026 shadcn；Copyright (c) Luke Edwards |
| `tailwindcss`（编出来的样式） | 4.3.5 | MIT | Copyright (c) Tailwind Labs, Inc. |

许可原文在各包的 `LICENSE` 文件里（装好依赖以后在 `node_modules/<包名>/` 下）。MIT、ISC 的全文另见 `packages/ui-kit/NOTICE.md`，Apache-2.0 的全文见 <https://www.apache.org/licenses/LICENSE-2.0>。

## 不在代码许可之内的

产物里的 logo 图片（`favicon-32`、`apple-touch-icon`、`mark-192`）由 `brand/source/` 的原图构建而来，不在 MIT 许可之内，照 `brand/README.md` 单独授权。

认证页的机械臂插画取自匠心登录设计稿，使用项目生成的本地图像资产。
