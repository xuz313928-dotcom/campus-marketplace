import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pageAccount } from '../src/lib/page-session.mjs';
import { usePagedList } from '../src/lib/paged-list.mjs';
const require=createRequire(import.meta.url),vue=require('vue');
const source=fs.readFileSync(new URL('../src/components/MyPublicationsPanel.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\s.*?from\s*['"][^'"]+['"];?\s*$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return{promise,resolve,reject};};
const flush=()=>new Promise(setImmediate);
const response=(rows=[],total=rows.length,last=true)=>({content:rows,totalElements:total,last,size:20});
function panel(handler=async()=>response(),{active=false,loggedIn=true,showcase=false}={}){
  const auth=vue.reactive({accessToken:loggedIn?'token':'',user:loggedIn?{id:1,campusId:1}:null}),props=vue.reactive({active,showcase}),calls=[],routes=[],scope=vue.effectScope();let unmount;
  const deps={ref:vue.ref,computed:vue.computed,watch:vue.watch,onBeforeUnmount:fn=>unmount=fn,defineProps:()=>props,auth,pageAccount,usePagedList,
    request:async (path,method)=>{calls.push(path);return handler(path,method);},query:values=>'?'+new URLSearchParams(values).toString(),go:path=>routes.push(path),money:value=>Number(value).toFixed(2),media:value=>value,statusText:value=>value};
  const state=scope.run(()=>new Function(...Object.keys(deps),source+';return{load,loadMore,goods,displayedGoods,error,total,page,hasMore,loading,loadingMore,moreError,validPrice,openGoods,publicationStatus,changeAvailability,managingId,actionError};')(...Object.values(deps)));
  return{...state,auth,props,calls,routes,activate:async()=>{props.active=true;await flush();},destroy:()=>{unmount();scope.stop();}};
}
test('我的发布读取真实独立接口，保留所有返回状态和第51条之后的分页',async()=>{
 const rows=Array.from({length:61},(_,i)=>({id:String(i+1),status:['PENDING','APPROVED','OFFLINE','SOLD','REJECTED'][i%5]}));
 const h=panel(async path=>{const params=new URLSearchParams(path.split('?')[1]),n=Number(params.get('page')),size=Number(params.get('size'));return response(rows.slice(n*size,(n+1)*size),61,(n+1)*size>=61);});
 try{await h.activate();while(h.hasMore.value)await h.loadMore();assert.equal(h.goods.value.length,61);assert.equal(h.goods.value.at(-1).id,'61');assert.equal(h.total.value,61);assert.deepEqual([...new Set(h.goods.value.map(x=>x.status))],['PENDING','APPROVED','OFFLINE','SOLD','REJECTED']);assert.ok(h.calls.every(x=>/^\/goods\/my\?page=\d+&size=20$/.test(x)));await h.load();assert.equal(h.goods.value.length,20);assert.equal(h.page.value,0);}finally{h.destroy();}
});
test('未登录不读取私有发布，登录资料稳定后仅请求一次',async()=>{
 const h=panel(async()=>response([{id:1}]),{active:true,loggedIn:false});try{await flush();await h.load();await h.loadMore();assert.equal(h.calls.length,0);h.auth.accessToken='a';h.auth.user={id:1,campusId:1};await flush();assert.equal(h.calls.length,1);assert.equal(h.goods.value[0].id,1);}finally{h.destroy();}
});
test('关闭栏目阻止请求和迟到回填，再次打开刷新本人状态',async()=>{
 const old=deferred();let count=0;const h=panel(()=>++count===1?old.promise:response([{id:2,status:'SOLD'}]));try{h.props.active=true;await flush();h.props.active=false;old.resolve(response([{id:99}]));await flush();assert.equal(h.goods.value.length,0);assert.equal(h.loading.value,false);await h.load();await h.loadMore();assert.equal(h.calls.length,1);await h.activate();assert.equal(h.goods.value[0].id,2);assert.equal(h.goods.value[0].status,'SOLD');}finally{h.destroy();}
});
test('切换账号同步清空旧列表，新旧请求互不覆盖',async()=>{
 const old=deferred(),fresh=deferred();let count=0;const h=panel(()=>++count===1?old.promise:fresh.promise);try{h.props.active=true;await flush();h.auth.user={id:2,campusId:2};assert.equal(h.goods.value.length,0);await flush();old.resolve(response([{id:99}]));await flush();assert.equal(h.goods.value.length,0);assert.equal(h.loading.value,true);fresh.resolve(response([{id:2}]));await flush();assert.equal(h.goods.value[0].id,2);}finally{h.destroy();}
});
test('刷新登录令牌不丢失本人列表或触发额外请求',async()=>{
 const h=panel(async()=>response([{id:1}]));try{await h.activate();const list=h.goods.value;h.auth.accessToken='new-token';await flush();assert.equal(h.goods.value,list);assert.equal(h.calls.length,1);}finally{h.destroy();}
});
test('校区变动重新读取本人接口，退出登录清空私有数据',async()=>{
 const h=panel(async()=>response([{id:1}]));try{await h.activate();h.auth.user.campusId=2;await flush();assert.equal(h.calls.length,2);h.auth.accessToken='';h.auth.user=null;assert.equal(h.goods.value.length,0);assert.equal(h.total.value,0);await flush();assert.equal(h.calls.length,2);}finally{h.destroy();}
});
test('首次失败显示错误，重试同一第一页且不展示伪造空列表',async()=>{
 let fail=true;const h=panel(async()=>{if(fail)throw Error('网络异常');return response([{id:1}]);});try{await h.activate();assert.equal(h.error.value,'网络异常');assert.equal(h.page.value,-1);assert.equal(h.loading.value,false);fail=false;await h.load();assert.equal(h.error.value,'');assert.equal(h.goods.value.length,1);assert.deepEqual(h.calls,['/goods/my?page=0&size=20','/goods/my?page=0&size=20']);}finally{h.destroy();}
});
test('翻页失败保留已加载记录和真实总数，重试原下一页',async()=>{
 let fail=true;const h=panel(async path=>{if(path.includes('page=0'))return response([{id:1}],2,false);if(fail)throw Error('第二页失败');return response([{id:2}],2,true);});try{await h.activate();await h.loadMore();assert.equal(h.goods.value.length,1);assert.equal(h.total.value,2);assert.equal(h.page.value,0);assert.equal(h.moreError.value,'第二页失败');fail=false;await h.loadMore();assert.deepEqual(h.goods.value.map(x=>x.id),[1,2]);assert.equal(h.calls.at(-1),'/goods/my?page=1&size=20');}finally{h.destroy();}
});
test('快速开关和组件卸载丢弃排队请求及迟到数据',async()=>{
 const h=panel();h.props.active=true;h.props.active=false;await flush();assert.equal(h.calls.length,0);h.destroy();await h.load();assert.equal(h.calls.length,0);
 const pending=deferred(),second=panel(()=>pending.promise);second.props.active=true;await flush();second.destroy();pending.resolve(response([{id:99}]));await flush();assert.equal(second.goods.value.length,0);
});
test('空列表保持服务端零总数，金额零与缺失金额分别处理',async()=>{
 const h=panel(async()=>response());try{await h.activate();assert.equal(h.page.value,0);assert.equal(h.goods.value.length,0);assert.equal(h.total.value,0);assert.equal(h.hasMore.value,false);assert.equal(h.validPrice(0),true);for(const value of [null,undefined,'',NaN,-1])assert.equal(h.validPrice(value),false);h.openGoods({id:'28'});assert.deepEqual(h.routes,['/pages/goods/detail?id=28']);h.props.active=false;h.openGoods({id:29});assert.equal(h.routes.length,1);}finally{h.destroy();}
});
test('历史待处理与未上架商品保留原状态，新商品继续显示服务端在售状态',()=>{
 const h=panel();try{assert.equal(h.publicationStatus('PENDING'),'历史待处理');assert.equal(h.publicationStatus('REJECTED'),'历史未上架');assert.equal(h.publicationStatus('APPROVED'),'APPROVED');assert.equal(h.publicationStatus('OFFLINE'),'OFFLINE');}finally{h.destroy();}
});

test('个人主页仅展示前八件，完整发布列表和服务端总数不被截断',async()=>{
 const rows=Array.from({length:20},(_,i)=>({id:i+1,status:'APPROVED'}));const h=panel(async()=>response(rows,29,false),{showcase:true});
 try{await h.activate();assert.equal(h.displayedGoods.value.length,8);assert.equal(h.goods.value.length,20);assert.equal(h.total.value,29);assert.equal(h.hasMore.value,true);h.props.showcase=false;assert.equal(h.displayedGoods.value.length,20);}finally{h.destroy();}
});

test('本人发布可上下架，重复点击仅提交一次，完成后读取最新状态',async()=>{
 const slow=deferred();let puts=0,online=false;const h=panel(async(path,method)=>{if(method==='PUT'){puts++;assert.equal(path,'/goods/7/online');await slow.promise;online=true;return null;}return response([{id:7,status:online?'APPROVED':'OFFLINE'}]);});
 try{await h.activate();const item=h.goods.value[0],pending=h.changeAvailability(item);await h.changeAvailability(item);assert.equal(puts,1);slow.resolve();await pending;assert.equal(h.goods.value[0].status,'APPROVED');assert.equal(h.managingId.value,null);}finally{h.destroy();}
});
test('上下架失败可重试，离页或换账号后不以旧操作刷新新账号',async()=>{
 const slow=deferred();let fail=true,gets=0;const h=panel(async(path,method)=>{if(method==='PUT'){if(fail)throw Error('商品存在进行中的交易');return slow.promise;}gets++;return response([{id:7,status:'APPROVED'}]);});
 try{await h.activate();await h.changeAvailability(h.goods.value[0]);assert.equal(h.actionError.value,'商品存在进行中的交易');assert.equal(h.managingId.value,null);fail=false;const pending=h.changeAvailability(h.goods.value[0]);h.props.active=false;slow.resolve();await pending;assert.equal(gets,1);assert.equal(h.actionError.value,'');}finally{h.destroy();}
});
test('已售出和展示模式不出现可执行的上下架请求',async()=>{
 const h=panel(async()=>response([{id:7,status:'SOLD'}]));try{await h.activate();await h.changeAvailability(h.goods.value[0]);assert.equal(h.calls.length,1);h.props.showcase=true;await h.changeAvailability({id:8,status:'OFFLINE'});assert.equal(h.calls.length,1);}finally{h.destroy();}
});
