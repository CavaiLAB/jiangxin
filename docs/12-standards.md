# 遵循的标准

> 状态：已定（2026-11-27）。「代码要符合 ISO 等国际相关标准」已定；第 2 节的十个方面做标准对照和工程检查，先补密钥扫描、静态安全扫描、许可白名单、覆盖率阈值四项检查，产品负责人 2026-11-27 定了。以等保二级为建设目标并纳入国密要求，单独跟踪，见第 1 节。各方面怎么验证也定了，见第 1 节，第 3 节各方面照此写；第 3 节里另外写着「提议」的做法，还没有定。标准的编号、名称与版本，2026-11-26 在各标准组织自己的目录上核对过，见第 5 节。「现在做到哪一步」只写在仓库里核对过的事实。

## 1 这一篇说什么

产品负责人的原话是「代码要符合 ISO 等国际相关标准」。怎么做已定（2026-11-27）：

- 第 2 节的十个方面，做标准对照和工程检查：写明对着哪些标准、各用来做什么、现在做到哪一步、还缺什么、怎么验证。
- 这十个方面不去做认证。ISO/IEC 27001、ISO/IEC 42001 这一类管理体系标准，要求是提给一个组织的管理体系的；认证是组织层面的事，不在代码里。代码这边能做的，是把标准里和开发有关的内容落成做法与检查。
- 所以本文不下「符合某标准」这样的结论，只写对着什么、做了什么、还缺什么。
- 缺的检查先补四项：全仓库的密钥扫描、静态安全扫描、许可白名单、覆盖率阈值，见第 4 节。
- 怎么验证（已定）：能自动查的进 CI，即密钥扫描、静态安全扫描、许可白名单、覆盖率阈值、无障碍的自动检查、接口契约的快照；不能自动查的，每半年由整理者对照一次，结果报给产品负责人。
- 标准换版每半年核一次，见第 5 节。

等保二级和国密单独跟踪，不在这十个方面里（已定）：

- 以等保二级为建设目标，并纳入国密要求。
- 系统边界、哪些场景使用国密、怎么验收，列入安全设计。平台自带的密钥库，加密算法做成可选国密（SM4）（已定），见[总体架构](04-architecture.md)第 6 节；密评要用通过检测的密码模块，用哪一种，到密评时再定（延期）。Kun 一侧的安全设计在需求文档第 13 章，国内的合规要求在它的第 13.12 节。
- 对外的材料按实际的测评进度表述。

范围是匠心与 Kun 两个仓库的代码和发布物。个人信息保护等别的国内合规要求，不在本文里。

## 2 对照表

| 方面 | 对着的标准 | 用来做什么 |
|---|---|---|
| 软件质量 | ISO/IEC 25010:2023 | 质量要求的分类。评审和写文档时当清单用 |
| 代码质量的自动度量 | ISO/IEC 5055:2021 | 用静态分析在源码里检出并计数违反良好架构与编码实践的地方，当代码质量的度量 |
| 过程与测试 | ISO/IEC/IEEE 12207:2026；ISO/IEC/IEEE 29119 的第 1 至 4 部分 | 开发过程怎么分、测试文档怎么写的参照 |
| 安全开发 | ISO/IEC 27001:2022 与 ISO/IEC 27002:2022 里和安全开发有关的控制项；ISO/IEC 27034；工业场景另加 IEC 62443-4-1:2018、IEC 62443-4-2:2019 | 安全开发的流程；组件的安全要求 |
| 物料清单与许可 | ISO/IEC 5962:2021（SPDX）；ISO/IEC 5230:2020（OpenChain） | 物料清单的格式；开源许可怎么管 |
| AI | ISO/IEC 42001:2023；ISO/IEC 23894:2023；ISO/IEC 22989:2022 | AI 的管理、风险、术语 |
| 工业 | IEC 62264（即 ISA-95）；ISO 22400；IEC 62541（OPC UA）；IEC 61512 | 企业系统与控制系统之间的数据模型；制造运行的指标；设备接入；批控制 |
| 数据的写法 | ISO 8601-1:2019；ISO 3166-1:2020；ISO 4217:2015；ISO 639:2023 | 接口与存储里日期时间、国家、货币、语言怎么写 |
| 界面 | ISO/IEC 40500:2025（即 WCAG 2.2）；ISO 9241 的几个部分 | 无障碍；易用 |
| 身份与访问 | ISO/IEC 24760；ISO/IEC 29146:2024；OAuth 2.0、OpenID Connect、SCIM | 身份管理与访问管理的概念和框架；登录与目录同步的协议 |

