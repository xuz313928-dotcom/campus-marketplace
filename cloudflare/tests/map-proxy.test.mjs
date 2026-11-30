import test from 'node:test';
import assert from 'node:assert/strict';
import {extraRoutes} from '../src/extras.mjs';

test('地图代理使用 Workers 支持的请求模式且拒绝跟随重定向',async t=>{
 for(const status of [200,302])await t.test('高德 HTTP '+status,async t=>{
  let requests=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
   requests++;
   assert.equal(options.redirect,'manual');
   const target=new URL(url);
   assert.equal(target.origin,'https://restapi.amap.com');
   assert.equal(target.searchParams.get('key'),'isolated-web-key');
   assert.equal(target.searchParams.get('jscode'),'isolated-server-code');
   return status===200?Response.json({status:'1',pois:[]}):new Response(null,{status:302,headers:{Location:'https://other.example/'}});
  });
  const ctx={path:'/maps/amap/_AMapService/v3/place/text',method:'GET',env:{AMAP_WEB_KEY:'isolated-web-key',AMAP_SECURITY_JS_CODE:'isolated-server-code'},params:new URLSearchParams({keywords:'测试地点',key:'ignored-client-key',jscode:'ignored-client-code'})};
  if(status===200){const r=await extraRoutes(ctx);assert.equal(r.status,200);assert.equal((await r.json()).status,'1');}
  else await assert.rejects(()=>extraRoutes(ctx),e=>e.status===502);
  assert.equal(requests,1);
 });
});

test('JSONP 地图回调使用可执行响应类型并保留提供方原始正文',async t=>{
 const body='AMap.callback({"status":"1","pois":[]})';
 t.mock.method(globalThis,'fetch',async()=>new Response(body,{headers:{'Content-Type':'application/json; charset=utf-8'}}));
 const response=await extraRoutes({path:'/maps/amap/_AMapService/v3/place/text',method:'GET',env:{AMAP_WEB_KEY:'isolated-web-key',AMAP_SECURITY_JS_CODE:'isolated-server-code'},params:new URLSearchParams({callback:'AMap.callback',keywords:'测试地点'})});
 assert.match(response.headers.get('Content-Type'),/javascript/);
 assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
 assert.equal(await response.text(),body);
});
