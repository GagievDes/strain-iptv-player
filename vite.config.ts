import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron/simple'
import path from 'node:path'

export default defineConfig(({ mode }) => {
  const web = mode === 'web'

  return {
    // Electron loads dist/index.html via file:// and needs relative assets.
    // GitHub Pages hosts the web build at /strain-iptv-player/.
    base: web ? '/strain-iptv-player/' : './',
    plugins: [
      react(),
      ...(web
        ? []
        : [
            electron({
              main: {
                entry: 'electron/main.ts',
              },
              preload: {
                input: 'electron/preload.ts',
              },
              renderer: {},
            }),
          ]),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: web ? 4173 : 45217,
      strictPort: true,
    },
    build: web
      ? {
          outDir: 'dist-web',
          emptyOutDir: true,
        }
      : undefined,
  }
})
