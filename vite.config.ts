import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    port: 5174,
    // 走同源代理：验证码依赖的 session cookie 才能正常回传，SSE 也不会被 CORS 拦截
    proxy: {
      '/aicg': {
        target: 'http://127.0.0.1:5002',
        changeOrigin: true
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        entryFileNames: 'js/[name]-[hash].js',
        chunkFileNames: 'js/[name]-[hash].js',
        assetFileNames: (asset) => {
          const name = asset.names[0] ?? asset.originalFileNames[0] ?? ''
          if (name.endsWith('.css')) return 'css/[name]-[hash][extname]'
          if (/\.(woff2?|ttf|otf|eot)$/.test(name)) return 'fonts/[name]-[hash][extname]'
          return 'assets/[name]-[hash][extname]'
        },
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          antd: ['antd', '@ant-design/icons'],
          markdown: ['react-markdown', 'remark-gfm']
        }
      }
    }
  }
})
