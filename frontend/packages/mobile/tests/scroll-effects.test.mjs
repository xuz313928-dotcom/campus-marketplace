import test from 'node:test';
import assert from 'node:assert/strict';
import {createScrollEffects} from '../src/lib/scroll-effects.mjs';
function setup(supported=true,reduced=false){
 const observers=[];
 class Observer{constructor(callback,options){this.callback=callback;this.options=options;this.targets=new Set();this.disconnected=false;observers.push(this);}observe(el){this.targets.add(el);}unobserve(el){this.targets.delete(el);}disconnect(){this.disconnected=true;this.targets.clear();}enter(...targets){this.callback(targets.map(target=>({target,isIntersecting:true,intersectionRatio:1,boundingClientRect:target.getBoundingClientRect()})));}}
 const env={innerHeight:800,matchMedia:()=>({matches:reduced}),IntersectionObserver:supported?Observer:undefined};
 return {effects:createScrollEffects(env),observers};
}
function element(top=1000,left=0){const attrs=new Map(),listeners=new Map(),styles=new Map();return {attrs,listeners,styles,tagName:'IMG',getBoundingClientRect:()=>({top,bottom:top+240,left}),setAttribute:(key,value)=>attrs.set(key,String(value)),getAttribute:key=>attrs.get(key),removeAttribute:key=>attrs.delete(key),style:{setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)},addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:key=>listeners.delete(key),fire(type,extra={}){listeners.get(type)?.({type,target:this,...extra});}};}
test('首屏立即可见，屏外内容进入视野后呈现并停止观察',()=>{const h=setup(),hero=element(100),below=element();h.effects.reveal(hero,'hero');assert.equal(hero.attrs.get('data-scroll-state'),'shown');assert.equal(h.observers.length,0);h.effects.reveal(below,'below');assert.equal(below.attrs.get('data-scroll-state'),'pending');h.observers[0].enter(below);assert.equal(below.attrs.get('data-scroll-state'),'entering');assert.equal(h.observers[0].targets.size,0);below.fire('transitionend',{propertyName:'opacity'});assert.equal(below.attrs.get('data-scroll-state'),'shown');});
test('同一内容换筛选后重新挂载不重播',()=>{const h=setup(),first=element();h.effects.reveal(first,'goods:1');h.observers[0].enter(first);h.effects.removeReveal(first);const restored=element();h.effects.reveal(restored,'goods:1');assert.equal(restored.attrs.get('data-scroll-state'),'shown');});
test('同排卡片按左右顺序错峰60毫秒，下一排重新开始',()=>{const h=setup(),cards=[element(1000,200),element(1000,0),element(1300,0)];cards.forEach((el,n)=>h.effects.reveal(el,{key:'card:'+n,stagger:true}));h.observers[0].enter(...cards);assert.equal(cards[1].styles.get('--scroll-reveal-delay'),'0ms');assert.equal(cards[0].styles.get('--scroll-reveal-delay'),'60ms');assert.equal(cards[2].styles.get('--scroll-reveal-delay'),'0ms');});
test('键盘焦点立即显现，不等待位移或错峰',()=>{const h=setup(),link=element();h.effects.reveal(link,'link');link.fire('focusin');assert.equal(link.attrs.get('data-scroll-state'),'shown');assert.equal(h.observers[0].targets.size,0);});
test('卸载清理观察与事件，已排队回调不会重新隐藏内容',()=>{const h=setup(),section=element();h.effects.reveal(section,'section');h.effects.removeReveal(section);assert.equal(section.listeners.size,0);assert.equal(h.observers[0].targets.size,0);h.observers[0].enter(section);assert.equal(section.attrs.has('data-scroll-state'),false);});
test('屏外媒体不请求，距屏幕360像素内才设置真实地址',()=>{const h=setup(),near=element(900),far=element(2000);h.effects.media(near,'/near.webp');assert.equal(near.attrs.get('src'),'/near.webp');h.effects.media(far,'/far.webp');assert.equal(far.attrs.has('src'),false);assert.equal(h.observers[0].options.rootMargin,'360px 0px');h.observers[0].enter(far);assert.equal(far.attrs.get('src'),'/far.webp');});
test('延迟媒体配置更新使用最新地址，卸载后不发请求',()=>{const h=setup(),image=element(2000);h.effects.media(image,'/old.webp');h.effects.media(image,'/new.webp');h.observers[0].enter(image);assert.equal(image.attrs.get('src'),'/new.webp');const removed=element(3000);h.effects.media(removed,'/removed.webp');h.effects.removeMedia(removed);h.observers.at(-1).enter(removed);assert.equal(removed.attrs.has('src'),false);});
test('不支持观察器时内容和图片直接显示',()=>{const h=setup(false),section=element(),image=element();h.effects.reveal(section,'fallback');h.effects.media(image,'/photo.webp');assert.equal(section.attrs.get('data-scroll-state'),'shown');assert.equal(image.attrs.get('src'),'/photo.webp');});

