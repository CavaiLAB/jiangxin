import { profilePlugin } from '../../tools/compose-profile.mjs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import { CONTENT_SECURITY_POLICY } from './scripts/csp.ts'

// 认证页和 Kun 的身份服务同源：构建产物以 /login/ 为基路径，由身份服务托管。
// 产物里没有任何环境值：接口一律是同源的相对路径，品牌与文案都在源码里。

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const dshPrimitivesEntry = fileURLToPath(new URL('../../packages/platform/src/standalone/dsh-primitives.ts', import.meta.url))
const api = process.env.JX_AUTH_DEV_API ?? 'http://127.0.0.1:5090'
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(api).hostname)) throw new Error('开发代理只许指向本机的身份服务（回环地址）')
const proxy = Object.fromEntries(['/api/identity', '/api/signup', '/connect', '/.well-known'].map(prefix => [prefix, { target: api, changeOrigin: false }]))

/** 构建产物的 index.html 里加一条 meta CSP，只放行同源的脚本、样式、图片与请求（开发服务器要内联脚本，不加）。 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'jx-auth-csp',
    apply: 'build',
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
  root: fileURLToPath(new URL('./auth', import.meta.url)),
  base: '/login/',
  plugins: [profilePlugin(), react(), tailwindcss(), {
    name: 'jx-public-auth-boundary',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const id of Object.keys(chunk.modules)) {
          if (/\/(?:admin|console-workbench|platform\/apps|plugins\/integrations)\//.test(id))
            this.error('认证与账号产物引入管理模块 ' + id)
        }
      }
    },
  }, contentSecurityPolicy()],
  resolve: {
    alias: [{ find: /^@deepseek-ai\/dsh-client-ui-primitives$/, replacement: dshPrimitivesEntry }],
    dedupe: ['react', 'react-dom', 'lucide-react'],
  },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.JX_AUTH_DEV_PORT ?? 5179),
    strictPort: true,
    proxy,
    fs: { allow: [repoRoot] },
  },
  build: {
    outDir: fileURLToPath(new URL('./dist/auth', import.meta.url)),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    // 图片都落成 assets/ 下带哈希的文件，不内联成 data: 地址，CSP 的 img-src 只需放行同源。
    assetsInlineLimit: 0,
  },
})
