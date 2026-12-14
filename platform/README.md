# platform：匠心工业平台（管理端底座与应用插件）

本目录集中存放管理端 **「匠心工业平台」** 的全部 Cordis 插件，与根目录 [`plugins/`](../plugins/README.md)（纯 DSH 客户端工作区插件）物理隔离，按最低配置底座与可插拔应用分为两层：

## 1. 平台底座插件（`platform/plugins/*`）

随管理端底座宿主 [`apps/console/`](../apps/console/README.md)（最底层仅保留**控制台、应用中心、集成中心、系统管理与单机版日志**）与统一登录宿主（`/login/`）内置静态装配：

| 目录 | 包名 | 作用 |
|---|---|---|
| [`plugins/auth-bundle/`](plugins/auth-bundle/README.md) | `@jx/auth-bundle` | 认证与初始化前后端配对组合包：按单机版（`authStandaloneBundle`）或集群版（`authClusterBundle`）成套编排登录界面、首次引导与各独立登录通道插件 |
| [`plugins/auth-login/`](plugins/auth-login/README.md) | `@jx/auth-login` | 登录界面插件：统一承载 `/login` 授权登录卡片、客户端紧凑卡片与 `/admin` 分栏管理端登录界面 |
| [`plugins/auth-setup/`](plugins/auth-setup/README.md) | `@jx/auth-setup` | 登录初始化向导插件：动态编排单机/集群基础设施配置插件、实时连通探测与首位超级管理员创建 |
| [`plugins/auth-setup-standalone/`](plugins/auth-setup-standalone/README.md) | `@jx/auth-setup-standalone` | 单机初始化插件（配对 `kun.identity.setup.standalone`）：PostgreSQL、可选 Redis、本地数据目录与站点配置 |
| [`plugins/auth-setup-cluster/`](plugins/auth-setup-cluster/README.md) | `@jx/auth-setup-cluster` | 集群初始化插件（配对 `kun.identity.setup.cluster`）：高可用 PostgreSQL、必选 Redis、S3/RustFS 对象存储、外部 HTTPS 签发地址与 K3s 接入配置 |
| [`plugins/auth-password/`](plugins/auth-password/README.md) | `@jx/auth-password` | 账号密码登录渠道插件（配对 `kun.identity.auth.password`） |
| [`plugins/auth-email/`](plugins/auth-email/README.md) | `@jx/auth-email` | 独立邮箱验证码登录与网页邮箱注册渠道插件（配对 `kun.identity.auth.email`） |
| [`plugins/auth-sms/`](plugins/auth-sms/README.md) | `@jx/auth-sms` | 独立手机号短信验证码登录渠道插件（配对 `kun.identity.auth.sms`） |
| [`plugins/auth-wechat/`](plugins/auth-wechat/README.md) | `@jx/auth-wechat` | 独立微信小程序扫码登录渠道插件（含 `miniprogram/` 确认小程序源码，配对 `kun.identity.auth.wechat`） |
| [`plugins/auth-sso/`](plugins/auth-sso/README.md) | `@jx/auth-sso` | 独立企业单点登录（OIDC / SAML 连接器）渠道插件（配对 `kun.identity.auth.sso`） |
| [`plugins/integrations/`](plugins/integrations/README.md) | `@jx/integrations` | 集成中心（云账号、短信与邮件模板）、应用接入（OIDC）、系统参数与系统安全策略 |
| [`plugins/connections/`](plugins/connections/README.md) | `@jx/connections` | 第三方连接器成员个人授权与企业空间连接器开放治理 |

## 2. 应用中心可插拔应用（`platform/apps/*`）

所有上层平台域与官方业务域均以独立 Cordis 应用插件（`application.json` + `src/application.ts`）形式通过**应用中心**按需安装启用，支持**嵌入系统菜单**（`embed_menu`）与**独立新页面专属平台**（`new_tab`）两种打开模式，且**每个应用在应用内部独立完成自身角色与权限授权**（不混入底座 `mainSystem` 菜单树）：

| 目录 | 包名 | 应用编码 | 组合形态 |
|---|---|---|---|
| [`apps/compute-inference/`](apps/compute-inference/README.md) | `@jx/compute-inference` | `compute_inference` | **算力与推理**：统筹模型服务、试验场、凭据保险库、GPU 节点、模型文件、推理部署、用量额度与应用内角色授权。`匠心工业平台 + 算力与推理 = 匠心模型推理平台` |
| [`apps/intelligence-center/`](apps/intelligence-center/README.md) | `@jx/intelligence-center` | `intelligence_center` | **智能中心**：智能服务、DSH 运行时与插件、插件与 MCP 中心、数据报表、AI 用量分析、额度档位与应用内授权 |
| [`apps/ota-market/`](apps/ota-market/README.md) | `@jx/ota-market` | `ota_market` | **OTA 软件市场**：软件版本发布、组合发布单、分组灰度、离线包、终端远程运维与审计。`匠心工业平台 + OTA = OTA 平台` |
| [`apps/cluster-observability/`](apps/cluster-observability/README.md) | `@jx/cluster-observability` | `k3s_observability` | **K3s 节点与可观测中心**：**K8s / K3s 集群版**专属插件（节点监控、Cordon 调度与 ELK / Prometheus / Grafana / OTel 全栈可观测；单机版最低配置使用底座自带的单机运行日志） |

## 按需裁剪构建与清单导出

- **默认最低配置**：上述四个应用在 `application.json` 中默认均为 `"enabled": false`；初始启动仅展示纯粹的「匠心工业平台」底座，管理员可在应用中心按需一键安装启用。
- **构建期裁剪**：构建 `@jx/console` 时可通过环境变量 `VITE_JX_CONSOLE_APPS` 指定打入产物的应用插件（例如 `VITE_JX_CONSOLE_APPS=none` 仅打纯底座，`VITE_JX_CONSOLE_APPS=ota_market` 打纯 OTA 平台，`VITE_JX_CONSOLE_APPS=compute_inference` 打纯模型推理平台，缺省 `all` 打入全部待启用插件）。
- **导出身份服务应用清单**：

```bash
node tools/export-applications.mjs <空目录>
```
