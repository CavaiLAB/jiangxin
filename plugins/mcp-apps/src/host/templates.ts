/**
 * 服务条目里的凭据模板 `${credential:<引用名>}`：语法和 DSH 的一致（dsh-mcp-client/src/templates.ts）。
 *
 * DSH 自己那条连接由 mcpManager 照常展开；界面用的那条连接在这里展开：
 * 每次连接前向凭据服务取值，只放在内存里，不写盘、不进日志。
 */

const TOKEN = /\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}/g
const TOKEN_EXACT = /^\$\{credential:[A-Za-z_][A-Za-z0-9_]*\}$/
const SUSPECT = /\$\{[^}]*\}/g

/** 一个字符串里引用了哪些凭据。 */
export function credentialRefsIn(value: string): string[] {
  return [...value.matchAll(TOKEN)].map(match => match[1] as string)
}

/** 每个 `${…}` 都必须是合格的凭据模板，否则抛错。 */
export function assertTemplateSyntax(value: string, where: string): void {
  for (const occurrence of value.matchAll(SUSPECT)) {
    if (!TOKEN_EXACT.test(occurrence[0])) {
      throw new Error(`jx-mcp-apps：${where} 里的「${occurrence[0]}」不是凭据模板，只认 \${credential:<引用名>}`)
    }
  }
}

/** 展开的结果：要么拿到了全部值，要么列出缺的引用名。 */
export type ResolvedTemplates =
  | { ok: true; url: string; headers: Record<string, string>; secrets: string[] }
  | { ok: false; missing: string[] }

/**
 * 展开地址和请求头里的凭据模板。
 * @param url 服务地址。
 * @param headers 请求头。
 * @param resolve 按引用名取值；取不到返回 undefined。
 */
export async function resolveTemplates(
  url: string,
  headers: Readonly<Record<string, string>>,
  resolve: (ref: string) => Promise<string | undefined>,
): Promise<ResolvedTemplates> {
  const values = new Map<string, string | undefined>()
  const refs = new Set([url, ...Object.values(headers)].flatMap(credentialRefsIn))
  for (const ref of refs) values.set(ref, await resolve(ref))
  const missing = [...refs].filter(ref => values.get(ref) === undefined || values.get(ref) === '')
  if (missing.length > 0) return { ok: false, missing }
  const expand = (value: string): string => value.replace(TOKEN, (_match, ref: string) => values.get(ref) ?? '')
  return {
    ok: true,
    url: expand(url),
    headers: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, expand(value)])),
    secrets: [...values.values()].filter((value): value is string => typeof value === 'string'),
  }
}
