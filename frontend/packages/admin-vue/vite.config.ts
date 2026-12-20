import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
 plugins: [vue()],
 build: {
  rollupOptions: {
   output: {
    // Keep the framework and icon cache independent of administrative page changes.
    manualChunks(id) {
     if (/\/node_modules\/(?:vue|@vue\/[^/]+|@vueuse\/[^/]+|@element-plus\/icons-vue)\//.test(id)) return 'admin-runtime'
    }
   }
  }
 },
 server: { host: '127.0.0.1', port: 8210, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:8200', changeOrigin: true }, '/uploads': { target: 'http://127.0.0.1:8200', changeOrigin: true } } } })