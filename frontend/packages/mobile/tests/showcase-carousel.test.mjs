import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import {parse,compileScript} from 'vue/compiler-sfc';
import {campaignTarget} from '../src/lib/campaign.mjs';
import {advanceShowcase} from '../src/lib/showcase-motion.mjs';
const pages=JSON.parse(fs.readFileSync(new URL('../src/pages.json',import.meta.url),'utf8'));
const descriptor=parse(fs.readFileSync(new URL('../src/web/ShowcaseCarousel.vue',import.meta.url),'utf8')).descriptor;
const compiled=compileScript(descriptor,{id:'showcase-carousel',inlineTemplate:true}).content
 .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?/gm,(_,names)=>'const {'+names.replace(/\b(\w+)\s+as\s+(\w+)/g,'$1: $2')+'}=vue;')
 .replace(/^import.*$/gm,'').replace('export default','return');
const slides=()=>[
 {id:1,title:'数码与影音',description:'真实专题一',imageUrl:'/uploads/one.jpg',linkUrl:'/pages/search/index?keyword=耳机',textTone:'DARK'},
 {id:2,title:'校园里的日常',description:'真实专题二',desktopImageUrl:'/uploads/two.jpg',linkUrl:'/pages/community/index'},
 {id:3,title:'继续逛集市',imageUrl:'/uploads/three.jpg',linkUrl:'/'}
];
function descendants(node){return !node||typeof node!=='object'?[]:[node,...(Array.isArray(node.children)?node.children.flatMap(descendants):[])];}
const classes=node=>String(node?.props?.class||'').split(/\s+/);
const find=(node,name)=>descendants(node).find(child=>classes(child).includes(name));
const findAll=(node,name)=>descendants(node).filter(child=>classes(child).includes(name));
function event(extra={}){return {pointerType:'mouse',pointerId:1,button:0,buttons:1,isPrimary:true,clientX:400,clientY:200,detail:1,prevented:0,stopped:0,
 preventDefault(){this.prevented++;this.defaultPrevented=true;},stopPropagation(){this.stopped++;this.cancelBubble=true;},...extra};}
