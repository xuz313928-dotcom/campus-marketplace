import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {desktopCampaign} from '../src/web/campus-edition.mjs'
const images={sound:'/assets/sound.webp',bookstall:'/assets/bookstall.webp'}
const original=Object.freeze({placement:'SHOWCASE',imageUrl:'/api/uploads/abe00c20-2811-4c74-841d-9b54cfdbe574.webp',title:'耳机',linkUrl:'/pages/search/index',textTone:'DARK'})
test('桌面精选替换旧海报，保留活动内容、链接与原始响应',()=>{
 const result=desktopCampaign(original,images)
 assert.deepEqual(result,{...original,desktopImageUrl:images.sound,textTone:'LIGHT'})
 assert.equal(original.desktopImageUrl,undefined)
})
test('后台新图、另设桌面图、视频、其他栏目不被替换',()=>{
 for(const patch of [{desktopImageUrl:'/uploads/custom.webp'},{imageUrl:'/uploads/new.jpg'},{videoUrl:'/uploads/custom.mp4'},{placement:'FEATURE'}]){
  const item={...original,...patch}
  assert.equal(desktopCampaign(item,images),item)
 }
})

test('网页端仅将原有霓虹宣传片与封面配对换为校园短片，后台编辑优先',()=>{
 const film={placement:'HOME',imageUrl:'/api/uploads/1a008430-320c-45f6-8b54-03938149cdfc.jpg',videoUrl:'/api/uploads/f8f9d9a2-b884-41ba-ad91-95f02be1b9d6.mp4',motionEnabled:false}
 const assets={film:'/assets/campus-startup-books-v1.mp4',poster:'/assets/books.webp'}
 const result=desktopCampaign(film,assets)
 assert.equal(result.videoUrl,assets.film)
 assert.equal(result.desktopImageUrl,assets.poster)
 assert.equal(result.motionEnabled,false)
 for(const edit of [{videoUrl:'/uploads/new.mp4'},{desktopImageUrl:'/assets/new.jpg'},{imageUrl:'/uploads/new.jpg'},{placement:'SHOWCASE'}]){
  const item={...film,...edit}
  assert.equal(desktopCampaign(item,assets),item)
 }
})

test('默认影片的封面和实际播放层使用一致色调，避免 H5 元素选择器被改写',()=>{
 const css=readFileSync(new URL('../src/web/photo-motion.css',import.meta.url),'utf8')
 const movie=readFileSync(new URL('../src/web/PlayableMovie.vue',import.meta.url),'utf8')
 assert.match(movie,/class="movie-native"/)
 assert.match(css,/\.campus-book-film :is\(\.dept-hero-image,\.movie-native\)/)
})
