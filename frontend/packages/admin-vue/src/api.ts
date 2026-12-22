import { ref } from 'vue'
export type Row = Record<string, any>
const KEY = 'campus.admin.vue.session'
function restore(): Row | null { try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null } }
export const session = ref<Row | null>(restore())
export const sessionVersion = ref(0)
function persistSession(value: Row | null) { session.value=value; if(value) localStorage.setItem(KEY,JSON.stringify(value)); else localStorage.removeItem(KEY) }
export function saveSession(value: Row | null) { pendingReads.clear(); sessionVersion.value++; persistSession(value) }
let refreshing: { version: number; promise: Promise<void> } | null=null

const pendingReads=new Map<string,Promise<unknown>>()
// Collect only the GETs requested by the panel during its revision update.
const observers=new Set<Set<Promise<unknown>>>()
export async function refreshPanel(update:()=>Promise<void>){
  const reads=new Set<Promise<unknown>>()
  observers.add(reads)
  try{await update()}finally{observers.delete(reads)}
  await Promise.allSettled(reads)
}
function observeRead<T>(read:Promise<T>){
  for(const observer of observers)observer.add(read)
  return read
}
// Reuse the storefront's cross-tab refresh pattern, with a separate admin lock.
function synchronizeStoredSession(){
  const stored=restore(),current=session.value
  if(stored?.accessToken===current?.accessToken&&stored?.refreshToken===current?.refreshToken)return
  if(!stored||!current||String(stored.userInfo?.id)!==String(current.userInfo?.id))saveSession(stored)
  else{pendingReads.clear();session.value=stored}
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.storageArea===localStorage&&(event.key===KEY||event.key===null))synchronizeStoredSession()})

export function api<T=any>(path: string, method='GET', body?: unknown, retry=true): Promise<T> {
  synchronizeStoredSession()
  const read=method.toUpperCase()==='GET'&&body===undefined&&retry
  const key=sessionVersion.value+':'+path
  if(read&&pendingReads.has(key))return observeRead(pendingReads.get(key) as Promise<T>)
  if(!read)pendingReads.clear()
  const operation=performRequest<T>(path,method,body,retry).then(value=>{if(!read)pendingReads.clear();return value}).finally(()=>{if(pendingReads.get(key)===operation)pendingReads.delete(key)})
  if(read)pendingReads.set(key,observeRead(operation))
  return operation
}

