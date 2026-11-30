import test from 'node:test';
import assert from 'node:assert/strict';
import * as mobile from '../src/lib/protected-media-policy.mjs';
import * as admin from '../../admin-vue/src/protected-media-policy.mjs';
const policies=[mobile,admin];

test('只有当前API同源general/messages图片需要认证，H5和小程序地址均可识别',()=>{
  for(const {isProtectedUpload:check} of policies){
    assert.equal(check('/api/uploads/general/2026/e.png','/api','http://localhost:8220'),true);
    assert.equal(check('http://localhost:8220/api/uploads/messages/a.png','/api','http://localhost:8220'),true);
    assert.equal(check('https://campus.test/api/uploads/general/e.png','https://campus.test/api'),true);
    assert.equal(check('http://127.0.0.1:8200/api/uploads/messages/a.png','http://127.0.0.1:8200/api'),true);
  }
});
test('外部、协议相对、userinfo、相似域名和其他端口图片绝不附加认证',()=>{
  for(const {isProtectedUpload:check} of policies)for(const url of [
    'https://external.test/api/uploads/general/e.png','//external.test/api/uploads/general/e.png',
    'https://campus.test.evil.test/api/uploads/general/e.png','https://campus.test@evil.test/api/uploads/general/e.png',
    'https://campus.test:444/api/uploads/general/e.png','http://campus.test/api/uploads/general/e.png',
    'https://campus.test\\@evil.test/api/uploads/general/e.png','javascript:alert(1)','data:image/png;base64,AAAA',
  ])assert.equal(check(url,'https://campus.test/api'),false,url);
});
test('公开分类和非上传API不带认证，拒绝目录穿越伪装',()=>{
  for(const {isProtectedUpload:check} of policies)for(const path of [
    '/api/uploads/goods/a.png','/api/uploads/avatars/a.png','/api/uploads/posts/a.png',
    '/api/users','/api/uploads/general/../goods/a.png','/api/uploads/general/%2e%2e/goods/a.png',
    '/api/uploads/general','/api/uploads/messages//evil.test/x','/uploads/general/a.png',
  ])assert.equal(check(path,'/api','https://campus.test'),false,path);
});
test('同图复用下载，最后一个展示引用释放时回收blob',async()=>{
  for(const {createMediaCache} of policies){
    const disposed=[];let downloads=0;const cache=createMediaCache(url=>disposed.push(url));
    const loader=async()=>{downloads++;return'blob:one'};
    const first=cache.acquire('a',loader),second=cache.acquire('a',loader);
    assert.equal(await first.promise,'blob:one');assert.equal(await second.promise,'blob:one');assert.equal(downloads,1);
    first.release();assert.deepEqual(disposed,[]);second.release();second.release();assert.deepEqual(disposed,['blob:one']);
  }
});
test('切换登录清缓存，旧下载不可回填且完成后回收',async()=>{
  for(const {createMediaCache} of policies){
    const disposed=[];const cache=createMediaCache(url=>disposed.push(url));let complete;
    const old=cache.acquire('a',()=>new Promise(resolve=>{complete=resolve}));await Promise.resolve();
    const rejected=assert.rejects(old.promise,/登录或页面已改变/);cache.clear();complete('blob:old');await rejected;
    assert.deepEqual(disposed,['blob:old']);const fresh=cache.acquire('a',async()=>'blob:new');assert.equal(await fresh.promise,'blob:new');cache.clear();assert.deepEqual(disposed,['blob:old','blob:new']);
    let called=false;const queued=cache.acquire('b',async()=>{called=true;return'blob:queued'});const cancelled=assert.rejects(queued.promise,/登录或页面已改变/);cache.clear();await cancelled;assert.equal(called,false);
  }
});
test('认证下载失败不保留失败缓存，重试可以成功',async()=>{
  for(const {createMediaCache} of policies){
    const cache=createMediaCache(()=>{});const failed=cache.acquire('a',async()=>{throw new Error('401')});await assert.rejects(failed.promise,/401/);
    const retried=cache.acquire('a',async()=>'blob:retry');assert.equal(await retried.promise,'blob:retry');failed.release();retried.release();
  }
});

test('云端平铺私有图片地址携带认证，保留外域隔离',()=>{for(const{isProtectedUpload:check}of policies){assert.equal(check('/api/uploads/eea720a2-5aea-4983-b044-064623fdf23a.png','/api','https://campus.test'),true);assert.equal(check('https://outside.test/api/uploads/e.png','/api','https://campus.test'),false);}});
