import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/admin/',
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react'] },
  server: { host: '127.0.0.1', fs: { allow: ['../..'] } },
  build: { assetsInlineLimit: 0, target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
})
