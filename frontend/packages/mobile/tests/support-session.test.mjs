import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reactive, effectScope } from 'vue';
import { pageAccount } from '../src/lib/page-session.mjs';
import { useSupportSession } from '../src/lib/support-session.mjs';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const detail=(extra={})=>({id:'10',subject:'审核咨询',status:'WAITING',messages:[{id:'1',role:'SYSTEM',content:'已提交人工待处理',createdAt:'2026-10-26T12:00:00'}],...extra});
const created=(content,extra={})=>detail({messages:[{id:'1',role:'SYSTEM',content:'已提交人工待处理'},{id:'2',role:'USER',content}],...extra});
const summary=id=>({id,subject:'真实咨询'+id,status:'WAITING',lastMessagePreview:'等待回复'});
const defaults=async path=>path==='/support/status'?{aiEnabled:false,modelReady:false,notice:'等待人工回复'}:path.includes('?page=')?{content:[],last:true,number:Number(new URLSearchParams(path.split('?')[1]).get('page'))}:detail({id:path.split('/').at(-1)});
function setup(handler,options={}) {
  const auth=reactive({accessToken:'test-token',user:{id:1,campusId:1}}),calls=[],timers=new Map(),scope=effectScope();let timerId=0;
  mock.method(globalThis,'setInterval',(fn,period)=>{timers.set(++timerId,{fn,period});return timerId;});
  mock.method(globalThis,'clearInterval',id=>timers.delete(id));
  const request=async(path,method='GET',data)=>{
    calls.push({path,method,data});const handled=handler?.(path,method,data);
    return handled===undefined?defaults(path):handled;
  };
  const state=scope.run(()=>useSupportSession({request,account:()=>auth.accessToken?JSON.stringify([pageAccount(auth),auth.user?.campusId??'']):'',confirm:options.confirm||(()=>Promise.resolve(true))}));
  return {...state,auth,calls,timers,writes:()=>calls.filter(call=>call.method==='POST'),cleanup(){state.dispose();scope.stop();mock.restoreAll();}};
}

test('进入融合页只读取客服状态，不自动建立会话或编造消息',async()=>{
  const h=setup();try{assert.equal(await h.activate(),true);assert.equal(h.conversation.value,null);assert.equal(h.selectedId.value,'');assert.equal(h.writes().length,0);assert.deepEqual(h.calls.map(call=>call.path),['/support/status']);assert.equal(h.availability.value.aiEnabled,false);}finally{h.cleanup();}
});
test('人工咨询用一次原子创建携带首条正文、单一上下文与幂等键',async()=>{
  const h=setup((path,method,data)=>method==='POST'?created(data.initialMessage):undefined);
  try{await h.activate();assert.equal(await h.create('  查询审核\n详细问题  ',{orderNo:'ORD-10',password:'private',receiverAddress:'private'}),true);const body=h.writes()[0].data;
    assert.deepEqual(Object.keys(body).sort(),['clientRequestId','initialMessage','orderNo','requestHuman','subject']);assert.equal(body.subject,'查询审核 详细问题');assert.equal(body.initialMessage,'查询审核\n详细问题');assert.equal(body.requestHuman,true);assert.equal(body.orderNo,'ORD-10');assert.ok(body.clientRequestId);assert.equal(h.selectedId.value,'10');assert.equal(h.busy.value,false);
  }finally{h.cleanup();}
});

test('点击转人工可直接提交真实申请，不发送首问、不虚构USER消息',async()=>{
  const h=setup((path,method)=>method==='POST'?detail():undefined);
  try{await h.activate();assert.equal(await h.requestHuman({goodsId:'28',question:'尚未发送的草稿',initialMessage:'不得上传',password:'不得上传'}),true);const body=h.writes()[0].data;assert.deepEqual(Object.keys(body).sort(),['clientRequestId','goodsId','requestHuman','subject']);assert.equal(body.subject,'申请人工客服');assert.equal(body.goodsId,'28');assert.equal(body.requestHuman,true);assert.equal(h.selectedId.value,'10');assert.equal(h.conversation.value.status,'WAITING');assert.equal(h.conversation.value.messages.some(message=>message.role==='USER'),false);assert.equal(h.busy.value,false);}finally{h.cleanup();}
});

test('人工申请支持一般问题及单一交易关联，概述规范化而不变成留言',async()=>{
  for(const context of [{},{orderNo:'ORD-1'},{reservationId:'9007199254740993'}]){
    const h=setup((path,method)=>method==='POST'?detail():undefined);
    try{await h.activate();await h.requestHuman(context,'  审核\n问题'+ '补'.repeat(130)+'  ');const body=h.writes()[0].data;assert.equal(body.subject.length,120);assert.equal(body.subject.includes('\n'),false);assert.equal(body.initialMessage,undefined);for(const [key,value]of Object.entries(context))assert.equal(body[key],value);}finally{h.cleanup();}
  }
});

