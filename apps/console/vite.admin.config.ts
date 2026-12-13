import { profilePlugin } from '../../tools/compose-profile.mjs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const dshPrimitivesEntry = fileURLToPath(new URL('../../packages/platform/src/standalone/dsh-primitives.ts', import.meta.url))

export default defineConfig({
  root: fileURLToPath(new URL('./admin', import.meta.url)),
  base: '/admin/',
  plugins: [profilePlugin(), react(), tailwindcss()],
  resolve: {
    alias: [{ find: /^@deepseek-ai\/dsh-client-ui-primitives$/, replacement: dshPrimitivesEntry }],
    dedupe: ['react', 'react-dom', 'lucide-react'],
  },
  server: { host: '127.0.0.1', fs: { allow: [repoRoot] } },
  build: {
    outDir: fileURLToPath(new URL('./dist/admin', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    target: 'es2022',
  },
})
