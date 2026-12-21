import type { Component } from 'vue'
import { Shop, Tickets, Warning, Refresh, User, Medal, Search, CircleCheck, ChatLineSquare, DataAnalysis, Grid, School, PriceTag, Key, Wallet, Van, Bell, Document, Star, Picture } from '@element-plus/icons-vue'
import { resources } from './resources.ts'

export type PageView = 'list'|'operations'|'dashboard'|'site'|'algorithms'|'knowledge'|'support'|'ai'|'delivery'|'research'|'services'|'community'
export interface WorkspacePage {
 key:string
 name:string
 icon:Component
 note:string
 view:PageView
 permission:string
 parent?:string
 section?:string
 aliases?:string
 mode?:string
}

function resource(key:string,icon:Component,aliases?:string):WorkspacePage {
 const {name,note,permission}=resources[key]
 return {key,icon,aliases,name,note,permission,view:'operations'}
}

// A child is addressable directly but shares the parent's sidebar entry.
const sections:{name:string;icon:Component;items:WorkspacePage[]}[]=[
 {name:'工作概览',icon:DataAnalysis,items:[
  {key:'dashboard',name:'数据概览',icon:DataAnalysis,note:'掌握发布、交易与待办情况，快速进入处理流程。',view:'dashboard',permission:'system:statistics:view'}
 ]},
 {name:'前台内容',icon:Picture,items:[
  {key:'presentation',name:'网站品牌',icon:Picture,note:'设置网站名称、页头与页脚标志、浏览器标签图标。',view:'site',permission:'system:config:view',aliases:'首页 logo 页脚 站点 图标',mode:'branding'},
  {key:'promotions',name:'宣传内容',icon:Picture,note:'按展示位置管理首页、登录页和社区的宣传内容。',view:'site',permission:'system:config:view',aliases:'首页 轮播 精选 橱窗 横幅 宣传片 登录页',mode:'banners'},
  {key:'community',name:'社区动态',icon:ChatLineSquare,note:'查看学生上传的商品实拍与视频，审核后展示到校园社区。',view:'community',permission:'system:post:approve',aliases:'首页 校园视频 校园动态 帖子'},
  resource('categories',Grid,'首页 热门分类 集市 分类探索'),
  resource('tags',PriceTag)
 ]},
 {name:'商品与交易',icon:Shop,items:[
  resource('inventory',Shop,'闲置集市 我的发布 发布闲置'),
  {key:'trades',name:'交易订单',icon:Tickets,note:'查看线上订单、线下预约和双方交付进度。',view:'list',permission:'system:order:view',aliases:'线上订单 线下预约 消息与预约 我的订单'},
  resource('payments',Wallet),
  resource('logistics',Van),
  {key:'delivery-priority',section:'external',name:'交付排序',icon:Van,note:'使用公开订单数据计算关注顺序，分数不用于信誉扣分。',view:'delivery',permission:'system:config:view',mode:'operations'},
  {key:'delivery-check',section:'deliveryCheck',name:'单笔交付测试',icon:Van,note:'选择公开订单或填写真实特征，单独检查模型输出。',view:'delivery',permission:'system:config:view',mode:'single',parent:'delivery-priority'}
 ]},
 {name:'信誉与售后',icon:Medal,items:[
  {key:'refunds',name:'退款处理',aliases:'退款售后',icon:Refresh,note:'查看退款凭证与渠道结果，失败时使用原退款单重试。',view:'list',permission:'system:order:view'},
  {key:'disputes',name:'线上纠纷',icon:ChatLineSquare,note:'跟进协商与仲裁；未解决的争议会暂停交易完成和信用结算。',view:'list',permission:'system:dispute:view',aliases:'争议'},
  {key:'meetups',name:'预约争议',icon:Warning,note:'核对预约证据、说明裁决依据，处理后续申诉。',view:'list',permission:'system:dispute:view'},
  {key:'appeals',name:'申诉复核',icon:CircleCheck,note:'重新核对证据，成立的申诉撤销相应信用处罚并保留流水。',view:'list',permission:'system:appeal:view',aliases:'改判'},
  resource('reports',Warning),
  {key:'credit',name:'信用流水',icon:Medal,note:'按用户核对衰减信用、证据量及记账快照。评价星级独立于信用分。',view:'list',permission:'system:order:view',aliases:'信誉 履约'},
  resource('reviews',Star),
  {key:'risk-reviews',section:'risk',name:'风险复核',icon:Warning,note:'查看交易核验记录，核对依据后提交复核结果。',view:'algorithms',permission:'system:config:view',aliases:'独立复核 风险 核验'}
 ]},
 {name:'消息与客服',icon:ChatLineSquare,items:[
  resource('notifications',Bell,'系统通知'),
  {key:'support',name:'客服会话',icon:ChatLineSquare,note:'查看真实咨询记录，接管人工会话，并管理 AI 客服接待开关。',view:'support',permission:'system:config:view',mode:'inbox'},
  {key:'support-settings',name:'接待设置',icon:ChatLineSquare,note:'设置 AI 自动接待，查看模型是否可用。',view:'support',permission:'system:config:view',mode:'settings'},
  {key:'knowledge',name:'知识文档',icon:Document,note:'上传平台资料，核对索引与检索证据，发布后提供给交易助手与客服。',view:'knowledge',permission:'system:config:view',mode:'documents'},
  {key:'knowledge-search',name:'检索测试',icon:Search,note:'输入问题，检查助手能够检索到的已发布文档。',view:'knowledge',permission:'system:config:view',mode:'search'},
  {key:'platform-rules',section:'rules',name:'平台规则',icon:Document,note:'查看助手引用的交易与信誉规则。',view:'algorithms',permission:'system:config:view'}
 ]},
 {name:'模型管理',icon:DataAnalysis,items:[
  {key:'risk-training',section:'model',name:'风险模型',icon:DataAnalysis,note:'查看样本积累进度，在条件满足后训练并验证风险模型。',view:'algorithms',permission:'system:config:view',aliases:'履约 训练 样本 校准'},
  {key:'delivery-models',section:'models',name:'交付模型',icon:DataAnalysis,note:'查看已保存版本，启用或停用交付排序模型。',view:'delivery',permission:'system:config:view',mode:'versions'},
  {key:'delivery-import',section:'deliveryImport',name:'导入交付模型',icon:DataAnalysis,note:'上传训练结果文件，导入后返回版本列表启用。',view:'research',permission:'system:config:view',mode:'import',parent:'delivery-models'},
  {key:'delivery-report',section:'deliveryReport',name:'交付模型报告',icon:DataAnalysis,note:'查看最新导入模型的评估、推理核验和数据来源。',view:'research',permission:'system:config:view',mode:'report',parent:'delivery-models'},
  {key:'link-safety-model',section:'links',name:'链接识别模型',icon:Warning,note:'独立管理站外链接识别，查看来源与验证记录。',view:'algorithms',permission:'system:config:view'},
  {key:'ai-settings',section:'assistant',name:'AI 接入设置',icon:ChatLineSquare,note:'配置助手使用的模型接口，测试通过后启用。',view:'ai',permission:'system:config:view',aliases:'助手 模型接口',mode:'overview'},
  {key:'ai-configuration',section:'aiConfigure',name:'AI 配置与测试',icon:ChatLineSquare,note:'保存配置、测试连接，通过后启用模型。',view:'ai',permission:'system:config:view',mode:'configure',parent:'ai-settings'}
 ]},
 {name:'用户与系统',icon:User,items:[
  {key:'users',name:'用户管理',icon:User,note:'按明确违规事实处理账号，并保留处理原因。',view:'list',permission:'system:user:view'},
  resource('campuses',School),
  resource('roles',Key),
  {key:'service-settings',section:'services',name:'外部服务',icon:Grid,note:'检查邮件、地图、支付和物流服务。',view:'services',permission:'system:config:view'},
  resource('logs',Document)
 ]}
]

