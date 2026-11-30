import {warmFavorites} from './api';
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
export function preparePageIntent(event){
 const target=event.target?.closest?.('a[href^="#/pages/"],[data-page]');
 if(target)preparePage(target.getAttribute('data-page')||target.getAttribute('href'));
}
