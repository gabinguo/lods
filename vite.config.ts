import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist/client', emptyOutDir: true },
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