function setup(extra={},options={}){
 const scope=vue.effectScope(),hooks={},events=[],cache=[],props=vue.reactive({slides:slides(),active:true,fallback:'/api/site/assets/fallback.png',...extra});
 const docListeners=new Map(),windowListeners=new Map(),motionListeners=new Set(),frames=new Map(),timers=new Map(),intersections=[],resizes=[];
 let clock=0,sequence=0,cycle=1200.25;
 const doc={hidden:false,activeElement:null,addEventListener(name,fn){if(!docListeners.has(name))docListeners.set(name,new Set());docListeners.get(name).add(fn);},removeEventListener(name,fn){docListeners.get(name)?.delete(fn);}};
 const motion={matches:!!options.reduced,addEventListener:(name,fn)=>motionListeners.add(fn),removeEventListener:(name,fn)=>motionListeners.delete(fn)};
 const win={innerHeight:900,addEventListener(name,fn){if(!windowListeners.has(name))windowListeners.set(name,new Set());windowListeners.get(name).add(fn);},removeEventListener(name,fn){windowListeners.get(name)?.delete(fn);},performance:{now:()=>clock},matchMedia:()=>motion,
  requestAnimationFrame(fn){const id=++sequence;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),
  setTimeout(fn,delay){const id=++sequence;timers.set(id,{fn,at:clock+delay});return id;},clearTimeout:id=>timers.delete(id),
  IntersectionObserver:class{constructor(fn,options){this.options=options;this.fn=fn;this.disconnected=false;intersections.push(this);}observe(){}disconnect(){this.disconnected=true;}},
  ResizeObserver:class{constructor(fn){this.fn=fn;this.disconnected=false;resizes.push(this);}observe(){}disconnect(){this.disconnected=true;}}};
 const component=new Function('vue','media','campaignTarget','advanceShowcase','pages','vScrollReveal','vLazySource','window','document',compiled)(
  {...vue,withDirectives:node=>node,onMounted:fn=>hooks.mount=fn,onBeforeUnmount:fn=>hooks.unmount=fn},value=>'/resolved'+value,campaignTarget,advanceShowcase,pages,{},{},win,doc);
 const render=scope.run(()=>component.setup(props,{expose(){},emit:(name,slide)=>events.push({name,slide})}));
 const captures=new Set(),captureCalls=[],releaseCalls=[],focusCalls=[],writes=[];
 let left=0,closed=false;
 // Match native clamping; selected clock tests also model Chrome's integer scrollLeft setter.
 const rail={clientWidth:600,scrollWidth:2400,clientHeight:380,focusVisible:false,hovered:false,getBoundingClientRect:()=>({top:100,bottom:500,height:400,left:100,right:700}),
  querySelectorAll(){return props.slides.map((slide,index)=>({getBoundingClientRect:()=>({left:100-left+index*cycle/props.slides.length,right:100-left+(index+1)*cycle/props.slides.length-20})}));},
  querySelector(selector){if(selector.includes('clone')&&props.slides.length<2)return null;return{getBoundingClientRect:()=>({left:100-left+(selector.includes('clone')?cycle:0)})};},
  get scrollLeft(){return left;},set scrollLeft(value){const clamped=Math.max(0,Math.min(Math.max(0,this.scrollWidth-this.clientWidth),Number(value)||0));left=options.rounded?Math.round(clamped):clamped;writes.push({requested:value,actual:left});},
  contains:element=>element===rail||!!element?.withinRail,matches:selector=>selector===':hover'?rail.hovered:rail.focusVisible,
  setPointerCapture(id){captures.add(id);captureCalls.push(id);},hasPointerCapture:id=>captures.has(id),
  releasePointerCapture(id){captures.delete(id);releaseCalls.push(id);},focus(options){focusCalls.push(options);doc.activeElement=rail;}};
 const view=()=>render(props,cache),initial=find(view(),'showcase-rail');
 if(initial)initial.ref.r.value=vue.markRaw(rail);
 const railNode=()=>find(view(),'showcase-rail');
 function dispatch(name,input={}){const e=event(input);railNode()?.props[name]?.(e);return e;}
 function click(index=0,input={},link){const e=event(input);railNode()?.props.onClickCapture(e);if(!e.cancelBubble)(link||findAll(view(),'showcase-card-link').filter(node=>node.type==='a')[index])?.props.onClick(e);return e;}
 hooks.mount();
 const ready=vue.nextTick();
 return {props,events,rail,captures,captureCalls,releaseCalls,focusCalls,writes,view,railNode,dispatch,click,ready,frames,timers,docListeners,windowListeners,motionListeners,intersections,resizes,doc,
  frame(at,clockAt=at){clock=clockAt;const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(at);},
  advance(ms){clock+=ms;for(const [id,timer] of [...timers])if(timer.at<=clock){timers.delete(id);timer.fn();}},
  runTimers(ms){const end=clock+ms;for(;;){const due=[...timers].filter(([,timer])=>timer.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;clock=due[1].at;timers.delete(due[0]);due[1].fn();}clock=end;},
  visible(value){intersections.filter(item=>!item.disconnected).at(-1)?.fn([{isIntersecting:value,intersectionRatio:value?1:0}]);},
  hidden(value){doc.hidden=value;for(const callback of docListeners.get('visibilitychange')||[])callback();},
  reduced(value){motion.matches=value;for(const callback of motionListeners)callback({matches:value});},
  resize(value=cycle){cycle=value;resizes.filter(item=>!item.disconnected).at(-1)?.fn();},
  windowEvent(name){for(const callback of windowListeners.get(name)||[])callback();},
  documentPointer(name,input={}){const e=event(input);for(const callback of docListeners.get(name)||[])callback(e);return e;},
  dragging:()=>classes(railNode()).includes('is-dragging'),close(){if(closed)return;closed=true;hooks.unmount();scope.stop();}};
}
function startDrag(h,{from=400,to=350,id=1}={}){h.dispatch('onPointerdown',{pointerId:id,clientX:from});return h.dispatch('onPointermove',{pointerId:id,clientX:to});}

test('同时提供全部真实专题，合法链接沿用已注册业务页，空列表无空浏览器区域',()=>{
 const h=setup();try{const cards=findAll(h.view(),'showcase-card'),links=findAll(h.view(),'showcase-card-link');assert.equal(cards.length,6);assert.equal(links.filter(link=>link.type==='a').length,3);assert.deepEqual(links.filter(link=>link.type==='a').map(link=>link.props.href),h.props.slides.map(slide=>'#'+campaignTarget(slide.linkUrl,pages.pages)));assert.equal(h.railNode().props.tabindex,'0');assert.equal(h.railNode().props.role,'group');assert.ok(cards.every(card=>!card.props.hidden));}finally{h.close();}
 const empty=setup({slides:[]});try{assert.equal(find(empty.view(),'showcase-rail'),undefined);}finally{empty.close();}
});

test('鼠标越过10px阈值后按位移连续滚动，可立即反向，不按卡片或索引跳跃',()=>{
 const h=setup();try{h.rail.scrollLeft=300;h.dispatch('onPointerdown');const small=h.dispatch('onPointermove',{clientX:391,clientY:201});assert.equal(h.rail.scrollLeft,300);assert.equal(small.prevented,0);assert.equal(h.dragging(),false);const threshold=h.dispatch('onPointermove',{clientX:390});assert.equal(h.rail.scrollLeft,310);assert.equal(threshold.prevented,1);assert.equal(h.dragging(),true);h.dispatch('onPointermove',{clientX:367.5});assert.equal(h.rail.scrollLeft,332.5);h.dispatch('onPointermove',{clientX:420});assert.equal(h.rail.scrollLeft,280);assert.deepEqual(h.captureCalls,[1]);assert.equal(h.focusCalls.length,1);assert.equal(h.focusCalls[0].preventScroll,true);h.dispatch('onPointerup');assert.equal(h.dragging(),false);assert.deepEqual(h.releaseCalls,[1]);assert.equal(h.captures.size,0);}finally{h.close();}
});

test('拖动跨出轨道仍连续滚动，正常结束后旧移动事件不能再改滚动位置',()=>{
 const h=setup();try{startDrag(h);h.dispatch('onPointerleave');h.dispatch('onPointermove',{clientX:200,clientY:650});assert.equal(h.rail.scrollLeft,200);assert.equal(h.dragging(),true);h.dispatch('onPointerup');h.dispatch('onPointermove',{clientX:50});assert.equal(h.rail.scrollLeft,200);assert.equal(h.releaseCalls.length,1);}finally{h.close();}
});

test('垂直意图、轻移后离开、触控笔和非主键不会劫持页面或启动拖动',()=>{
 for(const input of [{pointerType:'pen'},{button:2,buttons:2},{isPrimary:false}]){const h=setup();try{h.dispatch('onPointerdown',input);const move=h.dispatch('onPointermove',{clientX:300});assert.equal(h.rail.scrollLeft,0);assert.equal(h.dragging(),false);assert.equal(move.prevented,0);assert.equal(h.captureCalls.length,0);}finally{h.close();}}
 const h=setup();try{h.dispatch('onPointerdown');const vertical=h.dispatch('onPointermove',{clientX:395,clientY:220});h.dispatch('onPointermove',{clientX:300});assert.equal(vertical.prevented,0);assert.equal(h.rail.scrollLeft,0);h.dispatch('onPointerdown');h.dispatch('onPointermove',{clientX:396});h.dispatch('onPointerleave');h.dispatch('onPointermove',{clientX:300});assert.equal(h.rail.scrollLeft,0);assert.equal(h.captureCalls.length,0);}finally{h.close();}
});

test('原生水平滚动条区域不启动JS拖动，保留浏览器轨道与滑块操作',()=>{
 const h=setup();try{for(const clientY of [480,490,500]){h.dispatch('onPointerdown',{clientY});const move=h.dispatch('onPointermove',{clientX:250,clientY});assert.equal(move.prevented,0);assert.equal(h.captureCalls.length,0);assert.equal(h.rail.scrollLeft,0);}}finally{h.close();}
});

test('额外指针不能抢占或结束主手势，左键位掩码保留时继续滚动',()=>{
 const h=setup();try{startDrag(h);h.dispatch('onPointerdown',{pointerId:2,clientX:20});h.dispatch('onPointermove',{pointerId:2,clientX:0});h.dispatch('onPointerup',{pointerId:2});assert.equal(h.rail.scrollLeft,50);assert.equal(h.dragging(),true);assert.equal(h.releaseCalls.length,0);h.dispatch('onPointermove',{clientX:300,buttons:3});assert.equal(h.rail.scrollLeft,100);const released=h.dispatch('onPointermove',{clientX:200,buttons:2});assert.equal(h.rail.scrollLeft,100);assert.equal(released.prevented,0);assert.equal(h.dragging(),false);assert.deepEqual(h.releaseCalls,[1]);}finally{h.close();}
});

test('pointercancel、丢失capture和卸载都清理拖动，重复结束不重复释放',()=>{
 for(const name of ['onPointercancel','onLostpointercapture']){const h=setup();try{startDrag(h);if(name==='onLostpointercapture')h.captures.delete(1);h.dispatch(name);assert.equal(h.dragging(),false);assert.equal(h.captures.size,0);const left=h.rail.scrollLeft;h.dispatch('onPointermove',{clientX:0});assert.equal(h.rail.scrollLeft,left);h.dispatch('onPointerup');assert.equal(h.releaseCalls.length,name==='onPointercancel'?1:0);}finally{h.close();}}
 const h=setup();startDrag(h);h.close();assert.equal(h.captures.size,0);assert.deepEqual(h.releaseCalls,[1]);h.close();assert.deepEqual(h.releaseCalls,[1]);
});

test('capture阶段阻止拖动后的误点，下一次真实点击与轻移点击正常打开',()=>{
 const h=setup();try{startDrag(h);h.dispatch('onPointerup');const accidental=h.click();assert.equal(accidental.prevented,1);assert.equal(accidental.stopped,1);assert.equal(h.events.length,0);h.dispatch('onPointerdown');h.dispatch('onPointerup');h.click();assert.equal(h.events.length,1);assert.equal(h.events[0].name,'open');assert.equal(h.events[0].slide,h.props.slides[0]);h.dispatch('onPointerdown');h.dispatch('onPointermove',{clientX:396,clientY:202});h.dispatch('onPointerup');h.click(1);assert.equal(h.events.length,2);assert.equal(h.events[1].slide,h.props.slides[1]);}finally{h.close();}
});

test('键盘激活不受残留拖动状态影响，普通点击只打开当前选择的专题',()=>{
 const h=setup();try{startDrag(h);h.dispatch('onPointerup');const activation=h.click(1,{detail:0});assert.equal(activation.stopped,0);assert.equal(h.events.length,1);assert.equal(h.events[0].slide,h.props.slides[1]);h.click(2);assert.equal(h.events.length,2);assert.equal(h.events[1].slide,h.props.slides[2]);}finally{h.close();}
});

test('鼠标纵向超过阈值不误开链接，同时不阻止纵向手势或捕获指针',()=>{
 const h=setup();try{h.dispatch('onPointerdown',{clientX:100,clientY:200});const vertical=h.dispatch('onPointermove',{clientX:103,clientY:245});h.dispatch('onPointerup',{clientX:103,clientY:245});assert.equal(vertical.prevented,0);assert.equal(h.captureCalls.length,0);assert.equal(h.rail.scrollLeft,0);const accidental=h.click();assert.equal(accidental.stopped,1);assert.equal(h.events.length,0);h.dispatch('onPointerdown');h.dispatch('onPointerup');h.click();assert.equal(h.events.length,1);}finally{h.close();}
});

test('触屏使用原生水平滚动，JS不preventDefault、不capture、不覆盖原生滚动结果',()=>{
 const h=setup();try{h.dispatch('onPointerdown',{pointerType:'touch'});h.rail.scrollLeft=137;const move=h.dispatch('onPointermove',{pointerType:'touch',clientX:100});h.dispatch('onPointerup',{pointerType:'touch'});assert.equal(move.prevented,0);assert.equal(h.captureCalls.length,0);assert.equal(h.focusCalls.length,0);assert.equal(h.rail.scrollLeft,137);assert.equal(h.dragging(),false);}finally{h.close();}
});

test('普通纵轮与触控板水平轮不被阻止，Shift纵轮连续滚动并保留边界穿透',()=>{
 const h=setup();try{h.rail.scrollLeft=100;for(const delta of [{deltaX:0,deltaY:80,shiftKey:false},{deltaX:90,deltaY:0,shiftKey:true},{deltaX:40,deltaY:20,shiftKey:true}]){const e=h.dispatch('onWheel',{deltaMode:0,...delta});assert.equal(e.prevented,0);assert.equal(h.rail.scrollLeft,100);}const move=h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:37,deltaMode:0});assert.equal(move.prevented,1);assert.equal(h.rail.scrollLeft,137);h.rail.scrollLeft=1800;assert.equal(h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:80}).prevented,0);h.rail.scrollLeft=0;assert.equal(h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:-80}).prevented,0);assert.equal(h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:0}).prevented,0);}finally{h.close();}
});

