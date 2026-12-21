export { listRequest, listResult } from './record-list.ts'
import { shallowRef } from 'vue'
import { algorithmPages, pageByKey } from './pages.ts'
export { workMenu, workArea, storefrontPath, algorithmPages, pageByKey, groups, pages, canVisit } from './pages.ts'

export interface OperationPosition {
 page:number
 filters:Record<string,string>
}
export interface RouteOptions {
 operation?:OperationPosition
 type?:string
 status?:string
 userId?:string
 page?:number
 keyword?:string
}

export const userStates=['ACTIVE','BANNED','DELETED']
export const refundStates=['APPLIED','APPROVED','PROCESSING','FAILED','REJECTED','REFUNDED']

function pageNumber(value:unknown){
 const n=Number(value)
 return Number.isSafeInteger(n)&&n>0&&n<=1000000?n:1
}
export function resolveRoute(hash:string){
 const [path,query='']=hash.replace(/^#\/?/,'').split('?')
 const params=new URLSearchParams(query)
 const key=path==='algorithms'?algorithmPages.find(p=>p.section===params.get('section'))?.key||'risk-reviews'
  :path==='goods'?'inventory':pageByKey.has(path)?path:'dashboard'
 return {key,section:pageByKey.get(key)?.section||'risk',type:params.get('type')||'',
  status:params.get('status')||'',userId:params.get('userId')||'',page:pageNumber(params.get('page'))}
}

// Never put free-text searches (potentially account or order numbers) into URLs.
export function routeHash(key:string,options:RouteOptions){
 const params=new URLSearchParams()
 if(key==='trades'&&options.type==='MEETUP')params.set('type','MEETUP')
 if(options.status&&['trades','users','refunds'].includes(key))params.set('status',options.status)
 if(key==='credit'&&options.userId)params.set('userId',options.userId)
 const page=pageNumber(options.page)
 if(page>1&&pageByKey.get(key)?.view==='list'&&!options.keyword)params.set('page',String(page))
 return '#/'+key+(params.size?'?'+params:'')
}

// Scoped to the running workbench. No business records or forms are cached.
export function createRecents(){
 const entries=shallowRef<{key:string;options:RouteOptions}[]>([])
 function remember(key:string,options:RouteOptions){
  if(!pageByKey.has(key))return
  entries.value=[{key,options},...entries.value.filter(item=>item.key!==key)].slice(0,6)
 }
 function restrict(allowed:(key:string)=>boolean){
  entries.value=entries.value.filter(item=>allowed(item.key))
 }
 function clear(){entries.value=[]}
 return {entries,remember,restrict,clear}
}
