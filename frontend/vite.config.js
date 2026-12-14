import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// API target is configurable so the dev server also works in Codespaces / containers.
const API = process.env.VITE_API_PROXY || 'http://localhost:8000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true, // listen on all interfaces (Codespaces / Docker port forwarding)
    allowedHosts: ['localhost', '.app.github.dev', '.githubpreview.dev'],
    proxy: { '/api': API, '/health': API, '/metrics': API },
  },
  preview: { port: 4173, host: true, proxy: { '/api': API, '/health': API } },
  build: {
    chunkSizeWarningLimit: 1100, // the lazily loaded 3D globe chunk (three.js) is ~1 MB
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'charts', test: /node_modules[\\/](recharts|d3-|victory-vendor)/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
})
