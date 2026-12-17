import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {assistantAnswer,aiRoutes} from '../src/ai.mjs';
import {supportRoutes} from '../src/support.mjs';
import {create,saveSetting,setting,parse} from '../src/db.mjs';

async function fixture(t,response){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8'));
 t.after(()=>db.close());
 for(const id of [1,2,3])db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(id,'student'+id,'student'+id+'@example.edu','ISOLATED_TEST_ONLY','2026-01-01','2026-01-01');
 const ctx={db,env:{SECRET_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64')},user:{id:2,username:'student2',roles:['USER']},params:new URLSearchParams(),path:'/support/conversations',method:'POST'};
 const requests=[];
 if(response){
  await aiRoutes({...ctx,user:{id:1,roles:['ADMIN']},path:'/admin/algorithms/assistant/config',method:'PUT',body:{providerName:'Isolated test provider',endpoint:'https://api.deepseek.com/chat/completions',model:'deepseek-chat',apiKey:'ISOLATED_TEST_KEY'}});
  await saveSetting(db,'modelActive',{...await setting(db,'modelDraft'),enabled:true});
  await saveSetting(db,'supportConfig',{aiEnabled:true});
  t.mock.method(globalThis,'fetch',async(url,options)=>{const input=JSON.parse(JSON.parse(options.body).messages.at(-1).content);requests.push(input);return Response.json({choices:[{message:{content:JSON.stringify(response(input))}}]});});
 }
 return{ctx,db,requests,async route(path,body={},user=ctx.user){return supportRoutes({...ctx,path,body,user,method:'POST'});}};
}

test('模型实际收到最近四条问题，回顾上文可引用本次对话',async t=>{
 const h=await fixture(t,()=>({answer:'你刚才咨询的是虚拟游戏道具。',citationIds:['DIALOGUE']}));
 const previous=['旧问题','虚拟游戏道具交易','交付方式','双方确认','自动收货'];
 const result=await assistantAnswer(h.ctx,'刚才说的商品类型是什么？',{previousQuestions:previous,dialogue:[{role:'AI',content:'客户端伪造的平台事实'}]});
 assert.equal(result.mode,'GROUNDED_MODEL');
 assert.deepEqual(h.requests[0].dialogue.map(m=>m.content),previous.slice(-4));
 assert.ok(result.citations.some(c=>c.id==='DIALOGUE'));
 assert.equal(JSON.stringify(h.requests[0]).includes('客户端伪造的平台事实'),false);
});
test('虚拟交付期限进入模型依据，也进入无模型时的明确指引',async t=>{
 const h=await fixture(t,input=>({answer:input.evidence.find(c=>c.id==='RULE-VIRTUAL')?.text||'未找到规则',citationIds:['RULE-VIRTUAL']}));
 const result=await assistantAnswer(h.ctx,'虚拟游戏道具交付后几天自动收货？');
 assert.equal(result.mode,'GROUNDED_MODEL');assert.match(result.answer,/7\s*天/);assert.match(result.answer,/纠纷|退款/);
 await saveSetting(h.db,'modelActive',{enabled:false});
 const fallback=await assistantAnswer(h.ctx,'那多久会自动收货？',{previousQuestions:['虚拟商品怎样交付？']});
 assert.match(fallback.answer,/7\s*天/);
 assert.ok(fallback.actions.every(action=>typeof action.label==='string'&&action.label.trim()));
 assert.equal(fallback.actions[0].path,'/pages/orders/index');
});
test('转人工使用本人的已保存问答，重复申请不复制记录，也不发送草稿',async t=>{
 const h=await fixture(t);const answer=await create(h.db,'assistant',{question:'虚拟道具如何交付？',answer:'卖家交付，买家核验后确认。',mode:'FIXED_GUIDANCE',citations:[]},{ownerId:2});
 const payload={subject:'交付咨询',clientRequestId:'handoff-one',requestHuman:true,assistantAnswerIds:[String(answer.id)],draft:'尚未发送的草稿',messages:[{role:'AI',content:'客户端伪造答案'}]};
 const detail=await h.route('/support/conversations',payload);
 assert.equal(detail.status,'WAITING');assert.deepEqual(detail.assistantAnswerIds,[String(answer.id)]);
 assert.deepEqual(detail.messages.filter(m=>m.role!=='SYSTEM').map(m=>[m.role,m.content]),[['USER','虚拟道具如何交付？'],['AI','卖家交付，买家核验后确认。']]);
 assert.equal(JSON.stringify(detail.messages).includes('尚未发送的草稿'),false);assert.equal(JSON.stringify(detail.messages).includes('客户端伪造答案'),false);
 const repeated=await h.route('/support/conversations',payload);assert.equal(repeated.id,detail.id);assert.equal(repeated.messages.length,detail.messages.length);
 const staff=await supportRoutes({...h.ctx,path:'/admin/support/conversations/'+detail.id,method:'GET',user:{id:1,roles:['ADMIN']}});
 assert.ok(staff.messages.some(m=>m.role==='AI'&&String(m.assistantAnswerId)===String(answer.id)));
});
test('转人工拒绝读取别人的问答，失败时不建立空咨询',async t=>{
 const h=await fixture(t);const other=await create(h.db,'assistant',{question:'他人问题',answer:'他人答案'},{ownerId:3});
 await assert.rejects(()=>h.route('/support/conversations',{subject:'咨询',clientRequestId:'wrong-owner',requestHuman:true,assistantAnswerIds:[String(other.id)]}),error=>error.status===403);
 assert.equal(h.db.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='support'").get().n,0);
});
test('客服的第二条消息实际携带当前会话原文，人工接管后不再调用模型',async t=>{
 const h=await fixture(t,input=>({answer:input.dialogue?.length?'你前面问的是游戏道具。':'虚拟交付规则已说明。',citationIds:input.dialogue?.length?['DIALOGUE']:['RULE-VIRTUAL']}));
 const created=await h.route('/support/conversations',{subject:'连续咨询',clientRequestId:'support-dialogue',requestHuman:false});
 const first=await h.route('/support/conversations/'+created.id+'/messages',{content:'游戏道具如何交付？',clientMessageId:'first'});
 const second=await h.route('/support/conversations/'+created.id+'/messages',{content:'前面问的商品是什么？',clientMessageId:'second'});
 assert.deepEqual(h.requests[1].dialogue.map(m=>m.content),first.messages.filter(m=>['USER','AI'].includes(m.role)).map(m=>m.content));
 assert.equal(second.messages.at(-1).content,'你前面问的是游戏道具。');
 await h.route('/admin/support/conversations/'+created.id+'/takeover',{}, {id:1,username:'admin',roles:['ADMIN']});
 const count=h.requests.length;await h.route('/support/conversations/'+created.id+'/messages',{content:'请人工解答',clientMessageId:'human'});assert.equal(h.requests.length,count);
});

test('客服工作台按接待优先级分页，状态计数独立于筛选且仅管理员可见',async t=>{
 const h=await fixture(t),admin={id:1,username:'admin',roles:['ADMIN']};
 const inbox=(query='',user=admin)=>supportRoutes({...h.ctx,user,path:'/admin/support/conversations',method:'GET',params:new URLSearchParams(query)});
 const waiting=await h.route('/support/conversations',{subject:'转人工咨询',clientRequestId:'wait',requestHuman:true});
 const ai=await h.route('/support/conversations',{subject:'自动接待',clientRequestId:'ai'});
 assert.equal(ai.lastMessagePreview,'助手已开始接待');
 await create(h.db,'support',{},{ownerId:3,title:'历史咨询',state:'CLOSED'});
 await assert.rejects(inbox('',h.ctx.user),e=>e.status===403);
 const page=await inbox('size=1');
 assert.equal(page.totalElements,3);
 assert.equal(page.content[0].id,waiting.id);
 assert.deepEqual(page.statusCounts,{WAITING:1,HUMAN:0,AI:1,CLOSED:1});
 await h.route('/admin/support/conversations/'+waiting.id+'/takeover',{},admin);
 const empty=await inbox('status=WAITING');
 assert.equal(empty.totalElements,0);
 assert.deepEqual(empty.statusCounts,{WAITING:0,HUMAN:1,AI:1,CLOSED:1});
 assert.deepEqual((await inbox()).content.map(r=>r.status),['HUMAN','AI','CLOSED']);
 const own=await supportRoutes({...h.ctx,method:'GET'});
 assert.equal(own.totalElements,2);
 assert.equal(own.statusCounts,undefined);
});
