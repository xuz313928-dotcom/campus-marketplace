import {goodsConditionText,goodsDeliveryText} from '../src/lib/goods-labels.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as vue from 'vue';
import { pageAccount,createPageSession } from '../src/lib/page-session.mjs';
import * as location from '../src/lib/meetup-location.mjs';
const script=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const pending=()=>{let resolve,reject;return {promise:new Promise((yes,no)=>{resolve=yes;reject=no;}),resolve,reject};};
const feed=(rows=[],last=true)=>({content:rows,last,summary:{totalCount:rows.length,onlineCount:rows.filter(x=>x.source==='ONLINE').length,meetupCount:rows.filter(x=>x.source==='MEETUP').length,averageRating:rows.length?4:null}});
function harness(options={}){
  const auth=vue.reactive(options.auth||{accessToken:'session',user:{id:1}}),props=vue.reactive({goodsId:'28',active:true,refreshKey:0,...options.props});
  const hooks={},routes=[],calls=[],scope=vue.effectScope();
  const deps={ref:vue.ref,computed:vue.computed,watch:vue.watch,nextTick:vue.nextTick,auth,pageAccount,defineProps:()=>props,onBeforeUnmount:fn=>hooks.unmount=fn,go:route=>routes.push(route),media:x=>x,time:x=>x,statusText:x=>x,uni:{previewImage:()=>{}},request:(...args)=>{calls.push(args);return options.request?options.request(...args):Promise.resolve(args[0].includes('public-reviews')?feed():[]);}};
  const p=scope.run(()=>new Function(...Object.keys(deps),script('components/GoodsReviews.vue')+';return {rows,displayedRows,summary,error,loading,last,opportunities,opportunitiesError,loadMore,loadOpportunities,openTransaction,openReviews,reload};')(...Object.values(deps)));
  return {auth,props,calls,routes,...p,dispose:()=>{hooks.unmount();scope.stop();}};
}
test('公开评价与本人交易分开加载；登录失效不会伪造没有公开评价',async()=>{
  const h=harness({request:async path=>{if(path.includes('review-opportunities'))throw new Error('请重新登录');return feed([{id:'MEETUP:8',source:'MEETUP',rating:4,content:'见面顺利'}]);}});
  try{await tick();assert.equal(h.rows.value[0].source,'MEETUP');assert.equal(h.summary.value.totalCount,1);assert.equal(h.opportunitiesError.value,'请重新登录');assert.equal(h.error.value,'');}finally{h.dispose();}
});
test('公开评价失败不显示零评分，仍可进入真实订单评价',async()=>{
  const h=harness({request:async path=>{if(path.includes('public-reviews'))throw new Error('网络断开');return [{source:'ONLINE',id:'ORD12',canReview:true}];}});
  try{await tick();assert.equal(h.summary.value,null);assert.equal(h.error.value,'网络断开');h.openTransaction(h.opportunities.value[0]);assert.deepEqual(h.routes,['/pages/orders/detail?orderNo=ORD12']);}finally{h.dispose();}
});
test('切换账号时清空本人评价入口，拒绝前一账号的迟到响应',async()=>{
  const old=pending();let n=0;const h=harness({request:async path=>path.includes('public-reviews')?feed():++n===1?old.promise:[]});
  try{await tick();h.auth.user={id:2};await tick();old.resolve([{source:'ONLINE',id:'PRIVATE-ORDER',canReview:true}]);await tick();assert.equal(h.opportunities.value.length,0);assert.equal(h.opportunitiesError.value,'');}finally{h.dispose();}
});
test('切换商品或隐藏页面后，迟到的公开评价不会进入新页面',async()=>{
  const old=pending();const h=harness({request:async path=>path.includes('review-opportunities')?[]:path.includes('/28/')?old.promise:feed([{id:'ONLINE:9',source:'ONLINE'}])});
  try{h.props.goodsId='29';await tick();old.resolve(feed([{id:'OLD',source:'MEETUP'}]));await tick();assert.equal(h.rows.value[0].id,'ONLINE:9');h.props.active=false;assert.equal(h.rows.value.length,0);assert.equal(h.opportunities.value.length,0);}finally{h.dispose();}
});
test('分页失败保留已展示评价，重试相同页且按来源ID去重',async()=>{
  let second=0;const h=harness({auth:{accessToken:'',user:null},request:async path=>{if(path.includes('page=0'))return feed([{id:'ONLINE:1',source:'ONLINE'}],false);if(++second===1)throw new Error('暂时断网');return feed([{id:'ONLINE:1',source:'ONLINE'},{id:'MEETUP:1',source:'MEETUP'}]);}});
  try{await tick();h.loadMore();await tick();assert.equal(h.rows.value.length,1);assert.equal(h.error.value,'暂时断网');h.loadMore();await tick();assert.equal(h.rows.value.length,2);assert.equal(h.last.value,true);assert.equal(h.calls.filter(c=>c[0].includes('page=1')).length,2);assert.equal(h.calls.some(c=>c[0].includes('review-opportunities')),false);}finally{h.dispose();}
});
test('只从本人返回的交易生成固定路由，不执行服务端任意actionPath',async()=>{
  const h=harness({request:async path=>path.includes('public-reviews')?feed():[{source:'MEETUP',id:'9&admin=1',actionPath:'https://invalid.example'},{source:'OTHER',id:'4'}]});
  try{await tick();h.openTransaction({source:'ONLINE',id:'unauthorized'});h.openTransaction(h.opportunities.value[0]);h.openTransaction(h.opportunities.value[1]);assert.deepEqual(h.routes,['/pages/reservations/detail?id=9%26admin%3D1']);h.auth.accessToken='';h.openTransaction({source:'MEETUP',id:'9'});assert.equal(h.routes.length,1);}finally{h.dispose();}
});
test('无公开评价保持无评分，不能把空记录渲染为五星',async()=>{
  const h=harness();try{await tick();assert.equal(h.summary.value.averageRating,null);assert.equal(h.rows.value.length,0);assert.equal(h.error.value,'');}finally{h.dispose();}
});

