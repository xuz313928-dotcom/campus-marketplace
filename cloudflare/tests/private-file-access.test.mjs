import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {fileResponse} from '../src/files.mjs';

async function fixture(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));
 const media=new SQLiteD1(await fs.readFile(new URL('../media-schema.sql',import.meta.url),'utf8'));t.after(()=>{db.close();media.close();});
 // D1 caps LIKE/GLOB patterns at 50 bytes; Node's SQLite default is less restrictive.
 db.db.function('like',(pattern,value)=>{if(Buffer.byteLength(pattern)>50)throw Error('D1 LIKE pattern exceeds 50 bytes');return String(value).includes(String(pattern).replace(/^%|%$/g,''))?1:0;});
 const now=new Date().toISOString();for(const id of [1,2,3,4])db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id,'file-fixture'+id,'file-fixture'+id+'@example.edu','ISOLATED_ONLY',now,now);
 const bytes=await fs.readFile(new URL('../../frontend/packages/mobile/src/static/branding/campus.png',import.meta.url));
 const linked='386117bf-ee62-4a84-86bd-2f6e25e604c1.png',unlinked='eea720a2-5aea-4983-b044-064623fdf23a.png';
 for(const id of [linked,unlinked]){media.db.prepare('INSERT INTO files(id,owner_id,name,mime,size,visibility,category,state,created_at) VALUES(?,2,?,?,?,?,?,?,?)').run(id,'fixture.png','image/png',bytes.length,'PRIVATE','general','READY',now);media.db.prepare('INSERT INTO chunks(file_id,ordinal,data) VALUES(?,0,?)').run(id,bytes);}
 db.db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) VALUES(10,?,?,?,?,2,?,?)').run('case','OPEN','隔离凭证',JSON.stringify({attachments:[{url:'/api/uploads/'+linked}]}),now,now);
 const ctx={db,env:{MEDIA_DB:media},method:'GET',request:new Request('https://campus.test/api/uploads/'+linked),user:{id:1,roles:['ADMIN'],permissions:['system:dispute:view','system:order:view']}};
 return{ctx,db,bytes,linked,unlinked};
}
test('D1 的 50 字节模式限制下管理员可读取 UUID 私有凭证',async t=>{const{ctx,bytes,linked}=await fixture(t);const r=await fileResponse(ctx,linked);assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);});
test('受限审核员只可读取与授权案件关联的材料，不能读取私信图片',async t=>{const{ctx,linked,unlinked}=await fixture(t);ctx.user={id:3,roles:['REVIEWER'],permissions:['system:dispute:view']};assert.equal((await fileResponse(ctx,linked)).status,200);await assert.rejects(()=>fileResponse(ctx,unlinked),e=>e.status===403);});
test('游客与无权限用户仍被拒绝，所有者与明确授权接收者可读',async t=>{const{ctx,db,linked}=await fixture(t);await assert.rejects(()=>fileResponse({...ctx,user:null},linked),e=>e.status===401);await assert.rejects(()=>fileResponse({...ctx,user:{id:4,roles:['USER']}},linked),e=>e.status===403);assert.equal((await fileResponse({...ctx,user:{id:2,roles:['USER']}},linked)).status,200);db.db.prepare('INSERT INTO media_grants(file_id,user_id) VALUES(?,4)').run(linked);assert.equal((await fileResponse({...ctx,user:{id:4,roles:['USER']}},linked)).status,200);});
test('私有图片保留范围读取和 HEAD 语义',async t=>{const{ctx,linked,bytes}=await fixture(t);const r=await fileResponse({...ctx,request:new Request(ctx.request.url,{headers:{Range:'bytes=0-31'}})},linked);assert.equal(r.status,206);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(0,32));const head=await fileResponse({...ctx,method:'HEAD'},linked);assert.equal((await head.arrayBuffer()).byteLength,0);assert.equal(Number(head.headers.get('Content-Length')),bytes.length);});