test('人工申请拒绝非法和冲突关联，不用错误参数悄悄建立通用会话',async()=>{
  const h=setup();try{await h.activate();for(const context of [{goodsId:'bad'},{goodsId:'28',orderNo:'ORD-1'},{reservationId:Number.MAX_SAFE_INTEGER+1},{orderNo:'ORD/../../'}])assert.equal(await h.requestHuman(context),false);assert.equal(await h.requestHuman({},' '),false);assert.equal(await h.requestHuman({},null),false);assert.equal(h.writes().length,0);assert.equal(h.selectedId.value,'');}finally{h.cleanup();}
});

test('人工申请未知结果重试复用标识，失败不选择会话也不锁住普通助手',async()=>{
  let attempts=0;const h=setup((path,method)=>method==='POST'?(++attempts===1?Promise.reject(Error('申请响应超时')):detail()):undefined);
  try{await h.activate();assert.equal(await h.requestHuman({goodsId:'28'}),false);assert.equal(h.selectedId.value,'');assert.equal(h.conversation.value,null);assert.equal(h.busy.value,false);assert.equal(h.operation.value,'');assert.match(h.actionError.value,/超时/);await h.loadStatus();assert.equal(await h.requestHuman({goodsId:'28'}),true);assert.equal(h.writes()[0].data.clientRequestId,h.writes()[1].data.clientRequestId);}finally{h.cleanup();}
});

test('人工申请仅接受真实WAITING、HUMAN或CLOSED响应，异常状态不假报成功',async()=>{
  for(const status of ['WAITING','HUMAN','CLOSED']){
    let attempts=0;const h=setup((path,method)=>method==='POST'?detail({status:++attempts===1?'AI':status}):undefined);
    try{await h.activate();assert.equal(await h.requestHuman(),false);assert.match(h.actionError.value,/人工申请尚未确认/);assert.equal(h.selectedId.value,'');assert.equal(h.conversation.value,null);assert.equal(await h.requestHuman(),true);assert.equal(h.conversation.value.status,status);assert.equal(h.writes()[0].data.clientRequestId,h.writes()[1].data.clientRequestId);}finally{h.cleanup();}
  }
});

test('人工申请连点只提交一次，离页未知结果返回后沿用原标识',async()=>{
  const pending=deferred();let attempts=0;const h=setup((path,method)=>method==='POST'?(++attempts===1?pending.promise:detail()):undefined);
  try{await h.activate();const first=h.requestHuman();assert.equal(h.operation.value,'requestHuman');assert.equal(await h.requestHuman(),false);assert.equal(h.writes().length,1);h.deactivate();pending.resolve(detail());assert.equal(await first,false);assert.equal(h.selectedId.value,'');await h.activate();assert.equal(await h.requestHuman(),true);assert.equal(h.writes()[0].data.clientRequestId,h.writes()[1].data.clientRequestId);assert.equal(await h.requestHuman(),false);assert.equal(h.writes().length,2);}finally{h.cleanup();}
});

