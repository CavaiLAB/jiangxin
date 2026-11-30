/**
 * 构建产物里的 meta CSP。身份服务对 /login 下的响应另发 frame-ancestors 'none'（meta 里写不了这一条）。
 *
 * 只放行同源：脚本与样式都是 assets/ 下的文件，没有内联脚本和内联样式；图片使用同源品牌与插画资源；请求只发给同源的
 * 账号接口；页面里没有表单提交，form-action 也只许同源。scripts/verify-dist.mjs 构建后核对产物守这几条。
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "object-src 'none'",
].join('; ')
