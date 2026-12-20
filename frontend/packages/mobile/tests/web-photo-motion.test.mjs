import {revealAccountList} from '../src/lib/account-list.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readPhotoSetting,photosEnabled,photoFrame,createPhotoMotion} from '../src/web/photo-motion.mjs';

const frame=(kind,top,narrow=false)=>photoFrame(kind,top,400,800,narrow,300);
test('cover opens to the viewport and returns to its original frame on backscroll',()=>{
 const cover=y=>photoFrame('cover',300-y,600,800,false,y);
 assert.equal(cover(0).zoom,1);
 assert.ok(cover(150).zoom>1);
 assert.ok(cover(300).zoom<cover(650).zoom);
 assert.equal(cover(300).width,16/15);
 assert.equal(cover(650).width,1);
 assert.ok(cover(430).width<cover(300).width);
 assert.equal(cover(0).width,1);
});
test('Business photos cross the viewport in opposite directions to the background',()=>{
 for(const narrow of [true,false]){
  const range=narrow?40:60;
  assert.equal(frame('print',800,narrow).shift,range);
  assert.equal(frame('print',200,narrow).shift,0);
  assert.equal(frame('print',-400,narrow).shift,-range);
 }
 assert.equal(frame('strip',600).shift,10);
 assert.equal(frame('strip',160).shift,-33);
 assert.ok(Math.abs(frame('strip',380).shift+11.5)<1e-6);
});
test('editorial zoom and dual frame scale follow the reference entry ranges',()=>{
 assert.equal(frame('panel',800).zoom,1.8);
 assert.equal(frame('panel',500).zoom,1.4);
 assert.equal(frame('panel',200).zoom,1);
 assert.equal(frame('feature',800).width,.8);
 assert.equal(frame('feature',400).width,1);
 assert.equal(frame('feature',400).zoom,1.07);
 assert.equal(photoFrame('feature',400,650,800,true,0).width,1);
});
test('product photos show the whole item while centered, enlarge on exit and reverse',()=>{
 assert.ok(frame('card',795).zoom>frame('card',650).zoom);
 assert.equal(frame('card',200).zoom,1);
 assert.equal(frame('gallery',100).zoom,1);
 assert.ok(frame('gallery',-200).zoom>1);
 assert.equal(frame('gallery',100).zoom,1);
});
test('reduced motion, dynamic route replacement and disposal release inline styles',()=>{
 const values=new Map();
 let nodes=[{matches:s=>s==='.market-window',getBoundingClientRect:()=>({top:0,height:400}),
  style:{setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)}}];
 const motion=createPhotoMotion({innerHeight:800,innerWidth:1200,scrollY:300,document:{querySelectorAll:()=>nodes}},()=>{});
 motion.render(false);
 assert.ok(+values.get('--photo-zoom')>1);
 motion.render(true);
 assert.equal(values.size,0);
 motion.render(false);
 assert.ok(values.size>0);
 nodes=[];motion.refresh();motion.render(false);
 assert.equal(values.size,0);
 motion.dispose();
});
test('offscreen lists are skipped and a late observer entry cannot revive a removed photo',()=>{
 let notify, count=0, disconnected=false;
 const node={matches:s=>s.includes('.goods-photo-wrap'),style:{setProperty(){},removeProperty(){}},
   getBoundingClientRect(){count++;return {top:600,height:300};}};
 let nodes=[node];
 const motion=createPhotoMotion({
   innerHeight:800,innerWidth:390,scrollY:0,document:{querySelectorAll:()=>nodes},
   IntersectionObserver:class{
     constructor(callback){notify=callback;}
     observe(){} unobserve(){} disconnect(){disconnected=true;}
   }
 },()=>{});
 motion.render(false);
 assert.equal(count,0);
 notify([{target:node,isIntersecting:true}]);motion.render(false);
 assert.equal(count,1);
 nodes=[];motion.refresh();motion.render(false);
 notify([{target:node,isIntersecting:true}]);motion.render(false);
 assert.equal(count,1);
 motion.dispose();assert.ok(disconnected);
});

