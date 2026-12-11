# 模型服务与保险库

## 功能介绍

`@jx/model-services` 提供管理端「模型服务」与「保险库」页面。平台管理员维护上游连接、实时同步公开参考目录与供应商接口模型列表、在保险库中按分类与环境集中加密保管配置与密钥（支持版本历史回滚与受控查看审计），并管理模型能力和租户开放范围；成员可以在工作区使用已开放给自己的模型。

## 如何使用

1. 在管理端打开「智能中心 → 保险库」（或顶栏账号菜单「个人中心 · 保险库」），按「模型供应商」「MCP 与连接器」「环境变量」「登录信息」分类新建或通过 `.env` 批量导入配置与密钥条目；密钥加密存储、默认掩码展示，轮换或回滚历史版本后关联供应商即时生效。
2. 在管理端打开「智能中心 → 模型服务」，点「添加供应商」（自动合并预设厂商与公开目录兼容供应商），可选择「从保险库选择」已有凭据或在线填密钥并勾选「同时保存到保险库」；在保存前即可点「从接口获取最新模型」或「刷新公开目录」确保候选列表、规格与参考报价为最新数据。
3. 先用「测试调用」核对服务，再选「开放模型」。后续可在同一行下线模型。

工作空间成员可以打开「模型服务 → 试验场」，选择已向该空间开放的对话模型并继续多轮对话。推理通过工作区模型入口，沿用现有授权和用量记录。

## 代码位置

- 页面注册见 [plugins/model-services/src/index.ts](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/model-services/src/index.ts)。
- 模型服务页面见 [plugins/model-services/src/model-page.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/model-services/src/model-page.tsx)。
- 保险库工作台见 [plugins/model-services/src/vault-page.tsx](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/model-services/src/vault-page.tsx)。