## 3 每一方面现在做到哪一步

这一节只写仓库里核对过的事实。每一方面都还没有逐条对着标准的条文核过；「已有」写的是和它有关、现在在跑的检查与做法。Kun 的检查在 CI 里，PR 的必需检查是「CI 汇总」。匠心的 CI 构建文档站，对前端工作区（管理端与认证页、共享库、插件、示例）跑类型检查、单测、覆盖率阈值与构建，改到 Web 端、工作区服务或发行目录时构建工作区服务与托管实例的镜像并冒烟，改到收进来的 Kun 契约或版本矩阵记着的版本时核对契约的类型与版本矩阵；桌面壳的单测，发行目录跟着 DSH 版本走的地方、合成配置与设置锁定的基线，入库插件包产物与源码的核对，外联检查，shell 脚本的变量写法，全仓库的密钥扫描与静态安全扫描，也都在 CI 里。还在本机跑的几项，命令列在匠心的 [AGENTS.md](https://github.com/CavaiLAB/jiangxin/blob/main/AGENTS.md) 里。各工作流见[协作约定](14-governance.md)第 6 节。

### 3.1 软件质量

- **已有。** 没有按这份标准做过分类。质量要求和门禁清单写在 Kun 需求文档的[第 14 章](https://github.com/CavaiLAB/kun/blob/main/docs/prd/14-quality.md)，那里按测试层次和门禁来组织，不按质量特性。
- **还缺。** 把质量要求按标准的质量特性对一遍，定下评审时用的清单。
- **怎么验证。** 能自动查的进 CI，其余每半年由整理者对照一次，结果报给产品负责人（已定）。质量特性的清单定了以后，评审记录里逐项有结论（提议）。

### 3.2 代码质量的自动度量

- **已有，Kun。** 警告即错误、代码分析的推荐规则、构建时强制代码风格，见 [Directory.Build.props](https://github.com/CavaiLAB/kun/blob/main/Directory.Build.props)。公共 API 清单、包的档位声明、禁用符号、平台自己的分析器，见 [Directory.Build.targets](https://github.com/CavaiLAB/kun/blob/main/Directory.Build.targets)。格式核对与依赖方向检查在 [ci.yml](https://github.com/CavaiLAB/kun/blob/main/.github/workflows/ci.yml) 里。界面包有代码规则、类型检查、单元测试、依赖边界、循环依赖几道门禁，见 [qian-ui.yml](https://github.com/CavaiLAB/kun/blob/main/.github/workflows/qian-ui.yml)。
- **已有，匠心。** 各包的类型检查与单测；shell 脚本的变量写法检查，见 [tools/check-shell-vars.mjs](https://github.com/CavaiLAB/jiangxin/blob/main/tools/check-shell-vars.mjs)。前端工作区的类型检查、单测与构建在 CI 里（`frontend` 工作流），契约类型与版本矩阵的核对也在 CI 里（`contracts` 工作流）；shell 变量写法的检查每个 PR 都跑（`checks` 工作流），桌面壳的单测在 `desktop` 工作流里。
- **还缺。** 静态分析的规则没有对着这份标准归类，也没有按它出度量。匠心还在本机跑的检查（桌面壳的冒烟与自检、Web 端放在反向代理后面的验证、插件开发脚本在两种语言环境下的起停、认证页对着 Kun 的浏览器流程、补丁对上游源码的检查、品牌回归的基线对比）要接进 CI（已定）。
- **怎么验证。** Kun 看 PR 上的「CI 汇总」。匠心看 PR 上 `frontend`、`docs-site`、`workspace`、`contracts`、`desktop`、`distribution`、`vendor`、`egress`、`licenses`、`checks`、`codeql` 这些工作流的结果，其余在本机照 AGENTS.md 里的命令跑一遍。

### 3.3 过程与测试

- **已有，过程。** 两个仓库的改动都走分支和 PR，见[协作约定](14-governance.md)。两个仓库各有任务文件与看板，见 Kun 的 [pm/](https://github.com/CavaiLAB/kun/blob/main/pm/README.md) 与匠心的 [pm/](https://github.com/CavaiLAB/jiangxin/blob/main/pm/README.md)；匠心的任务文件在 PR 上由 `pm` 工作流校验。
- **已有，Kun 的测试。** 单元测试；集成测试，用容器起真实的依赖；运行时语义的一致性测试，见 [tck/runtime](https://github.com/CavaiLAB/kun/blob/main/tck/runtime/README.md)；冻结契约的正例与反例，见 [contracts/v0](https://github.com/CavaiLAB/kun/blob/main/contracts/v0/README.md)；NativeAOT 的发布与冒烟。覆盖率每次收集并上传。
- **已有，匠心的测试。** 各包的单测、桌面壳的单测、发行目录的启动前检查；认证页的单测，和它对着 Kun 本机联调环境跑的浏览器流程。前端工作区与桌面壳的单测、发行目录的启动前检查在 CI 里，各包单测都有覆盖率阈值；认证页的浏览器流程要 Kun 的本机联调环境，在本机跑。
- **还缺。** Kun 的覆盖率没有设阈值，先补（已定）。测试文档没有照 ISO/IEC/IEEE 29119-3 的结构整理过。匠心还在本机跑的测试（桌面壳的冒烟与自检、认证页的浏览器流程）要接进 CI（已定）。
- **怎么验证。** Kun 的测试结果、覆盖率与证据随每次 CI 运行上传。

### 3.4 安全开发

- **已有，Kun。**
  - 依赖的漏洞审计：直接依赖和传递依赖都查，命中就让还原失败，见 [Directory.Build.props](https://github.com/CavaiLAB/kun/blob/main/Directory.Build.props)。
  - profile 生效配置里的明文密钥扫描，在 [ci.yml](https://github.com/CavaiLAB/kun/blob/main/.github/workflows/ci.yml) 的「构建与门禁」作业里。
  - 镜像的门禁：物料清单、漏洞扫描、签名与验签、配置漂移、非 root 与只读根文件系统。现在在 CI 里对自检镜像跑通，产品镜像还没有接进来，见 [deploy/images](https://github.com/CavaiLAB/kun/blob/main/deploy/images/README.md)。
  - 发版要审批，用可信发布换短期凭据，见 [release.yml](https://github.com/CavaiLAB/kun/blob/main/.github/workflows/release.yml)。
  - 权限、令牌、审计、密钥的设计，写在需求文档第 13 章。
- **已有，匠心。** 外联检查：在不通外网的容器网络里，看实例想连哪些地址，见 [tests/egress](https://github.com/CavaiLAB/jiangxin/blob/main/tests/egress/README.md)。发行目录的启动前检查与设置锁定验证，见[发行目录的说明](https://github.com/CavaiLAB/jiangxin/blob/main/distribution/README.md)。这几项都进了 CI：外联检查在 `egress` 工作流里和入库的基线比，启动前检查与设置锁定验证在 `distribution` 工作流里。另有每个 PR 的全仓库密钥扫描（gitleaks，`checks` 工作流）与静态安全扫描（CodeQL，`codeql` 工作流）。仓库还开了 GitHub 的密钥扫描与推送保护，和 CI 里扫全部历史的 gitleaks 互补：推送时认得出的密钥直接被拦下，已经进了仓库的由密钥扫描报出来。安全问题怎么私下报告，写在仓库根的 [SECURITY.md](https://github.com/CavaiLAB/jiangxin/blob/main/SECURITY.md) 里：经 GitHub 的私下报告漏洞提交，Kun 的问题指到 Kun 的仓库。
- **还缺。** Kun 的全仓库密钥扫描与静态安全扫描，先补（已定）。依赖的自动更新。匠心的依赖没有漏洞审计。
- **单独跟踪。** 等保二级与国密，见第 1 节。
- **怎么验证。** 已有的几项看 CI 的结果和镜像自检上传的证据。提议：缺的检查补上以后，各自成为 PR 的必需检查。

### 3.5 物料清单与许可

- **已有，Kun。** 镜像的物料清单用 SPDX 的 JSON 格式生成，签名时一起附上证明，现在只在自检镜像上，见 [scripts/images.py](https://github.com/CavaiLAB/kun/blob/main/scripts/images.py)。.NET 包、命令行与前端包的许可是 MIT，见[协作约定](14-governance.md)。
- **已有，匠心。** 匠心自有的代码用 MIT 许可，全文在仓库根目录的 [LICENSE](https://github.com/CavaiLAB/jiangxin/blob/main/LICENSE)；第三方组件保留各自的许可和版权声明（已定），见[协作约定](14-governance.md)第 8 节。打进插件包的第三方代码与各自的许可，列在界面包的 [NOTICE.md](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/NOTICE.md) 和品牌包的 [NOTICE.md](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/brand-theme/NOTICE.md) 里。依赖的许可白名单：根 pnpm 工作区、`distribution/`、`apps/desktop/` 三棵依赖树里进产品的第三方包，许可要在白名单里或在哪一族例外里，开发用的包只提示，见第 4 节和 [tools/license-allowlist.json](https://github.com/CavaiLAB/jiangxin/blob/main/tools/license-allowlist.json)，CI 的 `licenses` 工作流在依赖有变动时跑。
- **还缺。** 工作区服务（`services/workspace/`）的 NuGet 依赖没有查许可。沙箱桌面镜像里随系统包管理器和 Python 装进去的软件、浏览器，也不在许可白名单的检查里。匠心的发布物没有物料清单。插件样板的构建产物里打进了界面包用到的第三方代码，样板却没有自己的 `NOTICE.md`。桌面端的安装包里带了 DSH、Electron、Chromium 的许可，没有带匠心自己的 `LICENSE`。生成的物料清单是 SPDX 的哪一版，没有核对；ISO/IEC 5962:2021 写的是 SPDX 2.2.1。
- **怎么验证。** 镜像自检把物料清单、扫描报告、验签结果上传成证据。匠心依赖的许可看 `licenses` 工作流的结果。

### 3.6 AI

- **已有。** 审计：Kun 的审计记录与业务写入在同一个事务里，串成哈希链，事后可以核验，见[审计的说明](https://github.com/CavaiLAB/kun/blob/v2026.11.24/docs/security/audit-log.md)。
- **已定，还没有实现。** Agent 发出去的内容要由人审核，起步出站、入站两道都必审。等人点头的事记在平台；标了要人确认的能力，由平台自己停下来等人点；审批时模型默认不参与。
- **还缺。** 没有 AI 风险的清单。术语没有对着 ISO/IEC 22989 核过。
- **怎么验证。** 能自动查的进 CI，其余每半年由整理者对照一次，结果报给产品负责人（已定）。

### 3.7 工业

- **已有。** 没有对着这些标准做的内容。仓库里和工业有关的，是一个设备台账的插件样板，数据是假的，见[样板的说明](https://github.com/CavaiLAB/jiangxin/blob/main/plugins/enterprise-workbench/README.md)。
- **还缺。** 数据模型、指标、设备接入各对着哪一份，见第 2 节的表；各对到哪一层，还没有做对照。
- **怎么验证。** 能自动查的进 CI，其余每半年由整理者对照一次，结果报给产品负责人（已定）。

工业场景见[工业智能制造](02-industrial-forms.md)，历史系统怎么接见[历史系统接入](07-legacy-systems.md)。

### 3.8 数据的写法

- **已有，Kun 的契约。** 时间写成带时区的 RFC 3339 字符串，见[事件信封](https://github.com/CavaiLAB/kun/blob/main/contracts/v0/README.md)与[数据契约的规格](https://github.com/CavaiLAB/kun/blob/main/docs/prd/specs/data-contracts.md)；RFC 3339 在摘要里写明它是 ISO 8601 的一个子集（profile）。语言用 BCP 47 的语言标签，见错误码目录的多语言文案。国家用 ISO 3166-1 的两字母代码，见 [SCIM 的用户资源](https://github.com/CavaiLAB/kun/blob/main/contracts/scim/v2/README.md)。
- **还缺。** 货币怎么写，没有约定。这几条散在各份契约里，没有汇成两个仓库共用的一条规矩。
- **怎么验证。** 契约是 JSON Schema 加正例、反例，测试里逐个核对。

### 3.9 界面

- **已有，匠心。** 界面包的说明里写了读屏用的名字、键盘与焦点的规矩，并在真的 DSH 里按键核对过，见[界面包的说明](https://github.com/CavaiLAB/jiangxin/blob/main/packages/ui-kit/README.md)。认证页的浏览器流程里用 axe 做无障碍扫描（深浅色、宽窄屏），并逐个核对键盘焦点框；认证页的单测和界面包的单测里有组件的渲染测试；认证页的六个页面另在单测里用 axe 扫一遍（jsdom，要求零 serious、零 critical），随 `frontend` 工作流进了 CI。浏览器流程要 Kun 的本机联调环境，在本机跑，见[认证页的说明](https://github.com/CavaiLAB/jiangxin/blob/main/apps/console/auth/README.md)。
- **已有，Kun。** 现有界面包的浏览器测试里用 axe 做无障碍扫描。
- **还缺。** 认证页以外的界面没有自动的无障碍检查。进了 CI 的那组在 jsdom 里跑，查不了颜色对比度、深浅色与宽窄屏，这些还靠认证页的浏览器流程在本机查。插件里的界面只在网页端核对过。
- **怎么验证。** 做到 WCAG 2.2 的 AA 级：自动检查进 CI，每类页面人工抽查一遍键盘操作（已定）。其余每半年由整理者对照一次，结果报给产品负责人（已定）。

### 3.10 身份与访问

- **已有，Kun。** 身份服务按 OAuth 2.0 与 OpenID Connect 做，浏览器登录用授权码加 PKCE，见[身份服务](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Identity.Server/README.md)与[登录组件](https://github.com/CavaiLAB/kun/blob/main/src/Kun.Identity.Client/README.md)的说明。SCIM 的核心 Schema（RFC 7643）已经冻结成契约；SCIM 的服务端（RFC 7644）是规划，见 [contracts/scim/v2](https://github.com/CavaiLAB/kun/blob/main/contracts/scim/v2/README.md)。权限怎么判，见[在平台上做开发](11-development.md)。
- **还缺。** 概念和术语没有对着 ISO/IEC 24760、ISO/IEC 29146 核过。
- **怎么验证。** 身份与授权的测试在 Kun 的 CI 里。

## 4 还缺的检查

把上一节的「还缺」里属于检查的汇在一起。先补的四项已定：全仓库的密钥扫描、静态安全扫描、许可白名单、覆盖率阈值；其余几项排在这四项之后。匠心的代码检查要接进 CI，也已定。能自动查的都进 CI（已定）：上面四项，加上无障碍的自动检查和接口契约的快照。

| 缺什么 | 哪边 | 现在的情况 |
|---|---|---|
| 代码的检查进 CI | 匠心 | 前端工作区的检查已进 CI（`frontend` 工作流），工作区服务与托管实例的镜像在 PR 上构建并冒烟（`workspace` 工作流），契约类型与版本矩阵的核对已进 CI（`contracts` 工作流）；桌面壳的单测（`desktop` 工作流），跟着 DSH 版本走的地方的核对、合成配置的基线与设置锁定验证（`distribution` 工作流），发行目录里的插件包产物与源码的核对（`vendor` 工作流），shell 脚本的变量写法（`checks` 工作流）也已进 CI；外联检查（`egress` 工作流）在改到发行目录的启动器、补丁、依赖或外联检查本身时跑，也可以手动触发。还在本机跑的：桌面壳的冒烟与自检（要装好 DSH 运行时）、Web 端放在反向代理后面的验证、插件开发脚本在两种语言环境下的起停、认证页对着 Kun 的浏览器流程（要 Kun 的本机联调环境）、补丁对上游源码的检查（要 DSH 的源码检出）、品牌回归的基线对比。要接进 CI（已定） |
| 全仓库的密钥扫描 | 两边 | 匠心：每个 PR 用 gitleaks 扫当前提交可达的全部历史（`checks` 工作流），已知的误报在 [.gitleaks.toml](https://github.com/CavaiLAB/jiangxin/blob/main/.gitleaks.toml) 里逐条放行；仓库还开了 GitHub 的密钥扫描与推送保护，推送时认得出的密钥直接被拦下，和 gitleaks 互补。Kun 只扫 profile 生效配置里的明文密钥。先补（已定） |
| 静态安全扫描 | 两边 | 匠心：CodeQL 分析 JavaScript/TypeScript 与 C#（`codeql` 工作流），PR、主干上都跑，每周再扫一次主干，结果进仓库的代码扫描。Kun 没有。先补（已定） |
| 依赖的漏洞审计 | 匠心 | 没有。Kun 有 |
| 依赖的自动更新 | 两边 | 没有 |
| 许可白名单 | 两边 | 匠心：查根 pnpm 工作区、`distribution/`、`apps/desktop/` 三棵依赖树里每个第三方包的许可（`licenses` 工作流）。进产品的包，许可要在白名单里，白名单只收宽松许可；白名单以外的许可按包名族逐个列为例外，每族写明是不是原样用上游发布的包、是什么、用在哪、进不进产品。现在五族：axe-core 与 lightningcss（MPL-2.0，测试与构建时用，不进产品）；DSH 依赖的 LibreOffice 组件（MPL-2.0）；DSH 依赖的图片库 sharp 带的 libvips 预编译库，和 sharp 的 WebAssembly 与 Windows 预编译包（LGPL-3.0-or-later）。开发用的包许可不在白名单里只提示，不判失败。白名单与例外在 [tools/license-allowlist.json](https://github.com/CavaiLAB/jiangxin/blob/main/tools/license-allowlist.json)，各棵树怎么查、哪些算进产品，写在 [tools/check-licenses.mjs](https://github.com/CavaiLAB/jiangxin/blob/main/tools/check-licenses.mjs) 开头。工作区服务的 NuGet 依赖还没查。Kun 没有。先补（已定） |
| 覆盖率阈值 | 两边 | 匠心：各包单测的行、分支、函数覆盖率有阈值，取现状略低处、防倒退（`frontend`、`desktop` 工作流），各包的数在 [tools/coverage-thresholds.json](https://github.com/CavaiLAB/jiangxin/blob/main/tools/coverage-thresholds.json)。Kun：覆盖率有收集，没有阈值。先补（已定） |
| 产品镜像的物料清单、扫描与签名 | Kun | 门禁已有，只在自检镜像上跑通 |
| 自动的无障碍检查 | 匠心 | 认证页的六个页面在单测里用 axe 扫一遍（jsdom，要求零 serious、零 critical），随 `frontend` 工作流进了 CI。颜色对比度这类要看真实画面的规则在 jsdom 里查不了，和键盘焦点框一起留在认证页的浏览器流程里，在本机跑。认证页以外的界面还没有自动检查。进 CI（已定） |
| 接口契约的快照 | 两边 | 匠心收进了 Kun 登录渠道契约的一份副本，按 Kun 的标签钉住；CI 核对副本、从它生成的类型与手写的类型（`contracts` 工作流），只覆盖已进 Kun 公开契约的几个接口。Kun 有冻结契约的正例与反例，见第 3.3 节。进 CI（已定） |
| 安全问题的报告入口 | 两边 | 匠心：仓库根的 [SECURITY.md](https://github.com/CavaiLAB/jiangxin/blob/main/SECURITY.md) 写明怎么私下报告，经 GitHub 的私下报告漏洞提交，Kun 的问题指到 Kun 的仓库。Kun：仓库根的 [SECURITY.md](https://github.com/CavaiLAB/kun/blob/main/SECURITY.md)，同样经 GitHub 的私下报告漏洞提交 |

Kun 的需求文档[第 14 章](https://github.com/CavaiLAB/kun/blob/main/docs/prd/14-quality.md)的第 14.4 节，把密钥形态扫描、许可证白名单、单测覆盖率阈值列在门禁清单里；这三项还没有落到 CI。

## 5 标准的编号、名称与版本

名称照各标准组织目录上的写法抄，不翻译。ISO 与 ISO/IEC 的读的是 ISO 的标准目录，IEC 的读的是 IEC 的网上商店，RFC 读的是 RFC 编辑页，OpenID Connect 读的是 OpenID 基金会的规范页。国家标准一栏只写全国标准信息公共服务平台上写明了采标情况的，「等同采用」「修改采用」「非等效采用」是那里的用语。多部分的标准只列核对过的部分。

| 标准 | 正式名称 | 版本 | 对应的国家标准 |
|---|---|---|---|
| ISO/IEC 25010:2023 | Systems and software engineering — Systems and software Quality Requirements and Evaluation (SQuaRE) — Product quality model | 第 2 版 | GB/T 25000.10-2016，修改采用的是 2011 年版 |
| ISO/IEC 5055:2021 | Information technology — Software measurement — Software quality measurement — Automated source code quality measures | 第 1 版 | |
| ISO/IEC/IEEE 12207:2026 | Systems and software engineering — Software life cycle processes | 第 2 版，取代 2017 年版 | GB/T 8566-2022，等同采用的是 2017 年版 |
| ISO/IEC/IEEE 29119-1:2022 | Software and systems engineering — Software testing — Part 1: General concepts | 第 2 版 | GB/T 38634.1-2020，修改采用的是 2013 年版 |
| ISO/IEC/IEEE 29119-2:2021 | Software and systems engineering — Software testing — Part 2: Test processes | 第 2 版 | GB/T 38634.2-2020，修改采用的是 2013 年版 |
| ISO/IEC/IEEE 29119-3:2021 | Software and systems engineering — Software testing — Part 3: Test documentation | 第 2 版 | GB/T 38634.3-2020，修改采用的是 2013 年版 |
| ISO/IEC/IEEE 29119-4:2021 | Software and systems engineering — Software testing — Part 4: Test techniques | 第 2 版 | GB/T 38634.4-2020，修改采用的是 2015 年版 |
| ISO/IEC 27001:2022 | Information security, cybersecurity and privacy protection — Information security management systems — Requirements | 第 3 版，另有 Amd 1:2024 | GB/T 22080-2025，等同采用 |
| ISO/IEC 27002:2022 | Information security, cybersecurity and privacy protection — Information security controls | 第 3 版 | |
| ISO/IEC 27034-1:2011 | Information technology — Security techniques — Application security — Part 1: Overview and concepts | 第 1 版，另有 Cor 1:2014。这个系列还有别的部分 | |
| IEC 62443-4-1:2018 | Security for industrial automation and control systems - Part 4-1: Secure product development lifecycle requirements | 第 1.0 版 | GB/T 42457-2023，等同采用 |
| IEC 62443-4-2:2019 | Security for industrial automation and control systems - Part 4-2: Technical security requirements for IACS components | 第 1.0 版 | GB/T 42456-2023，等同采用 |
| ISO/IEC 5962:2021 | Information technology — SPDX® Specification V2.2.1 | 第 1 版。目录上标着即将被新版取代，新版的名称写的是 SPDX V3.0 | |
| ISO/IEC 5230:2020 | Information technology — OpenChain Specification | 第 1 版 | |
| ISO/IEC 42001:2023 | Information technology — Artificial intelligence — Management system | 第 1 版 | GB/T 45081-2024，等同采用 |
| ISO/IEC 23894:2023 | Information technology — Artificial intelligence — Guidance on risk management | 第 1 版 | |
| ISO/IEC 22989:2022 | Information technology — Artificial intelligence — Artificial intelligence concepts and terminology | 第 1 版。修订件在制定中，还没有发布 | |
| IEC 62264-1:2013 | Enterprise-control system integration - Part 1: Models and terminology | 第 2.0 版 | GB/T 20720.1-2019，等同采用 |
| IEC 62264-2:2026 | Enterprise-Control System Integration - Part 2: Object models and relationships for interfaces between manufacturing operations and business functions | 第 3.0 版，取代 2013 年版 | |
| IEC 62264-3:2016 | Enterprise-control system integration - Part 3: Activity models of manufacturing operations management | 第 2.0 版 | |
| ISO 22400-1:2014 | Automation systems and integration — Key performance indicators (KPIs) for manufacturing operations management — Part 1: Overview, concepts and terminology | 第 1 版 | |
| ISO 22400-2:2014 | Automation systems and integration — Key performance indicators (KPIs) for manufacturing operations management — Part 2: Definitions and descriptions | 第 1 版，另有 Amd 1:2017。目录上标着即将被新版取代 | |
| IEC 62541-1:2025 | OPC unified architecture - Part 1: Overview and concepts | 第 1.0 版，取代 2020 年的技术报告 | GB/T 33863.1-2017，等同采用的是 2010 年的技术报告 |
| IEC 62541-3:2025、-4:2025、-5:2026、-6:2025 | OPC unified architecture - Part 3: Address Space Model；Part 4: Services；Part 5: Information Model；Part 6: Mappings | 都是第 4.0 版，取代 2020 年版 | |
| IEC 61512-1:2026 | Batch control - Part 1: Models and terminology | 第 2.0 版，取代 1997 年版 | GB/T 19892.1-2005，等同采用的是 1997 年版 |
| ISO 8601-1:2019 | Date and time — Representations for information interchange — Part 1: Basic rules | 第 1 版，另有 Amd 1:2022。在修订 | GB/T 7408.1-2023，等同采用 |
| ISO 3166-1:2020 | Codes for the representation of names of countries and their subdivisions — Part 1: Country code | 第 4 版 | GB/T 2659.1-2022，修改采用 |
| ISO 4217:2015 | Codes for the representation of currencies | 第 8 版 | GB/T 12406-2022，修改采用 |
| ISO 639:2023 | Code for individual languages and language groups | 第 2 版 | |
| RFC 3339 | Date and Time on the Internet: Timestamps | 2002 年 7 月 | |
| RFC 5646（BCP 47） | Tags for Identifying Languages | 2009 年 9 月 | |
| ISO/IEC 40500:2025 | Information technology — W3C Web Content Accessibility Guidelines (WCAG) 2.2 | 第 2 版，取代 2012 年版。目录上标着即将被新版取代 | GB/T 37668-2026，非等效采用，2027-02-01 实施 |
| ISO 9241-11:2018 | Ergonomics of human-system interaction — Part 11: Usability: Definitions and concepts | 第 2 版 | |
| ISO 9241-110:2020 | Ergonomics of human-system interaction — Part 110: Interaction principles | 第 2 版 | |
| ISO 9241-210:2019 | Ergonomics of human-system interaction — Part 210: Human-centred design for interactive systems | 第 2 版 | |
| ISO 9241-171:2025 | Ergonomics of human-system interaction — Part 171: Software accessibility | 第 2 版，取代 2008 年版 | |
| ISO/IEC 24760-1:2025 | Information security, cybersecurity and privacy protection — A framework for identity management — Part 1: Core concepts and terminology | 第 3 版 | |
| ISO/IEC 24760-2:2025 | Information security, cybersecurity and privacy protection — A framework for identity management — Part 2: Reference architecture and requirements | 第 2 版 | |
| ISO/IEC 24760-3:2025 | Information security, cybersecurity and privacy protection — A framework for identity management — Part 3: Practice | 第 2 版 | |
| ISO/IEC 29146:2024 | Information technology — Security techniques — A framework for access management | 第 2 版，取代 2016 年版 | |
| RFC 6749 | The OAuth 2.0 Authorization Framework | 2012 年 10 月 | |
| OpenID Connect Core 1.0 | OpenID Connect Core 1.0 incorporating errata set 2 | 2023 年 12 月 15 日。ISO 的编号是 ISO/IEC 26131:2024 | |
| RFC 7643、RFC 7644 | System for Cross-domain Identity Management: Core Schema；System for Cross-domain Identity Management: Protocol | 2015 年 9 月 | |

有几份国家标准采用的是国际标准的上一版，表里写明了是哪一版。标准会换版：表里的编号、版本与采标情况每半年核一次（已定）；由整理者核、结果报给产品负责人，是整理时的做法；标着「即将被新版取代」「在修订」的，换版以后要重新核对。

## 6 待定

| 事项 | 现在的情况 |
|---|---|
| 每半年的对照和标准编号每半年的核对，放不放在一起做 | 提议放在一起做。各方面怎么验证已定，见第 1 节 |
