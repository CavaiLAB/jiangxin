// 由 contracts/scripts/kun-contracts.mjs 生成，不要手改。换 Kun 的版本见 contracts/README.md 的「重新同步」。
// 来源：CavaiLAB/kun 标签 v2026.12.2（提交 ba8c1c53f9b4d0982f7743f13ed4506ff4a7de7f）的 contracts/identity/v1/login-channels.openapi.json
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
         * @description 引导产品登录页按当前部署配置启用渠道。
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
         * 从微信小程序确认登录
         * @description 提交扫码 scene、wx.login 取得的登录凭证和手机号授权凭证。身份服务向微信核验，并匹配已验证手机号。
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
        LoginMethods: {
            registration: boolean;
            email: boolean;
            sms: boolean;
            wechat: boolean;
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
            phone_code: string;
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
            /** @description 问题类型 URI：https://kun.zcclaw.cn/problems/<kind>/<code>；kind 为 protocol 或 business，末段与 code 相同。旧版使用 qian.dev，读取历史记录时也有效。该 URI 是标识符，不要求可解引用。 */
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
        /** @description RFC 6901 JSON Pointer 的 URI 片段形式，可带文档前缀：请求输入写 #/items/0/qty；文件写 <相对路径>#/<pointer>，如 .qian-plugin/plugin.json#/runtime/nuget/0。 */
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
            query?: never;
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
