# 保险库

## 功能介绍

保险库（`jx.vault`）通过 `kun.vault` 管理模型供应商的密钥、MCP 连接凭据、环境变量和服务登录信息。列表默认遮挡密钥。管理权限与明文查看权限分开控制，查看明文会留下审计记录。配置页面可以通过选择器引用密钥，无需再次输入原值。

## 如何使用

1. 使用有凭据管理权限的账号进入管理端。若模型服务已由「统一模型网关」提供，在该模块下打开「保险库」。沿用「算力与推理」清单的部署从该应用进入，未绑定应用清单时从「服务管理」进入。
2. 选择项目类型，填写名称、所属环境与条目，确认后点击「创建保险库项目」。环境变量配置组支持粘贴 `.env` 内容批量导入，保存前逐项确认哪些值要保密。
3. 在「模型服务」中选择对应的凭据。轮换密钥时，编辑原项目并点击「保存并生成新版本」。需要恢复时，打开项目的版本历史，核对关联服务后再回滚。

## 代码位置

- [插件清单](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/vault/.kun-plugin/plugin.json) 声明管理端入口和服务绑定。
- [路由与引用选择器](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/vault/admin/index.tsx) 根据宿主菜单注册入口，使用脱敏信息列出可引用的密钥。
- [保险库工作台](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/vault/admin/vault-page.tsx) 处理环境筛选、导入和版本回滚。[共享接口](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/vault/shared/index.ts) 定义环境、项目和条目类型。
