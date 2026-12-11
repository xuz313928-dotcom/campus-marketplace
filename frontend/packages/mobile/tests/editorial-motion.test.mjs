import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneProgress,heroFrameProgress,footerFrame,storyFrame,installEditorialMotion} from '../src/web/editorial-motion.mjs';
test('图片视差在进入和离开视口时连续，范围始终有界',()=>{
 assert.equal(sceneProgress(800,400,800),0);assert.equal(sceneProgress(-400,400,800),1);
 assert.equal(sceneProgress(200,400,800),.5);assert.equal(sceneProgress(2000,400,800),0);
});
test('滚动合并到一帧，减少动态效果时立即复位，卸载取消监听',()=>{
 const listeners=new Map(),styles=new Map(),dataset={},frames=new Map();let serial=0,observer;
 const scene={getBoundingClientRect:()=>({top:200,bottom:600,height:400}),style:{setProperty:(k,v)=>styles.set(k,v)}};
 const hero={getBoundingClientRect:()=>({top:-400,height:800}),style:scene.style};
 const media={matches:false,addEventListener:(e,fn)=>listeners.set('motion',fn),removeEventListener:()=>listeners.delete('motion')};
 const env={scrollY:400,innerHeight:800,document:{documentElement:{dataset},querySelector:selector=>selector==='.editorial-hero-frame .dept-hero'?hero:null,querySelectorAll:selector=>selector==='.editorial-stories'?[]:[scene],getElementById:()=>({})},
 matchMedia:()=>media,requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),
 addEventListener:(e,fn)=>listeners.set(e,fn),removeEventListener:e=>listeners.delete(e),
 MutationObserver:class{constructor(fn){observer=this;this.fn=fn;}observe(){}disconnect(){this.disconnected=true;}}};
 const flush=()=>{const queued=[...frames.values()];frames.clear();queued.forEach(fn=>fn());};
 const stop=installEditorialMotion(env);listeners.get('scroll')();listeners.get('scroll')();assert.equal(frames.size,1);flush();
 assert.equal(dataset.webScrolled,'true');assert.ok(Math.abs(parseFloat(styles.get('--hero-inset'))-40/9)<1e-8);assert.ok(Math.abs(parseFloat(styles.get('--hero-bottom-inset'))-52/9)<1e-8);assert.equal(styles.get('--editorial-shift'),'0px');
 media.matches=true;listeners.get('motion')();flush();assert.equal(styles.get('--hero-inset'),'0%');
 listeners.get('resize')();stop();assert.equal(frames.size,0);assert.equal(listeners.size,0);assert.equal(observer.disconnected,true);
});

test('首屏在10%滚动后收边，左右10%与底部13%的进度有界',()=>{assert.equal(heroFrameProgress(0,900),0);assert.equal(heroFrameProgress(-90,900),0);assert.equal(heroFrameProgress(-900,900),1);assert.equal(heroFrameProgress(-1800,900),1);});
test('专题叠图连续覆盖前一张，图像从1.8倍回到原尺寸',()=>{assert.deepEqual(storyFrame(1,0,2),{y:100,scale:1.8});assert.deepEqual(storyFrame(1,.5,2),{y:50,scale:1.4});assert.deepEqual(storyFrame(1,1,2),{y:0,scale:1});assert.deepEqual(storyFrame(0,1,2),{y:-25,scale:1});});
test('专题减少动态效果和销毁时恢复所有链接，离场不残留inert',()=>{
 const listeners=new Map(),frames=[];const motion={matches:false,addEventListener:(k,v)=>listeners.set('motion',v),removeEventListener:()=>listeners.delete('motion')};
 const panels=[0,1].map(()=>({inert:false,values:new Map(),style:{setProperty(k,v){this.values.set(k,v);},removeProperty(k){this.values.delete(k);},values:new Map()}}));
 const stage={getBoundingClientRect:()=>({height:600})};const scene={dataset:{},getBoundingClientRect:()=>({top:0,height:1400}),querySelector:()=>stage,querySelectorAll:()=>panels};
 const env={scrollY:0,innerHeight:800,document:{documentElement:{dataset:{}},getElementById:()=>({}),querySelector:()=>null,querySelectorAll:s=>s==='.editorial-stories'?[scene]:[]},matchMedia:()=>motion,getComputedStyle:()=>({getPropertyValue:()=> '130px'}),requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},cancelAnimationFrame(){},addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),MutationObserver:class{observe(){}disconnect(){}}};
 const run=()=>{while(frames.length)frames.shift()();};const stop=installEditorialMotion(env);run();assert.equal(scene.dataset.scene,'stack');assert.equal(panels[1].inert,true);motion.matches=true;listeners.get('motion')();run();assert.equal(scene.dataset.scene,undefined);assert.ok(panels.every(p=>!p.inert));assert.equal(panels[1].style.values.size,0);motion.matches=false;listeners.get('motion')();run();stop();assert.ok(panels.every(p=>!p.inert));assert.equal(listeners.size,0);
});

 test('照片页脚从入场负40%到落地1%，快速反向滚动仍保持有界',()=>{assert.equal(footerFrame(800,1000,800),-40);assert.equal(footerFrame(300,1000,800),-19.5);assert.equal(footerFrame(-200,1000,800),1);assert.equal(footerFrame(-3000,1000,800),1);assert.equal(footerFrame(3000,1000,800),-40);});
 test('页脚模式随滚动恢复，减少动态效果和卸载清除照片位移',()=>{
  const listeners=new Map(),frames=[],values=new Map(),dataset={};let top=1000;
  const footer={getBoundingClientRect:()=>({top,bottom:top+600,height:600}),style:{setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)}};
  const motion={matches:false,addEventListener:(k,v)=>listeners.set('motion',v),removeEventListener:()=>listeners.delete('motion')};
  const env={scrollY:0,innerHeight:800,document:{documentElement:{dataset},getElementById:()=>({}),querySelector:s=>s==='.web-footer[data-photo-footer]'?footer:null,querySelectorAll:()=>[]},matchMedia:()=>motion,getComputedStyle:()=>({getPropertyValue:()=> '130px'}),requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},cancelAnimationFrame(){},addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),MutationObserver:class{observe(){}disconnect(){}}};
  const run=()=>{while(frames.length)frames.shift()();};const stop=installEditorialMotion(env);run();assert.equal(dataset.webFooter,'false');top=200;listeners.get('scroll')();run();assert.equal(dataset.webFooter,'true');top=100;listeners.get('scroll')();run();assert.equal(dataset.webFooter,'true');motion.matches=true;listeners.get('motion')();run();assert.equal(values.get('--footer-shift'),'1%');top=1000;listeners.get('scroll')();run();assert.equal(dataset.webFooter,'false');stop();assert.equal(dataset.webFooter,undefined);assert.equal(values.size,0);
 });
