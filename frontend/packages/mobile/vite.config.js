import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  define:{__CAMPUS_WEB__:JSON.stringify(process.env.CAMPUS_WEB==='true')},
  resolve: { alias: { '@campus/department-home': fileURLToPath(new URL(process.env.UNI_PLATFORM&&process.env.UNI_PLATFORM!=='h5'?'./src/web/disabled-home.js':'./src/web/DepartmentHome.vue', import.meta.url)), '@campus/web-bootstrap': fileURLToPath(new URL(process.env.CAMPUS_WEB === 'true' ? './src/web/bootstrap.js' : './src/web/disabled.js', import.meta.url)) } },
  plugins: [uni(), {
    name: 'campus-h5-pnpm-resolution',
    enforce: 'post',
    config() { return { resolve: { preserveSymlinks: false } }; },
  }],
  server: {
    host: '127.0.0.1',
    port: process.env.CAMPUS_WEB === 'true' ? 8240 : 8220,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:8200', changeOrigin: true } },
  },
});
