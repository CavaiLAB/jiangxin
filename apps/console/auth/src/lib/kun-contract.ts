/**
 * 认证页手写的类型和 Kun 公开契约的对应，只在编译期起作用：这个文件只有类型，运行时代码不引用它，不进构建产物。
 *
 * 契约是 Kun 的「个人注册与登录渠道」（Kun 仓库的 contracts/identity/v1/login-channels.openapi.json），按
 * contracts/kun/source.json 里记的版本收进本仓库，类型由 @jx/contracts 生成。重新同步契约以后，对不上的地方在这里报错。
 * 请求体在 api.ts 里组的时候已经用 satisfies 对着契约；这里管的是页面和渠道插件用的那几个类型。
 *
 * 契约里线上的字段名是 snake_case，页面里是 camelCase，按 CamelKeys 一一对应。解析时改了名或换了形状的
 * （challenge_id 叫 id、小程序码解码成 Blob、可选字段取不到时为 null），下面逐条写明怎么对。两个方向都能赋值，才算对上。
 *
 * 账号密码登录、选择工作空间、改密、切换、连接器、确认登录、初始化和开通申请的接口不在 Kun 的公开契约里，这里没有它们，
 * 清单见 contracts/README.md。
 */
import type { components, paths } from '@jx/contracts/kun/identity/v1/login-channels'
import type {
  AssignableTo, CamelKeys, Equal, Expect, JsonRequestBody, JsonResponseBody, OptionalAsNull,
} from '@jx/contracts/type-assert'
import type {
  AuthChannelApi, AuthCodeChallenge, AuthLoginMethods, AuthWechatChallenge, AuthWorkspaceChoice,
} from '@jx/platform/contracts'
import type {
  CodeChallenge, CodeChannel, CodePurpose, CodeRequest, IdentityApi, LoginDirectory, LoginMethodId, LoginMethods, WechatChallenge, WorkspaceChoice,
} from './api.ts'

/** 方法的第一个参数。 */
type Input<F extends (...args: never[]) => unknown> = Parameters<F>[0]
/** 渠道插件拿到的接口不带 clientId：认证流程内核替它补上。 */
type WithoutClient<T> = Omit<T, 'clientId'>

// GET /api/identity/login-methods：渠道插件只接收四个开关，顺序由目录解析器提供。
type LoginMethodsBody = JsonResponseBody<paths['/api/identity/login-methods']['get'], 200>
type LoginFlags = Pick<LoginMethodsBody, 'registration' | 'email' | 'sms' | 'wechat'>
export type LoginMethodsMatches = [
  AssignableTo<LoginFlags, LoginMethods>,
  AssignableTo<LoginMethods, LoginFlags>,
  AssignableTo<LoginFlags, AuthLoginMethods>,
  AssignableTo<AuthLoginMethods, LoginFlags>,
  Expect<Equal<LoginMethodId, LoginMethodsBody['methods'][number]>>,
  Expect<Equal<NonNullable<LoginDirectory['methods']>[number], LoginMethodsBody['methods'][number]>>,
]

// POST /api/identity/codes：发验证码。
type IssueCode = paths['/api/identity/codes']['post']
type CodeRequestBody = JsonRequestBody<IssueCode>
type CodeChallengeBody = JsonResponseBody<IssueCode, 200>
/** 页面解析发码结果时把 challenge_id 叫 id，其余换成 camelCase。 */
type CodeChallengeParsed = { id: CodeChallengeBody['challenge_id']; expiresIn: CodeChallengeBody['expires_in']; retryAfter: CodeChallengeBody['retry_after'] }
export type IssueCodeMatches = [
  AssignableTo<CodeRequest, CamelKeys<CodeRequestBody>>,
  AssignableTo<CamelKeys<CodeRequestBody>, CodeRequest>,
  Expect<Equal<CodeChannel, CodeRequestBody['channel']>>,
  Expect<Equal<CodePurpose, CodeRequestBody['purpose']>>,
  AssignableTo<Input<AuthChannelApi['requestCode']>, WithoutClient<CamelKeys<CodeRequestBody>>>,
  AssignableTo<WithoutClient<CamelKeys<CodeRequestBody>>, Input<AuthChannelApi['requestCode']>>,
  AssignableTo<CodeChallengeParsed, CodeChallenge>,
  AssignableTo<CodeChallenge, CodeChallengeParsed>,
  AssignableTo<CodeChallengeParsed, AuthCodeChallenge>,
  AssignableTo<AuthCodeChallenge, CodeChallengeParsed>,
]

// POST /api/identity/codes/login：验证码登录。契约里另有可选的 captcha（图形验证码），页面现在不发；可选字段不影响两个方向赋值。
type CodeLogin = paths['/api/identity/codes/login']['post']
type CodeLoginBody = JsonRequestBody<CodeLogin>
export type CodeLoginMatches = [
  AssignableTo<Input<IdentityApi['loginWithCode']>, CamelKeys<CodeLoginBody>>,
  AssignableTo<CamelKeys<CodeLoginBody>, Input<IdentityApi['loginWithCode']>>,
  AssignableTo<Input<AuthChannelApi['loginWithCode']>, WithoutClient<CamelKeys<CodeLoginBody>>>,
  AssignableTo<WithoutClient<CamelKeys<CodeLoginBody>>, Input<AuthChannelApi['loginWithCode']>>,
]

