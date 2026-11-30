import { ref, computed } from 'vue';
import { createPageSession } from './page-session.mjs';

/** 每次进入重新核对发布状态，不把旧账号或已停用的资料当作当前内容。 */
export function useKnowledgeDocument({request,account}) {
  const document=ref(null),loading=ref(false),error=ref(''),visibleCount=ref(30);
  const session=createPageSession(account);
  const visibleChunks=computed(()=>document.value?.chunks.slice(0,visibleCount.value)||[]);
  const hasMore=computed(()=>visibleCount.value<(document.value?.chunks.length||0));
  function reset(){session.invalidate();document.value=null;loading.value=false;error.value='';visibleCount.value=30;}
  async function load(id){
    reset();
    if(!/^[1-9]\d*$/.test(String(id||''))){error.value='资料编号无效';return false;}
    if(!account()){error.value='请登录后查看资料';return false;}
    const ticket=session.capture();loading.value=true;
    try{
      const data=await request('/knowledge/documents/'+id);
      if(!session.isCurrent(ticket))return false;
      if(String(data?.id)!==String(id)||typeof data.title!=='string'||!data.title.trim()||!Array.isArray(data.chunks)||!data.chunks.length||data.chunks.some(chunk=>typeof chunk.text!=='string'||!Number.isInteger(chunk.chunkNo)||chunk.chunkNo<0))throw new Error('资料内容暂不可用，请刷新后重试');
      document.value=data;return true;
    }catch(ex){if(session.isCurrent(ticket))error.value=ex.message||'资料未发布、已停用或暂时无法读取';return false;}
    finally{if(session.isCurrent(ticket))loading.value=false;}
  }
  function more(){visibleCount.value+=30;}
  return{document,loading,error,visibleChunks,hasMore,load,reset,more};
}