test('已有会话不重复申请；申请幂等标识不跨概述、关联或账号复用',async()=>{
  const h=setup((path,method)=>method==='POST'?Promise.reject(Error('申请响应超时')):undefined);
  try{await h.activate();await h.open('10');assert.equal(await h.requestHuman(),false);assert.equal(h.writes().length,0);h.clearCurrent();await h.requestHuman({goodsId:'28'});await h.requestHuman({goodsId:'29'});await h.requestHuman({goodsId:'29'},'另一个问题');h.auth.user={id:2,campusId:2};await flush();await h.requestHuman({goodsId:'29'},'另一个问题');assert.equal(new Set(h.writes().map(call=>call.data.clientRequestId)).size,4);}finally{h.cleanup();}
});
test('首条正文保留600字，概述压成单行最多120字',async()=>{
  const h=setup((path,method,data)=>method==='POST'?created(data.initialMessage):undefined);try{await h.activate();const message='问'.repeat(300)+'\n'+'题'.repeat(299);await h.create(message);assert.equal(h.writes()[0].data.subject.length,120);assert.equal(h.writes()[0].data.initialMessage,message);assert.equal(h.writes()[0].data.subject.includes('\n'),false);}finally{h.cleanup();}
});
test('首条空内容、过长问题与非法或多个关联编号均不提交',async()=>{
  const h=setup();try{await h.activate();for(const text of ['', ' ', '问'.repeat(601),null])assert.equal(await h.create(text),false);
    for(const context of [{goodsId:'2',reservationId:'3'},{orderNo:'ORD&admin=1'},{goodsId:'-1'},{goodsId:Number.MAX_SAFE_INTEGER+1},{orderNo:{}}])assert.equal(await h.create('问题',context),false);
    assert.equal(h.writes().length,0);assert.ok(h.actionError.value);
  }finally{h.cleanup();}
});
test('空关联字段允许普通咨询，不发送账号、地址和客户端角色',async()=>{
  const h=setup((path,method,data)=>method==='POST'?created(data.initialMessage):undefined);try{await h.activate();await h.create('请人工帮忙',{goodsId:null,orderNo:'',reservationId:undefined,ownerId:999,role:'STAFF'});assert.deepEqual(Object.keys(h.writes()[0].data).sort(),['clientRequestId','initialMessage','requestHuman','subject']);}finally{h.cleanup();}
});
test('创建超时相同首问重试复用键，修改正文或上下文使用新键',async()=>{
  const h=setup((path,method)=>method==='POST'?Promise.reject(Error('网络超时')):undefined);
  try{await h.activate();await h.create('问题',{goodsId:'8'});await h.create('问题',{goodsId:'8'});assert.equal(h.writes()[0].data.clientRequestId,h.writes()[1].data.clientRequestId);await h.create('补充问题',{goodsId:'8'});assert.notEqual(h.writes()[1].data.clientRequestId,h.writes()[2].data.clientRequestId);await h.create('补充问题',{goodsId:'9'});assert.notEqual(h.writes()[2].data.clientRequestId,h.writes()[3].data.clientRequestId);assert.equal(h.selectedId.value,'');assert.match(h.actionError.value,/超时/);}finally{h.cleanup();}
});
test('创建响应未保存首条问题或仍是AI时不报成功，保留原幂等键重试',async()=>{
  for(const incomplete of [detail(),created('其他问题'),created('请求人工',{status:'AI'})]){
    let attempt=0;const h=setup((path,method,data)=>method==='POST'?(++attempt===1?incomplete:created(data.initialMessage)):undefined);
    try{await h.activate();assert.equal(await h.create('请求人工'),false);assert.equal(h.selectedId.value,'');assert.equal(h.conversation.value,null);assert.match(h.actionError.value,/尚未确认/);assert.equal(await h.create('请求人工'),true);assert.equal(h.writes()[0].data.clientRequestId,h.writes()[1].data.clientRequestId);}finally{h.cleanup();}
  }
});
test('创建期间重复点击只提交一次，离页未知结果重试仍复用键',async()=>{
  const pending=deferred();let writes=0;const h=setup((path,method,data)=>method==='POST'?(++writes===1?pending.promise:created(data.initialMessage)):undefined);
  try{await h.activate();const first=h.create('问题',{goodsId:'8'});assert.equal(await h.create('问题',{goodsId:'8'}),false);assert.equal(h.clearCurrent(),false);h.deactivate();pending.resolve(detail());assert.equal(await first,false);assert.equal(h.selectedId.value,'');await h.activate();assert.equal(await h.create('问题',{goodsId:'8'}),true);assert.equal(h.writes()[0].data.clientRequestId,h.writes()[1].data.clientRequestId);}finally{h.cleanup();}
});
test('普通令牌刷新不取消客服写入或清空已读会话',async()=>{
  const pending=deferred(),h=setup((path,method)=>method==='POST'?pending.promise:undefined);
  try{await h.activate();await h.open('10');const writing=h.send('问题');h.auth.accessToken='refreshed';pending.resolve(detail({messages:[{id:'2',role:'USER',content:'问题'}]}));assert.equal(await writing,true);assert.equal(h.conversation.value.messages[0].content,'问题');}finally{h.cleanup();}
});
test('发送失败返回false且重试同文复用键，改文则使用新键',async()=>{
  const h=setup((path,method)=>method==='POST'?Promise.reject(Error('发送超时')):undefined);
  try{await h.activate();await h.open('10');assert.equal(await h.send('请查审核'),false);await h.send('请查审核');assert.equal(h.writes()[0].data.clientMessageId,h.writes()[1].data.clientMessageId);await h.send('补充情况');assert.notEqual(h.writes()[1].data.clientMessageId,h.writes()[2].data.clientMessageId);assert.match(h.actionError.value,/发送超时/);}finally{h.cleanup();}
});
test('发送成功仅显示服务端USER与STAFF记录，不本地补造AI回答',async()=>{
  const messages=[{id:'2',role:'USER',content:'问题'},{id:'3',role:'STAFF',content:'真实后台回复'}];const h=setup((path,method)=>method==='POST'?detail({status:'HUMAN',messages}):undefined);
  try{await h.activate();await h.open('10');assert.equal(await h.send('问题'),true);assert.deepEqual(h.conversation.value.messages,messages);assert.equal(h.conversation.value.status,'HUMAN');assert.equal(h.busy.value,false);}finally{h.cleanup();}
});
test('已关闭会话和超长内容不允许发送',async()=>{
  const h=setup();try{await h.activate();await h.open('10');assert.equal(await h.send('问'.repeat(601)),false);assert.match(h.actionError.value,/600/);h.conversation.value=detail({status:'CLOSED'});assert.equal(await h.send('问题'),false);assert.equal(h.writes().length,0);}finally{h.cleanup();}
});
test('等待人工仍可留言，WAITING不误报人工已接入',async()=>{
  const h=setup((path,method)=>method==='POST'?detail({messages:[{id:'2',role:'USER',content:'补充'}]}):undefined);try{await h.activate();await h.open('10');await h.send('补充');assert.equal(h.writes()[0].path,'/support/conversations/10/messages');assert.equal(h.conversation.value.status,'WAITING');}finally{h.cleanup();}
});
test('发送期间明细刷新不覆盖较新的写入响应',async()=>{
  const pending=deferred();let gets=0;const h=setup((path,method)=>path==='/support/conversations/10'&&method==='GET'?(++gets===1?detail():pending.promise):method==='POST'?detail({messages:[{id:'2',role:'STAFF',content:'新回复'}]}):undefined);
  try{await h.activate();await h.open('10');const old=h.loadDetail();await h.send('补充');pending.resolve(detail());assert.equal(await old,false);assert.equal(h.conversation.value.messages[0].content,'新回复');}finally{h.cleanup();}
});
test('转人工使用真实handoff接口，只允许AI状态且成功后不重复转接',async()=>{
  const h=setup((path,method)=>method==='POST'?detail():path==='/support/conversations/10'?detail({status:'AI'}):undefined);
  try{await h.activate();await h.open('10');assert.equal(await h.handoff(),true);assert.equal(await h.handoff(),false);assert.equal(h.writes().length,1);assert.equal(h.writes()[0].path,'/support/conversations/10/handoff');assert.equal(h.conversation.value.status,'WAITING');}finally{h.cleanup();}
});
test('结束会话只在确认且真实接口成功后进入CLOSED',async()=>{
  const h=setup((path,method)=>method==='POST'?detail({status:'CLOSED',orderNo:'ORD-10'}):undefined);
  try{await h.activate();await h.open('10');assert.equal(await h.close(),true);assert.equal(h.writes()[0].path,'/support/conversations/10/close');assert.equal(h.conversation.value.status,'CLOSED');assert.equal(h.conversation.value.orderNo,'ORD-10');assert.equal(h.clearCurrent(),true);assert.equal(h.selectedId.value,'');}finally{h.cleanup();}
});