test('Shift滚轮正确转换行和页单位，并由浏览器限制到可滚动范围',()=>{
 const h=setup();try{h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:2,deltaMode:1});assert.equal(h.rail.scrollLeft,32);h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:1,deltaMode:2});assert.equal(h.rail.scrollLeft,632);h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:9999,deltaMode:0});assert.equal(h.rail.scrollLeft,1800);h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:-9999,deltaMode:0});assert.equal(h.rail.scrollLeft,0);h.rail.scrollWidth=300;const e=h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:30,deltaMode:0});assert.equal(h.rail.scrollLeft,0);assert.equal(e.prevented,0);}finally{h.close();}
});

test('左右键每次滚动120px，Home/End到边界，页面按键与系统组合键不被劫持',()=>{
 const h=setup();try{h.rail.scrollLeft=300;assert.equal(h.dispatch('onKeydown',{key:'ArrowRight'}).prevented,1);assert.equal(h.rail.scrollLeft,420);h.dispatch('onKeydown',{key:'ArrowLeft'});assert.equal(h.rail.scrollLeft,300);h.dispatch('onKeydown',{key:'End'});assert.equal(h.rail.scrollLeft,580.25);h.dispatch('onKeydown',{key:'ArrowRight'});assert.equal(h.rail.scrollLeft,580.25);h.dispatch('onKeydown',{key:'Home'});assert.equal(h.rail.scrollLeft,0);h.dispatch('onKeydown',{key:'ArrowLeft'});assert.equal(h.rail.scrollLeft,0);for(const input of [{key:'PageDown'},{key:'ArrowDown'},{key:'Enter'},{key:'ArrowRight',altKey:true},{key:'Home',ctrlKey:true},{key:'End',metaKey:true}]){const e=h.dispatch('onKeydown',input);assert.equal(e.prevented,0);assert.equal(h.rail.scrollLeft,0);}}finally{h.close();}
});

