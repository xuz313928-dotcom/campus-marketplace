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
test('Pages blocks preview hosts and keeps path and query on HTTPS redirects', async () => {
  const unknown = await gateway.fetch(new Request('https://preview.example.org/admin/'), {});
  assert.equal(unknown.status, 404);
  const redirect = await gateway.fetch(new Request(site.replace('https:', 'http:') + '/admin/?v=1'), {});
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('Location'), site + '/admin/?v=1');
});
