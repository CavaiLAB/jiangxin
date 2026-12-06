# design：界面设计 HTML 样张

这里放匠心界面的纯标准静态 HTML + CSS 设计样张，只供人和编码代理在后续前端实现与评审时直接对照 DOM 结构、间距、圆角、字号、阴影和语义色值；不参与任何构建，也不进发行目录或客户端安装包。

文字说明、哪些条目「已定」、哪些仍是「提议」以及开工次序，以 [docs/16-design.md](../docs/16-design.md) 与 [docs/22-client-design.md](../docs/22-client-design.md) 为准。样张里的企业、人名与业务数据均为编造的示意数据。

## 目录内容

| 子目录 / 文件 | 对应文档 | 内容 |
|---|---|---|
| [`client-shell/`](client-shell/index.html) | [客户端界面设计](../docs/22-client-design.md)第 2–8 节 | 客户端工作区整体外壳的 20 张静态 HTML 画板（`boards/*.html`）与画布布局元数据（`canvas.json`），涵盖新会话（浅/深色）、侧栏展开/折叠、账号菜单、右侧多标签区、会话信息、搜索、成果、日程、插件、设备台账、开发任务看板和设置三页 |
| [`desktop-login/specimen.html`](desktop-login/specimen.html) | [客户端界面设计](../docs/22-client-design.md)第 9 节 | 客户端欢迎页、系统浏览器登录卡片、其他登录方式与未配置渠道状态、选择工作空间、授权确认、登录成功返回页，以及客户端侧栏账号行 |
| [`color-spec/jiangxin-color-specimen.html`](color-spec/jiangxin-color-specimen.html) | [设计规范](../docs/16-design.md)第 3.1 节 | 匠心浅色/深色界面色板、主色切换（缺省蓝色与可选匠心红）、输入框与状态标签各态样式及 WCAG 2.2 AA 对比度现算表 |
| [`serve.mjs`](serve.mjs) | — | 只用 Node 自带模块的本机预览台脚本，提供单页精看、浅/深色切换与 20 页缩放画布 |

## 在本机查看

在仓库根运行：

```bash
node design/serve.mjs
```

浏览器打开 `http://127.0.0.1:8765/`（可用 `DESIGN_PORT` 改端口）。也可以直接用浏览器打开各子目录下的 `.html` 文件，或在仓库根起任意静态文件服务器查看。

## 前端开发怎么用

- 实现或修改客户端外壳、登录流程和插件页面时，除了核对文档里的文字规则，还应打开对应的 HTML 样张，按浏览器开发者工具读到的布局结构、尺寸、字号、圆角和颜色角色落地，不要只凭文档里的压缩截图目测估算。
- 写业务组件样式时，颜色仍按 [设计规范](../docs/16-design.md)第 3.1 节引用的 `--dsw-*` 变量与 `@jx/brand-theme` 取值，不在组件代码里硬编码样张中的十六进制色值。

## 许可

- 本目录下的 HTML、CSS 与预览脚本按仓库根目录的 [LICENSE](../LICENSE)（MIT）授权。
- 样张引用的匠心吉祥物与标志图（来自 [`brand/source/`](../brand/source) 与 [`plugins/brand-theme/`](../plugins/brand-theme)）**不在 MIT 许可之内**，照[品牌说明](../brand/README.md)单独授权。