test('专题列表替换或重排会清理capture并回到开头，新专题点击不继承旧手势',async()=>{
 const h=setup();try{h.rail.scrollLeft=200;startDrag(h);h.props.slides=[{...slides()[1],id:8},{...slides()[0],id:9}];await vue.nextTick();assert.equal(h.rail.scrollLeft,0);assert.equal(h.captures.size,0);assert.deepEqual(h.releaseCalls,[1]);assert.equal(h.dragging(),false);h.click();assert.equal(h.events.length,1);assert.equal(h.events[0].slide.id,8);h.rail.scrollLeft=250;h.props.slides.reverse();await vue.nextTick();assert.equal(h.rail.scrollLeft,0);h.props.slides=[];await vue.nextTick();assert.equal(find(h.view(),'showcase-rail'),undefined);}finally{h.close();}
});

test('active关闭只清理交互与误点状态，不强制重置用户已经浏览的位置',async()=>{
 const h=setup();try{h.rail.scrollLeft=150;startDrag(h);const left=h.rail.scrollLeft;h.props.active=false;await vue.nextTick();assert.equal(h.captures.size,0);assert.equal(h.dragging(),false);assert.equal(h.rail.scrollLeft,left);h.props.active=true;await vue.nextTick();h.click();assert.equal(h.events.length,1);h.rail.scrollLeft=330;h.close();h.props.slides=[{id:99,title:'卸载后',linkUrl:'/'}];await vue.nextTick();assert.equal(h.rail.scrollLeft,330);}finally{h.close();}
});

