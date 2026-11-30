import {rememberConversationEntry,takeConversationEntry} from '../src/lib/conversation-entry.mjs';
import { chatPurchases } from '../src/lib/chat-purchases.mjs';
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { pageAccount, createPageSession } from '../src/lib/page-session.mjs'
import { mergeChatMessages,chatTimeline,parseGoodsCard,canRecallMessage,chatReceiptBatch,mergeChatReceipts } from '../src/lib/chat.mjs'
const require=createRequire(import.meta.url),vue=require('vue')
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
const product={id:30,title:'二手电热水壶',price:65,status:'SOLD',images:['/uploads/goods/photo.jpg'],seller:{id:2,username:'seller'}}
const defaults=async path=>path.startsWith('/messages/conversations?')?{content:[],totalPages:0,last:true}:path==='/goods/30'?product:path==='/users/2'?{id:2,username:'卖家真实昵称'}:{}
function page(handler=defaults,options={}){
 const source=fs.readFileSync(new URL('../src/pages/chat/index.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'')
 const auth=vue.reactive({accessToken:'one',user:{id:1}}),hooks={},calls=[],routes=[],scope=vue.effectScope()
 const state=scope.run(()=>vm.runInNewContext(source+';({load,refresh,loadContext,send,sendImage,openGoods,goods,goodsId,userId,name,items,content,error,sendError,contextError,contextLoading,loading,busy,ready,canSend,routeError,conversationId})',{
  ...vue,auth,takeConversationEntry,chatPurchases,pageAccount,createPageSession,mergeChatMessages,chatTimeline,parseGoodsCard,canRecallMessage,chatReceiptBatch,mergeChatReceipts,notify(){},request:async(path,method='GET',data)=>{calls.push({path,method,data});return handler(path,method,data)},requireAuth:()=>!!auth.accessToken,
  uploadImages:options.uploadImages||(()=>Promise.resolve([])),go:path=>routes.push(path),time:String,money:String,media:String,statusText:String,
  uni:{pageScrollTo(){}},setInterval:()=>1,clearInterval(){},
  onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn
 }))
 hooks.load(options.route||{userId:'2',goodsId:'30',name:'伪造昵称'})
 return{...state,auth,hooks,calls,routes,show:async()=>{hooks.show();await flush()},close:()=>{hooks.unload();scope.stop()}}
}
const conversation=(extra={})=>({conversationId:10,otherUserId:2,otherUsername:'真实卖家',...extra})
const withConversation=async path=>path.startsWith('/messages/conversations?')?{content:[conversation()],totalPages:1,last:true}:path.endsWith('/messages?size=50')?{content:[{messageId:8,senderId:2,receiverId:1,messageType:'TEXT',content:'你好'}]}:defaults(path)

test('商品入口读取真实已售商品卡和真实用户名，不发送消息或创建会话',async()=>{
 const p=page();try{await p.show();assert.equal(p.goods.value.title,product.title);assert.equal(p.goods.value.status,'SOLD');assert.equal(p.name.value,'卖家真实昵称');assert.equal(p.canSend.value,true);assert.equal(p.calls.filter(x=>x.method==='POST').length,0);p.openGoods();assert.equal(p.routes[0],'/pages/goods/detail?id=30')}finally{p.close()}
})
test('商品无权读取不造商品信息，合法聊天仍可继续',async()=>{
 const p=page(async path=>{if(path==='/goods/30')throw Error('无权查看该商品');return defaults(path)});try{await p.show();assert.equal(p.goods.value,null);assert.equal(p.contextError.value,'无权查看该商品');assert.equal(p.canSend.value,true);p.openGoods();assert.equal(p.routes.length,0)}finally{p.close()}
})
test('非双方商品不能被展示为当前咨询上下文',async()=>{
 const p=page(async path=>path==='/goods/30'?{...product,seller:{id:88}}:defaults(path));try{await p.show();assert.equal(p.goods.value,null);assert.match(p.contextError.value,/不匹配/);assert.equal(p.ready.value,true)}finally{p.close()}
})
test('自己聊天和非法接收人不会读取或发送消息',async()=>{
 for(const userId of ['1','undefined','2&admin=1','-2']){const p=page(defaults,{route:{userId}});try{await p.show();p.content.value='你好';await p.send();await p.sendImage();assert.equal(p.calls.length,0);assert.equal(p.canSend.value,false);assert.ok(p.routeError.value)}finally{p.close()}}
})
test('原会话位于第二页仍能恢复历史并标记已读',async()=>{
 const p=page(async path=>path.startsWith('/messages/conversations?')?(path.endsWith('page=0')?{content:[conversation({conversationId:9,otherUserId:9})],last:false,totalPages:2}:{content:[conversation()],last:true,totalPages:2}):withConversation(path));
 try{await p.show();assert.equal(p.conversationId.value,'10');assert.equal(p.items.value[0].messageId,8);assert.equal(p.name.value,'真实卖家');assert.ok(p.calls.some(x=>x.path.endsWith('page=1')));assert.ok(p.calls.some(x=>x.path==='/messages/conversations/10/mark-read'&&x.method==='POST'))}finally{p.close()}
})
test('伪造会话与接收人组合被拒绝，不展示历史或发送消息',async()=>{
 const p=page(withConversation,{route:{userId:'3',conversationId:'10'}});try{await p.show();assert.match(p.error.value,/不一致/);assert.equal(p.items.value.length,0);p.content.value='不应发送';await p.send();assert.equal(p.calls.filter(x=>x.method==='POST').length,0)}finally{p.close()}
})
test('会话不属于当前账号时不回退为新聊天或读取其他人的消息',async()=>{
 const p=page(defaults,{route:{userId:'2',conversationId:'999'}});try{await p.show();assert.match(p.error.value,/无权访问/);assert.equal(p.canSend.value,false);assert.equal(p.calls.some(x=>x.path.includes('/999/')),false)}finally{p.close()}
})
test('文字发送失败保留草稿，包含 cancel 的服务错误不会被吞掉',async()=>{
 const p=page(async(path,method)=>{if(path==='/messages/send')throw Error('cancel policy: 发送失败');return defaults(path)});try{await p.show();p.content.value=' 原始草稿 ';await p.send();assert.equal(p.content.value,' 原始草稿 ');assert.match(p.sendError.value,/cancel policy/);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('重复点击只发送一次，成功后刷新真实服务端历史',async()=>{
 const pending=deferred();let sent=false;const p=page(async(path,method)=>{if(path==='/messages/send'){await pending.promise;sent=true;return 9}return sent?withConversation(path):defaults(path)});
 try{await p.show();p.content.value='你好';const job=p.send();await p.send();assert.equal(p.calls.filter(x=>x.path==='/messages/send').length,1);pending.resolve();await job;assert.equal(p.content.value,'');assert.equal(p.items.value[0].messageId,8);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('账号切换立即清除商品、草稿与历史，迟到响应不能串号',async()=>{
 const pending=deferred(),p=page(async path=>path.endsWith('/messages?size=50')?pending.promise:withConversation(path));try{await p.show();p.content.value='旧账号草稿';p.auth.user={id:3};pending.resolve({content:[{messageId:20,content:'旧账号记录'}]});await flush();assert.equal(p.items.value.length,0);assert.equal(p.content.value,'');assert.equal(p.goods.value,null);assert.equal(p.ready.value,false);assert.equal(p.loading.value,false)}finally{p.close()}
})
test('上传期间切换账号不能发送前一账号图片',async()=>{
 const upload=deferred(),p=page(defaults,{uploadImages:()=>upload.promise});try{await p.show();const job=p.sendImage();p.auth.user={id:3};upload.resolve(['/uploads/messages/2026/10/26/test.png']);await job;assert.equal(p.calls.filter(x=>x.path==='/messages/send').length,0);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('原生选图临时隐藏后返回页面，真实上传路径以 IMAGE 发送',async()=>{
 const upload=deferred(),p=page(defaults,{uploadImages:()=>upload.promise});try{await p.show();const job=p.sendImage();p.hooks.hide();p.hooks.show();upload.resolve(['/uploads/messages/2026/10/26/test.png']);await job;const send=p.calls.find(x=>x.path==='/messages/send');assert.equal(send.data.messageType,'IMAGE');assert.equal(send.data.content,'/uploads/messages/2026/10/26/test.png');assert.equal(send.data.receiverId,'2');assert.equal(p.busy.value,false)}finally{p.close()}
})
test('上传在隐藏状态完成时等待返回页面，不在后台继续发消息',async()=>{
 const upload=deferred(),p=page(defaults,{uploadImages:()=>upload.promise});try{await p.show();const job=p.sendImage();p.hooks.hide();upload.resolve(['/uploads/messages/2026/10/26/test.png']);await flush();assert.equal(p.calls.filter(x=>x.path==='/messages/send').length,0);p.hooks.show();await job;assert.equal(p.calls.filter(x=>x.path==='/messages/send').length,1)}finally{p.close()}
})
test('上传后真正卸载页面，迟到图片不能发送',async()=>{
 const upload=deferred(),p=page(defaults,{uploadImages:()=>upload.promise});try{await p.show();const job=p.sendImage();p.hooks.unload();upload.resolve(['/uploads/messages/2026/10/26/test.png']);await job;assert.equal(p.calls.filter(x=>x.path==='/messages/send').length,0)}finally{p.close()}
})
test('明确选图取消静默处理，其他上传错误仍提示',async()=>{
 for(const [failure,expected] of [[{errMsg:'chooseImage:fail cancel'},''],[new Error('cancel service unavailable'),'cancel service unavailable']]){const p=page(defaults,{uploadImages:async()=>{throw failure}});try{await p.show();await p.sendImage();assert.equal(p.sendError.value,expected);assert.equal(p.busy.value,false)}finally{p.close()}}
})
test('旧发送 finally 不会解除新账号正在发送的忙碌状态',async()=>{
 const first=deferred(),second=deferred();let sends=0;const p=page(async(path,method)=>path==='/messages/send'?(++sends===1?first.promise:second.promise):defaults(path));
 try{await p.show();p.content.value='旧账号';const old=p.send();p.auth.user={id:3};await p.show();p.content.value='新账号';const next=p.send();first.resolve(1);await old;assert.equal(p.busy.value,true);assert.equal(p.content.value,'新账号');second.resolve(2);await next;assert.equal(p.busy.value,false);assert.equal(p.content.value,'')}finally{p.close()}
})
test('商品响应晚到且路由已切换，不回填上一件商品',async()=>{
 const wait=deferred(),p=page(async path=>path==='/goods/30'?wait.promise:defaults(path));try{await p.show();p.hooks.load({userId:'2'});await p.show();wait.resolve(product);await flush();assert.equal(p.goods.value,null);assert.equal(p.goodsId.value,'');assert.equal(p.contextLoading.value,false)}finally{p.close()}
})
test('会话历史无权限时清空旧记录并停止发送入口',async()=>{
 let denied=false;const p=page(async path=>{if(denied&&path.endsWith('/messages?size=50'))throw Error('无权查看该会话');return withConversation(path)});try{await p.show();assert.equal(p.items.value.length,1);denied=true;await p.load(true);assert.equal(p.items.value.length,0);assert.equal(p.canSend.value,false);assert.match(p.error.value,/无权/)}finally{p.close()}
})

test('已读回执较慢时先显示已收到的聊天记录并开放输入',async()=>{const receipt=deferred(),p=page((path,method)=>path.endsWith('/mark-read')?receipt.promise:withConversation(path,method));try{await p.show();assert.equal(p.ready.value,true);assert.equal(p.loading.value,false);assert.equal(p.items.value[0].content,'你好');receipt.resolve({});await flush();}finally{p.close();}});

test('从已加载消息列表进入聊天复用可信身份，直接读取消息',async()=>{rememberConversationEntry('one',conversation());const p=page(withConversation,{route:{conversationId:'10',userId:'2'}});try{await p.show();assert.equal(p.ready.value,true);assert.equal(p.items.value.length,1);assert.equal(p.calls.some(x=>x.path.startsWith('/messages/conversations?')),false);}finally{p.close();}});

test('会话导航上下文不能跨账号、会话或接收人复用',()=>{for(const [session,id,peer] of [['other','10','2'],['one','11','2'],['one','10','3']]){rememberConversationEntry('one',conversation());assert.equal(takeConversationEntry(session,id,peer),null);}});
