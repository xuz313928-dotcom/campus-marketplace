import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  define:{__CAMPUS_WEB__:JSON.stringify(process.env.CAMPUS_WEB==='true')},
  resolve: { alias: { '@campus/department-home': fileURLToPath(new URL(process.env.UNI_PLATFORM&&process.env.UNI_PLATFORM!=='h5'?'./src/web/disabled-home.js':'./src/web/DepartmentHome.vue', import.meta.url)), '@campus/web-bootstrap': fileURLToPath(new URL(process.env.CAMPUS_WEB === 'true' ? './src/web/bootstrap.js' : './src/web/disabled.js', import.meta.url)) } },
  // A delayed cover request must not cost the homepage its opening frame.
  build:{assetsInlineLimit(file){if(file.endsWith('ride-preview.webp'))return true;}},
  plugins: [uni(), process.env.CAMPUS_WEB==='true' && {
    name:'campus-product-start',
    transformIndexHtml(html,{bundle}) {
      if (process.env.VITE_API_BASE_URL && process.env.VITE_API_BASE_URL!=='/api') return [];
      // Resolve the landing page's hashed file at build time. Preload only that
      // chunk, leaving all other pages behind their normal dynamic imports.
      const entries={};
      for(const name of Object.keys(bundle||{})){
        const key=name.match(/^assets\/(pages-[\w-]+)\.[\w-]+\.js$/)?.[1];
        if(key)entries[key]='/'+name;
      }
      const cover=Object.keys(bundle||{}).find(name=>/^assets\/edition-ride-[\w-]+\.webp$/.test(name));
      const cue=Object.keys(bundle||{}).find(name=>/^assets\/startup-cue-[\w-]+\.mp3$/.test(name));
      const children=readFileSync(new URL('./src/web/early-product.js',import.meta.url),'utf8')
        .replace('/* page entries */{}',JSON.stringify(entries))
        .replace("/* opening sound */''",JSON.stringify(cue?'/'+cue:''))
        .replace("/* home image */''",JSON.stringify(cover?'/'+cover:''));
      const initialStyle='@media(min-width:1024px){#app:empty::before{content:"Campus Market";display:grid;place-content:center;min-height:100vh;font:400 clamp(36px,4.5vw,72px)/1.1 Georgia,serif;letter-spacing:-.035em;color:#de0026}}'
        +'@media(prefers-reduced-motion:no-preference){html[data-home-entry] #app:empty::before{content:"";display:block;min-height:100vh;background:#050506 url(/static/branding/campus.svg) no-repeat center/64px 64px}}';
      return html.replace('<meta charset="UTF-8" />','').replace('<head>',()=>`<head><meta charset="UTF-8" /><style>${initialStyle}</style><script>${children}</script>`);
    }
  }, {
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
