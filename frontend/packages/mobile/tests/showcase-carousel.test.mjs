import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
const code=fs.readFileSync(new URL('../src/web/ShowcaseCarousel.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'');
function setup({shown=true,reduced=false,background=false,observerSupported=true}={}){
 const scope=vue.effectScope(),hooks={},listeners=new Map(),motionListeners=new Map(),events=[];
 const props=vue.reactive({active:true,slides:[{id:1,motionEnabled:true},{id:2,motionEnabled:true}]});
 const remove=(map,name,fn)=>{if(map.get(name)===fn)map.delete(name)};
 const doc={hidden:background,addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:(n,f)=>remove(listeners,n,f)};
 const motion={matches:reduced,addEventListener:(n,f)=>motionListeners.set(n,f),removeEventListener:(n,f)=>remove(motionListeners,n,f)};
 let observed=0,disconnected=0,observerCallback;
 const deps={...vue,defineProps:()=>props,defineEmits:()=>(...args)=>events.push(args),onMounted:fn=>hooks.mount=fn,onBeforeUnmount:fn=>hooks.close=fn,media:x=>x,campaignTarget:()=>'',pages:{pages:[]},document:doc,window:{matchMedia:()=>motion},
  IntersectionObserver:observerSupported?class{constructor(fn){observerCallback=fn}observe(){observed++}disconnect(){disconnected++}}:undefined};
 const model=scope.run(()=>vm.runInNewContext(code+';({viewport,index,arrowHovered,focused,hidden,visible,reduced,autoplay,select,step,changed,startGesture,trackGesture,endGesture,openSlide,focusIn,focusOut,hoverArrow})',deps));
 const intersection=value=>observerCallback([{intersectionRatio:value?1:0}]);
 if(shown)model.viewport.value={};
 hooks.mount();
 const ready=vue.nextTick().then(()=>{if(shown&&observerSupported)intersection(true);return vue.nextTick();});
 return{...model,props,events,listeners,motionListeners,doc,motion,ready,get observed(){return observed},get disconnected(){return disconnected},intersection,
  visibility(value){doc.hidden=value;listeners.get('visibilitychange')?.()},
  preference(value){motion.matches=value;motionListeners.get('change')?.({matches:value})},
  close:()=>{hooks.close();scope.stop()}};
}

test('仅启用、可见且前台时将自动轮播交给原生swiper',async()=>{
 const h=setup();try{
  await h.ready;assert.equal(h.autoplay.value,true);
  h.props.active=false;assert.equal(h.autoplay.value,false);h.props.active=true;assert.equal(h.autoplay.value,true);
  h.intersection(false);assert.equal(h.autoplay.value,false);h.intersection(true);assert.equal(h.autoplay.value,true);
  h.visibility(true);assert.equal(h.hidden.value,true);assert.equal(h.autoplay.value,false);
  h.visibility(false);assert.equal(h.autoplay.value,true);
 }finally{h.close()}
});

test('逐张动效配置、不足两张以及接口替换都保持有效播放状态',async()=>{
 const h=setup();try{
  await h.ready;h.props.slides[0].motionEnabled=false;assert.equal(h.autoplay.value,false);
  h.changed({detail:{current:1,source:'autoplay'}});assert.equal(h.index.value,1);assert.equal(h.autoplay.value,true);
  h.props.slides=[{id:8,motionEnabled:true}];await vue.nextTick();assert.equal(h.index.value,0);assert.equal(h.autoplay.value,false);
  h.props.slides=[];await vue.nextTick();assert.equal(h.index.value,0);assert.equal(h.autoplay.value,false);
  h.props.slides=[{id:9,motionEnabled:true},{id:10,motionEnabled:true}];await vue.nextTick();assert.equal(h.index.value,0);assert.equal(h.autoplay.value,true);
 }finally{h.close()}
});

test('原生change同步索引，上一张和下一张循环且无效change不破坏状态',async()=>{
 const h=setup();try{
  await h.ready;h.changed({detail:{current:1,source:'autoplay'}});assert.equal(h.index.value,1);
  h.step(1);assert.equal(h.index.value,0);h.step(-1);assert.equal(h.index.value,1);
  h.select(0);assert.equal(h.index.value,0);
  h.changed({detail:{current:2,source:'autoplay'}});assert.equal(h.index.value,0);
  h.changed({detail:{current:-1,source:'autoplay'}});assert.equal(h.index.value,0);
 }finally{h.close()}
});

test('键盘焦点暂停，内部移动保持暂停，移出后恢复',async()=>{
 const h=setup();try{
  await h.ready;h.focusIn({target:{matches:()=>true}});assert.equal(h.autoplay.value,false);
  h.focusOut({currentTarget:{contains:()=>true},relatedTarget:{}});assert.equal(h.autoplay.value,false);
  h.focusOut({currentTarget:{contains:()=>false},relatedTarget:{}});assert.equal(h.autoplay.value,true);
  h.focusIn({target:{matches:()=>false}});assert.equal(h.autoplay.value,true);
 }finally{h.close()}
});

test('鼠标停在箭头上暂停，移开恢复，触摸不锁定悬停状态',async()=>{
 const h=setup();try{
  await h.ready;h.hoverArrow({pointerType:'mouse'},true);assert.equal(h.autoplay.value,false);
  h.hoverArrow({pointerType:'mouse'},false);assert.equal(h.autoplay.value,true);
  h.hoverArrow({pointerType:'touch'},true);assert.equal(h.arrowHovered.value,false);assert.equal(h.autoplay.value,true);
 }finally{h.close()}
});

test('异步宣传区域开始观察，离屏暂停，卸载清理观察器和偏好监听',async()=>{
 const h=setup({shown:false});h.viewport.value={};await h.ready;
 assert.equal(h.observed,1);assert.equal(h.autoplay.value,false);
 h.intersection(true);assert.equal(h.autoplay.value,true);
 h.intersection(false);assert.equal(h.autoplay.value,false);
 h.close();assert.ok(h.disconnected>=1);assert.equal(h.listeners.size,0);assert.equal(h.motionListeners.size,0);
});

test('不支持观察器时仍显示有效宣传，后台初始状态不会自动播放',async()=>{
 const h=setup({observerSupported:false,background:true});try{
  await h.ready;assert.equal(h.visible.value,true);assert.equal(h.autoplay.value,false);assert.equal(h.observed,0);
  h.visibility(false);assert.equal(h.autoplay.value,true);
 }finally{h.close()}
});

test('横拖后不误打开专题，新的点击和轻微移动仍能正常打开',async()=>{
 const h=setup();try{
  await h.ready;const slide=h.props.slides[0];
  h.startGesture({clientX:100,clientY:100});h.trackGesture({clientX:50,clientY:104});h.endGesture();h.openSlide(slide,{detail:1});assert.equal(h.events.length,0);
  h.startGesture({clientX:100,clientY:100});h.endGesture();h.openSlide(slide,{detail:1});assert.equal(h.events.length,1);assert.equal(h.events[0][0],'open');assert.equal(h.events[0][1],slide);
  h.startGesture({clientX:100,clientY:100});h.trackGesture({clientX:96,clientY:102});h.endGesture();h.openSlide(slide,{detail:1});assert.equal(h.events.length,2);
 }finally{h.close()}
});

test('原生触摸change也抑制误click，但键盘激活不受残留手势影响',async()=>{
 const h=setup();try{
  await h.ready;const slide=h.props.slides[1];
  h.changed({detail:{current:1,source:'touch'}});h.openSlide(slide,{detail:1});assert.equal(h.events.length,0);
  h.changed({detail:{current:1,source:'touch'}});h.openSlide(slide,{detail:0});assert.equal(h.events.length,1);
  h.changed({detail:{current:0,source:'autoplay'}});h.openSlide(h.props.slides[0],{detail:1});assert.equal(h.events.length,2);
 }finally{h.close()}
});

test('减少动态效果偏好实时同步，卸载后停止响应偏好与页面可见性变化',async()=>{
 const h=setup({reduced:true});await h.ready;
 assert.equal(h.reduced.value,true);assert.equal(h.autoplay.value,true);assert.equal(h.motionListeners.size,1);
 h.preference(false);assert.equal(h.reduced.value,false);
 h.visibility(true);assert.equal(h.hidden.value,true);
 h.close();assert.equal(h.motionListeners.size,0);assert.equal(h.listeners.size,0);
 h.preference(true);h.visibility(false);assert.equal(h.reduced.value,false);assert.equal(h.hidden.value,true);
});
