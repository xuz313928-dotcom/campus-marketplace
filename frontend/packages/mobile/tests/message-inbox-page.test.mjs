import {revealAccountList} from '../src/lib/account-list.mjs';
import {rememberConversationEntry,takeConversationEntry} from '../src/lib/conversation-entry.mjs';
import {consumeTabContext,queueTabContext} from '../src/lib/tab-context.mjs';
import {openDesktopPage} from '../src/lib/desktop-context.mjs';
import {syncDesktopFilters,listenDesktopTabOptions} from '../src/lib/desktop-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ref, computed, watch, reactive, effectScope, nextTick } from 'vue';
import { pageAccount, createPageSession } from '../src/lib/page-session.mjs';
import { usePagedList, pageInfo } from '../src/lib/paged-list.mjs';
import { supportEntryPath } from '../src/lib/support-client.mjs';
import * as display from '../src/lib/message-inbox.mjs';

const source = fs.readFileSync(new URL('../src/pages/messages/index.vue', import.meta.url), 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm, '');
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const row = (id, extra={}) => ({conversationId:String(id),otherUserId:'2',otherUsername:'同学 '+id,lastMessageContent:'真实会话摘要 '+id,unreadCount:0,...extra});
const result = (content, last=true, totalElements=content.length) => ({content,last,totalElements,size:30});
function page(handler=async path=>path.startsWith('/notifications')?0:result([])) {
  const auth=reactive({accessToken:'token-a',user:{id:1}}),scope=effectScope(),hooks={},calls=[],routes=[],timers=new Map();let timerId=0;
  const deps={revealAccountList,rememberConversationEntry,consumeTabContext,syncDesktopFilters,listenDesktopTabOptions,ref,computed,watch,nextTick,pageAccount,createPageSession,usePagedList,pageInfo,supportEntryPath,...display,auth,
    request:async(path,...args)=>{calls.push({path,args});return handler(path,...args);},
    go:url=>routes.push({url}),media:value=>value,
    setInterval:(fn,delay)=>{const id=++timerId;timers.set(id,{fn,delay});return id;},clearInterval:id=>timers.delete(id),
    onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn,
    uni:{navigateTo:options=>routes.push(options)}};
  const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {toggleSearch,closeSearch,searchShown,searchVisible,items,visibleItems,searchText,unreadOnly,filterActive,clearFilters,notificationCount,notificationError,noticeLoading,noticeDescription,loading,loadingMore,error,moreError,hasMore,loaded,refresh,loadMore,openConversation,openService,openLogin,navigating,navigationError,failedAvatars,activeSection,switchSection};')(...Object.values(deps)));
  return {...state,auth,hooks,calls,routes,timers,tick:()=>Promise.all([...timers.values()].map(timer=>timer.fn())),close:()=>{hooks.unload();scope.stop();}};
}
const chatCalls=h=>h.calls.filter(call=>call.path.startsWith('/messages/conversations'));

test('服务端分页合并去重，连续加载只发一次且不会自动标记已读',async()=>{
  const next=deferred();
  const h=page(async path=>path.startsWith('/notifications')?2:path.endsWith('page=0')?result([row(1),row(2)],false,3):next.promise);
  try{
    await h.hooks.show();assert.equal(h.hasMore.value,true);assert.equal(h.notificationCount.value,2);
    const more=h.loadMore();await h.loadMore();assert.equal(chatCalls(h).length,2);assert.equal(h.loadingMore.value,true);
    next.resolve(result([row(2,{lastMessageContent:'最新摘要'}),row(3)],true,3));await more;
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['1','2','3']);assert.equal(h.items.value[1].lastMessageContent,'最新摘要');assert.equal(h.hasMore.value,false);
    await h.loadMore();assert.equal(chatCalls(h).length,2);
    assert.deepEqual(chatCalls(h).map(call=>call.path),['/messages/conversations?size=30&page=0','/messages/conversations?size=30&page=1']);
    assert.equal(h.calls.some(call=>call.path.includes('mark-read')||call.args[0]==='POST'),false);
  }finally{h.close();}
});

