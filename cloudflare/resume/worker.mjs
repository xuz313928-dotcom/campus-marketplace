import assets from './assets.mjs'

const fields = {name:40,phone:20,job:80,city:60,email:120,experience:30,degree:30,school:100,major:80,details:3000,skills:1000}
const states = ['待查看','已查看','已联系','不合适']
const security = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:"
}
function json(data,status=200) {
  return Response.json(data,{status,headers:security})
}
const error = (message,status=400)=>json({message},status)

async function authorized(request,env) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{1,100})$/)?.[1]
  if (!token || !env.ADMIN_HASH) return false
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('')===env.ADMIN_HASH
}

async function apply(data,db) {
  if(data.consent!==true || data.website || typeof data.ticket!=='string' || !/^[a-f0-9-]{36}$/.test(data.ticket))
    return error('请确认投递信息后再提交。')
  const profile = {}
  for (const [key,limit] of Object.entries(fields)) {
    const value = data[key] ?? ''
    if (typeof value!=='string' || value.length>limit) return error('请检查填写内容的长度。')
    profile[key] = value.trim()
  }
  if(!profile.name || !profile.job || !/^1[3-9]\d{9}$/.test(profile.phone))
    return error('请填写姓名、应聘岗位和 11 位手机号。')
  if(profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email))
    return error('请检查电子邮箱地址。')
  const now=Date.now()
  const saved=await db.prepare(`INSERT INTO applications(ticket,submitted,profile)
    SELECT ?,?,? WHERE (SELECT count(*) FROM applications
      WHERE json_extract(profile,'$.phone')=? AND submitted>?)<5
    ON CONFLICT(ticket) DO NOTHING RETURNING id`)
    .bind(data.ticket,now,JSON.stringify(profile),profile.phone,now-3600000).first()
  if(!saved && !await db.prepare('SELECT id FROM applications WHERE ticket=?').bind(data.ticket).first())
    return error('该手机号投递次数较多，请一小时后再试。',429)
  return json({ok:true})
}

async function handle(request,env) {
  const url=new URL(request.url)
  const path=url.pathname
  if (request.method==='GET' && Object.hasOwn(assets,path)) {
    const [type,body]=assets[path]
    return new Response(body,{headers:{...security,'Content-Type':type+'; charset=utf-8'}})
  }
  if(!['/api/apply','/api/list','/api/manage'].includes(path)) return error('页面不存在',404)
  if(path!=='/api/apply' && !await authorized(request,env)) return error('管理密码不正确',401)
  if(path==='/api/list' && request.method==='GET') {
    const cursor=Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER)
    if(!Number.isSafeInteger(cursor)) return error('无效的页码')
    const {results}=await env.DB.prepare('SELECT id,submitted,state,profile FROM applications WHERE id<? ORDER BY id DESC LIMIT 50').bind(cursor).all()
    return json({items:results.map(row=>({...row,profile:JSON.parse(row.profile)}))})
  }
  if(request.method!=='POST') return error('不支持此操作',405)
  if(request.headers.get('Origin') && request.headers.get('Origin')!==url.origin) return error('请在投递页面提交',403)
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return error('请求格式有误',415)
  if(Number(request.headers.get('Content-Length'))>32000) return error('内容过长',413)
  const data=await request.json().catch(()=>null)
  if(!data || typeof data!=='object') return error('请检查提交信息。')
  if(path==='/api/apply') return apply(data,env.DB)
  if(path==='/api/manage' && Number.isSafeInteger(data.id)) {
    const {id,action}=data
    if(action==='delete') await env.DB.prepare('DELETE FROM applications WHERE id=?').bind(id).run()
    else if(states.includes(action)) await env.DB.prepare('UPDATE applications SET state=? WHERE id=?').bind(action,id).run()
    else return error('状态不正确')
    return json({ok:true})
  }
  return error('无效操作')
}

export default {
  async fetch(request,env) {
    try {return await handle(request,env)}
    catch {return error('服务暂时不可用，请稍后重试。',503)}
  }
}
