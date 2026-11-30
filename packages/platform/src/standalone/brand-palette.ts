import { BRAND_TOKENS, type TokenModes } from '@jx/brand-theme/palette'

/**
 * 将品牌包的 --dsw-* 深浅色变量表渲染为独立宿主使用的静态 CSS。
 */
export function renderBrandPaletteCss(tokens: Readonly<Record<string, TokenModes>> = BRAND_TOKENS): string {
  const entries = Object.entries(tokens)
  const light = entries.map(([name, modes]) => `  ${name}: ${modes.light};`).join('\n')
  const dark = entries.map(([name, modes]) => `  ${name}: ${modes.dark};`).join('\n')
  return [
    '/* 由 packages/platform/scripts/gen-brand-css.mjs 从 plugins/brand-theme/src/client/palette.ts 生成，不要手改。 */',
    'body {',
    light,
    '}',
    '',
    'body[data-ds-dark-theme] {',
    dark,
    '}',
    '',
  ].join('\n')
}
