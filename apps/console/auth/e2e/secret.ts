import type { Locator } from '@playwright/test'

/**
 * 往口令框里填值，所有填口令的地方都经它。
 *
 * Playwright 的调用日志记着 fill("值")：填不进去（找不到、不可编辑、超时）时，报错信息原样带着口令，会印到终端、
 * 写进报告。这里在填失败时把报错的 message 与 stack 里的口令换成 ***，再抛出去。
 */
export async function fillSecret(field: Pick<Locator, 'fill'>, secret: string): Promise<void> {
  try {
    await field.fill(secret)
  } catch (error) {
    throw redactSecret(error, secret)
  }
}

/** 把报错里的口令（原样的，以及 JSON 转义过的写法）换成 ***。 */
export function redactSecret(error: unknown, secret: string): unknown {
  if (secret === '') return error
  const forms = [...new Set([secret, JSON.stringify(secret).slice(1, -1)])]
  const scrub = (text: string) => forms.reduce((result, form) => result.split(form).join('***'), text)
  if (error instanceof Error) {
    error.message = scrub(error.message)
    if (error.stack) error.stack = scrub(error.stack)
    return error
  }
  return typeof error === 'string' ? scrub(error) : error
}
