import fs from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLiteD1} from './sqlite-d1.mjs';
import {aiRoutes} from '../src/ai.mjs';

async function fixture(t,state='READY',enabled=true){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 const now=new Date().toISOString(),chunks=[{chunkNo:0,text:'隔离测试资料正文',pageNumber:null}];
 db.db.prepare('INSERT INTO users(id,username,email,password_hash,profile,created_at,updated_at) VALUES(1,?,?,?,?,?,?)').run('isolated-knowledge','isolated-knowledge@example.edu','ISOLATED_ONLY','{}',now,now);
 db.db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(10,'knowledge',state,'资料阅读契约',JSON.stringify({filename:'rules.txt',enabled,chunks,generation:'fixture'}),1,now,now);
 const ctx={db,env:{},path:'/knowledge/documents/10',method:'GET',params:new URLSearchParams(),body:{},user:{id:2,roles:['USER']}};
 return{db,ctx,chunks};
}

test('公开资料结构符合现有阅读页契约，只提供阅读所需字段',async t=>{
 const{ctx,chunks}=await fixture(t);const result=await aiRoutes(ctx);
 assert.equal(result.id,'10');assert.equal(result.title,'资料阅读契约');assert.deepEqual(result.chunks,chunks);
 assert.ok(result.revision);assert.ok(result.updatedAt);assert.equal(result.document,undefined);assert.equal(result.ownerId,undefined);assert.equal(result.generation,undefined);
});
test('停用和未就绪资料保持不可读',async t=>{for(const[state,enabled]of[['READY',false],['INDEXING',true]]){const{ctx}=await fixture(t,state,enabled);await assert.rejects(()=>aiRoutes(ctx),e=>e.status===404);}});
test('后台资料详情保留管理页所需的 document 与 chunks 结构',async t=>{
 const{ctx,chunks}=await fixture(t);const result=await aiRoutes({...ctx,path:'/admin/knowledge/documents/10',user:{id:1,roles:['ADMIN']}});
 assert.equal(result.document.id,'10');assert.equal(result.document.filename,'rules.txt');assert.deepEqual(result.chunks,chunks);assert.equal(result.id,undefined);
});


test('资料阅读与现有前端和 Java 接口一致，未登录返回 401',async t=>{const{ctx}=await fixture(t);await assert.rejects(()=>aiRoutes({...ctx,user:null}),e=>e.status===401);});
