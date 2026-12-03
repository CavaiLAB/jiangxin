/** CSS 模块：构建时编成类名表（见 @jx/plugin-build）。 */
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>
  export default classes
}
