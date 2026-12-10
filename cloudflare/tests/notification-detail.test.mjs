import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {socialRoutes} from '../src/social.mjs';
import {create} from '../src/db.mjs';
async function setup(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 for(const id of [7,8])db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id,'notification'+id,'notification'+id+'@example.invalid','ISOLATED_TEST_ONLY','2026-12-03','2026-12-03');
 const ctx={db,env:{},user:{id:7,roles:['USER']},body:{},params:new URLSearchParams(),method:'GET'};
 return{db,route(path,method='GET',body={},user=ctx.user){const url=new URL(path,'https://isolated.invalid');return socialRoutes({...ctx,path:url.pathname,params:url.searchParams,method,body,user});}};
}
test('本人详情返回与列表一致的完整通知，GET不会擅自改变未读状态',async t=>{
 const h=await setup(t),content='完整通知\n\n<script>这只是文本</script>\n'+'正文'.repeat(1800);
 const saved=await create(h.db,'notification',{type:'GOODS',content,relatedId:38,isRead:false},{ownerId:7,title:'商品通知',state:'UNREAD'});
 const list=await h.route('/notifications'),detail=await h.route('/notifications/'+saved.id);assert.deepEqual(detail,list.content[0]);assert.equal(detail.content,content);assert.equal(detail.status,'UNREAD');
 await h.route('/notifications/mark-read','PUT',[saved.id]);assert.equal((await h.route('/notifications/'+saved.id)).status,'READ');
});
test('详情必须登录且只对本人可见，缺失和删除均返回404',async t=>{
 const h=await setup(t),other=await create(h.db,'notification',{content:'其他账号正文'},{ownerId:8,title:'其他账号',state:'UNREAD'}),deleted=await create(h.db,'notification',{content:'已删除正文'},{ownerId:7,title:'已删除',state:'DELETED'});
 await assert.rejects(h.route('/notifications/'+other.id),e=>e.status===404);await assert.rejects(h.route('/notifications/'+deleted.id),e=>e.status===404);await assert.rejects(h.route('/notifications/99999'),e=>e.status===404);
 await assert.rejects(h.route('/notifications/'+other.id,'GET',{},null),e=>e.status===401);
 const soft=await create(h.db,'notification',{content:'软删除'},{ownerId:7,title:'软删除',state:'UNREAD'});h.db.db.prepare('UPDATE records SET deleted_at=? WHERE id=?').run('2026-12-03',soft.id);await assert.rejects(h.route('/notifications/'+soft.id),e=>e.status===404);
});


test('争议结果通知按真实案件类型进入线上纠纷或线下预约，且只解析本人案件',async t=>{
 const h=await setup(t);
 for(const kind of ['dispute','case']){
  const target=await create(h.db,kind,{tradeId:91,tradeType:kind==='case'?'MEETUP':'ORDER'},{ownerId:7,peerId:8,title:'隔离测试案件',state:'UPHELD'});
  const saved=await create(h.db,'notification',{type:'DISPUTE',content:'处理结果',relatedId:target.id},{ownerId:7,title:'争议处理结果',state:'UNREAD'});
  const detail=await h.route('/notifications/'+saved.id);assert.equal(detail.relatedType,kind==='case'?'reservation':'dispute');assert.equal(detail.relatedId,kind==='case'?91:target.id);assert.equal(detail.status,'UNREAD');
 }
 const foreign=await create(h.db,'case',{tradeId:92},{ownerId:8,title:'其他用户案件',state:'UPHELD'});
 const saved=await create(h.db,'notification',{type:'DISPUTE',content:'不应解析',relatedId:foreign.id},{ownerId:7,title:'历史通知',state:'UNREAD'});
 assert.equal((await h.route('/notifications/'+saved.id)).relatedType,undefined);
});
