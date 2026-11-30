import { ref } from 'vue';
import { createPageSession } from './page-session.mjs';

// 刷新、翻页和账号切换共用同一版本，失败保留已加载内容，重试仍请求原页。
export function usePagedList({ request, path, account, key = row => row.id }) {
  const items=ref([]), total=ref(0), page=ref(-1), hasMore=ref(false);
  const loading=ref(false), loadingMore=ref(false), error=ref(''), moreError=ref('');
  const session=createPageSession(account);
  let version=0;
  function cancel(clear=false) {
    version++; session.invalidate(); loading.value=false; loadingMore.value=false;
    if(clear){items.value=[];total.value=0;page.value=-1;hasMore.value=false;error.value='';moreError.value='';}
  }
  async function load(reset=true) {
    if(!account()){cancel(true);return false;}
    if(!reset&&(loading.value||loadingMore.value||!hasMore.value))return false;
    if(reset)cancel(true);
    const currentVersion=++version, ticket=session.capture(), next=reset?0:page.value+1;
    const current=()=>currentVersion===version&&session.isCurrent(ticket);
    if(reset)loading.value=true;else loadingMore.value=true;
    error.value='';moreError.value='';
    try {
      const result=await request(path(next));
      if(!current())return false;
      const meta=pageInfo(result,next);
      items.value=mergeRows(reset?[]:items.value,result.content,key);
      total.value=meta.total;hasMore.value=meta.hasMore;page.value=next;
      return true;
    } catch(e) {
      if(current())(reset?error:moreError).value=e.message||'加载失败，请重试';
      return false;
    } finally {
      if(current()){loading.value=false;loadingMore.value=false;}
    }
  }
  return {items,total,page,hasMore,loading,loadingMore,error,moreError,cancel,reload:()=>load(true),more:()=>load(false)};
}
export function pageInfo(result, page=0) {
  if(!result||!Array.isArray(result.content))throw new Error('列表响应异常，请重试');
  const count=result.content.length, size=Number(result.size)||count||1;
  const total=Number.isFinite(Number(result.totalElements))?Number(result.totalElements):page*size+count;
  const hasMore=typeof result.last==='boolean'?!result.last:page*size+count<total;
  return {page,total,hasMore};
}
export function mergeRows(previous,incoming,key=row=>row.id) {
  return [...new Map([...previous,...incoming].map(row=>[String(key(row)),row])).values()];
}
