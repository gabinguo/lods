import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // the renderer and its highlighter make one ~870 kB entry chunk, and the icons (each carries all
  // six of its weights) bring it to ~1 MB; it is served gzipped from loopback and cached for good
  // by its hashed name, so splitting it would buy nothing
  build: { outDir: 'dist/client', emptyOutDir: true, chunkSizeWarningLimit: 1100 },
  // the highlighter's worker loads its engine with import(), which only a module worker can
  worker: { format: 'es' },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4747',
        changeOrigin: true,
        // the server refuses cross-origin writes; vouch only for this dev page's own origin
        configure: (proxy, options) =>
          proxy.on('proxyReq', (req, incoming) => {
            const origin = incoming.headers.origin
            if (origin && origin === `http://${incoming.headers.host}`) req.setHeader('origin', options.target as string)
          }),
      },
    },
  },
})