test('转人工返回仍AI不能报成功或覆盖旧详情，后续GET确认人工状态恢复',async()=>{
  let status='AI';const original=detail({status:'AI',subject:'原来的咨询'});
  const h=setup((path,method)=>method==='POST'?detail({status:'AI',subject:'未确认的响应'}):path==='/support/conversations/10'?{...original,status}:undefined);
  try{await h.activate();await h.open('10');const before=h.conversation.value;assert.equal(await h.handoff(),false);assert.equal(h.conversation.value,before);assert.equal(h.conversation.value.subject,'原来的咨询');assert.match(h.actionError.value,/人工申请状态尚未确认/);assert.equal(h.busy.value,false);await h.loadDetail();assert.match(h.actionError.value,/尚未确认/);status='WAITING';await h.loadDetail();assert.equal(h.conversation.value.status,'WAITING');assert.equal(h.actionError.value,'');}finally{h.cleanup();}
});

test('结束返回非CLOSED不能报成功或覆盖旧详情，后续GET关闭后恢复',async()=>{
  for(const returnedStatus of ['AI','WAITING','HUMAN']){
    let status='HUMAN';const original=detail({status,subject:'原来的咨询'});
    const h=setup((path,method)=>method==='POST'?detail({status:returnedStatus,subject:'未确认的响应'}):path==='/support/conversations/10'?{...original,status}:undefined);
    try{await h.activate();await h.open('10');const before=h.conversation.value;assert.equal(await h.close(),false);assert.equal(h.conversation.value,before);assert.equal(h.conversation.value.status,'HUMAN');assert.match(h.actionError.value,/结束咨询状态尚未确认/);assert.equal(h.busy.value,false);await h.loadDetail();assert.match(h.actionError.value,/尚未确认/);status='CLOSED';await h.loadDetail();assert.equal(h.conversation.value.status,'CLOSED');assert.equal(h.actionError.value,'');}finally{h.cleanup();}
  }
});
test('结束确认取消或离页后同意，不会提交旧会话操作',async()=>{
  const no=setup(undefined,{confirm:async()=>false});try{await no.activate();await no.open('10');assert.equal(await no.close(),false);assert.equal(no.writes().length,0);assert.equal(no.busy.value,false);}finally{no.cleanup();}
  const modal=deferred(),h=setup(undefined,{confirm:()=>modal.promise});try{await h.activate();await h.open('10');const closing=h.close();h.deactivate();modal.resolve(true);assert.equal(await closing,false);assert.equal(h.writes().length,0);assert.equal(h.busy.value,false);}finally{h.cleanup();}
});
test('历史分页失败保留已读行，重试相同页并按编号去重',async()=>{
  let next=0;const h=setup(path=>path.includes('?page=0')?{content:[summary('10')],last:false,number:0}:path.includes('?page=1')?(++next===1?Promise.reject(Error('断网')):{content:[summary('10'),summary('11')],last:true,number:1}):undefined);
  try{await h.activate();await h.loadHistory();assert.equal(await h.loadHistory(false),false);assert.equal(h.historyPage.value,0);assert.equal(h.history.value.length,1);await h.retryHistory();assert.equal(h.history.value.length,2);assert.equal(h.historyPage.value,1);assert.equal(h.calls.filter(call=>call.path.includes('?page=1')).length,2);assert.equal(await h.loadHistory(false),false);}finally{h.cleanup();}
});
test('刷新历史失败重试第一页，不能错误地请求下一页',async()=>{
  let count=0;const h=setup(path=>path.includes('?page=0')?(++count===2?Promise.reject(Error('断网')):{content:[summary('10')],last:false,number:0}):undefined);
  try{await h.activate();await h.loadHistory();await h.loadHistory();await h.retryHistory();assert.equal(h.calls.filter(call=>call.path.includes('?page=0')).length,3);assert.equal(h.calls.some(call=>call.path.includes('?page=1')),false);}finally{h.cleanup();}
});
test('畸形历史分页与行不当作空列表，合法空页正常',async()=>{
  for(const bad of [{content:[],last:'true',number:0},{content:[],last:true,number:1},{content:[null],last:true,number:0},{content:[{id:'10'}],last:true,number:0}]){
    const h=setup(path=>path.includes('?page=')?bad:undefined);try{await h.activate();assert.equal(await h.loadHistory(),false);assert.match(h.historyError.value,/响应异常/);assert.equal(h.historyPage.value,-1);}finally{h.cleanup();}
  }
  const h=setup();try{await h.activate();assert.equal(await h.loadHistory(),true);assert.equal(h.historyHasMore.value,false);assert.equal(h.history.value.length,0);}finally{h.cleanup();}
});
test('客服状态类型错误不能显示成AI未启用',async()=>{
  for(const bad of [{},{aiEnabled:'false',modelReady:false,notice:'说明'},{aiEnabled:false,modelReady:0,notice:'说明'}]){
    const h=setup(path=>path==='/support/status'?bad:undefined);try{assert.equal(await h.activate(),false);assert.equal(h.availability.value,null);assert.match(h.statusError.value,/响应异常/);}finally{h.cleanup();}
  }
});
test('会话ID、角色和消息正文必须真实有效，不使用畸形返回值',async()=>{
  for(const bad of [detail({id:'11'}),detail({status:'UNKNOWN'}),detail({messages:[{id:'1',role:'ADMIN',content:'假回复'}]}),detail({messages:[{id:'1',role:'STAFF',content:{text:'错误格式'}}]})]){
    const h=setup(path=>path==='/support/conversations/10'?bad:undefined);try{await h.activate();assert.equal(await h.open('10'),false);assert.equal(h.conversation.value,null);assert.match(h.detailError.value,/响应异常/);assert.equal(await h.send('问题'),false);}finally{h.cleanup();}
  }
});
test('账号或校区改变后清除所有私有状态，旧明细不能回填',async()=>{
  for(const change of ['account','campus']){const pending=deferred(),h=setup(path=>path==='/support/conversations/10'?pending.promise:undefined);
    try{await h.activate();const opening=h.open('10');if(change==='account')h.auth.user={id:2,campusId:2};else h.auth.user.campusId=2;pending.resolve(detail());assert.equal(await opening,false);await flush();assert.equal(h.selectedId.value,'');assert.equal(h.conversation.value,null);assert.equal(h.history.value.length,0);}finally{h.cleanup();}
  }
});
test('旧账号写入finally不能解除新账号进行中的操作锁',async()=>{
  const first=deferred(),second=deferred();let writes=0;const h=setup((path,method)=>method==='POST'?(++writes===1?first.promise:second.promise):undefined);
  try{await h.activate();const old=h.create('旧问题');h.auth.user={id:2,campusId:2};await flush();const next=h.create('新问题');first.resolve(created('旧问题'));assert.equal(await old,false);assert.equal(h.busy.value,true);second.resolve(created('新问题',{id:'20'}));assert.equal(await next,true);assert.equal(h.selectedId.value,'20');assert.equal(h.busy.value,false);}finally{h.cleanup();}
});
test('离页、清空会话或卸载丢弃迟到响应，期间不显示旧内容',async()=>{
  for(const action of ['hide','clear','dispose']){const pending=deferred(),h=setup(path=>path==='/support/conversations/10'?pending.promise:undefined);
    try{await h.activate();const old=h.open('10');if(action==='hide')h.deactivate();else if(action==='clear')h.clearCurrent();else h.dispose();pending.resolve(detail());assert.equal(await old,false);assert.equal(h.conversation.value,null);}finally{h.cleanup();}
  }
});
test('5秒轮询仅在活跃会话读取，隐藏与关闭后停止请求，不自动写入',async()=>{
  const h=setup();try{await h.activate();await h.open('10');assert.equal(h.timers.size,1);const tick=[...h.timers.values()][0];assert.equal(tick.period,5000);let count=h.calls.length;tick.fn();await flush();assert.equal(h.calls.length,count+1);h.conversation.value=detail({status:'CLOSED'});count=h.calls.length;tick.fn();await flush();assert.equal(h.calls.length,count);h.deactivate();assert.equal(h.timers.size,0);tick.fn();await flush();assert.equal(h.calls.length,count);assert.equal(h.writes().length,0);}finally{h.cleanup();}
});
test('轮询和普通刷新不执行任何页面滚动，由融合页决定展示位置',async()=>{
  const h=setup();try{await h.activate();await h.open('10');const tick=[...h.timers.values()][0];tick.fn();await flush();await h.loadDetail();assert.equal(h.writes().length,0);assert.equal(typeof h.scrollLatest,'undefined');}finally{h.cleanup();}
});
test('重复activate不累积定时器，注销后不发网络请求',async()=>{
  const h=setup();try{await h.activate();await h.activate();assert.equal(h.timers.size,1);h.auth.accessToken='';await flush();const count=h.calls.length;assert.equal(h.timers.size,0);assert.equal(await h.activate(),false);assert.equal(await h.create('问题'),false);assert.equal(h.calls.length,count);}finally{h.cleanup();}
});
test('同会话读取失败保留已读记录，首次无权限不能显示记录或继续发送',async()=>{
  let fail=false;const h=setup(path=>path==='/support/conversations/10'&&fail?Promise.reject(Error('网络暂时中断')):undefined);
  try{await h.activate();await h.open('10');const previous=h.conversation.value;fail=true;assert.equal(await h.loadDetail(),false);assert.equal(h.conversation.value,previous);assert.match(h.detailError.value,/网络暂时中断/);}finally{h.cleanup();}
  const first=setup(path=>path==='/support/conversations/10'?Promise.reject(Error('无权访问')):undefined);try{await first.activate();assert.equal(await first.open('10'),false);assert.equal(first.conversation.value,null);assert.equal(await first.send('不能发送'),false);assert.equal(first.writes().length,0);}finally{first.cleanup();}
});
test('切换历史会话时仅显示目标会话，不在加载期间继续展示旧会话',async()=>{
  const pending=deferred(),h=setup(path=>path==='/support/conversations/11'?pending.promise:undefined);try{await h.activate();await h.open('10');const opening=h.open('11');assert.equal(h.selectedId.value,'11');assert.equal(h.conversation.value,null);pending.resolve(detail({id:'11'}));assert.equal(await opening,true);assert.equal(h.conversation.value.id,'11');}finally{h.cleanup();}
});