test('配置尚未就绪时不隐藏内容，就绪后按最终布局决定呈现',()=>{const h=setup(),section=element(1400);h.effects.reveal(section,false);assert.equal(section.attrs.size,0);h.effects.reveal(section,'ready');assert.equal(section.attrs.get('data-scroll-state'),'pending');});

test('尚无尺寸的媒体和区块交给观察器，不能当作首屏提前请求',()=>{const h=setup(),image=element(0),section=element(0);image.getBoundingClientRect=section.getBoundingClientRect=()=>({top:0,bottom:0,left:0});h.effects.media(image,'/later.webp');h.effects.reveal(section,'measuring');assert.equal(image.attrs.has('src'),false);assert.equal(section.attrs.get('data-scroll-state'),'pending');h.observers[0].enter(image);assert.equal(image.attrs.has('src'),false);});


test('只露出一条边时不提前完成渐显',()=>{
 const h=setup(),card=element();h.effects.reveal(card,{key:'edge',stagger:true});
 const observer=h.observers[0];
 observer.callback([{target:card,isIntersecting:true,intersectionRatio:0.02,boundingClientRect:card.getBoundingClientRect()}]);
 assert.equal(card.attrs.get('data-scroll-state'),'pending');
 observer.enter(card);assert.equal(card.attrs.get('data-scroll-state'),'entering');
});

test('减少动态效果偏好保留进入视口的渐显触发，位移和时长由媒体查询处理',()=>{
 const h=setup(true,true),card=element();h.effects.reveal(card,{key:'reduced',stagger:true});
 assert.equal(card.attrs.get('data-scroll-state'),'pending');h.observers[0].enter(card);assert.equal(card.attrs.get('data-scroll-state'),'entering');
});

test('屏内零尺寸的首次回调直接显示，避免尺寸恢复后没有阈值变化而永久透明',()=>{
 const h=setup(),card=element();h.effects.reveal(card,'zero-size');
 h.observers[0].callback([{target:card,isIntersecting:true,intersectionRatio:1,boundingClientRect:{top:0,bottom:0,left:0}}]);
 assert.equal(card.attrs.get('data-scroll-state'),'shown');assert.equal(h.observers[0].targets.size,0);
});


test('首页内容完全离屏后重新渐显，部分移出不隐藏',()=>{
 const h=setup(),card=element();h.effects.reveal(card,{key:'home',replay:true});
 const observer=h.observers[0];observer.enter(card);card.fire('transitionend',{propertyName:'opacity'});
 assert.equal(card.attrs.get('data-scroll-state'),'shown');assert.equal(observer.targets.size,1);
 observer.callback([{target:card,isIntersecting:true,intersectionRatio:0.02,boundingClientRect:card.getBoundingClientRect()}]);
 assert.equal(card.attrs.get('data-scroll-state'),'shown');
 observer.callback([{target:card,isIntersecting:false,intersectionRatio:0,boundingClientRect:{top:900,bottom:1140,left:0}}]);
 assert.equal(card.attrs.get('data-scroll-state'),'pending');
 card.fire('transitionend',{propertyName:'opacity'});assert.equal(card.attrs.get('data-scroll-state'),'pending');
 observer.enter(card);assert.equal(card.attrs.get('data-scroll-state'),'entering');
 card.fire('transitionend',{propertyName:'opacity'});card.fire('pointerdown');assert.equal(card.attrs.get('data-scroll-state'),'shown');
 h.effects.removeReveal(card);assert.equal(observer.targets.size,0);assert.equal(card.listeners.size,0);
 const back=element();h.effects.reveal(back,{key:'home',replay:true});assert.equal(back.attrs.get('data-scroll-state'),'pending');
});

test('首屏首页内容保留观察，完全离屏后仍可重播和被键盘立即唤醒',()=>{
 const h=setup(),hero=element(100);h.effects.reveal(hero,{key:'first',replay:true});
 assert.equal(hero.attrs.get('data-scroll-state'),'shown');const observer=h.observers[0];
 observer.callback([{target:hero,isIntersecting:false,intersectionRatio:0,boundingClientRect:{top:-400,bottom:-160,left:0}}]);
 assert.equal(hero.attrs.get('data-scroll-state'),'pending');hero.fire('focusin');assert.equal(hero.attrs.get('data-scroll-state'),'shown');
});


test('零时长的旧过渡结束事件不能提前结束正在播放的渐显',()=>{
 const h=setup(),card=element();h.effects.reveal(card,{key:'transition',replay:true});h.observers[0].enter(card);
 card.fire('transitionend',{propertyName:'opacity',elapsedTime:0});assert.equal(card.attrs.get('data-scroll-state'),'entering');
 card.fire('transitionend',{propertyName:'opacity',elapsedTime:0.48});assert.equal(card.attrs.get('data-scroll-state'),'shown');
});

