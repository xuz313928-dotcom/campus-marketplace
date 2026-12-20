import {warmFavorites,request,media} from './api';
const pages=import.meta.glob('../pages/**/*.vue');
const prepared=new Map();
// Load only the page the user is pointing to; this does not mount it or navigate.
export function preparePage(value){
 const path=String(value||'').replace(/^#/, '').split('?')[0];
 if(path==='/pages/mine/favorites')void warmFavorites();
 const key='..'+path+'.vue',load=pages[key];
 if(!load||prepared.has(key))return;
 const task=load().catch(()=>{prepared.delete(key);});
 prepared.set(key,task);
}
// The session layer coalesces a pending read with the actual catalogue visit.
// Fetch only public list covers, never the detail endpoint that counts views.
let lastCatalogWarm=-Infinity;
async function warmCatalog(){
 if(location.hash.startsWith('#/pages/search/index')||navigator.connection?.saveData)return;
 const now=performance.now();
 if(now-lastCatalogWarm<5000)return;
 lastCatalogWarm=now;
 try{
  const list=await request('/goods?status=APPROVED&size=20&page=0&sortBy=createdAt&sortDirection=DESC');
  for(const item of list.content.slice(0,3)){
   const src=item.coverImage||item.images?.[0];
   if(!/^\/(api\/)?uploads\//.test(src))continue;
   const image=new Image();
   image.fetchPriority='high';
   image.src=media(src);
  }
 }catch{ /* Navigation always requests the current listing independently. */ }
}
export function preparePageIntent(event){
 const target=event.target?.closest?.('a[href^="#/pages/"],[data-page]');
 if(!target)return;
 const value=target.getAttribute('data-page')||target.getAttribute('href');
 preparePage(value);
 if(value==='#/pages/search/index'&&event.type==='pointerover'){
  setTimeout(()=>{if(target.isConnected&&target.matches(':hover'))void warmCatalog();},110);
 }
}
