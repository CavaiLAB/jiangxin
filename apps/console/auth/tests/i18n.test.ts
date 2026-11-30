import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { detectLocale, format } from '../src/i18n/i18n.tsx'
import { enUS, zhCN } from '../src/i18n/messages.ts'

describe('文案', () => {
  it('定位句和 README 开头那一句一字不差', () => {
    // jsdom 环境下 import.meta.url 不是 file: 地址，按测试文件自己的路径找仓库根上的 README。
    const readme = readFileSync(resolve(dirname(expect.getState().testPath ?? ''), '../../../../README.md'), 'utf8')
    const firstParagraph = readme.split(/\n\s*\n/).map(block => block.trim()).find(block => block !== '' && !block.startsWith('#'))
    expect(zhCN['product.taglineLead'] + zhCN['product.taglineRest']).toBe(firstParagraph)
  })

  it('产品名只用「匠心工业智能体平台」，英文用 Jiangxin', () => {
    expect(zhCN['product.name']).toBe('匠心工业智能体平台')
    expect(enUS['product.name']).toBe('Jiangxin')
    // 不出现别的叫法。
    for (const text of Object.values(zhCN)) expect(text).not.toMatch(/匠心智能体平台|匠心平台/)
  })

  it('两种语言的键一样多，占位符一样', () => {
    expect(Object.keys(enUS).sort()).toEqual(Object.keys(zhCN).sort())
    const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
    for (const key of Object.keys(zhCN) as (keyof typeof zhCN)[]) expect(slots(enUS[key]), key).toEqual(slots(zhCN[key]))
  })

  it('不说「您」', () => {
    for (const text of Object.values(zhCN)) expect(text).not.toContain('您')
  })

  it('填值', () => {
    expect(format('请 {wait}后再试', { wait: '5 秒' })).toBe('请 5 秒后再试')
    expect(format('{missing} 原样留着', {})).toBe('{missing} 原样留着')
  })
})

describe('语言', () => {
  it.each([
    [null, ['en-US', 'zh-CN'], 'en-US'],
    [null, ['zh-TW'], 'zh-CN'],
    [null, ['fr-FR', 'en-GB'], 'en-US'],
    [null, ['fr-FR'], 'zh-CN'],
    [null, [], 'zh-CN'],
    ['en-US', ['zh-CN'], 'en-US'],
    ['zh-CN', ['en-US'], 'zh-CN'],
    ['de-DE', ['en-US'], 'en-US'],
  ] as const)('记住的 %s、浏览器 %j → %s', (stored, languages, expected) => {
    expect(detectLocale(stored, languages)).toBe(expected)
  })
})
