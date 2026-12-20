import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref,computed,watch,reactive,effectScope } from 'vue';
import { catalogPath } from '../src/web/department.mjs';
import { pageAccount } from '../src/lib/page-session.mjs';
const source=readFileSync(new URL('../src/components/SimilarGoods.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const pending=()=>{let resolve,reject;return {promise:new Promise((yes,no)=>{resolve=yes;reject=no;}),resolve,reject};};
const goods=id=>({id,title:'商品'+id,status:'APPROVED',price:100,stock:1});
function setup(options={}){
  const props=reactive({goodsId:28,active:true,refreshKey:0,...options.props}),auth=reactive({accessToken:'session',user:{id:1}}),calls=[],routes=[],hooks={},scope=effectScope();
  const deps={ref,computed,watch,auth,pageAccount,defineProps:()=>props,onBeforeUnmount:fn=>hooks.unmount=fn,go:path=>routes.push(path),catalogPath,__CAMPUS_WEB__:options.web,getCurrentPages:()=>Array.from({length:options.depth||2}),uni:{navigateTo:args=>routes.push({method:'navigateTo',args}),redirectTo:args=>routes.push({method:'redirectTo',args}),...options.uni},request:(...args)=>{calls.push(args);return options.request?options.request(...args):Promise.resolve([goods(29)]);}};
  const p=scope.run(()=>new Function(...Object.keys(deps),source+';return {items,loading,error,navigating,navigationError,load,openGoods,browseMarket};')(...Object.values(deps)));
  return {...p,props,auth,calls,routes,dispose:()=>{hooks.unmount();scope.stop();}};
}
test('使用相似推荐接口，只展示不重复的其他真实在售商品',async()=>{
 const h=setup({request:async()=>[goods(28),goods(29),goods(29),{...goods(30),status:'SOLD'},{...goods(31),stock:0},{...goods(32),status:'PENDING'},goods(33)]});
 try{await tick();assert.equal(h.calls[0][0],'/goods/28/similar?limit=12');assert.deepEqual(h.items.value.map(x=>x.id),[29,33]);}finally{h.dispose();}
});
test('推荐失败显示可重试错误，不阻塞详情或伪造推荐',async()=>{
 let fail=true;const h=setup({request:async()=>{if(fail)throw new Error('网络断开');return [goods(29)];}});
 try{await tick();assert.equal(h.error.value,'网络断开');assert.equal(h.items.value.length,0);assert.equal(h.loading.value,false);fail=false;await h.load();assert.equal(h.error.value,'');assert.equal(h.items.value[0].id,29);}finally{h.dispose();}
});
test('真实空推荐与接口结构异常明确区分',async()=>{
 const empty=setup({request:async()=>[]}),invalid=setup({request:async()=>({content:[]})});
 try{await tick();assert.equal(empty.error.value,'');assert.equal(empty.items.value.length,0);assert.match(invalid.error.value,/推荐数据/);}finally{empty.dispose();invalid.dispose();}
});
test('商品切换后丢弃旧商品迟到推荐',async()=>{
 const old=pending();const h=setup({request:path=>path.includes('/28/')?old.promise:Promise.resolve([goods(31)])});
 try{h.props.goodsId=30;await tick();old.resolve([goods(29)]);await tick();assert.deepEqual(h.items.value.map(x=>x.id),[31]);}finally{h.dispose();}
});
test('账号切换丢弃旧响应，离开页面不接受迟到结果',async()=>{
 const old=pending();let count=0;const h=setup({request:()=>++count===1?old.promise:Promise.resolve([goods(30)])});
 try{h.auth.user={id:2};await tick();old.resolve([goods(29)]);await tick();assert.equal(h.items.value[0].id,30);const later=pending();const other=setup({request:()=>later.promise});try{other.props.active=false;later.resolve([goods(31)]);await tick();assert.equal(other.items.value.length,0);assert.equal(other.loading.value,false);}finally{other.dispose();}}finally{h.dispose();}
});
test('推荐直接完整展示，返回原商品和切换商品都不会截断为六条',async()=>{
 const all=Array.from({length:12},(_,i)=>goods(i+40)),h=setup({request:async()=>all});
 try{await tick();assert.equal(h.items.value.length,12);h.props.active=false;assert.equal(h.items.value.length,12);h.props.active=true;await tick();assert.equal(h.items.value.length,12);h.props.goodsId=29;await tick();assert.equal(h.items.value.length,12);}finally{h.dispose();}
});
test('正常跳转保留返回路径，导航完成前阻止双击',async()=>{
 const h=setup();try{await tick();h.openGoods(h.items.value[0]);h.openGoods(h.items.value[0]);assert.equal(h.routes.length,1);assert.equal(h.routes[0].method,'navigateTo');assert.equal(h.routes[0].args.url,'/pages/goods/detail?id=29');assert.equal(h.navigating.value,true);h.routes[0].args.success();assert.equal(h.navigating.value,false);}finally{h.dispose();}
});
test('连续逛到第八层使用替换导航，为聊天和订单保留栈空间',async()=>{
 const h=setup({depth:8});try{await tick();h.openGoods(h.items.value[0]);assert.equal(h.routes[0].method,'redirectTo');h.routes[0].args.complete();assert.equal(h.navigating.value,false);}finally{h.dispose();}
});
test('跳转失败提示并解锁，旧页面回调不污染新商品',async()=>{
 const h=setup();try{await tick();h.openGoods(h.items.value[0]);h.routes[0].args.fail({errMsg:'raw internal url'});assert.match(h.navigationError.value,/再试一次/);assert.equal(h.navigating.value,false);h.openGoods(h.items.value[0]);const previous=h.routes[1].args;h.props.goodsId=30;await tick();previous.fail();assert.equal(h.navigationError.value,'');}finally{h.dispose();}
});
test('导航只允许点击当前推荐中的有效商品',async()=>{
 const h=setup();try{await tick();h.openGoods(goods(900));assert.equal(h.routes.length,0);h.props.active=false;h.openGoods(h.items.value[0]);assert.equal(h.routes.length,0);}finally{h.dispose();}
});

test('返回页面刷新断网保留完整的真实推荐，重试可恢复',async()=>{
 let fail=false;const h=setup({request:async()=>{if(fail)throw new Error('连接暂时中断');return Array.from({length:12},(_,i)=>goods(i+40));}});
 try{await tick();h.props.active=false;fail=true;h.props.active=true;await tick();assert.equal(h.items.value.length,12);assert.equal(h.error.value,'连接暂时中断');fail=false;await h.load();assert.equal(h.items.value.length,12);assert.equal(h.error.value,'');}finally{h.dispose();}
});
test('详情页逛集市直达网页商品目录，移动版保留首页入口',()=>{
 for(const web of [true,false]){
  const h=setup({web});
  try{
   h.browseMarket();
   assert.deepEqual(h.routes,[web?'/pages/search/index':'/pages/home/index']);
  }finally{h.dispose();}
 }
});
