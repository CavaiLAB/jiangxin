/**
 * 代理页：view 路由下发的不是界面文档本身，而是这一页。
 *
 * 结构：宿主页（DSH 的页面）→ 代理页（iframe，sandbox="allow-scripts"，响应头 CSP 以 `sandbox allow-scripts` 打头，
 * 落在不透明的源里）→ 内框（代理页用 srcdoc 建的 iframe，sandbox="allow-scripts"，放界面文档）。
 *
 * 为什么要多这一层：界面导航到别的页面时，新页面可以挂一个永不返回的子资源，让外框的 load 永远只有一次，
 * 宿主页数 load 次数就发现不了，新页面发来的消息 source 还是同一个框、origin 还是 'null'。
 * 有了代理页，内框往哪里导航由代理页的 CSP 管（frame-src，没有放开的 frame 域名时是 'none'）：
 * 往外导航一律被拦下、请求发不出去；被拦以后内框换成出错页、再触发一次 load，代理页数得到，
 * 就通知宿主页并停止转发，宿主页拆框。内框是 srcdoc，继承代理页的 CSP，界面要的域名照样写在代理页的响应头里。
 *
 * 代理页的脚本越小越好：只认 parent 和内框两种来源，原样转发；内框 load 超过一次就发一条控制消息、不再转发。
 */
import { PROXY_MESSAGE_KEY } from '../shared/protocol.ts'

/**
 * 把一段文字写成能直接放进 `<script>` 里的 JS 字符串字面量：JSON 的写法，再把 `<`、`>`、`&`、U+2028、U+2029
 * 换成 \uXXXX。这样里面不会出现 `</script>`、`<!--`、`-->`，也不会出现能断开字符串的行分隔符。
 * @param text 任意文字（界面文档）。
 */
export function scriptStringLiteral(text: string): string {
  return JSON.stringify(text).replace(/[<>&\u2028\u2029]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

/** 代理页的脚本：界面文档的字面量拼在开头。 */
function proxyScript(literal: string): string {
  const key = JSON.stringify(PROXY_MESSAGE_KEY)
  return [
    '(function () {',
    `  var html = ${literal};`,
    "  var frame = document.createElement('iframe');",
    "  frame.setAttribute('sandbox', 'allow-scripts');",
    "  frame.setAttribute('allow', '');",
    "  frame.setAttribute('referrerpolicy', 'no-referrer');",
    '  var loads = 0;',
    '  var stopped = false;',
    "  frame.addEventListener('load', function () {",
    '    loads += 1;',
    '    if (loads > 1 && !stopped) {',
    '      stopped = true;',
    `      var message = {}; message[${key}] = 'inner-navigated';`,
    "      parent.postMessage(message, '*');",
    '    }',
    '  });',
    "  window.addEventListener('message', function (event) {",
    '    if (stopped || event.source === null) return;',
    '    if (event.source === parent) {',
    '      var target = frame.contentWindow;',
    "      if (target !== null) target.postMessage(event.data, '*');",
    '    } else if (event.source === frame.contentWindow) {',
    "      parent.postMessage(event.data, '*');",
    '    }',
    '  });',
    '  frame.srcdoc = html;',
    '  document.body.appendChild(frame);',
    '})();',
  ].join('\n')
}

/**
 * 代理页的 HTML。
 * @param appHtml 界面文档（已经查过 MIME 类型和大小）。
 */
export function proxyPageHtml(appHtml: string): string {
  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">',
    '<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;border:0;width:100%;height:100%}</style>',
    '</head><body>',
    `<script>${proxyScript(scriptStringLiteral(appHtml))}</script>`,
    '</body></html>',
  ].join('\n')
}
