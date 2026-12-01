'use strict';

/**
 * 登录这一块的错误。不依赖 Electron。
 *
 * code 是给程序看的稳定取值，界面按它挑文案；message 只进日志，不含令牌、授权码和带查询串的地址。
 *
 *   not_configured   没有配置平台地址
 *   unavailable      连不上平台，或者平台答的不是预期的格式（可以稍后再试）
 *   no_port          候选的本机端口都被占用
 *   cancelled        用户取消
 *   timeout          等浏览器回调超时
 *   issuer_mismatch  回调或令牌里的发行方不是配置的那个
 *   denied           人在浏览器的确认页上点了「拒绝」（平台回了 access_denied）
 *   rejected         平台明确拒绝了这次请求（detail 里是平台给的错误码）
 *   bad_response     平台的答复缺字段或校验不过
 */
class AccountError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{ detail?: string, cause?: unknown }} [options]
   */
  constructor(code, message, options = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AccountError';
    this.code = code;
    /** 平台给的错误码（只有 rejected 有），不是自由文本。 */
    this.detail = options.detail;
  }
}

/**
 * 平台是不是明确拒绝了（重试没有用）。连不上、超时、答复格式不对都不算。
 * @param {unknown} error
 * @returns {boolean}
 */
function isRejection(error) {
  return error instanceof AccountError && (error.code === 'rejected' || error.code === 'denied');
}

module.exports = { AccountError, isRejection };
