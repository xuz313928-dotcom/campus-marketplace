<script setup lang="ts">
import WorkspaceNavigation from './WorkspaceNavigation.vue'
import WorkspacePanel from './WorkspacePanel.vue'
import RecentPages from './RecentPages.vue'
import ProtectedImage from './ProtectedImage.vue'
import RecordCards from './RecordCards.vue'
import CreditEvidenceSummary from './CreditEvidenceSummary.vue'
import { listRequest, listResult, type OperationPosition, pageByKey, workMenu, workArea, storefrontPath, canVisit, algorithmPages, routeHash, resolveRoute, userStates, refundStates, createRecents, type RouteOptions } from './workspace'
import { can, refreshAccess } from './access'
import { computed, onMounted, onBeforeUnmount, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { CircleCheck, Shop, Refresh, QuestionFilled, SwitchButton, Search, Menu } from '@element-plus/icons-vue'
import { api, refreshPanel, session, sessionVersion, saveSession, date, amount, label, tone, safeUrl, type Row } from './api'
const recents=createRecents()
const operationPosition=ref<OperationPosition>()
const accessReady=ref(false),refreshing=ref(false)
let refreshSequence=0
function resetRefresh(){++refreshSequence;refreshing.value=false}
const revision=ref(0),accessError=ref('')
declare const __CAMPUS_CLOUD_ADMIN__:boolean
const cloudAdmin=typeof __CAMPUS_CLOUD_ADMIN__!=='undefined'&&__CAMPUS_CLOUD_ADMIN__
const publicHome=cloudAdmin?'/':'http://localhost:8220/'
function canOpen(key:string){
 return canVisit(key,cloudAdmin,can,supportAllowed.value)
}
async function initAccess(){
 const version=sessionVersion.value
 try{
  await refreshAccess()
  if(version!==sessionVersion.value)return
  accessError.value=''
  recents.restrict(canOpen)
  if(cloudAdmin&&!canOpen(tab.value)){
   const first=availableGroups.value.flatMap(group=>group.items)[0]
   if(first){
    clearList();operationPosition.value=undefined
    tab.value=first.key
    algorithmSection.value=first.section||'risk'
    tradeType.value='ONLINE';tradeStatus.value='';userId.value='';creditDraft.value=''
    userStatus.value='';userKeyword.value='';refundStatus.value='';refundKeyword.value=''
   }
   else {accessReady.value=false;clearList();operationPosition.value=undefined;accessError.value='当前账号没有可用的管理页面'}
  }
 }catch(e){if(version===sessionVersion.value)accessError.value=(e as Error).message}
}
const supportAllowed=computed(()=>cloudAdmin?can('system:config:view'):Array.isArray(session.value?.userInfo?.roles)&&session.value!.userInfo.roles.some((role:unknown)=>['ADMIN','ROLE_ADMIN','SUPER_ADMIN','ROLE_SUPER_ADMIN'].includes(String(role))))
const menuSearch=ref(''),menuOpen=ref(false),compactNavigation=ref(false);
let menuMedia:MediaQueryList|undefined;
function updateNavigationViewport(){compactNavigation.value=!!menuMedia?.matches;if(!compactNavigation.value)menuOpen.value=false}
watch(menuOpen,async open=>{if(!compactNavigation.value)return;await nextTick();requestAnimationFrame(()=>requestAnimationFrame(()=>{const target=document.querySelector<HTMLElement>(open?'.sidebar nav button.active':'.nav-toggle')||document.querySelector<HTMLElement>('.sidebar nav button');if(!document.activeElement?.closest('.nav-search'))target?.focus({preventScroll:true})}))})
const algorithmSection=ref('risk')
function dashboardNavigate(key:string){if(key==='reservations')navigate('trades',true,{type:'MEETUP'});else navigate(key)}
function configureSupportModel(){navigate('ai-settings')}
const availableGroups=computed(()=>workMenu(canOpen))
const navGroups=computed(()=>menuSearch.value.trim()?workMenu(canOpen,menuSearch.value):availableGroups.value)
function focusMenuResult(){
 if(typeof document==='undefined')return
 const items=document.querySelectorAll<HTMLButtonElement>('#admin-navigation .nav-group > div > button')
 Array.from(items).find(item=>item.getClientRects().length)?.focus()
}
function openSearchHit(event?:KeyboardEvent){
 if(event?.isComposing||!menuSearch.value.trim())return
 const hits=navGroups.value.flatMap(group=>group.items)
 if(hits.length===1)navigate(hits[0].key)
 else if(hits.length)focusMenuResult()
}
const tab=ref('dashboard'), page=ref(1), rows=ref<Row[]>([]), total=ref(0), loading=ref(false), error=ref(''), query=ref(''), tradeType=ref('ONLINE'), userId=ref(''), account=ref<Row|null>(null)
const active=computed(()=>pageByKey.get(tab.value)!)
const areaPages=computed(()=>workArea(tab.value,canOpen))
const navigationKey=computed(()=>active.value?.parent||areaPages.value[0]?.key||tab.value)
const areaTitle=computed(()=>availableGroups.value.flatMap(group=>group.items).find(item=>item.key===navigationKey.value)?.name)
const placement=ref('HOME')
const previewPath=computed(()=>storefrontPath(tab.value,tab.value==='promotions'?placement.value:tradeType.value))
function switchArea(key:string){
 if(key!==tab.value)navigate(key,true,recentPages.value.find(item=>item.key===key)?.options)
}
const recentPages=computed(()=>recents.entries.value.filter(item=>item.key!==tab.value&&canOpen(item.key)))
function reopen(key:string,options:RouteOptions){navigate(key,true,options)}
function focusSearch(e:KeyboardEvent){
 if(!accessReady.value||!session.value||e.isComposing||e.altKey||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='k')return
 if(document.querySelector('.el-overlay:not([style*="display: none"])'))return
 e.preventDefault()
 if(compactNavigation.value)menuOpen.value=true
 nextTick(()=>document.querySelector<HTMLInputElement>('.nav-search input')?.select())
}
const userStatus=ref(''),userKeyword=ref(''),refundStatus=ref(''),refundKeyword=ref('')
const recordKeyword=ref('')
const recordSearch=computed(()=>cloudAdmin&&['trades','meetups','disputes','credit','appeals'].includes(tab.value))
const searchHint=computed(()=>({
 trades:tradeType.value==='ONLINE'?'订单号、商品或用户编号':'预约编号、商品或用户编号',
 meetups:'案件编号、预约编号或说明',disputes:'纠纷编号、订单编号或说明',
 credit:'交易编号、商品或变动原因',appeals:'申诉编号、对象编号或原因'
} as Record<string,string>)[tab.value])
const filtered=computed(()=>{
 const term=query.value.trim().toLowerCase()
 if(!term||recordSearch.value||['users','refunds'].includes(tab.value))return rows.value
 return rows.value.filter(r=>[r.id,r.title,r.goodsTitle,r.orderNo,r.tradeNo,r.disputeCode,r.descriptionSummary,r.refundNo,r.description,r.reason,r.username,r.nickname,r.reservationId,r.tradeId,r.orderId,r.buyerId,r.sellerId,rowStatus(r),tab.value==='trades'?tradeNumber(r):''].some(v=>String(v??'').toLowerCase().includes(term)))
})
const login=reactive({username:'',password:'',captchaCode:''}), captcha=ref<Row>({}), loginBusy=ref(false), loginError=ref(''), loginStep=ref('password'), otp=ref('')
const detailSection=ref('overview')
const detail=ref<Row|null>(null), drawer=ref(false), detailBusy=ref(false), detailError=ref(''), selected=ref<Row|null>(null)
let detailSequence=0
const action=ref(''), actionError=ref(''), actionBusy=ref(false), form=reactive<Row>({reason:'',result:'',penaltyType:'',responsibleUserId:undefined,refundAmount:0,days:7})
const evidenceNotes=reactive<Record<string,string>>({}), evidenceValidity=reactive<Record<string,string>>({})
function list(value:unknown):any[]{ if(Array.isArray(value))return value; if(typeof value==='string'){try{const parsed=JSON.parse(value);return Array.isArray(parsed)?parsed:[]}catch{return []}}return [] }
const evidenceList=computed<Row[]>(()=>list(detail.value?.evidence).concat(list(detail.value?.evidences)))
const attachmentUrls=computed<string[]>(()=>list(detail.value?.attachments).concat(list(detail.value?.evidence?.attachments)).map(x=>safeUrl(typeof x==='string'?x:x.url||x.fileUrl)).filter(Boolean))
const refundEvidenceFields=computed(()=>{const value=detail.value?.evidence;return value&&!Array.isArray(value)&&typeof value==='object'?Object.entries(value).filter(([key])=>!['images','attachments'].includes(key)):[]})
function goodsImage(row:Row){return safeUrl(list(row.images)[0] || row.goodsImage)}
function resetLogin(){loginStep.value='password';otp.value='';login.password='';void newCaptcha()}
const detailFields:Record<string,string>={username:'账号',nickname:'昵称',bio:'个人简介',email:'邮箱（脱敏）',phone:'手机（脱敏）',studentId:'学号',campusName:'所在校区',banReason:'处理原因',lastLoginAt:'最近登录',orderNo:'订单号',refundNo:'退款单号',channelVerified:'渠道回执',refundedAt:'退款时间',reservationId:'预约编号',goodsId:'商品编号',title:'商品名称',goodsTitle:'商品名称',disputeId:'关联纠纷',buyerUsername:'买家账号',sellerUsername:'卖家账号',decision:'裁决结果',retryCount:'渠道重试次数',channel:'支付渠道',validityReason:'证据审核说明',receiptConfirmedAt:'确认收货时间',buyerId:'买家编号',sellerId:'卖家编号',userId:'用户编号',initiatorNickname:'发起人',respondentNickname:'被投诉人',meetupPlace:'交付地点',meetupTime:'预约时间',description:'详细说明',reason:'申请原因',decisionReason:'裁决依据',appealReason:'申诉理由',appealNote:'复核意见',reviewComment:'审核意见',lastError:'渠道失败原因',rejectReason:'驳回原因',completedAt:'完成时间',createdAt:'创建时间',paymentTime:'支付时间',goodsType:'商品类型',virtualDeliveryMode:'虚拟交付方式',deliveryMethod:'交付方式',receiverName:'收货人',receiverAddress:'收货地址',buyerNote:'买家备注',creditStatus:'信用结算',creditEligibleAt:'观察期截止',reviewDeadline:'评价截止',afterSalesDeadline:'售后截止',eventType:'记录类型',evidenceDelta:'证据变动',scoreBefore:'记账前分数',scoreAfter:'记账后分数',ruleVersion:'规则版本',reversesEventId:'撤销流水',targetType:'申诉对象',targetId:'对象编号',penaltyType:'违规类型',appealStatus:'申诉状态'}
const details=computed(()=>Object.entries(detailFields).filter(([k])=>detail.value?.[k]!=null && detail.value[k]!=='' && (k!=='goodsTitle'||!detail.value.title)))
const showMeetupConfirmation=computed(()=>tab.value==='trades'&&tradeType.value==='MEETUP'&&!detail.value?.cancelRequesterId&&['ACCEPTED','AWAITING_MEETUP','PARTIALLY_CONFIRMED','COMPLETED'].includes(detail.value?.status))
const imageUrls=computed<string[]>(()=>{
  const d=detail.value; if(!d) return []
  const raw=[...list(d.images),...list(d.evidence?.images),...(d.goodsImage?[d.goodsImage]:[])]
  return [...new Set(raw.map((x:any)=>safeUrl(typeof x==='string'?x:x.url||x.fileUrl)).filter(Boolean))]
})
const canApproveRefund=computed(()=>tab.value==='refunds'&&['APPLIED','FAILED','APPROVED','PROCESSING'].includes(detail.value?.status))
const canRejectRefund=computed(()=>tab.value==='refunds'&&detail.value?.status==='APPLIED'&&!detail.value?.disputeId&&!detail.value?.executionStartedAt)
const confirmLabel=computed(()=>{
 if(action.value==='ban')return form.days===0?'确认永久封禁':'确认封禁'
 if(action.value==='unban')return '确认解封'
 if(action.value==='approveGoods')return '确认通过'
 if(action.value!=='refundApprove'||selected.value?.status!=='PROCESSING')return '确认提交'
 if(!cloudAdmin)return '按原单核对并重试'
 return form.retryRevision==null?'仅核对结果':'确认按原单重试'
})
const actionTitle=computed(()=>({'approveGoods':'通过商品审核','rejectGoods':'驳回商品','decide':'提交线下裁决','meetupAppeal':'复核线下申诉','arbitrate':'提交线上仲裁','refundApprove':form.retryRevision!=null?'重试原退款单':selected.value?.status==='PROCESSING'?'核对原退款单':'审批并执行退款','refundReject':'驳回退款','appeal':'审核申诉','ban':'封禁账号','unban':'解除封禁'} as Row)[action.value] || '处理')
const needsReason=computed(()=>!['approveGoods','refundApprove','unban'].includes(action.value))
function refundValue(row:Row){return row.refundAmount??row.amount}
function listAmount(row:Row){
 if(tab.value==='refunds')return refundValue(row)
 if(tab.value==='trades')return row.actualAmount??row.amount??row.price
 return row.price??row.amount??row.refundAmount
}
const refundSummary=computed(()=>{
 const r=selected.value
 return r?'订单 '+r.orderNo+' · 原路退款 '+amount(refundValue(r)):''
})
const partialMax=computed(()=>Math.max(0,(Math.round(Number(selected.value?.amount||0)*100)-1)/100))
function canArbitrate(row:Row){
 const userId=session.value?.userInfo?.id
 return row.status==='ARBITRATING'&&userId!=null&&String(row.arbitratorId)===String(userId)
}
function changeRefundResult(result:string){
 form.result=result
 form.refundAmount=result==='FULL_REFUND'?Number(selected.value?.amount):undefined
}
const actionValid=computed(()=>{
  if(needsReason.value && form.reason.trim().length<(action.value==='arbitrate'?20:5)) return false
  if(['decide','meetupAppeal','arbitrate','appeal'].includes(action.value)&&!form.result) return false
  if(action.value==='decide' && form.result==='UPHELD' && !form.penaltyType) return false
  if(action.value==='ban' && (!Number.isInteger(form.days)||form.days<0||form.days>3650)) return false
  if(['rejectGoods','ban'].includes(action.value) && form.reason.trim().length>200) return false
  if(action.value==='arbitrate' && form.penaltyType && ![selected.value?.initiatorId,selected.value?.respondentId].map(String).includes(String(form.responsibleUserId))) return false
  if(action.value==='arbitrate' && ['FULL_REFUND','PARTIAL_REFUND'].includes(form.result)){
    const total=Number(selected.value?.amount), refund=Number(form.refundAmount)
    if(!Number.isFinite(total)||!/^\d+(?:\.\d{1,2})?$/.test(String(form.refundAmount))||refund<=0)return false
    if(form.result==='FULL_REFUND'?refund!==total:refund>partialMax.value)return false
  }
  return true
})
async function newCaptcha(){try {captcha.value=await api('/captcha/image'); login.captchaCode=''}catch(e){loginError.value=(e as Error).message}}
function acceptLogin(data:Row){ if(cloudAdmin?(!Array.isArray(data.userInfo?.permissions)||!data.userInfo.permissions.length):!data.userInfo?.roles?.some((r:string)=>['ADMIN','ROLE_ADMIN','SUPER_ADMIN','ROLE_SUPER_ADMIN'].includes(r))) throw new Error('此账号没有管理员权限，请使用管理员账号'); saveSession(data); login.password=''; otp.value=''; loginStep.value='password' }
async function signIn(){if(loginBusy.value)return;
 const fields=loginStep.value==='2fa'?[['admin-otp',otp.value.trim(),'请输入动态验证码或恢复码']]:[['admin-username',login.username.trim(),'请输入管理员账号'],['admin-password',login.password,'请输入密码'],['admin-captcha',login.captchaCode.trim(),'请输入图片验证码']];
 const missing=fields.find(([,value])=>!value);
 if(missing){loginError.value=missing[2];await nextTick();document.getElementById(missing[0])?.focus();return}
 loginBusy.value=true;loginError.value='';try {
  if(loginStep.value==='2fa'){ const data=await api<Row>('/auth/login','POST',{username:login.username,password:login.password,twoFactorCode:otp.value.trim()}); acceptLogin(data); return }
  const verified=await api<Row>('/captcha/verify','POST',{type:'image',captchaId:captcha.value.captchaId,captchaCode:login.captchaCode})
  const data=await api<Row>('/auth/login','POST',{username:login.username,password:login.password,captchaToken:verified.captchaToken})
  if(data.requires2FA){otp.value='';loginStep.value='2fa';return} acceptLogin(data)
}catch(e){loginError.value=(e as Error).message;if(loginStep.value==='password') await newCaptcha()}finally{loginBusy.value=false}}
async function logout(){const version=sessionVersion.value;try{await api('/auth/logout','POST')}catch{}if(version!==sessionVersion.value)return;saveSession(null);drawer.value=false}
let loadSequence=0
function panelPage(){return !!active.value&&active.value.view!=='list'}
async function load():Promise<void>{ if(!session.value)return; if(panelPage()){revision.value++;return} const sequence=++loadSequence;loading.value=true;error.value='';
 try {
  const key=tab.value
  const path=listRequest(key,currentOptions())
  if(key==='credit')account.value=null
  if(!path){rows.value=[];total.value=0;return}
  const response=await api<Row>(path)
  if(sequence!==loadSequence)return
  const result=listResult(key,response,page.value)
  rows.value=result.rows
  total.value=result.total
  account.value=result.account
  const last=Math.max(1,Math.ceil(total.value/20))
  if(page.value>last){page.value=last;rememberLocation(true);await load()}
 }catch(e){if(sequence===loadSequence){error.value=(e as Error).message;rows.value=[];total.value=0;if(tab.value==='credit')account.value=null}}finally{if(sequence===loadSequence)loading.value=false}
}
const serverFiltered=computed(()=>tab.value==='users'?!!(userStatus.value||userKeyword.value):tab.value==='refunds'?!!(refundStatus.value||refundKeyword.value):!!recordKeyword.value||(tab.value==='trades'&&!!tradeStatus.value))
const pageFiltered=computed(()=>!recordSearch.value&&!['users','refunds'].includes(tab.value)&&!!query.value.trim())
const listCaption=computed(()=>{
 if(pageFiltered.value)return '本页匹配 '+filtered.value.length+' 条'
 if(serverFiltered.value)return '筛选结果 '+total.value+' 条'
 return (tab.value==='appeals'?'待复核 ':tab.value==='credit'?'变动记录 ':'共 ')+total.value+' 条'
})
function searchRecords(){recordKeyword.value=query.value.trim();page.value=1;drawer.value=false;rememberLocation(true);return load()}
function resetSearch(){
 query.value=''
 if(tab.value==='users'){userStatus.value='';return searchUsers()}
 if(tab.value==='refunds'){refundStatus.value='';return searchRefunds()}
 if(tab.value==='trades'&&tradeStatus.value)return changeTradeStatus('')
 if(recordSearch.value)return searchRecords()
}
function searchUsers(){userKeyword.value=query.value.trim();page.value=1;drawer.value=false;rememberLocation(true);return load()}
function searchRefunds(){refundKeyword.value=query.value.trim();page.value=1;drawer.value=false;rememberLocation(true);return load()}
async function refreshView(){
 if(refreshing.value||loading.value)return
 const request=++refreshSequence
 refreshing.value=true
 try{
 const version=sessionVersion.value,currentTab=tab.value,currentDetail=drawer.value?selected.value:null,currentSequence=detailSequence
 await initAccess()
 if(request!==refreshSequence||version!==sessionVersion.value||accessError.value)return
 if(tab.value!==currentTab){rememberLocation(true);await load();return}
 if(panelPage())await refreshPanel(async()=>{revision.value++;await nextTick()})
 else await load()
 if(version!==sessionVersion.value||tab.value!==currentTab||!currentDetail||!drawer.value||currentSequence!==detailSequence||String(selected.value?.id)!==String(currentDetail.id))return
 await refreshOpenDetail(currentDetail)
 }finally{if(request===refreshSequence)refreshing.value=false}
}
const expandedGroup=ref<string|null>(null)
const currentGroup=computed(()=>availableGroups.value.find(g=>g.items.some(item=>item.key===navigationKey.value))?.name)
function groupOpen(name:string){return !!menuSearch.value.trim()||(expandedGroup.value??currentGroup.value)===name}
function toggleGroup(name:string){expandedGroup.value=groupOpen(name)?'':name}
watch(menuSearch,()=>{expandedGroup.value=null},{flush:'sync'})

const tradeStates:Record<string,string[]>={
 ONLINE:['PENDING_PAYMENT','PAID','SHIPPED','DELIVERED','COMPLETED','REVIEWED','CANCELLED','REFUNDING','REFUNDED'],
 MEETUP:['PENDING_SELLER','AWAITING_MEETUP','PARTIALLY_CONFIRMED','COMPLETED','REJECTED','CANCELLED','EXPIRED']
}
const tradeStatus=ref(''),creditDraft=ref('')
function clearList(){
 sourceRecord.value=null
 ++loadSequence
 loading.value=false;error.value='';drawer.value=false;selected.value=null;action.value=''
 page.value=1;rows.value=[];total.value=0;account.value=null;query.value='';recordKeyword.value=''
}
function revealList(){window.scrollTo(0,0)}
function changeTradeType(value:string|number|boolean){
 navigate('trades',true,{type:String(value)})
}
function normalizeTradeStatus(value=''){
 if(tradeType.value==='MEETUP'&&['ACCEPTED','CANCEL_PENDING'].includes(value))return 'AWAITING_MEETUP'
 return tradeStates[tradeType.value].includes(value)?value:''
}
function changeTradeStatus(value:string){
 page.value=1;tradeStatus.value=normalizeTradeStatus(value)
 rememberLocation()
 return searchRecords()
}
function openCredit(row:Row){
 if(/^[1-9]\d*$/.test(String(row.id)))navigate('credit',true,{userId:String(row.id)})
}
function editCredit(value:string){
 creditDraft.value=value
 clearList();userId.value='';rememberLocation(true)
}
function searchCredit(){
 const id=creditDraft.value.trim()
 if(!/^[1-9]\d*$/.test(id)){clearList();userId.value='';error.value='请输入有效的用户编号';return}
 openCredit({id})
}
function navigate(key:string,remember=true,options:RouteOptions={}){
 if(key==='goods')key='inventory'
 if(key==='algorithms')key=(algorithmPages.find(page=>page.section===algorithmSection.value)||algorithmPages[0]).key
 if(!canOpen(key))return
 if(accessReady.value&&canOpen(tab.value))recents.remember(tab.value,currentOptions())
 operationPosition.value=options.operation
 placement.value='HOME'
 algorithmSection.value=pageByKey.get(key)?.section||'risk'
 menuOpen.value=false;menuSearch.value='';expandedGroup.value=null
 resetRefresh()
 if(typeof window!=='undefined')window.scrollTo?.(0,0)
 clearList()
 tab.value=key;userStatus.value='';userKeyword.value='';refundStatus.value='';refundKeyword.value=''
 if(key==='trades'){
  tradeType.value=options.type==='MEETUP'?'MEETUP':'ONLINE'
  tradeStatus.value=normalizeTradeStatus(options.status)
 }
 userId.value=key==='credit'&&options.userId&&/^[1-9]\d*$/.test(options.userId)?options.userId:''
 creditDraft.value=userId.value
 if(key==='users')userStatus.value=userStates.includes(options.status||'')?options.status!:''
 if(key==='refunds')refundStatus.value=refundStates.includes(options.status||'')?options.status!:''
 if(!panelPage()){
  page.value=options.page||1
  query.value=options.keyword||''
  if(key==='users')userKeyword.value=query.value
  else if(key==='refunds')refundKeyword.value=query.value
  else if(recordSearch.value)recordKeyword.value=query.value
 }
 if(remember)rememberLocation()
 void load()
 return true
}
function locationTarget(){
 return resolveRoute(typeof window==='undefined'?'':window.location.hash)
}
function currentOptions():RouteOptions{
 const key=tab.value
 if(active.value?.view==='operations')return {operation:operationPosition.value,page:operationPosition.value?.page}
 if(panelPage())return {}
 const keyword=key==='users'?userKeyword.value:key==='refunds'?refundKeyword.value:recordKeyword.value
 const status=key==='users'?userStatus.value:key==='refunds'?refundStatus.value:key==='trades'?tradeStatus.value:''
 return {page:page.value,status,keyword,type:key==='trades'?tradeType.value:undefined,userId:userId.value}
}
function rememberLocation(replace=false){
 if(typeof window==='undefined')return
 const target=routeHash(tab.value,currentOptions())
 if(window.location.hash!==target)window.history[replace?'replaceState':'pushState'](null,'',target)
}
function changeListPage(){
 revealList()
 rememberLocation(true)
 void load()
}
function syncLocation(){
 const target=locationTarget()
 if(!navigate(target.key,false,target))void load()
 rememberLocation(true)
}
function chooseAlgorithmSection(value:string){const page=algorithmPages.find(page=>page.section===value);if(page)navigate(page.key)}
function creditTitle(row:Row){return row.goodsTitle||row.title||'交易记录 #'+row.id}
const hasScoreSnapshots=computed(()=>tab.value==='credit'&&filtered.value.some(row=>typeof row.scoreBefore==='number'&&typeof row.scoreAfter==='number'))
function creditKind(row:Row){return ({FULFILLMENT:'履约记录',BREACH:'责任记录'} as Row)[row.eventType||row.type]||(row.changeType?label(row.changeType):'信用记录')}
function rowStatus(row:Row){
 if(tab.value==='trades'&&tradeType.value==='MEETUP'&&row.status==='AWAITING_MEETUP'&&row.cancelRequesterId)return label('CANCEL_PENDING')
 if(tab.value==='trades'&&tradeType.value==='ONLINE'&&(row.goodsType==='VIRTUAL'||row.deliveryMethod==='VIRTUAL'))return ({PAID:'待交付',SHIPPED:'待确认交付',DELIVERED:'待确认交付'} as Row)[row.status]||label(row.status);
 return label(row.status);
}

// 只保存一次返回所需的标识和筛选，不缓存详情、证据或表单。
interface RelatedLink {name:string;key:string;options:RouteOptions;record?:Row}
const sourceRecord=ref<{key:string;options:RouteOptions;record:Row}|null>(null)
const relatedLinks=computed(()=>{
 const d=detail.value,links:RelatedLink[]=[]
 if(!cloudAdmin||!d)return links
 const validId=(id:unknown)=>/^[1-9]\d*$/.test(String(id))
 const add=(name:string,key:string,options:RouteOptions,record?:Row)=>{
  if(canOpen(key))links.push({name,key,options,record})
 }
 if(tab.value==='trades'){
  const online=tradeType.value==='ONLINE'
  if(online&&d.orderNo){
   const lookup={operation:{page:1,filters:{keyword:d.orderNo}}}
   if(d.paymentStarted)add('查支付','payments',lookup)
   if(d.trackingNumber)add('查物流','logistics',lookup)
   add('查退款','refunds',{keyword:d.orderNo})
  }
  for(const item of Array.isArray(d.cases)?d.cases:[]){
   if(validId(item.id))add((online?'纠纷':'争议')+' #'+item.id,online?'disputes':'meetups',{},{id:item.id})
  }
  if(validId(d.buyerId))add('买家信用','credit',{userId:String(d.buyerId)})
  if(validId(d.sellerId))add('卖家信用','credit',{userId:String(d.sellerId)})
 }else if(['refunds','meetups','disputes','appeals'].includes(tab.value)){
  const meetup=tab.value==='meetups'||d.tradeType==='MEETUP'
  const id=d.tradeId??(meetup?d.reservationId:d.orderId)
  if(validId(id))add(meetup?'查看预约':'查看订单','trades',{type:meetup?'MEETUP':'ONLINE',keyword:d.orderNo||''},{id})
  else if(d.orderNo)add('查订单','trades',{keyword:d.orderNo})
 }
 return links
})
function openRelated(link:RelatedLink){
 if(!detail.value||!canOpen(link.key))return
 const {id,refundNo}=detail.value
 const source={key:tab.value,options:currentOptions(),record:{id,refundNo}}
 if(!navigate(link.key,true,link.options))return
 sourceRecord.value=source
 if(link.record)void inspect(link.record)
}
function returnToSource(){
 const source=sourceRecord.value
 if(source&&navigate(source.key,true,source.options))void inspect(source.record)
}
async function inspect(row:Row){
 if(selected.value?.id!==row.id||!drawer.value)detailSection.value='overview'
 const sequence=++detailSequence
 selected.value=row;detail.value=null;detailError.value='';drawer.value=true;detailBusy.value=true
 try{
  const paths:Row={users:'/users/'+encodeURIComponent(row.id),goods:'/goods/'+row.id,trades:'/admin/trades/'+tradeType.value+'/'+row.id,meetups:'/admin/meetups/cases/'+row.id,disputes:'/admin/disputes/'+row.id,refunds:'/admin/refunds/'+row.refundNo,appeals:'/admin/appeals/'+row.id}
  const result=paths[tab.value]?await api(paths[tab.value]):row
  if(sequence!==detailSequence || !drawer.value)return
  if(tab.value==='users'&&(!result||typeof result!=='object'||Array.isArray(result)||String(result.id)!==String(row.id)))throw new Error('用户资料响应异常，请重试')
  detail.value=result
 }catch(e){if(sequence===detailSequence && drawer.value)detailError.value=(e as Error).message}
 finally{if(sequence===detailSequence)detailBusy.value=false}
}
function begin(kind:string,row:Row){actionError.value='';selected.value=row;action.value=kind;Object.assign(form,{retryRevision:null,reason:'',result:'',penaltyType:'',responsibleUserId:undefined,refundAmount:row.amount||0,days:7})}
function reviewRefund(row:Row){
 if(actionBusy.value)return
 begin('refundApprove',row)
 if(cloudAdmin&&row.status==='PROCESSING')void submitAction()
}
async function refreshOpenDetail(row:Row){
 if(!drawer.value||(selected.value!==row&&detail.value!==row))return
 const refreshed=rows.value.find(item=>String(item.id)===String(row.id))
 if(error.value || (!refreshed&&['meetups','users'].includes(tab.value))){drawer.value=false;return}
 await inspect(refreshed||row)
}
async function submitAction(){if(actionBusy.value || !selected.value || !actionValid.value)return;const r=selected.value,version=sessionVersion.value;actionBusy.value=true;actionError.value='';try{
 switch(action.value){
 case 'approveGoods':case 'rejectGoods':await api('/goods/'+r.id+'/approve','POST',{approved:action.value==='approveGoods',rejectReason:form.reason});break
 case 'decide':await api('/admin/meetups/cases/'+r.id+'/decide','POST',{decision:form.result,penaltyType:form.result==='UPHELD'?form.penaltyType:undefined,reason:form.reason});break
 case 'meetupAppeal':await api('/admin/meetups/cases/'+r.id+'/appeal-review','POST',{result:form.result,note:form.reason});break
 case 'arbitrate':await api('/admin/disputes/'+r.id+'/arbitrate','POST',{disputeId:r.id,result:form.result,reason:form.reason,refundAmount:['FULL_REFUND','PARTIAL_REFUND'].includes(form.result)?form.refundAmount:undefined,penaltyType:form.penaltyType||undefined,responsibleUserId:form.penaltyType?form.responsibleUserId:undefined});break
 case 'refundApprove':{
  const operation=r.status!=='PROCESSING'?'approve':form.retryRevision==null?'check':'retry'
  const body=operation==='retry'?{operation,revision:form.retryRevision}:{operation}
  const result=await api('/admin/refunds/'+r.refundNo+'/approve','PUT',cloudAdmin?body:undefined)
  if(version!==sessionVersion.value||selected.value!==r||action.value!=='refundApprove')return
  if(cloudAdmin&&result?.status==='PROCESSING'){
   if(operation==='check'&&result.retryAllowed===true&&Number.isInteger(result.revision)){
    form.retryRevision=result.revision
    return
   }
   action.value=''
   ElMessage.warning('尚未收到退款回执，请稍后再核对')
   await load()
   if(version===sessionVersion.value)await refreshOpenDetail(r)
   return
  }
  break
 }
 case 'refundReject':await api('/admin/refunds/'+r.refundNo+'/reject?reason='+encodeURIComponent(form.reason),'PUT');break
 case 'appeal':await api('/admin/appeals/'+r.id+'/review','POST',{appealId:r.id,status:form.result,reviewComment:form.reason});break
 case 'ban':await api('/admin/users/ban','POST',{userId:r.id,days:form.days,reason:form.reason});break
 case 'unban':await api('/admin/users/'+r.id+'/unban','POST');break
 }
 if(version!==sessionVersion.value)return
 ElMessage.success('处理结果已保存');action.value='';await load();if(version===sessionVersion.value)await refreshOpenDetail(r)
 }catch(e){
  if(version!==sessionVersion.value)return
  actionError.value=(e as Error).message
  if(cloudAdmin&&action.value==='refundApprove'&&r.status==='PROCESSING'&&selected.value===r){
   // Never leave a retry token armed after an inconclusive channel response.
   form.retryRevision=null
   return
  }
  ElMessage.error(actionError.value)
  if(['refundApprove','arbitrate'].includes(action.value)){
   if(action.value==='refundApprove')action.value=''
   await load()
   if(version===sessionVersion.value)await refreshOpenDetail(r)
  }
 }finally{if(version===sessionVersion.value)actionBusy.value=false}}
async function claim(row:Row){const version=sessionVersion.value;try{await ElMessageBox.confirm('认领后由你负责审核证据与提交仲裁。','认领纠纷',{confirmButtonText:'确认认领',cancelButtonText:'取消'});if(version!==sessionVersion.value)return;await api('/admin/disputes/'+row.id+'/claim','POST');if(version!==sessionVersion.value)return;ElMessage.success('已认领');await load();if(version===sessionVersion.value)await refreshOpenDetail(row)}catch(e){if(version===sessionVersion.value&&e instanceof Error)ElMessage.error(e.message)}}
async function reviewEvidence(e:Row){const version=sessionVersion.value;const reason=evidenceNotes[e.id]||'',validity=evidenceValidity[e.id]||e.validity;if(!['VALID','INVALID','DOUBTFUL'].includes(validity)){ElMessage.warning('请选择证据受理结果');return}if(reason.trim().length<5){ElMessage.warning('请填写至少 5 字的受理说明');return}try{
 if(tab.value==='meetups')await api('/admin/meetups/evidence/'+e.id+'/review','POST',{validity,reason})
 else await api('/disputes/evidence/'+e.id+'/evaluate?validity='+validity+'&reason='+encodeURIComponent(reason),'POST')
 if(version!==sessionVersion.value)return
 ElMessage.success('证据受理结果已保存');await load();if(version===sessionVersion.value&&selected.value){const row=rows.value.find(x=>String(x.id)===String(selected.value?.id))||selected.value;await inspect(row)}
 }catch(err){if(version===sessionVersion.value)ElMessage.error((err as Error).message)}}
function fieldText(key:string,value:unknown){if(key==='channelVerified')return value===true?'已核验':'未核验';if(key==='eventType')return creditKind({eventType:value});if(key==='decision'&&[detail.value?.status,detail.value?.appealStatus].includes('OVERTURNED'))return '已撤销（原裁决：'+label(value)+'）';if(key.endsWith('At')||key.endsWith('Time')||key.endsWith('Deadline'))return date(value);if(['goodsType','creditStatus','deliveryMethod','targetType','penaltyType','appealStatus','decision','channel'].includes(key))return label(value);return typeof value==='object'?JSON.stringify(value):String(value)}
watch(drawer,open=>{if(!open){++detailSequence;detail.value=null;detailError.value='';detailBusy.value=false}}, {flush:'sync'})
watch(sessionVersion,()=>{
 recents.clear();operationPosition.value=undefined;menuOpen.value=false;menuSearch.value=''
 accessReady.value=false;accessError.value='';resetRefresh()
 ++loadSequence;++detailSequence;rows.value=[];total.value=0;account.value=null;error.value='';loading.value=false
 drawer.value=false;detail.value=null;detailError.value='';detailBusy.value=false;selected.value=null
 action.value='';actionBusy.value=false;page.value=1;query.value='';recordKeyword.value='';userStatus.value='';userKeyword.value='';refundStatus.value='';refundKeyword.value='';userId.value='';creditDraft.value='';expandedGroup.value=null
 for(const key of Object.keys(evidenceNotes))delete evidenceNotes[key]
 for(const key of Object.keys(evidenceValidity))delete evidenceValidity[key]
}, {flush:'sync'})
watch(tab,()=>{drawer.value=false}, {flush:'sync'})

function tradeNumber(row:Row){return row.orderNo||row.tradeNo||(tradeType.value==='MEETUP'?'预约 #'+row.id:'订单 #'+row.id)}
function caseReference(row:Row){
 if(tab.value==='meetups')return row.reservationId||row.tradeId?'预约 #'+(row.reservationId||row.tradeId):'—'
 return row.orderNo||(row.orderId||row.tradeId?'订单 #'+(row.orderId||row.tradeId):'—')
}
function mobileFields(row:Row){
 const fields:{label:string;value:unknown}[]=[]
 if(tab.value==='trades')fields.push({label:'交易编号',value:tradeNumber(row)},{label:'参与人',value:'买家 #'+row.buyerId+' / 卖家 #'+row.sellerId})
 else if(tab.value==='users'){
  fields.push({label:'用户编号',value:row.id})
  if(row.nickname&&row.username!==row.nickname)fields.push({label:'账号',value:row.username})
  if(row.banReason)fields.push({label:'处理原因',value:row.banReason})
 }else if(['meetups','disputes'].includes(tab.value)){
  fields.push({label:'关联交易',value:caseReference(row)},{label:'争议说明',value:row.descriptionSummary||row.description})
 }
 else if(tab.value==='credit'){
  fields.push({label:'记录类型',value:creditKind(row)})
  if(typeof row.scoreBefore==='number'&&typeof row.scoreAfter==='number')fields.push({label:'记账分数',value:row.scoreBefore+' → '+row.scoreAfter})
 }else if(row.orderNo)fields.push({label:'关联订单',value:row.orderNo})
 else if(row.reservationId)fields.push({label:'关联预约',value:'#'+row.reservationId})
 else if(row.targetType)fields.push({label:'处理对象',value:label(row.targetType)+' #'+row.targetId})
 if(['refunds','appeals'].includes(tab.value)&&row.reason)fields.push({label:'原因',value:row.reason})
 const value=listAmount(row)
 if(value!=null)fields.push({label:tab.value==='refunds'?'退款金额':'金额',value:amount(value)})
 return fields.filter(field=>field.value!=null&&field.value!=='')
}
const loginArtwork=ref<Row|null>(null);
const siteBrand=ref<Row>({siteName:'校园集市',logoUrl:'/static/branding/campus.svg',faviconUrl:'/static/branding/campus.svg'})
watch(()=>[siteBrand.value.siteName,accessReady.value,tab.value],()=>{
 if(typeof document!=='undefined')document.title=[accessReady.value?active.value?.name:'',siteBrand.value.siteName,'管理后台'].filter(Boolean).join(' · ')
},{immediate:true})
async function loadBranding(){try{const data=await api('/site/presentation');siteBrand.value=data.branding;loginArtwork.value=(data.banners||[]).find((item:Row)=>item.placement==='AUTH'&&item.imageUrl)||null;let icon=document.querySelector<HTMLLinkElement>('link[rel="icon"]');if(!icon){icon=document.createElement('link');icon.rel='icon';document.head.appendChild(icon)}icon.href=safeUrl(siteBrand.value.faviconUrl)}catch{}}
async function enterWorkspace(){
 const version=sessionVersion.value
 await initAccess()
 if(version!==sessionVersion.value||!session.value||accessError.value)return
 syncLocation()
 accessReady.value=true
}
function onHashChange(){if(accessReady.value&&session.value)syncLocation()}
onMounted(()=>{
 watch(sessionVersion,()=>{if(session.value)void enterWorkspace();else resetLogin()},{flush:'post'})
 menuMedia=window.matchMedia('(max-width:960px)');updateNavigationViewport();menuMedia.addEventListener('change',updateNavigationViewport);window.addEventListener('hashchange',onHashChange);window.addEventListener('keydown',focusSearch);void loadBranding();return session.value?enterWorkspace():newCaptcha()})
onBeforeUnmount(()=>{menuMedia?.removeEventListener('change',updateNavigationViewport);window.removeEventListener('hashchange',onHashChange);window.removeEventListener('keydown',focusSearch)})
</script>

<template>
 <main v-if="!session" class="login-page">
  <section class="login-intro" :class="{'has-artwork':loginArtwork}"><img v-if="loginArtwork" class="login-artwork" :src="safeUrl(loginArtwork.imageUrl)" alt="" fetchpriority="high"/><div class="brand"><img :src="safeUrl(siteBrand.logoUrl)" alt=""/><span>{{siteBrand.siteName}}</span></div><div class="login-intro-copy"><p class="eyebrow">运营管理</p><h1>{{siteBrand.siteName}}<span>运营工作台</span></h1><p>商品、交易与客户服务</p></div></section>
  <section class="login-card"><div class="login-form-wrap"><h2>管理员登录</h2><el-alert v-if="loginError" :title="loginError" type="error" :closable="false" show-icon />
   <el-form id="admin-login-form" name="campus-admin-login" autocomplete="on" label-position="top" @submit.prevent="signIn" v-if="loginStep==='password'">
    <el-form-item label="账号"><el-input id="admin-username" name="campus-admin-username" v-model="login.username" autocomplete="section-campusadmin username" placeholder="请输入管理员账号" size="large" /></el-form-item>
    <el-form-item label="密码"><el-input id="admin-password" name="campus-admin-password" v-model="login.password" type="password" show-password autocomplete="section-campusadmin current-password" placeholder="请输入密码" size="large" /></el-form-item>
    <el-form-item label="图片验证码"><div class="captcha"><el-input id="admin-captcha" name="captcha" autocomplete="off" v-model="login.captchaCode" placeholder="输入验证码" size="large" maxlength="8" /><button type="button" @click="newCaptcha" aria-label="刷新图片验证码" title="点击更换验证码"><img v-if="captcha.imageBase64" :src="captcha.imageBase64.startsWith('data:')?captcha.imageBase64:'data:image/png;base64,'+captcha.imageBase64" alt="验证码，点击刷新"><span v-else>重新获取</span></button></div></el-form-item>
    <el-button native-type="submit" type="primary" size="large" class="full" :loading="loginBusy">登录工作台</el-button>
   </el-form>
   <el-form v-else class="login-otp-form" label-position="top" @submit.prevent="signIn"><el-form-item label="动态验证码或恢复码"><el-input id="admin-otp" name="one-time-code" v-model="otp" autocomplete="one-time-code" maxlength="64" placeholder="输入认证器验证码，或未使用的恢复码" /></el-form-item><el-button native-type="submit" type="primary" class="full" :loading="loginBusy">验证登录</el-button><el-button class="login-otp-back" text :disabled="loginBusy" @click="resetLogin">返回账号登录</el-button></el-form>
   <a class="back-link" :href="publicHome">返回校园集市</a>
   </div>
  </section>
 </main>
 <main v-else-if="!accessReady" class="workspace-start">
  <el-alert v-if="accessError" title="工作台加载失败" type="error" :closable="false">
   <p>{{accessError}}</p><el-button @click="enterWorkspace">重试</el-button><el-button text @click="logout">退出</el-button>
  </el-alert>
  <template v-else><p role="status">正在打开工作台…</p><el-skeleton :rows="6" animated/></template>
 </main>
 <div v-else class="workspace" :class="{'is-nav-open':menuOpen}" @keydown.esc="menuOpen=false"><button v-if="menuOpen" class="nav-backdrop" aria-label="关闭管理导航" @click="menuOpen=false"/>
  <WorkspaceNavigation v-model="menuSearch" :brand="siteBrand.siteName" :logo="safeUrl(siteBrand.logoUrl)"
   :groups="navGroups" :current="currentGroup" :selected="menuSearch.trim()?tab:navigationKey" :expanded="groupOpen"
   @toggle="toggleGroup" @navigate="navigate" @confirm="openSearchHit" @focus-result="focusMenuResult"/>
  <div class="main-column" :inert="menuOpen&&compactNavigation?true:undefined"><header class="topbar"><div class="topbar-location"><el-button class="nav-toggle" text :icon="Menu" aria-label="打开管理导航" aria-controls="admin-navigation" :aria-expanded="menuOpen" @click="menuOpen=!menuOpen"/><b>管理后台</b><span v-if="currentGroup" class="topbar-context">{{currentGroup}}</span></div><div><RecentPages v-if="recentPages.length" :items="recentPages" @open="reopen"/><a class="visit-market" :href="publicHome+previewPath" target="_blank" rel="noopener"><el-icon><Shop/></el-icon>{{previewPath==='#/pages/home/index'?'查看前台':'查看对应前台页'}}</a><span class="user-badge">{{session.userInfo?.username?.slice(0,1).toUpperCase()}}</span><span>{{session.userInfo?.username}}</span><el-button text :icon="SwitchButton" @click="logout">退出</el-button></div></header>
   <main class="content"><div class="page-title"><div class="area-heading">
     <h1>{{areaPages.length>1?areaTitle:active.name}}</h1>
     <nav v-if="areaPages.length>1" class="area-switch" :aria-label="areaTitle">
      <button v-for="item in areaPages" :key="item.key" type="button" :aria-current="item.key===tab?'page':undefined" @click="switchArea(item.key)">{{item.name}}</button>
     </nav>
    </div><div class="page-actions"><el-popover placement="bottom-end" :width="320" trigger="click"><template #reference><el-button class="page-help" text circle :icon="QuestionFilled" aria-label="使用说明"/></template><p class="page-help-copy">{{active.note}}</p></el-popover><el-button v-if="!['delivery-import','ai-configuration'].includes(tab)&&(tab!=='credit'||!!userId)" :icon="Refresh" @click="refreshView" :loading="loading||refreshing" :aria-busy="loading||refreshing">刷新</el-button></div></div>
    <el-alert v-if="accessError" title="权限列表加载失败" type="error" :closable="false"><span>{{accessError}}</span> <el-button link @click="refreshView">重试</el-button></el-alert>
    <el-button v-if="sourceRecord&&canOpen(sourceRecord.key)" class="return-record" plain @click="returnToSource">返回{{pageByKey.get(sourceRecord.key)?.name}}详情</el-button>
    <WorkspacePanel v-if="active.view!=='list'" :key="tab+'-'+sessionVersion" :page="active" :revision="revision" v-model:position="operationPosition"
     :support-allowed="supportAllowed" @changed="loadBranding" @navigate="dashboardNavigate" @placement="placement=$event"
     @section-change="chooseAlgorithmSection" @configure="configureSupportModel"/>
    <template v-else>
    <div v-if="tab==='credit'" class="credit-summary"><div><label class="muted" for="credit-user">用户编号</label><div class="search-user"><el-input id="credit-user" :model-value="creditDraft" inputmode="numeric" placeholder="请输入用户编号" clearable @input="editCredit" @keyup.enter="searchCredit"/><el-button type="primary" :loading="loading" @click="searchCredit">查询</el-button></div></div><el-button v-if="canOpen('users')" text @click="navigate('users')">{{userId?'按账号切换用户':'按账号查找用户'}}</el-button><CreditEvidenceSummary v-if="account" :account="account"/></div>
    <el-alert v-if="tab==='credit'&&!userId&&error" type="error" :title="error" :closable="false" show-icon/>
    <section v-if="tab!=='credit'||userId" class="table-card admin-register"><div v-if="tab==='users'||tab==='refunds'||tab==='trades'||rows.length||recordKeyword" class="table-toolbar"><div class="toolbar-label"><template v-if="tab==='trades'">
      <el-segmented :model-value="tradeType" :options="[{label:'线上订单',value:'ONLINE'},{label:'线下预约',value:'MEETUP'}]" @change="changeTradeType"/>
      <el-select class="trade-status-filter" :model-value="tradeStatus" aria-label="交易状态" placeholder="全部状态" clearable @change="changeTradeStatus">
       <el-option v-for="state in tradeStates[tradeType]" :key="state" :label="state==='AWAITING_MEETUP'?'待见面（含协商取消）':label(state)" :value="state"/>
      </el-select>
     </template><span v-if="!loading&&!error&&(total||pageFiltered)" class="result-count">{{listCaption}}</span></div><div v-if="tab==='users'" class="user-filters"><el-input v-model="query" :prefix-icon="Search" aria-label="搜索用户账号" placeholder="搜索账号" clearable @keyup.enter="searchUsers" @clear="searchUsers"/><el-select v-model="userStatus" aria-label="用户状态" clearable placeholder="全部状态" @change="searchUsers"><el-option label="正常" value="ACTIVE"/><el-option label="已封禁" value="BANNED"/><el-option label="已注销" value="DELETED"/></el-select><el-button :loading="loading" @click="searchUsers">查询</el-button><el-button v-if="serverFiltered" :disabled="loading" @click="resetSearch">清除筛选</el-button></div><div v-else-if="tab==='refunds'" class="user-filters"><el-input v-model="query" :prefix-icon="Search" aria-label="搜索退款单号或订单号" placeholder="搜索退款单号或订单号" clearable @keyup.enter="searchRefunds" @clear="searchRefunds"/><el-select v-model="refundStatus" aria-label="退款状态" clearable placeholder="全部状态" @change="searchRefunds"><el-option v-for="state in refundStates" :key="state" :label="label(state)" :value="state"/></el-select><el-button :loading="loading" @click="searchRefunds">查询</el-button><el-button v-if="serverFiltered" :disabled="loading" @click="resetSearch">清除筛选</el-button></div>
     <form v-else-if="recordSearch" class="user-filters" @submit.prevent="searchRecords">
      <el-input v-model="query" :prefix-icon="Search" aria-label="搜索全部记录" :placeholder="searchHint" maxlength="100" clearable @clear="searchRecords"/>
      <el-button native-type="submit" :loading="loading">查询</el-button>
      <el-button v-if="serverFiltered" :disabled="loading" @click="resetSearch">清除筛选</el-button>
     </form>
     <el-input v-else-if="rows.length" v-model="query" :prefix-icon="Search" aria-label="查找当前页记录" :placeholder="total>20?'查找当前页记录':'查找记录'" clearable class="table-search" /></div>
     <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon><el-button v-if="tab!=='credit'||userId" link @click="load">重试</el-button></el-alert>
     <div v-if="!loading&&!error&&!filtered.length" class="list-blank" role="status">
      <span>{{pageFiltered?'当前页没有匹配的记录':serverFiltered?'没有符合筛选条件的记录':tab==='credit'?'该用户暂无信用流水':tab==='appeals'?'暂无待复核申请':tab==='trades'?(tradeType==='ONLINE'?'暂无线上订单':'暂无线下预约'):'暂无记录'}}</span>
      <el-button v-if="pageFiltered" @click="query=''">清空搜索</el-button>
      <el-button v-else-if="!recordSearch&&tab==='trades'&&tradeStatus" @click="resetSearch">清除筛选</el-button>
     </div>
     <template v-if="!error&&(loading||filtered.length)">
     <RecordCards :rows="filtered" :fields="mobileFields" :status="rowStatus" :busy="loading" action-label="查看详情" @inspect="inspect"><template v-if="tab==='users'&&canOpen('credit')" #actions="{row}"><el-button text @click="openCredit(row)">信用流水</el-button></template></RecordCards>
     <el-table class="record-responsive-table" :data="filtered" v-loading="loading" row-key="id" style="width:100%" empty-text="正在加载…">
      <el-table-column v-if="tab==='goods'" label="商品" min-width="250"><template #default="{row}"><div class="goods-cell"><img v-if="goodsImage(row)" :src="goodsImage(row)" alt="商品图"/><div v-else class="thumb-placeholder">闲</div><div><b>{{row.title}}</b><small>商品 #{{row.id}} · {{row.sellerUsername || row.sellerNickname || '卖家 #'+row.sellerId}}</small></div></div></template></el-table-column>
      <template v-if="tab==='trades'"><el-table-column label="交易编号" min-width="170"><template #default="{row}">{{tradeNumber(row)}}</template></el-table-column><el-table-column prop="title" label="商品" min-width="190"/><el-table-column label="参与人" width="170"><template #default="{row}"><div>买家 #{{row.buyerId}}</div><small class="muted">卖家 #{{row.sellerId}}</small></template></el-table-column></template>
      <template v-if="tab==='meetups'"><el-table-column label="案件 / 预约" width="150"><template #default="{row}"><b>案件 #{{row.id}}</b><small class="block muted">{{caseReference(row)}}</small></template></el-table-column><el-table-column prop="description" label="争议说明" min-width="260" show-overflow-tooltip/><el-table-column label="申诉" width="100"><template #default="{row}">{{label(row.appealStatus)}}</template></el-table-column></template>
      <template v-if="tab==='disputes'"><el-table-column prop="disputeCode" label="纠纷编号" min-width="160"/><el-table-column label="订单编号" min-width="180"><template #default="{row}">{{caseReference(row)}}</template></el-table-column><el-table-column prop="descriptionSummary" label="争议说明" min-width="200" show-overflow-tooltip/></template>
      <template v-if="tab==='refunds'"><el-table-column prop="refundNo" label="退款单号" min-width="190"/><el-table-column prop="orderNo" label="订单编号" min-width="180"/><el-table-column prop="reason" label="退款原因" min-width="180" show-overflow-tooltip/></template>
      <template v-if="tab==='appeals'"><el-table-column prop="id" label="申诉编号" width="100"/><el-table-column prop="userId" label="用户编号" width="100"/><el-table-column label="申诉对象" width="150"><template #default="{row}">{{label(row.targetType)}} #{{row.targetId}}</template></el-table-column><el-table-column prop="reason" label="申诉原因" min-width="240" show-overflow-tooltip/></template>
      <template v-if="tab==='users'"><el-table-column prop="id" label="用户编号" width="100"/><el-table-column prop="username" label="账号" min-width="160"/><el-table-column label="昵称" min-width="145"><template #default="{row}">{{row.nickname||'—'}}</template></el-table-column><el-table-column v-if="filtered.some(r=>r.banReason)" prop="banReason" label="处理原因" min-width="160" show-overflow-tooltip/></template>
      <template v-if="tab==='credit'"><el-table-column label="商品" min-width="200"><template #default="{row}">{{creditTitle(row)}}</template></el-table-column><el-table-column label="记录类型" width="130"><template #default="{row}">{{creditKind(row)}}</template></el-table-column><el-table-column label="状态" width="125"><template #default="{row}"><el-tag :type="tone(row.status)">{{rowStatus(row)}}</el-tag></template></el-table-column><el-table-column v-if="hasScoreSnapshots" label="记账分数" width="130"><template #default="{row}"><template v-if="typeof row.scoreBefore==='number'&&typeof row.scoreAfter==='number'">{{row.scoreBefore}} → {{row.scoreAfter}}</template><span v-else>—</span></template></el-table-column></template>
      <el-table-column v-if="['goods','trades','disputes','refunds'].includes(tab)" :label="tab==='refunds'?'退款金额':'金额'" width="110" align="right"><template #default="{row}"><b>{{amount(listAmount(row))}}</b></template></el-table-column>
      <el-table-column v-if="tab!=='credit'" label="状态" width="125"><template #default="{row}"><el-tag :type="tone(row.status)" effect="light">{{rowStatus(row)}}</el-tag></template></el-table-column>
      <el-table-column label="创建时间" min-width="170"><template #default="{row}">{{date(row.createdAt)}}</template></el-table-column>
      <el-table-column label="操作" :width="tab==='users'&&canOpen('credit')?174:110" fixed="right"><template #default="{row}"><el-button link type="primary" @click="inspect(row)">查看详情</el-button><el-button v-if="tab==='users'&&canOpen('credit')" link @click="openCredit(row)">信用流水</el-button></template></el-table-column>
     </el-table>
     </template>
     <div v-if="total>20" class="table-footer"><span>第 {{page}} / {{Math.ceil(total/20)}} 页</span><el-pagination :pager-count="5" v-model:current-page="page" :page-size="20" :total="total" layout="prev, pager, next" @current-change="changeListPage" /></div>
    </section>
    </template>
   </main>
  </div>
 </div>
 <el-drawer v-model="drawer" :title="active.name+' · 详情'" size="min(720px, 100vw)" destroy-on-close>
  <el-skeleton v-if="detailBusy" :rows="8" animated aria-label="正在加载详情" />
  <el-alert v-else-if="detailError" title="详情加载失败" type="error" :closable="false" show-icon><p>{{detailError}}</p><el-button @click="selected&&inspect(selected)">重新加载</el-button></el-alert>
  <div v-else-if="detail" class="detail-body"><div class="detail-heading"><h2>{{(tab==='users'&&(detail.nickname || detail.username)) || detail.title || detail.goodsTitle || detail.orderNo || detail.refundNo || ('记录 #'+detail.id)}}</h2><el-tag :type="tone(detail.status)">{{tab==='trades'?rowStatus(detail):detail.statusLabel || label(detail.status || detail.changeType)}}</el-tag></div>

   <nav v-if="relatedLinks.length" class="record-links" aria-label="关联记录">
    <el-button v-for="link in relatedLinks" :key="link.name" plain @click="openRelated(link)">{{link.name}}</el-button>
   </nav>
   <el-tabs v-model="detailSection" class="detail-navigation" aria-label="详情分类"><el-tab-pane label="基本信息" name="overview">
   <section v-if="tab==='users'" class="user-profile-summary"><el-avatar :size="58" :src="safeUrl(detail.avatar)">{{String(detail.nickname||detail.username||'用户').slice(0,1)}}</el-avatar><div><b>{{detail.username}}</b><small>用户 #{{detail.id}}</small></div><el-button v-if="canOpen('credit')" @click="openCredit(detail)">查看履约信用</el-button></section>
   <div v-if="showMeetupConfirmation" class="confirmation-grid"><div :class="{done:detail.buyerConfirmed}"><el-icon><CircleCheck/></el-icon> 买家{{detail.buyerConfirmed?'已确认收货':'待确认收货'}}</div><div :class="{done:detail.sellerConfirmed}"><el-icon><CircleCheck/></el-icon> 卖家{{detail.sellerConfirmed?'已确认交付并收款':'待确认交付并收款'}}</div></div>
   <div v-if="imageUrls.length" class="detail-images"><ProtectedImage v-for="url in imageUrls" :key="url" :src="url" /></div>
   <dl class="detail-list"><template v-if="tab==='refunds'"><dt>退款金额</dt><dd><strong>{{amount(refundValue(detail))}}</strong></dd></template><template v-for="[key,name] in details" :key="key"><dt>{{tab==='credit'&&key==='reason'?'变动原因':name}}</dt><dd>{{fieldText(key,detail[key])}}</dd></template></dl>
   <template v-if="detail.reviews?.length"><h3>双方评价</h3><article class="evidence-card" v-for="(review,index) in detail.reviews" :key="index"><el-rate :model-value="Number(review.stars ?? review.rating ?? 0)" disabled/><p>{{review.content || '未填写文字评价'}}</p></article></template>
   </el-tab-pane><el-tab-pane v-if="attachmentUrls.length||refundEvidenceFields.length||evidenceList.length" label="证据材料" name="evidence">
   <section v-if="attachmentUrls.length"><h3>附件材料</h3><p v-for="(url,index) in attachmentUrls" :key="url"><span>附件 {{index+1}}</span><ProtectedImage :src="url" /></p></section>
   <section v-if="refundEvidenceFields.length"><h3>退款补充说明</h3><dl class="detail-list"><template v-for="[key,value] in refundEvidenceFields" :key="key"><dt>{{({description:'说明',note:'备注',notes:'备注',text:'说明'} as Row)[key] || key}}</dt><dd>{{fieldText(key,value)}}</dd></template></dl></section>
   <section v-if="evidenceList.length"><h3>证据材料</h3><article v-for="e in evidenceList" :key="e.id" class="evidence-card"><div class="evidence-head"><b>证据 #{{e.id}}</b><el-tag size="small">{{label(e.validity || 'PENDING')}}</el-tag></div><ProtectedImage v-if="safeUrl(e.url || e.fileUrl)" :src="e.url || e.fileUrl" /><p>{{e.description}}</p><small class="muted">{{e.reviewReason || e.validityReason || '尚未受理'}}</small><div v-if="['meetups','disputes'].includes(tab)" class="evidence-review"><el-select v-model="evidenceValidity[e.id]" placeholder="受理结果"><el-option label="有效" value="VALID"/><el-option label="无效" value="INVALID"/><el-option label="待核实" value="DOUBTFUL"/></el-select><el-input v-model="evidenceNotes[e.id]" placeholder="受理依据，至少 5 字"/><el-button @click="reviewEvidence(e)">保存</el-button></div></article></section>
   </el-tab-pane><el-tab-pane v-if="detail.negotiations?.length||detail.arbitration||detail.timeline?.length||detail.events?.length" label="处理记录" name="history">
   <section v-if="detail.negotiations?.length"><h3>双方协商记录</h3><article class="evidence-card" v-for="item in detail.negotiations" :key="item.id"><b>{{item.senderNickname || ('用户 #'+item.senderId)}}</b><small class="muted"> · {{date(item.createdAt)}}</small><p>{{item.content}}</p><p v-if="item.proposedRefundAmount!=null">退款提议：{{amount(item.proposedRefundAmount)}} · {{label(item.proposalStatus)}}</p><p v-if="item.responseNote">{{item.responseNote}}</p></article></section>
   <section v-if="detail.arbitration"><h3>仲裁记录</h3><article class="evidence-card"><b>{{label(detail.arbitration.result)}}</b><p>{{detail.arbitration.reason}}</p><p v-if="detail.arbitration.refundAmount!=null">裁定退款：{{amount(detail.arbitration.refundAmount)}}</p><p>{{detail.arbitration.executionNote}}</p></article></section>
   <section v-if="detail.timeline?.length || detail.events?.length"><h3>处理记录</h3><el-timeline><el-timeline-item v-for="(item,index) in (detail.timeline || detail.events)" :key="index" :timestamp="date(item.createdAt)">{{item.note || item.description || item.content || item.action}}</el-timeline-item></el-timeline></section>
   </el-tab-pane></el-tabs>

  </div>
  <template v-if="detail&&!detailBusy&&!detailError&&['goods','meetups','disputes','refunds','appeals','users'].includes(tab)" #footer>
   <div class="drawer-actions">
    <template v-if="tab==='goods'&&detail.status==='PENDING'"><el-button @click="begin('rejectGoods',detail)">驳回并说明</el-button><el-button type="primary" @click="begin('approveGoods',detail)">审核通过</el-button></template>
    <template v-if="tab==='meetups'"><el-button v-if="detail.status==='PENDING'" type="primary" @click="begin('decide',detail)">提交裁决</el-button><el-button v-if="detail.appealStatus==='PENDING'" type="primary" @click="begin('meetupAppeal',detail)">复核申诉</el-button></template>
    <template v-if="tab==='disputes'"><el-button v-if="detail.status==='PENDING_ARBITRATION'" @click="claim(detail)">认领纠纷</el-button><el-button v-if="canArbitrate(detail)" type="primary" @click="begin('arbitrate',detail)">提交仲裁</el-button><span v-else-if="detail.status==='ARBITRATING'">由认领人处理</span></template>
    <template v-if="canApproveRefund"><el-button v-if="canRejectRefund" @click="begin('refundReject',detail)">驳回申请</el-button><el-button type="primary" :disabled="actionBusy" @click="reviewRefund(detail)">{{detail.status==='PROCESSING'?'核对原退款单':detail.status==='FAILED'?'重试原退款单':'审批并退款'}}</el-button></template>
    <el-button v-if="tab==='appeals'&&['PENDING','REVIEWING','UNDER_REVIEW'].includes(detail.status)" type="primary" @click="begin('appeal',detail)">审核申诉</el-button>
    <template v-if="tab==='users'"><el-button v-if="detail.status==='BANNED'" @click="begin('unban',detail)">解除封禁</el-button><el-button v-else type="danger" plain @click="begin('ban',detail)">违规封禁</el-button></template>
   </div>
  </template>
 </el-drawer>
 <el-dialog :model-value="!!action" :title="actionTitle" width="min(560px, 94vw)" :close-on-click-modal="!actionBusy" :close-on-press-escape="!actionBusy" :show-close="!actionBusy" @update:model-value="!actionBusy&&(action='')">
  <el-alert v-if="actionError" type="error" :closable="false" :title="actionError" role="alert"/>
  <el-alert v-if="action==='ban'||action==='unban'" :type="action==='ban'?'warning':'info'" :closable="false"
    :title="(selected?.username||selected?.nickname||'用户')+' · #'+selected?.id"
    :description="action==='unban'?'解除后，该账号可重新登录。':form.days===0?'永久封禁，需手动解除。':'封禁将立即退出该账号的所有会话。'"/>
  <el-alert v-if="action==='approveGoods'" type="info" :closable="false" :title="(selected?.title||'商品')+' · #'+selected?.id"/>
  <el-alert v-if="action==='refundApprove'" type="warning" :closable="false" :title="refundSummary" :description="'退款单 '+selected?.refundNo+(form.retryRevision!=null?'。暂无成功回执，确认后将按原单号重试。':'')"/>

  <el-form label-position="top" @submit.prevent="submitAction">
   <el-form-item v-if="action==='decide'" label="裁决结果"><el-select v-model="form.result"><el-option label="投诉成立，记录违规" value="UPHELD"/><el-option label="投诉不成立" value="REJECTED"/><el-option label="证据不足" value="INSUFFICIENT"/></el-select></el-form-item>
   <el-form-item v-if="action==='meetupAppeal'" label="复核结果"><el-select v-model="form.result"><el-option label="申诉成立，撤销处罚" value="OVERTURNED"/><el-option label="维持原裁决" value="MAINTAINED"/></el-select></el-form-item>
   <el-form-item v-if="action==='appeal'" label="审核结果"><el-select v-model="form.result"><el-option label="申诉成立" value="APPROVED"/><el-option label="驳回申诉" value="REJECTED"/></el-select></el-form-item>
   <el-form-item v-if="action==='arbitrate'" label="仲裁结果"><el-select :model-value="form.result" @change="changeRefundResult"><el-option label="全额退款" value="FULL_REFUND"/><el-option label="部分退款" value="PARTIAL_REFUND" :disabled="partialMax<0.01"/><el-option label="驳回申请" value="REJECT"/><el-option label="需要补充证据" value="NEED_MORE_EVIDENCE"/></el-select></el-form-item>
   <el-form-item v-if="action==='decide'&&form.result==='UPHELD'||action==='arbitrate'" label="违规类型"><el-select v-model="form.penaltyType" clearable placeholder="仅在明确判责时填写"><el-option label="爽约" value="NO_SHOW"/><el-option label="描述不符" value="MISMATCH"/></el-select></el-form-item>
   <el-form-item v-if="action==='arbitrate'&&form.penaltyType" label="责任用户编号"><el-select v-model="form.responsibleUserId"><el-option :label="'发起人 #'+selected?.initiatorId" :value="String(selected?.initiatorId)"/><el-option :label="'被投诉人 #'+selected?.respondentId" :value="String(selected?.respondentId)"/></el-select></el-form-item>
   <el-form-item v-if="action==='arbitrate'&&['FULL_REFUND','PARTIAL_REFUND'].includes(form.result)" label="退款金额"><strong v-if="form.result==='FULL_REFUND'">{{amount(selected?.amount)}}</strong><el-input-number v-else v-model="form.refundAmount" :min="0.01" :max="partialMax" :step="0.01" :precision="2" :placeholder="'最多 '+amount(partialMax)"/></el-form-item>
   <el-form-item v-if="action==='ban'" label="封禁天数（0 为永久）"><el-input-number v-model="form.days" :min="0" :max="3650" :precision="0"/></el-form-item>
   <el-form-item v-if="needsReason" :label="action==='arbitrate'?'处理依据（至少 20 字）':'处理依据（至少 5 字）'"><el-input v-model="form.reason" type="textarea" :rows="4" :maxlength="['rejectGoods','ban'].includes(action)?200:500" show-word-limit placeholder="说明核实了哪些事实，以及作出该结论的依据"/></el-form-item>
  </el-form>
  <template #footer><el-button :disabled="actionBusy" @click="action=''">取消</el-button><el-button type="primary" :loading="actionBusy" :disabled="!actionValid" @click="submitAction">{{confirmLabel}}</el-button></template>
 </el-dialog>
</template>

<style scoped>
.user-filters{display:flex;align-items:center;gap:8px;min-width:0;flex:1;max-width:540px}.user-filters>.el-input{flex:1;min-width:160px}.user-filters>.el-select{width:125px;flex-shrink:0}.user-profile-summary{display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:16px;background:var(--brand-canvas);border-radius:10px;margin-bottom:22px}.user-profile-summary>div{flex:1;min-width:100px}.user-profile-summary small{display:block;color:var(--brand-muted);margin-top:5px}.user-profile-summary .el-button+.el-button{margin-left:0}@media(max-width:720px){.user-filters{flex-wrap:wrap;max-width:100%;width:100%}.user-filters>.el-input{flex-basis:100%}.user-filters>.el-select{flex:1}.user-profile-summary .el-button{margin:0}}
</style>
