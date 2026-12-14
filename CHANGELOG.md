# 更新日志

匠心工业智能体平台的变更记录。每条一句话，写用的人或做开发的人能感知到的变化，末尾带 PR 链接。

## 怎么记

- 改了产品行为的 PR，在下面「未发布」一节对应的分组里加一条，和改动放在同一个 PR 里。新的检查、工作流、工具这类做开发的人用得上的工程变化，也加一条。只改文档措辞、不改行为的重构、测试与 CI 的小调整这类纯内部的整理，不加；同一件事分几个 PR 做的，并成一条，链接都带上。
- 一条一句话：用的人或做开发的人能看到什么不同，不写怎么改的。末尾带 PR 链接；没有经过 PR 的改动，链到提交。
- 分组固定为七个：桌面端；Web 端与工作区服务；管理端与认证页；插件与共享库；发行目录；沙箱；文档与工程。一个 PR 动了几块，在每块各写一句。组里新的写在上面。
- 用词照[协作约定](docs/14-governance.md)第 5、11 节：不写内部编号，不写某天定了什么、谁定的。
- 匠心还没有发布过，所以只有「未发布」一节。第一次发布时，这一节的条目移到以版本号命名的一节，版本号的写法见协作约定第 7 节；再留一节空的「未发布」。

## 未发布

- 补齐推理表单弹层的键盘操作回归，并收紧部署抽屉的副本操作栏布局。
- 重构算力与推理七页：统一工作台组件、排序分页、资源与显存展示、时序面积图、详情抽屉和双列表单，补齐模型元数据、部署日志、请求追踪及用量对账交互。

### 桌面端

