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

test('默认影片的封面和实际播放层使用一致色调，避免 H5 元素选择器被改写',()=>{
 const css=readFileSync(new URL('../src/web/photo-motion.css',import.meta.url),'utf8')
 const movie=readFileSync(new URL('../src/web/PlayableMovie.vue',import.meta.url),'utf8')
 assert.match(movie,/class="movie-native"/)
 assert.match(css,/\.campus-film-noir :is\(\.dept-hero-image,\.movie-native\)/)
})
