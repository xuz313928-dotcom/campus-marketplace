import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneProgress,installEditorialMotion} from '../src/web/editorial-motion.mjs';
test('图片视差在进入和离开视口时连续，范围始终有界',()=>{
 assert.equal(sceneProgress(800,400,800),0);assert.equal(sceneProgress(-400,400,800),1);
 assert.equal(sceneProgress(200,400,800),.5);assert.equal(sceneProgress(2000,400,800),0);
});
test('滚动合并到一帧，减少动态效果时立即复位，卸载取消监听',()=>{
 const listeners=new Map(),styles=new Map(),dataset={},frames=new Map();let serial=0,observer;
 const scene={getBoundingClientRect:()=>({top:200,bottom:600,height:400}),style:{setProperty:(k,v)=>styles.set(k,v)}};
 const hero={getBoundingClientRect:()=>({top:-400,height:800}),style:scene.style};
 const media={matches:false,addEventListener:(e,fn)=>listeners.set('motion',fn),removeEventListener:()=>listeners.delete('motion')};
 const env={scrollY:400,innerHeight:800,document:{documentElement:{dataset},querySelector:()=>hero,querySelectorAll:()=>[scene],getElementById:()=>({})},
 matchMedia:()=>media,requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),
 addEventListener:(e,fn)=>listeners.set(e,fn),removeEventListener:e=>listeners.delete(e),
 MutationObserver:class{constructor(fn){observer=this;this.fn=fn;}observe(){}disconnect(){this.disconnected=true;}}};
 const flush=()=>{const queued=[...frames.values()];frames.clear();queued.forEach(fn=>fn());};
 const stop=installEditorialMotion(env);listeners.get('scroll')();listeners.get('scroll')();assert.equal(frames.size,1);flush();
 assert.equal(dataset.webScrolled,'true');assert.equal(styles.get('--hero-inset'),'2.5%');assert.equal(styles.get('--editorial-shift'),'0px');
 media.matches=true;listeners.get('motion')();flush();assert.equal(styles.get('--hero-inset'),'0%');
 listeners.get('resize')();stop();assert.equal(frames.size,0);assert.equal(listeners.size,0);assert.equal(observer.disconnected,true);
});
