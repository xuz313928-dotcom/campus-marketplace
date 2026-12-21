import {tasks} from './task-links.mjs';
import {webPageLayout} from './page-layout.mjs';
export const webLinks=[
  {label:'首页',path:'/pages/home/index',section:'home'},
  {label:'闲置集市',path:'/pages/search/index',section:'catalog'},
  {label:'校园动态',path:'/pages/community/index',section:'community'},
  {label:tasks.messages.label,path:tasks.messages.path,section:'messages'},
  {label:tasks.orders.label,path:tasks.orders.path,section:'orders',private:true},
  {label:'个人中心',path:'/pages/mine/index',section:'account',private:true},
];
export function webSearchPath(value){
  const keyword=String(value??'').trim().slice(0,100);
  return '/pages/search/index'+(keyword?'?keyword='+encodeURIComponent(keyword):'');
}
// Read the already decoded UniApp page options, not its encoded browser hash.
export function webSearchKeyword(page){
 if(page?.route!=='pages/search/index')return null;
 return typeof page.options?.keyword==='string'?page.options.keyword.slice(0,100):'';
}
export function webRoute(hash,pages){
  const raw=String(hash||'').replace(/^#/,'').split('?')[0];
  const path=raw==='/'||!raw?'/pages/home/index':raw;
  const page=pages.find(page=>'/'+page.path===path);
  return {path,title:page?.style?.navigationBarTitleText||'校园集市',known:!!page};
}
export function webSection(path){
  if(/^\/pages\/(chat|messages|reservations|notifications)\//.test(path))return 'messages';
  if(/^\/pages\/(orders|refunds|disputes)\//.test(path))return 'orders';
  if(path.startsWith('/pages/community/'))return 'community';
  if(path.startsWith('/pages/home/'))return 'home';
  if(/^\/pages\/(goods|search|publish)\//.test(path))return 'catalog';
  if(/^\/pages\/(assistant|support)\//.test(path))return 'help';
  if(path.startsWith('/pages/auth/'))return '';
  return 'account';
}

// Query parameters are part of the destination: buyer/seller and order status must not be dropped.
export function webTarget(value){
 const [raw,query='']=String(value||'').replace(/^#/,'').split('?');
 const path=!raw||raw==='/'?'/pages/home/index':raw;
 const params=new URLSearchParams(query);params.sort();
 return path+(params.size?'?'+params.toString():'');
}
export function webWorkspace(path){
 if(path==='/pages/community/index')return '';
 if(path==='/pages/community/publish'||path==='/pages/publish/index')return 'editor';
 if(path==='/pages/messages/index')return 'inbox';
 // 详情页有自己的内容层级，侧栏只服务于列表型工作区。
 if(path==='/pages/orders/detail'||path==='/pages/reservations/detail'||path==='/pages/chat/index'||path==='/pages/assistant/index'||path==='/pages/notifications/detail')return '';
 if(path===tasks.notices.path)return 'inbox';
 if(path===tasks.disputes.path)return 'orders';
 // 预约和私信属于同一个“消息与预约”工作区，兼容旧的预约路由时也回到消息侧栏。
 if(/^\/pages\/reservations\//.test(path))return 'inbox';
 // 个人中心首页是概览页，内容卡片本身就是入口；不要再叠加一整套工作台侧栏。
 if(path==='/pages/mine/index')return '';
 // 履约信用是面向用户的信任说明页，用独立内容讲清规则，不套个人工作台侧栏。
 if(path==='/pages/credit/index')return '';
 // 个人空间是面向用户的内容页，各自有明确内容标题，不套后台工作台侧栏。
 if(/^\/pages\/mine\/(favorites|history|publications|settings)$/.test(path))return '';
 if(path==='/pages/orders/index'||path==='/pages/refunds/index')return 'orders';
 if(/^\/pages\/(mine|credit)\//.test(path))return '';
 return '';
}
const reservations={label:'线下预约',path:'/pages/messages/index?section=reservations',icon:'calendar'};
const buyer={label:'我买到的',path:'/pages/orders/index?role=buyer',icon:'cart'};
const seller={label:'我卖出的',path:'/pages/orders/index?role=seller',icon:'shop'};
const privateMessages={...tasks.messages,label:'交易私信'};
const profile={label:'个人中心',path:'/pages/mine/index',icon:'user'};
const settings=[
 profile,tasks.saved,tasks.history,
 {label:'履约信用',path:'/pages/credit/index',icon:'medal'},
 {label:'资料与设置',path:'/pages/mine/settings',icon:'settings'},
];
const trade=[buyer,seller,tasks.listings,reservations,tasks.refunds,tasks.disputes];
export const inboxLinks=[privateMessages,reservations,tasks.notices];
export const ordersLinks=[buyer,seller,tasks.refunds,tasks.disputes];
export const accountLinks=[profile,tasks.listings,...settings.slice(1)];
export const workspaceGroups=[
 {title:'交易管理',links:trade},
 {title:'我的账户',links:settings},
 {title:'消息与服务',links:[privateMessages,tasks.notices]},
];
export const accountWorkspaceGroups=[
 {title:'我的交易',links:trade},
 {title:'账户设置',links:settings},
];
export function workspaceLinkActive(current,target){
 const a=webTarget(current),b=webTarget(target);
 if(a===b)return true;
 const [path,query='']=a.split('?'),[link,linkQuery='']=b.split('?');
 if(path!==link)return false;
 const params=new URLSearchParams(query),wanted=new URLSearchParams(linkQuery);
 if(link==='/pages/orders/index')return (params.get('role')||'buyer')===(wanted.get('role')||'buyer');
 if(link==='/pages/messages/index')return (params.get('section')||'messages')===(wanted.get('section')||'messages');
 return !wanted.size;
}

export function webExperience(path,authenticated){
 if(path==='/pages/auth/index')return 'auth';
 if(path==='/pages/messages/index'&&!authenticated)return 'message-welcome';
 if(path==='/pages/community/index')return '';
 return '';
}

// Chat and assistant already own a conversation header; a second page heading would overlap it.
export function webHasPageHeading(path){return !webPageLayout(path).ownHeading;}
