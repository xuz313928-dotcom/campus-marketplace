import {createNavigationRecovery} from '../lib/navigation-recovery.mjs';
let instance;
export function installNavigationRecovery(){
 if(instance)return instance;
 instance=createNavigationRecovery({storage:{getItem:key=>window.sessionStorage.getItem(key),setItem:(key,value)=>window.sessionStorage.setItem(key,value)},online:()=>window.navigator.onLine!==false,reload:path=>{
  const hash='#'+path;
  if(window.location.hash!==hash)window.history.pushState(window.history.state,'',hash);
  window.location.reload();
 }});
 window.addEventListener('vite:preloadError',event=>{if(instance.recover(event.payload))event.preventDefault();});
 return instance;
}
