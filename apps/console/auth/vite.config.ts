import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { CONTENT_SECURITY_POLICY } from './scripts/csp.ts'

// 认证页和 Kun 的身份服务同源：构建产物以 /login/ 为基路径，由身份服务托管（见 README「交给身份服务托管」）。
// 产物里没有任何环境值：接口一律是同源的相对路径，品牌与文案都在源码里。

// 本机开发服务器只把账号接口、开通申请的探测和协议端点代理到本机的身份服务，只许回环地址。
const api = process.env.JX_AUTH_DEV_API ?? 'http://127.0.0.1:5090'
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(api).hostname)) throw new Error('开发代理只许指向本机的身份服务（回环地址）')
const proxy = Object.fromEntries(['/api/identity', '/api/signup', '/connect', '/.well-known'].map(prefix => [prefix, { target: api, changeOrigin: false }]))

/** 构建产物的 index.html 里加一条 meta CSP，只放行同源的脚本、样式、图片与请求（开发服务器要内联脚本，不加）。 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'jx-auth-csp',
    apply: 'build',
    // 紧跟在 charset 后面、在任何脚本和样式之前。直接拼进 HTML，引号原样保留（属性值里只有单引号）。
    transformIndexHtml: {
      order: 'post',
      handler: html => {
        const charset = '<meta charset="UTF-8" />'
        if (!html.includes(charset)) throw new Error('index.html 里找不到 charset，没处放 meta CSP')
        return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`)
      },
    },
  }
}

export default defineConfig({
  base: '/login/',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  // 组件来自链接进来的 packages/ui-kit，它的目录下另有一份 React（开发依赖）：都从本应用解析，页面里只有一份。
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react'] },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.JX_AUTH_DEV_PORT ?? 5179),
    strictPort: true,
    proxy,
    // 组件包与 logo 原图在应用目录之外。
    fs: { allow: ['.', fileURLToPath(new URL('../../../packages/ui-kit', import.meta.url)), fileURLToPath(new URL('../../../packages/brand-theme/src/client/assets', import.meta.url)), fileURLToPath(new URL('../../../brand/source', import.meta.url))] },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // 图片都落成 assets/ 下带哈希的文件，不内联成 data: 地址，CSP 的 img-src 只需放行同源。
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    restoreMocks: true,
    // 单测默认不经 Vite 处理 node_modules 里的包，组件包目录下的依赖会直接拿到那边的另一份 React。
    // 让 Vite 处理它们，上面的 dedupe 才管得到，和构建产物一样只有一份 React。
    server: { deps: { inline: [/\/packages\/ui-kit\/node_modules\//] } },
  },
})
