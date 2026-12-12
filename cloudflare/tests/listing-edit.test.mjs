import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {catalogRoutes} from '../src/catalog.mjs';
import {create,get,row} from '../src/db.mjs';

async function setup(t) {
  const db=new SQLiteD1(await readFile(new URL('../schema.sql',import.meta.url),'utf8'));
  t.after(()=>db.close());
  const now=new Date().toISOString();
  for(const n of [1,2]) db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(n,'fixture'+n,n+'@example.edu','test',now,now);
  const category=await create(db,'category',{enabled:true},{title:'教材',state:'ACTIVE'});
  const goods=await create(db,'goods',{price:9,categoryId:category.id,images:['/uploads/book.jpg'],condition:'LIKE_NEW',description:'教材干净无划痕，附录完整',originalPrice:30},{title:'校园教材',ownerId:1,state:'OFFLINE'});
  const call=(method,body={},id=1)=>catalogRoutes({db,env:{},execution:{waitUntil(){}},path:'/goods/'+goods.id+'/edit',method,user:{id},body,params:new URLSearchParams()});
  return {db,goods,call};
}
test('owner edits in place without republishing or losing the original price',async t=>{
  const {db,goods,call}=await setup(t);
  const before=await call('GET');
  const changes={...before,title:'数学教材',price:13.5,status:'APPROVED',ownerId:2};
  assert.equal(await call('PUT',changes),goods.id);
  const after=row(await get(db,'goods',goods.id));
  assert.deepEqual([after.title,after.price,after.originalPrice,after.ownerId,after.status],['数学教材',13.5,30,1,'OFFLINE']);
  await assert.rejects(call('PUT',changes),e=>e.status===409);
  assert.equal(db.db.prepare("select count(*) n from records where kind='goods'").get().n,1);
});
test('editor rejects other users, invalid input and listings in a trade',async t=>{
  const {db,goods,call}=await setup(t);
  await assert.rejects(call('GET',{},2),e=>e.status===403);
  const data=await call('GET');
  await assert.rejects(call('PUT',data,2),e=>e.status===403);
  await assert.rejects(call('PUT',{...data,images:[]}),e=>e.status===400);
  db.db.prepare("UPDATE records SET state='LOCKED' WHERE id=?").run(goods.id);
  await assert.rejects(call('PUT',data),e=>e.status===409);
});
