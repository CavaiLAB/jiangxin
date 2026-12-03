'use strict';

/**
 * 「登录的是谁、在哪个工作空间」这两样展示用的信息从哪来。不依赖 Electron。
 *
 *   - 名字：身份令牌里的 name（平台在换码和续期时都按当下的显示名写；有工作空间的身份，是这个人在该工作空间里的成员显示名）。
 *   - 工作空间：身份令牌里只有租户的编号，没有名字。名字用访问令牌经网关问一次平台表面的外壳目录
 *     （GET /api/capabilities/shell），取里面的 tenant.name；tenant.id 必须等于身份令牌里的 tenant_id。
 *     网关的外壳聚合接口 GET /api/shell/bootstrap 只认浏览器的 Cookie 会话，带访问令牌一律 401（2026-12-01 与真实平台联调实测），不用它。
 *     没有工作空间的身份（平台一侧的账号）不问。问不到不算登录失败，只是不显示工作空间。
 */

const CATALOG_PATH = '/api/capabilities/shell';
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
 * @param {string | null} input.tenantId 身份令牌里的租户编号，答复里的要和它一致；null（平台一侧的账号）时不问
 * @param {typeof fetch} input.fetch
 * @param {AbortSignal} [input.signal]
 * @returns {Promise<{ name: string | null, status: number | 'error' | 'no_tenant' }>} name 取不到时是 null；status 只用来写日志
 */
async function fetchWorkspace({ gateway, accessToken, tenantId, fetch: fetchImpl, signal }) {
  if (tenantId === null) return { name: null, status: 'no_tenant' };
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combined = signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
  let response;
  try {
    response = await fetchImpl(`${gateway}${CATALOG_PATH}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      redirect: 'manual',
      signal: combined,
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
  const tenant = body?.tenant;
  // 答复说的不是令牌里的那个工作空间就不用。
  if (tenant?.id !== tenantId) return { name: null, status: response.status };
  const name = text(tenant?.name);
  // 平台取不到名字时拿编号顶替；编号不当名字显示。
  return { name: name !== null && name !== tenantId ? name : null, status: response.status };
}

module.exports = { CATALOG_PATH, identityFromClaims, fetchWorkspace };
