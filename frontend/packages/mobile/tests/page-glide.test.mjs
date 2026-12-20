import test from 'node:test'
import assert from 'node:assert/strict'
import {editorialRoute,installPageGlide} from '../src/web/page-glide.mjs'

test('独立滚动的会话保留原生输入，列表、详情和表单外层共享回滚导航',()=>{
 for(const page of ['home-categories','mine-settings','mine-favorites','mine-publications','mine-history',
  'search-image','knowledge-detail','orders-detail','reservations-detail','notifications-detail','notifications-index',
  'refunds-index','credit-index','disputes-index','community-publish','publish-index'])assert.ok(editorialRoute(page),page)
 for(const page of ['chat-index','support-index','assistant-index','auth-index'])assert.equal(editorialRoute(page),false)
})

function scene(){
 const handlers={},root={dataset:{webPage:'home-index',photoMotion:'on'},scrollHeight:3400}
 const media={matches:true}
 let frame,clock=0,prevented=0
 const env={
  performance:{now:()=>clock},innerHeight:900,scrollY:0,document:{documentElement:root,body:{}},
  matchMedia:()=>media,getComputedStyle:()=>({overflowY:'visible'}),
  addEventListener:(name,f)=>{handlers[name]=f},removeEventListener:name=>delete handlers[name],
  requestAnimationFrame:f=>{frame=f;return 1},cancelAnimationFrame:()=>{frame=null},
  scrollTo:({top})=>{env.scrollY=Math.round(top)}
 }
 const dispose=installPageGlide(env)
 return {handlers,root,env,media,dispose,advance:t=>{clock=t},tick:t=>{clock=t;frame?.(t)},wheel:(dy,props={})=>{
  const old=prevented
  handlers.wheel({deltaX:0,deltaY:dy,deltaMode:0,target:root,cancelable:true,preventDefault:()=>prevented++,...props})
  return prevented>old
 }}
}

test('桌面宣传页大步滚轮逐渐减速，反向时中止残余位移',()=>{
 const s=scene()
 assert.equal(s.wheel(500),true)
 s.tick(0);s.tick(100)
 assert.ok(s.env.scrollY>130&&s.env.scrollY<225)
 s.tick(1000)
 assert.equal(s.env.scrollY,350)
 s.wheel(500);s.tick(1100);s.tick(1150)
 const before=s.env.scrollY
 s.wheel(-120);s.tick(1160);s.tick(1210)
 assert.ok(s.env.scrollY<before)
 s.tick(2300)
 assert.equal(s.env.scrollY,before-84)
})

test('密集滚轮输入不重置每帧起点，拖动滚动条会打断动画',()=>{
 const s=scene()
 s.wheel(100);s.tick(16)
 for(let i=2;i<=7;i++){
  const before=s.env.scrollY
  s.advance(i*16-1);s.wheel(100);s.tick(i*16)
  assert.ok(s.env.scrollY>before)
 }
 assert.ok(s.env.scrollY>120)
 s.env.scrollY=715;s.tick(250)
 assert.equal(s.env.scrollY,715)
})

test('手势、表单、弹层和系统减少动态效果均保留原生滚动，跳页不延续位移',()=>{
 const s=scene()
 for(const props of [{ctrlKey:true},{shiftKey:true},{defaultPrevented:true},{deltaX:180},{cancelable:false},{target:{closest:()=>true}}])
  assert.equal(s.wheel(120,props),false)
 assert.equal(s.wheel(4.25),false)
 s.media.matches=false;assert.equal(s.wheel(120),false)
 s.media.matches=true;s.root.dataset.webPage='chat-index';assert.equal(s.wheel(120),false)
 s.root.dataset.webPage='community-index';assert.equal(s.wheel(120),true)
 s.tick(0);s.handlers.hashchange();s.tick(900)
 assert.equal(s.env.scrollY,0)
 s.dispose();assert.equal(s.handlers.wheel,undefined)
})
