import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({ plugins: [vue()], server: { host: '127.0.0.1', port: 8210, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:8200', changeOrigin: true }, '/uploads': { target: 'http://127.0.0.1:8200', changeOrigin: true } } } })