import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/admin/',
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react'] },
  server: { host: '127.0.0.1', fs: { allow: ['../..'] } },
  build: { assetsInlineLimit: 0, target: 'es2022' },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    // 链接的组件包与管理端在浏览器和单测里共用同一份 React。
    deps: { optimizer: { client: { enabled: true, include: ['@jx/ui-kit/standalone'] } } },
  },
})
