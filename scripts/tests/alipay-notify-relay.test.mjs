import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createNotifyRelay, NOTIFY_PATH} from '../alipay-notify-relay.mjs';
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const close = server => new Promise(resolve => {server.close(resolve);server.closeAllConnections();});
async function fixture(t, handler = (_req, res) => res.end('success')) {
  const calls = [];
  const backend = http.createServer(async (req, res) => {
    const chunks=[];for await(const chunk of req) chunks.push(chunk);
    calls.push({method:req.method,url:req.url,headers:req.headers,body:Buffer.concat(chunks).toString()});
    handler(req, res);
  });
  const backendPort=await listen(backend), relay=createNotifyRelay({upstreamPort:backendPort}), port=await listen(relay);
  t.after(async()=>{await close(relay);await close(backend);});
  return {url:`http://127.0.0.1:${port}`,calls};
}
const form = body => ({method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body});

test('Only the exact notification POST route reaches the backend', async t => {
  const f=await fixture(t);
  for(const path of ['/','/api/auth/login','/admin','/api/actuator/health',NOTIFY_PATH+'?url=http://example.com',NOTIFY_PATH+'/', '/api/payment/alipay/%6eotify']) {
    const r=await fetch(f.url+path,form('test=1'));assert.equal(r.status,404);await r.text();
  }
  const r=await fetch(f.url+NOTIFY_PATH);assert.equal(r.status,404);await r.text();assert.equal(f.calls.length,0);
});
test('Form body is preserved; credentials and client forwarding headers are not forwarded',async t=>{
  const f=await fixture(t), input=form('out_trade_no=UNIT-TEST&sign=a%2Bb%3D');
  input.headers.authorization='Bearer test-only';input.headers.cookie='test-only=value';input.headers['x-forwarded-host']='example.com';
  const r=await fetch(f.url+NOTIFY_PATH,input);assert.equal(r.status,200);assert.equal(await r.text(),'success');
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].body,input.body);assert.equal(f.calls[0].url,NOTIFY_PATH);
  for(const name of ['authorization','cookie','x-forwarded-host'])assert.equal(f.calls[0].headers[name],undefined);
});
test('JSON and oversized notifications are rejected before forwarding',async t=>{
  const f=await fixture(t);
  const json=await fetch(f.url+NOTIFY_PATH,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(json.status,415);await json.text();
  const large=await fetch(f.url+NOTIFY_PATH,form('x'.repeat(65537)));assert.equal(large.status,413);await large.text();assert.equal(f.calls.length,0);
});
test('Unverified or failed backend notification is never acknowledged as success',async t=>{
  for(const [status,body] of [[400,'fail'],[200,'fail'],[200,'{"success":true}'],[302,'success'],[500,'success']]) {
    const f=await fixture(t,(_req,res)=>{res.statusCode=status;res.end(body);});
    const r=await fetch(f.url+NOTIFY_PATH,form('invalid=1'));assert.equal(r.status,502);assert.equal(await r.text(),'fail');
  }
});
test('Backend failure returns retryable failure without exposing details',async t=>{
  const f=await fixture(t,req=>req.socket.destroy());const r=await fetch(f.url+NOTIFY_PATH,form('invalid=1'));assert.equal(r.status,502);assert.equal(await r.text(),'fail');
});
test('Unexpected large backend responses are not exposed',async t=>{
  const f=await fixture(t,(_req,res)=>res.end('x'.repeat(1024)));const r=await fetch(f.url+NOTIFY_PATH,form('invalid=1'));assert.equal(r.status,502);assert.equal(await r.text(),'fail');
});