test('first visit enables scroll without a preference, and explicit off survives reload',()=>{
 assert.equal(photosEnabled(null),true);
 assert.equal(photosEnabled(undefined),true);
 assert.equal(photosEnabled('on'),true);
 assert.equal(photosEnabled('off'),false);
});
test('community cover holds at one third while the feed covers it and reverses cleanly',()=>{
 const banner=top=>photoFrame('banner',top,600,900,false,0);
 assert.equal(banner(-300).pin,0);
 assert.equal(banner(-450).pin,150);
 assert.ok(Math.abs(banner(-450).dim-2.6/6)<1e-8);
 assert.equal(banner(-880).dim,1);
 assert.equal(banner(0).pin,0);
 assert.equal(banner(0).dim,0);
});
test('article photos and transaction thumbnails reach native size without clipping controls',()=>{
 for(const kind of ['article','thumb']){
  assert.ok(frame(kind,790).zoom<1);
  assert.equal(frame(kind,200).zoom,1);
  assert.equal(frame(kind,-400).zoom,1);
 }
});

test('account headings shrink on departure and recover on reverse scroll',()=>{
 for(const narrow of [true,false]){
  const title=y=>photoFrame('accountTitle',230-y,70,760,narrow,y).zoom;
  assert.equal(title(0),1);
  assert.ok(title(175)<title(35));
  assert.ok(title(500)>=.72);
  assert.equal(title(0),1);
 }
});
test('account row media settles at reading size and shrinks back at the edges',()=>{
 for(const narrow of [true,false]){
  const row=y=>photoFrame('accountRow',y,130,760,narrow,50).zoom;
  assert.ok(row(730)<row(620));
  assert.equal(row(340),1);
  assert.ok(row(-30)<row(340));
  assert.equal(row(340),1);
 }
});

test('mobile and desktop account effects share the explicit off setting',()=>{
 assert.equal(readPhotoSetting({}),true);
 assert.equal(readPhotoSetting({localStorage:{getItem:()=>null}}),true);
 assert.equal(readPhotoSetting({localStorage:{getItem:()=> 'off'}}),false);
});
test('switching sections only repositions a visible list already scrolled past its start',()=>{
 const visited=[];
 const list=(top,height)=>({getBoundingClientRect:()=>({top,height}),scrollIntoView:()=>visited.push(top)});
 const doc={querySelectorAll:()=>[list(-200,0),list(110,500),list(-320,900)]};
 revealAccountList(doc);
 assert.deepEqual(visited,[-320]);
});

test('detail photos and chapter rules follow scroll in both directions',()=>{
 for(const narrow of [false,true]){
  const at=y=>frame('chapter',y,narrow);
  assert.equal(at(800).progress,0);
  assert.equal(at(200).progress,1);
  assert.ok(at(700).zoom<at(200).zoom);
  assert.ok(at(-350).zoom<at(200).zoom);
  assert.ok(at(700).progress>0 && at(700).progress<1);
 }
});
test('chat photos follow the visible chat window, preserving the message layout',()=>{
 const at=top=>photoFrame('chatRow',top,100,360,true,0);
 assert.equal(at(120).zoom,1);
 assert.ok(at(-85).zoom<1);
 assert.ok(at(320).zoom<1);
});

