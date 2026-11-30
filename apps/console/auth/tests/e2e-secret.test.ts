import { describe, expect, it } from 'vitest'
import { fillSecret } from '../e2e/secret.ts'

/** 照 Playwright 填失败时的样子造一个报错：调用日志里原样记着 fill("值")。 */
function playwrightLikeError(value: string): Error {
  const error = new Error(`locator.fill: Timeout 15000ms exceeded.\nCall log:\n  - waiting for getByLabel('密码', { exact: true })\n  -   fill("${value}")\n`)
  error.stack = `${error.message}\n    at fillLogin (support.ts:120:3)`
  return error
}

describe('端到端测试填口令的助手', () => {
  it('填成功：照原样填进去', async () => {
    const filled: string[] = []
    await fillSecret({ fill: async value => { filled.push(value) } }, 'Jx-sample-value')
    expect(filled).toEqual(['Jx-sample-value'])
  })

  it('填失败：报错的 message 与 stack 里口令换成 ***，再抛出去', async () => {
    const secret = 'Jx-sample-value'
    const failure = fillSecret({ fill: async () => { throw playwrightLikeError(secret) } }, secret)
    const error = await failure.then(() => null, (caught: unknown) => caught)
    expect(error).toBeInstanceOf(Error)
    const { message, stack } = error as Error
    expect(message).not.toContain(secret)
    expect(stack).not.toContain(secret)
    expect(message).toContain('fill("***")')
    expect(message).toContain('locator.fill: Timeout 15000ms exceeded.')
    expect(stack).toContain('fill("***")')
  })

  it('口令里有引号、反斜杠：转义过的写法也换掉', async () => {
    const secret = 'a"b\\c'
    const escaped = JSON.stringify(secret).slice(1, -1)
    const original = new Error(`raw ${secret} escaped ${escaped}`)
    const error = await fillSecret({ fill: async () => { throw original } }, secret).then(() => null, (caught: unknown) => caught)
    expect((error as Error).message).toBe('raw *** escaped ***')
  })
})
