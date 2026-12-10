# admin-console：管理端独立界面设计 HTML 样张

本目录存放**匠心管理端（Admin Console）**的独立纯标准静态 HTML + CSS 设计样张，与客户端样张（`client-shell/`、`desktop-login/`）完全物理隔离、不改动外层公共预览脚本，避免跨端并行开发冲突。

## 在本机独立启动预览

在仓库根运行：

```bash
node design/admin-console/serve.mjs
```

浏览器打开 `http://127.0.0.1:8766/`（可用 `ADMIN_DESIGN_PORT` 改端口，与客户端预览默认端口 `8765` 互不占用）。支持**单页精看**、**10 页全链路缩放画布**与**浅色 / 深色一键切换**。

## 画板顺序（从首次初始化与登录开始）

1. **首次初始化与同源登录链路**
   - `boards/01-FirstRun.html`：首次启动 · 创建超级管理员（本机免密钥 / 远程安装密钥双态）
   - `boards/02-LoginAccount.html`：管理端登录 · 账号密码与手机号分段登录
   - `boards/03-LoginSsoWechat.html`：管理端登录 · 企业单点登录检索与微信扫码
   - `boards/04-SelectOrg.html`：登录 · 多组织与平台身份选择（含「最近登录」绿标、角色蓝标、「标签说明」浮层、平台管理/所属组织分组）
2. **概览首页与企业信息**
   - `boards/05-HomeOnboarding.html`：概览首页 · 首次进入（待设置企业信息引导态）
   - `boards/06-HomeActive.html`：概览首页 · 常态工作台与右上角账号企业浮层展开态
   - `boards/07-EnterpriseInfo.html`：企业与身份 · 企业信息设置（基础资料、Logo、联系人与客户端门户实时预览）
3. **智能中心（本地模型服务、MCP 服务、插件市场）与登录集成**
   - `boards/08-ModelServices.html`：智能中心 · 本地模型服务接入（结合现有 `@jx/model-services` 工作台接入内网自托管推理节点，设为 DSH 默认主模型）
   - `boards/16-McpServices.html`：智能中心 · MCP 服务管理（「已开通 MCP / 自定义 MCP」双页签、`+ 创建MCP服务` 双入口、标准 `mcpServers` JSON 直贴接入 `npx / uvx / http`、服务器沙箱按需唤醒与极速热备模式、`API转MCP` 零代码包装 HTTP 接口、工具 Schema 摘要锁定与 `@jx/mcp-apps` 交互界面 CSP 策略）
   - `boards/09-PluginsAndSkills.html`：智能中心 · 企业插件市场（按「连接器 / 技能 / 应用」对齐客户端分类、拖拽 `.zip`/`.md` 自动目录纠偏与三格白话快写技能、五道静态安全门禁扫描、工作区分发模式与组织/角色范围、成员「我的提交」审核与市场源管理）
   - `boards/10-AuthAndIntegrations.html`：企业与身份 · 登录方式编排与通知集成（衔接现有登录渠道优先级、管理端/客户端独立开关、企业 SSO 检索与协议链接）

## 交互与版式规范约定

- **长表单吸底固定操作栏（Sticky Action Dock）**：凡涉及配置保存的管理端表单页（如 `07-EnterpriseInfo.html`、`10-AuthAndIntegrations.html` 及门户品牌页），「放弃修改 / 保存」操作栏一律固定在右侧工作区视口最底部，不随页面正文上下滑动；用户修改上方任意配置项后无需滚动至页面底部即可直接保存。