test('没有评价也可以从详情入口进入独立评价页，无需登录',async()=>{
  const h=harness({auth:{accessToken:'',user:null},props:{compact:true}});
  try{await tick();h.openReviews();assert.deepEqual(h.routes,['/pages/goods/reviews?goodsId=28']);assert.equal(h.summary.value.totalCount,0);assert.match(h.calls[0][0],/size=2$/);assert.equal(h.calls.some(c=>c[0].includes('review-opportunities')),false);h.props.active=false;h.openReviews();assert.equal(h.routes.length,1);}finally{h.dispose();}
});

test('详情预览最多显示两条，完整评价页保留全部已加载评价',async()=>{
  const rows=Array.from({length:10},(_,i)=>({id:'ONLINE:'+i,source:'ONLINE',rating:4,content:'评价'+i}));
  const compact=harness({props:{compact:true},request:async()=>feed(rows)}),full=harness({auth:{accessToken:'',user:null},request:async()=>feed(rows)});
  try{await tick();assert.equal(compact.displayedRows.value.length,2);assert.equal(full.displayedRows.value.length,10);}finally{compact.dispose();full.dispose();}
});
test('商品聊天带真实商品编号；自己不能联系自己，已售商品仍可咨询',()=>{
  const auth=vue.reactive({accessToken:'session',user:{id:1}}),routes=[],scope=vue.effectScope();const deps={ref:vue.ref,computed:vue.computed,watch:vue.watch,nextTick:vue.nextTick,...location,goodsConditionText,goodsDeliveryText,auth,createPageSession,pageAccount,onLoad:()=>{},onShow:()=>{},onHide:()=>{},onBeforeUnmount:()=>{},request:async()=>({}),go:route=>routes.push(route),requireAuth:()=>!!auth.accessToken,money:String,time:String,media:String,statusText:String,confirm:async()=>true,notify:()=>{},uni:{}};
  const p=scope.run(()=>new Function(...Object.keys(deps),script('pages/goods/detail.vue')+';return {id,goods,contact,isOwner};')(...Object.values(deps)));
  try{p.id.value='28';p.goods.value={seller:{id:1,username:'自己'},status:'APPROVED'};p.contact();assert.equal(routes.length,0);p.goods.value={seller:{id:2,username:'卖家'},status:'SOLD'};p.contact();assert.equal(routes[0],'/pages/chat/index?userId=2&name='+encodeURIComponent('卖家')+'&goodsId=28');auth.accessToken='';p.contact();assert.equal(routes.length,1);}finally{scope.stop();}
});

test('可见商品页登录失效后重新加载公开资料，不留下空白页',async()=>{
  const auth=vue.reactive({accessToken:'session',user:{id:1}}),scope=vue.effectScope(),requests=[];
  const deps={ref:vue.ref,computed:vue.computed,watch:vue.watch,nextTick:vue.nextTick,...location,goodsConditionText,goodsDeliveryText,auth,createPageSession,pageAccount,onLoad:()=>{},onShow:()=>{},onHide:()=>{},onBeforeUnmount:()=>{},request:async path=>{requests.push(path);return path==='/goods/28'?{id:28,title:'台灯',seller:{id:2},deliveryMethod:'MEET,MAIL'}:{};},go:()=>{},requireAuth:()=>!!auth.accessToken,money:String,time:String,media:String,statusText:String,confirm:async()=>true,notify:()=>{},uni:{}};
  const p=scope.run(()=>new Function(...Object.keys(deps),script('pages/goods/detail.vue')+';return {id,goods,pageVisible,deliveryLabel,loading,error};')(...Object.values(deps)));
  try{p.id.value='28';p.pageVisible.value=true;p.goods.value={id:28,seller:{id:2}};auth.accessToken='';auth.user=null;await tick();assert.equal(p.goods.value.id,28);assert.equal(p.loading.value,false);assert.equal(p.error.value,'');assert.equal(p.deliveryLabel.value,'当面交付 / 快递寄送');assert.equal(requests.filter(x=>x==='/goods/28').length,1);}finally{scope.stop();}
});