test('翻页失败保留已加载会话，重试仍加载同一页',async()=>{
  let attempts=0;const h=page(async path=>{if(path.startsWith('/notifications'))return 0;if(path.endsWith('page=0'))return result([row(1)],false,2);if(++attempts===1)throw Error('暂时断网');return result([row(2)],true,2);});
  try{await h.hooks.show();await h.loadMore();assert.equal(h.moreError.value,'暂时断网');assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['1']);await h.loadMore();assert.equal(h.moreError.value,'');assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['1','2']);assert.equal(chatCalls(h)[1].path,chatCalls(h)[2].path);}finally{h.close();}
});

test('搜索和未读筛选只处理已加载会话，不伪造服务端筛选请求',async()=>{
  const h=page(async path=>path.startsWith('/notifications')?0:result([row(1,{otherUsername:'Alice',unreadCount:2}),row(2,{lastMessageContent:'图书馆见',unreadCount:1}),row(3,{otherUsername:'Alice'})]));
  try{await h.hooks.show();const count=h.calls.length;h.searchText.value='ALICE';h.unreadOnly.value=true;assert.deepEqual(h.visibleItems.value.map(entry=>entry.conversationId),['1']);h.searchText.value='图书馆';assert.deepEqual(h.visibleItems.value.map(entry=>entry.conversationId),['2']);h.clearFilters();assert.equal(h.visibleItems.value.length,3);assert.equal(h.filterActive.value,false);assert.equal(h.calls.length,count);}finally{h.close();}
});

test('系统通知失败不阻塞私信，未知未读数量不能显示成零',async()=>{
  const h=page(async path=>{if(path.startsWith('/notifications'))throw Error('通知服务暂不可用');return result([row(1)]);});
  try{await h.hooks.show();assert.equal(h.items.value.length,1);assert.equal(h.error.value,'');assert.equal(h.notificationCount.value,null);assert.equal(h.noticeLoading.value,false);assert.match(h.noticeDescription.value,/暂未同步/);}finally{h.close();}
});

test('拒绝非法通知数量并允许真实零值',async()=>{
  for(const count of [null,undefined,true,false,-1,1.1,'-1','not-a-count',{},[],Number.MAX_SAFE_INTEGER+1]){
    const h=page(async path=>path.startsWith('/notifications')?count:result([]));
    try{await h.hooks.show();assert.equal(h.notificationCount.value,null);assert.match(h.notificationError.value,/暂未同步/);}finally{h.close();}
  }
  const h=page(async path=>path.startsWith('/notifications')?'0':result([]));try{await h.hooks.show();assert.equal(h.notificationCount.value,0);assert.equal(h.notificationError.value,'');}finally{h.close();}
});

test('异常列表结构和非法会话身份不能伪装成空列表',async()=>{
  for(const payload of [null,{},result([null]),result([row('1&other=2')]),result([row(1,{otherUserId:0})])]){
    const h=page(async path=>path.startsWith('/notifications')?0:payload);
    try{await h.hooks.show();assert.match(h.error.value,/数据未完整/);assert.equal(h.loaded.value,false);assert.equal(h.items.value.length,0);}finally{h.close();}
  }
});

test('账号切换清除筛选与旧数据，并隔离旧账号迟到会话和通知',async()=>{
  const oldChat=deferred(),oldNotice=deferred();let chats=0,notices=0;
  const h=page(path=>path.startsWith('/notifications')?++notices===1?oldNotice.promise:Promise.resolve(3):++chats===1?oldChat.promise:Promise.resolve(result([row(2)])));
  try{
    const first=h.hooks.show();h.searchText.value='原账号';h.unreadOnly.value=true;h.failedAvatars.value={'1':true};h.auth.user={id:3};
    assert.equal(h.items.value.length,0);assert.equal(h.notificationCount.value,null);assert.equal(h.searchText.value,'');assert.equal(h.unreadOnly.value,false);assert.deepEqual(h.failedAvatars.value,{});
    await flush();oldChat.resolve(result([row(99)]));oldNotice.resolve(99);await first;
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['2']);assert.equal(h.notificationCount.value,3);
  }finally{h.close();}
});

