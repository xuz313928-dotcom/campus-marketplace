import { ref, watch } from 'vue';
import { createPageSession } from './page-session.mjs';
import { supportId, supportContext, supportClientId } from './support-client.mjs';

const states = new Set(['AI', 'WAITING', 'HUMAN', 'CLOSED']);
const roles = new Set(['USER', 'AI', 'STAFF', 'SYSTEM']);
const validId = value => (typeof value === 'string' || typeof value === 'number' && Number.isSafeInteger(value)) && !!supportId(value);

// 客服会话共用真实接口；页面负责输入框和滚动，这里只维护有权限的服务器记录。
export function useSupportSession({ request, account, confirm }) {
  const selectedId=ref(''),conversation=ref(null),availability=ref(null),history=ref([]);
  const busy=ref(false),operation=ref(''),detailLoading=ref(false),historyLoading=ref(false),statusLoading=ref(false);
  const detailError=ref(''),historyError=ref(''),statusError=ref(''),actionError=ref('');
  const historyHasMore=ref(false),historyPage=ref(-1);
  const session=createPageSession(account);
  let active=false,disposed=false,polling,detailVersion=0,historyVersion=0,statusVersion=0,operationVersion=0;
  let createAttempt=null,messageAttempt=null,failedStateAction=null,historyRetryMode='reset';
  let historyVisible=false,historyRefreshing=false;
  const current=ticket=>!disposed&&active&&!!account()&&session.isCurrent(ticket);

  function validateDetail(result,id='') {
    if(!result||!validId(result.id)||!states.has(result.status)||!Array.isArray(result.messages)
      ||id&&String(result.id)!==id||result.messages.some(message=>!message||!validId(message.id)||!roles.has(message.role)||typeof message.content!=='string'))
      throw new Error('会话响应异常，请重新读取');
    return result;
  }
  function summaryOf(row) {
    return {id:String(row.id),subject:row.subject,status:row.status,updatedAt:row.updatedAt??null,
      lastMessagePreview:row.lastMessagePreview??null,contextType:row.contextType??null,contextId:row.contextId??null};
  }
  function syncHistorySummary(detail) {
    history.value=history.value.map(row=>{
      if(String(row.id)!==String(detail.id))return row;
      if(typeof row.updatedAt==='string'&&typeof detail.updatedAt==='string'&&row.updatedAt>detail.updatedAt)return row;
      return summaryOf({id:row.id,subject:detail.subject??row.subject,status:detail.status,
        updatedAt:detail.updatedAt??row.updatedAt,lastMessagePreview:detail.lastMessagePreview??row.lastMessagePreview,
        contextType:detail.contextType??row.contextType,contextId:detail.contextId??row.contextId});
    });
  }
  function cancelHistoryRequest() {
    historyVersion++;historyLoading.value=false;historyRefreshing=false;
  }
  function changed() {
    cancelHistoryRequest();
    if(conversation.value)syncHistorySummary(conversation.value);
  }
  function setHistoryVisible(value) {
    historyVisible=!!value;
    if(!historyVisible&&historyRefreshing)cancelHistoryRequest();
  }
  function validateHistory(result,page) {
    if(!Array.isArray(result?.content)||typeof result.last!=='boolean'||!Number.isInteger(result.number)||result.number!==page
      ||result.content.some(row=>!row||!validId(row.id)||!states.has(row.status)||typeof row.subject!=='string'))throw new Error('历史会话响应异常，请重试');
    return result.content.map(summaryOf);
  }
  function acceptDetail(result,id) {
    conversation.value=validateDetail(result,id);
    syncHistorySummary(conversation.value);
    // 只消除已由服务器确认完成的状态操作错误，发送/创建的不确定结果必须保留。
    if(failedStateAction?.id===id&&actionError.value===failedStateAction.message
      &&(failedStateAction.action==='handoff'?['WAITING','HUMAN','CLOSED'].includes(result.status):result.status==='CLOSED')) {
      actionError.value='';failedStateAction=null;
    }
  }
  async function loadStatus() {
    if(!active||disposed||!account())return false;
    const ticket=session.capture(),version=++statusVersion;statusLoading.value=true;statusError.value='';
    try {
      const result=await request('/support/status');
      if(!current(ticket)||version!==statusVersion)return false;
      if(typeof result?.aiEnabled!=='boolean'||typeof result?.modelReady!=='boolean'||typeof result?.notice!=='string')throw new Error('客服状态响应异常，请重试');
      availability.value=result;return true;
    }catch(error){if(current(ticket)&&version===statusVersion){availability.value=null;statusError.value=error.message||'客服状态读取失败';}return false;}
    finally{if(current(ticket)&&version===statusVersion)statusLoading.value=false;}
  }
  async function loadHistory(reset=true) {
    if(!active||disposed||!account()||busy.value||historyLoading.value)return false;
    if(!reset&&historyPage.value>=0&&!historyHasMore.value)return false;
    const ticket=session.capture(),version=++historyVersion,page=reset?0:historyPage.value+1;
    historyRetryMode=reset?'reset':'more';historyLoading.value=true;historyError.value='';
    try {
      const result=await request('/support/conversations?page='+page+'&size=20');
      if(!current(ticket)||version!==historyVersion)return false;
      const rows=validateHistory(result,page);
      history.value=reset?rows:[...history.value,...rows.filter(row=>!history.value.some(previous=>String(previous.id)===String(row.id)))];
      historyPage.value=page;historyHasMore.value=!result.last;return true;
    }catch(error){if(current(ticket)&&version===historyVersion)historyError.value=error.message||'历史会话读取失败';return false;}
    finally{if(current(ticket)&&version===historyVersion)historyLoading.value=false;}
  }
  async function refreshHistory() {
    if(!active||disposed||!account()||!historyVisible||busy.value||detailLoading.value||historyLoading.value||historyPage.value<0)return false;
    const ticket=session.capture(),version=++historyVersion,lastLoaded=historyPage.value;
    const valid=()=>current(ticket)&&historyVisible&&version===historyVersion;
    historyRetryMode='refresh';historyLoading.value=true;historyRefreshing=true;historyError.value='';
    try {
      const rows=[];let last=false,page=0;
      for(;page<=lastLoaded;page++) {
        const result=await request('/support/conversations?page='+page+'&size=20');
        if(!valid())return false;
        for(const row of validateHistory(result,page))if(!rows.some(existing=>existing.id===row.id))rows.push(row);
        last=result.last;if(last)break;
      }
      history.value=rows;historyPage.value=Math.min(page,lastLoaded);historyHasMore.value=!last;return true;
    }catch(error){if(valid())historyError.value=error.message||'历史会话读取失败';return false;}
    finally{if(current(ticket)&&version===historyVersion){historyLoading.value=false;historyRefreshing=false;}}
  }
  const retryHistory=()=>historyRetryMode==='refresh'?refreshHistory():loadHistory(historyRetryMode==='reset');
  async function loadDetail() {
    if(!active||disposed||!account()||!selectedId.value||busy.value||detailLoading.value)return false;
    const ticket=session.capture(),version=++detailVersion,id=selectedId.value;detailLoading.value=true;detailError.value='';
    try {
      const result=await request('/support/conversations/'+id);
      if(!current(ticket)||version!==detailVersion||id!==selectedId.value)return false;
      acceptDetail(result,id);return true;
    }catch(error){if(current(ticket)&&version===detailVersion&&id===selectedId.value)detailError.value=error.message||'会话读取失败';return false;}
    finally{if(current(ticket)&&version===detailVersion)detailLoading.value=false;}
  }
  function startOperation(type) {
    const ticket=session.capture(),version=++operationVersion,id=selectedId.value;
    detailVersion++;detailLoading.value=false;cancelHistoryRequest();failedStateAction=null;
    busy.value=true;operation.value=type;actionError.value='';
    return {
      valid:()=>current(ticket)&&version===operationVersion&&id===selectedId.value,
      finish:()=>{if(current(ticket)&&version===operationVersion){busy.value=false;operation.value='';}},
    };
  }
  function validatedContext(input) {
    const raw=input&&typeof input==='object'?input:{};
    const provided=['goodsId','orderNo','reservationId'].filter(key=>raw[key]!==undefined&&raw[key]!==null&&raw[key]!=='');
    const normalized=supportContext(raw);
    if(provided.length>1||provided.some(key=>!normalized[key]||(key==='orderNo'?typeof raw[key]!=='string':!validId(raw[key]))))
      throw new Error('一次咨询只能关联一个有效商品、订单或预约');
    return normalized;
  }
  async function createConversation(payload,expectedInitial) {
    const signature=JSON.stringify(payload);
    if(createAttempt?.signature!==signature)createAttempt={signature,id:supportClientId()};
    const op=startOperation(expectedInitial===undefined?'requestHuman':'create');
    try {
      const result=await request('/support/conversations','POST',{...payload,clientRequestId:createAttempt.id});
      if(!op.valid())return false;
      const checked=validateDetail(result);
      if(!['WAITING','HUMAN','CLOSED'].includes(checked.status)
        ||expectedInitial!==undefined&&!checked.messages.some(message=>message.role==='USER'&&message.content===expectedInitial))
        throw new Error(expectedInitial===undefined?'人工申请尚未确认，请重试；不会重复创建咨询。':'首条问题或人工转接尚未确认，请重试；不会重复创建咨询。');
      if(payload.assistantAnswerIds?.some(id=>!checked.messages.some(m=>m.role==='USER'&&String(m.assistantAnswerId)===id)||!checked.messages.some(m=>m.role==='AI'&&String(m.assistantAnswerId)===id)))
        throw new Error('先前的助手问答尚未同步，请重试转人工。');
      conversation.value=checked;selectedId.value=String(result.id);createAttempt=null;changed();return true;
    }catch(error){if(op.valid())actionError.value=error.message||'咨询结果暂未确认，可重试；重试不会重复创建。';return false;}
    finally{op.finish();}
  }
  async function create(text,context={}) {
    if(!active||disposed||busy.value||selectedId.value||!account())return false;
    const content=typeof text==='string'?text.trim():'';
    if(!content||content.length>600){actionError.value='请输入 1 至 600 字的问题';return false;}
    let normalized;
    try{normalized=validatedContext(context);}catch(error){actionError.value=error.message;return false;}
    const subject=content.replace(/[\r\n]+/g,' ').slice(0,120);
    return createConversation({subject,initialMessage:content,requestHuman:true,...normalized},content);
  }
  async function requestHuman(context={},subject='申请人工客服',assistantAnswerIds=[]) {
    if(!active||disposed||busy.value||selectedId.value||!account())return false;
    const title=typeof subject==='string'?subject.trim().replace(/[\r\n]+/g,' ').slice(0,120):'';
    if(!title){actionError.value='请提供人工申请的概述';return false;}
    let normalized;
    try{normalized=validatedContext(context);}catch(error){actionError.value=error.message;return false;}
    // 按钮申请只记录请求本身，用户尚未发送的输入不能冒充首条消息。
    if(!Array.isArray(assistantAnswerIds)||assistantAnswerIds.length>20||assistantAnswerIds.some(value=>!supportId(value))){actionError.value='历史问答编号无效，请重新打开咨询';return false;}
    const ids=[...new Set(assistantAnswerIds.map(supportId))];
    return createConversation({subject:title,requestHuman:true,...normalized,...(ids.length?{assistantAnswerIds:ids}:{})});
  }
  async function send(text) {
    if(!active||disposed||busy.value||!selectedId.value||!conversation.value||conversation.value.status==='CLOSED'||!account())return false;
    const content=typeof text==='string'?text.trim():'';
    if(!content||content.length>600){actionError.value='请输入 1 至 600 字的问题';return false;}
    const id=selectedId.value,signature=id+'\n'+content;
    if(messageAttempt?.signature!==signature)messageAttempt={signature,id:supportClientId()};
    const op=startOperation('send');
    try {
      const result=await request('/support/conversations/'+id+'/messages','POST',{content,clientMessageId:messageAttempt.id});
      if(!op.valid())return false;
      conversation.value=validateDetail(result,id);messageAttempt=null;changed();return true;
    }catch(error){if(op.valid())actionError.value=error.message||'发送结果暂未确认，可重试发送。';return false;}
    finally{op.finish();}
  }
  async function changeState(action) {
    if(!active||disposed||busy.value||!selectedId.value||!conversation.value||conversation.value.status==='CLOSED'||!account())return false;
    if(action==='handoff'&&conversation.value.status!=='AI')return false;
    const id=selectedId.value,op=startOperation(action);
    try {
      if(action==='close'&&(!(await confirm('结束本次咨询','结束后不能继续留言，记录仍会保留。'))||!op.valid()))return false;
      const result=await request('/support/conversations/'+id+'/'+action,'POST');
      if(!op.valid())return false;
      const checked=validateDetail(result,id);
      if(action==='handoff'?!['WAITING','HUMAN','CLOSED'].includes(checked.status):checked.status!=='CLOSED')
        throw new Error(action==='handoff'?'人工申请状态尚未确认，请刷新会话后重试。':'结束咨询状态尚未确认，请刷新会话后重试。');
      conversation.value=checked;changed();return true;
    }catch(error){if(op.valid()){
      actionError.value=error.message||'操作失败，请刷新会话确认状态';
      failedStateAction={id,action,message:actionError.value};
    }return false;}
    finally{op.finish();}
  }
  const handoff=()=>changeState('handoff'),close=()=>changeState('close');
  function clearState() {
    detailVersion++;operationVersion++;selectedId.value='';conversation.value=null;createAttempt=null;messageAttempt=null;failedStateAction=null;
    detailError.value='';actionError.value='';detailLoading.value=false;busy.value=false;operation.value='';
  }
  function clearCurrent(){if(busy.value)return false;clearState();return true;}
  async function open(id) {
    if(!active||disposed||!account()||busy.value)return false;
    if(!validId(id)){actionError.value='客服会话编号无效，请从历史记录重新进入';return false;}
    clearState();selectedId.value=String(id);return loadDetail();
  }
  function deactivate() {
    active=false;historyVisible=false;historyRefreshing=false;detailVersion++;historyVersion++;statusVersion++;operationVersion++;
    detailLoading.value=false;historyLoading.value=false;statusLoading.value=false;busy.value=false;operation.value='';
    if(polling!==undefined)clearInterval(polling);polling=undefined;
  }
  async function activate() {
    if(disposed||!account())return false;
    active=true;if(polling!==undefined)clearInterval(polling);
    polling=setInterval(async()=>{
      if(!active||disposed||busy.value||detailLoading.value||historyLoading.value)return;
      if(selectedId.value&&conversation.value?.status!=='CLOSED')await loadDetail();
      if(active&&!disposed&&historyVisible)await refreshHistory();
    },5000);
    const jobs=[loadStatus()];if(selectedId.value)jobs.push(loadDetail());
    const result=await Promise.all(jobs);return result.every(Boolean);
  }
  function reset() {
    session.invalidate();detailVersion++;historyVersion++;statusVersion++;clearState();
    availability.value=null;history.value=[];historyPage.value=-1;historyHasMore.value=false;historyRetryMode='reset';historyVisible=false;historyRefreshing=false;
    historyError.value='';statusError.value='';historyLoading.value=false;statusLoading.value=false;
  }
  const stopWatching=watch(account,()=>{
    const resume=active;deactivate();reset();const version=operationVersion;
    Promise.resolve().then(()=>{if(resume&&!disposed&&account()&&version===operationVersion)void activate();});
  },{flush:'sync'});
  function dispose(){deactivate();disposed=true;session.invalidate();stopWatching();}
  return {selectedId,conversation,availability,history,busy,operation,detailLoading,historyLoading,statusLoading,
    detailError,historyError,statusError,actionError,historyHasMore,historyPage,
    activate,deactivate,dispose,reset,clearCurrent,setHistoryVisible,loadStatus,loadDetail,loadHistory,retryHistory,open,create,requestHuman,send,handoff,close};
}
