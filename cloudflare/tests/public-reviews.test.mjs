import fs from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLiteD1} from './sqlite-d1.mjs';
import {commerceRoutes} from '../src/commerce.mjs';

async function fixture(t,tradeKind='meetup'){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));t.after(()=>db.close());
 const now=new Date().toISOString();for(const id of [1,2,3])db.db.prepare('INSERT INTO users(id,username,email,password_hash,profile,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(id,'fixture'+id,'fixture'+id+'@example.edu','ISOLATED_ONLY',JSON.stringify({nickname:'测试用户'+id}),now,now);
 const insert=(id,kind,state,body,owner=1,peer=null,goods=null)=>db.db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,peer_id,goods_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,kind,state,'隔离测试商品',JSON.stringify(body),owner,peer,goods,now,now);
 insert(10,'goods','APPROVED',{});const trade={completedAt:now,buyerReviewed:true,sellerReviewed:false,orderNo:'ISOLATED-ORDER'};insert(20,tradeKind,'COMPLETED',trade,2,1,10);
 const ctx={db,path:'/goods/10/public-reviews',method:'GET',params:new URLSearchParams('page=0&size=1'),user:{id:2,roles:['USER']}};
 return{db,ctx,insert,trade};
}
test('公开评价空数据返回真实零条统计和请求分页大小',async t=>{const{ctx}=await fixture(t);const r=await commerceRoutes(ctx);assert.deepEqual(r.summary,{totalCount:0,onlineCount:0,meetupCount:0,averageRating:null});assert.equal(r.size,1);assert.equal(r.last,true);});
test('单方评价保密，互评后分页和统计一致，隐藏文字保留星级',async t=>{
 const{db,ctx,insert,trade}=await fixture(t);insert(30,'review','PUBLISHED',{tradeType:'MEETUP',tradeId:20,rating:5,content:'买家评价',reviewerRole:'BUYER',tags:'沟通顺畅、准时'},2,1,10);
 assert.equal((await commerceRoutes(ctx)).summary.totalCount,0);
 db.db.prepare('UPDATE records SET body=? WHERE id=20').run(JSON.stringify({...trade,sellerReviewed:true}));insert(31,'review','HIDDEN',{tradeType:'MEETUP',tradeId:20,rating:3,content:'隐藏文字',reviewerRole:'SELLER'},1,2,10);
 let r=await commerceRoutes(ctx);assert.deepEqual(r.summary,{totalCount:2,onlineCount:0,meetupCount:2,averageRating:4});assert.equal(r.content.length,1);assert.equal(r.last,false);assert.equal(r.totalPages,2);
 ctx.params=new URLSearchParams('page=1&size=1');r=await commerceRoutes(ctx);assert.equal(r.last,true);const hidden=[...(await commerceRoutes({...ctx,params:new URLSearchParams('size=10')})).content].find(x=>x.textHidden);assert.equal(hidden.content,'');assert.equal(hidden.rating,3);assert.equal(hidden.source,'MEETUP');
});
test('匿名评价不暴露作者编号、头像或账号，标签是数组',async t=>{const{db,ctx,insert,trade}=await fixture(t);db.db.prepare('UPDATE records SET body=? WHERE id=20').run(JSON.stringify({...trade,sellerReviewed:true}));insert(30,'review','PUBLISHED',{tradeType:'MEETUP',tradeId:20,rating:5,content:'匿名评价',reviewerRole:'BUYER',isAnonymous:true,tags:'准时、沟通顺畅'},2,1,10);const r=(await commerceRoutes(ctx)).content[0];assert.equal(r.anonymous,true);assert.equal(r.reviewerId,null);assert.equal(r.reviewerAvatar,null);assert.equal(r.reviewerName,'匿名用户');assert.equal(r.ownerId,undefined);assert.deepEqual(r.tags,['准时','沟通顺畅']);assert.equal(r.rating,5);});
test('已完成交易评价入口带正确来源、身份和线上订单号',async t=>{for(const kind of ['meetup','order']){const{ctx}=await fixture(t,kind);const r=await commerceRoutes({...ctx,path:'/goods/10/review-opportunities'});assert.equal(r.length,1);assert.equal(r[0].source,kind==='order'?'ONLINE':'MEETUP');assert.equal(r[0].id,kind==='order'?'ISOLATED-ORDER':'20');assert.equal(r[0].role,'BUYER');assert.equal(r[0].tradeId,20);assert.deepEqual(await commerceRoutes({...ctx,path:'/goods/10/review-opportunities',user:{id:3,roles:['USER']}}),[]);}});
