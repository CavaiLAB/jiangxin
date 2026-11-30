# 认证页（apps/console/auth）

首次安装从管理端入口打开认证页，会提示创建首位超级管理员。填写用户名、密码和确认密码后即可使用账号登录。在安装机直连回环地址时只需填写账号信息。远程安装还需部署者持有的安装密钥。已完成初始化的安装直接显示正常登录页。网页上创建超级管理员只给单机版用；企业版用一次性的引导任务，部署时不带网页安装的开关（已定）。

匠心的认证页支持注册、登录、选择工作空间、强制改密和企业单点登录。构建成静态页面，交给 Kun 的身份服务在它自己的域名下、`/login` 路径里同源托管。

- 页面放匠心重新设计、认证与会话由 Kun 负责，已定。
- 认证页归属管理端（已定），独立构建并由身份服务同源托管，见[包与应用的去向](../../../docs/15-packages.md)第 3 节。
- 版式、配色、字号这些取值是设计规范的第一版。登录页照现在的样子做（已定），定稿随设计稿最后定（已定），见[设计规范](../../../docs/16-design.md)第 3、5 节。
- 密码登录、工作空间选择、改密和单点登录支持现有 Kun 身份服务。注册与验证码、微信入口根据身份服务返回的渠道配置启用。

## 有什么

| 落点 | 什么时候到这里 | 页面做什么 |
|---|---|---|
| `/login?ReturnUrl=` | 应用发起登录，身份服务的账号 Cookie 挑战把授权请求放进 `ReturnUrl` | 使用密码、邮箱或短信验证码、微信小程序扫码登录。身份服务回的三种结果在同一页里换视图，地址不变：直接回到授权请求；选择工作空间；先设新密码（改完可能还要选择） |
| `/login/select-tenant?return_url=` | 应用里切换工作空间（授权请求带 `prompt=select_account`） | 先换一张选择票据，列出可选的工作空间；选了以后回到授权请求。账号 Cookie 失效时换到登录页，登录完回到同一个授权请求。「取消」直接回去，会话不变 |
| `/login/connector/{connectorId}?flow=` | 单点登录的上游回调由身份服务处理完以后 | 按流程的下一步推进：等待（隔 1.5 秒再读）、确认绑定（没验证过的先用这家企业的账号密码验证，再绑定到已验证账号，租户允许时可以新建账号）、完成（回到授权请求）、出错、要重新发起 |
| 别的路径，或者参数不合格 | — | 「登录入口无效」：不渲染表单，也不给跳转 |

**注册。** 身份服务在 `GET /api/identity/login-methods` 开启注册时，登录页显示「注册账号」。填写邮箱、用户名和密码后发送注册邮件，在六格输入框中输入或粘贴验证码，验证完成后返回原应用的登录流程。企业工作空间按该账号的授权显示。

**其他登录方式。** 账号密码页签继续接受已有账号。手机号页签使用短信验证码，底部的邮箱入口使用邮件验证码。验证码的有效期和可重新发送的时间取自服务端。点击微信入口可获取当前登录请求的小程序码，用户在微信确认后，浏览器继续现有会话流程。未开通的渠道会说明原因。企业单点登录继续按租户代码查找身份源；租户开通申请及进度由单独的开通申请组件提供。

## 页面守的规矩

照身份服务的要求和 Kun 的认证页规格（草案）：

- **调接口。** 账号接口在同源的 `/api/identity/*`。每个 POST 前先 `GET /api/identity/csrf` 取防伪令牌，请求头的名字取响应里给的；请求体是 JSON，只放接口规定的字段；`fetch` 用同源凭据、不跟随重定向、不缓存。接口的封装在 `src/lib/api.ts`，类型是照身份服务的说明手写的，账号接口进了 Kun 的公开契约以后改从契约生成。
- **票据只在内存里。** 选择工作空间和强制改密用的一次性票据装在 `LoginTicket` 里，序列化和打印都只出现 `[ticket]`，不进本机存储、Cookie 和地址。页面不碰令牌：账号 Cookie 由身份服务写、HttpOnly。
- **只跳校验过的地址。** 顶层跳转只有 `src/lib/navigation.ts` 一个出口，类型上只收校验函数给出的地址（`src/lib/entry.ts`）：
  - `ReturnUrl`、`return_url` 要恰好一个，同源、路径是 `/connect/authorize`，带恰好一个合法的 `client_id`，不带片段、账号口令和令牌参数；
  - 单点登录的上游地址要是 http 或 https 的绝对地址，不带账号口令和令牌参数；
  - 落点完成时流程给的回去的地址，再按授权请求校验一次。
