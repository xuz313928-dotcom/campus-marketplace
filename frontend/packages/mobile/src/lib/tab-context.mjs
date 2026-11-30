// Public tab filters travel separately because UniApp switchTab does not accept a query.
const pending=new Map();let revision=0;
export function tabTarget(value){
 const [path,query='']=String(value||'').replace(/^#/, '').split('?');
 if(!['/pages/home/index','/pages/messages/index','/pages/community/index','/pages/mine/index'].includes(path))return null;
 const params={};for(const part of query.split('&')){const [key,...rest]=part.split('=');try{params[decodeURIComponent(key)]=decodeURIComponent(rest.join('=').replace(/\+/g,' '));}catch{}}
 const options=path==='/pages/messages/index'?{section:params.section==='reservations'?'reservations':'messages'}:path==='/pages/community/index'?{mine:params.mine==='1'?'1':null,collected:params.mine!=='1'&&params.collected==='1'?'1':null}:{};
 return {path,options};
}
export function queueTabContext(path,options){const id=++revision;pending.clear();pending.set(path,{id,options:{...options}});return id;}
export function consumeTabContext(path){const entry=pending.get(path);pending.delete(path);return entry?{...entry.options}:null;}
export function clearTabContext(path,id){if(pending.get(path)?.id===id)pending.delete(path);}

export function tabContextCurrent(id){return id===revision;}