test('图片fallback对每个真实图片元素只尝试一次，未配置时不改写原图',()=>{
 const h=setup();try{const image=findAll(h.view(),'showcase-card-image')[0],writes=[],img={dataset:{},set src(value){writes.push(value);}};image.props.onError({target:img});image.props.onError({target:img});h.props.fallback='/api/site/assets/changed.png';image.props.onError({target:img});assert.deepEqual(writes,['/api/site/assets/fallback.png']);const fresh={dataset:{},set src(value){writes.push(value);}};image.props.onError({target:fresh});assert.deepEqual(writes,['/api/site/assets/fallback.png','/api/site/assets/changed.png']);h.props.fallback='';image.props.onError({target:{dataset:{},set src(value){assert.fail('无fallback不应改写图片');}}});}finally{h.close();}
});

test('恶意或未注册链接不渲染入口，旧DOM延迟点击也不会发出打开事件',()=>{
 for(const linkUrl of ['javascript:alert(1)','https://evil.test','//evil.test','/pages/not-registered','/pages/search/index#bad','/admin/users']){const h=setup({slides:[{...slides()[0],linkUrl}]});try{assert.equal(campaignTarget(linkUrl,pages.pages),'');assert.equal(find(h.view(),'showcase-card-link'),undefined);h.click();assert.equal(h.events.length,0);}finally{h.close();}}
 const h=setup();try{const stale=findAll(h.view(),'showcase-card-link')[0];h.props.slides[0].linkUrl='javascript:alert(1)';h.click(0,{},stale);assert.equal(h.events.length,0);}finally{h.close();}
});


test('视觉复制卡从键盘和读屏中排除，但仍能打开同一真实专题',()=>{
 const h=setup();try{const cards=findAll(h.view(),'showcase-card'),originals=cards.filter(card=>card.props['data-showcase-copy']==='original'),clones=cards.filter(card=>card.props['data-showcase-copy']==='clone');assert.equal(originals.length,3);assert.equal(clones.length,3);assert.ok(clones.every(card=>card.props['aria-hidden']==='true'));assert.ok(originals.every(card=>card.props['aria-hidden']===undefined));assert.ok(clones.every(card=>descendants(card).every(node=>node.type!=='a'&&node.props?.tabindex===undefined)));const clone=find(clones[1],'showcase-clone-link');clone.props.onClick(event());assert.equal(h.events.length,1);assert.equal(h.events[0].slide,h.props.slides[1]);assert.equal(descendants(h.view()).filter(node=>node.type==='a').length,3);assert.equal(descendants(h.view()).filter(node=>node.type==='button').length,0);}finally{h.close();}
});

test('按真实elapsed持续64px/s，Chrome整数scrollLeft不会成为下一帧累计基数',async()=>{
 const h=setup({}, {rounded:true});try{await h.ready;assert.equal(h.frames.size,0);h.visible(true);assert.equal(h.frames.size,1);h.frame(0);for(let i=1;i<=1440;i++){h.frame(i*1000/144);h.dispatch('onScroll');}assert.equal(h.rail.scrollLeft,640);assert.ok(Math.abs(h.writes.at(-1).requested-640)<1e-8);assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);}finally{h.close();}
});

test('以两组首卡rect差保留小数接缝，跨界后可见位置连续且不出现空白区',async()=>{
 const h=setup();try{await h.ready;h.rail.scrollLeft=1199.75;const before=h.rail.querySelector('clone').getBoundingClientRect().left;h.visible(true);h.frame(0);h.frame(31.25);assert.ok(Math.abs(h.rail.scrollLeft-1.5)<1e-9);const after=h.rail.querySelector('original').getBoundingClientRect().left;assert.equal(after-before,-2);assert.equal(h.frames.size,1);assert.ok(h.rail.scrollWidth-h.rail.clientWidth>=1200.25);}finally{h.close();}
});

test('单卡或未进入视口时不自动移动，手动键盘仍可操作',async()=>{
 const single=setup({slides:[slides()[0]]});try{await single.ready;single.visible(true);single.frame(0);single.frame(5000);assert.equal(single.frames.size,0);assert.equal(single.rail.scrollLeft,0);assert.equal(findAll(single.view(),'showcase-card').length,1);}finally{single.close();}
 const h=setup();try{await h.ready;assert.equal(h.frames.size,0);const key=h.dispatch('onKeydown',{key:'ArrowRight'});assert.equal(key.prevented,1);assert.equal(h.rail.scrollLeft,120);h.advance(1200);assert.equal(h.frames.size,0);}finally{h.close();}
});

