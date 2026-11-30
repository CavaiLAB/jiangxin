#!/usr/bin/env node
/**
 * 从 @jx/brand-theme/palette 生成独立宿主使用的静态品牌配色样式表（brand-palette.css）。
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderBrandPaletteCss } from '../src/standalone/brand-palette.ts'

const outPath = fileURLToPath(new URL('../src/standalone/brand-palette.css', import.meta.url))
writeFileSync(outPath, renderBrandPaletteCss(), 'utf8')
console.log(`已生成 ${outPath}`)
