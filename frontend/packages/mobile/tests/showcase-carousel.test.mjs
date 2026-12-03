import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import {parse,compileScript} from 'vue/compiler-sfc';
import {campaignTarget} from '../src/lib/campaign.mjs';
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
function setup(extra={}){
 const scope=vue.effectScope(),hooks={},events=[],cache=[],props=vue.reactive({slides:slides(),active:true,fallback:'/api/site/assets/fallback.png',...extra});
 const component=new Function('vue','media','campaignTarget','pages','vScrollReveal','vLazySource',compiled)(
  {...vue,withDirectives:node=>node,onBeforeUnmount:fn=>hooks.unmount=fn},value=>'/resolved'+value,campaignTarget,pages,{},{});
 const render=scope.run(()=>component.setup(props,{expose(){},emit:(name,slide)=>events.push({name,slide})}));
 const captures=new Set(),captureCalls=[],releaseCalls=[],focusCalls=[];
 let left=0,closed=false;
 // The browser owns clamping and native scroll position; JS must move it continuously.
 const rail={clientWidth:600,scrollWidth:2400,clientHeight:380,getBoundingClientRect:()=>({top:100,bottom:500,height:400}),
  get scrollLeft(){return left;},set scrollLeft(value){left=Math.max(0,Math.min(Math.max(0,this.scrollWidth-this.clientWidth),Number(value)||0));},
  setPointerCapture(id){captures.add(id);captureCalls.push(id);},hasPointerCapture:id=>captures.has(id),
  releasePointerCapture(id){captures.delete(id);releaseCalls.push(id);},focus:options=>focusCalls.push(options)};
 const view=()=>render(props,cache),initial=find(view(),'showcase-rail');
 if(initial)initial.ref.r.value=rail;
 const railNode=()=>find(view(),'showcase-rail');
 function dispatch(name,input={}){const e=event(input);railNode()?.props[name]?.(e);return e;}
 function click(index=0,input={},link){const e=event(input);railNode()?.props.onClickCapture(e);if(!e.cancelBubble)(link||findAll(view(),'showcase-card-link')[index])?.props.onClick(e);return e;}
 return {props,events,rail,captures,captureCalls,releaseCalls,focusCalls,view,railNode,dispatch,click,
  dragging:()=>classes(railNode()).includes('is-dragging'),close(){if(closed)return;closed=true;hooks.unmount();scope.stop();}};
}
function startDrag(h,{from=400,to=350,id=1}={}){h.dispatch('onPointerdown',{pointerId:id,clientX:from});return h.dispatch('onPointermove',{pointerId:id,clientX:to});}

test('同时提供全部真实专题，合法链接沿用已注册业务页，空列表无空浏览器区域',()=>{
 const h=setup();try{const cards=findAll(h.view(),'showcase-card'),links=findAll(h.view(),'showcase-card-link');assert.equal(cards.length,3);assert.equal(links.length,3);assert.deepEqual(links.map(link=>link.props.href),h.props.slides.map(slide=>'#'+campaignTarget(slide.linkUrl,pages.pages)));assert.equal(h.railNode().props.tabindex,'0');assert.equal(h.railNode().props.role,'group');assert.ok(cards.every(card=>!card.props.hidden));}finally{h.close();}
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
 const h=setup();try{h.rail.scrollLeft=300;assert.equal(h.dispatch('onKeydown',{key:'ArrowRight'}).prevented,1);assert.equal(h.rail.scrollLeft,420);h.dispatch('onKeydown',{key:'ArrowLeft'});assert.equal(h.rail.scrollLeft,300);h.dispatch('onKeydown',{key:'End'});assert.equal(h.rail.scrollLeft,1800);h.dispatch('onKeydown',{key:'ArrowRight'});assert.equal(h.rail.scrollLeft,1800);h.dispatch('onKeydown',{key:'Home'});assert.equal(h.rail.scrollLeft,0);h.dispatch('onKeydown',{key:'ArrowLeft'});assert.equal(h.rail.scrollLeft,0);for(const input of [{key:'PageDown'},{key:'ArrowDown'},{key:'Enter'},{key:'ArrowRight',altKey:true},{key:'Home',ctrlKey:true},{key:'End',metaKey:true}]){const e=h.dispatch('onKeydown',input);assert.equal(e.prevented,0);assert.equal(h.rail.scrollLeft,0);}}finally{h.close();}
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
