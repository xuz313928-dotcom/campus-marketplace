import {tabTarget,queueTabContext,consumeTabContext,clearTabContext,tabContextCurrent} from './tab-context.mjs';
// Keep the browser URL and the desktop rail in step with in-page filters.
// Native/phone navigation and the page's actual data loading remain unchanged.
export function syncDesktopFilters(path,filters){
 if(typeof window==='undefined'||typeof document==='undefined'||!document.documentElement.classList.contains('campus-web')||!window.matchMedia('(min-width:1024px)').matches)return false;
 const [current,query='']=window.location.hash.replace(/^#/,'').split('?');
 if(current!==path)return false;
 const params=new URLSearchParams(query);
 for(const [key,value] of Object.entries(filters)){if(value===null||value==='')params.delete(key);else params.set(key,String(value));}
 const next='#'+path+(params.size?'?'+params.toString():'');
 if(next!==window.location.hash){window.history.replaceState(window.history.state,'',next);window.dispatchEvent(new Event('campus-web-context'));}
 return true;
}

// Queue before switching: native onShow can run before or after the success callback.
export function openDesktopTab(value,navigation,onFail=()=>{},onComplete=()=>{}){
 const target=tabTarget(value);if(!target)return false;
 const {path,options}=target,id=queueTabContext(path,options);
 const fail=error=>{clearTabContext(path,id);onFail(error);};
 try{navigation.switchTab({url:path,success(){
  if(!tabContextCurrent(id))return;
  if(path==='/pages/messages/index'||path==='/pages/community/index'){
   syncDesktopFilters(path,path==='/pages/messages/index'?{section:options.section==='reservations'?'reservations':null}:options);
   if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('campus-web-tab-options',{detail:{path,contextId:id}}));
  }else clearTabContext(path,id);
 },fail,complete:onComplete});}catch(error){clearTabContext(path,id);throw error;}
 return true;
}
export function listenDesktopTabOptions(path,apply){
 if(typeof window==='undefined')return ()=>{};
 const listener=event=>{if(event.detail?.path!==path)return;const options=consumeTabContext(path);if(options)apply(options);};
 window.addEventListener('campus-web-tab-options',listener);
 return ()=>window.removeEventListener('campus-web-tab-options',listener);
}


// Always supply failure callbacks: an old page chunk can disappear during a release.
export function openDesktopPage(value,navigation,{currentPath='',replace=false,onFail=()=>{},onComplete=()=>{},onMarketEntry=()=>{}}={}){
 const path=String(value).split('?')[0];
 if(path==='/pages/home/index')onMarketEntry();
 if(openDesktopTab(value,navigation,onFail,onComplete))return;
 const method=['/pages/home/index','/pages/mine/index'].includes(path)?'switchTab':replace||path===currentPath?'redirectTo':'navigateTo';
 navigation[method]({url:value,fail:onFail,complete:onComplete});
}
