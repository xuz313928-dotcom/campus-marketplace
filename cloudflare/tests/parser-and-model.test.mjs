import fs from'node:fs/promises';
import{SQLiteD1}from'./sqlite-d1.mjs';
import{trainRisk,scoreActive,activeModel}from'../src/risk-model.mjs';
import{pdfFixture,docxFixture}from'./fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {parseDocument} from '../src/document-parser.mjs';
import {normalizer,fit,score,trainDataset} from '../src/risk-model.mjs';
import {aiRoutes} from '../src/ai.mjs';
const nl=String.fromCharCode(10);
test('actual PDF extraction retains original text and page number',async()=>{const r=await parseDocument(new File([pdfFixture()],'rules.pdf',{type:'application/pdf'}));assert.equal(r.chunks[0].pageNumber,1);assert.ok(r.chunks[0].text.includes('Campus credit observation lasts seven days.'));assert.equal(r.sha256.length,64);});
test('DOCX extracts Chinese paragraphs and XML entities without exposing embedded files',async()=>{const r=await parseDocument(new File([docxFixture()],'rules.docx'));assert.ok(r.chunks.some(c=>c.text.includes('观察期为七天')));assert.ok(r.chunks.some(c=>c.text.includes('付款&确认')));});
test('document validation rejects malformed formats and invalid text',async()=>{await assert.rejects(()=>parseDocument(new File(['not a PDF'],'bad.pdf')),/内容与扩展名不符/);await assert.rejects(()=>parseDocument(new File([new Uint8Array([255,254])],'bad.txt')),/无法解析/);await assert.rejects(()=>parseDocument(new File([' '],'empty.txt')),/未提取到/);});
test('forest normalization and deterministic missing-value handling match the Java design',()=>{assert.equal(normalizer(1),0);assert.equal(normalizer(2),1);const data=Array.from({length:40},(_,i)=>[i/40,i%3,NaN]);const a=fit(data,16,32),b=fit(data,16,32);assert.deepEqual(a,b);assert.ok(Number.isFinite(score(a,[.5,1,NaN])));assert.ok(score(a,[10,100,NaN])>score(a,[.5,1,NaN]));});
const fixtures=()=>Array.from({length:120},(_,i)=>({id:i+1,goodsId:i+1,requesterId:2,sellerId:3,reviewerId:1,observedAt:new Date(Date.UTC(2024,0,1)+i*60000).toISOString(),reviewedAt:new Date(Date.UTC(2024,0,1)+i*60000+10000).toISOString(),label:i%2,featureSchemaVersion:'RISK_FEATURES_V1',reviewReason:'隔离测试独立复核依据完整有效',features:{cancelRate30d:i%2?.75:.05,breachRate30d:i%2?.3:0,counterpartyConcentration30d:.5,orders24h:2,priceDeviation:i%2?.7:.1,creditProbability:.6,creditEvidence:1}}));
test('isolated research fixtures produce a temporal 60/20/20 validation report',()=>{const r=trainDataset(fixtures());assert.equal(r.available,true);assert.equal(r.report.trainSize,72);assert.equal(r.report.validationSize,24);assert.equal(r.report.testSize,24);assert.equal(r.model.forest.trees.length,64);assert.ok(r.report.testFusion.f1>=0&&r.report.testFusion.f1<=1);});
test('training rejects duplicate goods, dependent reviewers and labels from the future',()=>{let rows=fixtures();rows.forEach(r=>r.goodsId=1);assert.equal(trainDataset(rows).available,false);rows=fixtures();rows.forEach(r=>r.reviewerId=r.requesterId);assert.equal(trainDataset(rows).samples,0);rows=fixtures();for(let i=72;i<96;i++)rows[i].reviewedAt=rows[110].observedAt;const r=trainDataset(rows);assert.equal(r.available,false);assert.equal(r.code,'LATE_VALIDATION_LABELS');assert.equal(r.temporalSplit.purgedValidation,24);});

test('trained forest trees persist in isolated SQLite and can drive real model inference',async()=>{const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));for(let i=1;i<=3;i++)db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(i,'fixture'+i,'fixture'+i+'@example.edu','ISOLATED_TEST_ONLY','2024-01-01','2024-01-01');for(const r of fixtures()){const body={featureSchemaVersion:'RISK_FEATURES_V1',features:r.features,requesterId:2,reviewedBy:1,asOf:r.observedAt,reviewedAt:r.reviewedAt,independentLabel:r.label,reviewNote:r.reviewReason};db.db.prepare("INSERT INTO records(kind,owner_id,peer_id,goods_id,state,title,body,created_at,updated_at) VALUES('risk',3,2,?,'REVIEWED','isolated',?,?,?)").run(r.goodsId,JSON.stringify(body),r.observedAt,r.observedAt);}const ctx={db,user:{id:1}};const trained=await trainRisk(ctx);assert.equal(trained.available,true);assert.ok((await activeModel(ctx)).id);const scored=await scoreActive(ctx,fixtures()[0].features);assert.equal(scored.mode,'VALIDATED_FUSION');assert.ok(scored.fusedScore>=0&&scored.fusedScore<=1);db.close();});

test('model connection tests use edge-compatible transport and reject provider errors',async t=>{
 for(const status of [200,401,307])await t.test('provider HTTP '+status,async t=>{
  const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));
  t.after(()=>db.close());
  const configPath='/admin/algorithms/assistant/config';
  const ctx={db,user:{id:1,roles:['ADMIN']},env:{SECRET_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64')},params:new URLSearchParams()};
  const saved=await aiRoutes({...ctx,path:configPath,method:'PUT',body:{expectedRevision:0,providerName:'Isolated provider fixture',endpoint:'https://api.deepseek.com/chat/completions',model:'deepseek-flash',apiKey:'ISOLATED_TEST_KEY',jsonMode:true}});
  let requests=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
   requests++;
   assert.equal(url,'https://api.deepseek.com/chat/completions');
   assert.equal(options.redirect,'manual');
   assert.equal(options.headers.Authorization,'Bearer ISOLATED_TEST_KEY');
   const request=JSON.parse(options.body);
   assert.deepEqual(request.response_format,{type:'json_object'});
   assert.ok(request.messages.some(message=>/json/i.test(message.content)));
   return status===200?Response.json({choices:[{message:{content:'{"answer":"连接正常","citationIds":["CONNECTION-CHECK"]}'}}]}):new Response(null,{status,...(status===307?{headers:{Location:'https://other.example/redirect'}}:{})});
  });
  const result=await aiRoutes({...ctx,path:configPath+'/test',method:'POST',body:{revision:saved.revision}});
  assert.equal(requests,1);
  assert.equal(result.success,status===200);
  assert.equal(result.draft.testStatus,status===200?'PASSED':'FAILED');
  assert.equal(result.draft.keyPresent,true);
  assert.equal(JSON.stringify(result).includes('ISOLATED_TEST_KEY'),false);
  if(status!==200){
   assert.match(result.message,new RegExp('HTTP '+status));
   await assert.rejects(()=>aiRoutes({...ctx,path:configPath+'/activate',method:'POST',body:{revision:result.draft.revision}}),/通过真实模型测试/);
  }
 });
});
