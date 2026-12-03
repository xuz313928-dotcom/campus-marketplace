import {ref,watch} from 'vue';
import {createPageSession} from './page-session.mjs';

const idOf=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=128?value.trim():typeof value==='number'&&Number.isSafeInteger(value)&&value>0?String(value):'';
const validContext=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw new Error('对话记录返回异常，请重新读取');};

// 只读取当前账号的服务端记录；不把浏览器缓存当作已保存的对话。
export function useAssistantHistory({request,account}){
 const selectedId=ref(''),detail=ref(null),history=ref([]),hasMore=ref(false);
 const historyLoading=ref(false),historyError=ref(''),detailLoading=ref(false),detailError=ref('');
 const session=createPageSession(account);let active=false,disposed=false,page=-1,historyVersion=0,detailVersion=0;
 const current=ticket=>active&&!disposed&&!!account()&&session.isCurrent(ticket);
 function clearSelection(){detailVersion++;selectedId.value='';detail.value=null;detailLoading.value=false;detailError.value='';}
 function reset(){session.invalidate();historyVersion++;clearSelection();history.value=[];page=-1;hasMore.value=false;historyLoading.value=false;historyError.value='';}
 const stopAccount=watch(account,reset,{flush:'sync'});
 function activate(value=true){
  active=!!value&&!disposed;
  if(!active){session.invalidate();historyVersion++;detailVersion++;historyLoading.value=false;detailLoading.value=false;}
  if(!account())reset();return active&&!!account();
 }
 async function loadHistory(resetPage=true){
  if(!active||disposed||!account()||historyLoading.value||!resetPage&&page>=0&&!hasMore.value)return false;
  const ticket=session.capture(),version=++historyVersion,next=resetPage?0:page+1;historyLoading.value=true;historyError.value='';
  try{
   const result=await request('/algorithms/assistant/history?page='+next+'&size=20');
   if(!current(ticket)||version!==historyVersion)return false;
   if(!Array.isArray(result?.content)||result.number!==next||typeof result.last!=='boolean'||result.content.some(row=>!idOf(row?.id)||row.type!=='ASSISTANT'||typeof row.subject!=='string'||!validContext(row.context)))fail();
   const rows=result.content.map(row=>({...row,id:idOf(row.id)}));
   history.value=resetPage?rows:[...history.value,...rows.filter(row=>!history.value.some(old=>old.id===row.id))];page=next;hasMore.value=!result.last;return true;
  }catch(error){if(current(ticket)&&version===historyVersion)historyError.value=error.message||'对话记录读取失败';return false;}
  finally{if(current(ticket)&&version===historyVersion)historyLoading.value=false;}
 }
 async function open(value){
  if(!active||disposed||!account())return null;
  const id=idOf(value);if(!id){detailError.value='对话编号不正确';return null;}
  const ticket=session.capture(),version=++detailVersion;detailLoading.value=true;detailError.value='';
  try{
   const result=await request('/algorithms/assistant/history/'+encodeURIComponent(id));
   if(!current(ticket)||version!==detailVersion)return null;
   if(idOf(result?.id)!==id||typeof result.subject!=='string'||!validContext(result.context)||!Array.isArray(result.turns)||!result.turns.length||result.turns.some(turn=>!idOf(turn?.id)||typeof turn.question!=='string'||!turn.reply||typeof turn.reply.answer!=='string'))fail();
   // 成功验证后才同时切换记录；失败时继续保留原来可续聊的线程。
   selectedId.value=id;detail.value=result;return result;
  }catch(error){if(current(ticket)&&version===detailVersion)detailError.value=error.message||'对话暂未恢复，请重试';return null;}
  finally{if(current(ticket)&&version===detailVersion)detailLoading.value=false;}
 }
 function acceptReply(reply){const id=idOf(reply?.conversationId);if(!active||disposed||!account()||!id)return false;selectedId.value=id;return true;}
 function dispose(){active=false;disposed=true;reset();stopAccount();}
 return {selectedId,detail,history,historyLoading,historyError,detailLoading,detailError,hasMore,activate,loadHistory,open,acceptReply,clearSelection,reset,dispose};
}