class TransportError extends Error {}
class SessionExpiredError extends Error {}
function requestDeadline(path: string, method: string, body?: unknown) {
  const route=path.split('?')[0]
  if(/^\/admin\/(disputes\/\d+\/arbitrate|refunds\/[\w-]+\/approve)$/.test(route))return {ms:(body as Row)?.operation==='retry'?80_000:60_000,message:'退款或仲裁超时，请刷新核对原单处理结果'}
  if(route.startsWith('/admin/integrations/test/')||/^\/admin\/logistics\/\d+\/sync$/.test(route))return {ms:35_000,message:'外部服务查询超时，请刷新查看最近结果'}
  if(route==='/admin/algorithms/assistant/config/test')return {ms:35_000,message:'AI 连接测试超时，请刷新配置核对测试结果后重试'}
  if(route==='/admin/algorithms/train')return {ms:120_000,message:'训练请求超时，任务可能仍在执行，请刷新训练状态后确认结果'}
  if(route==='/admin/knowledge/documents'&&method.toUpperCase()==='POST')return {ms:120_000,message:'文档上传超时，可能已保存；请刷新列表核对或使用当前文件重试'}
  if(route==='/admin/knowledge/search')return {ms:45_000,message:'知识检索超时，请检查向量服务状态后重试'}
  if(route==='/admin/presentation/upload'||route==='/files/upload')return {ms:120_000,message:'素材上传超时，请检查网络后重试'}
  if(route==='/auth/refresh')return {ms:20_000,message:'登录状态更新超时，请稍后重试'}
  return {ms:20_000,message:['GET','HEAD'].includes(method.toUpperCase())?'请求超时，请稍后重试':'请求超时，操作可能已提交，请先刷新核对结果，避免重复提交'}
}
async function performRequest<T=any>(path: string, method='GET', body?: unknown, retry=true): Promise<T> {
  const version=sessionVersion.value, initialToken=session.value?.accessToken
  const assertCurrent=()=>{synchronizeStoredSession();if(version!==sessionVersion.value)throw new Error('登录账号已切换，请重新操作')}
  const unauthorized=(value: {response:Response;result:Row})=>value.response.status===401 || [401,40101].includes(value.result.code)
  let canRecover=method==='GET' && body===undefined && /^\/admin\/(statistics\/|goods(?:\?|$)|users(?:\?|$)|orders(?:\?|$)|categories(?:\?|$))/.test(path)
  async function send(target: string, verb: string, payload: unknown, token?: string) {
    const recover=canRecover && target===path
    if(recover)canRecover=false
    try { return await once(target,verb,payload,token,recover?8000:undefined) }
    catch(error) {
      assertCurrent()
      if(!recover || !(error instanceof TransportError))throw error
      return once(target,verb,payload,token,12000)
    }
  }
  async function once(target: string, verb: string, payload: unknown, token?: string, budget?: number) {
    assertCurrent()
    const controller=new AbortController(), deadline=requestDeadline(target,verb,payload)
    const multipart=typeof FormData!=='undefined'&&payload instanceof FormData
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout=new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>{reject(new TransportError(deadline.message));controller.abort()},budget??deadline.ms)
    })
    // Each attempt includes the body. Caller cancellations and business rejections are final.
    const request=(async()=>{
      let response: Response
      try {
        response=await fetch('/api'+target, {method:verb, signal:controller.signal, headers:{...(payload!==undefined&&!multipart?{'Content-Type':'application/json'}:{}), ...(token?{Authorization:'Bearer '+token}:{})}, body:payload===undefined?undefined:multipart?payload as FormData:JSON.stringify(payload)})
      } catch (error) {
        if((error as Error)?.name==='AbortError')throw error
        throw new TransportError('网络连接异常，请检查网络后重试')
      }
      if(budget===8000 && [502,503,504,520,522,523,524].includes(response.status)){
        controller.abort()
        throw new TransportError('网关连接异常')
      }
      assertCurrent()
      let text: string
      try { text=await response.text() } catch { throw new TransportError('网络连接中断，请稍后重试') }
      assertCurrent()
      let result: Row
      try { result=JSON.parse(text) } catch { if(response.status===401)result={code:401};else throw new Error('服务返回了无法识别的内容，请稍后重试') }
      if(!result || typeof result!=='object')throw new Error('服务返回了无法识别的内容，请稍后重试')
      return {response,result}
    })()
    try { return await Promise.race([request,timeout]) }
    catch(error) { assertCurrent();throw error }
    finally { if(timer!==undefined)clearTimeout(timer) }
  }
  let value=await send(path,method,body,initialToken)
  assertCurrent()
  if(unauthorized(value) && retry && !path.startsWith('/auth/')) {
    // A parallel request may have refreshed this login before this 401 arrived.
    if(session.value?.accessToken!==initialToken){value=await send(path,method,body,session.value?.accessToken);assertCurrent()}
    if(unauthorized(value) && session.value?.refreshToken){
      if(!refreshing || refreshing.version!==version){
        const refresh={version,promise:Promise.resolve() as Promise<void>}
        const renew=async()=>{
          assertCurrent()
          if(session.value?.accessToken!==initialToken)return
          const result=await send('/auth/refresh','POST',{refreshToken:session.value?.refreshToken})
          assertCurrent()
          if(unauthorized(result) || [40301,40401].includes(result.result.code))throw new SessionExpiredError('登录已过期或账号不可用，请重新登录')
          if(!result.response.ok || result.result.code!==200 || typeof result.result.data?.accessToken!=='string' || !result.result.data.accessToken.trim())throw new Error('登录状态暂时无法更新，请稍后重试')
          persistSession({...session.value,...result.result.data})
        }
        refresh.promise=(typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('campus-admin-refresh',renew):renew()).then(()=>{}).finally(()=>{if(refreshing===refresh)refreshing=null})
        refreshing=refresh
      }
      try { await refreshing.promise } catch(error) {
        assertCurrent()
        // A timeout, gateway error or interrupted network does not invalidate this login.
        if(error instanceof SessionExpiredError)saveSession(null)
        throw error
      }
      assertCurrent()
      value=await send(path,method,body,session.value?.accessToken)
      assertCurrent()
    }
  }
  if(!value.response.ok || value.result.code!==200) {
    if(unauthorized(value) && !path.startsWith('/auth/'))saveSession(null)
    throw new Error(value.result.message || value.result.msg || '请求失败，请重试')
  }
  return value.result.data as T
}
export function safeUrl(value: unknown): string { if(typeof value!=='string'||!value.trim()) return ''; try { const path=value.startsWith('/uploads/')?'/api'+value:value; const u=new URL(path,location.origin); return ['http:','https:'].includes(u.protocol)?u.href:'' } catch { return '' } }
export function date(value: unknown) {
  if(value==null||value==='')return '—'
  const text=String(value).trim()
  // 显式时区表示真实时刻；历史无时区时间保留原始钟面值。
  if(!/(?:Z|[+-]\d{2}:\d{2})$/i.test(text))return text.replace('T',' ').slice(0,19)||'—'
  const instant=new Date(text)
  if(!Number.isFinite(instant.getTime()))return '—'
  try {
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(instant)
    const fields=Object.fromEntries(parts.map(part=>[part.type,part.value]))
    return `${fields.year}-${fields.month}-${fields.day} ${fields.hour}:${fields.minute}:${fields.second}`
  } catch { return '—' }
}
export function amount(value: unknown) { return value==null?'—':'¥'+Number(value).toFixed(2) }
const names: Record<string,string>={PHYSICAL:'实物商品',VIRTUAL:'虚拟商品',SERVICE:'服务履约',ACCOUNT_ITEM:'账号 / 游戏道具',DIGITAL_FILE:'数字资料',AWAITING_MEETUP:'待线下交付',PARTIALLY_CONFIRMED:'等待完成确认',REWARDED:'已计入信用',NOT_COMPLETED:'完成后开始观察',LEGACY:'历史交易',REVIEWING:'复核中',APPLIED:'待审批',UPHELD:'投诉成立',INSUFFICIENT:'证据不足',OVERTURNED:'已撤销原裁决',MAINTAINED:'维持原裁决',ALIPAY:'支付宝沙箱',REVOKED:'证据已撤销',UNDER_REVIEW:'复核中',PENDING:'待处理',APPROVED:'已通过',REJECTED:'已驳回',PENDING_SELLER:'待卖家接受',ACCEPTED:'待线下交付',CANCEL_PENDING:'待确认取消',COMPLETED:'已完成',CANCELLED:'已取消',EXPIRED:'已过期',PENDING_PAYMENT:'待付款',PAID:'待发货 / 交付',SHIPPED:'待收货',DELIVERED:'已送达',REVIEWED:'已评价',REFUNDING:'退款中',REFUNDED:'已退款',FAILED:'退款失败',SUCCESS:'退款成功',PROCESSING:'处理中',NEGOTIATING:'协商中',PENDING_ARBITRATION:'待仲裁',ARBITRATING:'仲裁中',RESOLVED:'已解决',CLOSED:'已结案',BANNED:'已封禁',NORMAL:'正常',ACTIVE:'正常',PENDING_REVIEW:'待审核',ACCEPT:'申诉成立',REJECT:'驳回',CONFIRMED:'已确认',FULL_REFUND:'全额退款',PARTIAL_REFUND:'部分退款',NEED_MORE_EVIDENCE:'补充证据',VALID:'有效',INVALID:'无效',DOUBTFUL:'待核实',ONLINE:'线上交易',ORDER:'线上订单',MEETUP:'线下预约',MEETUP_CASE_DECISION:'预约争议裁决',DISPUTE_DECISION:'线上纠纷裁决',case:'预约争议裁决',dispute:'线上纠纷裁决',FULFILLMENT:'正履约证据',PENALTY:'责任违约负证据',REVERSAL:'申诉撤销',REVOKE:'撤销调整',OBSERVING:'观察中',WAITING:'待结算',SETTLED:'已结算',BLOCKED:'争议暂停',MONTHLY_LIMIT:'同对手当月已计证据',NO_SHOW:'爽约',MISMATCH:'描述不符',CREDIT_PENALTY:'信用处罚',FACE_TO_FACE:'当面交付',EXPRESS:'快递',BOTH:'当面 / 快递',MEET:'当面交付',MAIL:'快递寄送'}
export function label(value: unknown) { return value==null?'—':names[String(value)] || String(value) }
export function tone(value: unknown): 'success'|'warning'|'danger'|'info' { const s=String(value); if(['COMPLETED','SUCCESS','APPROVED','RESOLVED','SETTLED','NORMAL','ACTIVE','VALID'].includes(s)) return 'success'; if(['FAILED','BANNED','REJECTED','INVALID'].includes(s)) return 'danger'; if(['APPLIED','PENDING','PENDING_SELLER','ARBITRATING','PROCESSING','BLOCKED'].includes(s)) return 'warning'; return 'info' }
