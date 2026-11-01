import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { readFileSync } from 'node:fs'

// import.meta.dirname, not __dirname: this package is "type": "module", so the
// config is ESM and __dirname does not exist in it. Vite's bundled config loader
// shims it, which is why it worked locally, but the native loader does not — and
// Vite warns that native is becoming the default.
const configDir = import.meta.dirname

const { version } = JSON.parse(
  readFileSync(path.resolve(configDir, './package.json'), 'utf8'),
) as { version: string }

// Vercel exposes the deployed SHA as VERCEL_GIT_COMMIT_SHA; local builds have no
// such variable and report 'unknown'. Frozen into the bundle at build time, which
// is what makes it a reliable answer to "is the push live?" — a stale bundle keeps
// reporting the old SHA rather than silently picking up the new one.
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? 'unknown').slice(0, 7)

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit),
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(configDir, './src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
})
