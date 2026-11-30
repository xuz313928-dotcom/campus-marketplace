// Only the current account's first page is retained in memory, for 15 seconds.
export function createFavoriteReads(now=Date.now){
 let cached,pending,revision=0;
 function invalidate(){revision++;cached=undefined;pending=undefined;}
 function read(account,path,fetch,{force=false}={}){
  if(!account||!/(?:\?|&)page=0(?:&|$)/.test(path))return fetch();
  const key=account+'|'+path;
  if(pending?.key===key)return pending.promise;
  if(!force&&cached?.key===key&&now()-cached.at<15000)return Promise.resolve(cached.value);
  const entry={key},started=revision;
  pending=entry;
  entry.promise=(async()=>{
   const value=await fetch();
   if(started===revision&&pending===entry){cached={key,value,at:now()};}
   return value;
  })().finally(()=>{if(pending===entry)pending=undefined;});
  return entry.promise;
 }
 return {read,invalidate};
}
export const favoriteReads=createFavoriteReads();
