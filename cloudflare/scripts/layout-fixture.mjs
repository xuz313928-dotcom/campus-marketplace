// Playwright-only transport. No external network, production credentials or persisted orders.
import {readFile,readdir} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {SQLiteD1} from '../tests/sqlite-d1.mjs'
import {create} from '../src/db.mjs'
import {hash,userInfo} from '../src/auth.mjs'
import worker from '../dist/worker.mjs'

export async function layoutFixture({allowWrite=()=>false}={}){
 const root=fileURLToPath(new URL('../dist/assets/',import.meta.url))
 const files=await readdir(path.join(root,'assets'))
 function asset(prefix){
  const name=files.find(file=>file.startsWith(prefix))
  if(!name)throw Error('Missing build asset '+prefix)
  return '/assets/'+name
 }
 const db=new SQLiteD1(await readFile(new URL('../schema.sql',import.meta.url),'utf8'))
 const origin='https://campus.test'
 for(const title of ['数码电子','图书教材','生活用品','运动户外','服饰鞋包','美妆个护']){
  await create(db,'category',{enabled:true},{title,state:'ENABLED'})
 }
 await create(db,'banner',{placement:'HOME',imageUrl:asset('campus-campaign-'),videoUrl:asset('campus-market-mobile-'),linkUrl:'/pages/community/index'},{title:'校园生活',state:'ENABLED'})
 const env={DB:db,SANDBOX_AUDIENCE:'CONTROLLED',PUBLIC_ORIGIN:origin,ASSETS:{async fetch(request){
  const pathname=decodeURIComponent(new URL(request.url).pathname)
  const file=path.resolve(root,'.'+pathname+(pathname.endsWith('/')?'index.html':''))
  const relative=path.relative(root,file)
  if(relative.startsWith('..')||path.isAbsolute(relative))return new Response(null,{status:404})
  try{return new Response(await readFile(file))}
  catch(error){if(error.code!=='ENOENT')throw error;return new Response(null,{status:404})}
 }}}
 const dispatch=request=>worker.fetch(request,env)
 const stamp=new Date().toISOString(),expires=new Date(Date.now()+600000).toISOString()
 async function session(name,role){
  const accessToken=crypto.randomUUID()
  db.db.prepare('INSERT INTO users(username,email,password_hash,roles,created_at,updated_at) VALUES(?,?,?,?,?,?)')
   .run(name,name+'@campus.test','NO_LOGIN',JSON.stringify([role]),stamp,stamp)
  const user=db.db.prepare('SELECT * FROM users WHERE username=?').get(name)
  db.db.prepare('INSERT INTO sessions(access_hash,refresh_hash,user_id,expires_at,refresh_expires_at,created_at) VALUES(?,?,?,?,?,?)')
   .run(await hash(accessToken),crypto.randomUUID(),user.id,expires,expires,stamp)
  return {userInfo:userInfo(user),accessToken}
 }
 const admin=await session('layout-admin','ADMIN')
 for(const state of ['EXECUTING','REFUNDED']){
  const verified=state==='REFUNDED'
  await create(db,'refund',{orderNo:'LOCAL-'+state,refundNo:'CHECK-'+state,refundAmount:.02,
   channelVerified:verified,executionStartedAt:stamp,reason:'隔离验收'},{title:'测试商品',state})
 }
 async function handle(route){
  const request=route.request()
  const url=new URL(request.url())
  const method=request.method()
  if(url.origin!==origin||method!=='GET'&&!allowWrite(method,url.pathname))return route.abort()
  if(url.pathname.endsWith('.mp4')){
   const response=await dispatch(new Request(url,{headers:request.headers()}))
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
  }
  if(url.pathname.startsWith('/api/')){
   const response=await worker.fetch(new Request(url,{method,headers:request.headers(),body:request.postDataBuffer()}),env)
   return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
  }
  const name=decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':'')
  const file=path.resolve(root,'.'+name)
  const relative=path.relative(root,file)
  if(relative.startsWith('..')||path.isAbsolute(relative))return route.abort()
  try{await route.fulfill({path:file})}
  catch(error){if(error.code!=='ENOENT')throw error;await route.fulfill({status:404})}
 }
 return {origin,handle,dispatch,admin,db,session,asset,close:()=>db.close()}
}
