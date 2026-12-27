import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import { parse,compileScript } from 'vue/compiler-sfc';
import { availableTags } from '../src/lib/catalog-tags.mjs';
import {isDisplayOutfit} from '../src/web/campus-edition.mjs';
import {vScrollReveal} from '../src/lib/scroll-effects.mjs';
const file=fs.readFileSync(new URL('../src/components/GoodsCard.vue',import.meta.url),'utf8');
const descriptor=parse(file,{filename:'GoodsCard.vue'}).descriptor;
const compiled=compileScript(descriptor,{id:'goods-card',inlineTemplate:true}).content
 .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?/gm,(_,names)=>'const {'+names.replace(/\b(\w+)\s+as\s+(\w+)/g,'$1: $2')+'}=vue;')
 .replace(/^import.*$/gm,'').replace('export default','return');
const createComponent=webPortal=>new Function('vue','money','media','availableTags','vScrollReveal','__CAMPUS_WEB__','displaySampleCover',compiled)({...vue,resolveComponent:()=> 'uni-icons'},value=>Number(value).toFixed(2),value=>value==='https://cdn.dummyjson.com/product-images/test/1.webp'?'/assets/catalog-test.webp':'/api'+value,availableTags,vScrollReveal,webPortal,goods=>isDisplayOutfit(goods)?'/assets/outfit.webp':'');
const component=createComponent(true),mobileComponent=createComponent(false);
const fixture=()=>({id:30,title:'二手电热水壶',price:65,originalPrice:99,categoryName:'生活用品',sellerUsername:'真实卖家',sellerAvatar:'/uploads/avatar.jpg',coverImage:'/uploads/goods/cover.jpg',viewCount:8,tags:[{id:1,name:'宿舍好物'},{id:2,name:'可自提'}]});
function card(goods=fixture(),viewerId='',extra={},webPortal=true){
 const scope=vue.effectScope(),props=vue.reactive({goods,viewerId,...extra}),events=[],cache=[];
 const render=scope.run(()=>(webPortal?component:mobileComponent).setup(props,{expose(){},emit:(name,value)=>events.push({name,value})}));
 return{props,events,render:()=>render(props,cache),close:()=>scope.stop()};
}
test('同站商品图失败只回退一次原始图片，更换商品时重置',()=>{
 const original='https://cdn.dummyjson.com/product-images/test/1.webp'
 const h=card({...fixture(),coverImage:original})
 try{
  const img=()=>find(h.render(),'goods-photo')
  assert.equal(img().props.src,'/assets/catalog-test.webp')
  img().props.onError()
  assert.equal(img().props.src,original)
  img().props.onError()
  assert.ok(find(h.render(),'photo-placeholder'))
  h.props.goods={...fixture(),id:46,coverImage:original}
  assert.equal(img().props.src,'/assets/catalog-test.webp')
 }finally{h.close()}
})
function nodes(node){return !node||typeof node!=='object'?[]:[node,...(Array.isArray(node.children)?node.children.flatMap(nodes):[])];}
function find(node,cls){return nodes(node).find(child=>String(child.props?.class||'').split(' ').includes(cls));}
function text(node){if(typeof node==='string')return node;if(!node)return '';if(typeof node.children==='string')return node.children;return Array.isArray(node.children)?node.children.map(text).join(''):'';}

test('真实商品字段渲染并支持点击与 Enter，其他按键不跳转',()=>{
 const h=card();try{const node=h.render();assert.equal(text(find(node,'goods-name')),'二手电热水壶');assert.equal(text(find(node,'goods-price')),'¥65.00');assert.equal(text(find(node,'goods-original')),'原价 ¥99.00');assert.equal(find(node,'goods-category'),undefined);assert.equal(text(find(node,'seller-name')),'真实卖家');assert.equal(text(find(node,'goods-views')),'8次浏览');assert.equal(node.props.role,'link');assert.equal(node.props.tabindex,'0');assert.match(node.props['aria-label'],/65.00元/);
  node.props.onClick({});let prevented=0;node.props.onKeydown({key:'Enter',preventDefault(){prevented++;}});node.props.onKeydown({key:'ArrowDown',preventDefault(){prevented++;}});node.props.onKeydown({key:'Enter',repeat:true,preventDefault(){}});assert.equal(prevented,1);assert.equal(h.events.length,2);assert.ok(h.events.every(event=>event.name==='select'&&event.value===h.props.goods));
 }finally{h.close();}
});
test('封面加载失败与无照片状态不同，更换封面后重新显示真实图片',()=>{
 const h=card();try{find(h.render(),'goods-photo').props.onError();assert.equal(text(find(h.render(),'photo-placeholder')),'图片加载失败');h.props.goods.coverImage='/uploads/goods/replaced.jpg';assert.equal(find(h.render(),'goods-photo').props.src,'/api/uploads/goods/replaced.jpg');assert.equal(find(h.render(),'photo-placeholder'),undefined);h.props.goods.coverImage='';h.props.goods.images=[];assert.equal(text(find(h.render(),'photo-placeholder')),'暂无图片');}finally{h.close();}
});
test('复用到详情数据时读取嵌套卖家和首图，换商品不继承前一商品的失败状态',()=>{
 const h=card();try{find(h.render(),'goods-photo').props.onError();find(h.render(),'seller-avatar').props.onError();h.props.goods={id:31,title:'另一件商品',price:12,images:['/uploads/goods/31.jpg'],seller:{username:'另一位同学',avatar:'/uploads/avatar31.jpg'}};const node=h.render();assert.equal(find(node,'goods-photo').props.src,'/api/uploads/goods/31.jpg');assert.equal(find(node,'seller-avatar').props.src,'/api/uploads/avatar31.jpg');assert.equal(text(find(node,'seller-name')),'另一位同学');}finally{h.close();}
});
test('缺失或非法价格不伪造零元，真实零元保留且不生成虚假浏览量',()=>{
 for(const price of [null,undefined,'',-1,'not-a-number']){const h=card({id:1,title:'价格未提供',price});try{const node=h.render();assert.equal(find(node,'goods-price'),undefined);assert.equal(text(find(node,'goods-price-unavailable')),'价格暂未提供');assert.equal(find(node,'goods-views'),undefined);assert.match(node.props['aria-label'],/价格暂未提供/);}finally{h.close();}}
 const h=card({id:1,title:'免费赠送',price:0,viewCount:0});try{assert.equal(text(find(h.render(),'goods-price')),'¥0.00');assert.equal(find(h.render(),'goods-views'),undefined);}finally{h.close();}
});
test('标签只展示真实启用内容，原价仅在确实高于现价时显示',()=>{
 const h=card({...fixture(),originalPrice:65,tags:[{id:1,name:'已停用',enabled:false},{id:2,name:'有效一'},{id:3,name:'有效二'},{id:4,name:'有效三'}]});try{assert.equal(text(find(h.render(),'goods-tags')),'有效一有效二');assert.equal(find(h.render(),'goods-original'),undefined);h.props.goods.originalPrice=64;assert.equal(find(h.render(),'goods-original'),undefined);}finally{h.close();}
});

