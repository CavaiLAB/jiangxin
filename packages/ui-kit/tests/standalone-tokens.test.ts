/**
 * standalone/tokens.css 的两条规矩：
 *   1. 深色写了两遍（跟系统、强制深色），两段要一字不差，浅色和深色给的是同一组变量；
 *   2. 文字、控件边框、焦点框和底色的对比度达到 WCAG 2.2 的门槛：文字 4.5:1，控件边界与焦点框 3:1。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../standalone/tokens.css', import.meta.url), 'utf8')

/** 一段声明块里的 --jx-color-*。 */
function colors(block: string): Map<string, string> {
  return new Map([...block.matchAll(/(--jx-color-[a-z-]+):\s*(#[0-9a-f]{6});/g)].map(m => [m[1]!, m[2]!]))
}

/** 选择器后面的第一个声明块。 */
function blockAfter(marker: string, from = 0): string {
  const start = css.indexOf(marker, from)
  assert.notEqual(start, -1, `tokens.css 里找不到 ${marker}`)
  const open = css.indexOf('{', start + marker.length - 1)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

const light = colors(blockAfter('/* 浅色（缺省）。 */\n:root {'))
const darkBySystem = colors(blockAfter(':root:not([data-theme="light"]) {'))
const darkForced = colors(blockAfter(':root[data-theme="dark"] {'))

test('深色的两段一字不差，浅色和深色给的是同一组变量', () => {
  assert.ok(light.size >= 20, `浅色只读到 ${light.size} 个颜色变量`)
  assert.deepEqual([...darkBySystem.entries()], [...darkForced.entries()])
  assert.deepEqual([...darkBySystem.keys()].sort(), [...light.keys()].sort())
})

function channel(value: number): number {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => channel(Number.parseInt(hex.slice(i, i + 2), 16))) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** [前景, 底色, 门槛]：文字 4.5，控件边界、焦点框、点缀 3。 */
const PAIRS: readonly [string, string, number][] = [
  ['text', 'bg', 4.5], ['text', 'surface', 4.5], ['text', 'surface-sunken', 4.5], ['text', 'hover', 4.5],
  ['text-muted', 'bg', 4.5], ['text-muted', 'surface', 4.5], ['text-muted', 'surface-sunken', 4.5],
  ['text-subtle', 'bg', 4.5], ['text-subtle', 'surface', 4.5],
  ['on-brand', 'brand', 4.5], ['on-brand', 'brand-hover', 4.5],
  ['link', 'bg', 4.5], ['link', 'surface', 4.5],
  ['danger', 'danger-surface', 4.5], ['danger', 'bg', 4.5], ['danger', 'surface', 4.5],
  ['warning', 'warning-surface', 4.5], ['warning', 'bg', 4.5],
  ['success', 'success-surface', 4.5], ['success', 'bg', 4.5],
  ['border-strong', 'bg', 3], ['border-strong', 'surface', 3], ['border-strong', 'surface-sunken', 3],
  ['focus', 'bg', 3], ['focus', 'surface', 3], ['focus', 'surface-sunken', 3],
  ['brand', 'bg', 3],
  ['panel-text', 'panel', 4.5], ['panel-muted', 'panel', 4.5], ['panel-focus', 'panel', 3], ['signal', 'panel', 3],
]

for (const [mode, palette] of [['浅色', light], ['深色', darkBySystem]] as const) {
  test(`${mode}：文字、边界与焦点框的对比度过 WCAG 2.2 的门槛`, () => {
    const failures = PAIRS.flatMap(([fg, bg, min]) => {
      const a = palette.get(`--jx-color-${fg}`); const b = palette.get(`--jx-color-${bg}`)
      assert.ok(a && b, `缺少 --jx-color-${fg} 或 --jx-color-${bg}`)
      const ratio = contrast(a, b)
      return ratio >= min ? [] : [`${fg} / ${bg}：${ratio.toFixed(2)}，要 ${min}`]
    })
    assert.deepEqual(failures, [])
  })
}
