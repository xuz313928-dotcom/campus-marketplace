import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdir, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import {publishImages} from './catalog-images.mjs';
import {stageAssetRelease} from './asset-retention.mjs';
import {assertH5ApiImports} from './h5-api-imports.mjs';

const cloudRoot = fileURLToPath(new URL('../', import.meta.url));
const projectRoot = path.resolve(cloudRoot, '..');
const assetsRoot = path.join(cloudRoot, 'dist', 'assets');
const mobileRoot = path.join(projectRoot, 'frontend/packages/mobile');
const adminRoot = path.join(projectRoot, 'frontend/packages/admin-vue');
const mobileRequire = createRequire(path.join(mobileRoot, 'package.json'));
const adminRequire = createRequire(path.join(adminRoot, 'package.json'));
const {babelParse}=mobileRequire('vue/compiler-sfc');

// Output only into the cloud version. Local frontend defaults and dist remain untouched.
async function verifyBoundary(directory) {
  await mkdir(directory, { recursive: true });
  const actualRoot = await realpath(cloudRoot);
  const actual = await realpath(directory);
  const relative = path.relative(actualRoot, actual);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('云端输出目录超出 cloudflare 边界');
  return actual;
}
function run(label, cli, args, cwd, additions = {}) {
  console.log(`构建 ${label}`);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], {
      cwd, windowsHide: true, stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'production', VITE_API_BASE_URL: '/api', ...additions },
    });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${label} 构建失败 (${code})`)));
  });
}
async function atomicJSON(filename, value) {
  const text = JSON.stringify(value, null, 2) + '\n';
  JSON.parse(text);
  const temporary = filename + '.tmp';
  await writeFile(temporary, text);
  JSON.parse(await readFile(temporary, 'utf8'));
  await rename(temporary, filename);
}
async function listFiles(directory) {
  const result = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (item.isSymbolicLink()) throw new Error('部署产物不允许符号链接');
    const full = path.join(directory, item.name);
    if (item.isDirectory()) result.push(...await listFiles(full));
    else if (item.isFile()) result.push(full);
  }
  return result;
}
await verifyBoundary(assetsRoot);
if (!process.argv.includes('--verify-only')) {
const uni = path.join(path.dirname(mobileRequire.resolve('@dcloudio/vite-plugin-uni/package.json')), 'bin/uni.js');
await run('电脑网页端', uni, ['build', '--base', '/', '--outDir', assetsRoot], mobileRoot,
  { CAMPUS_WEB: 'true', VITE_WEB_PORTAL: 'true', UNI_OUTPUT_DIR: assetsRoot, UNI_H5_BASE: '/' });
const mobileOutput = path.join(assetsRoot, 'mobile');
await verifyBoundary(mobileOutput);
await run('H5 学生端', uni, ['build', '--base', '/mobile/', '--outDir', mobileOutput], mobileRoot,
  { CAMPUS_WEB: 'false', VITE_WEB_PORTAL: 'false', UNI_OUTPUT_DIR: mobileOutput, UNI_H5_BASE: '/mobile/' });
const adminOutput = path.join(assetsRoot, 'admin');
await verifyBoundary(adminOutput);
const adminVite = path.join(path.dirname(adminRequire.resolve('vite/package.json')), 'bin/vite.js');
const vueTsc = path.join(path.dirname(adminRequire.resolve('vue-tsc/package.json')), 'bin/vue-tsc.js');
await run('后台类型检查', vueTsc, ['--noEmit'], adminRoot);
await run('管理后台', adminVite, ['build', '--config', path.join(cloudRoot, 'config/admin.vite.mjs'), '--base', '/admin/', '--outDir', adminOutput, '--emptyOutDir'], adminRoot);
}

// Warm only the public entry point the visitor opened. Version the browser
// cache with the entry documents, so a release can retire obsolete bundles.
const entries={}
const register=`<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('/campus-shell.js').then(()=>navigator.serviceWorker.ready).then(r=>r.active?.postMessage('warm')).catch(()=>{})}</script>`
const workerSource=await readFile(path.join(cloudRoot,'src/shell-worker.js'),'utf8')
const fingerprint=createHash('sha256').update(workerSource)
async function writeBuiltText(file,content){
  const tmp=file+'.tmp'
  await writeFile(tmp,content)
  if(await readFile(tmp,'utf8')!==content)throw Error('Incomplete shell build')
  await rename(tmp,file)
}
for(const prefix of ['/','/admin/','/mobile/']){
  const file=path.join(assetsRoot,prefix,'index.html')
  let html=await readFile(file,'utf8')
  if(!process.argv.includes('--verify-only')){
    if(prefix==='/'){
      const images=await publishImages(assetsRoot)
      if(images){
        const marker='/* catalog images */null'
        if(!html.includes(marker))throw Error('Missing desktop image index hook')
        html=html.replace(marker,()=>JSON.stringify(images).replaceAll('<','\\u003c'))
      }
    }
    html=html.replace('</head>',register+'</head>')
    await writeBuiltText(file,html)
  }
  if(!html.includes(register))throw Error('Missing shell registration '+prefix)
  fingerprint.update(html)
  entries[prefix]=[...html.matchAll(/(?:src|href)=["'](\/(?:mobile\/|admin\/)?assets\/[\w.-]+\.(?:js|css))["']/g)].map(m=>m[1])
}
const swPath=path.join(assetsRoot,'campus-shell.js')
const source=`const CACHE="campus-shell-${fingerprint.digest('hex').slice(0,16)}", ENTRIES=${JSON.stringify(entries)};\n${workerSource}`
if(!process.argv.includes('--verify-only'))await writeBuiltText(swPath,source)
if(await readFile(swPath,'utf8')!==source)throw Error('Stale shell worker')

// Directly served Worker Assets do not infer MIME types from every uploaded
// extension. Keep the public entry documents and bundles browser-readable.
await writeFile(path.join(assetsRoot, '_headers'), [
  '/index.html',
  '  Content-Type: text/html; charset=utf-8',
  '/mobile/index.html',
  '  Content-Type: text/html; charset=utf-8',
  '/admin/index.html',
  '  Content-Type: text/html; charset=utf-8',
  '/assets/*.js',
  '  Content-Type: application/javascript; charset=utf-8',
  '/assets/*.css',
  '  Content-Type: text/css; charset=utf-8',
  '/mobile/assets/*.js',
  '  Content-Type: application/javascript; charset=utf-8',
  '/mobile/assets/*.css',
  '  Content-Type: text/css; charset=utf-8',
  '/admin/assets/*.js',
  '  Content-Type: application/javascript; charset=utf-8',
  '/admin/assets/*.css',
  '  Content-Type: text/css; charset=utf-8',
  ''
].join('\n'));

const manifest = {};
let totalBytes = 0;
for (const full of await listFiles(assetsRoot)) {
  const name = '/' + path.relative(assetsRoot, full).split(path.sep).join('/');
  if (/(?:^|\/)(?:\.env[^/]*|\.dev\.vars|\.git|\.runtime)(?:\/|$)|\.(?:map|pem|key|p12|jks)$/i.test(name)) {
    throw new Error('部署产物含不应公开的文件：' + name);
  }
  const bytes = await readFile(full);
  if(name.endsWith('.js')&&!name.startsWith('/admin/'))assertH5ApiImports(bytes.toString('utf8'),babelParse,name);
  if (bytes.byteLength > 25 * 1024 * 1024) throw new Error('单个静态资源超过 Workers 上限：' + name);
  if (/\.(?:js|html)$/.test(name) && /https?:\/\/(?:localhost|127\.0\.0\.1):(?:8200|8210|8220|8240)(?:\/|$)/.test(bytes.toString('utf8'))) throw new Error('部署产物仍引用本机应用地址：' + name);
  manifest[name] = { hash: createHash('sha256').update(bytes).digest('hex').slice(0, 32), size: bytes.byteLength };
  totalBytes += bytes.byteLength;
}
for (const [entry, prefix] of [['/index.html','/'], ['/mobile/index.html','/mobile/'], ['/admin/index.html','/admin/']]) {
  const html = await readFile(path.join(assetsRoot, entry), 'utf8');
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
    const url = match[1];
    if (/^(?:https?:|data:|#)/.test(url)) continue;
    const target = new URL(url, 'https://cloud.invalid' + entry).pathname;
    const shared = target.startsWith('/static/') && manifest[target] && manifest[prefix + target.slice(1)]?.hash === manifest[target].hash;
    if (!target.startsWith(prefix) && !shared) throw new Error(`${entry} 资源路径越界：${url}`);
    if (!manifest[decodeURIComponent(target)]) throw new Error(`${entry} 引用了缺失资源：${url}`);
  }
}
await atomicJSON(path.join(cloudRoot, 'dist', 'assets-manifest.json'), manifest);
await stageAssetRelease(cloudRoot,manifest);
await atomicJSON(path.join(cloudRoot, 'dist', 'frontend-build.json'), {
  builtAt: new Date().toISOString(), apiBase: '/api', files: Object.keys(manifest).length,
  totalBytes, entries: ['/', '/mobile/', '/admin/'],
  scope: 'FRONTEND_BUILD_ONLY', deployed: false,
});
console.log(`三端云端构建完成：${Object.keys(manifest).length} 个资源，${(totalBytes / 1024 / 1024).toFixed(2)} MB；发布状态见 cloudflare/deployment.json。`);
