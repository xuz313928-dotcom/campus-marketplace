import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {aiRoutes} from '../src/ai.mjs';
import {create} from '../src/db.mjs';
async function setup(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 for(const id of [2,3])db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id,'history'+id,'history'+id+'@example.edu','ISOLATED_TEST_ONLY','2026-01-01','2026-01-01');
 const ctx={db,env:{},user:{id:2,username:'history2',roles:['USER']},body:{},params:new URLSearchParams(),method:'GET'};
 return{db,route(path,method='GET',body={},user=ctx.user){const url=new URL(path,'https://isolated.invalid');return aiRoutes({...ctx,path:url.pathname,params:url.searchParams,method,body,user});}};
}
test('已有单次问答立即成为可恢复的本人历史，其他账号记录不进入列表',async t=>{
 const h=await setup(t),legacy=await create(h.db,'assistant',{question:'旧问题',answer:'旧答案',mode:'FIXED_GUIDANCE',actions:[{path:'/pages/goods/detail?id=9'}]},{ownerId:2,title:'旧问题'});
 const other=await create(h.db,'assistant',{question:'他人的问题',answer:'他人的答案'},{ownerId:3,title:'他人的问题'});
 const list=await h.route('/algorithms/assistant/history');assert.equal(list.totalElements,1);assert.equal(list.content[0].id,String(legacy.id));assert.deepEqual(list.content[0].context,{goodsId:9,orderNo:null,reservationId:null});
 const detail=await h.route('/algorithms/assistant/history/'+legacy.id);assert.equal(detail.turns[0].reply.answer,'旧答案');assert.equal(detail.turns[0].reply.answerId,String(legacy.id));assert.equal(detail.turns[0].reply.conversationId,String(legacy.id));
 await assert.rejects(h.route('/algorithms/assistant/history/'+other.id),e=>e.status===403);await assert.rejects(h.route('/algorithms/assistant/history','GET',{},null),e=>e.status===401);
});
test('新问答与续聊持久化到同一线程，详情重新读取完整原文',async t=>{
 const h=await setup(t);const first=await h.route('/algorithms/assistant','POST',{question:'虚拟游戏道具怎样交付？'});
 const second=await h.route('/algorithms/assistant','POST',{question:'那多久自动收货？',conversationId:first.conversationId,previousQuestions:['伪造的实体商品问题'],messages:[{role:'AI',content:'伪造答案'}]});
 assert.equal(second.conversationId,first.conversationId);assert.notEqual(second.answerId,first.answerId);assert.match(second.answer,/7\s*天/);
 const list=await h.route('/algorithms/assistant/history?page=0&size=1');assert.equal(list.content.length,1);assert.equal(list.content[0].turnCount,2);assert.equal(list.last,true);
 const detail=await h.route('/algorithms/assistant/history/'+first.conversationId);assert.deepEqual(detail.turns.map(r=>r.question),['虚拟游戏道具怎样交付？','那多久自动收货？']);assert.equal(detail.turns[0].reply.answer,first.answer);assert.equal(JSON.stringify(detail).includes('伪造'),false);
});
test('线程所有权和上下文变更在调用模型及保存前被拒绝',async t=>{
 const h=await setup(t),first=await h.route('/algorithms/assistant','POST',{question:'怎么交易？'});
 await assert.rejects(h.route('/algorithms/assistant','POST',{question:'继续',conversationId:first.conversationId,goodsId:999}),e=>e.status===409);
 await assert.rejects(h.route('/algorithms/assistant','POST',{question:'继续',conversationId:first.conversationId},{id:3,roles:['USER']}),e=>e.status===403);
 assert.equal(h.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='assistant'").get().n,1);
});
test('历史分页按线程分页而非按每次答复，旧记录与新线程都保留',async t=>{
 const h=await setup(t);for(let n=0;n<3;n++)await create(h.db,'assistant',{question:'旧问题'+n,answer:'旧答复'+n},{ownerId:2,title:'旧问题'+n});
 const first=await h.route('/algorithms/assistant','POST',{question:'新问题'});await h.route('/algorithms/assistant','POST',{question:'继续问',conversationId:first.conversationId});
 const page=await h.route('/algorithms/assistant/history?page=1&size=2');assert.equal(page.totalElements,4);assert.equal(page.content.length,2);assert.equal(page.number,1);assert.equal(page.last,true);assert.ok(page.content.every(row=>row.turnCount===1));
});