test('图片遮罩只在自身clip-path完成后结束，焦点可立即跳过',()=>{const h=setup(),image=element();h.effects.reveal(image,{key:'image',kind:'image'});h.observers[0].enter(image);assert.equal(image.attrs.get('data-scroll-reveal'),'image');image.fire('transitionend',{propertyName:'opacity',elapsedTime:1});assert.equal(image.attrs.get('data-scroll-state'),'entering');image.fire('transitionend',{propertyName:'clip-path',elapsedTime:2});assert.equal(image.attrs.get('data-scroll-state'),'shown');});
test('首屏图片的两帧入场在卸载时取消，不在离页后重新触发',()=>{const frames=new Map();let n=0;const env={innerHeight:800,IntersectionObserver:class{observe(){}unobserve(){}disconnect(){}},requestAnimationFrame:fn=>{frames.set(++n,fn);return n;},cancelAnimationFrame:id=>frames.delete(id)};const effects=createScrollEffects(env),image=element(100);effects.reveal(image,{key:'intro',kind:'image',intro:true});assert.equal(image.attrs.get('data-scroll-state'),'pending');assert.equal(frames.size,1);effects.removeReveal(image);assert.equal(frames.size,0);assert.equal(image.attrs.has('data-scroll-state'),false);});

test('斜切图片等待自身遮罩结束，交互可立即恢复，不被子图缩放事件打断',()=>{const h=setup(),image=element();h.effects.reveal(image,{key:'diagonal',kind:'wipe'});h.observers[0].enter(image);assert.equal(image.attrs.get('data-scroll-reveal'),'wipe');image.fire('transitionend',{propertyName:'scale',elapsedTime:1});assert.equal(image.attrs.get('data-scroll-state'),'entering');image.fire('transitionend',{propertyName:'clip-path',elapsedTime:1});assert.equal(image.attrs.get('data-scroll-state'),'shown');h.effects.removeReveal(image);assert.equal(image.listeners.size,0);});

test('图片以未裁切的外框进入观察，内层遮罩结束事件才释放状态',()=>{const h=setup(),image=element(),surface={};image.querySelector=()=>surface;h.effects.reveal(image,{key:'surface-wipe',kind:'wipe'});assert.equal(h.observers[0].targets.has(image),true);h.observers[0].enter(image);image.fire('transitionend',{target:image,propertyName:'clip-path',elapsedTime:1.3});assert.equal(image.attrs.get('data-scroll-state'),'entering');image.fire('transitionend',{target:surface,propertyName:'clip-path',elapsedTime:1.3});assert.equal(image.attrs.get('data-scroll-state'),'shown');});

test('完整主图的内层遮罩结束才释放，焦点可跳过且卸载清理监听',()=>{const h=setup(),image=element(),surface={};image.querySelector=()=>surface;h.effects.reveal(image,{key:'goods-photo',kind:'image'});h.observers[0].enter(image);image.fire('transitionend',{target:image,propertyName:'clip-path',elapsedTime:2});assert.equal(image.attrs.get('data-scroll-state'),'entering');image.fire('transitionend',{target:surface,propertyName:'scale',elapsedTime:2});assert.equal(image.attrs.get('data-scroll-state'),'entering');image.fire('transitionend',{target:surface,propertyName:'clip-path',elapsedTime:2});assert.equal(image.attrs.get('data-scroll-state'),'shown');h.effects.removeReveal(image);assert.equal(image.listeners.size,0);const next=element();next.querySelector=()=>surface;h.effects.reveal(next,{key:'next-photo',kind:'image'});next.fire('focusin');assert.equal(next.attrs.get('data-scroll-state'),'shown');h.effects.removeReveal(next);assert.equal(next.listeners.size,0);});

test('圆形入口滚入接近一半再展开，完全离开后可重播',()=>{
 const h=setup(),nav=element(950);
 h.effects.reveal(nav,{key:'wheel',kind:'diagram',replay:true});
 const observer=h.observers[0];
 const show=ratio=>observer.callback([{target:nav,isIntersecting:ratio>0,intersectionRatio:ratio,boundingClientRect:{top:800-400*ratio,bottom:1200-400*ratio,left:0}}]);
 assert.ok(observer.options.threshold.includes(.45));
 for(let i=0;i<2;i++){
  show(.2);assert.equal(nav.attrs.get('data-scroll-state'),'pending');
  show(.46);assert.equal(nav.attrs.get('data-scroll-state'),'entering');
  show(0);
 }
});

test('横屏高度不足时分类入口仍可显示',()=>{
 const h=setup(),nav=element(950);
 h.effects.reveal(nav,{key:'wheel',kind:'diagram',replay:true});
 h.observers[0].callback([{target:nav,isIntersecting:true,intersectionRatio:.32,boundingClientRect:{top:0,bottom:2500,left:0}}]);
 assert.equal(nav.attrs.get('data-scroll-state'),'entering');
});
