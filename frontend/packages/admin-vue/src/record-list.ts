import type { Row } from './api'
import type { RouteOptions } from './workspace'

// The legacy Spring endpoints and the Cloudflare API expose several list formats.
const paths:Record<string,string>={
 goods:'/goods/pending',trades:'/admin/trades',meetups:'/admin/meetups/cases',disputes:'/admin/disputes',
 appeals:'/admin/appeals/pending',users:'/users',refunds:'/admin/refunds',credit:'/admin/trades/credit'
}
export function listRequest(key:string,options:RouteOptions){
 const path=paths[key]
 if(!path)throw new Error('未配置列表接口')
 const params=new URLSearchParams()
 if(key==='credit'){
  if(!options.userId||!/^\d+$/.test(options.userId))return null
  params.set('userId',options.userId)
 }
 if(key==='trades'){
  params.set('type',options.type==='MEETUP'?'MEETUP':'ONLINE')
  if(options.status)params.set('status',options.status)
 }
 params.set('page',String((options.page||1)-1))
 params.set('size','20')
 if(options.keyword)params.set('keyword',options.keyword)
 if((key==='users'||key==='refunds')&&options.status)params.set('status',options.status)
 return path+'?'+params
}

export function listResult(key:string,response:Row,page:number):{rows:Row[];total:number;account:Row|null}{
 const data=key==='credit'?response?.events:response
 const strict=['users','refunds','credit','trades'].includes(key)
 const rows=Array.isArray(data)?data.slice((page-1)*20,page*20):data?.content??data?.records??data?.items
 const total=Array.isArray(data)?data.length:data?.totalElements??data?.total??rows?.length
 if((strict&&(!Array.isArray(data?.content)||!Number.isInteger(data.totalElements)))||
    !Array.isArray(rows)||!Number.isInteger(total)||total<0)throw new Error('列表响应异常，请重试')
 return {rows,total,account:key==='credit'?response.account:null}
}
