import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 统一表单控件外观与焦点态的回归门禁（参照 JNPF form-ui / Input.vue：一个控件只由唯一一层外框绘制边框与焦点环）。
 *
 * 历史根因记录：
 * 1. 全局给 `.jx-content-wrapper input` 画框的选择器特异性过高，压过了复合输入框内部 `.input { border: none }`，
 *    导致外壳画一层框、内部 input 又画一层框（常态“框里套框”）。
 * 2. `console-shell.css` 给 `.console-shell :is(a, button, input, select):focus-visible` 统一加了
 *    `outline: 2px solid var(--jx-accent); outline-offset: 2px`（特异性 0,2,1），点击任何输入框时，外框亮起圆角焦点环，
 *    内部 `<input>` 又叠出一圈直角蓝色矩形框（聚焦态“框里套蓝框”）。
 * 3. 管理端表单纯文本输入框原先直接用 DSH 聊天气泡原子 `<Input>`（固定渲染 `span > input` 双层节点）。
 *
 * 本测试门禁同时锁死以下四条约束：
 * - `console-shell.css` 严禁给文本类 `input`、`select`、`textarea` 或下拉触发按钮施加外扩 `outline`；
 * - 管理端纯文本表单项（`system-params.tsx`、`enterprise-info.tsx` 等）统一采用 `@jx/ui-kit` 单层 `<FormInput>`；
 * - 裸原生控件皮肤必须用 `:where()` 保持元素级特异性，且排除 `[data-slot]` 与 `[class*="_input_"]`；
 * - 所有复合控件内部 `input` 在常态与 `:focus` / `:focus-visible` 下必须强制零边框、零 `outline`、零 `box-shadow`。
 */
const here = dirname(fileURLToPath(import.meta.url))
const consoleShellCss = readFileSync(join(here, '..', 'src', 'console-shell.css'), 'utf8')
const workbenchesCss = readFileSync(join(here, '..', 'src', 'workbenches.css'), 'utf8')
const stylesCss = readFileSync(join(here, '..', 'src', 'styles.css'), 'utf8')
const systemParamsTsx = readFileSync(join(here, '..', '..', '..', '..', 'platform', 'plugins', 'integrations', 'src', 'system-params.tsx'), 'utf8')
const enterpriseInfoTsx = readFileSync(join(here, '..', '..', '..', '..', 'platform', 'plugins', 'integrations', 'src', 'enterprise-info.tsx'), 'utf8')

function rules(css: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = []
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(stripped)) !== null) out.push({ selector: m[1]!.trim(), body: m[2]!.trim() })
  return out
}

