# 集成中心与登录方式

## 功能介绍

`@jx/integrations` 在管理端注册「集成中心」和「登录方式」两页。前者配置发件账号、模板及投递场景，后者分别控制 Web 和桌面客户端开放哪些登录方式及其顺序。

## 如何使用

1. 在「服务管理 → 集成中心」添加供应商账号或发件邮箱，建立模板，并绑定到手机号登录、邮箱登录或注册等场景。
2. 以平台超管打开「服务管理 → 登录方式」，查看各渠道当前能否使用、缺少哪项配置。分别设置「网页」和「客户端」的开关、顺序并保存。
3. 从对应端发起一次新的登录。要让桌面首次打开扫码页，请先配好微信小程序，将可用的微信扫码放在客户端首位。[微信扫码登录](auth-wechat.md)

## 代码位置

- 两个页面的注册见 [platform/plugins/integrations/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/integrations/src/index.ts)。
- 账号、模板与投递场景见 [platform/plugins/integrations/src/integration-center.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/integrations/src/integration-center.tsx)。
- 登录方式设置见 [platform/plugins/integrations/src/login-methods.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/integrations/src/login-methods.tsx)。
