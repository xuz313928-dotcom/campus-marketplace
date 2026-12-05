// Explicit controlled model cohorts. No email verification, real money or third-party trades.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {passwordHash,random,hash} from '../src/auth.mjs';
const root=path.resolve('cloudflare/.runtime/controlled-model'),file=path.join(root,'actors-private.json'),origin='https://campus-marketplace.campus-xuz313928.workers.dev';
await fs.mkdir(root,{recursive:true});let state;try{state=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;state={origin,groups:{},items:{}};}assert.equal(state.origin,origin);
let saving=Promise.resolve();const save=()=>{saving=saving.then(async()=>{const text=JSON.stringify(state);JSON.parse(text);await fs.writeFile(file+'.tmp',text);await fs.rename(file+'.tmp',file);});return saving;};
async function raw(p,method,body,actor){const r=await fetch(origin+'/api'+p,{method,headers:{...(actor?{Authorization:'Bearer '+actor.accessToken}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(55000)});return{status:r.status,...await r.json()};}
async function api(p,method='GET',body,actor){let r=await raw(p,method,body,actor);if(r.status===401&&actor){const refresh=await raw('/auth/refresh','POST',{refreshToken:actor.refreshToken});assert.equal(refresh.status,200);Object.assign(actor,refresh.data);await save();r=await raw(p,method,body,actor);}assert.equal(r.status,200,p+' '+r.message);return r.data;}
if(process.argv[2]==='prepare'){
 const batch=[],stamp=new Date().toISOString();
 for(const partition of['train','validation','test']){const g=state.groups[partition]??={};for(const role of['good','bad','buyer']){const username='qac26_'+partition.slice(0,3)+'_'+role,cohort='controlled20261206_'+partition;const a=g[role]??={username,password:random().slice(0,20)+'Aa9',accessToken:random(),refreshToken:random()};const profile={nickname:'受控模型·'+partition+'·'+role,bio:'受控场景账号，仅供本站模型验收，不代表真实用户行为',qaCohort:cohort,emailVerified:false};batch.push({sql:'INSERT INTO users(username,email,password_hash,roles,profile,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM users WHERE username=?)',params:[username,username+'@qa.invalid',await passwordHash(a.password),'["USER"]',JSON.stringify(profile),stamp,stamp,username]});batch.push({sql:"INSERT OR IGNORE INTO sessions(access_hash,refresh_hash,user_id,expires_at,refresh_expires_at,created_at) SELECT ?,?,id,?,?,? FROM users WHERE username=? AND json_extract(profile,'$.qaCohort')=?",params:[await hash(a.accessToken),await hash(a.refreshToken),new Date(Date.now()+1800000).toISOString(),new Date(Date.now()+14*86400000).toISOString(),stamp,username,cohort]});}}
 await save();const dest=path.join(root,'provision-private.json'),text=JSON.stringify({batch});JSON.parse(text);await fs.writeFile(dest+'.tmp',text);await fs.rename(dest+'.tmp',dest);console.log('Prepared 9 ordinary controlled actors; private payload saved.');
}else if(process.argv[2]==='seed'){
 const categories=await api('/categories/tree');const categoryId=categories[0].id;
 async function item(partition,role,i,cancel=false){const group=state.groups[partition],seller=group[role],buyer=group.buyer,key=partition+'_'+role+'_'+i+(cancel?'_cancel':'');const row=state.items[key]??={};
  if(!row.goodsId){const title='[受控模型] '+key;const existing=await api('/goods/my?size=100', 'GET',undefined,seller);row.goodsId=existing.content.find(g=>g.title===title)?.id;if(!row.goodsId)row.goodsId=await api('/goods','POST',{title,description:'受控履约场景，不对外交易。只用于测试账号模型训练和验证。',price:2,categoryId,images:['/static/branding/campus.svg'],condition:'LIGHTLY_USED',goodsType:'PHYSICAL',deliveryMethod:'BOTH'},seller);await save();}
  if(!row.tradeId){const existing=await api('/meetups?role=BUYER','GET',undefined,buyer);const old=existing.find(m=>m.goodsId===row.goodsId);row.tradeId=old?.id||(await api('/meetups','POST',{goodsId:row.goodsId,meetupTime:new Date(Date.now()+3600000).toISOString(),meetupPlace:'受控模型验收，无实际约见'},buyer)).id;await save();}
  let trade=await api('/meetups/'+row.tradeId,'GET',undefined,buyer);
  if(cancel){if(trade.status!=='CANCELLED')await api('/meetups/'+row.tradeId+'/cancel','POST',{},buyer);if(!row.offline){await api('/goods/'+row.goodsId+'/offline','POST',{},seller);row.offline=true;await save();}return;}
  if(trade.status==='PENDING_SELLER')await api('/meetups/'+row.tradeId+'/accept','POST',{},seller);
  if(trade.status!=='COMPLETED'){await api('/meetups/'+row.tradeId+'/confirm','POST',{},buyer);await api('/meetups/'+row.tradeId+'/confirm','POST',{},seller);}
  if(role==='bad'&&!row.caseId){const c=await api('/meetups/'+row.tradeId+'/cases','POST',{description:'[受控模型] 约定的描述不符场景，用于训练受控账号模型；不是对真实用户的事实指控',attachments:[]},buyer);row.caseId=c.id;await save();}
  row.completed=true;await save();console.log('Completed controlled scenario '+key);
 }
 await Promise.all(Object.entries(state.groups).map(async([partition,g])=>{for(const a of Object.values(g)){const p=await api('/users/profile','GET',undefined,a);assert.deepEqual(p.roles,['USER']);a.id=p.id;}await save();for(let i=0;i<5;i++)await item(partition,'bad',i,true);for(const role of['good','bad'])for(let i=0;i<5;i++)await item(partition,role,i);}));
 console.log(JSON.stringify({completed:Object.values(state.items).filter(x=>x.completed).length,cases:Object.values(state.items).filter(x=>x.caseId).length}));
}else throw Error('Use prepare or seed');
