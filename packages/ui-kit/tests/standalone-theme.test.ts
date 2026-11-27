/**
 * standalone/theme.css 用 Tailwind 编得出来：语义色、圆角、字号指到 tokens.css 的变量；Tailwind 自带的色板清掉了；
 * 带全局重置（这一组给自己占着整个页面的应用用）；standalone 组件里的类名被扫描进来。
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const kitDir = fileURLToPath(new URL('..', import.meta.url))

test('theme.css 编出来的工具类取规范的变量，没有 Tailwind 自带的色板', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jx-ui-kit-standalone-'))
  try {
    const entry = join(dir, 'app.css')
    writeFileSync(entry, [
      '@import "tailwindcss" source(none);',
      `@import ${JSON.stringify(join(kitDir, 'standalone', 'theme.css'))};`,
      '@source inline("bg-primary text-danger rounded-md text-sm bg-red-500 font-mono");',
    ].join('\n'))
    const out = join(dir, 'out.css')
    execFileSync(join(kitDir, 'node_modules', '.bin', 'tailwindcss'), ['-i', entry, '-o', out], { cwd: kitDir, stdio: 'pipe' })
    const css = readFileSync(out, 'utf8')
    assert.match(css, /\.bg-primary\s*\{\s*background-color:\s*var\(--jx-color-brand\)/)
    assert.match(css, /\.text-danger\s*\{\s*color:\s*var\(--jx-color-danger\)/)
    assert.match(css, /\.rounded-md\s*\{\s*border-radius:\s*var\(--jx-radius-md\)/)
    assert.match(css, /\.text-sm\s*\{[^}]*font-size:\s*var\(--jx-text-sm\)/)
    assert.match(css, /\.font-mono\s*\{\s*font-family:\s*var\(--jx-font-mono\)/)
    // 色板清掉了：不在规范里的颜色不生成
    assert.doesNotMatch(css, /\.bg-red-500/)
    assert.doesNotMatch(css, /--color-red-500/)
    // 变量本身也编进来了，深浅两套都在
    assert.match(css, /--jx-color-brand:\s*#bd3f2b/)
    assert.match(css, /prefers-color-scheme:\s*dark/)
    // 全局重置在（和给 DSH 插件的主入口相反）
    assert.match(css, /box-sizing:\s*border-box/)
    // standalone 组件里的类名扫描进来了（按钮的悬停色）
    assert.match(css, /bg-primary-hover/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
