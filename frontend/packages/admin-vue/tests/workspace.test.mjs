import test from 'node:test'
import { resources } from '../src/resources.ts'
import assert from 'node:assert/strict'
import { workMenu, workArea, storefrontPath, pages, canVisit, pageByKey, resolveRoute, routeHash, createRecents } from '../src/workspace.ts'
test('部分授权时保留可用子页，搜索和导航都不泄露其他入口',()=>{
 const can=key=>['logistics','appeals','tags','payments'].includes(key)
 assert.deepEqual(workMenu(can).flatMap(g=>g.items.map(item=>item.key)),['tags','payments','appeals'])
 assert.deepEqual(workArea('logistics',can).map(p=>p.key),['payments','logistics'])
 assert.deepEqual(workMenu(can,'交易订单').flatMap(g=>g.items),[])
 assert.equal(workMenu(can,'申诉复核').flatMap(g=>g.items)[0].name,'申诉复核')
 assert.equal(workMenu(()=>true,'导入交付模型').flatMap(g=>g.items)[0].key,'delivery-import')
})
test('前台入口只使用已注册路径，不附带后台查询条件',async()=>{
 const {readFileSync}=await import('node:fs')
 const paths=JSON.parse(readFileSync(new URL('../../mobile/src/pages.json',import.meta.url))).pages.map(p=>'#/'+p.path)
 for(const page of pages)assert.ok(paths.includes(storefrontPath(page.key,'ONLINE')),page.key)
 assert.equal(storefrontPath('trades','MEETUP'),'#/pages/reservations/index')
 assert.equal(storefrontPath('refunds'),'#/pages/refunds/index')
 assert.equal(storefrontPath('promotions','COMMUNITY'),'#/pages/community/index')
 assert.equal(storefrontPath('promotions','MESSAGES'),'#/pages/messages/index')
 assert.equal(storefrontPath('promotions','AUTH'),'#/pages/auth/index')
 assert.equal(storefrontPath('promotions','SHOWCASE'),'#/pages/home/index')
 assert.equal(storefrontPath('community'),'#/pages/community/index')
})


test('所有管理功能均有独立入口或有效父页面，受同一权限检查',()=>{
 assert.equal(pages.length,38)
 assert.equal(new Set(pages.map(p=>p.key)).size,pages.length)
 const menu=workMenu(()=>true).flatMap(group=>group.items)
 assert.equal(menu.length,25)
 for(const page of pages){
  const key=page.parent||page.key
  const entry=workArea(key,()=>true)[0]?.key||key
  assert.equal(menu.filter(item=>item.key===entry).length,1,page.key)
  assert.equal(workMenu(()=>true,page.name).flatMap(g=>g.items).filter(item=>item.key===page.key).length,1)
 }
 for(const page of pages){
  assert.ok(page.name && page.note && page.icon && page.view && page.permission,page.key)
  if(page.parent)assert.equal(pageByKey.get(page.parent).permission,page.permission)
  assert.equal(canVisit(page.key,true,()=>false,false),false)
  assert.equal(resolveRoute(routeHash(page.key,{})).key,page.key)
 }
 assert.equal(canVisit('missing',true,()=>true,true),false)
 for(const [key,config] of Object.entries(resources))assert.equal(pageByKey.get(key).permission,config.permission)
})
test('交易页码和状态支持刷新及后退，地址不含搜索词或未识别参数',()=>{
 const hash=routeHash('trades',{type:'MEETUP',status:'COMPLETED',page:2})
 assert.equal(hash,'#/trades?type=MEETUP&status=COMPLETED&page=2')
 assert.equal(resolveRoute(hash).page,2)
 assert.equal(routeHash('users',{keyword:'秘密',page:2}),'#/users')
 for(const value of ['0','-3','NaN','Infinity','2.2','99999999999999'])assert.equal(resolveRoute('#/users?page='+value).page,1)
 assert.equal(routeHash('dashboard',{page:3,status:'ACTIVE'}),'#/dashboard')
 assert.equal(resolveRoute('#/goods').key,'inventory')
})
test('最近访问去重、限量、撤权清理、账号切换可清空',()=>{
 const recent=createRecents()
 for(const p of pages)recent.remember(p.key,{page:2})
 assert.equal(recent.entries.value.length,6)
 recent.remember('dashboard',{})
 recent.remember('dashboard',{})
 assert.equal(recent.entries.value.filter(e=>e.key==='dashboard').length,1)
 recent.restrict(key=>key==='dashboard')
 assert.deepEqual(recent.entries.value.map(e=>e.key),['dashboard'])
 recent.clear()
 assert.deepEqual(recent.entries.value,[])
})
