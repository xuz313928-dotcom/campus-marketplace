import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {computed,nextTick,ref,watch,effectScope,reactive} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const source=ts.transpileModule(parse(fs.readFileSync(new URL('../src/KnowledgeBasePanel.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const tick=()=>new Promise(resolve=>setTimeout(resolve,0))
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}}
const service=extra=>({ready:true,engine:'Qdrant',model:'BAAI/bge-small-zh-v1.5',dimensions:512,documentCount:1,publishedCount:0,chunkCount:2,indexingCount:0,message:'服务已就绪',maxUploadBytes:10485760,supportedTypes:['txt','md','pdf','docx'],...extra})
const doc=extra=>({id:'1',title:'校园交易说明',filename:'说明.txt',revision:'revision-1',status:'READY',enabled:false,chunkCount:2,indexedChunkCount:2,error:null,updatedAt:'2026-10-27T12:00:00',...extra})
const page=(content=[doc()],extra={})=>({content,totalElements:content.length,totalPages:content.length?1:0,...extra})
function harness(handler,view){
 const scope=effectScope(),session=ref({userInfo:{id:'7',roles:['ADMIN']}}),sessionVersion=ref(0),props=reactive({revision:0,view}),calls=[],notices=[],unmount=[],timers=new Map(),listeners=new Map();let timerId=0
 const document={visibilityState:'visible',addEventListener:(key,value)=>listeners.set(key,value),removeEventListener:key=>listeners.delete(key)}
 const api=async(path,method='GET',body)=>{calls.push({path,method,body});const result=handler?.(path,method,body);if(result!==undefined)return result;if(path==='/admin/knowledge/status')return service();if(path.startsWith('/admin/knowledge/documents?'))return page();if(path==='/admin/knowledge/documents/1')return{document:doc(),chunks:[{chunkNo:0,text:'真实文档原文',pageNumber:null}]};throw Error('未定义响应 '+path)}
 const deps={computed,nextTick,ref,watch,onBeforeUnmount:fn=>unmount.push(fn),defineProps:()=>props,api,date:String,session,sessionVersion,ElMessage:{success:text=>notices.push(text)},ElMessageBox:{confirm:async()=>{}},document,setInterval:(fn,delay)=>{assert.equal(delay,5000);timers.set(++timerId,fn);return timerId},clearInterval:id=>timers.delete(id)}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {uploadOpen,allowed,service,statusLoading,statusError,rows,page,total,listLoading,listError,listLoaded,file,title,operation,actionError,canUpload,selectedId,preview,drawer,previewLoading,previewError,question,limit,searchResult,searchLoading,searchError,hasIndexing,chooseFile,removeFile,upload,updateDocument,changePage,openDocument,loadPreview,search,refresh};')(...Object.values(deps)))
 return{...value,props,calls,notices,session,sessionVersion,writes:()=>calls.filter(call=>call.method!=='GET'),poll:async()=>{for(const fn of [...timers.values()])fn();await tick()},timerCount:()=>timers.size,hide:()=>{document.visibilityState='hidden';listeners.get('visibilitychange')?.()},show:()=>{document.visibilityState='visible';listeners.get('visibilitychange')?.()},switch:(roles=['ADMIN'])=>{sessionVersion.value++;session.value={userInfo:{id:'8',roles}}},close:()=>{unmount.forEach(fn=>fn());scope.stop()}}
}

test('首次读取真实状态与文档，不预填成功指标，也不空转轮询',async()=>{
 const h=harness();try{assert.equal(h.service.value,null);await tick();assert.equal(h.service.value.engine,'Qdrant');assert.equal(h.rows.value[0].id,'1');assert.equal(h.timerCount(),0);assert.deepEqual(h.calls.map(call=>call.path),['/admin/knowledge/status','/admin/knowledge/documents?page=0&size=20']);assert.equal(h.writes().length,0)}finally{h.close()}
})
test('读取失败显示错误，不把未知连接或文档当作成功空结果',async()=>{
 const h=harness(()=>Promise.reject(Error('服务不可用')));try{await tick();assert.equal(h.service.value,null);assert.match(h.statusError.value,/不可用/);assert.equal(h.listLoaded.value,false);assert.match(h.listError.value,/不可用/)}finally{h.close()}
})
test('非管理员没有读取与写入入口，身份变化清空前账号数据',async()=>{
 const h=harness();try{h.switch(['STUDENT']);await tick();assert.equal(h.allowed.value,false);assert.equal(h.calls.length,0);await h.refresh();await h.upload();assert.equal(h.calls.length,0);h.switch(['ROLE_SUPER_ADMIN']);await tick();assert.equal(h.allowed.value,true);assert.equal(h.calls.length,2)}finally{h.close()}
})
test('文件选择按照真实支持类型与大小限制校验，不接受空文件或可执行文件',async()=>{
 const h=harness(path=>path.endsWith('/status')?service({maxUploadBytes:10}):undefined);try{await tick();for(const file of [new File(['abc'],'bad.exe'),new File([],'empty.txt'),new File(['a'.repeat(11)],'large.txt')]){h.chooseFile({raw:file});assert.equal(h.file.value,null);assert.match(h.actionError.value,/支持格式/)}h.chooseFile({raw:new File(['说明'],'规则.md')});assert.equal(h.title.value,'规则');assert.equal(h.canUpload.value,true);assert.equal(h.writes().length,0)}finally{h.close()}
})
test('上传用FormData，失败保留文件与标题，同内容重试复用请求编号且不自动发布',async()=>{
 let attempts=0;const h=harness((path,method)=>path==='/admin/knowledge/documents'&&method==='POST'?(++attempts===1?Promise.reject(Error('上传响应超时')):doc({status:'INDEXING',indexedChunkCount:0})):undefined)
 try{await tick();const file=new File(['正式交易说明'],'交易.txt');h.chooseFile({raw:file});h.title.value='正式交易流程';await h.upload();assert.equal(h.file.value,file);assert.equal(h.title.value,'正式交易流程');assert.match(h.actionError.value,/超时/);await h.upload();const writes=h.writes();assert.equal(writes.length,2);assert.ok(writes[0].body instanceof FormData);assert.equal(writes[0].body.get('title'),'正式交易流程');assert.equal(writes[0].body.get('clientRequestId'),writes[1].body.get('clientRequestId'));assert.equal(await writes[0].body.get('file').text(),'正式交易说明');assert.ok(writes.every(call=>!call.path.includes('/enabled')));assert.equal(h.file.value,null);assert.ok(h.notices[0].includes('需手动发布'))}finally{h.close()}
})
test('上传失败后改变标题产生新的请求编号，不冒用旧幂等请求',async()=>{
 const h=harness((path,method)=>method==='POST'?Promise.reject(Error('连接中断')):undefined);try{await tick();h.chooseFile({raw:new File(['内容'],'规则.txt')});await h.upload();h.title.value='修订规则';await h.upload();assert.notEqual(h.writes()[0].body.get('clientRequestId'),h.writes()[1].body.get('clientRequestId'))}finally{h.close()}
})
test('上传期间切换账号，迟到成功不清理或污染新账号输入',async()=>{
 const pending=deferred(),h=harness((path,method)=>method==='POST'?pending.promise:undefined);try{await tick();h.chooseFile({raw:new File(['旧内容'],'旧文件.txt')});const job=h.upload();h.switch();await tick();h.chooseFile({raw:new File(['新内容'],'新文件.txt')});pending.resolve(doc());await job;assert.equal(h.file.value.name,'新文件.txt');assert.equal(h.notices.length,0);assert.equal(h.operation.value,'')}finally{h.close()}
})
test('仅索引READY可以发布，发布失败不乐观启用，版本来自服务端文档',async()=>{
 const h=harness((path,method)=>method==='PUT'?Promise.reject(Error('版本已变化，请刷新')):undefined);try{await tick();await h.updateDocument(doc({status:'INDEXING'}),'enabled',true);assert.equal(h.writes().length,0);await h.updateDocument(h.rows.value[0],'enabled',true);assert.equal(h.writes().length,1);assert.deepEqual(h.writes()[0].body,{expectedRevision:'revision-1',enabled:true});assert.equal(h.rows.value[0].enabled,false);assert.match(h.actionError.value,/版本/)}finally{h.close()}
})
test('重建索引使用当前revision，返回INDEXING时不发布且禁止重复提交',async()=>{
 const pending=deferred(),h=harness((path,method)=>path.endsWith('/index')&&method==='POST'?pending.promise:undefined);try{await tick();const job=h.updateDocument(doc({status:'FAILED'}),'index');await h.updateDocument(doc({status:'FAILED'}),'index');assert.equal(h.writes().length,1);assert.deepEqual(h.writes()[0].body,{expectedRevision:'revision-1'});pending.resolve(doc({status:'INDEXING',enabled:false,indexedChunkCount:0}));await job;assert.equal(h.operation.value,'');assert.ok(h.writes().every(call=>!call.path.includes('/enabled')))}finally{h.close()}
})
test('可见且仍有索引任务才轮询，静默刷新不覆盖上传草稿，隐藏与完成会停用',async()=>{
 let indexing=true;const h=harness(path=>path.endsWith('/status')?service({indexingCount:indexing?1:0}):path.includes('/documents?')?page([doc({status:indexing?'INDEXING':'READY'})]):undefined)
 try{await tick();assert.equal(h.timerCount(),1);h.chooseFile({raw:new File(['新资料'],'新资料.txt')});h.title.value='未上传的修改';await h.poll();assert.equal(h.title.value,'未上传的修改');assert.equal(h.listLoading.value,false);h.hide();assert.equal(h.timerCount(),0);const count=h.calls.length;await h.poll();assert.equal(h.calls.length,count);indexing=false;h.show();await tick();assert.equal(h.rows.value[0].status,'READY');assert.equal(h.timerCount(),0)}finally{h.close()}
})
test('历史文档预览为安全文本，切换文档后迟到旧响应不能覆盖',async()=>{
 const pending=deferred();const h=harness(path=>path==='/admin/knowledge/documents/1'?pending.promise:path==='/admin/knowledge/documents/2'?{document:doc({id:'2'}),chunks:[{chunkNo:0,text:'<script>alert(1)</script>',pageNumber:1}]}:undefined)
 try{await tick();h.openDocument({id:'1'});h.openDocument({id:'2'});await tick();pending.resolve({document:doc(),chunks:[{chunkNo:0,text:'旧内容',pageNumber:null}]});await tick();assert.equal(h.preview.value.document.id,'2');assert.equal(h.preview.value.chunks[0].text,'<script>alert(1)</script>');assert.ok(!fs.readFileSync(new URL('../src/KnowledgeBasePanel.vue',import.meta.url),'utf8').includes('v-html'))}finally{h.close()}
})
test('检索提交真实问题并展示原文证据，向量不可用不冒称命中',async()=>{
 let available=true;const h=harness(path=>path.endsWith('/search')?{engine:'Qdrant',status:available?'OK':'UNAVAILABLE',vectorUsed:available,message:available?'真实命中':'向量服务不可用',elapsedMs:18,hits:available?[{documentId:'1',generation:'g1',chunkNo:0,title:'交易规则',text:'观察期为七天',path:null,pageNumber:null,score:0.75}]:[]}:undefined)
 try{await tick();h.question.value=' 信用观察期多久？ ';h.limit.value=3;await h.search();assert.deepEqual(h.writes()[0].body,{question:'信用观察期多久？',limit:3});assert.equal(h.searchResult.value.hits[0].text,'观察期为七天');available=false;await h.search();assert.equal(h.searchResult.value.vectorUsed,false);assert.equal(h.searchResult.value.hits.length,0);assert.match(h.searchResult.value.message,/不可用/)}finally{h.close()}
})
test('换账号或关闭预览后迟到结果不回填',async()=>{
 const pending=deferred(),h=harness(path=>path.endsWith('/search')||path==='/admin/knowledge/documents/1'?pending.promise:undefined)
 try{await tick();h.question.value='查询资料';const job=h.search();h.openDocument({id:'1'});h.drawer.value=false;h.switch();pending.resolve({engine:'Qdrant',status:'OK',vectorUsed:true,hits:[],elapsedMs:1});await job;await tick();assert.equal(h.searchResult.value,null);assert.equal(h.preview.value,null);assert.equal(h.question.value,'')}finally{h.close()}
})


test('索引轮询不叠加请求，隐藏后迟到结果不修改当前记录',async()=>{
 const pending=deferred();let lists=0;const h=harness(path=>path.endsWith('/status')?service({indexingCount:1}):path.includes('/documents?')?(++lists===1?page([doc({status:'INDEXING'})]):pending.promise):undefined)
 try{await tick();await h.poll();await h.poll();assert.equal(lists,2);assert.equal(h.listLoading.value,false);h.hide();pending.resolve(page([doc({title:'隐藏前迟到内容'})]));await tick();assert.equal(h.rows.value[0].status,'INDEXING');assert.notEqual(h.rows.value[0].title,'隐藏前迟到内容');assert.equal(h.timerCount(),0)}finally{h.close()}
})
test('文档停用后旧检索请求迟到，不恢复已失效证据',async()=>{
 const pending=deferred(),h=harness((path,method)=>path.endsWith('/search')?pending.promise:path.endsWith('/enabled')&&method==='PUT'?doc({enabled:false,revision:'revision-2'}):undefined)
 try{await tick();h.question.value='检索规则';const job=h.search();await h.updateDocument(doc({enabled:true}),'enabled',false);pending.resolve({engine:'Qdrant',status:'OK',vectorUsed:true,hits:[{documentId:'1',generation:'old',chunkNo:0,title:'已停用规则',text:'旧依据',pageNumber:null,score:0.9}],elapsedMs:1});await job;assert.equal(h.searchResult.value,null);assert.equal(h.searchLoading.value,false)}finally{h.close()}
})

test('检索接受后端数字documentId并归一化，原文预览使用相同字符串编号',async()=>{
 const h=harness(path=>path.endsWith('/search')?{engine:'QDRANT',status:'READY',vectorUsed:true,hits:[{documentId:1,generation:'g1',chunkNo:0,title:'交易规则',text:'真实依据',pageNumber:null,score:0.8}],elapsedMs:4}:undefined)
 try{await tick();h.question.value='交易规则';await h.search();assert.equal(h.searchError.value,'');assert.equal(h.searchResult.value.hits[0].documentId,'1');h.openDocument({id:h.searchResult.value.hits[0].documentId});await tick();assert.equal(h.selectedId.value,'1');assert.equal(h.preview.value.document.id,'1')}finally{h.close()}
})
test('不安全或非法检索文档编号拒绝展示，避免跳转到精度丢失的文档',async()=>{
 for(const id of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1,'../1','0','1?other=2',null]){
  const h=harness(path=>path.endsWith('/search')?{engine:'QDRANT',status:'READY',vectorUsed:true,hits:[{documentId:id,generation:'g1',chunkNo:0,title:'交易规则',text:'依据',pageNumber:null,score:0.8}],elapsedMs:4}:undefined)
  try{await tick();h.question.value='交易规则';await h.search();assert.match(h.searchError.value,/返回异常/);assert.equal(h.searchResult.value,null)}finally{h.close()}
 }
})
test('检索测试独立页只读取服务状态，不加载或轮询文档列表',async()=>{
 const h=harness(path=>path.endsWith('/status')?service({indexingCount:3}):undefined,'search');try{await tick();assert.deepEqual(h.calls.map(x=>x.path),['/admin/knowledge/status']);assert.equal(h.timerCount(),0);await h.refresh();assert.equal(h.calls.length,2);assert.ok(h.calls.every(x=>x.path==='/admin/knowledge/status'))}finally{h.close()}
})
test('上传弹窗失败保留文件和标题，成功后关闭且文档仍待手动发布',async()=>{
 let fail=true;const h=harness((path,method)=>method==='POST'?(fail?Promise.reject(Error('上传失败')):doc({enabled:false})):undefined);try{await tick();h.uploadOpen.value=true;h.chooseFile({raw:new File(['交易规则'],'规则.txt')});await h.upload();assert.equal(h.uploadOpen.value,true);assert.ok(h.file.value);fail=false;await h.upload();assert.equal(h.uploadOpen.value,false);assert.equal(h.file.value,null);assert.ok(h.writes().every(x=>!x.path.includes('/enabled')))}finally{h.close()}
})
