# contracts：从 Kun 的契约生成的类型

匠心调 Kun 的接口时，类型从 Kun 发布的契约生成，不照说明手写。Kun 改了接口、这边重新同步契约以后，对不上的地方在类型检查时报错。契约本身在 Kun 的仓库里维护；这里放按 Kun 的某个标签收进来的原件、从原件生成的类型，以及同步、生成与核对的脚本。这个目录是根 pnpm 工作区里的一个包，叫 `@jx/contracts`。

契约取自 Kun 的哪个版本，看 [`kun/source.json`](kun/source.json)，也写在[版本矩阵](../docs/17-versions.md)里。

## 目录

| 路径 | 是什么 |
|---|---|
| `kun/source.json` | 来源记录：契约取自 Kun 的哪个标签、哪个提交，每份原件在 Kun 仓库里的路径与 git 对象号。只由同步命令写，不要手改 |
| `kun/vendor/` | 收进来的原件，保持它在 Kun 仓库里的路径，逐字节不改 |
| `kun/generated/` | 生成的类型，一份 OpenAPI 契约一个文件，文件头写着来源与生成器的版本。不要手改 |
| `src/type-assert.ts` | 编译期断言用的类型工具，见下面「让手写的类型对得上契约」 |
| `scripts/kun-contracts.mjs` | 同步、生成与核对 |

现在收了两份原件：

| Kun 的契约 | 生成到 | 谁在用 |
|---|---|---|
| `contracts/identity/v1/login-channels.openapi.json`，个人注册与登录渠道 | `kun/generated/identity/v1/login-channels.ts`，导入路径 `@jx/contracts/kun/identity/v1/login-channels` | 认证页：[`api.ts`](../apps/console/auth/src/lib/api.ts) 组请求体时对着它，[`kun-contract.ts`](../apps/console/auth/src/lib/kun-contract.ts) 核对页面和渠道插件用的类型 |
| `contracts/v0/error-detail.schema.json`，结构化错误 | 并进上一份的 `components.schemas.ErrorDetail` | 同上，出错时读的字段 |

## 生成器

`openapi-typescript` `7.13.0`，和 Kun 自己生成前端类型用的是同一版，选项都用默认值。它只认 TypeScript 5，所以这个包另装一份 `typescript` `5.9.3` 给它用；别的包照旧用工作区的 TypeScript 6，生成的类型也在那里做类型检查。两个都是开发依赖，钉死版本。

生成前只有一步加工：契约里按 `$id` 引用的 JSON Schema 并进 `components.schemas`，以它的 `title` 为名，它的 `$defs` 各项改名为「title.名字」（比如 `ErrorDetail.Code`），引用跟着改。Kun 的 `$id` 是 `https://kun.dev/contracts/…` 这样的标识符，不是要去打开的地址；这样加工以后生成器不去网上取，也不会把 `$defs` 当成属性写进类型。加工只在内存里做，原件不动。

## 命令

在仓库根运行，三条都不联网：

| 命令 | 做什么 |
|---|---|
| `pnpm --filter @jx/contracts sync:kun --kun <Kun 的检出目录> --tag <标签>` | 从本机的 Kun 检出读取标签对应的契约及其 `$id` 引用的 Schema，写进 `kun/vendor/`，更新 `kun/source.json`，再重新生成。发布前从 Kun 主干同步时使用 `--commit <完整提交 SHA>`。也可用环境变量 `KUN_CHECKOUT` 指定检出目录。同步只读取该检出。 |
| `pnpm --filter @jx/contracts generate` | 只从 `kun/vendor/` 重新生成 `kun/generated/` |
| `pnpm --filter @jx/contracts test` | 核对：原件和来源记录里的 git 对象一致；重新生成的结果和提交的生成物逐字相同；两个目录里没有多余的文件。根上的 `pnpm run test`、`pnpm run check` 和 CI 的 `contracts` 工作流都跑它 |

