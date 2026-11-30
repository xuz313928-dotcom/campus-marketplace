import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {catalogRoutes} from '../src/catalog.mjs';
import {socialRoutes} from '../src/social.mjs';
import {adminRoutes} from '../src/admin.mjs';
const phrase='这是一个用于验证长中文关键词搜索的完整测试句子';
async function fixture(t){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 db.db.function('like',(pattern,value)=>{if(Buffer.byteLength(pattern)>50)throw Error('D1 LIKE pattern exceeds 50 bytes');return String(value).toLowerCase().includes(String(pattern).replace(/^%|%$/g,'').toLowerCase())?1:0;});
 db.db.function('like',(pattern,value,escape)=>{if(Buffer.byteLength(pattern)>50)throw Error('D1 LIKE pattern exceeds 50 bytes');return String(value).toLowerCase().includes(String(pattern).replace(/^%|%$/g,'').replace(/\\([%_\\])/g,'$1').toLowerCase())?1:0;});
 const now=new Date().toISOString();for(const[id,name]of [[1,'adminfixture'],[2,'prefix'+phrase+'suffix']])db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id,name,'search'+id+'@example.edu','ISOLATED_ONLY',now,now);
 for(const[id,kind,title]of [[10,'goods',phrase+' Token_%'],[11,'goods','unrelated'],[20,'post',phrase+' Token_%'],[21,'post','unrelated'],[30,'review',phrase+' Token_%']])db.db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,created_at,updated_at) VALUES(?,?,?,?,?,2,?,?)').run(id,kind,'APPROVED',title,JSON.stringify({description:'Used iPHONE',content:'Community iPHONE',price:1,images:[],tagIds:[]}),now,now);
 const ctx={db,method:'GET',body:{},user:{id:1,roles:['ADMIN']},params:new URLSearchParams({keyword:phrase}),env:{}};return{ctx};
}
test('前台商品支持长中文关键词、大小写搜索和字面百分号下划线',async t=>{const{ctx}=await fixture(t);for(const keyword of [phrase,'iphone','Token_%']){const r=await catalogRoutes({...ctx,path:'/goods',params:new URLSearchParams({keyword})});assert.equal(r.totalElements,keyword==='iphone'?2:1);}});
test('社区支持长中文关键词及字面特殊字符，保留公开状态筛选',async t=>{const{ctx}=await fixture(t);for(const keyword of [phrase,'Token_%']){const r=await socialRoutes({...ctx,path:'/posts',params:new URLSearchParams({keyword})});assert.equal(r.totalElements,1);assert.equal(r.content[0].id,20);}});
test('后台用户与商品查询支持长关键词且不扩大匹配结果',async t=>{const{ctx}=await fixture(t);for(const path of ['/users','/admin/catalog/goods','/admin/catalog/reviews']){const r=await (path==='/admin/catalog/goods'?catalogRoutes:adminRoutes)({...ctx,path});assert.equal(r.totalElements,1);}const r=await catalogRoutes({...ctx,path:'/admin/catalog/goods',params:new URLSearchParams({keyword:'Token_%'})});assert.equal(r.totalElements,1);});
