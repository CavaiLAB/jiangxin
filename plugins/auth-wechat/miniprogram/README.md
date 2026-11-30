# 微信扫码登录确认页

电脑端在匠心认证页选择微信后，Kun 调用微信获取本小程序的专用码。用户用微信扫一扫，在手机上点击「授权手机号并登录」。服务端同时验证小程序登录凭证与手机号动态令牌，按匠心账号中已验证的手机号匹配身份。电脑端继续原有的租户选择、改密或登录流程。单纯打开小程序或取消授权都不会登录。

## 配置小程序

仅看原生确认页时，在本目录执行 `node prepare.mjs --preview`，再用微信开发者工具导入生成的 `dist/`。这个游客项目可直接编译查看，预览时不请求微信凭证或身份服务。

需要具有「手机号快速验证」权限的小程序。微信公众平台「开发管理 → 开发设置 → 服务器域名」的 request 合法域名中要有部署的身份服务 HTTPS 域名。在用户隐私保护指引中声明手机号的用途是匹配企业账号并登录。AppSecret 只交给身份服务。

在本目录运行以下命令。JX_WECHAT_APP_ID 和 JX_IDENTITY_ORIGIN 分别由部署环境设置为该小程序的 AppID 和身份服务的 HTTPS 源站。源码及生成物均不需要 AppSecret。

```sh
node prepare.mjs
```

用微信开发者工具导入生成的 `dist/`。确认页路径为 `pages/confirm/index`。正式环境使用默认的 `EnvironmentVersion=release`，二维码指向已发布的页面。在测试身份服务把 `Identity:Channels:Wechat:EnvironmentVersion` 设为 `trial`，有体验权限的微信号可扫码验证体验版；开发版对应 `develop`。

## 身份服务

平台身份服务启用 Redis 后，设置 `Identity:Channels:Wechat:Enabled`、`Identity:Channels:Wechat:AppId`、`Identity:Channels:Wechat:AppSecretFile`，最后一项填服务可读的凭据文件绝对路径。多个实例共用身份服务的 Redis 配置。服务端需能出站访问 `api.weixin.qq.com`。微信有效授权只匹配已验证的手机号；邮箱注册后若尚未关联已验证手机号，可先用邮箱登录。

验收时在电脑端获取小程序码，用真机微信扫码并确认手机号。电脑应显示应有工作空间或进入已授权的应用。另一个浏览器不能领取该登录，消费后或五分钟后再次轮询时二维码显示已失效。
