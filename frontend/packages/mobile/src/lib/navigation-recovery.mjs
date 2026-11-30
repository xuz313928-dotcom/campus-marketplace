export function isModuleLoadFailure(error){
 const text=typeof error==='string'?error:String(error?.message||error?.errMsg||'');
 return /Failed to fetch dynamically imported module|Importing a module script failed|Loading (?:CSS )?chunk [^ ]+ failed|Unable to preload CSS|error loading dynamically imported module/i.test(text);
}
function internalPage(value){return typeof value==='string'&&/^\/pages\/[a-z0-9_/-]+(?:\?[^#\s]*)?$/i.test(value)?value:'';}
// Reload only an explicit page navigation, once per destination within a minute.
// API/form errors and offline requests never refresh the current document.
export function createNavigationRecovery({storage,reload,now=Date.now,online=()=>true}){
 const key='campus-page-reload-v1';let pending='',recovering=false;
 return {
  start(target){pending=internalPage(target);},
  finish(){pending='';},
  recover(error,target=pending){
   if(recovering)return true;
   const path=internalPage(target);if(!path||pending&&path!==pending||!isModuleLoadFailure(error)||!online())return false;
   const at=now(),page=path.split('?')[0];
   try{const previous=JSON.parse(storage.getItem(key)||'null');if(previous?.page===page&&at-previous.at<60000)return false;storage.setItem(key,JSON.stringify({at,page}));}catch{return false;}
   recovering=true;reload(path);return true;
  }
 };
}
