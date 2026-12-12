// Isolated workflow acceptance. No HTTP, credentials, real identities or public listings.
// Only the outcome loader may assign a label. Never publish these as ordinary trades.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {SQLiteD1} from '../tests/sqlite-d1.mjs';
import {create,now} from '../src/db.mjs';
import {catalogRoutes} from '../src/catalog.mjs';
import {commerceRoutes} from '../src/commerce.mjs';
import {adminRoutes} from '../src/admin.mjs';
import {outcomeDataset} from '../src/risk-outcomes.mjs';
import {prepareDataset} from '../src/risk-model.mjs';

const root=new URL('../',import.meta.url);
const db=new SQLiteD1(await fs.readFile(new URL('schema.sql',root),'utf8'));
const jobs=[];
const ctx={db,env:{},params:new URLSearchParams(),request:new Request('https://isolated.invalid'),execution:{waitUntil(job){jobs.push(job)}}};
const call=(actor,path,body={},route=commerceRoutes)=>route({...ctx,user:{id:actor,roles:actor===1?['ADMIN']:['USER']},path,method:'POST',body});
const actor=(id,cohort)=>db.db.prepare('INSERT INTO users(id,username,email,password_hash,profile,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
 .run(id,'isolated'+id,id+'@qa.invalid','ISOLATED',JSON.stringify({qaCohort:cohort}),now(),now());
const base=1000000000000;
const plans={train:62,validation:14,test:14};
const categories=['数码电子','图书教材','运动户外','服饰鞋包','生活用品','文具办公','影音娱乐','骑行出行','其他闲置'];
let serial=0,appeals=0;
try{
 actor(1,'isolated_operator');
 db.db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('records',?)").run(base);
 const ids=[];
 for(const title of categories)ids.push((await create(db,'category',{enabled:true},{state:'ACTIVE',title})).id);
 for(const [part,size] of Object.entries(plans)){
  const cohort='workflow_v1_'+part,start=base+1000*(Object.keys(plans).indexOf(part)+1);
  const count=part==='train'?10:4;
  for(let i=0;i<count+5;i++)actor(start+i,cohort);
  async function reserve(seller,buyer){
   const n=++serial;
   const goodsId=await call(seller,'/goods',{title:'受控流程 '+n,description:'隔离验收，仅验证履约与裁决流程',price:2+(n*43)%700,
    categoryId:ids[n%ids.length],images:['/static/branding/campus.svg'],condition:n%3?'LIGHTLY_USED':'NEW',deliveryMethod:'SELF_PICKUP'},catalogRoutes);
   return call(buyer,'/meetups',{goodsId,meetupTime:new Date(Date.now()+3600000).toISOString(),meetupPlace:'隔离流程验收'});
  }
  for(let i=0;i<size;i++){
   const seller=start+i%count,buyer=start+count+(i+Math.floor(i/count))%5;
   // Include both cold starts and legitimate cancellations, and reversal cases.
   const dispute=i%2===1;
   if(i<count){
    const cancellations=dispute?1+i%3:i===2?1:0;
    for(let j=0;j<cancellations;j++){
     const m=await reserve(seller,buyer);
     await call(buyer,'/meetups/'+m.id+'/cancel');
    }
   }
   const m=await reserve(seller,buyer),url='/meetups/'+m.id;
   await call(seller,url+'/accept');
   for(const who of (i%3?[buyer,seller]:[seller,buyer]))await call(who,url+'/confirm');
   const overturn=!dispute&&i%12===4;
   if(dispute||overturn){
    const c=await call(buyer,url+'/cases',{description:'隔离场景中交付物与约定描述不符，核对测试记录',attachments:[]});
    const path='/meetups/cases/'+c.id;
    await call(1,'/admin'+path+'/decide',{decision:'UPHELD',penaltyType:'MISMATCH',responsibleUserId:seller,reason:'隔离交易验收，按场景核对描述差异后判断责任'},adminRoutes);
    if(overturn){
     await call(seller,path+'/appeal',{reason:'隔离交易补充证据，请重新复核场景约定'});
     await call(1,'/admin'+path+'/appeal-review',{result:'OVERTURNED',note:'复核隔离场景补充证据，撤销原责任判定'},adminRoutes);
     appeals++;
    }
   }
  }
 }
 await Promise.all(jobs);
 const outcomes=await outcomeDataset(ctx,true);
 const rows=prepareDataset(outcomes.rows,Date.now(),true).data.map(({snapshot,...row})=>row);
 assert.equal(rows.length,90);
 for(const [part,size] of Object.entries(plans))assert.equal(rows.filter(r=>r.controlledPartition===part).length,size);
 const pack={scope:'CONTROLLED_WORKFLOW_V1',rows,appeals};
 const file=new URL('.runtime/controlled-model/workflow-private.json',root);
 await fs.mkdir(new URL('./',file),{recursive:true});
 await fs.writeFile(new URL(file.href+'.tmp'),JSON.stringify(pack));
 assert.deepEqual(JSON.parse(await fs.readFile(new URL(file.href+'.tmp'),'utf8')),pack);
 await fs.rename(new URL(file.href+'.tmp'),file);
 console.log({items:rows.length,normal:rows.filter(r=>!r.label).length,breach:rows.filter(r=>r.label).length,appeals,plans});
}finally{db.close()}
