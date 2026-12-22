import { svelte } from '@sveltejs/vite-plugin-svelte'
import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [svelte()],
  // Every `@tauri-apps/api/core` import of the app goes through src/lib/ipc.ts, where the guided tour keeps its demo away from Rust.
  resolve: { alias: [{ find: /^@tauri-apps\/api\/core$/, replacement: fileURLToPath(new URL('./src/lib/ipc.ts', import.meta.url)) }] },
  clearScreen: false,
  test: {
    css: { include: [/app\.css/] },
    exclude: [...configDefaults.exclude, '.claude/**'],
    projects: [
      { extends: true, test: { name: 'node', exclude: [...configDefaults.exclude, '.claude/**', '**/*.svelte.test.ts'] } },
      { extends: true, resolve: { conditions: ['browser'] }, test: { name: 'dom', include: ['src/**/*.svelte.test.ts'], environment: 'happy-dom' } },
    ],
  },
  build: { rolldownOptions: { input: { main: 'index.html', splash: 'splash.html' } } },
  cacheDir: process.env.SQUADRON_VITE_CACHE ?? 'node_modules/.vite',
  server: {
    port: 5173,
    strictPort: true,
    headers: { 'Cache-Control': 'no-store' },
    watch: { ignored: ['**/src-tauri/**'] },
  },
})
