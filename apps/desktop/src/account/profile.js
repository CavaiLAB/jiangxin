'use strict';

/**
 * 「登录的是谁、在哪个工作空间」这两样展示用的信息从哪来。不依赖 Electron。
 *
 *   - 名字：身份令牌里的 name（平台在换码和续期时都按当下的显示名写）。
 *   - 工作空间：身份令牌里只有租户的编号，没有名字。名字用访问令牌经网关问一次外壳的聚合接口
 *     （GET /api/shell/bootstrap），取里面的 context.tenant.name。问不到不算登录失败，只是不显示工作空间。
 */

const BOOTSTRAP_PATH = '/api/shell/bootstrap';
const REQUEST_TIMEOUT_MS = 8_000;

/**
 * @param {unknown} value
 * @returns {string | null}
 */
function text(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/**
 * @param {Record<string, unknown>} claims 身份令牌里的声明
 * @returns {{ subject: string, name: string | null, tenantId: string | null }}
 */
function identityFromClaims(claims) {
  return { subject: String(claims.sub), name: text(claims.name), tenantId: text(claims.tenant_id) };
}

/**
 * 经网关问工作空间的名字。
 * @param {object} input
 * @param {string} input.gateway 网关的源地址
 * @param {string} input.accessToken
 * @param {string} input.subject 身份令牌里的主体，答复里的要和它一致
 * @param {typeof fetch} input.fetch
 * @returns {Promise<{ name: string | null, status: number | 'error' }>} name 取不到时是 null；status 只用来写日志
 */
async function fetchWorkspace({ gateway, accessToken, subject, fetch: fetchImpl }) {
  let response;
  try {
    response = await fetchImpl(`${gateway}${BOOTSTRAP_PATH}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { name: null, status: 'error' };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return { name: null, status: response.status };
  }
  /** @type {any} */
  let body;
  try {
    body = await response.json();
  } catch {
    return { name: null, status: response.status };
  }
  // 答复说的不是同一个人就不用。
  if (body?.session?.subject !== subject) return { name: null, status: response.status };
  const tenant = body?.context?.tenant;
  const name = text(tenant?.name);
  // 平台取不到名字时拿编号顶替；编号不当名字显示。
  return { name: name !== null && name !== tenant?.id ? name : null, status: response.status };
}

module.exports = { BOOTSTRAP_PATH, identityFromClaims, fetchWorkspace };
