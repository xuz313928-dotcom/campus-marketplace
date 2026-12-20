import test from 'node:test'
import assert from 'node:assert/strict'
import { pages, groups, canVisit, pageByKey, resolveRoute, routeHash, createRecents } from '../src/workspace.ts'
import { resources } from '../src/resources.ts'

test('所有管理功能均有独立入口或有效父页面，受同一权限检查',()=>{
 assert.equal(pages.length,38)
 assert.equal(new Set(pages.map(p=>p.key)).size,pages.length)
 assert.equal(groups.flatMap(g=>g.items).length,34)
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
