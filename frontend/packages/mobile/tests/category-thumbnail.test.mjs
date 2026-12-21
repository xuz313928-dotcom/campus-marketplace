import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as vue from 'vue';
import { flattenCategories } from '../src/lib/form-validation.mjs';
import { categoryArtwork } from '../src/lib/category-artwork.mjs';

test('分类树保留后台图片地址和叶子分类编号，不能丢掉后台配置或借用父类图片',()=>{
  const leaf={id:'102',name:'教材',iconUrl:'/uploads/categories/books.png'};
  const tree=[{id:'101',name:'学习',iconUrl:'/parent.png',children:[leaf,{id:'103',name:'文具'}]}];
  assert.deepEqual(flattenCategories(tree),[
    {id:'102',name:'学习 / 教材',iconUrl:'/uploads/categories/books.png'},
    {id:'103',name:'学习 / 文具'}
  ]);
  assert.deepEqual(leaf,{id:'102',name:'教材',iconUrl:'/uploads/categories/books.png'});
  assert.deepEqual(flattenCategories([{id:5,name:'新分类',iconUrl:''}]),[{id:5,name:'新分类',iconUrl:''}]);
});

const source=fs.readFileSync(new URL('../src/components/CategoryThumbnail.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
function thumbnail(category){
  const scope=vue.effectScope(),props=vue.reactive({category});
  const deps={computed:vue.computed,ref:vue.ref,watch:vue.watch,defineProps:()=>props,categoryArtwork,media:value=>value?(value.startsWith('/uploads/')?'/api'+value:value):''};
  const model=scope.run(()=>new Function(...Object.keys(deps),source+';return{source,failed};')(...Object.values(deps)));
  return {...model,props,close:()=>scope.stop()};
}
test('后台图片优先，失败才使用分类示意图，双重失败停止请求避免循环',()=>{
  const h=thumbnail({id:1,name:'数码电子',iconUrl:'/uploads/custom.png'});
  try{
    assert.equal(h.source.value,'/api/uploads/custom.png');
    h.failed(h.source.value);
    assert.equal(h.source.value,'/static/categories/digital.png');
    h.failed(h.source.value);
    assert.equal(h.source.value,'');
    h.failed('/static/categories/digital.png');
    assert.equal(h.source.value,'');
  }finally{h.close();}
});
test('后台换图、清空图片或切换分类后重置加载失败状态，不显示上一分类图片',()=>{
  const h=thumbnail({id:1,name:'数码电子',iconUrl:'/custom.png'});
  try{
    h.failed('/custom.png');
    h.props.category.iconUrl='/new.png';
    assert.equal(h.source.value,'/new.png');
    h.props.category={id:2,name:'生活用品',iconUrl:''};
    assert.equal(h.source.value,'/static/categories/living.png');
    h.props.category={id:3,name:'后台新增的未知分类'};
    assert.equal(h.source.value,'');
  }finally{h.close();}
});
test('十个分类各有专属图片，已有站点的旧默认图自动更新并保留自定义图',()=>{
  const legacy=[['文具办公','books','office'],['影音娱乐','digital','entertainment'],['骑行出行','sports','ride'],['其他闲置','living','misc']];
  const names=['数码电子','图书教材','运动户外','服饰鞋包','美妆个护','生活用品',...legacy.map(row=>row[0])];
  assert.equal(new Set(names.map(name=>categoryArtwork(name))).size,10);
  for(const [name,old,key] of legacy){
    const path='/static/categories/'+key+'.png';
    assert.equal(categoryArtwork(name),path);
    assert.equal(categoryArtwork(name,'/static/categories/'+old+'.png'),path);
    assert.equal(categoryArtwork(name,'/uploads/custom.png'),'/uploads/custom.png');
    const h=thumbnail({id:key,name,iconUrl:'/static/categories/'+old+'.png'});
    try{assert.equal(h.source.value,path)}finally{h.close()}
    assert.ok(fs.statSync(new URL('..'+'/src'+path,import.meta.url)).size<100000);
  }
});

test('六类导航示意图为真实存在的本地素材，未知类不伪造商品或分类',()=>{
  const cases=[['数码电子','digital'],['图书教材','books'],['运动户外','sports'],['服饰鞋包','fashion'],['美妆个护','beauty'],['生活用品','living']];
  for(const [name,key] of cases){
    assert.equal(categoryArtwork('校园 / '+name),'/static/categories/'+key+'.png');
    const file=new URL('../src/static/categories/'+key+'.png',import.meta.url);
    assert.ok(fs.statSync(file).size<80000);
  }
  assert.equal(categoryArtwork('新分类'),'');
  assert.equal(categoryArtwork(null),'');
});

test('首页分类包含所有层级，发布表单仍只返回可选叶子分类',()=>{const tree=[{id:1,name:'数码电子',children:[{id:7,name:'手机',children:[]}]}];assert.deepEqual(flattenCategories(tree,'',true).map(row=>[row.id,row.name]),[[1,'数码电子'],[7,'数码电子 / 手机']]);assert.deepEqual(flattenCategories(tree).map(row=>row.id),[7]);});
