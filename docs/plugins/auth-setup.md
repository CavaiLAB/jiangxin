# 登录初始化向导

## 功能介绍

`@jx/auth-setup` 是首次安装与登录初始化向导 Cordis 插件（配对后端组件 `kun.identity.setup`），由 `/login/setup` 与 `/admin` 统一共用。插件动态发现已挂载的单机或集群初始化配置插件，支持在尚未配置数据库的冷启动阶段先完成基础设施配置、实时连通探测、建表迁移与首位超级管理员创建，并在完成后永久关闭初始化入口。

## 如何使用

首次部署后在安装机浏览器打开管理端或携带安装密钥访问初始化入口。若数据库尚未配置（或点击展开基础设施配置），选择单机或集群初始化插件填写参数并测试连接，最后设置超级管理员用户名与密码提交完成初始化。

## 代码位置

- 插件注册入口见 [platform/plugins/auth-setup/src/index.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup/src/index.tsx)。
- 首次安装与基础设施编排向导见 [platform/plugins/auth-setup/src/FirstRunWizard.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/platform/plugins/auth-setup/src/FirstRunWizard.tsx)。
