/** 代理页：界面文档嵌进脚本时的转义，以及代理页脚本本身的形状。 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { proxyPageHtml, scriptStringLiteral } from '../src/host/proxy-page.ts'
import { PROXY_MESSAGE_KEY } from '../src/shared/protocol.ts'

const LINE_SEPARATOR = String.fromCharCode(0x2028)
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029)

/** 各种能提前结束脚本块、开注释、断开字符串的写法。 */
const NASTY = [
  '</script><script>alert(1)</script>',
  '</SCRIPT >',
  '<!-- <script>',
  '-->',
  '<!--',
  `a${LINE_SEPARATOR}b${PARAGRAPH_SEPARATOR}c`,
  '"\'\\`${x}',
  '\u0000\u001f\u007f',
  '</script>',
  '\ud800 孤立的代理项',
  '中文和 emoji 😀',
]

test('转义：结果里没有 <、>、&、行分隔符，按 JS 求值能原样还原', () => {
  for (const text of NASTY) {
    const literal = scriptStringLiteral(text)
    assert.doesNotMatch(literal, /[<>&]/, text)
    assert.ok(!literal.includes(LINE_SEPARATOR) && !literal.includes(PARAGRAPH_SEPARATOR), text)
    assert.equal(runInNewContext(literal), text, text)
  }
})

test('代理页：整页只有一个脚本块；界面文档里的 </script>、<!--、--> 不会跑到页面结构里', () => {
  const app = NASTY.join('\n')
  const page = proxyPageHtml(app)
  // 不分大小写地数：开头的 `<script`、结尾的 `</script` 各只有一处（带属性、带空白的写法也数得到）。
  const lowered = page.toLowerCase()
  assert.equal(lowered.split('<script').length - 1, 1)
  assert.equal(lowered.split('</script').length - 1, 1)
  assert.equal(page.includes('<!--'), false)
  assert.equal(page.includes('-->'), false)
  const script = page.slice(page.indexOf('<script>') + '<script>'.length, page.lastIndexOf('</script>'))
  const literal = /var html = ("(?:[^"\\]|\\.)*");/.exec(script)?.[1]
  assert.ok(literal !== undefined)
  assert.equal(runInNewContext(literal), app)
})

test('代理页脚本：内框带 sandbox="allow-scripts"、用 srcdoc；只认 parent 和内框两种来源；内框 load 超过一次就报告并停止转发', () => {
  const page = proxyPageHtml('<p>x</p>')
  assert.match(page, /frame\.setAttribute\('sandbox', 'allow-scripts'\)/)
  assert.match(page, /frame\.srcdoc = html/)
  assert.match(page, /event\.source === parent/)
  assert.match(page, /event\.source === frame\.contentWindow/)
  assert.match(page, /if \(loads > 1 && !stopped\)/)
  assert.ok(page.includes(JSON.stringify(PROXY_MESSAGE_KEY)))
  assert.match(page, /'inner-navigated'/)
  assert.doesNotMatch(page, /allow-same-origin|allow-popups|allow-top-navigation|allow-forms/)
})
