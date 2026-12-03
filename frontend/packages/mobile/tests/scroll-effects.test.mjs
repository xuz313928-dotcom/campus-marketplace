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

test('减少动态效果偏好直接显示屏外内容，不等待滚动和动画',()=>{
 const h=setup(true,true),card=element();h.effects.reveal(card,{key:'reduced',stagger:true});
 assert.equal(card.attrs.get('data-scroll-state'),'shown');assert.equal(h.observers.length,0);
});

test('屏内零尺寸的首次回调直接显示，避免尺寸恢复后没有阈值变化而永久透明',()=>{
 const h=setup(),card=element();h.effects.reveal(card,'zero-size');
 h.observers[0].callback([{target:card,isIntersecting:true,intersectionRatio:1,boundingClientRect:{top:0,bottom:0,left:0}}]);
 assert.equal(card.attrs.get('data-scroll-state'),'shown');assert.equal(h.observers[0].targets.size,0);
});
