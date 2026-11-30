import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
const code=fs.readFileSync(new URL('../src/web/ShowcaseCarousel.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'');
function setup({shown=true}={}){
 const scope=vue.effectScope(),hooks={},timers=new Map(),listeners=new Map();
 const props=vue.reactive({active:true,slides:[{id:1,motionEnabled:true},{id:2,motionEnabled:true}]});
 const doc={hidden:false,addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n)};
 let observed=0,disconnected=0,observerCallback;
 const deps={...vue,defineProps:()=>props,defineEmits:()=>()=>{},onMounted:fn=>hooks.mount=fn,onBeforeUnmount:fn=>hooks.close=fn,media:x=>x,campaignTarget:()=>'',pages:{pages:[]},document:doc,
  setTimeout(fn,delay){const key={delay,fn:()=>{timers.delete(key);fn();}};timers.set(key,key);return key;},
  clearTimeout:key=>timers.delete(key),
  IntersectionObserver:class{constructor(fn){observerCallback=fn}observe(){observed++}disconnect(){disconnected++}}};
 const model=scope.run(()=>vm.runInNewContext(code+';({viewport,index,arrowHovered,focused,paused,hidden,visible,step,focusIn,focusOut,hoverArrow})',deps));
 const intersection=value=>observerCallback([{intersectionRatio:value?1:0}]);
 if(shown)model.viewport.value={};
 hooks.mount();
 const ready=vue.nextTick().then(()=>{if(shown)intersection(true);return vue.nextTick();});
 return{...model,props,timers,listeners,doc,ready,get observed(){return observed},get disconnected(){return disconnected},intersection,close:()=>{hooks.close();scope.stop()}};
}
test('可见的精选图每3秒轮播，索引不会与开场视频耦合',async()=>{const h=setup();try{await h.ready;assert.equal(h.timers.size,1);for(let i=1;i<=4;i++){const timer=[...h.timers.values()][0];assert.equal(timer.delay,3000);timer.fn();await vue.nextTick();assert.equal(h.index.value,i%2);}}finally{h.close()}assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);});
test('用户暂停、后台与管理端关闭动效会停止轮播',async()=>{const h=setup();try{await h.ready;for(const flag of ['paused','hidden']){h[flag].value=true;await vue.nextTick();assert.equal(h.timers.size,0);h[flag].value=false;await vue.nextTick();assert.equal(h.timers.size,1);}h.props.slides[0].motionEnabled=false;await vue.nextTick();assert.equal(h.timers.size,0);h.step(1);await vue.nextTick();assert.equal(h.index.value,1);assert.equal(h.timers.size,1);h.props.active=false;await vue.nextTick();assert.equal(h.timers.size,0);}finally{h.close()}});
test('异步宣传加载后观察图片区域，离屏暂停并在卸载释放',async()=>{const h=setup({shown:false});h.viewport.value={};await h.ready;assert.equal(h.observed,1);h.intersection(false);await vue.nextTick();assert.equal(h.timers.size,0);h.intersection(true);await vue.nextTick();assert.equal(h.timers.size,1);h.close();assert.ok(h.disconnected>=1);});
test('键盘焦点暂停，接口替换宣传后索引回到有效首张，空列表没有定时器',async()=>{const h=setup();try{await h.ready;h.focusIn({target:{matches:()=>true}});await vue.nextTick();assert.equal(h.timers.size,0);h.focusOut({currentTarget:{contains:()=>false}});await vue.nextTick();assert.equal(h.timers.size,1);h.step(1);h.props.slides=[{id:8,motionEnabled:true}];await vue.nextTick();assert.equal(h.index.value,0);assert.equal(h.timers.size,0);h.props.slides=[];await vue.nextTick();assert.equal(h.index.value,0);assert.equal(h.timers.size,0);}finally{h.close()}});

test('停在箭头上可暂停，移开恢复，触屏不会卡在悬停状态',async()=>{const h=setup();try{await h.ready;assert.equal(h.timers.size,1);h.hoverArrow({pointerType:'mouse'},true);await vue.nextTick();assert.equal(h.timers.size,0);h.hoverArrow({pointerType:'mouse'},false);await vue.nextTick();assert.equal(h.timers.size,1);h.hoverArrow({pointerType:'touch'},true);await vue.nextTick();assert.equal(h.timers.size,1);}finally{h.close()}});
