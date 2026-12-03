# 匠心品牌主题

## 功能介绍

`@jx/brand-theme` 随匠心发行目录加载，为 DSH 工作区提供品牌标志、名称、主题色和中英文文案。管理端和认证页构建样式时也复用它的品牌色。

## 如何使用

打开随匠心发行的工作区，即可在首页和侧栏看到品牌效果。要调整配色，修改下方的调色板并运行 `pnpm --filter @jx/brand-theme check`。更新发行包的步骤见[品牌包说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/README.md)。

## 代码位置

- 浏览器端品牌注册见 [plugins/brand-theme/src/client/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/src/client/index.tsx)。
- 共享品牌配色见 [plugins/brand-theme/src/client/palette.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/src/client/palette.ts)。
- 发行配置见 [plugins/brand-theme/cordis.patch.yml](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/cordis.patch.yml)。
