// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { renderBrandPaletteCss } from '../src/standalone/brand-palette.ts'

describe('静态品牌配色表', () => {
  it('brand-palette.css 与 @jx/brand-theme/palette 保持完全同步', () => {
    const file = fileURLToPath(new URL('../src/standalone/brand-palette.css', import.meta.url))
    const actual = readFileSync(file, 'utf8')
    expect(actual).toBe(renderBrandPaletteCss())
  })
})
