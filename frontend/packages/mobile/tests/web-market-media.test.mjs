import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {desktopCampaign,stockPostCover,collectionKey,isDisplayOutfit} from '../src/web/campus-edition.mjs'

test('消息访客图仅替换原始双图组合，换图、视频与自定义裁切优先',()=>{
 const original=Object.freeze({placement:'MESSAGES',imageUrl:'/api/uploads/49211518-4707-47e8-9e22-fb81d016609d.webp',desktopImageUrl:'/api/uploads/d96c812f-7e53-49c8-94ac-0d5c3478f94b.webp'})
 const photos={conversation:'/assets/new-conversation.webp'}
 const result=desktopCampaign(original,photos)
 assert.equal(result.desktopImageUrl,photos.conversation)
 assert.equal(result.imageUrl,photos.conversation)
 for(const change of [{imageUrl:'/uploads/seller.jpg'},{desktopImageUrl:'/uploads/desktop.jpg'},{videoUrl:'/uploads/film.mp4'},{placement:'FEATURE'}]){
  const row={...original,...change}
  assert.equal(desktopCampaign(row,photos),row)
 }
})

test('十个校园分类都有独立封面，后台自定义图和未知分类不套用默认图',()=>{
 const categories=['数码电子','图书教材','运动户外','服饰鞋包','美妆个护','生活用品','文具办公','影音娱乐','骑行出行','其他闲置']
 const keys=categories.map(name=>collectionKey({name}))
 assert.equal(new Set(keys).size,10)
 assert.ok(keys.every(Boolean))
 assert.equal(collectionKey({name:'文具办公',iconUrl:'/static/categories/books.png'}),'office')
 assert.equal(collectionKey({name:'图书教材',iconUrl:'/uploads/mine.jpg'}),'')
 assert.equal(collectionKey({name:'图书教材',iconUrl:'/static/categories/sports.png'}),'')
 assert.equal(collectionKey({name:'新分类'}),'')
})

test('校园动态只给两篇原始专题配封面，不覆盖原图、新图、视频和其他作者',()=>{
 for(const [id,title,image,key] of [
  [234,'穿搭灵感｜让旧衣有新搭配','506caab9-2c26-42f5-b50a-85d3586844d8','outfit'],
  [232,'校园日常｜书桌上的一点灵感','4adca57f-594e-4582-b2fa-247c5061a0d3','reading']
 ]){
  const post=Object.freeze({id,authorId:6,title,images:Object.freeze(['/api/uploads/'+image+'.jpg']),revision:2})
  const photos={outfit:'outfit.webp',reading:'reading.webp'}
  assert.equal(stockPostCover(post,photos),photos[key])
  for(const change of [{id:500},{revision:3},{authorId:7},{images:['/uploads/new.jpg']},{title:'用户动态'},{images:[...post.images,'another.jpg']},{videoUrl:'mine.mp4'}]){
   assert.equal(stockPostCover({...post,...change},photos),'')
  }
 }
})

test('只有原始服饰陈列示例使用专题图，修改、增图或真实转售均使用原图',()=>{
 const coverImage='/api/uploads/5f1cdf42-4369-4528-b15a-e9dcc7c38d33.jpg'
 const sample={id:230,title:'黑色针织无袖上衣',description:'商品陈列示例，仅用于页面展示。',seller:{id:6},revision:6,images:[coverImage],coverImage}
 assert.equal(isDisplayOutfit(sample),true)
 for(const change of [{id:231},{seller:{id:7}},{description:'九成新'},{revision:7},{images:[coverImage,'/new.jpg']},{coverImage:'/new.jpg'},{title:'我的衣服'}]){
  assert.equal(isDisplayOutfit({...sample,...change}),false)
 }
 assert.equal(isDisplayOutfit(null),false)
})

test('订单、售后、纠纷、私信、系统通知头图不再重复',()=>{
 const css=readFileSync(new URL('../src/web/task-pages.css',import.meta.url),'utf8')
 for(const [task,name] of Object.entries({orders:'handover',refunds:'parcel',disputes:'inspection',messages:'messages',notices:'notices'})){
  assert.ok(css.includes("[data-task="+task+"] {--still:url('./assets/edition-"+name+".webp')"))
  const asset=readFileSync(new URL('../src/web/assets/edition-'+name+'.webp',import.meta.url))
  assert.equal(asset.toString('ascii',8,12),'WEBP')
 }
})