test('chat motion measures from the nested viewport and releases it when switched off',()=>{
 for(const mobile of [false,true]){
  let active=false, top=540;
  const chat={
   addEventListener(name,listener,options){active=name==='scroll' && options.capture && options.passive;},
   removeEventListener(name,listener,capture){if(name==='scroll' && capture) active=false;},
   getBoundingClientRect:()=>({top:200,height:360})
  };
  const vars=new Map();
  const node={matches:s=>s.includes('.chat-row'),getBoundingClientRect:()=>({top,height:100}),
   style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}};
  const motion=createPhotoMotion({document:{querySelectorAll:()=>[node],querySelector:()=>chat},
   innerHeight:810,innerWidth:mobile?390:1200,scrollY:0},()=>{},mobile);
  motion.render(false);
  assert.equal(active,true);
  assert.ok(Number(vars.get('--photo-zoom'))<1);
  top=325;
  motion.render(false);
  assert.equal(vars.get('--photo-zoom'),'1');
  motion.render(true);
  assert.equal(active,false);
  assert.equal(vars.size,0);
 }
});

test('composition: cover opens to full size and retreats without cropping the controls',()=>{
 for (const narrow of [false,true]){
  const at=top=>frame('composePhoto',top,narrow);
  assert.ok(at(780).zoom<at(420).zoom);
  assert.equal(at(120).zoom,1);
  assert.ok(at(-200).zoom<1);
  assert.ok(at(-200).width>1);
  assert.equal(at(120).width,1);
 }
});

test('内页图集从留白中展开，阅读位置保持完整，反滚复原',()=>{
 for(const narrow of [true,false]){
  const enter=frame('gallery',730,narrow),center=frame('gallery',180,narrow);
  assert.ok(enter.width<1&&enter.width>=.8);
  assert.equal(center.width,1);
  assert.equal(center.zoom,1);
  assert.deepEqual(enter,frame('gallery',730,narrow));
 }
});
test('分类索引图与分隔线联动，窄屏和桌面均保留完整图标',()=>{
 for(const narrow of [true,false]){
  const a=frame('indexRow',777,narrow),b=frame('indexRow',200,narrow);
  assert.ok(a.zoom<b.zoom&&a.progress<b.progress);
  assert.equal(b.progress,1);assert.equal(b.zoom,1);
  assert.ok(frame('indexRow',-375,narrow).zoom<1);
 }
});
test('两个站点都跟踪商品、动态、分类及详情图，关闭后还原',()=>{
 for(const mobile of [false,true]){
  const markers=['.goods-photo-wrap','.community-cover-stage','.post-gallery','.market-category-list','.image-workspace','.post-card-media'];
  const nodes=markers.map(marker=>({matches:s=>s.includes(marker),getBoundingClientRect:()=>({top:610,height:200}),style:new Map()}));
  for(const {style} of nodes){style.setProperty=style.set;style.removeProperty=style.delete;}
  const env={innerWidth:mobile?390:1200,innerHeight:760,scrollY:24,document:{querySelectorAll:s=>nodes.filter(n=>n.matches(s))}};
  const motion=createPhotoMotion(env,()=>{},mobile);
  motion.render(false);
  nodes.forEach((n,i)=>assert.ok(n.style.size,markers[i]));
  motion.dispose();
  nodes.forEach(n=>assert.equal(n.style.size,0));
 }
});

test('reading photos open to the full image, then retreat with identical reverse frames',()=>{
 for(const kind of ['card','gallery','article','composePhoto']){
  for(const mobile of [true,false]){
   const edge=frame(kind,780,mobile), middle=frame(kind,200,mobile);
   assert.ok(edge.inset>0 && edge.inset<=12);
   assert.equal(middle.inset,0);
   assert.ok(frame(kind,-370,mobile).inset>0);
   assert.deepEqual(frame(kind,780,mobile),edge);
  }
 }
});
test('record dividers draw once per entrance without shrinking when the top edge scrolls away',()=>{
 for(const kind of ['accountRow','chatRow']){
  const position=top=>frame(kind,top).progress;
  assert.equal(position(800),0);
  assert.ok(position(720)>0&&position(720)<1);
  assert.equal(position(200),1);
  assert.equal(position(-250),1);
 }
});