test('正常令牌续期保留消息，退出登录清理所有私有状态',async()=>{
  const h=page(async path=>path.startsWith('/notifications')?4:result([row(1)]));
  try{await h.hooks.show();h.searchText.value='同学';const count=h.calls.length;h.auth.accessToken='refreshed-token';await flush();assert.equal(h.calls.length,count);assert.equal(h.items.value.length,1);assert.equal(h.searchText.value,'同学');h.auth.accessToken='';h.auth.user=null;await flush();assert.equal(h.items.value.length,0);assert.equal(h.notificationCount.value,null);assert.equal(h.searchText.value,'');await h.refresh();await h.loadMore();assert.equal(h.calls.length,count);}finally{h.close();}
});

test('离页丢弃迟到请求，重新进入页面刷新真实数据',async()=>{
  const slow=deferred(),notice=deferred();let chats=0,notices=0;
  const h=page(path=>path.startsWith('/notifications')?++notices===1?notice.promise:Promise.resolve(2):++chats===1?slow.promise:Promise.resolve(result([row(2)])));
  try{const loading=h.hooks.show();h.hooks.hide();slow.resolve(result([row(99)]));notice.resolve(99);await loading;assert.equal(h.items.value.length,0);assert.equal(h.notificationCount.value,null);assert.equal(h.loading.value,false);assert.equal(h.noticeLoading.value,false);const count=h.calls.length;await h.loadMore();assert.equal(h.calls.length,count);await h.hooks.show();assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['2']);assert.equal(h.notificationCount.value,2);}finally{h.close();}
});

test('会话跳转使用真实 ID 和编码后的名字，防重复点击且失败可重试',async()=>{
  const item=row('9223372036854775807',{otherUsername:'同学 & A? #',otherUserId:'3'});const h=page(async path=>path.startsWith('/notifications')?0:result([item]));
  try{await h.hooks.show();h.openConversation(item);h.openConversation(item);assert.equal(h.routes.length,1);const query=new URLSearchParams(h.routes[0].url.split('?')[1]);assert.equal(query.get('conversationId'),'9223372036854775807');assert.equal(query.get('userId'),'3');assert.equal(query.get('name'),'同学 & A? #');h.routes[0].fail();h.routes[0].complete();assert.match(h.navigationError.value,/重试/);assert.equal(h.navigating.value,false);h.openConversation(item);assert.equal(h.routes.length,2);assert.equal(h.navigationError.value,'');}finally{h.close();}
});

test('缺失与本人会话不可进入，离页后的导航回调不能污染当前状态',async()=>{
  const h=page(async path=>path.startsWith('/notifications')?0:result([row(1)]));
  try{await h.hooks.show();for(const item of [null,row(1,{otherUserId:'1'}),row(0),row(1,{otherUserId:'2&name=bad'})])h.openConversation(item);assert.equal(h.routes.length,0);h.openConversation(row(1));assert.equal(h.routes.length,1);h.hooks.hide();h.routes[0].fail();h.routes[0].complete();assert.equal(h.navigationError.value,'');assert.equal(h.navigating.value,false);h.openService('/pages/assistant/index?from=support');assert.equal(h.routes.length,1);}finally{h.close();}
});