describe('统一表单控件外观与焦点态（参照 JNPF 单层外框规范）', () => {
  it('console-shell 全局 focus-visible 严禁给文本 input、select、textarea 或下拉触发器加矩形 outline', () => {
    const focusRules = rules(consoleShellCss).filter(r => r.selector.includes(':focus-visible') && /\boutline\s*:/.test(r.body))
    expect(focusRules.length).toBeGreaterThan(0)
    for (const r of focusRules) {
      expect(r.selector, 'button 必须排除 .jx-select-trigger').toContain(':not(.jx-select-trigger')
      // 剥离 :not(...) 排除项与 checkbox/radio/range 后，绝不允许裸 input、select、textarea 进入全局 outline 规则
      const sanitized = r.selector
        .replace(/:not\([^)]*\)/g, '')
        .replace(/input\[type=(?:checkbox|radio|range)\]/g, '')
      expect(sanitized, `console-shell.css 不得匹配裸 input：${r.selector}`).not.toMatch(/\binput\b/)
      expect(sanitized, `console-shell.css 不得匹配 select：${r.selector}`).not.toMatch(/\bselect\b/)
      expect(sanitized, `console-shell.css 不得匹配 textarea：${r.selector}`).not.toMatch(/\btextarea\b/)
    }
  })

  it('系统参数与企业资料表单采用 @jx/ui-kit 的单层 FormInput，不再使用双层 span > input 包装纯文本框', () => {
    expect(systemParamsTsx).toContain('FormInput')
    expect(systemParamsTsx).not.toMatch(/\bInput\b/)
    expect(enterpriseInfoTsx).toContain('FormInput')
    expect(enterpriseInfoTsx).not.toMatch(/\bInput\b/)
  })

  it('裸原生控件的统一皮肤使用 :where() 元素级特异性，并排除 data-slot 与 DSH _input_', () => {
    const all = [...rules(workbenchesCss), ...rules(stylesCss)]
    const legacy = all.filter(r =>
      /\.jx-(content-wrapper|work-form)\s+:is\([^)]*\binput\b/.test(r.selector) && /\bborder\s*:/.test(r.body),
    )
    expect(legacy.map(r => r.selector)).toEqual([])

    const skin = all.find(r => r.selector.includes('input:where(:not(') && /\bborder\s*:/.test(r.body))
    expect(skin, '找不到裸原生控件的统一皮肤规则').toBeDefined()
    expect(skin!.selector).toContain('[data-slot]')
    expect(skin!.selector).toContain('[class*="_input_"]')
    for (const part of skin!.selector.split(/,(?![^(]*\))/)) {
      expect(part.trim().startsWith(':where('), `选择器必须以 :where() 开头以压低特异性：${part.trim()}`).toBe(true)
    }
  })

  it('所有复合输入框内部 input 在常态与聚焦态均显式清空边框、outline 与 box-shadow', () => {
    const all = rules(workbenchesCss)
    const shell = all.find(r => /span\[class\*="_wrap_"\]:has\(> input\)\s*$/.test(r.selector) && /\bborder\s*:/.test(r.body))
    expect(shell, '找不到 DSH Input 外壳的统一外框规则').toBeDefined()
    expect(shell!.body).toContain('min-height: var(--jx-control-height)')

    const inner = all.find(r => /span\[class\*="_wrap_"\]:has\(> input\)\s*>\s*input\s*$/.test(r.selector))
    expect(inner, '找不到外壳内部 input 的清空规则').toBeDefined()
    for (const decl of ['border: 0', 'padding: 0', 'box-shadow: none', 'outline: none', 'background: transparent']) {
      expect(inner!.body).toContain(decl)
    }

    const focusGuard = all.find(r =>
      r.selector.startsWith('.console-shell :is(') &&
      r.selector.includes('[data-slot=\'form-input-group\'] > input') &&
      r.selector.includes(':is(:focus, :focus-visible)'),
    )
    expect(focusGuard, '找不到 .console-shell 复合输入框内部 input 聚焦零边框兜底规则').toBeDefined()
    expect(focusGuard!.body).toContain('border: 0')
    expect(focusGuard!.body).toContain('outline: none')
    expect(focusGuard!.body).toContain('box-shadow: none')
  })

  it('DSH primitives 的 Input 仍是 span.wrap > input.input 结构（升级 DSH 时核对兜底选择器）', () => {
    const require = createRequire(import.meta.url)
    const pkgDir = dirname(require.resolve('@deepseek-ai/dsh-client-ui-primitives/package.json'))
    const moduleCss = readFileSync(join(pkgDir, 'src', 'Input.module.css'), 'utf8')
    const source = readFileSync(join(pkgDir, 'src', 'Input.tsx'), 'utf8')
    expect(moduleCss).toMatch(/^\.wrap\s*\{/m)
    expect(moduleCss).toMatch(/^\.input\s*\{/m)
    expect(source).toMatch(/<span className=\{clsx\(css\.wrap/)
    expect(source).toMatch(/<input[^>]*className=\{css\.input\}/)
  })

  it('所有输入类控件引用同一组外框令牌', () => {
    expect(workbenchesCss).toMatch(/--jx-control-height:\s*var\(--jx-form-control-height\)/)
    for (const selector of ['.jx-select-trigger', '.jx-input-addon-group']) {
      const match = new RegExp(`^\\${selector} \\{([^}]*)\\}`, 'm').exec(workbenchesCss)
      expect(match, selector).not.toBeNull()
      const body = match![1]!
      expect(body, selector).toContain('var(--jx-control-height)')
      expect(body, selector).toContain('var(--jx-control-radius)')
    }
  })
})
