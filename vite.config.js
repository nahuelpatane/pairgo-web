import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

const root = path.resolve(import.meta.dirname)

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
  ],
  server: {
    watch: {
      // screenshots/docs dropped in the project root aren't part of the app, and on
      // Windows a file open in another program makes the watcher crash with EBUSY
      ignored: (p) => path.dirname(path.resolve(p)) === root && /\.(png|jpe?g|gif|docx|pdf)$/i.test(p),
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