test('访客进入客服或通知先登录，不读取私有接口；已登录入口按白名单路由',async()=>{
  const h=page();
  try{h.auth.accessToken='';h.auth.user=null;await h.hooks.show();h.openService('/pages/assistant/index?from=support');assert.equal(h.calls.length,0);assert.equal(h.routes[0].url,'/pages/auth/index');h.auth.user={id:1};h.auth.accessToken='token-new';await flush();h.openService('/pages/unexpected/index');assert.equal(h.routes.length,1);h.openService('/pages/notifications/index');assert.equal(h.routes[1].url,'/pages/notifications/index');h.routes[1].complete();h.openService('/pages/assistant/index?from=support');assert.equal(h.routes[2].url,'/pages/assistant/index?from=support');}finally{h.close();}
});

test('初始同步期间重复刷新不会并发重复请求',async()=>{
  const slow=deferred();const h=page(path=>path.startsWith('/notifications')?Promise.resolve(0):slow.promise);
  try{const first=h.hooks.show();await h.refresh();await h.refresh();assert.equal(chatCalls(h).length,1);slow.resolve(result([row(1)]));await first;assert.equal(h.items.value.length,1);}finally{h.close();}
});

test('前台同步更新真实未读摘要和通知，保留展开分页及本地筛选',async()=>{
  let updated=false;
  const h=page(async path=>{
    if(path.startsWith('/notifications'))return updated?9:1;
    if(path.endsWith('page=0'))return updated?result([row(4,{unreadCount:2}),row(1,{unreadCount:3,lastMessageContent:'刚发来的消息'})],false,5):result([row(1),row(2)],false,5);
    return path.endsWith('page=1')?result([row(3)],false,5):result([row(5)],true,5);
  });
  try{
    await h.hooks.show();await h.loadMore();h.searchText.value='同学';h.unreadOnly.value=true;updated=true;
    assert.equal(h.timers.size,1);assert.ok([...h.timers.values()][0].delay>=5000);
    await h.tick();
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['4','1','2','3']);
    assert.deepEqual(h.visibleItems.value.map(entry=>entry.conversationId),['4','1']);assert.equal(h.notificationCount.value,9);
    assert.equal(h.searchText.value,'同学');assert.equal(h.unreadOnly.value,true);assert.equal(h.hasMore.value,true);
    await h.loadMore();assert.ok(h.calls.some(call=>call.path.endsWith('page=2')));
  }finally{h.close();}
});

test('初始加载、手动刷新和分页期间定时同步不并发重入',async()=>{
  const initial=deferred(),refresh=deferred(),more=deferred();let latest=0;
  const h=page(path=>path.startsWith('/notifications')?Promise.resolve(0):path.endsWith('page=1')?more.promise:++latest===1?initial.promise:refresh.promise);
  try{
    const first=h.hooks.show();await h.tick();assert.equal(chatCalls(h).length,1);
    initial.resolve(result([row(1)],false,2));await first;
    const manual=h.refresh();await h.tick();assert.equal(chatCalls(h).length,2);
    refresh.resolve(result([row(1)],false,2));await manual;
    const next=h.loadMore();await h.tick();assert.equal(chatCalls(h).length,3);
    more.resolve(result([row(2)],true,2));await next;
  }finally{h.close();}
});

test('离页终止同步时钟并丢弃迟到私信与通知，返回只保留一个时钟',async()=>{
  const chats=deferred(),notice=deferred();let phase=0;
  const h=page(path=>path.startsWith('/notifications')?(phase===1?notice.promise:Promise.resolve(phase===2?3:1)):(phase===1?chats.promise:Promise.resolve(result([row(phase===2?3:1)]))));
  try{
    await h.hooks.show();phase=1;const tick=h.tick();h.hooks.hide();assert.equal(h.timers.size,0);
    chats.resolve(result([row(99)]));notice.resolve(99);await tick;
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['1']);assert.equal(h.notificationCount.value,1);
    phase=2;await h.hooks.show();await h.hooks.show();assert.equal(h.timers.size,1);
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['3']);assert.equal(h.notificationCount.value,3);
    h.hooks.unload();assert.equal(h.timers.size,0);
  }finally{h.close();}
});

