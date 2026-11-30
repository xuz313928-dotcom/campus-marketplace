import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import {parse,compileScript} from 'vue/compiler-sfc';
import {postStatus} from '../src/lib/community.mjs';
import {vScrollReveal} from '../src/lib/scroll-effects.mjs';
const descriptor=parse(fs.readFileSync(new URL('../src/components/CommunityPostCard.vue',import.meta.url),'utf8')).descriptor;
const compiled=compileScript(descriptor,{id:'community-post-card',inlineTemplate:true}).content.replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?/gm,(_,names)=>'const {'+names.replace(/\b(\w+)\s+as\s+(\w+)/g,'$1: $2')+'}=vue;').replace(/^import.*$/gm,'').replace('export default','return');
const component=new Function('vue','media','postStatus','vScrollReveal',compiled)({...vue,resolveComponent:()=> 'uni-icons'},value=>'/api'+value,postStatus,vScrollReveal);
function setup(post,options={}){const scope=vue.effectScope(),props=vue.reactive({post,mine:false,...options}),events=[],cache=[];const render=scope.run(()=>component.setup(props,{expose(){},emit:(name,...args)=>events.push({name,args})}));return {props,events,render:()=>render(props,cache),close:()=>scope.stop()};}
function all(n){return !n||typeof n!=='object'?[]:[n,...(Array.isArray(n.children)?n.children.flatMap(all):[])];}
function find(n,cls){return all(n).find(x=>String(x.props?.class||'').split(' ').includes(cls));}
function text(n){if(n?.type===vue.Comment)return String();return typeof n==='string'?n:typeof n?.children==='string'?n.children:Array.isArray(n?.children)?n.children.map(text).join(''):'';}
const post=()=>({id:9,authorId:2,title:'考试后的校园记录',content:'同学一起分享使用体验',images:['/uploads/one.jpg','/uploads/two.jpg'],authorName:'同学甲',status:'APPROVED',likeCount:12,replyCount:3,collectCount:2});
test('动态卡片保留正常标题和真实首图，图片与标题均可进入详情',()=>{const h=setup(post());try{const node=h.render();assert.equal(text(find(node,'post-card-title')),'考试后的校园记录');assert.equal(find(node,'post-card-media').children[0].props.src,'/api/uploads/one.jpg');find(node,'post-card-copy').props.onClick();find(node,'post-card-media').props.onKeydown({key:'Enter',preventDefault(){}});assert.equal(h.events.length,2);assert.ok(h.events.every(e=>e.name==='open'&&e.args[0]===h.props.post));}finally{h.close();}});

test('视频卡片只展示真实封面，不创建播放器，点击与回车均进入详情',()=>{const h=setup({...post(),videoUrl:'/uploads/clip.mp4'});try{const node=h.render(),cover=find(node,'post-card-media');assert.equal(all(node).some(x=>x.type==='video'),false);assert.equal(cover.props.role,'link');assert.equal(cover.children[0].props.src,'/api/uploads/one.jpg');assert.ok(find(node,'post-video-mark'));cover.props.onClick();cover.props.onKeydown({key:'Enter',preventDefault(){}});assert.deepEqual(h.events.map(e=>e.name),['open','open']);assert.ok(h.events.every(e=>e.args[0]===h.props.post));}finally{h.close();}});
test('无封面的视频仍能进入详情，不在列表加载视频来生成假封面',()=>{const h=setup({...post(),images:[],videoUrl:'/uploads/clip.mp4'});try{const node=h.render(),cover=find(node,'post-card-media');assert.ok(find(node,'post-media-failed'));assert.equal(all(node).some(x=>x.type==='video'),false);cover.props.onClick();assert.equal(h.events[0].name,'open');}finally{h.close();}});
test('图片失败不伪造替代封面，更换帖子后恢复真实图片',async()=>{const h=setup(post());try{find(h.render(),'post-card-media').children[0].props.onError();assert.ok(find(h.render(),'post-media-failed'));h.props.post={...post(),id:10,images:['/uploads/new.jpg']};await vue.nextTick();assert.equal(find(h.render(),'post-media-failed'),undefined);assert.equal(find(h.render(),'post-card-media').children[0].props.src,'/api/uploads/new.jpg');}finally{h.close();}});
test('纯文字帖子与审核中内容保持可读，不插入假图片且不开放公开互动',()=>{const h=setup({...post(),images:[],status:'PENDING'},{mine:true});try{const node=h.render();assert.equal(find(node,'post-card-media'),undefined);assert.equal(text(find(node,'post-card-body')),'同学一起分享使用体验');assert.match(text(find(node,'post-card-flags')),/审核中/);assert.equal(find(node,'post-card-actions'),undefined);}finally{h.close();}});







test('图文、视频与文字卡片都不渲染点赞、收藏、评论或私信操作栏',()=>{
 for(const variant of [{},{videoUrl:'/uploads/real.mp4'},{images:[]}]){const h=setup({...post(),...variant});try{const node=h.render();assert.equal(find(node,'post-card-actions'),undefined);assert.equal(all(node).some(n=>n.type==='button'),false);assert.equal(text(node).includes('私信'),false);assert.equal(text(find(node,'post-card-title')),'考试后的校园记录');}finally{h.close();}}
});
