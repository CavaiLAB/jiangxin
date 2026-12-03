# 桌面侧栏账号

## 功能介绍

`@jx/desktop-account` 随桌面发行目录加载，在工作区侧栏底部、「设置」上方显示账号。它使用 Electron 提供的账号接口。

## 如何使用

从欢迎页点「先不登录，直接进入」后，侧栏会显示「未登录」。点旁边的「登录」，或点新对话等需要身份的控件，会打开客户端登录流程。登录后点侧栏头像可查看当前工作空间或退出登录。

## 代码位置

- 侧栏插槽注册见 [plugins/desktop-account/src/client/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/desktop-account/src/client/index.tsx)。
- 账号行和菜单见 [plugins/desktop-account/src/client/AccountFooter.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/desktop-account/src/client/AccountFooter.tsx)。
- 访客操作触发登录见 [plugins/desktop-account/src/client/guest-gate.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/desktop-account/src/client/guest-gate.ts)。