test('个人主页封面随滚动展开，继续滚动收边，回滚复原',()=>{
 const at=y=>photoFrame('profileCover',180-y,560,900,false,y);
 assert.equal(at(0).inset,3.125);
 assert.equal(at(180).inset,0);
 assert.ok(at(180).zoom>1);
 assert.ok(at(460).inset>0);
 assert.equal(at(0).zoom,1);
});

test('Campus Life reveals after 5% travel and resets only below the viewport',()=>{
 let top=800;
 const values=new Map(),attrs=new Set();
 const node={
  matches:s=>s==='.life-print',getBoundingClientRect:()=>({top,height:400}),
  style:{setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)},
  toggleAttribute:(name,force)=>force?attrs.add(name):attrs.delete(name),
  removeAttribute:name=>attrs.delete(name)
 };
 const motion=createPhotoMotion({innerHeight:800,innerWidth:1440,scrollY:0,document:{querySelectorAll:()=>[node]}},()=>{});
 const at=y=>{top=y;motion.render(false);return attrs.has('data-print-shown')};
 assert.equal(at(800),false);
 assert.equal(values.get('--photo-shift'),'60%');
 assert.equal(at(740),false);
 assert.equal(at(739),true);
 assert.equal(at(200),true);
 assert.equal(values.get('--photo-shift'),'0%');
 assert.equal(at(-400),true);
 assert.equal(values.get('--photo-shift'),'-60%');
 assert.equal(at(755),true);
 assert.equal(at(800),false);
 assert.equal(at(600),true);
 motion.dispose();
 assert.equal(attrs.size,0);
 assert.equal(values.size,0);
});

test('a fast jump above Campus Life re-arms its reveal even if the last frame was skipped',()=>{
 let notify,shown=false;
 const node={matches:s=>s==='.life-print',getBoundingClientRect:()=>({top:400,height:200}),
  style:{setProperty(){},removeProperty(){}},
  toggleAttribute:(_,value)=>{shown=value},removeAttribute:()=>{shown=false}};
 const motion=createPhotoMotion({
  innerWidth:1200,innerHeight:800,document:{querySelectorAll:()=>[node]},
  IntersectionObserver:class {constructor(fn){notify=fn} observe(){} unobserve(){} disconnect(){}}
 },()=>{});
 motion.render(false);
 notify([{target:node,isIntersecting:true}]);
 motion.render(false);
 assert.equal(shown,true);
 notify([{target:node,isIntersecting:false,boundingClientRect:{top:-640}}]);
 assert.equal(shown,true);
 notify([{target:node,isIntersecting:true}]);
 notify([{target:node,isIntersecting:false,boundingClientRect:{top:1250}}]);
 assert.equal(shown,false);
 motion.dispose();
});

test('Campus Life follows in both directions after entry, independent of the image reveal',async()=>{
 const {readFile}=await import('node:fs/promises');
 const css=await readFile(new URL('../src/web/photo-motion.css',import.meta.url),'utf8');
 const surface=css.match(/\.life-print\[data-print-shown\] > \.scroll-image-surface\s*\{([^}]+)\}/)?.[1]||'';
 assert.doesNotMatch(surface,/transition:\s*transform/);
 assert.match(css,/translate3d\(0, var\(--photo-shift, 0%\), 0\)/);
 const positions=[600,400,200,100,200,400,600].map(y=>frame('print',y).shift);
 assert.deepEqual(positions.map(Math.round),[40,20,0,-10,0,20,40]);
});
test('catalogue still follows scrolling in both directions within its overscan',()=>{
 const positions=[300,100,0,-160,-360];
 const frames=positions.map(y=>frame('catalogPhoto',y));
 assert.ok(frames.every(({zoom,shift})=>zoom>=1&&zoom<=1.16&&Math.abs(shift)<=8));
 assert.ok(frames.every(({shift},i)=>!i||shift>frames[i-1].shift));
 assert.ok(frames.at(-1).zoom>frames[0].zoom);
 assert.deepEqual(positions.reverse().map(y=>frame('catalogPhoto',y)),frames.reverse());
});