test('商品图片不叠加归属角标，读屏仍能识别本人商品',()=>{
 for(const [viewerId,sellerId] of [[7,'7'],['7',7]]){const h=card({...fixture(),sellerId},viewerId);try{const node=h.render();assert.equal(find(node,'goods-owner-badge'),undefined);assert.match(node.props['aria-label'],/我发布的/);}finally{h.close();}}
});
test('切换登录账号后读屏归属信息实时更新',()=>{
 const h=card({...fixture(),seller:{id:'12'}},12);try{assert.match(h.render().props['aria-label'],/我发布的/);h.props.viewerId=13;assert.equal(find(h.render(),'goods-owner-badge'),undefined);assert.doesNotMatch(h.render().props['aria-label'],/我发布的/);h.props.viewerId='12';assert.match(h.render().props['aria-label'],/我发布的/);h.props.viewerId='';assert.equal(find(h.render(),'goods-owner-badge'),undefined);}finally{h.close();}
});
test('其他人的商品和缺失编号不靠卖家名字判断归属',()=>{
 for(const goods of [{...fixture(),sellerId:8},{...fixture(),sellerUsername:'7'},{...fixture(),sellerId:null,seller:{id:null}},{...fixture(),sellerId:0}]){const h=card(goods,7);try{assert.equal(find(h.render(),'goods-owner-badge'),undefined);assert.doesNotMatch(h.render().props['aria-label'],/我发布的/);}finally{h.close();}}
});
test('未登录或无效身份编号即使与卖家字段相等也不显示本人角标',()=>{
 for(const invalid of [undefined,null,'',0,'0',-1,'-1',NaN,Infinity,1.5,'1.5',' 7 ','7e0',9007199254740992]){const h=card({...fixture(),sellerId:invalid},invalid);try{assert.equal(find(h.render(),'goods-owner-badge'),undefined);}finally{h.close();}}
});
test('超出安全整数范围的真实字符串编号保持精确比较',()=>{
 const h=card({...fixture(),sellerId:'9007199254740993'},'9007199254740993');try{assert.match(h.render().props['aria-label'],/我发布的/);h.props.viewerId='9007199254740992';assert.equal(find(h.render(),'goods-owner-badge'),undefined);h.props.goods.sellerId='9007199254740992';assert.match(h.render().props['aria-label'],/我发布的/);}finally{h.close();}
});

test('紧凑卡片不显示收藏和预览入口，细节图失败时保留封面',()=>{
 const h=card({...fixture(),images:['/uploads/cover.jpg','/uploads/detail.jpg']},'',{compact:true});
 try{assert.equal(find(h.render(),'goods-hover-actions'),undefined);assert.equal(find(h.render(),'goods-save-button'),undefined);assert.equal(find(h.render(),'goods-preview-button'),undefined);assert(find(h.render(),'goods-photo-alternate'));find(h.render(),'goods-photo-alternate').props.onError();assert.equal(find(h.render(),'goods-photo-alternate'),undefined);assert.equal(find(h.render(),'goods-photo').props.src,'/api/uploads/goods/cover.jpg');h.props.goods.images[1]='/uploads/new-detail.jpg';assert.equal(find(h.render(),'goods-photo-alternate').props.src,'/api/uploads/new-detail.jpg');}finally{h.close();}
});


test('独立手机端只下载商品封面，保留详情入口而不加载桌面悬停细节图',()=>{
 const h=card({...fixture(),images:['/uploads/cover.jpg','/uploads/detail.jpg']},'',{compact:true},false);
 try{const node=h.render();assert(find(node,'goods-photo'));assert.equal(find(node,'goods-photo-alternate'),undefined);node.props.onClick({});assert.equal(h.events[0].name,'select');assert.equal(h.events[0].value.id,30);}finally{h.close();}
});
