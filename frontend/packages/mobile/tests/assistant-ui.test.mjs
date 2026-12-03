import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {pageAccount} from '../src/lib/page-session.mjs';
import {usePagedList} from '../src/lib/paged-list.mjs';
import {supportContext,supportContextLabel,supportStatusText} from '../src/lib/support-client.mjs';
import {useSupportSession} from '../src/lib/support-session.mjs';
import {useAssistantHistory} from '../src/lib/assistant-history.mjs';
import * as assistantCommerce from '../src/lib/assistant-commerce.mjs';

const require=createRequire(import.meta.url),vue=require('vue');
const strip=source=>source.replace(/^import.*$/gm,'');
const plain=value=>JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const reply=(answer='已根据数据核对',extra={})=>({mode:'FIXED_GUIDANCE',answer,...extra});
const context=(kind='GENERAL',extra={})=>({kind,facts:{credit:{score:50,insufficientEvidence:true}},...extra});
const supportDetail=(extra={})=>({id:'70',subject:'已有咨询',status:'HUMAN',messages:[{id:'701',role:'USER',content:'原来的问题'}],...extra});
const activePages=new Set();
test.afterEach(()=>{for(const page of activePages)page.dispose();activePages.clear();});

function page(handler,options={}){
  const source=fs.readFileSync(new URL('../src/pages/assistant/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const auth=vue.reactive({accessToken:'old',user:{id:1}}),hooks={},routes=[],calls=[],confirmations=[],toasts=[];
  const request=async(path,method='GET',data)=>{
    calls.push({path,method,data:plain(data??null)});
    const handled=handler?.(path,method,data);
    if(handled!==undefined)return handled;
    if(path==='/algorithms/assistant/status')return{configured:false,mode:'FIXED_GUIDANCE'};
    if(path.startsWith('/algorithms/assistant/context'))return context();
    if(path.startsWith('/goods'))return{content:[],totalElements:0,last:true,size:12};
    if(path==='/support/status')return{aiEnabled:false,modelReady:false,notice:'由人工客服处理'};
    if(path.startsWith('/support/conversations?'))return{content:[],number:0,last:true};
    if(path.startsWith('/algorithms/assistant/history?'))return{content:[],number:0,last:true};
    if(path.startsWith('/algorithms/assistant/history/'))throw new Error('测试未定义助手历史响应：'+path);
    if(path.startsWith('/support/'))throw new Error('测试未定义客服响应：'+path);
    return reply();
  };
  const query=data=>{const entries=Object.entries(data).filter(([,value])=>value!==null&&value!==undefined&&value!=='');return entries.length?'?'+entries.map(([key,value])=>encodeURIComponent(key)+'='+encodeURIComponent(value)).join('&'):'';};
  const value=vm.runInNewContext(strip(source)+';({ask,question,answer,busy,error,turns,availability,statusError,loadStatus,goodsId,orderNo,reservationId,context,contextError,contextLoading,loadContext,openContext,openAction,openSupport,newConversation,retryTurn,openPicker,closePicker,selectProduct,searchProducts,pickerKeyword,pickerVisible,products,productsError,productsLoading,prompts,interfaceBusy,handoffBanner,handoffFeedback,supportRole,supportActive,supportSession,supportSelectedId,supportConversation,supportBusy,supportDetailError,supportActionError,supportHistory,supportHistoryLoading,supportHistoryError,canSend,sendMessage,openSupportHistory,openSupportConversation,closeSupport,retrySupportDetail,closeSupportHistory,historyChanged,historyVisible,historyPopup,assistantHistory,assistantConversationId,assistantConversations,assistantHistoryLoading,assistantHistoryError,assistantDetailLoading,assistantDetailError,assistantHistoryHasMore,historyMode,openHistory,switchHistoryMode,openAssistantConversation})',{
    ...vue,...assistantCommerce,pagesConfig:JSON.parse(fs.readFileSync(new URL('../src/pages.json',import.meta.url),'utf8')),pageAccount,usePagedList,useSupportSession,useAssistantHistory,supportContext,supportContextLabel,supportStatusText,auth,request,query,
    media:value=>value,statusText:value=>value||'',time:value=>value||'',notify:value=>toasts.push(value),confirm:async(...args)=>{confirmations.push(args);return true;},requireAuth:()=>!!auth.accessToken,go:path=>routes.push(path),
    onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onBeforeUnmount:fn=>hooks.unmount=fn,
  });
  hooks.load(options);
  const result={...value,auth,hooks,routes,calls,confirmations,toasts,dispose(){hooks.unmount?.();},async show(){hooks.show();await flush();},async send(text){value.question.value=text;return value.ask();},async sendChat(text){value.question.value=text;return value.sendMessage();},posts(){return calls.filter(call=>call.path==='/algorithms/assistant'&&call.method==='POST');},supportPosts(){return calls.filter(call=>call.path.startsWith('/support/')&&call.method==='POST');}};
  activePages.add(result);return result;
}

test('正常刷新令牌保留正在返回的助手回答与对话',async()=>{
  const pending=deferred(),p=page((path,method)=>method==='POST'?pending.promise:undefined);
  await p.show();const job=p.send('信用为何是50分');p.auth.accessToken='refreshed';pending.resolve(reply('真实信用50分'));await job;
  assert.equal(p.answer.value.answer,'真实信用50分');assert.equal(p.turns.value[0].status,'done');assert.equal(p.busy.value,false);
});

test('连续追问仅发送最近四条成功的用户问题，不传助手答案或事实',async()=>{
  const p=page((path,method)=>method==='POST'?reply('服务端已核验的证据，不得作为客户端上下文',{conversationId:'910'}):undefined);
  await p.show();for(let i=1;i<=6;i++)await p.send('用户问题'+i);
  const last=p.posts().at(-1).data;
  assert.deepEqual(last.previousQuestions,['用户问题2','用户问题3','用户问题4','用户问题5']);
  assert.equal(last.question,'用户问题6');assert.deepEqual(Object.keys(last).sort(),['conversationId','goodsId','orderNo','previousQuestions','question','reservationId']);
  assert.equal(last.conversationId,'910');
  assert.ok(!JSON.stringify(last).includes('服务端已核验'));
});

test('失败不清空前一条回答，重试复用失败问题且只包含其之前的成功问题',async()=>{
  let count=0;const p=page((path,method)=>{if(method==='POST'){count++;return count===2?Promise.reject(new Error('查询暂不可用')):reply('回答'+count);}});
  await p.show();await p.send('第一问');await p.send('第二问');
  assert.equal(p.answer.value.answer,'回答1');assert.equal(p.turns.value.length,2);assert.equal(p.turns.value[1].status,'failed');assert.match(p.turns.value[1].error,/查询暂不可用/);
  await p.retryTurn(p.turns.value[1]);
  assert.equal(p.turns.value.length,2);assert.equal(p.turns.value[1].status,'done');assert.equal(p.posts()[2].data.question,'第二问');assert.deepEqual(p.posts()[2].data.previousQuestions,['第一问']);
});

test('失败的问题不进入下一次追问的历史',async()=>{
  const p=page((path,method,data)=>method==='POST'?(data.question==='失败问'?Promise.reject(new Error('网络失败')):reply()):undefined);
  await p.show();await p.send('成功问');await p.send('失败问');await p.send('新问题');
  assert.deepEqual(p.posts().at(-1).data.previousQuestions,['成功问']);
});

test('离开页面将进行中的回答标为中断，迟到答案不回填，返回后可重试',async()=>{
  const pending=deferred();let posts=0;
  const p=page((path,method)=>method==='POST'?(++posts===1?pending.promise:reply('重新查询结果')):undefined);
  await p.show();const job=p.send('预约观察期');p.hooks.hide();pending.resolve(reply('迟到'));await job;
  assert.equal(p.answer.value,null);assert.equal(p.turns.value[0].status,'interrupted');assert.equal(p.busy.value,false);
  await p.show();await p.retryTurn(p.turns.value[0]);assert.equal(p.answer.value.answer,'重新查询结果');
});

test('账号切换清空问题、交易和历史，上一账号答案无法回填',async()=>{
  const pending=deferred(),p=page((path,method)=>method==='POST'?pending.promise:undefined,{orderNo:'ORD-OLD'});
  await p.show();const job=p.send('本人订单问题');p.auth.user={id:2};pending.resolve(reply('上一账号内容'));await job;await flush();
  assert.equal(p.answer.value,null);assert.equal(p.question.value,'');assert.equal(p.orderNo.value,'');assert.equal(p.turns.value.length,0);assert.equal(p.busy.value,false);
});

test('隐藏页面和销毁后，迟到上下文与模型状态不会写回',async()=>{
  const contextPending=deferred(),statusPending=deferred();
  const p=page(path=>path==='/algorithms/assistant/status'?statusPending.promise:path.startsWith('/algorithms/assistant/context')?contextPending.promise:undefined);
  p.hooks.show();p.hooks.unmount();contextPending.resolve(context('GOODS',{product:{id:28,title:'迟到商品'}}));statusPending.resolve({configured:true});await flush();
  assert.equal(p.context.value,null);assert.equal(p.availability.value,null);assert.equal(p.contextLoading.value,false);
});

test('切换账号不会把上一账号迟到的上下文覆盖新账号',async()=>{
  const pending=deferred();let contexts=0;
  const p=page(path=>path.startsWith('/algorithms/assistant/context')?(++contexts===1?pending.promise:context('GENERAL',{marker:'新账号'})):undefined,{goodsId:'28'});
  p.hooks.show();p.auth.user={id:2};pending.resolve(context('GOODS',{marker:'旧账号',product:{id:28}}));await flush();
  assert.equal(p.goodsId.value,'');assert.equal(p.context.value.marker,'新账号');
});

test('商品选择使用真实分页接口，换商品后清空旧对话并读取新授权上下文',async()=>{
  const p=page(path=>path.startsWith('/goods')?{content:[{id:42,title:'真实商品'}],totalElements:1,last:true,size:12}:path.startsWith('/algorithms/assistant/context')?context(path.includes('goodsId=')?'GOODS':'GENERAL'):undefined,{goodsId:'28'});
  await p.show();await p.send('旧商品问题');await p.openPicker();assert.equal(p.products.value[0].id,42);
  await p.selectProduct(p.products.value[0]);
  assert.equal(p.goodsId.value,'42');assert.equal(p.orderNo.value,'');assert.equal(p.reservationId.value,'');assert.equal(p.turns.value.length,0);assert.equal(p.pickerVisible.value,false);
  assert.ok(p.calls.some(call=>call.path==='/algorithms/assistant/context?goodsId=42'&&call.method==='GET'));
  await p.send('新商品');assert.equal(p.posts().at(-1).data.goodsId,'42');assert.deepEqual(p.posts().at(-1).data.previousQuestions,[]);
});

test('切换商品丢弃旧商品尚未返回的上下文',async()=>{
  const pending=deferred();const p=page(path=>path==='/algorithms/assistant/context?goodsId=28'?pending.promise:path==='/algorithms/assistant/context?goodsId=42'?context('GOODS',{product:{id:42,title:'新商品'}}):undefined,{goodsId:'28'});
  p.hooks.show();await p.openPicker();await p.selectProduct({id:42});pending.resolve(context('GOODS',{product:{id:28,title:'旧商品'}}));await flush();
  assert.equal(p.context.value.product.id,42);assert.equal(p.goodsId.value,'42');
});

test('关闭商品选择后，迟到搜索结果不污染下一次打开',async()=>{
  const pending=deferred();let loads=0;
  const p=page(path=>path.startsWith('/goods')?(++loads===1?pending.promise:{content:[{id:43,title:'新查询'}],totalElements:1,last:true,size:12}):undefined);
  await p.show();const load=p.openPicker();p.closePicker();await p.openPicker();pending.resolve({content:[{id:42,title:'旧查询'}],totalElements:1,last:true,size:12});await load;
  assert.equal(p.products.value.length,1);assert.equal(p.products.value[0].id,43);
});

test('上下文读取失败时不会用不完整资料发送问题，重试成功后可发送',async()=>{
  let attempts=0;const p=page(path=>path.startsWith('/algorithms/assistant/context')?(++attempts===1?Promise.reject(new Error('无权读取商品')):context('GOODS')):undefined,{goodsId:'28'});
  await p.show();await p.send('分析卖家');assert.equal(p.posts().length,0);assert.equal(p.turns.value.length,0);assert.match(p.contextError.value,/无权/);
  await p.loadContext();await p.ask();assert.equal(p.posts().length,1);
});

test('多上下文冲突不静默降级到通用问答',async()=>{
  const p=page(undefined,{goodsId:'28',orderNo:'ORD-1'});await p.show();await p.send('这笔交易');
  assert.match(p.contextError.value,/一次只可关联/);assert.equal(p.posts().length,0);
});

test('非法商品、预约或订单参数不发通用上下文请求，重试也保留错误',async()=>{
  for(const options of [{goodsId:'0'},{goodsId:'abc'},{reservationId:'-1'},{reservationId:'1.2'},{orderNo:'含空 格'}]){
    const p=page(undefined,options);await p.show();const error=p.contextError.value;assert.ok(error);await p.loadContext();await p.send('分析当前交易');
    assert.equal(p.contextError.value,error);assert.equal(p.posts().length,0);assert.equal(p.calls.filter(call=>call.path.startsWith('/algorithms/assistant/context')).length,0);
  }
});

test('从错误上下文选择真实商品可恢复问答，不继续携带错误订单',async()=>{
  const p=page(path=>path.startsWith('/algorithms/assistant/context')?context('GOODS'):undefined,{goodsId:'bad',orderNo:'ORD-1'});await p.show();assert.ok(p.contextError.value);
  await p.openPicker();await p.selectProduct({id:42,title:'已选择商品'});assert.equal(p.contextError.value,'');assert.equal(p.orderNo.value,'');await p.send('看这个商品');
  assert.equal(p.posts().length,1);assert.equal(p.posts()[0].data.goodsId,'42');assert.equal(p.posts()[0].data.orderNo,null);
});

test('商品选择搜索使用输入法确认值并向真实接口编码关键词',async()=>{
  const p=page();await p.show();await p.openPicker();p.pickerKeyword.value='旧关键字';await p.searchProducts({value:' 手机 & 台灯 '});
  const path=p.calls.filter(call=>call.path.startsWith('/goods')).at(-1).path;
  assert.equal(p.pickerKeyword.value,' 手机 & 台灯 ');assert.ok(path.includes('keyword='+encodeURIComponent('手机 & 台灯')));assert.ok(path.includes('status=APPROVED'));assert.ok(path.includes('page=0'));
});

test('模型状态读取失败保持未知，不冒充未配置',async()=>{
  const p=page(path=>path==='/algorithms/assistant/status'?Promise.reject(new Error('网络中断')):undefined);await p.show();
  assert.equal(p.availability.value,null);assert.match(p.statusError.value,/网络中断/);
});

test('本次回答同步后台最新模型状态，已完成回复保留本次模式',async()=>{
  const p=page((path,method)=>method==='POST'?reply('已核对依据',{mode:'GROUNDED_MODEL',providerStatus:{configured:true,connectionVerified:true}}):undefined);
  await p.show();await p.send('信用证据');assert.equal(p.availability.value.configured,true);assert.equal(p.availability.value.connectionVerified,true);assert.equal(p.turns.value[0].reply.mode,'GROUNDED_MODEL');
  p.availability.value={configured:false};assert.equal(p.turns.value[0].reply.mode,'GROUNDED_MODEL');
});

test('进入页面的旧状态迟到时，不得覆盖本次回答更新的模型状态',async()=>{
  const oldStatus=deferred();
  const p=page((path,method)=>path==='/algorithms/assistant/status'?oldStatus.promise:method==='POST'?reply('按最新配置核对',{mode:'GROUNDED_MODEL',providerStatus:{configured:true,connectionVerified:true,mode:'MODEL_READY'}}):undefined);
  await p.show();assert.equal(p.contextLoading.value,false);await p.send('查看卖家信誉');
  assert.equal(p.availability.value.configured,true);oldStatus.resolve({configured:false,connectionVerified:false,mode:'FIXED_GUIDANCE'});await flush();
  assert.equal(p.availability.value.configured,true);assert.equal(p.availability.value.connectionVerified,true);assert.equal(p.availability.value.mode,'MODEL_READY');
});

test('空回答或未知模式按失败处理，不显示伪成功',async()=>{
  for(const response of [{mode:'GROUNDED_MODEL',answer:''},{mode:'GUESSED',answer:'未知模式'},null]){
    const p=page((path,method)=>method==='POST'?Promise.resolve(response):undefined);await p.show();await p.send('问题');
    assert.equal(p.turns.value[0].status,'failed');assert.equal(p.answer.value,null);assert.match(p.turns.value[0].error,/未完整返回/);
  }
});

test('重复提交和超长空白问题不发多余请求',async()=>{
  const pending=deferred(),p=page((path,method)=>method==='POST'?pending.promise:undefined);await p.show();
  await p.send('   ');await p.send('字'.repeat(601));assert.equal(p.posts().length,0);
  const job=p.send('正常问题');await p.send('重复问题');assert.equal(p.posts().length,1);pending.resolve(reply());await job;
});

test('对话只保留最近20轮，新对话保留当前商品但清除问题历史',async()=>{
  const p=page(undefined,{goodsId:'28'});await p.show();for(let i=1;i<=23;i++)await p.send('问题'+i);
  assert.equal(p.turns.value.length,20);assert.equal(p.turns.value[0].question,'问题4');
  p.newConversation();assert.equal(p.turns.value.length,0);assert.equal(p.goodsId.value,'28');await p.send('重新提问');assert.deepEqual(p.posts().at(-1).data.previousQuestions,[]);
});

test('详情保留大整数ID，转人工留在本页且服务端动作仅跳转已知站内功能',async()=>{
  const p=page((path,method,data)=>path==='/support/conversations'&&method==='POST'?supportDetail({status:'WAITING',reservationId:data.reservationId,messages:[]}):undefined,{reservationId:'9007199254740993'});
  await p.show();p.openContext();await p.openSupport();p.openAction('https://example.com');p.openAction('/pages/missing/index');p.openAction('/pages/orders/detail?orderNo=ORD-1');
  assert.deepEqual(p.routes,['/pages/reservations/detail?id=9007199254740993','/pages/orders/detail?orderNo=ORD-1']);
  assert.equal(p.supportActive.value,true);assert.equal(p.reservationId.value,'9007199254740993');assert.equal(p.supportPosts().length,1);assert.equal(p.supportPosts()[0].data.reservationId,'9007199254740993');
});

test('助手请求保留35秒降级窗口，普通请求仍为20秒',async()=>{
  const apiSource=strip(fs.readFileSync(new URL('../src/lib/api.js',import.meta.url),'utf8')).replaceAll('export ','').replace('import.meta.env.VITE_API_BASE_URL','undefined');
  const calls=[],h=vm.runInNewContext(apiSource+';({transport})',{...vue,createSessionRequest:()=>()=>{},uni:{getStorageSync:()=>({}),request:options=>{calls.push(options);options.success({statusCode:200,data:{}});}}});
  await h.transport('/algorithms/assistant','POST',{},'');await h.transport('/credit/my','GET',null,'');
  assert.equal(calls[0].timeout,35000);assert.equal(calls[1].timeout,20000);
});


test('进入页面不申请人工，点击后立即显示申请进度且重复点击不重复提交',async()=>{
  const pending=deferred(),p=page((path,method)=>path==='/support/conversations'&&method==='POST'?pending.promise:undefined,{from:'support',goodsId:'8'});
  await p.show();assert.equal(p.goodsId.value,'8');assert.equal(p.supportPosts().length,0);assert.equal(p.handoffBanner.value,null);
  p.question.value='还在编辑的内容';const sending=p.openSupport();
  assert.equal(p.supportPosts().length,1);assert.equal(p.supportBusy.value,true);assert.equal(p.interfaceBusy.value,true);assert.equal(p.handoffBanner.value.tone,'pending');assert.match(p.handoffBanner.value.title,/正在申请/);assert.equal(p.canSend.value,false);
  await p.openSupport();assert.equal(p.supportPosts().length,1);assert.equal(p.question.value,'还在编辑的内容');assert.ok(!Object.hasOwn(p.supportPosts()[0].data,'initialMessage'));
  pending.resolve(supportDetail({status:'WAITING',goodsId:'8',messages:[]}));await sending;
  assert.equal(p.supportBusy.value,false);assert.equal(p.interfaceBusy.value,false);assert.equal(p.handoffBanner.value.tone,'waiting');assert.match(p.handoffBanner.value.detail,/尚未有人工接入/);assert.equal(p.question.value,'还在编辑的内容');assert.deepEqual(p.routes,[]);assert.ok(p.toasts.some(text=>/申请已提交/.test(text)));assert.ok(p.toasts.every(text=>!text.includes('人工客服已接入')));
});

test('没有持久化编号的旧回答留在原处，草稿由用户另行发送，等待期间可继续咨询',async()=>{
  for(const mode of ['GROUNDED_MODEL','FIXED_GUIDANCE']){
    const messages=[];
    const p=page((path,method,data)=>{
      if(path==='/support/conversations'&&method==='POST')return supportDetail({status:'WAITING',goodsId:data.goodsId,subject:data.subject,messages:[]});
      if(path==='/support/conversations/70/messages'&&method==='POST'){
        messages.push({id:'702',role:'USER',content:data.content},{id:'703',role:'AI',mode,content:'按真实商品和规则核对后的建议'});
        return supportDetail({status:'WAITING',goodsId:'28',messages});
      }
      if(path.startsWith('/algorithms/assistant/context'))return context('GOODS',{product:{id:28,title:'小米台灯 1S'}});
    },{goodsId:'28'});
    await p.show();await p.send('这件台灯的卖家信用怎么样');const previous=plain(p.turns.value);p.question.value='我尚未发送的商品问题';await p.openSupport();
    const application=p.supportPosts()[0];assert.equal(application.path,'/support/conversations');assert.equal(application.data.goodsId,'28');assert.equal(application.data.requestHuman,true);assert.equal(application.data.subject,'商品咨询 #28');
    assert.deepEqual(Object.keys(application.data).sort(),['clientRequestId','goodsId','requestHuman','subject']);assert.equal(p.question.value,'我尚未发送的商品问题');assert.equal(p.supportPosts().length,1);assert.deepEqual(plain(p.turns.value),previous);
    await p.sendMessage();const sent=p.supportPosts()[1];assert.equal(sent.path,'/support/conversations/70/messages');assert.equal(sent.data.content,'我尚未发送的商品问题');assert.ok(sent.data.clientMessageId);assert.equal(p.question.value,'');
    assert.equal(p.supportConversation.value.status,'WAITING');assert.equal(p.supportRole(p.supportConversation.value.messages.at(-1)),mode==='GROUNDED_MODEL'?'AI 客服':'平台指引');assert.equal(p.handoffBanner.value.tone,'waiting');assert.match(p.handoffBanner.value.title,/等待接待/);assert.ok(p.toasts.every(text=>!text.includes('人工客服已接入')));
    assert.equal(p.posts().length,1);assert.deepEqual(plain(p.turns.value),previous);assert.deepEqual(p.routes,[]);
  }
});

test('历史客服记录在同页恢复服务端关联，旧商品与助手问题不带入另一笔咨询',async()=>{
  const record=supportDetail({orderNo:'ORD-REAL-70'});
  const p=page(path=>path.startsWith('/support/conversations?')?{content:[{id:record.id,status:record.status,subject:record.subject}],number:0,last:true}:path==='/support/conversations/70'?record:undefined,{goodsId:'28'});
  await p.show();await p.send('旧商品问题');await p.openSupportHistory();assert.equal(p.supportHistory.value[0].id,'70');
  await p.openSupportConversation(p.supportHistory.value[0].id);await flush();
  assert.equal(p.supportSelectedId.value,'70');assert.equal(p.goodsId.value,'');assert.equal(p.reservationId.value,'');assert.equal(p.orderNo.value,'ORD-REAL-70');assert.equal(p.turns.value.length,0);
  assert.ok(p.calls.some(call=>call.path==='/algorithms/assistant/context?orderNo=ORD-REAL-70'));assert.equal(p.supportConversation.value.messages[0].content,'原来的问题');assert.equal(p.supportPosts().length,0);
  p.openContext();assert.deepEqual(p.routes,['/pages/orders/detail?orderNo=ORD-REAL-70']);
});

test('历史客服详情读取失败不沿用旧商品，也不能发送到未确认的会话',async()=>{
  const p=page(path=>path==='/support/conversations/70'?Promise.reject(new Error('无权读取本次咨询')):undefined,{goodsId:'28'});
  await p.show();await p.openSupportConversation('70');await p.sendChat('这是什么情况');
  assert.equal(p.goodsId.value,'');assert.equal(p.orderNo.value,'');assert.equal(p.reservationId.value,'');assert.equal(p.supportConversation.value,null);
  assert.match(p.supportDetailError.value,/无权/);assert.equal(p.canSend.value,false);assert.equal(p.supportPosts().length,0);assert.equal(p.question.value,'这是什么情况');
});

test('历史会话直达仅使用服务端预约关联，结束确认后阻止继续留言',async()=>{
  const record=supportDetail({reservationId:'9007199254740993'});
  const p=page((path,method)=>path==='/support/conversations/70'?record:path==='/support/conversations/70/close'&&method==='POST'?supportDetail({...record,status:'CLOSED'}):undefined,{from:'support',supportId:'70'});
  await p.show();await flush();
  assert.equal(p.supportSelectedId.value,'70');assert.equal(p.reservationId.value,'9007199254740993');assert.equal(p.supportPosts().length,0);
  await p.closeSupport();assert.equal(p.confirmations.length,1);assert.equal(p.supportConversation.value.status,'CLOSED');
  await p.sendChat('结束后不应送出');await p.ask();
  assert.equal(p.canSend.value,false);assert.equal(p.question.value,'结束后不应送出');assert.deepEqual(p.supportPosts().map(call=>call.path),['/support/conversations/70/close']);assert.equal(p.posts().length,0);
});

test('人工申请失败保留草稿和持久提示，可继续问助手；重试沿用幂等标识且不发送草稿',async()=>{
  let attempts=0;const p=page((path,method,data)=>{
    if(path==='/support/conversations'&&method==='POST')return ++attempts===1?Promise.reject(new Error('创建响应中断')):supportDetail({status:'WAITING',orderNo:data.orderNo,messages:[]});
  },{orderNo:'ORD-REAL-1'});
  await p.show();await p.send('这笔订单该怎么处理');const previous=plain(p.turns.value);p.question.value='暂未发送的补充内容';await p.openSupport();
  assert.equal(p.question.value,'暂未发送的补充内容');assert.equal(p.supportSelectedId.value,'');assert.equal(p.supportActive.value,false);assert.equal(p.interfaceBusy.value,false);assert.equal(p.canSend.value,true);assert.match(p.supportActionError.value,/中断/);assert.deepEqual(plain(p.turns.value),previous);
  assert.equal(p.handoffBanner.value.tone,'error');assert.match(p.handoffBanner.value.detail,/助手会继续回复/);assert.ok(p.toasts.some(text=>/暂未确认/.test(text)));
  await p.sendChat('先告诉我这笔订单如何确认');assert.equal(p.posts().length,2);assert.equal(p.answer.value.answer,'已根据数据核对');assert.equal(p.handoffBanner.value.tone,'error');
  p.question.value='稍后才发送的另一个问题';await p.openSupport();
  assert.equal(p.supportPosts().length,2);assert.equal(p.supportPosts()[0].data.clientRequestId,p.supportPosts()[1].data.clientRequestId);assert.equal(p.supportPosts()[1].data.orderNo,'ORD-REAL-1');assert.ok(p.supportPosts().every(call=>!Object.hasOwn(call.data,'initialMessage')));assert.equal(p.question.value,'稍后才发送的另一个问题');assert.equal(p.handoffBanner.value.tone,'waiting');assert.equal(p.handoffFeedback.value,'');
});

test('现有客服会话发送失败保留输入和已收消息，重试保持消息幂等标识',async()=>{
  let attempts=0;const record=supportDetail();
  const p=page((path,method,data)=>{
    if(path==='/support/conversations/70')return record;
    if(path==='/support/conversations/70/messages'&&method==='POST')return ++attempts===1?Promise.reject(new Error('网络暂不可用')):supportDetail({messages:[...record.messages,{id:'702',role:'USER',content:data.content}]});
  },{supportId:'70'});
  await p.show();await flush();await p.sendChat('补充商品问题');
  assert.equal(p.question.value,'补充商品问题');assert.equal(p.supportConversation.value.messages.length,1);assert.match(p.supportActionError.value,/网络/);
  await p.sendMessage();assert.equal(p.question.value,'');assert.equal(p.supportConversation.value.messages.at(-1).content,'补充商品问题');assert.equal(p.supportPosts().length,2);assert.equal(p.supportPosts()[0].data.clientMessageId,p.supportPosts()[1].data.clientMessageId);assert.equal(p.posts().length,0);
});


test('历史详情失败后返回页面读取恢复，关联上下文随服务端会话恢复而非保持通用或旧商品',async()=>{
  let reads=0;const record=supportDetail({orderNo:'ORD-RECOVERED-70'});
  const p=page(path=>path==='/support/conversations/70'?(++reads===1?Promise.reject(new Error('临时读取失败')):record):undefined,{goodsId:'28'});
  await p.show();await p.openSupportConversation('70');
  assert.equal(p.goodsId.value,'');assert.equal(p.supportConversation.value,null);assert.match(p.supportDetailError.value,/临时/);
  p.hooks.hide();await p.show();await flush();
  assert.equal(p.supportConversation.value.id,'70');assert.equal(p.supportConversation.value.orderNo,'ORD-RECOVERED-70');assert.equal(p.supportDetailError.value,'');
  assert.equal(p.goodsId.value,'');assert.equal(p.orderNo.value,'ORD-RECOVERED-70');assert.equal(p.reservationId.value,'');
  assert.ok(p.calls.some(call=>call.path==='/algorithms/assistant/context?orderNo=ORD-RECOVERED-70'));assert.equal(p.supportPosts().length,0);
});


test('助手资料网络失败仍可申请有效关联的人工帮助，不自动发送输入内容',async()=>{
  const p=page((path,method,data)=>{
    if(path.startsWith('/algorithms/assistant/context'))return Promise.reject(new Error('算法资料服务暂不可用'));
    if(path==='/support/conversations'&&method==='POST')return supportDetail({status:'WAITING',goodsId:data.goodsId,messages:[]});
  },{goodsId:'28'});
  await p.show();assert.match(p.contextError.value,/算法资料/);p.question.value='商品资料打不开，请人工帮忙处理';await p.openSupport();
  assert.equal(p.supportPosts().length,1);assert.equal(p.supportPosts()[0].data.goodsId,'28');assert.ok(!Object.hasOwn(p.supportPosts()[0].data,'initialMessage'));
  assert.equal(p.supportSelectedId.value,'70');assert.equal(p.question.value,'商品资料打不开，请人工帮忙处理');assert.equal(p.posts().length,0);assert.equal(p.canSend.value,true);
});

test('转人工仍拒绝非法或冲突的路由关联，不能通过故障降级绕过参数校验',async()=>{
  for(const options of [{goodsId:'bad'},{goodsId:'28',orderNo:'ORD-1'},{supportId:'bad'}]){
    const p=page(undefined,options);await p.show();await p.openSupport();await p.sendChat('请处理这笔咨询');
    assert.ok(p.contextError.value);assert.equal(p.canSend.value,false);assert.equal(p.supportPosts().length,0);assert.equal(p.supportSelectedId.value,'');assert.equal(p.question.value,'请处理这笔咨询');
  }
});

test('客服历史轮询随弹层开启、关闭、切换会话与离页同步启停',async()=>{
  const p=page(path=>path==='/support/conversations/70'?supportDetail():undefined);
  await p.show();const calls=[],original=p.supportSession.setHistoryVisible;
  p.supportSession.setHistoryVisible=value=>{calls.push(value);original(value);};
  await p.openSupportHistory();assert.equal(p.historyVisible.value,true);assert.equal(calls.at(-1),true);
  p.historyChanged({show:false});assert.equal(p.historyVisible.value,false);assert.equal(calls.at(-1),false);
  await p.openSupportHistory();p.closeSupportHistory();assert.equal(p.historyVisible.value,false);assert.equal(calls.at(-1),false);
  await p.openSupportHistory();await p.openSupportConversation('70');assert.equal(p.historyVisible.value,false);assert.equal(calls.at(-1),false);
  await p.openSupportHistory();p.hooks.hide();assert.equal(p.historyVisible.value,false);assert.equal(calls.at(-1),false);
  assert.equal(p.supportPosts().length,0);
});

test('同一等待会话轮询到人工接管才提醒一次，后续相同状态不重复提示',async()=>{
  let status='WAITING';const p=page(path=>path==='/support/conversations/70'?supportDetail({status}):undefined,{supportId:'70'});
  await p.show();await flush();assert.equal(p.handoffBanner.value.tone,'waiting');assert.deepEqual(p.toasts,[]);
  status='HUMAN';await p.supportSession.loadDetail();assert.equal(p.handoffBanner.value.tone,'human');assert.match(p.handoffBanner.value.title,/人工客服已接入/);assert.deepEqual(p.toasts,['人工客服已接入，接下来由人工回复']);
  await p.supportSession.loadDetail();await p.supportSession.loadDetail();assert.equal(p.toasts.length,1);
});

test('打开已有人工会话只展示历史状态，不伪报此刻有人工新接入',async()=>{
  const p=page(path=>path==='/support/conversations/70'?supportDetail({status:'HUMAN'}):undefined,{supportId:'70'});
  await p.show();await flush();assert.equal(p.handoffBanner.value.tone,'human');assert.equal(p.supportConversation.value.status,'HUMAN');assert.deepEqual(p.toasts,[]);
  await p.supportSession.loadDetail();assert.deepEqual(p.toasts,[]);
});

test('离页、销毁或换账号后人工申请迟到，不回填会话、不弹申请成功提示',async()=>{
  for(const action of ['hide','unmount','account']){
    const pending=deferred(),p=page((path,method)=>path==='/support/conversations'&&method==='POST'?pending.promise:undefined,{goodsId:'28'});
    await p.show();p.question.value='未发送的文字';const sending=p.openSupport();assert.equal(p.handoffBanner.value.tone,'pending');
    if(action==='hide')p.hooks.hide();else if(action==='unmount')p.hooks.unmount();else p.auth.user={id:2};
    pending.resolve(supportDetail({status:'WAITING',goodsId:'28',messages:[]}));await sending;await flush();
    assert.equal(p.supportSelectedId.value,'');assert.equal(p.supportConversation.value,null);assert.equal(p.supportBusy.value,false);assert.equal(p.handoffFeedback.value,'');assert.deepEqual(p.toasts,[]);assert.equal(p.question.value,action==='account'?'':'未发送的文字');
  }
});


test('人工申请超时后商品标题晚到，重试仍沿用相同主题和幂等编号',async()=>{
  const metadata=deferred();let attempts=0;const p=page((path,method,data)=>{
    if(path.startsWith('/algorithms/assistant/context'))return metadata.promise;
    if(path==='/support/conversations'&&method==='POST')return ++attempts===1?Promise.reject(new Error('申请响应超时')):supportDetail({status:'WAITING',goodsId:data.goodsId,messages:[]});
  },{goodsId:'28'});
  await p.show();assert.equal(p.contextLoading.value,true);p.question.value='草稿仍需我确认后发送';await p.openSupport();metadata.resolve(context('GOODS',{product:{id:28,title:'稍后读取到的台灯标题'}}));await flush();await p.openSupport();
  const [first,second]=p.supportPosts();assert.equal(first.data.subject,'商品咨询 #28');assert.equal(second.data.subject,first.data.subject);assert.equal(second.data.clientRequestId,first.data.clientRequestId);assert.equal(p.question.value,'草稿仍需我确认后发送');assert.equal(p.handoffBanner.value.tone,'waiting');
});

test('已有AI会话申请人工时服务端直接返回HUMAN，仅提示一次真实接入',async()=>{
  const p=page((path,method)=>path==='/support/conversations/70'?supportDetail({status:'AI'}):path==='/support/conversations/70/handoff'&&method==='POST'?supportDetail({status:'HUMAN'}):undefined,{supportId:'70'});
  await p.show();await flush();assert.deepEqual(p.toasts,[]);await p.openSupport();assert.equal(p.handoffBanner.value.tone,'human');assert.equal(p.toasts.length,1);assert.match(p.toasts[0],/人工客服已接入/);assert.equal(p.supportPosts().length,1);
});


test('转人工传递已保存问答编号，原文导入确认后不重复显示，并保留输入草稿',async()=>{
 const p=page((path,method,data)=>{
  if(path==='/algorithms/assistant'&&method==='POST')return reply('卖家交付后7天自动确认收货。',{answerId:187,conversationId:'1870'});
  if(path==='/support/conversations'&&method==='POST')return supportDetail({status:'WAITING',assistantAnswerIds:['187'],messages:[{id:'801',role:'USER',content:'虚拟商品怎样交付？',assistantAnswerId:'187'},{id:'802',role:'AI',content:'卖家交付后7天自动确认收货。',assistantAnswerId:'187'}]});
 });
 await p.show();await p.send('虚拟商品怎样交付？');p.question.value='还在编辑的草稿';await p.openSupport();
 assert.deepEqual(p.supportPosts()[0].data.assistantAnswerIds,['187']);assert.equal(p.supportPosts()[0].data.initialMessage,undefined);
 assert.equal(p.turns.value.length,0);assert.equal(p.supportConversation.value.messages.filter(m=>m.role==='USER').length,1);assert.equal(p.question.value,'还在编辑的草稿');
});
test('历史问答未被服务器确认导入时，转接可重试且不移除原问题和草稿',async()=>{
 const p=page((path,method)=>{
  if(path==='/algorithms/assistant'&&method==='POST')return reply('原来的回答',{answerId:188,conversationId:'1880'});
  if(path==='/support/conversations'&&method==='POST')return supportDetail({status:'WAITING',messages:[]});
 });
 await p.show();await p.send('我已经发送的问题');p.question.value='还没发送的草稿';await p.openSupport();
 assert.equal(p.turns.value.length,1);assert.equal(p.question.value,'还没发送的草稿');assert.match(p.supportActionError.value,/尚未同步/);assert.equal(p.supportSelectedId.value,'');
 const first=p.supportPosts()[0].data.clientRequestId;await p.openSupport();assert.equal(p.supportPosts()[1].data.clientRequestId,first);
});
test('助手按钮兼容两套后端的名称字段，文字不会只剩图标',()=>{
 const template=fs.readFileSync(new URL('../src/pages/assistant/index.vue',import.meta.url),'utf8').split('<script setup>')[0];
 assert.ok(template.includes('{{action.label||action.title}}'));
});


const savedAssistant=(extra={})=>({id:'910',subject:'原来的商品问题',context:{goodsId:'42',orderNo:null,reservationId:null},createdAt:'2026-12-01T08:00:00Z',updatedAt:'2026-12-01T08:10:00Z',turns:[{id:'911',question:'原来的商品问题',reply:reply('原来的商品回答',{answerId:'911',conversationId:'910'}),createdAt:'2026-12-01T08:00:00Z'}],...extra});
const savedAssistantPage=record=>({content:[{id:record.id,type:'ASSISTANT',subject:record.subject,context:record.context,contextType:'GOODS',lastMessagePreview:record.turns.at(-1).reply.answer,updatedAt:record.updatedAt,turnCount:record.turns.length}],number:0,last:true});

test('对话记录默认读取助手历史，人工咨询按独立分组读取',async()=>{
  const record=savedAssistant();
  const p=page(path=>path.startsWith('/algorithms/assistant/history?')?savedAssistantPage(record):path.startsWith('/support/conversations?')?{content:[{id:'70',subject:'人工咨询记录',status:'CLOSED'}],number:0,last:true}:undefined);
  await p.show();await p.openHistory();assert.equal(p.historyVisible.value,true);assert.equal(p.historyMode.value,'assistant');assert.equal(p.assistantConversations.value[0].id,'910');
  assert.equal(p.supportHistory.value.length,0);assert.equal(p.calls.filter(call=>call.path.startsWith('/support/conversations?')).length,0);
  await p.switchHistoryMode('support');assert.equal(p.historyMode.value,'support');assert.equal(p.supportHistory.value[0].subject,'人工咨询记录');
  assert.equal(p.assistantConversations.value[0].subject,'原来的商品问题');assert.equal(p.posts().length,0);assert.equal(p.supportPosts().length,0);
});

test('恢复助手记录使用服务端商品关联，追问延续同一线程且只发送成功问题',async()=>{
  const record=savedAssistant();
  const p=page((path,method)=>path==='/algorithms/assistant/history/910'?record:path.startsWith('/algorithms/assistant/history?')?savedAssistantPage(record):path==='/algorithms/assistant'&&method==='POST'?reply('本线程的后续回答',{answerId:'912',conversationId:'910'}):undefined,{goodsId:'28'});
  await p.show();await p.openHistory();await p.openAssistantConversation('910');await flush();
  assert.equal(p.historyVisible.value,false);assert.equal(p.assistantConversationId.value,'910');assert.equal(p.supportActive.value,false);assert.equal(p.goodsId.value,'42');assert.equal(p.orderNo.value,'');assert.equal(p.reservationId.value,'');
  assert.equal(p.turns.value.length,1);assert.equal(p.turns.value[0].question,'原来的商品问题');assert.equal(p.answer.value.answer,'原来的商品回答');assert.equal(p.turns.value[0].status,'done');
  assert.ok(p.calls.some(call=>call.path==='/algorithms/assistant/context?goodsId=42'));
  await p.send('请再说说交付方式');const posted=p.posts()[0].data;assert.equal(posted.conversationId,'910');assert.equal(posted.goodsId,'42');assert.deepEqual(posted.previousQuestions,['原来的商品问题']);assert.equal(p.turns.value.length,2);assert.equal(p.answer.value.answer,'本线程的后续回答');
  assert.equal(p.supportPosts().length,0);
});

test('刷新后的页面仍可从服务端恢复原记录，浏览器没有本地问答也能续聊',async()=>{
  const record=savedAssistant({context:{goodsId:null,orderNo:'ORD-HISTORY-1',reservationId:null}});
  const handler=(path,method)=>path.startsWith('/algorithms/assistant/history?')?savedAssistantPage(record):path==='/algorithms/assistant/history/910'?record:path==='/algorithms/assistant'&&method==='POST'?reply('已继续原订单咨询',{answerId:'912',conversationId:'910'}):undefined;
  const first=page(handler);await first.show();await first.openHistory();first.dispose();
  const reloaded=page(handler);await reloaded.show();assert.equal(reloaded.turns.value.length,0);await reloaded.openHistory();await reloaded.openAssistantConversation(reloaded.assistantConversations.value[0].id);await flush();await reloaded.send('继续上次的订单问题');
  assert.equal(reloaded.orderNo.value,'ORD-HISTORY-1');assert.equal(reloaded.posts()[0].data.conversationId,'910');assert.deepEqual(reloaded.posts()[0].data.previousQuestions,['原来的商品问题']);assert.equal(reloaded.answer.value.answer,'已继续原订单咨询');
});

test('另一条助手记录读取失败保留当前线程、商品与输入草稿，可继续追问',async()=>{
  const p=page((path,method)=>path==='/algorithms/assistant/history/999'?Promise.reject(new Error('记录暂未读取成功')):path==='/algorithms/assistant'&&method==='POST'?reply('当前商品回答',{answerId:'911',conversationId:'910'}):undefined,{goodsId:'28'});
  await p.show();await p.send('当前商品问题');p.question.value='还没有发送的草稿';const previous=plain(p.turns.value);await p.openHistory();await p.openAssistantConversation('999');
  assert.match(p.assistantDetailError.value,/暂未读取/);assert.equal(p.assistantConversationId.value,'910');assert.equal(p.goodsId.value,'28');assert.equal(p.question.value,'还没有发送的草稿');assert.deepEqual(plain(p.turns.value),previous);assert.equal(p.answer.value.answer,'当前商品回答');
  p.closeSupportHistory();await p.ask();assert.equal(p.posts().at(-1).data.conversationId,'910');assert.deepEqual(p.posts().at(-1).data.previousQuestions,['当前商品问题']);
});

test('新对话保留当前关联但清空持久化线程编号，下一次发送创建新的记录',async()=>{
  const p=page((path,method)=>path==='/algorithms/assistant'&&method==='POST'?reply('已保存回答',{conversationId:'910',answerId:'911'}):undefined,{goodsId:'28'});
  await p.show();await p.send('旧问题');assert.equal(p.assistantConversationId.value,'910');p.newConversation();assert.equal(p.assistantConversationId.value,'');assert.equal(p.goodsId.value,'28');await p.send('新一轮问题');
  assert.equal(p.posts()[1].data.conversationId,undefined);assert.deepEqual(p.posts()[1].data.previousQuestions,[]);
});

test('切换账号清除助手历史、当前线程和弹层，旧账号迟到详情不能恢复',async()=>{
  const pending=deferred(),record=savedAssistant();
  const p=page((path,method)=>path.startsWith('/algorithms/assistant/history?')?savedAssistantPage(record):path==='/algorithms/assistant/history/910'?pending.promise:path==='/algorithms/assistant'&&method==='POST'?reply('账号一回答',{conversationId:'910'}):undefined);
  await p.show();await p.send('账号一问题');await p.openHistory();assert.equal(p.assistantConversations.value.length,1);const opening=p.openAssistantConversation('910');p.auth.user={id:2};pending.resolve(record);await opening;await flush();
  assert.equal(p.assistantConversationId.value,'');assert.equal(p.assistantConversations.value.length,0);assert.equal(p.turns.value.length,0);assert.equal(p.answer.value,null);assert.equal(p.question.value,'');assert.equal(p.goodsId.value,'');assert.equal(p.historyVisible.value,false);assert.equal(p.assistantDetailLoading.value,false);
});

test('用户页面不渲染内部规则来源，记录入口明确同时覆盖助手与人工',()=>{
  const template=fs.readFileSync(new URL('../src/pages/assistant/index.vue',import.meta.url),'utf8').split('<script setup>')[0];
  assert.ok(!template.includes('<AssistantSources'));assert.ok(template.includes('aria-label="对话记录"'));assert.ok(template.includes('role="tab"'));assert.ok(template.includes('助手对话'));assert.ok(template.includes('人工咨询'));
});


test('读取历史期间关闭弹层取消恢复，迟到详情不覆盖当前对话或草稿',async()=>{
  const pending=deferred(),record=savedAssistant({id:'920',subject:'另一件商品',context:{goodsId:'77',orderNo:null,reservationId:null}});
  const p=page((path,method)=>path.startsWith('/algorithms/assistant/history?')?savedAssistantPage(record):path==='/algorithms/assistant/history/920'?pending.promise:path==='/algorithms/assistant'&&method==='POST'?reply('当前对话回答',{answerId:'911',conversationId:'910'}):undefined,{goodsId:'28'});
  await p.show();await p.send('当前对话问题');p.question.value='继续编辑的草稿';await p.openHistory();const opening=p.openAssistantConversation('920');assert.equal(p.interfaceBusy.value,true);p.closeSupportHistory();pending.resolve(record);await opening;await flush();
  assert.equal(p.historyVisible.value,false);assert.equal(p.assistantConversationId.value,'910');assert.equal(p.goodsId.value,'28');assert.equal(p.turns.value.length,1);assert.equal(p.turns.value[0].question,'当前对话问题');assert.equal(p.question.value,'继续编辑的草稿');assert.equal(p.interfaceBusy.value,false);
  await p.ask();assert.equal(p.posts().at(-1).data.conversationId,'910');
});


test('新对话与重复关闭不对已关闭的历史弹层调用 close，避免旧关闭定时器吞掉下一次打开',async()=>{
  const p=page(),events=[];p.historyPopup.value={open(){events.push('open');},close(){events.push('close');}};await p.show();
  p.newConversation();assert.deepEqual(events,[]);await p.openHistory();assert.deepEqual(events,['open']);p.closeSupportHistory();p.closeSupportHistory();assert.deepEqual(events,['open','close']);
});


test('历史弹层打开尚未挂载时关闭与快速重开，只有最后一次有效打开生效',async()=>{
  const p=page(),events=[];p.historyPopup.value={open(){events.push('open');},close(){events.push('close');}};await p.show();
  const cancelled=p.openHistory();p.closeSupportHistory();await cancelled;assert.equal(events.filter(event=>event==='open').length,0);assert.equal(p.historyVisible.value,false);
  const obsolete=p.openHistory();p.closeSupportHistory();const latest=p.openHistory();await Promise.all([obsolete,latest]);
  assert.equal(events.filter(event=>event==='open').length,1);assert.equal(p.historyVisible.value,true);assert.equal(p.historyMode.value,'assistant');
});