- **错误按错误码出文案。** 不用服务端回的说明（它跟着服务进程的语言走）。账号不存在和密码错是同一个错误码，页面也只说同一句，不说还剩几次；锁定和限流读 `Retry-After`，说要等几秒、几分钟；密码策略按身份服务给的规则说。映射在 `src/lib/errors.ts`。
- **两种语言。** 简体中文与英文，跟浏览器的首选语言，可以手动换；换过的语言记在本机存储里，只存这一项。产品名只用「匠心工业智能体平台」，英文用 Jiangxin；品牌栏上的定位句照仓库 README 开头那一句，一个字不改（单测核对）。
- **安全头。** 构建产物的 `index.html` 带一条 meta CSP，只放行同源的脚本、样式、图片、字体与请求；没有内联脚本和内联样式。身份服务自己另加 `frame-ancestors 'none'`。

## 目录

| 路径 | 内容 |
|---|---|
| `src/host.tsx` | 认证页 Cordis 宿主装配：构建期静态安装 `auth-password`、`auth-code`、`auth-wechat`、`auth-sso` 四个渠道插件（不允许运行时加载外部来源） |
| `src/pages/` | 认证流程内核页面：首次初始化、登录（工作空间选择与强制改密状态机）、切换工作空间、单点登录落点、入口无效 |
| `src/components/` | 品牌栏、渠道宿主容器 `login-methods.tsx`（消费 `jx.auth.channels`）、选择工作空间、设新密码、开通申请链接、提示 |
| `src/lib/` | 入口参数与地址的校验、接口封装（`LoginTicket` 只留在内核）、错误码到文案、跳转出口 |
| `src/i18n/` | 文案与语言切换 |
| `../scripts/` | 构建后核对产物（`verify-auth-dist.mjs`）与 CSP 定义（`csp.ts`） |
| `tests/` | 单测（Vitest + jsdom） |
| `e2e/` | 浏览器流程与截图（Playwright），对着 Kun 的联调环境跑 |
| `NOTICE.md` | 打进构建产物的第三方代码与各自的许可；logo 图片不在代码许可之内 |

四个登录渠道插件分别位于 `plugins/auth-password`、`plugins/auth-code`、`plugins/auth-wechat`（附 `miniprogram/`）与 `plugins/auth-sso`。界面控件统一采用 [`@deepseek-ai/dsh-client-ui-primitives`](../../../packages/platform/README.md) 与 [`@jx/ui-kit`](../../../packages/ui-kit/README.md)，主题由 `@jx/platform/theme.css`（DSH 主题叠加 `@jx/brand-theme` 静态配色表，构建期生成，零运行时样式注入）提供。桌面品牌面板采用工业机械臂插画（WebP 约 120 KiB），logo 取 [`brand/source/`](../../../brand/README.md) 的原图，构建时落成 `assets/` 下带哈希的文件。

## 装、检查、构建

认证页是 `@jx/console` 的第二个入口，共享仓库根目录的 pnpm 工作区。从仓库根目录运行以下命令：

```bash
pnpm install --frozen-lockfile
pnpm --filter @jx/console check
```

单独构建认证页并核对产物：

```bash
pnpm --filter @jx/console build:auth
```

`build:auth` 的产物输出在 `apps/console/dist/auth/`（不入库）：根上是 `index.html`，别的文件都在 `assets/` 下，引用都以 `/login/` 为基路径。构建完 `apps/console/scripts/verify-auth-dist.mjs` 核对一遍：meta CSP 在、在所有脚本和样式之前；没有内联脚本、内联样式和 `style` 属性；没有 source map 和 `data:` 图片；产物里没有已归档前端框架的包（`@cavailab/qian-*`），没有本机路径与回环地址，也没有管理端接口或插件代码（`/api/model-gateway/`、`/api/integrations/`）。有一条不满足就失败。

CI 的 `frontend` 工作流在仓库根对 `packages/`、`plugins/` 与 `apps/console/` 跑全量类型检查、单测与构建。

浏览器渠道回归可单独运行。用例在真实浏览器中加载生产构建 `dist/auth/` 及其 CSP，通过测试响应验证注册、短信后选择工作空间、深色微信扫码、零 CSP 违规与 axe 无障碍扫描：

```bash
pnpm --filter @jx/console exec playwright install chromium
pnpm --filter @jx/console e2e:channels
```

## 本机预览

```bash
pnpm --filter @jx/console dev:auth
```

开发服务器在 `http://127.0.0.1:5179/login/`，把 `/api/identity`、`/api/signup`、`/connect`、`/.well-known` 代理到本机的身份服务（缺省 `http://127.0.0.1:5090`，用 `JX_AUTH_DEV_API` 改，只许回环地址；端口用 `JX_AUTH_DEV_PORT` 改）。没有身份服务时只能看「入口无效」这一类不调接口的页面。要走完整的登录，用下一节的办法交给身份服务托管。

## 交给 Kun 的身份服务托管

身份服务有一个配置项指向认证页的构建产物目录，在 `/login` 下托管，见 Kun [身份服务的说明](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Identity.Server/README.md)。在 Kun 的本机联调环境里这样换成这份产物（Kun 一侧怎么装、要哪些工具，见 Kun 仓库里 `scripts/dev-shell.sh` 的说明）：