test('减少动态偏好以48px/s连续播放，动态切换速度不跳位或补跑',async()=>{
 const h=setup({}, {reduced:true});try{
  await h.ready;h.visible(true);assert.equal(h.frames.size,1);h.frame(0);
  for(let i=1;i<=60;i++)h.frame(i*1000/60);
  assert.ok(Math.abs(h.rail.scrollLeft-48)<1e-8);
  h.reduced(false);assert.ok(Math.abs(h.rail.scrollLeft-48)<1e-8);h.frame(100000);assert.ok(Math.abs(h.rail.scrollLeft-48)<1e-8);h.frame(100016);assert.ok(Math.abs(h.rail.scrollLeft-49.024)<1e-8);
  h.reduced(true);h.frame(200000);assert.ok(Math.abs(h.rail.scrollLeft-49.024)<1e-8);h.frame(200016);assert.ok(Math.abs(h.rail.scrollLeft-49.792)<1e-8);
  const wheel=h.dispatch('onWheel',{shiftKey:true,deltaX:0,deltaY:100});assert.equal(wheel.prevented,1);assert.ok(Math.abs(h.rail.scrollLeft-149.792)<1e-8);h.advance(1200);h.frame(201216);assert.ok(Math.abs(h.rail.scrollLeft-149.792)<1e-8);h.frame(201232);assert.ok(Math.abs(h.rail.scrollLeft-150.56)<1e-8);
 }finally{h.close();}
});

test('减少动态模式仍在悬停、键盘焦点和真实按住期间暂停',async()=>{
 const h=setup({}, {reduced:true});try{
  await h.ready;h.visible(true);h.frame(0);h.dispatch('onPointerenter');h.frame(5000);assert.equal(h.rail.scrollLeft,0);assert.equal(h.frames.size,0);h.dispatch('onPointerleave');assert.equal(h.frames.size,1);
  h.doc.activeElement={withinRail:true,matches:()=>true};h.dispatch('onFocusin');assert.equal(h.frames.size,0);h.doc.activeElement=null;h.dispatch('onFocusout');await vue.nextTick();assert.equal(h.frames.size,1);
  h.dispatch('onPointerdown');h.documentPointer('pointermove',{buttons:1,clientX:10,clientY:10});h.advance(5000);assert.equal(h.frames.size,0);h.documentPointer('pointermove',{buttons:0,clientX:10,clientY:10});h.advance(1200);h.frame(11200);h.frame(11216);assert.ok(Math.abs(h.rail.scrollLeft-.768)<1e-8);
 }finally{h.close();}
});

test('切后台、离屏或active关闭停止RAF，恢复的第一帧不补跑离开期间时间',async()=>{
 for(const gate of ['hidden','offscreen','active']){const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.frame(50);const before=h.rail.scrollLeft;if(gate==='hidden')h.hidden(true);else if(gate==='offscreen')h.visible(false);else{h.props.active=false;await vue.nextTick();}assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);h.frame(100000);assert.equal(h.rail.scrollLeft,before);if(gate==='hidden')h.hidden(false);else if(gate==='offscreen')h.visible(true);else{h.props.active=true;await vue.nextTick();}assert.equal(h.frames.size,1);h.frame(100000);assert.equal(h.rail.scrollLeft,before);h.frame(100016);assert.ok(Math.abs(h.rail.scrollLeft-before-1.024)<1e-8);}finally{h.close();}}
});

test('悬停和键盘可见焦点暂停，移出后续播；鼠标拖动主动focus不形成永久暂停',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.frame(50);const before=h.rail.scrollLeft;h.dispatch('onPointerenter');assert.equal(h.frames.size,0);h.frame(5000);assert.equal(h.rail.scrollLeft,before);h.dispatch('onPointerleave');assert.equal(h.frames.size,1);h.frame(5000);h.frame(5016);assert.ok(h.rail.scrollLeft>before);h.doc.activeElement={withinRail:true,matches:()=>true};h.dispatch('onFocusin');assert.equal(h.frames.size,0);h.doc.activeElement=null;h.dispatch('onFocusout');await vue.nextTick();assert.equal(h.frames.size,1);h.rail.focusVisible=true;startDrag(h);h.dispatch('onFocusin');h.dispatch('onPointerup');h.advance(1200);assert.equal(h.frames.size,1);}finally{h.close();}
});

test('原生touch在pointercancel后仍保持按住暂停，抬手和惯性滚动安静1200ms再续',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.dispatch('onPointerdown',{pointerType:'touch'});const start=h.dispatch('onTouchstartPassive',{touches:[{}]});assert.equal(start.prevented,0);h.dispatch('onPointercancel',{pointerType:'touch'});h.advance(5000);assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);h.dispatch('onTouchendPassive',{touches:[]});h.advance(1100);assert.equal(h.frames.size,0);h.rail.scrollLeft=180;h.dispatch('onScroll');h.advance(1199);assert.equal(h.frames.size,0);h.advance(1);assert.equal(h.frames.size,1);h.frame(7300);assert.equal(h.rail.scrollLeft,180);h.frame(7316);assert.ok(h.rail.scrollLeft>180);}finally{h.close();}
});

test('鼠标阈值前移出区域后在document抬手仍释放暂停，自动scroll不会重开quiet计时',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.dispatch('onPointerdown');h.dispatch('onPointerleave');h.documentPointer('pointerup');h.advance(1200);assert.equal(h.frames.size,1);h.frame(1200);for(let i=1;i<=120;i++){h.frame(1200+i*1000/60);h.dispatch('onScroll');}assert.equal(h.timers.size,1);assert.equal(h.frames.size,1);assert.ok(Math.abs(h.rail.scrollLeft-128)<1e-8);}finally{h.close();}
});

