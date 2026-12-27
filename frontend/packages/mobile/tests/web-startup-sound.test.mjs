import test from 'node:test'
import assert from 'node:assert/strict'
import {openingSound} from '../src/web/startup-sound.mjs'

function setup(){
 let elapsed=0,stops=0
 const audio={
  currentTime:0,
  play(){return Promise.resolve()},
  pause(){stops++}
 }
 const cue=openingSound(audio,()=>elapsed)
 return {audio,cue,at:ms=>{elapsed=ms},stops:()=>stops}
}

test('音效正常开始时不回拨，缓冲后追到当前动画位置',async()=>{
 const {audio,cue,at}=setup()
 assert.equal(await cue.start(),true)
 at(500)
 audio.currentTime=.48
 audio.onplaying()
 assert.equal(audio.currentTime,.48)
 at(1420)
 audio.onplaying()
 assert.equal(audio.currentTime,1.42)
})

test('线上音轨尚不支持跳转时不循环触发 seeking',async()=>{
 const {audio,cue,at}=setup()
 audio.seekable={length:1,start:()=>0,end:()=>0}
 await cue.start()
 at(650)
 audio.onplaying()
 assert.equal(audio.currentTime,0)
 audio.seekable={length:1,start:()=>0,end:()=>2.16}
 audio.onplaying()
 assert.equal(audio.currentTime,.65)
 audio.currentTime=0
 at(850)
 assert.equal(audio.onplaying,null)
 audio.onplaying?.()
 assert.equal(audio.currentTime,0)
})

test('浏览器阻止自动播放时不影响视觉开场',async()=>{
 const {audio,cue}=setup()
 audio.play=()=>Promise.reject(new Error('NotAllowedError'))
 assert.equal(await cue.start(),false)
})

test('动画已结束时不补播迟到的音效',async()=>{
 const {audio,cue,at,stops}=setup()
 const playing=cue.start()
 at(2300)
 audio.onplaying()
 assert.equal(await playing,false)
 assert.equal(stops(),1)
})

test('跳过、切页或静音会取消尚未完成的播放，重复清理安全',async()=>{
 const {audio,cue,stops}=setup()
 const playing=cue.start()
 cue.stop()
 cue.stop()
 assert.equal(await playing,false)
 assert.equal(stops(),1)
 assert.equal(audio.onplaying,null)
})