test('详情轮询同步已加载摘要，仅复制摘要字段且不覆盖时间更新的历史',async()=>{
  let latest=false;
  const h=setup(path=>path.includes('?page=')?{content:[{...summary('10'),updatedAt:'2026-10-27T10:00:00'}],number:0,last:true}:path==='/support/conversations/10'?detail({status:latest?'HUMAN':'WAITING',updatedAt:latest?'2026-10-27T11:00:00':'2026-10-27T09:00:00',lastMessagePreview:latest?'客服已回复':'较旧消息',assignedStaffId:'999',goodsId:'28',messages:[{id:'9',role:'STAFF',content:'正文不进入摘要'}]}):undefined);
  try{await h.activate();await h.loadHistory();await h.open('10');assert.equal(h.history.value[0].lastMessagePreview,'等待回复');latest=true;await [...h.timers.values()][0].fn();assert.equal(h.history.value[0].status,'HUMAN');assert.equal(h.history.value[0].lastMessagePreview,'客服已回复');assert.deepEqual(Object.keys(h.history.value[0]).sort(),['contextId','contextType','id','lastMessagePreview','status','subject','updatedAt']);}finally{h.cleanup();}
});

test('历史弹层可见时轮询所有已加载页，无当前会话也能刷新且保留加载范围',async()=>{
  let revision=0;
  const h=setup(path=>path.includes('?page=')?{content:[{...summary(path.includes('page=0')?'10':'11'),lastMessagePreview:'回复'+revision}],number:path.includes('page=0')?0:1,last:false}:undefined);
  try{await h.activate();await h.loadHistory();await h.loadHistory(false);assert.equal(h.historyPage.value,1);revision=1;const before=h.calls.length;h.setHistoryVisible(true);assert.equal(h.calls.length,before);await [...h.timers.values()][0].fn();assert.deepEqual(h.calls.slice(before).map(call=>call.path),['/support/conversations?page=0&size=20','/support/conversations?page=1&size=20']);assert.equal(h.historyPage.value,1);assert.equal(h.historyHasMore.value,true);assert.deepEqual(h.history.value.map(row=>row.lastMessagePreview),['回复1','回复1']);h.setHistoryVisible(false);const count=h.calls.length;await [...h.timers.values()][0].fn();assert.equal(h.calls.length,count);}finally{h.cleanup();}
});

