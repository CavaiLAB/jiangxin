# 匠心 Web 前端宿主（apps/console）

单机版和集群版共用的薄 Web 前端宿主（`@jx/console`），采用**单工程双入口**构建，统一基于 `@jx/platform` 的独立 Cordis 宿主；界面照匠心的设计规范，以 DSH 的视觉变量和组件为底、加匠心的主色（缺省是蓝色）：

- **管理端**（`admin/` → `dist/admin/`，基路径 `/admin/`）：从网关同源的 `/admin/` 进入，静态装配 `plugins/model-services`（`@jx/model-services`）和 `plugins/integrations`（`@jx/integrations`）等页面插件；导航与路由均由 Cordis 的 `jx.pages` 注册表驱动。
- **认证页**（`auth/` → `dist/auth/`，基路径 `/login/`）：由 Kun 身份服务在 `/login/` 同源托管，流程内核保留在 `auth/`，登录渠道（账号密码、短信/邮箱验证码、微信扫码、企业单点登录）通过 Cordis 的 `jx.auth.channels` 静态装配。详细说明见[认证页](auth/README.md)，配套微信小程序见 [`plugins/auth-wechat/miniprogram/`](../../plugins/auth-wechat/miniprogram/README.md)。

多人可以同时使用管理端，Kun 按各自的身份校验管理权限。管理端运行只需网关和平台提供相应服务，可以独立于托管工作区部署。登录完成后返回管理端，刷新时重新读取网关会话。点一次「退出登录」，Kun 的网关先结束身份服务里的那次登录，再清除自己的会话，不需要站点另配；身份服务连不上时管理端提示重试，不显示成已退出。

登录后默认打开模型服务。左侧「服务管理」下可以切换已注册的管理端页面插件（当前为模型服务与集成中心），共用工作空间、账号菜单和主题设置。管理端保留浏览器的前进和后退记录，也可以收藏当前页签。切换工作空间从侧栏底部或右上角的账号菜单进，由 Kun 重新确认身份和租户。

## 模型服务（`@jx/model-services`）

1. 点「添加供应商」，选择云厂商后，配置抽屉会立即带入该厂商的 OpenAI 兼容 Base URL，再读取它的 Models.dev 参考目录。连接地址按管理员手填、已保存连接、已有部署、供应商预设的顺序取值，目录异步返回或刷新不会改动地址。切换供应商时分别保留各自的草稿，也可点「使用供应商默认地址」恢复预设。可以搜索和勾选模型，或手动添加模型 ID。自托管 GPUStack 选择首项「Jiangxin-匠心模型服务」，可沿用本环境已配置的部署地址与已同步模型。首次接入时填写本部署的模型 API 地址。
2. 保存连接后，「已选模型」显示刚才勾选的候选项。编辑连接可调整选择，模型的登记和开放分别操作。连接匹配部署批准的出口后，点「同步账号模型」读取账号可见的 ID。「全部模型」同时展示 Models.dev 参考目录，平台按供应商封装查询并在目录源离线时使用缓存。
3. 供应商模型表格显示各模型的能力、Credit 倍率、TPM 和配置状态。点模型行的「配置」打开抽屉，可采用参考能力配置，填写输入输出模态、Token 限制、统一或峰谷 Credit 倍率、TPM 和租户范围；批量配置只覆盖勾选的模块。供应商专属模型也可以手动输入 ID。保存后模型处于未开放状态。
4. 在行操作中选择「测试调用」发送一次简短的对话或嵌入请求。选择「开放模型」后，对应租户才能在工作区使用。移除模型前先下线。

读写使用 Kun 的同源管理会话和防伪头。供应商图标来自 Lobe Icons，授权文件随静态资源分发。界面控件统一使用 `@deepseek-ai/dsh-client-ui-primitives` 与 `@jx/ui-kit`，主题样式取 `@jx/platform/theme.css`（DSH 主题叠加 `@jx/brand-theme` 的品牌配色）。接口与出口配置见 [Kun 模型服务管理面](https://github.com/CavaiLAB/kun/blob/main/src/Kun.ModelGateway/README.md)。

## 集成中心（`@jx/integrations`）

从左侧「服务管理 → 集成中心」进入。供应商配置按账号实例保存，可添加多个同厂商账号，指定短信或其他用途并填写用途说明。短信模板关联具体的阿里云或腾讯云账号、已审核的模板编号、签名与变量。邮件服务支持多个 SMTP 发件邮箱。邮件模板支持主题、HTML、可选的纯文本正文，以及使用示例值的预览。

在短信或邮件服务的「投递场景」里选择模板，即可用于之后的手机登录、邮箱登录或注册验证。选择「停用此场景」可单独停用对应入口。更新或移除使用中的连接前，先调整关联模板。运营 API 前缀为 `/api/integrations/`，由网关转发到 Kun 的运营受众。

## 连接器

成员在身份服务的「我的连接」页授权、断开并查看个人用量。管理端的「工作空间管理 → 连接器」提供开关、成员连接和工作空间用量。目前以假接口验收，真实联调待 Kun 对应接口合入。入口、落点配置和本机试用见[连接器页面](../../plugins/connections/README.md)。

## 构建与托管

在仓库根目录安装并检查：

```sh
pnpm install --frozen-lockfile
pnpm --filter @jx/console check
```

单独构建管理端或认证页：

```sh
pnpm --filter @jx/console build:admin   # 输出 apps/console/dist/admin/
pnpm --filter @jx/console build:auth    # 输出 apps/console/dist/auth/ 并跑 CSP/隔离校验
```

开发服务器：管理端用 `pnpm --filter @jx/console dev:admin`（Vite，只听 `127.0.0.1`，基路径 `/admin/`，地址以终端打印的为准）；认证页用 `dev:auth`，见[认证页](auth/README.md)的「本机预览」。管理端的开发服务器没有配接口代理，`/auth`、`/api` 的请求到不了 Kun，取不到会话和数据；要连真实的 Kun 看，用下面的 Compose 预览。

本机可用 [Compose 预览](../web/local/README.md#预览本机构建的管理端)，通过已有管理端域名和真实 Kun 会话查看本机构建。

- **管理端托管**：把 `apps/console/dist/admin/` 的内容放进网关外壳静态目录的 `admin/` 子目录。让入口 `/admin/` 内部转到 `/admin/index.html`，将 `/admin` 重定向到 `/admin/`。网关的 `/auth`、`/api` 保持同源。退出登录由网关的 `POST /auth/logout` 一次完成（连身份服务里的那次登录一起结束），要网关与身份服务都是带这项行为的 Kun 版本。过渡：网关还是旧版本的部署，可以在站点同源的 `/app-config.json` 里设同源路径 `endSessionPath`，管理端退出后把页面带到那里去结束身份服务的会话；没有这个文件、或者没配这一项，都不影响退出。网关换上新版本以后把这项配置去掉（留着会多出一页确认表单）；各部署都换完，管理端里读它的这一段随之删除。启用 Kun 的模型组件，管理接口前缀 `/api/model-gateway/` 走运营受众。
- **认证页托管**：把 `apps/console/dist/auth/` 的内容交给 Kun 身份服务在 `/login/` 同源托管，见[认证页](auth/README.md)。

管理端和认证页均为纯浏览器 Cordis 应用，页面与登录渠道分别由 `plugins/` 下的 Cordis 插件登记。租户与成员、角色授权、托管实例里的插件下发，以及将页面插件原生桥接到 DSH 的适配仍在规划中。