test('ResizeObserver重测子像素cycle，键盘End停在真实原卡组末尾',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.resize(1000.75);h.dispatch('onKeydown',{key:'End'});assert.equal(h.rail.scrollLeft,380.75);h.dispatch('onKeydown',{key:'ArrowRight'});assert.equal(h.rail.scrollLeft,380.75);h.dispatch('onKeydown',{key:'Home'});assert.equal(h.rail.scrollLeft,0);h.advance(1200);h.frame(1200);h.frame(1250);assert.ok(Math.abs(h.rail.scrollLeft-3.2)<1e-8);}finally{h.close();}
});

test('卸载清理RAF、quiet timer、观察器和所有全局监听，之后不会自动重建',async()=>{
 const h=setup();await h.ready;h.visible(true);h.dispatch('onWheel',{shiftKey:false,deltaX:0,deltaY:20});assert.equal(h.timers.size,1);h.close();assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);assert.equal(h.motionListeners.size,0);assert.ok([...h.docListeners.values()].every(listeners=>listeners.size===0));assert.ok([...h.windowListeners.values()].every(listeners=>listeners.size===0));assert.ok(h.intersections.every(observer=>observer.disconnected));assert.ok(h.resizes.every(observer=>observer.disconnected));h.advance(10000);h.frame(10000);h.props.active=false;h.props.active=true;await vue.nextTick();assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
});


test('视口刚相切的零比例不启动，注册正比例阈值确保继续进入时启动',async()=>{
 const h=setup();try{await h.ready;const observer=h.intersections.filter(item=>!item.disconnected).at(-1);assert.deepEqual(observer.options.threshold,[0,.01]);observer.fn([{isIntersecting:true,intersectionRatio:0}]);assert.equal(h.frames.size,0);observer.fn([{isIntersecting:true,intersectionRatio:.01}]);assert.equal(h.frames.size,1);}finally{h.close();}
});


test('阈值前移出或垂直意图后漏掉pointerup，无按键移动仍能释放残留暂停',async()=>{
 for(const abandon of ['leave','vertical']){const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.dispatch('onPointerdown');if(abandon==='leave')h.dispatch('onPointerleave');else h.dispatch('onPointermove',{clientX:403,clientY:230});h.dispatch('onPointermove',{buttons:0});h.advance(1199);assert.equal(h.frames.size,0);h.advance(1);assert.equal(h.frames.size,1);h.frame(1200);h.frame(1216);assert.ok(Math.abs(h.rail.scrollLeft-1.024)<1e-8);}finally{h.close();}}
});

test('document鼠标移动修正漏掉的leave和up，仍按住时不解除暂停',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.dispatch('onPointerenter');h.dispatch('onPointerdown');h.documentPointer('pointermove',{buttons:1,clientX:10,clientY:10});h.advance(5000);h.frame(5000);assert.equal(h.rail.scrollLeft,0);assert.equal(h.frames.size,0);h.documentPointer('pointermove',{buttons:0,clientX:10,clientY:10});h.advance(1199);assert.equal(h.frames.size,0);h.advance(1);assert.equal(h.frames.size,1);h.frame(6200);h.frame(6216);assert.ok(Math.abs(h.rail.scrollLeft-1.024)<1e-8);}finally{h.close();}
});

test('无按键移动只释放对应鼠标id，不抢先结束其他触控指针',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.dispatch('onPointerdown',{pointerId:1});h.dispatch('onPointerdown',{pointerId:2,pointerType:'touch'});h.dispatch('onPointerleave');h.documentPointer('pointermove',{pointerId:1,buttons:0,clientX:10,clientY:10});h.advance(5000);assert.equal(h.frames.size,0);h.documentPointer('pointerup',{pointerId:2,pointerType:'touch'});h.advance(1200);assert.equal(h.frames.size,1);}finally{h.close();}
});

test('窗口失焦清理丢失的按住和悬停，恢复时重新核对悬停与键盘焦点',async()=>{
 for(const pointerType of ['mouse','touch']){const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.dispatch('onPointerenter');h.dispatch('onPointerdown',{pointerType});if(pointerType==='touch')h.dispatch('onTouchstartPassive',{touches:[{}]});h.windowEvent('blur');h.windowEvent('focus');h.advance(1200);assert.equal(h.frames.size,1);h.rail.hovered=true;h.windowEvent('focus');assert.equal(h.frames.size,0);h.rail.hovered=false;h.documentPointer('pointermove',{buttons:0,clientX:10,clientY:10});assert.equal(h.frames.size,1);h.doc.activeElement={withinRail:true,matches:()=>true};h.dispatch('onFocusin');h.windowEvent('blur');h.windowEvent('focus');h.advance(5000);assert.equal(h.frames.size,0);h.doc.activeElement=null;h.dispatch('onFocusout');await vue.nextTick();assert.equal(h.frames.size,1);}finally{h.close();}}
});

test('页面隐藏清理漏事件，恢复可见时保留真实悬停和键盘焦点暂停',async()=>{
 const h=setup();try{await h.ready;h.visible(true);h.frame(0);h.dispatch('onPointerenter');h.dispatch('onPointerdown');h.hidden(true);h.hidden(false);h.advance(1200);assert.equal(h.frames.size,1);h.hidden(true);h.doc.activeElement={withinRail:true,matches:()=>true};h.hidden(false);assert.equal(h.frames.size,0);h.doc.activeElement=null;h.dispatch('onFocusout');await vue.nextTick();assert.equal(h.frames.size,1);h.hidden(true);h.rail.hovered=true;h.hidden(false);assert.equal(h.frames.size,0);}finally{h.close();}
});