test('历史后台刷新原子保留旧页，失败重试全范围，末页收缩按真实结果更新',async()=>{
  let refreshing=false,fail=true,shrink=false;
  const h=setup(path=>{
    if(!path.includes('?page='))return;
    const page=path.includes('page=0')?0:1;
    if(refreshing&&page===1&&fail)return Promise.reject(Error('第二页暂时失败'));
    return{content:[{...summary(page?'11':'10'),lastMessagePreview:refreshing?'更新后':'更新前'}],number:page,last:shrink||page===1};
  });
  try{await h.activate();await h.loadHistory();await h.loadHistory(false);h.setHistoryVisible(true);refreshing=true;await [...h.timers.values()][0].fn();assert.match(h.historyError.value,/第二页/);assert.equal(h.historyPage.value,1);assert.deepEqual(h.history.value.map(row=>row.lastMessagePreview),['更新前','更新前']);fail=false;const before=h.calls.length;await h.retryHistory();assert.equal(h.calls.length,before+2);assert.deepEqual(h.history.value.map(row=>row.lastMessagePreview),['更新后','更新后']);shrink=true;await [...h.timers.values()][0].fn();assert.equal(h.historyPage.value,0);assert.equal(h.historyHasMore.value,false);assert.equal(h.history.value.length,1);}finally{h.cleanup();}
});