export const pages=sections.flatMap(group=>group.items)
export const pageByKey=new Map(pages.map(page=>[page.key,page]))
// 先按账号权限筛选，再合并侧栏。只授权物流或申诉时也能直达，不依赖其他页面的权限。
const areas=[
 {name:'网站展示',keys:['promotions','presentation']},
 {name:'分类与标签',keys:['categories','tags']},
 {name:'订单与交付',keys:['trades','payments','logistics']},
 {name:'纠纷与申诉',keys:['disputes','meetups','appeals']},
 {name:'客服接待',keys:['support','support-settings']},
 {name:'助手知识库',keys:['knowledge','knowledge-search','platform-rules']}
]
type Access=(key:string)=>boolean
const areaOf=(key:string)=>areas.find(area=>area.keys.includes(key))
export function workArea(key:string,allowed:Access){
 const area=areaOf(key)
 return area?area.keys.filter(allowed).map(id=>pageByKey.get(id)!):[]
}
export function workMenu(allowed:Access,search=''){
 const term=search.trim().toLowerCase()
 return sections.map(group=>{
  const items:WorkspacePage[]=[]
  for(const item of group.items){
   if(!allowed(item.key))continue
   const area=areaOf(item.key)
   if(term){
    if([group.name,item.name,item.aliases,area?.name].some(s=>s?.toLowerCase().includes(term)))items.push(item)
   }else if(!item.parent){
    if(!area)items.push(item)
    else {
     const links=workArea(item.key,allowed)
     if(links[0]?.key===item.key)items.push(links.length===1?item:{...item,name:area.name})
    }
   }
  }
  return {...group,items}
 })
}
export const groups=workMenu(()=>true)

const storefront:Record<string,string>={
 community:'community/index',categories:'home/categories',tags:'search/index',inventory:'search/index',
 notifications:'notifications/index',trades:'orders/index',payments:'orders/index',logistics:'orders/index',
 refunds:'refunds/index',disputes:'disputes/index',meetups:'disputes/index',appeals:'disputes/index',
 credit:'credit/index',support:'support/index','support-settings':'support/index',
 knowledge:'assistant/index','knowledge-search':'assistant/index','platform-rules':'assistant/index',
 users:'mine/index'
}
const campaigns:Record<string,string>={COMMUNITY:'community/index',MESSAGES:'messages/index',AUTH:'auth/index'}
export function storefrontPath(key:string,mode?:string){
 if(key==='promotions'&&mode&&campaigns[mode])return '#/pages/'+campaigns[mode]
 const page=key==='trades'&&mode==='MEETUP'?'reservations/index':storefront[key]||'home/index'
 return '#/pages/'+page
}
export const algorithmPages=pages.filter(page=>page.section)

export function canVisit(key:string,cloud:boolean,can:(permission:string)=>boolean,supportAllowed:boolean){
 const page=pageByKey.get(key)
 if(!page)return false
 if(cloud)return can(page.permission)
 if(['site','support','knowledge'].includes(page.view))return supportAllowed
 return page.view==='list'||page.view==='dashboard'||can(page.permission)
}