// 登录结果：验证码登录和扫码轮询回的都是它。parseSignIn 只认这三种 status，契约多一种、少一种都要改解析。
type SignInBody = JsonResponseBody<CodeLogin, 200>
type SelectWorkspaceBody = Extract<SignInBody, { status: 'selection_required' }>
type ChangePasswordBody = Extract<SignInBody, { status: 'password_change_required' }>
/** 一个可选身份在页面里的样子：可选字段取不到时为 null；页面另算一个 key，不在契约里。 */
type WorkspaceChoiceParsed = OptionalAsNull<CamelKeys<SelectWorkspaceBody['choices'][number]>>
export type SignInMatches = [
  Expect<Equal<SignInBody['status'], 'authenticated' | 'selection_required' | 'password_change_required'>>,
  AssignableTo<SelectWorkspaceBody['ticket'], string>,
  AssignableTo<SelectWorkspaceBody['expires_at'], string>,
  AssignableTo<ChangePasswordBody['ticket'], string>,
  AssignableTo<ChangePasswordBody['expires_at'], string>,
  AssignableTo<WorkspaceChoiceParsed, Omit<WorkspaceChoice, 'key'>>,
  AssignableTo<Omit<WorkspaceChoice, 'key'>, WorkspaceChoiceParsed>,
  AssignableTo<WorkspaceChoiceParsed, Omit<AuthWorkspaceChoice, 'key'>>,
  AssignableTo<Omit<AuthWorkspaceChoice, 'key'>, WorkspaceChoiceParsed>,
]

// POST /api/identity/register/verify：验证邮箱并注册。
type Register = paths['/api/identity/register/verify']['post']
type RegisterBody = JsonRequestBody<Register>
export type RegisterMatches = [
  AssignableTo<Input<IdentityApi['register']>, CamelKeys<RegisterBody>>,
  AssignableTo<CamelKeys<RegisterBody>, Input<IdentityApi['register']>>,
  AssignableTo<Input<AuthChannelApi['registerWithCode']>, WithoutClient<CamelKeys<RegisterBody>>>,
  AssignableTo<WithoutClient<CamelKeys<RegisterBody>>, Input<AuthChannelApi['registerWithCode']>>,
  Expect<Equal<JsonResponseBody<Register, 200>['status'], 'registered'>>,
]

// POST /api/identity/wechat/start：取小程序码。
type StartScan = paths['/api/identity/wechat/start']['post']
type StartScanBody = JsonRequestBody<StartScan>
type ScanBody = JsonResponseBody<StartScan, 200>
/** 页面把 challenge_id 叫 id；qr_image 是 data URL，页面校验以后解码成 Blob 放进 image。 */
type ScanParsed = { id: ScanBody['challenge_id']; expiresIn: ScanBody['expires_in']; image: Blob }
export type WechatStartMatches = [
  AssignableTo<{ clientId: Input<IdentityApi['startWechat']> }, CamelKeys<StartScanBody>>,
  AssignableTo<CamelKeys<StartScanBody>, { clientId: Input<IdentityApi['startWechat']> }>,
  AssignableTo<ScanBody['qr_image'], string>,
  AssignableTo<ScanParsed, WechatChallenge>,
  AssignableTo<WechatChallenge, ScanParsed>,
  AssignableTo<ScanParsed, AuthWechatChallenge>,
  AssignableTo<AuthWechatChallenge, ScanParsed>,
]

// POST /api/identity/wechat/status：轮询扫码结果。pollWechat 认 pending、expired 两种，其余按登录结果解析。
// 另外先认了契约里还没有的 scanned（已扫、等手机上确认，紧凑排版用）；契约加上它以后，下面这条 Equal 会报错，到时把 scanned 写进来。
type PollScan = paths['/api/identity/wechat/status']['post']
type PollScanBody = JsonRequestBody<PollScan>
export type WechatStatusMatches = [
  AssignableTo<Input<IdentityApi['pollWechat']>, CamelKeys<PollScanBody>>,
  AssignableTo<CamelKeys<PollScanBody>, Input<IdentityApi['pollWechat']>>,
  AssignableTo<Input<AuthChannelApi['pollWechat']>, WithoutClient<CamelKeys<PollScanBody>>>,
  AssignableTo<WithoutClient<CamelKeys<PollScanBody>>, Input<AuthChannelApi['pollWechat']>>,
  Expect<Equal<JsonResponseBody<PollScan, 200>['status'], 'pending' | 'expired' | SignInBody['status']>>,
]

// 出错时身份服务回结构化错误（application/problem+json）。IdentityApiError 读 code、status、pointer（没有就取 errors[0].pointer）、
// message（从里面认密码策略的规则），限流时读 Retry-After。
type ErrorBody = components['responses']['Error']['content']['application/problem+json']
type Limited = components['responses']['Limited']
export type ErrorMatches = [
  AssignableTo<ErrorBody['code'], string>,
  AssignableTo<ErrorBody['status'], number>,
  AssignableTo<ErrorBody['message'], string>,
  AssignableTo<NonNullable<ErrorBody['pointer']>, string>,
  AssignableTo<NonNullable<ErrorBody['errors']>[number]['pointer'], string>,
  AssignableTo<Limited['content']['application/problem+json'], ErrorBody>,
  AssignableTo<NonNullable<Limited['headers']['Retry-After']>, number>,
]