test('历史刷新不与其他轮询叠请求，弹层关闭及离页丢弃迟到刷新',async()=>{
  for(const action of ['popup','hide']){
    const pending=deferred();let reads=0;
    const h=setup(path=>path.includes('?page=')?(++reads===1?{content:[summary('10')],number:0,last:true}:pending.promise):undefined);
    try{await h.activate();await h.loadHistory();h.setHistoryVisible(true);const tick=[...h.timers.values()][0];const refreshing=tick.fn();await tick.fn();assert.equal(reads,2);assert.equal(h.historyLoading.value,true);if(action==='popup')h.setHistoryVisible(false);else h.deactivate();pending.resolve({content:[{...summary('10'),lastMessagePreview:'迟到回复'}],number:0,last:true});await refreshing;assert.equal(h.history.value[0].lastMessagePreview,'等待回复');assert.equal(h.historyLoading.value,false);}finally{h.cleanup();}
  }
});

test('写入会话时不启动历史刷新，写入完成也保留历史分页范围',async()=>{
  const pending=deferred();const h=setup((path,method,data)=>method==='POST'?pending.promise:path.includes('?page=')?{content:[summary(path.includes('page=0')?'10':'11')],number:path.includes('page=0')?0:1,last:false}:undefined);
  try{await h.activate();await h.open('10');await h.loadHistory();await h.loadHistory(false);h.setHistoryVisible(true);const writing=h.send('补充');const count=h.calls.length;await [...h.timers.values()][0].fn();assert.equal(h.calls.length,count);assert.equal(await h.loadHistory(),false);pending.resolve(detail({lastMessagePreview:'补充',messages:[{id:'2',role:'USER',content:'补充'}]}));assert.equal(await writing,true);assert.equal(h.historyPage.value,1);assert.equal(h.historyHasMore.value,true);assert.equal(h.history.value[0].lastMessagePreview,'补充');}finally{h.cleanup();}
});