只收 Kun 仓库根 `contracts/` 下的 OpenAPI 契约。要多收一份，同步时加 `--add contracts/<路径>.openapi.json`；不再要的，从 `kun/source.json` 里删掉那一项再同步一次。

## 重新同步

1. 在本机的 Kun 检出里取到要用的标签，发布标签优先。
2. 跑上面的同步命令。
从主干的确定提交同步时使用 --commit 及完整提交号。更新版本矩阵中 Kun 契约的来源记录：仓库根的 [`versions.json`](../versions.json)，和 [`docs/17-versions.md`](../docs/17-versions.md) 里的两张表。
4. 在仓库根跑 `pnpm run check`。类型检查报错的地方，按下一节处理。

## 让手写的类型对得上契约

在契约里的接口，手写的地方用两种只在编译期起作用的写法对着生成的类型，都不改运行时的代码：

- **组请求体的地方**写 `{ … } satisfies PostJsonBody<paths, '/路径'>`。多了、少了、写错了字段，那一行报错；契约里这个路径没有 POST 时也报错。
- **页面和插件用的类型**多半是 camelCase，解析时还改过名，放在一个只有类型的文件里核对：两个方向各写一条 `AssignableTo`，两条都过才算对上；枚举与状态值用 `Expect<Equal<…>>`，多一个、少一个都报错。认证页的是 [`apps/console/auth/src/lib/kun-contract.ts`](../apps/console/auth/src/lib/kun-contract.ts)。

同步以后报了错，先看契约改了什么。Kun 改得对、页面要跟着改的，改页面的代码与手写的类型，连同单测，不在断言里放宽去凑。看不准哪边对的，不改，把差别列出来等人定。

## 匠心调了 Kun 的哪些接口

| 调用方 | 接口 | 在 Kun 的公开契约里吗 |
|---|---|---|
| 认证页 | `GET /api/identity/login-methods`；`POST /api/identity/codes`、`/codes/login`、`/register/verify`、`/wechat/start`、`/wechat/status` | 在，`contracts/identity/v1/login-channels.openapi.json`；出错时的错误体是 `contracts/v0/error-detail.schema.json` |
| 微信确认小程序 | `POST /api/identity/wechat/confirm` | 在，同上。小程序是 JavaScript，没有类型检查 |
| 认证页 | `GET /api/identity/csrf`；`GET`、`POST /api/identity/setup`；`POST /api/identity/login`、`/login/select`、`/login/password`、`/session/switch`；`GET /api/identity/connectors`、`POST /api/identity/connectors/{id}/begin`；`GET /api/identity/connector-flows/{flow}`、`POST …/signin`、`POST …/bind`；`GET`、`POST /connect/consent` | 不在。说明在 Kun 身份服务的 README 里 |
| 认证页 | `GET /api/signup/session`，只看状态码 | 不在仓库根的 `contracts/`；Kun 开通申请组件自己的接口描述里有 |
| 管理端 | `GET /auth/session`、`GET /auth/csrf`、`POST /auth/logout`：网关上的登录会话 | 不在 |
| 管理端 | `/api/model-gateway/` 下的上游、模型、供应商目录、试调、同步与批量修改 | 不在 |
| 管理端 | `/api/integrations/` 下的连接、模板与场景路由 | 不在 |
| 桌面端 | OpenID Connect 的发现文档、授权、换令牌与续期、吊销 | 不在 Kun 的 OpenAPI 契约里。这些是标准协议的端点，地址从发现文档里读 |
| 桌面端 | `GET /api/capabilities/shell`，带访问令牌 | 不在。Kun 的 `contracts/v0/capability-catalog.schema.json` 描述的是 `GET /api/capabilities` |
| 工作区服务（C#） | `GET /api/models/available`、`GET /api/models/v1/models`、`POST /api/models/v1/chat/completions` | 不在 |

不在公开契约里的接口，这里不手写类型文件。它们进了 Kun 的公开契约以后，用 `--add` 收进来，手写的类型照上一节对上。
