import { test } from 'node:test';
import assert from 'node:assert/strict';
import gateway from '../src/pages-gateway.mjs';

const site = 'https://campus-market-xuz313928.pages.dev';
test('Pages forwards the original front end, admin and API requests to just the bound service', async () => {
  for (const path of ['/', '/admin/', '/mobile/', '/assets/site.js', '/api/categories/tree', '/api/auth/login?from=web']) {
    const request = new Request(site + path, path.includes('login') ? {method:'POST',body:'{}',headers:{'Content-Type':'application/json'}} : {});
    const response = new Response('upstream', {status: path.includes('login') ? 401 : 200});
    const result = await gateway.fetch(request, { MARKET: { fetch(req) { assert.equal(req, request); return response; } } });
    assert.equal(result, response);
  }
});
test('Only fingerprinted public bundles are immutable, never API responses or errors',async()=>{
  for(const path of ['/assets/pages-home.AbcDEF123.js','/admin/assets/index-Bdg3HZBD.js','/mobile/assets/uni.1ef31de5.css','/assets/font-Bdg3HZBD.woff2','/assets/movie-Bdg3HZBD.mp4']){
    for(const [status,policy] of [[200,'public, max-age=0, must-revalidate'],[503,'public'],[200,'private'],[200,'no-store']]){
      const original=new Response('payload',{status,headers:{'Cache-Control':policy,ETag:'"stable"'}})
      const result=await gateway.fetch(new Request(site+path),{MARKET:{fetch:()=>original}})
      assert.equal(result.headers.get('Cache-Control'),status===200&&policy.startsWith('public')?'public, max-age=31536000, immutable':policy)
      assert.equal(result.headers.get('etag'),'"stable"')
      assert.equal(await result.text(),'payload')
    }
  }
  for(const path of ['/api/uploads/a-AbcDEF123.js','/campus-shell.js','/admin/','/static/icons.png','/assets/short.js']){
    const original=new Response('payload',{headers:{'Cache-Control':'public, max-age=0'}})
    assert.equal(await gateway.fetch(new Request(site+path),{MARKET:{fetch:()=>original}}),original)
  }
})

test('Pages blocks preview hosts and keeps path and query on HTTPS redirects', async () => {
  const unknown = await gateway.fetch(new Request('https://preview.example.org/admin/'), {});
  assert.equal(unknown.status, 404);
  const redirect = await gateway.fetch(new Request(site.replace('https:', 'http:') + '/admin/?v=1'), {});
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('Location'), site + '/admin/?v=1');
});
