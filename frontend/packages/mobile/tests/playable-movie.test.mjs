import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
const code=fs.readFileSync(new URL('../src/web/PlayableMovie.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));

test('UniApp 视频组件引用必须解析至原生媒体元素，不能写入只读组件代理',async()=>{
 const h=movie({reduced:false,autoplay:true});
 const native=h.element.value;
 h.element.value={$el:{querySelector:selector=>selector==='video'?native:null}};
 try{h.mount();await tick();assert.equal(h.plays,1);assert.equal(native.muted,true);await h.toggleMute();assert.equal(native.muted,false);h.pause();assert.ok(h.pauses>0);}finally{h.close();}
});
function movie({reduced=true,autoplay=false,play=async()=>{}}={}){
 const props=vue.reactive({src:'/api/uploads/movie.mp4',poster:'/api/uploads/poster.jpg',active:true,reduced,autoplay,motionEnabled:true,loop:true}),hooks={},events=[],timers=new Map();let timerId=0,plays=0,pauses=0,loads=0;
 const port={muted:true,play:()=>{plays++;return play()},pause:()=>{pauses++},load:()=>{loads++}},scope=vue.effectScope();
 const deps={...vue,defineProps:()=>props,defineEmits:()=>(...args)=>events.push(args),onMounted:fn=>hooks.mount=fn,onBeforeUnmount:fn=>hooks.close=fn,setTimeout:fn=>{timers.set(++timerId,fn);return timerId},clearTimeout:id=>timers.delete(id)};
 const model=scope.run(()=>vm.runInNewContext(code+';({element,status,muted,start,pause,retry,toggleMute,timeUpdated,NativeVideo,onLoadedData,onWaiting,failed})',deps));model.element.value=port;
 return{...model,props,events,timers,get plays(){return plays},get pauses(){return pauses},get loads(){return loads},mount:()=>hooks.mount(),playing:()=>model.NativeVideo().props.onPlaying(),close:()=>{hooks.close();scope.stop()}};
}
test('减少动态效果时仍保留原生 video，用户可主动播放',async()=>{
 const h=movie();try{h.mount();assert.equal(h.plays,0);assert.equal(h.NativeVideo().type,'video');await h.start(true);assert.equal(h.plays,1);h.playing();assert.equal(h.status.value,'playing');assert.equal(h.NativeVideo().props.src,'/api/uploads/movie.mp4');}finally{h.close()}
});
test('浏览器拒绝自动播放后给出可恢复状态，手动操作可继续播放',async()=>{
 let blocked=true;const h=movie({reduced:false,play:async()=>{if(blocked)throw Object.assign(new Error('gesture required'),{name:'NotAllowedError'})}});
 try{h.mount();await tick();assert.equal(h.status.value,'blocked');assert.equal(h.NativeVideo().type,'video');blocked=false;await h.start(true);h.playing();assert.equal(h.status.value,'playing');}finally{h.close()}
});
test('离页时暂停，旧播放请求失败不能污染离页后的状态',async()=>{
 let reject;const h=movie({reduced:false,play:()=>new Promise((_resolve,no)=>reject=no)});h.mount();await tick();h.props.active=false;await tick();assert.equal(h.status.value,'paused');const before=h.status.value;reject(new Error('late'));await tick();assert.equal(h.status.value,before);h.close();assert.equal(h.timers.size,0);
});
test('加载超时后允许重新播放，静音控制更新实际 video 属性',async()=>{
 const h=movie({play:()=>new Promise(()=>{})});try{h.mount();void h.start(true);[...h.timers.values()][0]();assert.equal(h.status.value,'blocked');h.toggleMute();assert.equal(h.element.value.muted,false);h.retry();assert.equal(h.loads,1);assert.equal(h.plays,2);}finally{h.close()}
});
test('播放 Promise 成功后状态恢复，管理员停用动效后不启动视频',async()=>{
 const h=movie({reduced:false});try{h.props.motionEnabled=false;h.mount();await h.start(true);assert.equal(h.plays,0);h.props.motionEnabled=true;await tick();assert.equal(h.status.value,'playing');h.pause();assert.equal(h.status.value,'paused');}finally{h.close()}
});

test('明确要求自动播放的网页开场即使减少动态效果也请求静音播放，空格可暂停和恢复',async()=>{
 const h=movie({reduced:true,autoplay:true});try{h.mount();await tick();assert.equal(h.plays,1);assert.equal(h.NativeVideo().props.autoplay,true);assert.equal(h.element.value.muted,true);h.playing();let prevented=0;h.NativeVideo().props.onKeydown({code:'Space',preventDefault:()=>prevented++});assert.equal(h.status.value,'paused');h.NativeVideo().props.onKeydown({code:'Space',preventDefault:()=>prevented++});await tick();assert.equal(h.plays,2);assert.equal(prevented,2);h.props.active=false;await tick();assert.equal(h.NativeVideo().props.autoplay,false);}finally{h.close()}
});

test('play Promise 成功但浏览器尚未更新 readyState 时立即移除封面',async()=>{
 const h=movie({reduced:true,autoplay:false,play:async()=>{}});try{h.mount();h.element.value.paused=false;h.element.value.readyState=0;h.element.value.currentTime=0;await h.start(true);assert.equal(h.status.value,'playing');}finally{h.close()}
});

test('视频被浏览器短暂暂停时保留播放意图并自动恢复',async()=>{
 const h=movie({reduced:false});try{h.mount();await tick();h.playing();const before=h.plays;h.NativeVideo().props.onPause();const resume=[...h.timers.values()].at(-1);assert.equal(typeof resume,'function');resume();assert.equal(h.plays,before+1);}finally{h.close()}
});

test('仅收到 timeupdate 后原生 video 暂停时仍允许再次请求播放',async()=>{
 const h=movie({reduced:false});try{h.mount();await tick();h.element.value.paused=false;h.element.value.currentTime=0.2;h.timeUpdated();h.element.value.paused=true;assert.equal(h.status.value,'playing');await h.start();assert.equal(h.plays,2);}finally{h.close()}
});

test('媒体加载事件重复到来时不会并发请求播放',async()=>{
 let resolvePlay;const h=movie({reduced:false,play:()=>new Promise(resolve=>{resolvePlay=resolve})});
 try{const first=h.start();const second=h.start();assert.equal(h.plays,1);resolvePlay();await Promise.all([first,second]);}finally{h.close()}
});


test('宣传视频等待 UniApp 挂载原生媒体元素后再请求静音自动播放',async()=>{
 const h=movie({reduced:false,autoplay:true}),native=h.element.value;native.paused=true;h.element.value=null;
 try{h.mount();assert.equal(h.plays,0);h.element.value={$el:{querySelector:selector=>selector==='video'?native:null}};h.onLoadedData();await tick();assert.equal(h.plays,1);assert.equal(native.muted,true);}finally{h.close();}
});

test('视频正常播放后不保留轮询定时器，暂停事件仍可恢复播放',async()=>{
 const h=movie({reduced:false,autoplay:true,play:async()=>{h.element.value.paused=false;}});try{
  h.mount();await tick();h.playing();assert.equal(h.timers.size,0);
  const before=h.plays;h.element.value.paused=true;h.NativeVideo().props.onPause();
  assert.equal(h.timers.size,1);const [timer,resume]=[...h.timers.entries()][0];h.timers.delete(timer);resume();await tick();
  assert.equal(h.plays,before+1);assert.equal(h.status.value,'playing');assert.equal(h.timers.size,0);
 }finally{h.close();}
});

function fireTimer(h){
 const [id,callback]=[...h.timers][0];
 h.timers.delete(id);callback();
}

test('慢网超过原有 12 秒仍保留缓冲，媒体就绪后能自动播放',async()=>{
 let resolve;const h=movie({autoplay:true,play:()=>new Promise(r=>resolve=r)});
 try{
  const v=h.element.value;v.paused=false;v.readyState=0;
  h.mount();fireTimer(h);
  assert.equal(h.pauses,0);assert.equal(h.loads,0);
  v.readyState=3;v.currentTime=.25;v.videoWidth=1280;h.onLoadedData();resolve();await tick();
  assert.equal(h.status.value,'playing');assert.equal(h.timers.size,0);
 }finally{h.close()}
});

test('离屏返回时有声播放受限会退回静音，开关与原生静音状态一致',async()=>{
 const h=movie({autoplay:true,play:async()=>{if(!h.element.value.muted)throw Object.assign(new Error(),{name:'NotAllowedError'});h.element.value.paused=false}});
 try{
  h.mount();await tick();await h.toggleMute();assert.equal(h.muted.value,false);
  h.props.active=false;await tick();h.element.value.paused=true;h.props.active=true;await tick();
  assert.equal(h.plays,3);assert.equal(h.muted.value,true);assert.equal(h.element.value.muted,true);
  assert.equal(h.status.value,'playing');assert.equal(h.timers.size,0);
 }finally{h.close()}
});

test('缓冲时停在旧帧不会误报播放，离屏后不再发起恢复请求',async()=>{
 const h=movie({autoplay:true});
 try{
  h.mount();await tick();const v=h.element.value;v.paused=false;v.currentTime=3;v.readyState=2;
  h.onWaiting();h.timeUpdated();assert.equal(h.status.value,'loading');
  h.props.active=false;await tick();h.onLoadedData();assert.equal(h.timers.size,0);assert.equal(h.plays,1);
 }finally{h.close()}
});

test('网络中断后只自动重载一次，失效的播放请求不再改变状态',async()=>{
 const h=movie({autoplay:true,play:()=>new Promise(()=>{})});
 try{
  h.mount();const v=h.element.value;v.paused=true;v.error={code:2};h.failed();fireTimer(h);
  assert.equal(h.loads,1);assert.equal(h.plays,2);
  h.failed();assert.equal(h.status.value,'error');assert.equal(h.timers.size,0);
 }finally{h.close()}
});