test('定时同步账号切换隔离旧响应，新账号只启动一个前台时钟',async()=>{
  const oldChat=deferred(),oldNotice=deferred();let syncing=false;
  const h=page(path=>h.auth.user.id===3?Promise.resolve(path.startsWith('/notifications')?3:result([row(3)])):syncing?(path.startsWith('/notifications')?oldNotice.promise:oldChat.promise):Promise.resolve(path.startsWith('/notifications')?1:result([row(1)])));
  try{
    await h.hooks.show();syncing=true;const tick=h.tick();h.auth.user={id:3};await flush();
    oldChat.resolve(result([row(99)]));oldNotice.resolve(99);await tick;
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['3']);assert.equal(h.notificationCount.value,3);assert.equal(h.timers.size,1);
  }finally{h.close();}
});

test('前台同步失败保留会话和筛选，不伪装未读为零，下轮可恢复',async()=>{
  let phase=0;
  const h=page(async path=>{
    if(phase===1)throw Error('网络暂时不可用');
    return path.startsWith('/notifications')?(phase===2?4:2):result([row(1,{unreadCount:phase===2?4:2})]);
  });
  try{
    await h.hooks.show();h.searchText.value='同学';h.unreadOnly.value=true;phase=1;await h.tick();
    assert.equal(h.items.value.length,1);assert.equal(h.items.value[0].unreadCount,2);assert.equal(h.searchText.value,'同学');assert.equal(h.unreadOnly.value,true);assert.equal(h.notificationCount.value,null);
    phase=2;await h.tick();assert.equal(h.items.value[0].unreadCount,4);assert.equal(h.notificationCount.value,4);
  }finally{h.close();}
});

test('预约分区停止私信同步，切回私信恢复且不叠加时钟',async()=>{
  const h=page(async path=>path.startsWith('/notifications')?0:result([row(1)]));
  try{
    await h.hooks.show();h.switchSection('reservations');assert.equal(h.timers.size,0);const count=h.calls.length;await h.tick();assert.equal(h.calls.length,count);
    h.switchSection('messages');await flush();assert.equal(h.timers.size,1);h.switchSection('messages');await flush();assert.equal(h.timers.size,1);
  }finally{h.close();}
});
test('连续定时触发只保留一个同步请求，手动刷新优先并隔离旧结果',async()=>{
  const slowChat=deferred(),slowNotice=deferred();let phase=0;
  const h=page(path=>phase===1?(path.startsWith('/notifications')?slowNotice.promise:slowChat.promise):Promise.resolve(path.startsWith('/notifications')?(phase===2?3:1):result([row(phase===2?3:1)])));
  try{
    await h.hooks.show();phase=1;const first=h.tick();const count=h.calls.length;
    await h.tick();await h.tick();assert.equal(h.calls.length,count);
    phase=2;await h.refresh();slowChat.resolve(result([row(99)]));slowNotice.resolve(99);await first;
    assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['3']);assert.equal(h.notificationCount.value,3);
  }finally{h.close();}
});

