import test from 'node:test';
import assert from 'node:assert/strict';
import {effectScope,reactive} from 'vue';
import {useAssistantHistory} from '../src/lib/assistant-history.mjs';
const context={goodsId:null,orderNo:null,reservationId:null};
const detail=id=>({id,subject:'已保存问题',context,turns:[{id:'answer-'+id,question:'问题',reply:{answer:'回答',conversationId:id}}]});
const page=(rows=[],number=0,last=true)=>({content:rows,number,last});
const row=id=>({id,type:'ASSISTANT',subject:'问题',context});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
function setup(handler){const auth=reactive({id:'account-a'}),calls=[],scope=effectScope(),state=scope.run(()=>useAssistantHistory({account:()=>auth.id,request:async path=>{calls.push(path);return handler(path);}}));state.activate();return {...state,auth,calls,close(){state.dispose();scope.stop();}};}
test('历史只读服务端并按页追加，没有把草稿或浏览器缓存伪装成已保存记录',async()=>{
 const h=setup(path=>page([row(path.includes('page=0')?'first':'second')],path.includes('page=0')?0:1,path.includes('page=1')));
 try{await h.loadHistory();await h.loadHistory(false);assert.deepEqual(h.history.value.map(r=>r.id),['first','second']);assert.equal(h.hasMore.value,false);assert.ok(h.calls.every(p=>p.startsWith('/algorithms/assistant/history?')));}finally{h.close();}
});
test('恢复成功才原子替换选择，恢复失败仍可以续聊原线程',async()=>{
 const h=setup(path=>path.endsWith('/good')?detail('good'):Promise.reject(Error('读取失败')));
 try{assert.equal((await h.open('good')).id,'good');assert.equal(await h.open('bad'),null);assert.equal(h.selectedId.value,'good');assert.equal(h.detail.value.id,'good');assert.equal(h.detailError.value,'读取失败');}finally{h.close();}
});
test('迟到的详情不能覆盖较新选择，账号切换清理全部私有状态',async()=>{
 const pending=deferred(),h=setup(path=>path.endsWith('/old')?pending.promise:detail('new'));
 try{const old=h.open('old');await h.open('new');pending.resolve(detail('old'));await old;assert.equal(h.selectedId.value,'new');h.auth.id='account-b';assert.equal(h.selectedId.value,'');assert.equal(h.detail.value,null);assert.deepEqual(h.history.value,[]);}finally{h.close();}
});
test('页面隐藏或退出期间的请求不污染恢复页面，新对话不删除历史',async()=>{
 const pending=deferred(),h=setup(path=>path.includes('?')?page([row('saved')]):pending.promise);
 try{await h.loadHistory();h.acceptReply({conversationId:'saved'});const request=h.open('late');h.activate(false);pending.resolve(detail('late'));await request;assert.equal(h.selectedId.value,'saved');h.activate();h.clearSelection();assert.equal(h.selectedId.value,'');assert.equal(h.history.value.length,1);assert.equal(h.acceptReply({}),false);}finally{h.close();}
});
test('错误的详情形状不替换原选择，失败分页保留已加载记录',async()=>{
 const h=setup(path=>path.endsWith('/wrong')?detail('another'):path.includes('page=1')?Promise.reject(Error('下一页失败')):page([row('saved')],0,false));
 try{h.acceptReply({conversationId:'saved'});assert.equal(await h.open('wrong'),null);assert.equal(h.selectedId.value,'saved');await h.loadHistory();await h.loadHistory(false);assert.equal(h.history.value.length,1);assert.equal(h.historyError.value,'下一页失败');}finally{h.close();}
});
