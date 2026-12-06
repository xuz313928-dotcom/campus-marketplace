// Replays a copy of this run's live QA records. No live database is writable here.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {SQLiteD1} from '../tests/sqlite-d1.mjs';
import {settle,creditAccount} from '../src/credit.mjs';
import {commerceRoutes} from '../src/commerce.mjs';
import {adminRoutes} from '../src/admin.mjs';
import {riskRoutes} from '../src/risk.mjs';
const runName=process.env.CAMPUS_QA_RUN;
assert.match(runName||'',/^[a-z][a-z0-9_]{2,7}$/,'Set the same explicit QA run name used for live acceptance');
const runtime=path.resolve('cloudflare/.runtime',runName);
const clone=JSON.parse(await fs.readFile(path.join(runtime,'live-clone-private.json'),'utf8'));
const live=JSON.parse(await fs.readFile(path.join(runtime,'live-extreme-private.json'),'utf8'));
const cycle=process.argv.includes('--sitewide')?JSON.parse(await fs.readFile(path.join(runtime,'sitewide-lifecycle-private.json'),'utf8')):null;
assert.equal(clone.cohort,runName);assert.equal(live.cohort,runName);assert.equal(clone.users.length,3);
for(const u of clone.users)assert.equal(JSON.parse(u.profile).qaCohort,runName);
const realDate=globalThis.Date;let clock=Date.parse(clone.exportedAt);
const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));
const results=[];
const check=async(name,fn)=>{try{const details=await fn();results.push({name,passed:true,...details?{details}: {}});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:String(e.message).slice(0,200)});throw e;}};
const insert=(table,fields,rows)=>{const q=db.db.prepare(`INSERT INTO ${table}(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`);for(const r of rows)q.run(...fields.map(k=>r[k]??null));};
let error;
try{
 db.db.prepare('INSERT INTO users(id,username,email,password_hash,roles,profile,created_at,updated_at) VALUES(1,?,?,?,?,?,?,?)').run('isolated_operator','operator@qa.invalid','ISOLATED','["ADMIN"]','{}',clone.exportedAt,clone.exportedAt);
 insert('users',['id','username','email','password_hash','roles','profile','status','created_at','updated_at'],clone.users.map(u=>({...u,email:u.username+'@qa.invalid',password_hash:'ISOLATED'})));
 const triggers=db.db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger'").all();
 for(const t of triggers){assert.match(t.name,/^[a-zA-Z0-9_]+$/);db.db.exec('DROP TRIGGER '+t.name);}
 insert('records',['id','kind','owner_id','peer_id','goods_id','state','title','body','revision','created_at','updated_at','deleted_at'],clone.records);
 insert('credit_events',['id','user_id','opponent_id','trade_type','trade_id','kind','state','weight','completed_at','mature_at','month','reason','created_at'],clone.creditEvents);
 for(const t of triggers)db.db.exec(t.sql);
 globalThis.Date=class extends realDate{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}};
 const base={db,env:{},params:new URLSearchParams(),request:new Request('https://isolated.invalid'),ipHash:'isolated',method:'POST'};
 const seller=live.accounts.seller.id,buyer=live.accounts.buyerA.id,tradeId=cycle?.scenarios.meetup.tradeId??live.rehearsalCase.tradeId;
 const call=(actor,route,path,body={},method='POST')=>route({...base,method,user:{id:actor,roles:actor===1?['ADMIN']:['USER']},path,body});
 await check('实时副本在观察期内不结算',async()=>{await settle(db,100);for(const id of [buyer,seller]){const c=await creditAccount(db,id);assert.equal(c.bayesianScore,50);assert.ok(c.pendingEventCount>=2);}});
 const pendingSellerFulfillments=db.db.prepare("SELECT COUNT(*) n FROM credit_events WHERE user_id=? AND kind='FULFILLMENT' AND state='PENDING'").get(seller).n;
 clock+=8*86400000;
 let scoreBefore;
 await check('仅隔离时钟推进八天后结算真实流程产生的记录',async()=>{await settle(db,100);const c=await creditAccount(db,seller);assert.equal(c.settledFulfillmentCount,1);assert.ok(c.bayesianScore>50&&c.bayesianScore<67);scoreBefore=c.bayesianScore;return{score:scoreBefore,settledFulfillments:c.settledFulfillmentCount};});
 await check('同一对手同月第二笔履约不重复加分',async()=>{assert.equal(db.db.prepare("SELECT COUNT(*) n FROM credit_events WHERE user_id=? AND kind='FULFILLMENT' AND state='MONTHLY_LIMIT'").get(seller).n,pendingSellerFulfillments-1);await settle(db,100);assert.equal((await creditAccount(db,seller)).settledFulfillmentCount,1);});
 let dispute;
 await check('隔离争议成立撤销该笔正履约并记录责任',async()=>{dispute=await call(buyer,commerceRoutes,'/meetups/'+tradeId+'/cases',{description:'[隔离时钟场景] 验证责任成立和申诉回滚，不表示真实违约',attachments:[]});await call(1,adminRoutes,'/admin/meetups/cases/'+dispute.id+'/decide',{decision:'UPHELD',penaltyType:'NO_SHOW',responsibleUserId:seller,reason:'[隔离场景预期] 测试责任事件写入和原正履约撤销'});const c=await creditAccount(db,seller);assert.equal(c.settledBreachCount,1);assert.ok(c.bayesianScore<scoreBefore);return{score:c.bayesianScore,breaches:c.settledBreachCount};});
 await check('隔离申诉成立撤销处罚并恢复可结算履约',async()=>{await call(seller,commerceRoutes,'/meetups/cases/'+dispute.id+'/appeal',{reason:'[隔离场景预期] 验证申诉成立后撤销处罚并恢复履约资格'});await call(1,adminRoutes,'/admin/meetups/cases/'+dispute.id+'/appeal-review',{result:'OVERTURNED',note:'[隔离场景预期] 原测试裁决撤销，核对流水恢复且不重复加分'});await settle(db,100);const c=await creditAccount(db,seller);assert.equal(c.settledBreachCount,0);assert.equal(c.settledFulfillmentCount,1);assert.equal(c.bayesianScore,scoreBefore);return{score:c.bayesianScore,breaches:c.settledBreachCount};});
 if(cycle){
  await check('沙箱全额退款在结算与申诉后均不恢复正履约加分',async()=>{const id=cycle.scenarios.order.tradeId;assert.equal(db.db.prepare('SELECT state FROM records WHERE id=?').get(id).state,'REFUNDED');assert.equal(db.db.prepare("SELECT COUNT(*) n FROM credit_events WHERE trade_id=? AND kind='FULFILLMENT' AND state<>'REVOKED'").get(id).n,0);});
  await check('交易前核验快照保留原特征与模型版本',async()=>{for(const kind of['order','meetup']){const s=cycle.scenarios[kind],source=clone.records.find(r=>r.kind==='risk'&&r.goods_id===s.goodsId);assert.ok(source);const current=db.db.prepare('SELECT body,revision FROM records WHERE id=?').get(source.id);assert.equal(current.body,source.body);assert.equal(current.revision,source.revision);const b=JSON.parse(current.body);assert.equal(b.servingScope,'SITE_WIDE');assert.equal(b.modelId,s.before.risk.modelId);}});
 }
 await check('实时测试来源继续保持来源标记',async()=>{const s=await call(1,riskRoutes,'/admin/algorithms/status',{},'GET');assert.equal(s.trainableSamples,0);assert.ok(s.testSnapshots>0);});
 // Existing isolated database tests exercise training, rejection and incumbent retention.
 await check('训练与上线门槛的软件链路回归',async()=>{const r=spawnSync(process.execPath,['--test','--test-reporter=tap','cloudflare/tests/risk-intake.test.mjs','cloudflare/tests/risk-operating-point.test.mjs','cloudflare/tests/risk-outcomes.test.mjs'],{encoding:'utf8',timeout:60000,windowsHide:true});assert.equal(r.status,0,(r.stderr||r.stdout||'').slice(-500));const match=r.stdout.match(/# pass (\d+)/);assert.ok(match);return{passed:Number(match[1]),scope:'ISOLATED_SOFTWARE_REGRESSION',modelActivationAttempted:false};});
}catch(e){error=e;}finally{
 globalThis.Date=realDate;db.close();
 const report={checkedAt:new realDate().toISOString(),cohort:runName,source:'LIVE_QA_RECORD_COPY',liveTimestampsChanged:false,modelActivationAttempted:false,completed:!error,...error?{error:String(error.message).slice(0,200)}:{},passed:results.filter(r=>r.passed).length,failed:Math.max(error?1:0,results.filter(r=>!r.passed).length),results};
 const target=path.join(runtime,'credit-training-rehearsal.json'),text=JSON.stringify(report,null,2);JSON.parse(text);await fs.writeFile(target+'.tmp',text);await fs.rename(target+'.tmp',target);
}
if(error)throw error;
