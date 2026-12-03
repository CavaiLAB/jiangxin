# 本机假授权服务器

本机测试用的 OAuth 授权服务器，只用 Node 自带模块，只绑回环地址，用户和数据都是假的。

为什么要有：连接器的登录要做成「平台替用户走一次授权、令牌由平台代持」，令牌只放在平台里，连接器的请求由平台代发，DSH 不直接碰授权。要验证的是平台这个 OAuth 客户端和受保护的 MCP 服务之间的事，自动化验证不能依赖真的第三方授权服务器。本服务与使用 OAuth 的假连接器共同参与真实 Kun 和托管 DSH 的验收，覆盖允许、拒绝、刷新故障与上游撤销授权。运行方式见[托管连接器端到端验收](../dev-env/README.md#托管连接器端到端验收)。

客户端用预登记：管理员填一次客户端标识、密钥和回调地址。动态登记不做（MCP 现行的授权规范里已经废弃），也不认客户端元数据文档。

```bash
rand() { node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('base64url'))"; }
client_secret="$(rand)"
connector_secret="$(rand)"

MOCK_OAUTH_CLIENT_ID=jx-platform MOCK_OAUTH_CLIENT_SECRET="${client_secret}" \
  MOCK_OAUTH_REDIRECT_URIS=http://127.0.0.1:5173/oauth/callback \
  MOCK_OAUTH_RS_ID=mock-connector MOCK_OAUTH_RS_SECRET="${connector_secret}" \
  node tools/mock-oauth/server.mjs &

MOCK_CONNECTOR_AUTH=oauth MOCK_CONNECTOR_OAUTH_ISSUER=http://127.0.0.1:3194 \
  MOCK_CONNECTOR_OAUTH_CLIENT_ID=mock-connector MOCK_CONNECTOR_OAUTH_CLIENT_SECRET="${connector_secret}" \
  node tools/mock-connector/server.mjs
```

默认监听 `127.0.0.1:3194`。`curl http://127.0.0.1:3194/healthz` 返回 `{"ok":true,"service":"jiangxin-mock-oauth"}` 就是起来了。密钥都用随机值，不要用任何真实服务的密钥或账号。上面的回调地址只是例子，换成平台实际的回调地址。

## 接口

| 路径 | 作用 |
|---|---|
| `GET /.well-known/oauth-authorization-server` | 授权服务器元数据（RFC 8414） |
| `GET /authorize` | 授权端点：核客户端和回调地址，再核其余参数，都对就出授权页 |
| `POST /authorize` | 授权页的提交：允许或拒绝，回跳到客户端 |
| `POST /token` | 令牌端点：`authorization_code`、`refresh_token` |
| `POST /revoke` | 吊销（RFC 7009），只给登记的客户端 |
| `POST /introspect` | 内省（RFC 7662），只给登记的受保护资源 |
| `GET /healthz` | 健康检查 |
| `GET`、`POST /_mock/faults`，`POST /_mock/expire`，`POST /_mock/reset` | 故障注入，见下文 |

元数据里有 `issuer`、四个端点、`response_types_supported: ["code"]`、`response_modes_supported: ["query"]`、`grant_types_supported`、`code_challenge_methods_supported: ["S256"]`（只支持 S256）、令牌、吊销、内省三个端点的认证方式（`client_secret_basic`、`client_secret_post`）、`authorization_response_iss_parameter_supported: true`、`client_id_metadata_document_supported: false`；配置了 scope 时另有 `scopes_supported`。没有 `registration_endpoint`。

令牌和授权码都是随机的不透明字符串（不是 JWT），服务端只存 sha256 摘要。受保护资源经内省端点核令牌。

## 授权

授权请求要带：

- `response_type=code`、`client_id`。
- `redirect_uri`：每次都要带，和这个客户端登记的某一个逐字相同（回环地址也比端口）。
- `code_challenge` 和 `code_challenge_method=S256`：不带、用 `plain` 都不行。
- `resource`：一个，绝对地址，不带片段。配置了允许的 resource 时要在里面。
- `state`：可选，原样带回，不超过 1024 个字符。
- `scope`：可选。配置了 scope 时只能在里面。

客户端不认识、回调地址不对：停在错误页（400），不回跳。其余参数不对：回跳到回调地址，带 `error`、`error_description`、`state` 和 `iss`。都对就出授权页。

授权页没有脚本，是一个普通的表单：显示客户端的名字和标识、授权以后回到哪台主机、要访问的服务、权限范围，选一个假用户（第一个默认选中），点「允许」或「拒绝」。一个授权页只能提交一次，10 分钟内有效。允许：回跳带 `code`、`state`、`iss`；拒绝：回跳带 `error=access_denied`、`state`、`iss`，都是 303。

给无头浏览器用的选择器：

| 选择器 | 是什么 |
|---|---|
| `[data-mock-oauth-consent]` | 授权页的主体 |
| `[data-mock-oauth-user="alice"]` | 假用户的单选框，值是用户的标识 |
| `[data-mock-oauth-decision="allow"]`、`[data-mock-oauth-decision="deny"]` | 允许、拒绝两个按钮 |
| `[data-mock-oauth-redirect-host]` | 授权以后回到的主机 |
| `[data-mock-oauth-error]` | 错误页的主体，属性值是错误码 |

授权页带 `Content-Security-Policy`（不加载任何外部内容、不许被嵌进框里）、`Cache-Control: no-store` 和 `Referrer-Policy: no-referrer`。

## 令牌

客户端认证用 `client_secret_basic`（标识和密钥先按表单编码，RFC 6749 第 2.3.1 节）或 `client_secret_post`，只能用一种。认不出来回 401 和 `invalid_client`，带 `WWW-Authenticate: Basic`。所有客户端都要密钥，不支持公开客户端。

- `authorization_code`：带 `code`、`code_verifier`、`resource`（和授权时的逐字相同，不同回 `invalid_target`）；`redirect_uri` 可以不带，带了就要和授权时的逐字相同。授权码默认 120 秒有效，只能换一次：发给哪个客户端，那个客户端第一次拿来换就作废，换没换成都一样（比如校验串不对）；作废以后再拿来换算重放，这个授权码换来的令牌全部吊销。别的客户端拿来换只是被拒，不作废。
- `refresh_token`：带 `refresh_token`、`resource`（和授权时的逐字相同），`scope` 可选、只能收窄。每次刷新都换来新的访问令牌和新的刷新令牌，旧的刷新令牌作废；作废的再拿来用算重放，这一串授权（含新换的刷新令牌和访问令牌）全部吊销。刷新不吊销还没到期的旧访问令牌。

回应是 `access_token`、`token_type: "Bearer"`、`expires_in`（向上取整到秒，至少 1）、`refresh_token`，有权限范围时另有 `scope`；带 `Cache-Control: no-store`。访问令牌的受众就是授权时的 `resource`。默认时长：访问令牌 3600 秒，刷新令牌 86400 秒，授权码 120 秒，都可以调，可以写小数（测到期时用）。

## 吊销与内省

吊销：客户端认证，带 `token`，`token_type_hint` 可选。吊销访问令牌只作废它自己；吊销刷新令牌连带整串授权。不认识的令牌也回 200；别的客户端的令牌回 400 和 `invalid_grant`。

内省：用受保护资源登记的标识和密钥认证（Basic 或表单），带 `token`。有效的访问令牌回 `active: true`、`token_type`、`client_id`、`sub`（假用户的标识）、`aud`、`iss`、`iat`、`exp`、`jti`，有权限范围时另有 `scope`；别的（刷新令牌、授权码、过期的、吊销的、不认识的）一律只回 `{"active":false}`。受保护资源登记时写了自己的 `resource`，就只对受众是它的令牌回 `active: true`；不写时回全部有效的访问令牌，受众由受保护资源自己核（假连接器就是这样）。客户端不能内省。

## 故障注入

都不要认证（服务只在本机），请求体是 JSON，要带 `content-type: application/json`。

| 请求 | 作用 |
|---|---|
| `POST /_mock/faults`，`{"endpoint":"token","count":1,"status":503}` | 令牌端点（也可以是 `introspect`、`revoke`）接下来 `count` 次（1 到 100，默认 1）直接回 `status`（500、502、503、504，默认 503），带 `temporarily_unavailable` 和 `Retry-After: 1`。在认证之前就回，授权码和刷新令牌不会被用掉，重试能成 |
| `POST /_mock/faults`，`{"refresh":"unavailable","count":1}` | 接下来几次刷新回 503，刷新令牌照样有效 |
| `POST /_mock/faults`，`{"refresh":"invalid_grant","count":1}` | 接下来几次刷新像上游撤销了授权：这一串作废，回 400 和 `invalid_grant`，只能重新授权 |
| `POST /_mock/expire`，`{"fingerprint":"sha256:…"}` | 按指纹让一个访问令牌或刷新令牌现在就过期；没有这个指纹回 404 |
| `GET /_mock/faults` | 还剩哪些故障 |
| `POST /_mock/reset` | 清掉所有故障 |

指纹的写法和日志里一样：令牌的 sha256 取前 12 个十六进制字符，前面加 `sha256:`。

## 假用户

默认两个：`alice`（Alice）和 `bob`（Bob）。授权页上选哪个，令牌的主体（内省里的 `sub`）就是哪个，假连接器的 `whoami` 回的也是它。用 `MOCK_OAUTH_USERS=carol,dave` 或配置文件的 `users` 换掉。

## 配置

| 变量 | 默认 | 作用 |
|---|---|---|
| `MOCK_OAUTH_CLIENT_ID`、`MOCK_OAUTH_CLIENT_SECRET`、`MOCK_OAUTH_REDIRECT_URIS` | 不设 | 预登记一个客户端。回调地址可以写几个，逗号或空格隔开；要用 https，或者是回环地址上的 http，不带片段和用户信息 |
| `MOCK_OAUTH_CLIENT_NAME` | 客户端标识 | 授权页上显示的客户端名字 |
| `MOCK_OAUTH_RS_ID`、`MOCK_OAUTH_RS_SECRET` | 不设 | 登记一个来内省令牌的受保护资源 |
| `MOCK_OAUTH_RS_RESOURCE` | 不设 | 这个受保护资源自己的资源标识，写了就只对受众是它的令牌回 `active: true` |
| `MOCK_OAUTH_USERS` | `alice,bob` | 假用户的标识 |
| `MOCK_OAUTH_RESOURCES` | 不设（不限） | 允许的 `resource`，写了以后别的都回 `invalid_target` |
| `MOCK_OAUTH_SCOPES` | 不设（不限） | 支持的 scope，写了以后元数据里有 `scopes_supported`，别的都回 `invalid_scope` |
| `MOCK_OAUTH_ACCESS_TTL`、`MOCK_OAUTH_REFRESH_TTL`、`MOCK_OAUTH_CODE_TTL` | `3600`、`86400`、`120` | 访问令牌、刷新令牌、授权码的时长（秒，大于 0、不超过一年） |
| `MOCK_OAUTH_HOST` | `127.0.0.1` | 监听地址，只能是回环地址（`localhost`、`127.x.x.x`、`::1`），别的不启动 |
| `MOCK_OAUTH_PORT` | `3194` | 监听端口；`0` 表示挑一个空闲端口，实际地址打印在标准输出 |
| `MOCK_OAUTH_ISSUER` | `http://<监听地址>:<端口>` | 发行方，只能是源（协议、主机、端口），放在加了 TLS 的代理后面时用 |
| `MOCK_OAUTH_CONFIG` | 不设 | JSON 配置文件，见下文 |
| `MOCK_OAUTH_LOG` | `tools/mock-oauth/.dev/requests.jsonl` | 请求日志，见下文 |

要登记几个客户端或受保护资源时用配置文件，环境变量里的那一个加在后面；环境变量设成空串当没设。客户端和受保护资源的标识不能重名。

```json
{
  "clients": [
    { "id": "jx-platform", "secret": "<随机值>", "redirectUris": ["http://127.0.0.1:5173/oauth/callback"], "name": "匠心平台（本机）" }
  ],
  "resourceServers": [{ "id": "mock-connector", "secret": "<随机值>" }],
  "users": [{ "id": "alice", "name": "Alice" }, "bob"],
  "resources": ["http://127.0.0.1:3193/mcp"],
  "scopes": [],
  "accessTokenTtl": 3600, "refreshTokenTtl": 86400, "codeTtl": 120,
  "host": "127.0.0.1", "port": 3194
}
```

配置不合格（地址不是回环、回调地址或 resource 写法不对、标识重名、时长或端口不对）一律不启动，以 2 退出。

## 日志

每个请求一行 JSON：时间、方法、路径、状态码、客户端、错误码、主体、resource、故障注入、结果，以及授权码、校验串、访问令牌、刷新令牌、state 的指纹。授权码、校验串、令牌、客户端密钥的原文都不进日志。内部出错时回 500 和一句固定的话，细节只打在标准错误输出。

## 测试

```bash
node --test tools/mock-oauth/test/
```

- `grants.test.mjs`：授权码、轮换、重放、吊销、内省、提前失效、清理，用假时钟。
- `config.test.mjs`：回环地址、回调地址、resource、scope 的校验，环境变量和配置文件怎么合并，不合格的配置不启动。
- `authorization-server.test.mjs`：起真的 HTTP 服务（随机端口），核元数据、授权端点的各种错误（停在错误页还是带着错误回跳）、授权页、令牌端点的客户端认证、内省的认证、故障注入的接口、日志里没有原文，以及命令行入口。
- `flow.test.mjs`：和 OAuth 方式的假连接器（真进程）连起来，用 `minimal-client.mjs` 里的最小客户端（顶替以后的平台）走整条流程：从 401 发现授权服务器，允许、拒绝、回调地址不对、PKCE 不对、授权码重放、受众不对、到期后刷新、刷新令牌轮换与重放、吊销后内省无效、几种故障注入、不同的假用户，最后核两边的日志只有指纹、同一个令牌两边的指纹对得上。

## 照的规范

2026-12-02 读的版本：

- MCP 授权规范 2026-07-28 版（现行版）。
- OAuth 2.1：MCP 规范引用的 draft-ietf-oauth-v2-1 第 13 版。IETF 上已有更新的修订，没有逐条对照。
- RFC 8414（授权服务器元数据）、RFC 9728（受保护资源元数据）、RFC 8707（资源指示）、RFC 9207（授权响应里的发行方）、RFC 7009（吊销）、RFC 7662（内省）、RFC 7636（PKCE）。

假连接器 401 里的错误码另照 RFC 6750 的写法。

和规范的出入，以及规范留了余地、这里自己定的地方：

- 走 HTTP：规范要求授权服务器的端点用 HTTPS，RFC 8414 要求发行方是 https。这个服务只在本机，发行方是 `http://127.0.0.1:<端口>`；客户端要连它，得在测试里放宽这一条。
- 回调地址逐字相同，回环地址也比端口（OAuth 2.1 允许回环地址的端口不同）；授权请求每次都要带 `redirect_uri`（只登记一个时规范允许不带）。
- `resource` 在授权请求、换令牌和刷新时都必须带，只认一个（RFC 8707 允许多个、允许不带）；没带也回 `invalid_target`。刷新时的 `resource` 要和授权时一模一样，不支持取其中一部分。
- 授权码被它的客户端第一次拿来换就作废，换没换成都一样；重放吊销这个授权码换来的全部令牌（规范是应当）。
- 换令牌时 `redirect_uri` 带了才核（OAuth 2.1 的客户端不带，兼容 OAuth 2.0 的写法）。
- 机密客户端的刷新令牌也每次轮换（规范只要求公开客户端轮换或者绑定发送方），重放吊销整串授权。
- 内省只给登记的受保护资源，只回访问令牌；吊销别的客户端的令牌回 `invalid_grant`（RFC 7009 没有指定错误码）。
- `error_description` 写英文（规范要求是 ASCII），给人看的页面写中文。
- 不提供 OpenID Connect 的发现地址，不发 ID 令牌，不做动态登记，不认客户端元数据文档。

## 不做的

和 Kun、工作区服务、DSH 的对接，真的第三方授权服务器（比如 GitHub），动态登记，客户端元数据文档，都不在这里做。