test('定时同步只取30条最新会话，保持已展开容量并不过量增长',async()=>{
  let top=30;
  const h=page(async path=>path.startsWith('/notifications')?0:result(Array.from({length:30},(_,index)=>row(top-index)),false,1000));
  try{
    await h.hooks.show();top=60;await h.tick();assert.equal(h.items.value.length,30);
    top=90;await h.tick();assert.equal(h.items.value.length,30);
    assert.ok(chatCalls(h).every(call=>call.path==='/messages/conversations?size=30&page=0'));
  }finally{h.close();}
});
test('按需展开搜索不产生网络请求，取消搜索保留未读筛选，离页旧取消不清草稿',async()=>{
 const h=page(async path=>path.startsWith('/notifications')?0:result([row(1,{otherUsername:'卖家',unreadCount:1}),row(2)]));
 try{await h.hooks.show();const count=h.calls.length;assert.equal(h.searchVisible.value,false);h.toggleSearch();assert.equal(h.searchShown.value,true);assert.equal(h.searchVisible.value,true);h.searchText.value='卖家';h.unreadOnly.value=true;assert.equal(h.visibleItems.value.length,1);h.closeSearch();assert.equal(h.searchVisible.value,false);assert.equal(h.searchText.value,'');assert.equal(h.unreadOnly.value,true);assert.equal(h.visibleItems.value.length,1);assert.equal(h.calls.length,count);h.toggleSearch();h.searchText.value='保留搜索';h.switchSection('reservations');assert.equal(h.searchText.value,'保留搜索');h.hooks.hide();h.closeSearch();assert.equal(h.searchText.value,'保留搜索');h.toggleSearch();assert.equal(h.searchShown.value,false);}finally{h.close();}
});
test('交易订单入口复用登录校验与导航锁，未授权路径不跳转',async()=>{
 const h=page(async path=>path.startsWith('/notifications')?0:result([]));try{await h.hooks.show();h.openService('/pages/orders/index');h.openService('/pages/orders/index');assert.equal(h.routes.length,1);assert.equal(h.routes[0].url,'/pages/orders/index');h.routes[0].complete();h.openService('/pages/not-real/index');assert.equal(h.routes.length,1);h.auth.accessToken='';h.auth.user=null;h.openService('/pages/orders/index');assert.equal(h.routes.at(-1).url,'/pages/auth/index');}finally{h.close();}
});

test('预约深链仅加载预约分区，切回私信后才读取会话',async()=>{
 const h=page();try{h.hooks.load({section:'reservations'});await h.hooks.show();assert.equal(h.activeSection.value,'reservations');assert.equal(chatCalls(h).length,0);assert.equal(h.timers.size,0);h.switchSection('messages');await flush();assert.equal(chatCalls(h).length,1);}finally{h.close();}
});
test('访客登录入口携带当前分区，取消登录仍留在原来的手机分区',async()=>{
 const h=page();
 try{
  h.auth.accessToken='';h.auth.user=null;
  h.hooks.load({});await h.hooks.show();
  h.openLogin();
  assert.equal(decodeURIComponent(h.routes.at(-1).url.split('redirect=')[1]),'/pages/messages/index');
  h.switchSection('reservations');h.openLogin();
  assert.equal(decodeURIComponent(h.routes.at(-1).url.split('redirect=')[1]),'/pages/messages/index?section=reservations');
  h.hooks.hide();await h.hooks.show();
  assert.equal(h.activeSection.value,'reservations');
  assert.equal(h.calls.length,0);
 }finally{h.close();}
});

test('消息列表仅为真实已加载会话提供一次导航上下文',async()=>{const h=page(async path=>path.startsWith('/notifications')?0:result([row(18)]));try{await h.hooks.show();h.openConversation(h.items.value[0]);const known=takeConversationEntry('token-a','18','2');assert.equal(known.conversationId,'18');assert.equal(takeConversationEntry('token-a','18','2'),null);}finally{h.close();}});


test('切到预约后丢弃在途私信和通知，切回后仅保留新的请求结果',async()=>{
 const chat=deferred(),notice=deferred();let pending=true;
 const h=page(path=>pending?(path.startsWith('/notifications')?notice.promise:chat.promise):Promise.resolve(path.startsWith('/notifications')?2:result([row(2)])));
 try{
  const initial=h.hooks.show();h.switchSection('reservations');
  assert.equal(h.timers.size,0);chat.resolve(result([row(99)]));notice.resolve(99);await initial;
  assert.equal(h.items.value.length,0);assert.equal(h.notificationCount.value,null);
  pending=false;h.switchSection('messages');await flush();
  assert.deepEqual(h.items.value.map(entry=>entry.conversationId),['2']);assert.equal(h.notificationCount.value,2);assert.equal(h.timers.size,1);
 }finally{h.close();}
});