1. 在仓库根目录执行 `pnpm --filter @jx/console build:auth`。
2. 把 `apps/console/dist/auth/` 里的内容放进 Kun 检出里联调宿主托管的目录 `packages/qian-identity-ui/dist/`，整个替换。
3. 在 Kun 的检出里设 `QIAN_DEV_SHELL_SKIP_UI_BUILD=1` 再起联调环境（`scripts/dev-shell.sh up`），它就不重建 Kun 自己的那一套。
4. 浏览器打开网关的地址（缺省 `https://localhost:5443/`，自签名证书），会跳到身份服务域名下的新登录页。

联调宿主现在把托管目录写死在 Kun 的那个路径，所以第 2 步要放进去；Kun 一侧以后有没有可配的目录，要 Kun 那边定。

## 验收

### 自己的浏览器流程

先照上一节起好 Kun 的联调环境，再在这里跑：

```bash
JX_AUTH_E2E_KUN_ROOT=<Kun 的检出目录> pnpm e2e
```

| 环境变量 | 是什么 |
|---|---|
| `JX_AUTH_E2E_KUN_ROOT` | Kun 的检出目录，必填。种子账号和上游 Dex 的用户在运行时从那里读，口令不抄进本仓库 |
| `JX_AUTH_E2E_RP` | 依赖方（网关）的地址，缺省 `https://localhost:5443` |
| `JX_AUTH_E2E_IDENTITY` | 身份服务的地址，缺省 `http://127.0.0.1:5090` |
| `JX_AUTH_E2E_SHOTS` | 截图的输出目录，只有 `pnpm shots` 用，缺省 `test-results/shots` |

`pnpm e2e`（`flows` 一组）走这些：

- 主流程：网关没有会话，跳到登录页；账号密码登录；属于几家企业时同一页换成选择；回到网关，看得到当前的人与企业；网关里切换租户，经 `/login/select-tenant` 选另一家；退出以后再登录。
- 强制改密：运营经网关重置一家企业管理员的密码，用临时密码登录，先设新密码（两次不一致、太短的分别怎么说），再回到网关；改完没有可进的企业时回到登录视图说明原因。
- 错误：账号不存在和密码错是同一句；连续输错到阈值以后锁定，说要等多久。
- 无效入口：没有授权请求、跨源、不是授权端点、带令牌参数、选择页没有 `return_url`、不认识的路径。
- 单点登录：没填租户代码时只提示；填了以后到上游 Dex，回到落点确认绑定，再回到网关；再走一遍直接进入。落点没有 `flow`、流程不存在时的说明。
- 键盘：登录页（展开单点登录）和选择工作空间上，Tab 到的每个控件都有 2px 的焦点框。
- 英文：跟浏览器语言走；换回中文时已显示的错误跟着换，本机存储里只有语言一项。

每条用例都核对：零 CSP 违规；走过的页面用 axe 扫，零 serious、零 critical；票据不进存储、Cookie、地址和任何请求地址；存储、地址和两个源的 JSON 响应体里没有令牌样的串；每个 POST 前都新取了防伪令牌，请求体只有规定的字段。

同一个联调环境里重跑时，单点登录的绑定已经有了，那一条会记一条说明、直接走「再走一遍」的分支。联调环境每次启动都从空库开始，要验确认绑定就重新起一次。

不录 trace 和视频（里面会有填进表单的口令），失败截图里口令框是掩码。填口令一律经 `e2e/secret.ts` 的 `fillSecret`：填失败时 Playwright 的报错会带着填进去的值，它先把报错里的口令换成 `***` 再抛。

### 截图

```bash
JX_AUTH_E2E_KUN_ROOT=<Kun 的检出目录> JX_AUTH_E2E_SHOTS=<输出目录> pnpm shots
```

各个状态在宽屏（1440）与 375 宽、浅色与深色下各截一张，中文全套（入口无效、登录、单点登录面板、账号或密码不正确、锁定、选择工作空间、设新密码、确认绑定、落点出错），英文有登录、账号或密码不正确、选择工作空间。文件名是 `页面_语言_宽度_配色.png`。截图前在同一配色下扫一次 axe。强制改密和确认绑定停在那一步不提交，所以能反复进同一个状态。截图不入库。

### Kun 现有的验收

Kun 的外壳验收（`pnpm shell:auth`）也走登录页、选择页和连接器落点，页面要过它。为此保留了它认的几处：`data-testid` 的 `identity-sso`、`identity-connectors`、`identity-connector-bind`、`identity-invalid-entry`；登录按钮「登录」、标题「欢迎登录匠心」「选择要进入的工作空间」及表单和入口文字「用户名、手机号或邮箱」「密码」「租户代码」「申请开通」「尚未绑定账号」「绑定到已验证账号」；选择页的卡片按钮的名字只是企业名。要改这些，Kun 那边的验收要一起改。

Kun 的验收脚本现在每次先重建 Kun 自己的认证页，还不能直接拿来验这份产物；要验，得在 Kun 那边加一个跳过重建的开关。
