/**
 * 写日志之前把凭据值抹掉：值本身和它 URL 编码以后的写法都换成「[已隐去]」。
 */
export function redactSecrets(text: string, secrets: Iterable<string>): string {
  let out = text
  for (const secret of secrets) {
    if (secret.length < 4) continue
    for (const form of new Set([secret, encodeURIComponent(secret)])) out = out.split(form).join('[已隐去]')
  }
  return out
}

/** 把一个错误写成一行文字（只取 message，不带堆栈）。 */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