test('没有RAF回调时32ms接续仍按64或48px/s持续推进',async()=>{
 for(const reduced of [false,true]){const h=setup({}, {reduced});try{
  await h.ready;h.visible(true);assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);h.runTimers(32);assert.equal(h.rail.scrollLeft,0);
  for(let i=1;i<=32;i++){h.runTimers(32);assert.ok(Math.abs(h.rail.scrollLeft-(reduced?48:64)*i*.032)<1e-8);assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);}
 }finally{h.close();}}
});

test('RAF恢复后取消接续timer，迟到的旧回调不能重复推进或重建循环',async()=>{
 const h=setup();try{
  await h.ready;h.visible(true);const oldRaf=[...h.frames.values()][0];h.runTimers(32);h.runTimers(32);assert.ok(Math.abs(h.rail.scrollLeft-2.048)<1e-8);
  const oldTimer=[...h.timers.values()][0].fn;oldRaf(64);assert.ok(Math.abs(h.rail.scrollLeft-2.048)<1e-8);assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);
  h.frame(80);assert.ok(Math.abs(h.rail.scrollLeft-3.072)<1e-8);oldTimer();assert.ok(Math.abs(h.rail.scrollLeft-3.072)<1e-8);h.runTimers(16);assert.ok(Math.abs(h.rail.scrollLeft-3.072)<1e-8);
  h.frame(96);assert.ok(Math.abs(h.rail.scrollLeft-4.096)<1e-8);h.frame(90,100);assert.ok(Math.abs(h.rail.scrollLeft-4.096)<1e-8);h.frame(112);assert.ok(Math.abs(h.rail.scrollLeft-5.12)<1e-8);assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);
 }finally{h.close();}
});

test('迟到的接续timer仍将单次位移限制到64ms',async()=>{
 for(const reduced of [false,true]){const h=setup({}, {reduced});try{await h.ready;h.visible(true);h.frame(0);h.advance(100000);assert.ok(Math.abs(h.rail.scrollLeft-(reduced?48:64)*.064)<1e-8);assert.equal(h.frames.size,1);assert.equal(h.timers.size,1);}finally{h.close();}}
});

test('悬停、隐藏、离屏、按住、键盘焦点及卸载同时取消RAF和接续timer',async()=>{
 for(const gate of ['hover','hidden','offscreen','pointer','keyboard','active','unmount']){const h=setup();try{
  await h.ready;h.visible(true);const staleRaf=[...h.frames.values()][0],staleTimer=[...h.timers.values()][0].fn;
  if(gate==='hover')h.dispatch('onPointerenter');else if(gate==='hidden')h.hidden(true);else if(gate==='offscreen')h.visible(false);else if(gate==='pointer')h.dispatch('onPointerdown');else if(gate==='keyboard'){h.doc.activeElement={withinRail:true,matches:()=>true};h.dispatch('onFocusin');}else if(gate==='active'){h.props.active=false;await vue.nextTick();}else h.close();
  assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);h.runTimers(5000);staleRaf(5000);staleTimer();assert.equal(h.rail.scrollLeft,0);assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
 }finally{h.close();}}
});

test('精选计时后移到下一张，悬停暂停，无翻页按钮，键盘可跨越首尾',async()=>{
 const h=setup({impact:true});
 try{
  await h.ready;h.visible(true);h.frame(0);
  const first=h.rail.scrollLeft;
  for(let i=1;i<=50;i++)h.frame(i*16);
  assert.notEqual(h.rail.scrollLeft,first);
  h.dispatch('onPointerenter');
  const paused=h.rail.scrollLeft;
  h.frame(1100);assert.equal(h.rail.scrollLeft,paused);
  h.dispatch('onPointerleave');h.frame(1200);
  for(let i=1;i<=248;i++)h.frame(1200+i*16);
  assert.equal(find(h.view(),'impact-prev'),undefined);
  assert.equal(find(h.view(),'impact-next'),undefined);
  const counter=()=>find(h.view(),'impact-index').children;
  assert.equal(counter(),'2');
  h.dispatch('onKeydown',{key:'ArrowLeft'});
  assert.equal(counter(),'1');
  h.dispatch('onKeydown',{key:'ArrowLeft'});
  assert.equal(counter(),'3');
  h.dispatch('onKeydown',{key:'ArrowRight'});
  assert.equal(counter(),'1');
 }finally{h.close();}
});

test('减少动态效果时精选保持缓慢移动，鼠标悬停仍能停止',async()=>{
 const h=setup({impact:true},{reduced:true});
 try{
  await h.ready;h.visible(true);h.frame(0);
  const start=h.rail.scrollLeft;
  for(let i=1;i<=50;i++)h.frame(i*16);
  const drift=h.rail.scrollLeft-start;
  assert.ok(drift>0&&drift<15);
  h.dispatch('onPointerenter');h.frame(1100);
  assert.equal(h.rail.scrollLeft,start+drift);
 }finally{h.close();}
});
