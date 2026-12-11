// 由 contracts/scripts/kun-contracts.mjs 生成，不要手改。换 Kun 的版本见 contracts/README.md 的「重新同步」。
// 来源：CavaiLAB/kun 标签 dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0（提交 dcc863ab7fdf0856753da7f4c1a2b158c5c8ebc0）的 contracts/identity/v1/login-channels.openapi.json
// 生成器：openapi-typescript 7.13.0
export interface paths {
    "/api/identity/login-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 读取可用登录方式
         * @description 引导产品登录页按当前部署配置与登录方式的后台配置（S1-IDP-053）显示登录方式。带上发起登录的客户端，按它登记的端类型分两个登录入口：端类型是 desktop 的客户端（桌面端这类公开客户端的缺省）用客户端入口，其余的、不认识的与不给时用网页入口。开关只决定登录页显示什么，不拦各渠道的接口。匿名可读，响应 no-store。
         */
        get: operations["identity.loginMethods"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/sso/enterprises": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 按企业名称搜索自己配了企业单点登录连接器的企业
         * @description 企业 SSO 的「搜索企业域名」用。登录方式的后台配置里打开了搜索、企业 SSO 在网页或客户端开着时才响应，关着时一律 404，先于限流与参数检查，不区分企业存不存在。只回名称里含关键词、能登录（正常或试用）、自己配了连接器的企业（对全平台开放的连接器不算），最多 10 个，按名称排序；每项只有名称与企业域名（即租户号）。打开以后，任何打开登录页的人都能搜到这些企业的名称。每个来源地址每分钟 30 次，超了 429。匿名可读，响应 no-store。
         */
        get: operations["identity.searchEnterprises"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/codes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 发送验证码
         * @description 验证码绑定客户端、用途和规范化收件地址。个人注册只接受邮箱。响应只返回挑战标识和以秒计的有效期、重发间隔。
         */
        post: operations["identity.issueCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/codes/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 使用验证码登录
         * @description 验证码与发码请求中的客户端及已验证收件地址匹配时，进入统一登录流水线。
         */
        post: operations["identity.signInWithCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/register/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 验证邮箱并注册个人账号
         * @description 验证成功后写入用户名、密码和已验证邮箱。注册不授予企业成员资格或平台管理权限。
         */
        post: operations["identity.register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/wechat/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 获取微信小程序码
         * @description 桌面浏览器发起登录并保留同源浏览器 Cookie。
         */
        post: operations["identity.startWechatScan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/wechat/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 读取桌面扫码结果
         * @description 仅由发起浏览器轮询。待用户确认时返回 pending，失效返回 expired，确认结果只能领取一次。
         */
        post: operations["identity.pollWechatScan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/identity/wechat/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 从微信小程序确认登录（支持首次手机号验证绑定与已绑定微信一键快速登录）
         * @description 提交扫码 scene、wx.login 取得的登录凭证与可选的手机号授权凭证。携带 phone_code 时向微信核验手机号、完成匹配并记录当前小程序 AppId 与 openid 的单向摘要绑定，返回 204；不携带 phone_code 时若后台启用了快速登录且该微信已绑定有效手机号账号，直接完成确认并返回 204，否则保留二维码待确认状态并返回 200 {"status":"phone_required"} 引导小程序请求手机号授权。
         */
        post: operations["identity.confirmWechatScan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @description 登录页按它决定显示哪些方式。email、sms、wechat 与 methods 里有没有对应的方式一致：可用，而且在这个登录入口打开。 */
        LoginMethods: {
            /** @description 个人邮箱自助注册可用 */
            registration: boolean;
            /** @description 邮箱验证码登录可用，且在这个登录入口打开 */
            email: boolean;
            /** @description 手机号验证码登录可用，且在这个登录入口打开 */
            sms: boolean;
            /** @description 微信扫码登录可用，且在这个登录入口打开 */
            wechat: boolean;
            /**
             * @description 登录入口：web 是网页登录页，desktop 是客户端打开的登录窗口
             * @enum {string}
             */
            surface: "web" | "desktop";
            /** @description 这个入口下可用且打开的登录方式，顺序就是登录页上的顺序，第一个是首选；一个都没有时只有 password，免得谁都登录不了 */
            methods: components["schemas"]["LoginMethodId"][];
            sso?: components["schemas"]["LoginSso"];
            terms?: components["schemas"]["LoginTerms"];
            email_policy?: components["schemas"]["LoginEmailPolicy"];
            enterprise?: components["schemas"]["LoginEnterpriseBranding"];
            application?: components["schemas"]["LoginApplicationBranding"];
        };
        /**
         * @description 登录方式：password 账号密码，wechat 微信扫码，sms 手机号验证码，email 邮箱验证码，sso 企业单点登录（连接器）
         * @enum {string}
         */
        LoginMethodId: "password" | "wechat" | "sms" | "email" | "sso";
        /** @description 企业单点登录的设置，只在 methods 里有 sso 时给出 */
        LoginSso: {
            /** @description 默认企业域名（即租户号），登录页预填它；只在它对应的企业能用企业单点登录时给出 */
            default_domain?: string;
            /** @description 企业域名后面显示的后缀（比如 .example.com），只用于显示，不参与登录 */
            domain_suffix?: string;
            /** @description 允许按企业名称搜索（GET /api/identity/sso/enterprises） */
            search_enabled: boolean;
            /** @description 关联的企业邮箱域名列表；用户在邮箱登录输入匹配后缀的邮箱时，登录页可智能引导其切换至企业单点登录 */
            email_domains?: string[];
        };
        /** @description 邮箱验证码登录后缀限制策略；不限制后缀时不给 */
        LoginEmailPolicy: {
            /** @description 是否仅允许白名单内的企业邮箱域名发码与登录 */
            enterprise_only: boolean;
            /** @description 允许的企业邮箱域名（小写，不含 @，如 example.com） */
            allowed_domains: string[];
        };
        /** @description 当前公司已配置的企业公开品牌摘要（不含联系人与电话等内部信息）；未配置时不给 */
        LoginEnterpriseBranding: {
            name: string;
            short_name: string;
            code?: string;
            logo_data_url?: string;
            portal_title: string;
            welcome_message?: string;
        };
        /** @description 动态注册的接入应用公开信息；内置客户端或未传 client_id 时不给 */
        LoginApplicationBranding: {
            client_id: string;
            name: string;
            /** @enum {string} */
            app_kind: "web" | "spa" | "native";
            /** @enum {string} */
            audience_mode: "b2b" | "consumer";
        };
        /** @description 用户服务协议与隐私政策的链接；都没配时不给，登录页不显示协议那一行；只配了一个时只给那一个 */
        LoginTerms: {
            /**
             * Format: uri
             * @description 用户服务协议
             */
            service_url?: string;
            /**
             * Format: uri
             * @description 隐私政策
             */
            privacy_url?: string;
        };
        EnterpriseList: {
            items: components["schemas"]["Enterprise"][];
        };
        /** @description 自己配了企业单点登录连接器的企业 */
        Enterprise: {
            /** @description 企业名称 */
            name: string;
            /** @description 企业域名（即租户号），企业 SSO 发起登录时带它 */
            domain: string;
        };
        CodeRequest: {
            client_id: string;
            /** @enum {string} */
            purpose: "login" | "register";
            /** @enum {string} */
            channel: "email" | "sms";
            identifier: string;
        };
        CodeChallenge: {
            challenge_id: string;
            expires_in: number;
            retry_after: number;
        };
        Captcha: {
            id: string;
            answer: string;
        };
        CodeLogin: {
            client_id: string;
            /** @enum {string} */
            channel: "email" | "sms";
            identifier: string;
            challenge_id: string;
            code: string;
            captcha?: components["schemas"]["Captcha"];
        };
        Register: {
            client_id: string;
            /** Format: email */
            email: string;
            username: string;
            password: string;
            challenge_id: string;
            code: string;
        };
        Registered: {
            /** @enum {string} */
            status: "registered";
        };
        StartScan: {
            client_id: string;
        };
        Scan: {
            challenge_id: string;
            /** @description PNG 或 JPEG 小程序码的 data URL。 */
            qr_image: string;
            expires_in: number;
        };
        PollScan: {
            client_id: string;
            challenge_id: string;
        };
        ConfirmScan: {
            scene: string;
            js_code: string;
            /** @description 首次绑定或未开启快速登录时的微信手机号授权码；已绑定微信一键快速登录时可省略 */
            phone_code?: string;
        };
        ConfirmScanPhoneRequired: {
            /** @enum {string} */
            status: "phone_required";
        };
        Workspace: {
            /** Format: uuid */
            membership_id?: string;
            /** Format: uuid */
            tenant_id?: string;
            tenant_code?: string;
            tenant_name?: string;
            display_name: string;
            platform: boolean;
            tenant_admin: boolean;
        };
        SignedIn: {
            /** @enum {string} */
            status: "authenticated";
            /** Format: uuid */
            tenant_id?: string;
            /** Format: uuid */
            membership_id?: string;
            platform: boolean;
        };
        SelectWorkspace: {
            /** @enum {string} */
            status: "selection_required";
            ticket: string;
            /** Format: date-time */
            expires_at: string;
            choices: components["schemas"]["Workspace"][];
        };
        ChangePassword: {
            /** @enum {string} */
            status: "password_change_required";
            ticket: string;
            /** Format: date-time */
            expires_at: string;
        };
        SignIn: components["schemas"]["SignedIn"] | components["schemas"]["SelectWorkspace"] | components["schemas"]["ChangePassword"];
        ScanStatus: {
            /** @enum {string} */
            status: "pending" | "expired";
        } | components["schemas"]["SignIn"];
        /**
         * ErrorDetail
         * @description Kun 的 RFC 9457 problem+json 错误响应体。媒体类型 application/problem+json。type 区分协议错误与业务错误；code 为错误码目录中登记的稳定错误码；字段错误给出 JSON Pointer。规则见 contracts/v0/README.md「ErrorDetail」。
         */
        ErrorDetail: {
            /** @description 问题类型 URI：https://kun.zcclaw.cn/problems/<kind>/<code>；kind 为 protocol 或 business，末段与 code 相同。旧版使用 kun.dev，读取历史记录时也有效。该 URI 是标识符，不要求可解引用。 */
            type: string;
            /** @description 问题类型的简短摘要（按请求语言本地化），同一 code 不随出现而变。 */
            title: string;
            /** @description HTTP 状态码，与响应状态行一致。业务错误只用 409 / 422，协议错误不用这两个值。 */
            status: number;
            /** @description RFC 9457 通用客户端读取的说明；出现时与 message 相同。 */
            detail?: string;
            /** @description 本次出错的请求路径（URI 引用）。 */
            instance?: string;
            code: components["schemas"]["ErrorDetail.Code"];
            /** @description 面向人与模型的说明（按请求语言本地化），由错误码目录的文案模板渲染。 */
            message: string;
            trace_id: components["schemas"]["ErrorDetail.TraceId"];
            /** @description 出错的输入位置。errors 非空时取 errors[0].pointer。 */
            pointer?: components["schemas"]["ErrorDetail.Pointer"];
            /** @description 该位置允许的取值。errors 非空时取 errors[0].allowed。 */
            allowed?: components["schemas"]["ErrorDetail.Allowed"];
            /** @description 逐项的字段错误（输入校验失败时必有）。 */
            errors?: components["schemas"]["ErrorDetail.FieldError"][];
        } & (unknown & unknown);
        /** @description 稳定错误码：大写下划线，全局唯一，登记在错误码目录（error-catalog.schema.json）。 */
        "ErrorDetail.Code": string;
        /** @description W3C Trace Context 的 trace-id（32 位小写十六进制），与日志、审计、事件信封 trace_parent 中的 trace-id 一致。 */
        "ErrorDetail.TraceId": string;
        /** @description RFC 6901 JSON Pointer 的 URI 片段形式，可带文档前缀：请求输入写 #/items/0/qty；文件写 <相对路径>#/<pointer>，如 .kun-plugin/plugin.json#/runtime/nuget/0。 */
        "ErrorDetail.Pointer": string;
        /** @description 允许的取值（枚举值或可选项），任意 JSON 值。 */
        "ErrorDetail.Allowed": unknown[];
        "ErrorDetail.FieldError": {
            code: components["schemas"]["ErrorDetail.Code"];
            message: string;
            pointer: components["schemas"]["ErrorDetail.Pointer"];
            allowed?: components["schemas"]["ErrorDetail.Allowed"];
        };
    };
    responses: {
        /** @description 结构化错误，按 code 处理。 */
        Error: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ErrorDetail"];
            };
        };
        /** @description 尝试或发送过于频繁。 */
        Limited: {
            headers: {
                /** @description 再次尝试前应等待的秒数。 */
                "Retry-After"?: number;
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ErrorDetail"];
            };
        };
    };
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    "identity.loginMethods": {
        parameters: {
            query?: {
                /** @description 发起登录的客户端（授权请求里的 client_id）。不给、不认识、不能发起授权的客户端都按网页入口。 */
                client_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 渠道可用状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginMethods"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    "identity.searchEnterprises": {
        parameters: {
            query: {
                /** @description 企业名称里的一段文字，去掉首尾空白后 2 到 64 个字；不区分大小写，通配符按字面。 */
                q: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 搜到的企业（可能为空） */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EnterpriseList"];
                };
            };
            /** @description 关键词不合规（INPUT_INVALID，pointer 为 #/q） */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ErrorDetail"];
                };
            };
            /** @description 搜索没打开（NOT_FOUND） */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ErrorDetail"];
                };
            };
            429: components["responses"]["Limited"];
            default: components["responses"]["Error"];
        };
    };
    "identity.issueCode": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CodeRequest"];
            };
        };
        responses: {
            /** @description 验证码发送请求已处理 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CodeChallenge"];
                };
            };
            429: components["responses"]["Limited"];
            default: components["responses"]["Error"];
        };
    };
    "identity.signInWithCode": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CodeLogin"];
            };
        };
        responses: {
            /** @description 当前登录结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignIn"];
                };
            };
            429: components["responses"]["Limited"];
            default: components["responses"]["Error"];
        };
    };
    "identity.register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Register"];
            };
        };
        responses: {
            /** @description 账号已注册 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Registered"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    "identity.startWechatScan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StartScan"];
            };
        };
        responses: {
            /** @description 扫码挑战 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Scan"];
                };
            };
            429: components["responses"]["Limited"];
            default: components["responses"]["Error"];
        };
    };
    "identity.pollWechatScan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PollScan"];
            };
        };
        responses: {
            /** @description 扫码或登录状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScanStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    "identity.confirmWechatScan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConfirmScan"];
            };
        };
        responses: {
            /** @description 该微信尚未绑定企业账号手机号或后台未开启免授权快登，需继续引导手机号验证 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConfirmScanPhoneRequired"];
                };
            };
            /** @description 移动端确认完成，登录结果由电脑浏览器领取 */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            429: components["responses"]["Limited"];
            default: components["responses"]["Error"];
        };
    };
}
