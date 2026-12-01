import { BRAND_TOKENS, SCOPED_TOKENS, type TokenModes } from '@jx/brand-theme/palette'

/**
 * 将品牌包的 --dsw-* 深浅色变量表渲染为独立宿主使用的静态 CSS。
 * 独立宿主整页都是匠心自己的页面，所以只在匠心页面范围里生效的变量（SCOPED_TOKENS，深浅色同值）也写在 body 上；
 * 深色那一块也要写一遍：DSH 的深色变量写在 body[data-ds-dark-theme] 上，比单写 body 更具体，不重写会被它盖回去。
 */
export function renderBrandPaletteCss(
  tokens: Readonly<Record<string, TokenModes>> = BRAND_TOKENS,
  scoped: Readonly<Record<string, string>> = SCOPED_TOKENS,
): string {
  const entries = Object.entries(tokens)
  const scopedLines = Object.entries(scoped).map(([name, value]) => `  ${name}: ${value};`)
  const light = [...entries.map(([name, modes]) => `  ${name}: ${modes.light};`), ...scopedLines].join('\n')
  const dark = [...entries.map(([name, modes]) => `  ${name}: ${modes.dark};`), ...scopedLines].join('\n')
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
