import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as vue from 'vue';
import * as helpers from '../src/web/department.mjs';
import {campaignTarget} from '../src/lib/campaign.mjs';
import {youtubeFilm} from '../src/lib/official-film.mjs';
test('分类链接保持编号与中文名称，多级分类取实际叶子',()=>{assert.equal(new URLSearchParams(helpers.catalogPath({id:7,name:'图书 / 教材'}).split('?')[1]).get('categoryName'),'图书 / 教材');assert.deepEqual(helpers.leafCategories([{id:1,children:[{id:2,name:'子类'}]}]),[{id:2,name:'子类'}]);});
test('橱窗只取实际有图商品，按现有分类去重后补齐，不修改原数组',()=>{const rows=[{id:1,categoryId:1,images:['one']},{id:2,categoryId:1,coverImage:'two'},{id:3,categoryId:2,coverImage:'three'},{id:4,categoryId:3}];assert.deepEqual(helpers.diverseGoods(rows,3).map(x=>x.id),[1,3,2]);assert.deepEqual(rows.map(x=>x.id),[1,2,3,4]);assert.deepEqual(helpers.diverseGoods([],6),[]);});
test('专题排期使用北京时间，禁用或未到期内容不混入首页',()=>{const now=Date.parse('2026-11-12T04:00:00Z');const rows=[{id:1,placement:'FEATURE',startTime:'2026-11-12T11:59:00',endTime:'2026-11-12T12:01:00'},{id:2,placement:'HOME'},{id:3,placement:'FEATURE',startTime:'2026-11-12T12:01:00'},{id:4,placement:'FEATURE',status:'DISABLED'}];assert.deepEqual(helpers.activeCampaigns(rows,'FEATURE',now).map(x=>x.id),[1]);});
const source=fs.readFileSync(new URL('../src/web/DepartmentHome.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'');
function component(handler){const scope=vue.effectScope(),hooks={},routes=[],notices=[],auth=vue.reactive({accessToken:'session-a',user:{id:1}}),props=vue.reactive({active:true,goods:[],categories:[],videos:[]});const deps={...vue,...helpers,defineProps:()=>props,defineEmits:()=>()=>{},onMounted:fn=>hooks.mount=fn,onBeforeUnmount:fn=>hooks.close=fn,auth,request:handler,media:x=>x,money:x=>String(x),go:x=>routes.push(x),campaignTarget,youtubeFilm,pages:{pages:[]},sitePresentation:vue.reactive({banners:[]}),loadSitePresentation:async()=>{},defaultArtwork:'art',marketArtwork:'market',ElMessage:{success:x=>notices.push(x),error:x=>notices.push(x)},clearInterval,setInterval,document:{removeEventListener(){}}};const state=scope.run(()=>vm.runInNewContext(source+';({openGoods})',deps));return{...state,auth,props,routes,notices,close:()=>{hooks.close();scope.stop()}};}
test('点击商品直接进入对应详情，不在首页请求预览或收藏',()=>{const calls=[],h=component((...args)=>calls.push(args));try{h.openGoods({id:224});h.openGoods({id:230});assert.deepEqual(h.routes,['/pages/goods/detail?id=224','/pages/goods/detail?id=230']);assert.equal(calls.length,0);}finally{h.close();}});