- macOS 欢迎页的网格延伸到窗口顶边，左上角只显示原生窗口按钮，进入工作台后仍可从顶部拖动窗口。（[#168](https://github.com/CavaiLAB/jiangxin/pull/168)）
- 选择「先不登录，直接进入」后可以浏览工作区，点击业务控件会唤起客户端登录；完成后从浏览器里的「打开 匠心」回到原窗口。（[#164](https://github.com/CavaiLAB/jiangxin/pull/164)）
- 没登录时先看到欢迎页（带「登录」「先不登录，直接进入」与底部《服务条款》《隐私政策》链接）；点击「登录」跳转系统浏览器完成认证，成功后网页端展示「登录成功」引导页并通过 `jiangxin://open`（开发模式走本机回跳）拉回客户端。（[#154](https://github.com/CavaiLAB/jiangxin/pull/154)）
- 侧栏底部多了账号行：显示登录的人和工作空间，菜单里能退出登录；没登录时是「未登录」和「登录」。要换工作空间，退出后重新登录时选。（[#154](https://github.com/CavaiLAB/jiangxin/pull/154)）
- 登录平台以后，平台开放的模型列得出来、能对话了：以前发往平台的请求带着 Electron 缺省的、含中文应用名的 User-Agent，经平台网关转发时被整个拒掉（答 502）；现在一律是只含 ASCII 的 `JiangxinDesktop/<版本> Electron/<版本>`。（[#145](https://github.com/CavaiLAB/jiangxin/pull/145)）
- 平台模式下只能使用平台开放的模型，别的路由的调用会被拒绝并提示；打包时预置了平台地址的安装包不再认 `JX_MODEL_BASE_URL`，照平台模式走，开发启动照旧认它。（[#132](https://github.com/CavaiLAB/jiangxin/pull/132)）
- 登录以后，桌面端里的 DSH 改用平台开放给这个人的模型，经壳在本机起的模型中转调用，访问令牌不出壳的主进程；没配平台地址时照旧用本机的假模型。这是原型，还没有连部署好的平台验过。（[#120](https://github.com/CavaiLAB/jiangxin/pull/120)）
- 在浏览器的确认登录页上点了「拒绝」，桌面壳照实提示这次登录被拒绝；等待时提示在浏览器里登录并点「允许」。（[#107](https://github.com/CavaiLAB/jiangxin/pull/107)）
- 桌面壳可以登录平台：在系统浏览器里登录，看得到登录的是谁、在哪个工作空间，能退出；没配平台地址时和原来一样。（[#106](https://github.com/CavaiLAB/jiangxin/pull/106)）
- 本机试用的构建可以自带假模型，打开就能对话。（[#63](https://github.com/CavaiLAB/jiangxin/pull/63)）
- 首次加入桌面壳的原型：薄的 Electron 壳，里面跑发行目录里的 DSH。（[#59](https://github.com/CavaiLAB/jiangxin/pull/59)）

### Web 端与工作区服务

- 托管工作区的对话可以调用管理员登记的连接器工具。成员访问自己的实例后，门户会用该成员的登录会话经 Kun 代发。连接未授权、已失效或被关闭时，对话显示相应的下一步操作。交互界面仍限本机 DSH。

- 托管工作区的过渡实现里，会话预设也带上和发行目录一样的压缩参数，镜像的冒烟核对生成的预设和运行中实例实际登记的预设。（[#141](https://github.com/CavaiLAB/jiangxin/pull/141)）
- 托管工作区的过渡实现里，实例只能使用平台开放的模型，别的路由的调用会被拒绝并提示；实例的设置恢复可以读写，语言等偏好重启以后还在；托管实例不提供 MCP 服务器的管理，权限的默认值由平台固定。（[#132](https://github.com/CavaiLAB/jiangxin/pull/132)）
- 本机预览可以连认证页一起换成本机构建的产物。（[#103](https://github.com/CavaiLAB/jiangxin/pull/103)）
- 本机连单机版时默认打开 Web 管理端；联调托管工作区的过渡实现，要另外配它的主机名。（[#91](https://github.com/CavaiLAB/jiangxin/pull/91)）
- 新增 `apps/web/local/`：在本机用 Docker Compose 连已部署的单机版，现场的地址、证书主机名与端口从 `.env` 读，另带只供开发用的数据库与缓存直连工具。（[#90](https://github.com/CavaiLAB/jiangxin/pull/90)）
- 新增工作区服务 `services/workspace/`，是过渡的实现：成员登录后进到预先分配给自己的 DSH 实例，模型选择器只列开放给所在租户的模型，对话经 Kun 调用。（[#89](https://github.com/CavaiLAB/jiangxin/pull/89)）
- `apps/web/dev.sh` 在 macOS 的终端里起不来的问题修好了；中途出错退出时，起过的假模型一并停掉。（[#68](https://github.com/CavaiLAB/jiangxin/pull/68)）
- 首次加入 Web 端的启动脚本，以及放在反向代理后面的配置与验证。（[#59](https://github.com/CavaiLAB/jiangxin/pull/59)）

### 管理端与认证页

- 保险库保留环境筛选和个人中心入口，控制台按身份服务实际授权显示统一模型网关及原有工作台的菜单。（[#237](https://github.com/CavaiLAB/jiangxin/pull/237)）
- 修复一级模块与正文不同步、折叠菜单难以点选、活动页签被遮挡等问题。英文导航区分控制台与集群概览，最大化工作区支持按 Esc 还原。
- 个人中心展示账号、身份和工作空间，可复制账号 ID、验证本人身份后改密。偏好设置统一即时生效，保险库和下拉层改用不透明表面。
- 登录方式按实际可用宽度布局，策略摘要跟随分组，长表单操作栏始终留在工作区底部。应用中心支持查看详情和保留原配置的快捷更新。
- 登录入口按服务端公布的渠道和开关显示，离开页面取消请求时不显示网络错误。首次安装使用服务端推荐的数据目录，可按授权范围逐级浏览、新建文件夹。

- 登录与首次初始化全面插件化并实现 `/login` 与 `/admin` 双端共用同一套插件组合包：登录界面收敛为 `@jx/auth-login`，首次安装向导收敛为 `@jx/auth-setup`，新增单机部署（`@jx/auth-setup-standalone`）与集群部署（`@jx/auth-setup-cluster`）初始化配置插件支持在线填写 PostgreSQL、Redis、S3/RustFS 对象存储、外部签发地址及 K3s 接入并实时探测连通性。

- 管理端底座正式命名为「匠心工业平台」并收敛为控制台、应用中心、集成中心、系统管理与统一登录最低配置：在「系统管理 → 日志审计与消息」内置单机运行日志，将算力与推理（含模型服务、试验场与保险库）、智能中心、OTA 软件市场及 K3s 集群可观测拆为通过应用中心按需安装启用并由应用内部独立授权的插拔应用。

- 管理端「AI 用量分析」与「数据报表」升级为支持时间区间前后翻页、`1 分钟 / 1 小时 / 1 天` 多粒度时序、可折叠左轨专项看板与持久筛选，新增内嵌趋势火花线的概览卡与表格趋势列、本周期额度水位条、提示缓存读写复用倍数与失效诊断、TPM 速率水位与 `429` 限流原因拆解、DSH 上下文自动压缩分析、多推理上游健康度及左右分屏对比视图。
- 管理端「集成中心」新增「泛微 OA 连接器（Ecology 9）」工作台，并在「组织管理」与「用户管理」增加「泛微同步」快捷入口：支持按企业空间配置泛微 E9 地址、内网 IP 白名单、RSA 公钥注册握手及定时或手动拉取分部、部门、岗位与主次兼职人员（离职自动禁用并吊销会话），同时支持 OAuth 2.0 授权码与 E9 统一认证令牌两种泛微单点登录协议并附带 OA 管理员开通指引。

- 首次设置新密码后，若自动登录失败，管理端和认证页会返回登录表单并提示使用新密码。（[#230](https://github.com/CavaiLAB/jiangxin/pull/230)）

- OTA 软件市场支持上传多平台 .otapkg 包并附带安装程序，注册终端时使用设备可访问的市场地址。（[#228](https://github.com/CavaiLAB/jiangxin/pull/228)）

- 管理端「智能中心」新增「数据报表」与「AI 用量分析」两个工作台，并在「DSH 运行时与插件」支持配置会话轨迹遥测隐私等级（L1–L3 / 停用）：「数据报表」按组织部门、版本、运行载体与额度档位汇总员工激活活跃度、智能体会话与编队、插件覆盖率、MCP 与技能调用及工作区沙箱产出并支持导出 CSV；「AI 用量分析」提供 8 类上下文构成拆解、首字与解码吞吐耗时、按自然日聚合的个人「积分历史」收支流水、请求级详细调用日志及四页签会话调用轨迹检查器。
- 管理端内置默认启用的「节点与可观测中心」应用：支持嵌入系统菜单与独立新标签页两种打开方式，查看 K3s 集群节点或单机服务器的运行状态、执行节点封锁与恢复调度，并在同一工作台检索指标、ELK 结构化日志、OpenTelemetry 全链路追踪瀑布图及管理多形态监控连接与连通性探测。
- 管理端「模型服务」在添加供应商时自动合并公开目录最新兼容供应商，支持一键刷新公开参考目录与保存供应商前直接从接口实时获取账号最新模型；同时在「智能中心」与「个人中心」弹窗新增「保险库」工作台，支持按分类与多环境加密保管模型供应商密钥池、MCP 凭据、环境变量组（支持 `.env` 批量导入）与登录信息，提供受控明文查看、版本历史一键回滚及在模型供应商配置中直接引用或同事务入库。
- 管理端顶层导航拆分为「控制台」「应用中心」「智能中心」「算力与推理」「集成中心」「系统管理」六大一级模块；将原「MCP 服务」与「插件市场」合并为按分类与多维标签（主题、部门、行业）展示的「插件中心」，支持从 `DSH Market` 精选源一键上架 Notion、GitHub、Linear 等连接器与工艺技能，或通过单行服务地址自动发现 OAuth 2.1 动态客户端注册、拖拽上传复合插件包及在线创建技能与 HTTP 接口连接器；全站页面（含应用中心、集成中心、算力与推理、系统管理）统一为可隐藏左侧分类树、表格局部无闪烁刷新与列展示设置工具栏的企业工作台版式，「用户管理」升级为包含邀请码、邀请链接、二维码、部门及全局邀请设置与申请列表的「邀请成员」三卡工作台（保留「待审批入组申请」入口并精简旧邀请按钮），受邀页支持 8 位邀请码核验及在存在子部门时按层级动态选择所属下级部门。
- 管理端移除工作台顶部黄色横幅提示，完善「系统权限」全部八个模块（组织管理、用户管理、角色管理、身份管理、权限管理、权限集合、动作管理、菜单管理），新增「应用中心」一级模块与双打开模式（嵌入系统菜单或独立新标签页无顶导应用工作台）原生应用插件壳层，内置默认头像选择、双图标库主题色选择器与标准化表单容器规范，并实现非管理员访问平台管理端拦截与外部 OIDC 应用免二次登录 SSO 跳转。（[#213](https://github.com/CavaiLAB/jiangxin/pull/213)）
- 在部署推理服务时可以填写每张 NVIDIA 卡的 dGPU 显存上限，评估与部署使用同一配置。（[#212](https://github.com/CavaiLAB/jiangxin/pull/212)）
- 管理端「智能中心」新增「DSH 运行时与插件」和「用量与额度档位」两个工作台：可统一配置 DSH 默认版本、最低兼容版本、灰度名单、`Jx-Sandbox` 内置工作台参数与默认启用的内置插件并预览下发补丁，以及按「Token + 积分」双轨管理多级额度档位、查看全员与个人排行明细、为用户调整档位或发放加油包。
- 「用量分析」展示已结算积分，管理员可配置积分额度，试验场显示当前模型组的积分与重置时间。（[#209](https://github.com/CavaiLAB/jiangxin/pull/209)）

- 「角色与身份权限」可以为平台成员配置算力与推理菜单及操作权限。（[#208](https://github.com/CavaiLAB/jiangxin/pull/208)）

- 匠心自托管模型供应商可在线配置 GPUWorks 的内网管理地址和平台令牌。（[#207](https://github.com/CavaiLAB/jiangxin/pull/207)）
- 「算力与推理」可管理模型文件、查看节点副本、加速卡占用、调度原因和请求追踪，「模型服务」试验场支持多轮对话。（[#205](https://github.com/CavaiLAB/jiangxin/pull/205)、[#206](https://github.com/CavaiLAB/jiangxin/pull/206)）
- 「算力与推理」提供计算资源、监控、用量和推理部署管理，自托管服务的部署就绪后可登记为模型目录候选。（[#203](https://github.com/CavaiLAB/jiangxin/pull/203)、[#204](https://github.com/CavaiLAB/jiangxin/pull/204)）
- 管理端「MCP 服务」升级为「已开通 MCP / 自定义 MCP」双页签与「接入已有 MCP 服务（支持 `npx`、`uvx`、`http` 标准 JSON 直贴脱敏及按需唤醒/极速热备沙箱调度）」「API 转 MCP（支持 OpenAPI / `curl` 导入、写接口默认人工确认与在线试调）」双创建流程；「插件市场」支持拖拽 `.zip` 或 `.md` 文件零表单自动目录纠偏与三格白话快写自动生成标准技能包。
- 管理端「模型服务」支持在线为供应商配置多把命名 API Key（加密存库、轮询与故障切换，仅匠心自托管服务采用内网连接，其余默认公网直连），勾选预设或候选模型后可随供应商保存一同登记上线，并在模型配置弹窗中按参考配置调整多模态、思考档位、核心能力开关与最多三位小数的 Credit 倍率。
- 管理端新增工作区多页签缓存、偏好抽屉与锁屏，以及组织管理、用户与邀请审批、角色与身份权限、日志审计与实时消息推送、智能服务、MCP 服务探测核准、插件与技能市场、系统参数与安全策略及 OIDC 应用接入工作台；认证页支持邮件邀请验证码核验、提交入组申请及待审批工作空间提示。
- 认证页的中英文品牌文案同步为面向工业企业办公协同与应用建设的定位，标题不含 AI 字样时保持完整显示。（[#184](https://github.com/CavaiLAB/jiangxin/pull/184)）

- 桌面登录的浏览器页面默认显示扫码，保留未配置渠道的入口与状态说明，并提供客户端登录、返回提示和语言切换；旧客户端省略显示参数时仍使用专用卡片，工作空间选择与授权确认沿用相同外壳。（[#177](https://github.com/CavaiLAB/jiangxin/pull/177)、[#179](https://github.com/CavaiLAB/jiangxin/pull/179)）

- 从桌面欢迎页打开登录卡片时，四周显示工程字符和连线，网格向卡片中心淡出。（[#172](https://github.com/CavaiLAB/jiangxin/pull/172)）
- Web 登录改用工程网格背景上的居中品牌卡片，开放微信时直接扫码，其他已开放的方式可在卡片下方切换，管理端的首选标记与网页首屏一致。（[#166](https://github.com/CavaiLAB/jiangxin/pull/166)）

- 从客户端发起登录时，系统浏览器展示带匠心品牌的专用卡片，按平台为客户端开放的方式登录，选择工作空间和确认授权沿用同一版式。（[#164](https://github.com/CavaiLAB/jiangxin/pull/164)）
- 认证页新增紧凑排版，给客户端的登录窗口用：授权请求带 `display=popup` 时只显示一张居中的卡片，缺省是上次登录用的方式，能扫码、手机号、邮箱、企业 SSO（可以按企业名称搜索）和账号密码之间切换，配了协议时要勾选；未在后台配置协议链接时默认提供《服务条款》与《隐私政策》兜底链接。网页登录页也照后台配的登录方式显示、排先后，首选先显示，底部提供协议说明。（[#153](https://github.com/CavaiLAB/jiangxin/pull/153)）
- 管理端新增「登录方式」页：平台超管设置五种登录方式在网页登录页与客户端上开不开、排什么顺序，看得到每种方式缺什么配置；企业 SSO 的默认企业域名、按企业名称搜索，以及用户服务协议与隐私政策的链接也在这里配。要配合 Kun 带登录方式设置的版本。（[#152](https://github.com/CavaiLAB/jiangxin/pull/152)）
- 使用账号 Cookie 修改连接器设置或个人连接时，页面同时提交当前视图取得的防伪令牌与连接上下文。缺少上下文的部署仍可查看连接。
- 成员可以在身份服务的「我的连接」页授权、重新授权、断开并查看本人的用量。工作空间管理员可管理连接器、收回成员连接并查看用量合计。两个工作空间的授权和用量已通过真实 Kun 与本机假第三方服务的联调。[页面验收](https://github.com/CavaiLAB/jiangxin/pull/157)
- 管理端「添加供应商」的弹窗不再超出窗口：标题一直看得见，供应商列表在弹窗里滚动；集成中心添加云供应商配置的弹窗在矮窗口里也收进窗口，表单在里面滚动。（[#143](https://github.com/CavaiLAB/jiangxin/pull/143)）
- 管理端侧栏底部的账号菜单贴着按钮往上弹出，不再跑到页面上方；侧栏顶部的工作空间卡片去掉，切换工作空间从账号菜单进；悬浮和标准两种侧栏样式在浅色下改用白色页面底；菜单、弹窗等浮层补上了描边与投影。（[#142](https://github.com/CavaiLAB/jiangxin/pull/142)）
- 缺省主色换成蓝色，匠心红留作管理端可选的主题色；管理端和认证页用浅灰底加白卡片，以前存过主题设置的浏览器回到新的缺省一次。（[#116](https://github.com/CavaiLAB/jiangxin/pull/116)）
- 管理端点「退出登录」时，连身份服务里的那次登录一起结束；身份服务连不上时提示退出没完成，不显示成已退出。（[#111](https://github.com/CavaiLAB/jiangxin/pull/111)）
- 认证页新增确认登录页：桌面端这类客户端登录时，在浏览器里看清是哪个应用、登录的是谁、进哪个工作空间，再选「允许」或「拒绝」。（[#107](https://github.com/CavaiLAB/jiangxin/pull/107)）
- 认证页的几处修正：单点登录的落点出错后照服务端的流程状态显示，口令不再写进页面元素的属性，切换工作空间时票据过期的提示改清楚。（[#104](https://github.com/CavaiLAB/jiangxin/pull/104)）
- 品牌图标统一换成透明底；认证页的英文界面不再退回衬线字体。（[#103](https://github.com/CavaiLAB/jiangxin/pull/103)）
- 管理端与认证页改成 Cordis 插件装配：模型服务、集成中心是页面插件，四种登录方式是认证渠道插件，界面统一用 DSH 的视觉变量与组件。（[#102](https://github.com/CavaiLAB/jiangxin/pull/102)）
- 认证页和微信扫码确认小程序并进管理端的工程 `apps/console/`，访问路径不变。（[#101](https://github.com/CavaiLAB/jiangxin/pull/101)）
- 供应商预设的名称改正为「Jiangxin-匠心模型服务」。（[#105](https://github.com/CavaiLAB/jiangxin/pull/105)）
- 每个模型可以配置能力、积分倍率（统一或分峰谷）和 TPM，供应商的模型表里直接显示倍率和限额。（[0fc4448](https://github.com/CavaiLAB/jiangxin/commit/0fc4448745f2c203ac38e91c5a4d484f02d21eba)、[3a0f76d](https://github.com/CavaiLAB/jiangxin/commit/3a0f76d6e2e6cd09f33959a8fb1a2ddef1b6dca9)）
- 供应商的连接地址不再被异步取回的目录地址盖掉，可以恢复成默认地址；部分供应商的默认地址照官方文档更新。（[#100](https://github.com/CavaiLAB/jiangxin/pull/100)）
- 添加云供应商时带出兼容的 Base URL 和参考模型目录，目录可以搜索、分页、勾选，也能手填模型 ID。（[#99](https://github.com/CavaiLAB/jiangxin/pull/99)）
- 模型服务与集成中心共用一个侧栏，集成中心的页签可以收藏、刷新、前进后退。（[#98](https://github.com/CavaiLAB/jiangxin/pull/98)）
- 首次安装时，认证页引导部署的人创建超级管理员。（[#97](https://github.com/CavaiLAB/jiangxin/pull/97)）
- 管理端新增集成中心：配置阿里云、腾讯云的短信模板和 SMTP 邮箱，编辑、预览认证邮件，给三个发码场景选模板。（[#96](https://github.com/CavaiLAB/jiangxin/pull/96)）
- 认证页支持个人邮箱注册、邮箱与手机验证码登录、微信扫码登录，扫码另有配套的微信小程序确认页。（[#94](https://github.com/CavaiLAB/jiangxin/pull/94)）
- 已保存的供应商和单个模型的配置改从右侧抽屉打开，模型按 ID 显示发布厂商的图标。（[#93](https://github.com/CavaiLAB/jiangxin/pull/93)）
- 模型服务页换用统一的组件与布局，目录旁显示所选模型或上游的详情，窄屏合并次要列。（[#92](https://github.com/CavaiLAB/jiangxin/pull/92)）
- 管理端第一版：在 `/admin/` 登录，登记 OpenAI 兼容与 GPUStack 的上游，登记逻辑模型，设置开放给哪些租户、上线下线。（[#88](https://github.com/CavaiLAB/jiangxin/pull/88)）
- 首次加入匠心的认证页：登录、选择工作空间、强制改密、单点登录的落点，由 Kun 的身份服务在 `/login/` 下同源托管。（[#87](https://github.com/CavaiLAB/jiangxin/pull/87)）

### 插件与共享库

- 微信认证、成员连接和保险库按宿主独立构建，插件清单、入口和发布内容在构建时一并校验。（[#237](https://github.com/CavaiLAB/jiangxin/pull/237)）
- 新增前后端配对的 `@jx/auth-bundle` 认证与初始化组合包，将原合并验证码插件拆分为物理隔离的邮箱插件 `@jx/auth-email`（含邮箱注册）与手机短信插件 `@jx/auth-sms`，与 `@jx/auth-password`、`@jx/auth-wechat`、`@jx/auth-sso`、`@jx/auth-login`、`@jx/auth-setup`、`@jx/auth-setup-standalone`、`@jx/auth-setup-cluster` 按单机版或集群版成套编排，并在 `@jx/platform` 补齐 `jx.auth.login`、`jx.auth.setup`、`jx.auth.setupProfiles` 宿主契约与注册表。

- 管理端插件与插拔应用统一迁入 `platform/`（`platform/plugins/*` 与 `platform/apps/*`），与仅放客户端宿主插件的 `plugins/` 分离：新增 `@jx/compute-inference` 统一承载模型管理、算力推理及应用内权限与角色，新增 `@jx/intelligence-center` 独立承载智能中心与智能体调用授权，新增 `@jx/console-workbench` 共享工作台原语库，并将 `@jx/cluster-observability` 调整为按需启用的 K3s 集群版可观测插件。

- OTA 软件市场和集群可观测中心从各自的应用清单注册入口、菜单和按钮，新增应用可复用同一套注册流程。（[#228](https://github.com/CavaiLAB/jiangxin/pull/228)）

- 新增默认启用的 `@jx/telemetry-reporter`「会话轨迹与效能遥测」宿主插件，并在 `@jx/user-profile`「个人资料」面板新增按自然日分组与会话聚合的「积分历史」收支流水（支持点击会话条目联动查看上下文与工具执行轨迹）；遥测插件仅在连接平台同源模型网关时按隐私等级批量回传脱敏指标，本机离线模式保持零外联。
- 新增 `@jx/cluster-observability`「节点与可观测中心」管理端原生应用插件及 `deploy/` 双形态可观测部署清单：K3s 集群版通过 OpenTelemetry Collector 对接 ELK、Prometheus、Grafana 与全链路追踪，单机版支持按需挂载轻量 Aspire Dashboard 或使用零额外容器的本机监控。
- 新增 `@jx/ota-market`「OTA 软件市场」管理端原生应用插件：在「应用中心」一键启用后免二次登录直接挂载运行概览、应用与发布、发布包、群组与投放、终端与队列、运维中心、系统与审计七大模块，按 Kun 菜单与按钮授权动态收敛界面操作并经网关同源 S2S 通道调用后端接口。（[#213](https://github.com/CavaiLAB/jiangxin/pull/213)）
- 新增默认启用的 `@jx/user-profile`「个人资料」与零外连净化版 `@jx/context-insights`「上下文洞察」两款工作区插件：免用户配置即可在侧栏查看个人头像卡片、累计 Token 与峰值、最长任务用时、连续天数、平台额度档位、精选作品、全年 Token 活动热力图、热门插件与技能洞察，以及跨工作区用量趋势和单会话上下文窗口组成、水位时间线与子代理编队树。
- 新增 `@jx/dev-tasks`「开发任务」：侧栏入口加整页看板，读写工作区仓库里 `pm/tasks/` 下的任务文件（匠心和 Kun 的都认），能认领、改状态、写进度、勾验收、新建，任务上的「交给 Agent」在那个仓库的工作区开一个带好提示词的新会话；同一个插件目录带一个本机连接器（stdio 的 MCP 服务）和「开发任务」技能，用插件导入器导入。不进发行目录。（[#161](https://github.com/CavaiLAB/jiangxin/pull/161)）
- 新增 `@jx/desktop-account`：匠心客户端侧栏底部的账号行，只在客户端里显示，Web 端不注册任何东西。
- `@jx/mcp-apps` 试做右栏的「界面」页签：一轮折叠以后，这个会话最近一次带界面的调用仍显示在右栏，当场的调用自动打开它（窗口窄于 768px 或配置 `panel.autoOpen: false` 时不开；用户在这个会话里自己收起右栏或关掉页签以后不再自动开，点「在右侧打开」或自己打开以后恢复；右栏开着时不把用户切走的页签抢回来），标题上的「在右侧打开」能把历史里的调用放过去，右栏里是和对话里那一条同样把关的另一个独立实例。（[#138](https://github.com/CavaiLAB/jiangxin/pull/138)）
- 新增 `@jx/mcp-apps`：模型调用带界面的 MCP 工具时，对话里这一条调用显示成服务提供的界面（比如 Excalidraw 的图，模型写入参时就能看到画的过程）；界面放进沙箱，能调的工具由宿主把关。只在本机挂载试用，不进发行目录。（[#133](https://github.com/CavaiLAB/jiangxin/pull/133)）
- 新增 `@jx/contracts`：按 Kun 的发布标签收进登录渠道的契约，生成 TypeScript 类型；认证页手写的类型和组的请求体，对着它在编译期核对。（[#124](https://github.com/CavaiLAB/jiangxin/pull/124)）
- 单选选择器的列表默认按整个外框定位、与外框同宽；传了 `anchor` 的以传入的为准。（[#121](https://github.com/CavaiLAB/jiangxin/pull/121)）
- 单选选择器的展开、清除按钮有了读屏名称；显示这两个按钮时必须传 `triggerLabel`、`clearLabel`，漏传是类型错误。（[#118](https://github.com/CavaiLAB/jiangxin/pull/118)）
- 单选选择器在弹窗和抽屉里，列表收起时按一次 Esc 直接关掉弹窗，不再先清空已选的值。（[#115](https://github.com/CavaiLAB/jiangxin/pull/115)）
- 品牌包的缺省主色换成蓝色，几级文字加深；设备台账样板用浅灰底加白卡片。（[#116](https://github.com/CavaiLAB/jiangxin/pull/116)）
- `@jx/ui-kit` 新增带搜索的多选（`ComboboxChips` 一组）；设备台账样板的类别筛选改成多选。（[#108](https://github.com/CavaiLAB/jiangxin/pull/108)）
- 仓库根建成统一的 pnpm 工作区：`packages/` 只放共享库，新增 `@jx/platform`，插件构建脚本拆成 `@jx/plugin-build`；全部 Cordis 插件放 `plugins/`；`@jx/ui-kit/standalone` 移除。（[#102](https://github.com/CavaiLAB/jiangxin/pull/102)）
- `@jx/ui-kit` 的基础组件改由 shadcn 生成、样式用 Tailwind；设备台账样板加快捷筛选、「更多筛选」抽屉和导出弹窗。（[#79](https://github.com/CavaiLAB/jiangxin/pull/79)）
- 首次加入品牌包、企业插件样板与界面组件包。（[#59](https://github.com/CavaiLAB/jiangxin/pull/59)）

### 发行目录

- 桌面发行包加入成员连接插件，打包时核对其客户端与宿主文件。（[#237](https://github.com/CavaiLAB/jiangxin/pull/237)）
- 发行目录默认装入零外联会话遥测插件（补丁 `79-jx-telemetry-reporter.yml`），并更新个人资料插件产物与合成配置基线。
- 发行目录默认装入个人资料插件（补丁 `77-jx-user-profile.yml`）与上下文洞察插件（补丁 `78-jx-context-insights.yml`），并在启动器接入平台后端运行时版本门禁与默认插件策略补丁自动同步（`bin/jx-sync-runtime-policy.mjs`）。
- 发行目录装上客户端的账号行插件（补丁 `76-jx-desktop-account.yml`）。
- 自动压缩在上下文短的模型和中文会话上也能正常工作：四个会话预设都改成留给摘要 4096 个 token、用到 75% 开始压缩、原样保留 5%，Web 端和桌面端一起生效，上下文 32000 的模型上中文会话在 75% 上下开始压缩、压完降到一半左右；这三个数只写在 `distribution/scripts/preset-rows.mjs`，整行抄来的预设补丁和钉住的 DSH 对不上、或者压缩的效果变了，CI 的 `distribution` 工作流会失败。（[#141](https://github.com/CavaiLAB/jiangxin/pull/141)）
- 升级 DSH 前后要对照的几样有了入库的基线：合成配置、设置锁定、外联检查、反向代理验证、品牌回归，各一条命令重新生成并比较，不一致就失败；换 DSH 版本时要跟着改的地方有了清单和核对脚本 `distribution/scripts/check-dsh-version.mjs`；设置锁定验证在现在的发行补丁下 profile 层结果不对的问题修好了。（[#128](https://github.com/CavaiLAB/jiangxin/pull/128)）
- 在同一台机器上用同一份源码重跑 `scripts/vendor-packages.sh`，打出的 tarball 和锁文件里的校验值逐字节相同。（[#123](https://github.com/CavaiLAB/jiangxin/pull/123)）
- 启动器在 macOS 的 UTF-8 语言环境下不再报变量未定义。（[#68](https://github.com/CavaiLAB/jiangxin/pull/68)）
- 首次加入发行目录：钉死版本的 DSH（`0.2.2-rc.5`）、以 tarball 装入的插件包、按文件名叠加的配置补丁、启动器 `bin/jx-dsh` 与启动前检查 `bin/jx-preflight.mjs`。（[#59](https://github.com/CavaiLAB/jiangxin/pull/59)）

### 沙箱

- 新增 `sandbox/desktop/start-dsh-in-sandbox.sh` 启动入口，支持在 `Jx-Sandbox` 工作桌面容器内免用户配置拉起 DSH 并自动同步平台后端的运行时版本与默认插件策略。
- DSH 桌面版可从右栏打开并接管 K3s 中的 Jx-sandbox 工作桌面。（[#200](https://github.com/CavaiLAB/jiangxin/pull/200)）

- Jx-sandbox 工作桌面可以作为 CubeSandbox 模板部署，操作者通过授权的本机入口查看和接管桌面。（[#197](https://github.com/CavaiLAB/jiangxin/pull/197)）

- 全屏时可从底部工具栏退出，回到窗口后可继续操作远程桌面。（[#195](https://github.com/CavaiLAB/jiangxin/pull/195)）

- 工作桌面默认使用简体中文，退出全屏后会重新适配窗口并恢复远程键盘操作。（[#193](https://github.com/CavaiLAB/jiangxin/pull/193)）

- 工作桌面改用银灰主题和紧凑任务栏，并提供可访问公网的 Google Chrome 稳定版。（[#191](https://github.com/CavaiLAB/jiangxin/pull/191)）

- 新增带办公、媒体和开发工具的首版工作桌面，可从 XFCE 面板启动常用应用，网页工具栏支持接管、交还、原始大小与全屏。（[#189](https://github.com/CavaiLAB/jiangxin/pull/189)）

- 可选的 `office` 构建目标：桌面上加 LibreOffice 和 PDF 工具，能编辑 XLSX、DOCX、PPTX 并离线导出 PDF；缺省构建不变。（[#117](https://github.com/CavaiLAB/jiangxin/pull/117)）
- 新增 jx-sandbox 的桌面镜像 `sandbox/desktop/`：以 CubeSandbox 的基础镜像为底的 XFCE 桌面，人和 Agent 操作同一个桌面；浏览器里的验证页默认只看，点「接管」才能操作。只在本机用 Docker 验证过。（[#113](https://github.com/CavaiLAB/jiangxin/pull/113)）

### 文档与工程

- 本机演示环境分别登录平台运营和演示管理员，应用清单导出与前端沿用同一产品和部署配置。（[#237](https://github.com/CavaiLAB/jiangxin/pull/237)）
- 新增服务器端受控 MCP 代码包隔离沙箱服务 `tools/mcp-runner/`：在非特权进程池中按白名单托管 `npx` 与 `uvx` 代码包（支持按需唤醒 15 分钟空闲自动回收与极速常驻热备），将标准输入输出 JSON-RPC 转为仅供 Kun 内部代发的受保护 HTTP 接口。
- 官网独立使用 `zcclaw.cn`，保留首页、应用场景、插件、使用说明与客户端下载，突出匠心智伴的办公协同与匠心智搭的智能搭建，加入产品预览短片、办公与应用建设插画和适度动效；开发文档与搜索索引独立构建发布。（[#183](https://github.com/CavaiLAB/jiangxin/pull/183)、[#184](https://github.com/CavaiLAB/jiangxin/pull/184)、[#185](https://github.com/CavaiLAB/jiangxin/pull/185)）

- 官网新增宣传首页与独立下载页，提供产品设计预览、平台下载状态及源码入口，原有文档保留在文档总览中。（[#181](https://github.com/CavaiLAB/jiangxin/pull/181)）

- 本机 Aspire 将登录页和授权服务固定在 `127.0.0.1:54562`，桌面端从这里打开当前源码构建的登录卡片，平台 API 使用本次实例发布的网关地址。（[#170](https://github.com/CavaiLAB/jiangxin/pull/170)、[#175](https://github.com/CavaiLAB/jiangxin/pull/175)）
- 文档站新增「插件」入口，可按名称和场景查看每个插件的用途、使用步骤与源码位置。（[#174](https://github.com/CavaiLAB/jiangxin/pull/174)）
- 插件导入器能导入用命令启动的本机 MCP 服务（stdio）：用 `--stdio <服务名>` 点名放行，`--env` 给它设环境变量，插件目录复制到输出目录；没点名的照旧跳过。（[#161](https://github.com/CavaiLAB/jiangxin/pull/161)）
- 桌面端的 `npm run e2e:dev-env` 改在 Electron 的主进程里跑，发往平台的请求和应用里一样走 Chromium 网络栈；多了两项核对：发出去的请求头只含 ASCII，经网关的请求没有被答 502；会话列表那两项只认这次自己的会话，别人同时登录同一个账号不再让它失败。（[#155](https://github.com/CavaiLAB/jiangxin/pull/155)）
- 仓库根的 `pnpm dev` 通过 Aspire 17 启动本机平台与管理端，管理端和认证页随源码重建，桌面端用 `pnpm dev:desktop` 单独启动。（[#162](https://github.com/CavaiLAB/jiangxin/pull/162)）
- 开发者可以用一条命令，从成员登录到托管 DSH 的真实工具对话，复验两个工作空间的授权、撤权与凭据隔离。[本机验收](https://github.com/CavaiLAB/jiangxin/pull/159)
- 《记忆》写上了在本机试出来的结果：缺省的压缩参数下，中文的会话在上下文 12.8 万及以下的模型上不正常；提议要改的数从两个变成三个，并对模型入口提了两条要求；都还没有实现。（[#140](https://github.com/CavaiLAB/jiangxin/pull/140)）
- 新增本机的假授权服务器 `tools/mock-oauth`（预登记客户端的授权码流程，带允许/拒绝页和故障注入），假连接器多了 OAuth 方式（`MOCK_CONNECTOR_AUTH=oauth`，原来的固定令牌方式不变）：两者连起来当连接器登录的端到端替身，不用真的令牌和账号。（[#139](https://github.com/CavaiLAB/jiangxin/pull/139)）
- `examples/plugins/run-local.sh` 的 mcp-app 阶段多了 `panel` 一步，在无头浏览器里核对右栏的「界面」页签：自动打开、折叠以后图还在、和对话里那一条同一套把关、收起或关掉以后不再自动开和怎么恢复、切到别的页签时不抢、刷新与空状态、窄窗口不自动开；原有的各步关掉了自动打开。（[#138](https://github.com/CavaiLAB/jiangxin/pull/138)）
- 新增《记忆》一篇：一次会话之内的事由 DSH 管，跨会话的记忆做成平台上的能力；写明已定的七件、提议的做法和待定的事项，都还没有实现。（[#137](https://github.com/CavaiLAB/jiangxin/pull/137)）
- 开源版 Excalidraw 样板可以在不出网的环境里显示界面：`examples/plugins/excalidraw/offline/build.sh` 给钉住的上游版本打补丁，界面打成不加载外部地址的单文件，字体由连接器自己提供，`run-local.sh` 的最后一段在无头浏览器里核对图画得出来、没有往外的请求。（[#136](https://github.com/CavaiLAB/jiangxin/pull/136)）
- 新增插件导入器 `tools/plugin-import`、假连接器 `tools/mock-connector` 和两个社区通行布局的样板插件 `examples/plugins/`：在本机把技能和远程 MCP 服务导进 DSH，`examples/plugins/run-local.sh` 用假模型、假连接器一条命令跑通导入、凭据与界面的整条链，不用真的令牌；假模型多了 `MOCK_CALL` 指令和入参分块。（[#133](https://github.com/CavaiLAB/jiangxin/pull/133)）
- 仓库根新增 `SECURITY.md`：安全问题经 GitHub 的私下报告漏洞提交，不写进公开的 issue 或 PR；写明报告里写什么、我们怎么回应，Kun 的问题去 Kun 的仓库报。（[#134](https://github.com/CavaiLAB/jiangxin/pull/134)）
- CI 新增 `licenses` 工作流：依赖有变动时查根 pnpm 工作区、`distribution/`、`apps/desktop/` 三棵依赖树里第三方包的许可，进产品的包许可不在白名单里、也不在哪一族例外里就不通过，开发用的包只提示；白名单与例外在 `tools/license-allowlist.json`。（[#131](https://github.com/CavaiLAB/jiangxin/pull/131)）
- CI 新增六个工作流：`desktop`（桌面壳的单测与覆盖率阈值）、`distribution`（跟着 DSH 版本走的地方、合成配置与设置锁定的基线）、`vendor`（发行目录里入库的插件包产物与源码对得上）、`egress`（外联检查和基线比）、`checks`（每个 PR 查 shell 脚本的变量写法、扫全部历史里的密钥）、`codeql`（JavaScript/TypeScript 与 C# 的静态安全扫描）；`frontend` 加了覆盖率阈值与认证页的无障碍检查，桌面壳的 `npm test` 在 Node 24 上也能跑了。（[#130](https://github.com/CavaiLAB/jiangxin/pull/130)）
- 新增快速上手：示例插件 `examples/hello-plugin`（班次交接，不进发行目录），`pnpm run dev:plugin` 一条命令在本机起装好它的 Agent 工作区（假模型），`pnpm run new:plugin -- <名字>` 从示例复制出新插件；《快速上手》一篇从装依赖走到做出自己的插件。（[#129](https://github.com/CavaiLAB/jiangxin/pull/129)）
- 外联检查与反向代理验证可以用环境变量换掉镜像、容器和网络名的前缀，和同一台机器上的其他同类检查分开跑；《DSH 更新之后做什么》照实际走过一遍，改了走不通和漏掉的地方。（[#128](https://github.com/CavaiLAB/jiangxin/pull/128)）
- 新增本机联调环境 `tools/dev-env/`：一条命令在本机起真的 Kun（身份服务、网关、模型组件）和假模型，种好演示账号与开放的模型；桌面端新增 `npm run e2e:dev-env`，不开窗口对着它把登录、模型目录、对话和退出走一遍。（[#127](https://github.com/CavaiLAB/jiangxin/pull/127)）
- 新增任务看板：要做的事登记在 `pm/tasks/`，一个任务一个文件，`tools/pm.py` 校验、生成看板页、认领与改状态；CI 新增 `pm` 工作流校验任务文件。（[#126](https://github.com/CavaiLAB/jiangxin/pull/126)）
- 新增版本矩阵：仓库根的 `versions.json` 和《版本矩阵》一篇，记着这一版匠心配哪一版 Kun、DSH 与工具链；`pnpm run check` 第一步核对各处写的版本一致，CI 新增 `contracts` 工作流。（[#124](https://github.com/CavaiLAB/jiangxin/pull/124)）
- 根 README 改成入口，补上快速开始与各目录的说明；新增 `CONTRIBUTING.md`、PR 模板和 `.node-version`，仓库根要求 Node 24.9 以上。（[#122](https://github.com/CavaiLAB/jiangxin/pull/122)）
- 主干上只有根 README、`docs/`、`website/` 或站点工作流变了，才重新发布文档站；每个 PR 仍完整构建检查。（[#119](https://github.com/CavaiLAB/jiangxin/pull/119)）
- 文档写明文档站的公网入口，指向 Kun 文档的链接改到 Kun 的公开使用指南。（[#109](https://github.com/CavaiLAB/jiangxin/pull/109)、[#110](https://github.com/CavaiLAB/jiangxin/pull/110)、[#112](https://github.com/CavaiLAB/jiangxin/pull/112)）
- CI 新增 `frontend` 工作流，对前端工作区跑类型检查、单测与构建，连同微信确认小程序的测试。（[#102](https://github.com/CavaiLAB/jiangxin/pull/102)）
- CI 新增 `workspace` 工作流：改到 Web 端、工作区服务或发行目录的 PR 上，校验本机入口的配置、发布工作区服务、在托管实例的镜像里冒烟。（[#89](https://github.com/CavaiLAB/jiangxin/pull/89)、[#90](https://github.com/CavaiLAB/jiangxin/pull/90)）
- 匠心自有的代码改用 MIT 许可，仓库根加 `LICENSE`；logo 和从它生成的图标不在其内。（[#85](https://github.com/CavaiLAB/jiangxin/pull/85)）
- 文档站只放本仓库的文档；平台文档按阅读顺序重新编号，新增《DSH 与企业级平台的对接》《DSH 更新之后做什么》《在平台上做开发》《遵循的标准》《包与应用的去向》和《设计规范》（底稿）。（[#81](https://github.com/CavaiLAB/jiangxin/pull/81)、[#82](https://github.com/CavaiLAB/jiangxin/pull/82)、[#86](https://github.com/CavaiLAB/jiangxin/pull/86)）
- 新增 `tools/check-shell-vars.mjs`，查 shell 脚本里变量后面紧跟中文或全角标点的写法。（[#68](https://github.com/CavaiLAB/jiangxin/pull/68)）
- 首次加入外联检查 `tests/egress/`、本机的假模型 `tools/mock-model/`、放 DSH 源码补丁的 `patches/` 与 logo 原图 `brand/`。（[#59](https://github.com/CavaiLAB/jiangxin/pull/59)）
