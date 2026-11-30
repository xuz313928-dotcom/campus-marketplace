import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
import {youtubeFilm,youtubeEmbed} from '../src/lib/official-film.mjs';
test('官方频道的 watch、embed 与短链接得到相同影片，不传播附带查询参数',()=>{
 for(const url of ['https://www.youtube.com/watch?v=Qy2WbushpeE&foo=private','https://youtu.be/Qy2WbushpeE','https://www.youtube.com/embed/Qy2WbushpeE'])assert.equal(youtubeFilm(url).id,'Qy2WbushpeE');
 assert.equal(youtubeFilm('https://youtu.be/Qy2WbushpeE').watch,'https://www.youtube.com/watch?v=Qy2WbushpeE');
});
test('外部影片拒绝假域名、HTML、非 HTTPS 和非法视频编号',()=>{
 for(const url of ['https://youtube.com.evil.test/watch?v=Qy2WbushpeE','https://youtube.com@evil.test/watch?v=Qy2WbushpeE','http://youtube.com/watch?v=Qy2WbushpeE','<iframe src="https://youtube.com"></iframe>','https://youtube.com/embed/invalid','https://youtube.com:8443/embed/Qy2WbushpeE'])assert.equal(youtubeFilm(url),null);
});
test('官方播放器保留原生控制及来源，默认不自动播放',()=>{
 const url=new URL(youtubeEmbed('https://youtu.be/Qy2WbushpeE',{origin:'https://example.test/path'}));
 assert.equal(url.origin,'https://www.youtube.com');assert.equal(url.searchParams.get('controls'),'1');assert.equal(url.searchParams.get('autoplay'),'0');assert.equal(url.searchParams.get('origin'),'https://example.test');assert.equal(url.searchParams.get('mute'),'1');
});
const code=fs.readFileSync(new URL('../src/web/OfficialFilm.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'');
function component(api){const hooks={},events=[],timers=new Map();let id=0;const props=vue.reactive({url:'https://youtu.be/Qy2WbushpeE',title:'官方影片',playing:true});const scope=vue.effectScope();const deps={...vue,defineProps:()=>props,defineEmits:()=>(...v)=>events.push(v),youtubeEmbed,youtubeApi:api,window:{location:{origin:'https://example.test'}},setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:n=>timers.delete(n),onMounted:fn=>hooks.mount=fn,onBeforeUnmount:fn=>hooks.close=fn};const result=scope.run(()=>vm.runInNewContext(code+';({source,blocked,play})',deps));return{...result,props,events,timers,mount:()=>hooks.mount(),close:()=>{hooks.close();scope.stop()}};}
test('播放器暂停不重新加载 iframe，SDK 迟到后不创建已销毁页面的播放器',async()=>{
 let finish,created=0;const h=component(()=>new Promise(resolve=>finish=resolve));
 const loading=h.mount(),source=h.source.value;h.props.playing=false;assert.equal(h.source.value,source);h.close();finish({Player:function(){created++}});await loading;assert.equal(created,0);
});
test('官方播放器错误触发后备片源，移除组件后不会再次报告错误',async()=>{
 let handlers;const h=component(async()=>({Player:function(_frame,{events}){handlers=events;this.destroy=()=>{};this.mute=()=>{};this.playVideo=()=>{};this.pauseVideo=()=>{};}}));
 await h.mount();handlers.onError();assert.equal(h.events[0][0],'failed');h.close();handlers.onError();assert.equal(h.events.length,1);assert.equal(h.timers.size,0);
});