test('写入优先使正在刷新的旧历史失效，不让迟到结果覆盖写入摘要',async()=>{
  const pending=deferred();let reads=0;
  const h=setup((path,method)=>method==='POST'?detail({lastMessagePreview:'新留言'}):path.includes('?page=')?(++reads===1?{content:[summary('10')],number:0,last:true}:pending.promise):undefined);
  try{await h.activate();await h.open('10');await h.loadHistory();h.setHistoryVisible(true);const refreshing=[...h.timers.values()][0].fn();await flush();await h.send('新留言');pending.resolve({content:[{...summary('10'),lastMessagePreview:'旧数据'}],number:0,last:true});await refreshing;assert.equal(h.history.value[0].lastMessagePreview,'新留言');assert.equal(h.historyPage.value,0);}finally{h.cleanup();}
});

test('转人工或结束响应丢失后仅在服务器确认目标状态时消除相应错误',async()=>{
  for(const action of ['handoff','close']){
    let status='AI';const h=setup((path,method)=>method==='POST'?Promise.reject(Error(action+'响应超时')):path==='/support/conversations/10'?detail({status}):undefined);
    try{await h.activate();await h.open('10');assert.equal(await h[action](),false);await h.loadDetail();assert.match(h.actionError.value,/超时/);status=action==='handoff'?'HUMAN':'WAITING';await h.loadDetail();if(action==='close'){assert.match(h.actionError.value,/超时/);status='CLOSED';await h.loadDetail();}assert.equal(h.actionError.value,'');assert.equal(h.conversation.value.status,status);}finally{h.cleanup();}
  }
});

test('状态操作恢复不能清发送错误和幂等键，隐藏后可根据真实状态恢复',async()=>{
  let status='AI';const h=setup((path,method)=>method==='POST'?Promise.reject(Error('网络超时')):path==='/support/conversations/10'?detail({status}):undefined);
  try{await h.activate();await h.open('10');await h.handoff();await h.send('请协助');const key=h.writes().at(-1).data.clientMessageId;status='HUMAN';await h.loadDetail();assert.equal(h.actionError.value,'网络超时');await h.send('请协助');assert.equal(h.writes().at(-1).data.clientMessageId,key);status='AI';await h.loadDetail();await h.handoff();h.deactivate();status='WAITING';await h.activate();assert.equal(h.actionError.value,'');}finally{h.cleanup();}
});

test('创建失败的幂等键不被历史轮询清除，账号切换不保留历史可见状态',async()=>{
  const h=setup((path,method)=>method==='POST'?Promise.reject(Error('创建超时')):undefined);
  try{await h.activate();await h.loadHistory();h.setHistoryVisible(true);await h.create('原问题');const key=h.writes()[0].data.clientRequestId;await [...h.timers.values()][0].fn();assert.equal(h.actionError.value,'创建超时');await h.create('原问题');assert.equal(h.writes()[1].data.clientRequestId,key);h.auth.user={id:2,campusId:2};await flush();const count=h.calls.length;await [...h.timers.values()][0].fn();assert.equal(h.calls.length,count);}finally{h.cleanup();}
});
test('客服发送保留模型降级超时，人工首条创建仍使用普通请求时间',async()=>{
  const api=fs.readFileSync(new URL('../src/lib/api.js',import.meta.url),'utf8'),body=api.match(/function transport\([\s\S]*?\n\}/)[0],seen=[];
  const transport=new Function('uni','API_BASE',body+';return transport;')({request:options=>{seen.push(options);options.success({});}},'/api');
  for(const [path,method] of [['/support/conversations/10/messages','POST'],['/support/conversations/10/messages','GET'],['/support/conversations','POST'],['/support/status','GET'],['/algorithms/assistant','POST']])await transport(path,method,{},'test-only');
  assert.deepEqual(seen.map(call=>call.timeout),[35000,20000,20000,20000,35000]);
});
