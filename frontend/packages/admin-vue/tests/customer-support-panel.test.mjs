import * as workspace from '../src/workspace.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {defineAsyncComponent,computed,nextTick,reactive,ref,watch,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const compile=name=>ts.transpileModule(parse(fs.readFileSync(new URL('../src/'+name+'.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const source=compile('CustomerSupportPanel')
const tick=()=>new Promise(resolve=>setTimeout(resolve,0))
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}}
const configuration=(extra={})=>({aiEnabled:false,modelReady:true,notice:'真实配置状态',...extra})
const summary=(id='1',status='WAITING')=>({id,subject:'商品交付咨询 '+id,status,updatedAt:'2026-10-26T12:00:00',lastMessagePreview:'想了解交付安排'})
const detail=(id='1',status='WAITING',extra={})=>({...summary(id,status),messages:[{id:'m1',role:'USER',content:'请帮我核对交付流程',createdAt:'2026-10-26T12:00:00'}],goodsId:'28',assignedStaffId:status==='HUMAN'?7:null,...extra})
const list=(content=[summary('1'),summary('2')],totalElements=content.length)=>({content,totalElements})
const defaults=path=>path==='/admin/support/config'?configuration():path.includes('?')?list():detail(path.split('/').at(-1))
function panel(api=async path=>defaults(path),confirm=async()=>{},view){
 const scope=effectScope(),version=ref(0),session=ref({userInfo:{id:'7',roles:['ADMIN']}}),props=reactive({revision:0,view}),events=[],unmount=[],timers=new Map(),listeners=new Map()
 let timerId=0
 const document={visibilityState:'visible',addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name)}}
 const deps={computed,nextTick,ref,watch,onBeforeUnmount:fn=>unmount.push(fn),defineProps:()=>props,defineEmits:()=>name=>events.push(name),api,date:String,session,sessionVersion:version,ElMessageBox:{confirm},document,setInterval:(fn,delay)=>{assert.equal(delay,5000);timers.set(++timerId,fn);return timerId},clearInterval:id=>timers.delete(id)}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {counts,clearSelection,allowed,config,configLoading,configSaving,configError,rows,page,total,status,listLoading,listError,listLoaded,selectedId,detail,detailLoading,detailError,operation,actionError,draft,canReply,canTakeover,canClose,loadConfig,saveAi,loadList,changeStatus,changePage,selectConversation,loadDetail,act,refresh,roleName,messagesViewport,assignedToMe,conversationStatus,statusNote};')(...Object.values(deps)))
 return{...value,props,version,session,events,pollTick:async()=>{for(const callback of [...timers.values()])callback();await tick()},timerCount:()=>timers.size,listenerCount:()=>listeners.size,setVisible:visible=>{document.visibilityState=visible?'visible':'hidden';listeners.get('visibilitychange')?.()},switch:(roles=['ADMIN'])=>{version.value++;session.value={userInfo:{id:'7',roles}}},close:()=>{unmount.forEach(fn=>fn());scope.stop()}}
}

test('初次加载全部会话，不自动打开详情或请求独立设置',async()=>{
 const paths=[],p=panel(async path=>{paths.push(path);return defaults(path)})
 try{await tick();assert.deepEqual(paths,['/admin/support/conversations?page=0&size=20']);assert.equal(p.config.value,null);assert.equal(p.rows.value[0].id,'1');assert.equal(p.detail.value,null);assert.equal(p.selectedId.value,'')}finally{p.close()}
})

test('模型未就绪阻止启用，已开启时仍允许关闭',async()=>{
 const writes=[];let enabled=false
 const p=panel(async(path,method,body)=>{if(method==='PUT'){writes.push(body);enabled=body.aiEnabled}return path.endsWith('/config')?configuration({modelReady:false,aiEnabled:enabled}):defaults(path)})
 try{await tick();await p.loadConfig();await p.saveAi(true);assert.equal(writes.length,0);enabled=true;await p.loadConfig();await p.saveAi(false);assert.deepEqual(writes,[{aiEnabled:false}]);assert.equal(p.config.value.aiEnabled,false)}finally{p.close()}
})

test('配置保存失败不乐观切换，重新读取前禁止再次盲写',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='PUT'){writes++;throw new Error('网络中断，保存状态待确认')}return defaults(path)})
 try{await tick();await p.loadConfig();await p.saveAi(true);assert.equal(p.config.value.aiEnabled,false);assert.match(p.configError.value,/待确认/);await p.saveAi(true);assert.equal(writes,1);await p.loadConfig();assert.equal(p.configError.value,'')}finally{p.close()}
})

test('列表失败和空列表分开处理，错误不伪装成暂无会话',async()=>{
 const p=panel(async path=>{if(path.includes('?'))throw new Error('会话服务不可用');return defaults(path)})
 try{await tick();assert.match(p.listError.value,/不可用/);assert.equal(p.listLoaded.value,false);assert.equal(p.rows.value.length,0);assert.equal(p.listLoading.value,false)}finally{p.close()}
})

test('列表响应不符合契约显示格式错误，不默认为空',async()=>{
 const p=panel(async path=>path.includes('?')?{rows:[]}:defaults(path))
 try{await tick();assert.match(p.listError.value,/格式异常/);assert.equal(p.listLoaded.value,false)}finally{p.close()}
})

test('状态筛选变化丢弃旧请求，分页从第一页重新读取',async()=>{
 const pending=deferred(),paths=[];const p=panel(path=>{paths.push(path);if(path.endsWith('page=0&size=20'))return pending.promise;return Promise.resolve(path.includes('?')?list([summary('human','HUMAN')]):defaults(path))})
 try{await tick();p.changeStatus('HUMAN');await tick();pending.resolve(list([summary('old')]));await tick();assert.equal(p.rows.value[0].id,'human');assert.equal(p.page.value,1);assert.equal(p.listLoading.value,false);assert.ok(paths.includes('/admin/support/conversations?page=0&size=20&status=HUMAN'))}finally{p.close()}
})

test('当前页被处理至越界后读取最后有效页，不停留在空分页',async()=>{
 const paths=[];const p=panel(async path=>{paths.push(path);return path.includes('?')?list([summary()],1):defaults(path)})
 try{await tick();p.changePage(3);await tick();assert.equal(p.page.value,1);assert.equal(p.rows.value[0].id,'1');assert.equal(p.listLoading.value,false);assert.ok(paths.includes('/admin/support/conversations?page=2&size=20'))}finally{p.close()}
})

test('切换选中会话后，旧聊天记录不会覆盖新会话',async()=>{
 const pending=deferred(),p=panel(path=>path.endsWith('/1')?pending.promise:Promise.resolve(defaults(path)))
 try{await tick();const first=p.selectConversation(p.rows.value[0]);await p.selectConversation(p.rows.value[1]);pending.resolve(detail('1'));await first;assert.equal(p.selectedId.value,'2');assert.equal(p.detail.value.id,'2');assert.equal(p.detailLoading.value,false)}finally{p.close()}
})

test('接管后使用返回的人工状态，不自动发出AI或人工消息',async()=>{
 const calls=[],p=panel(async(path,method)=>{if(method==='POST'){calls.push(path);return detail('1','HUMAN')}return defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);assert.equal(p.canReply.value,false);assert.match(p.statusNote.value,/等待人工接待，助手会继续回复/);assert.match(p.statusNote.value,/模型不可用时提供平台规则指引/);await p.act('takeover');assert.equal(p.detail.value.status,'HUMAN');assert.match(p.statusNote.value,/已由你接管，助手已停止自动回复/);assert.equal(p.canReply.value,true);assert.deepEqual(calls,['/admin/support/conversations/1/takeover'])}finally{p.close()}
})

test('人工回复失败保留文字，同内容重试使用相同clientMessageId',async()=>{
 const sent=[];let attempt=0
 const p=panel(async(path,method,body)=>{if(path.endsWith('/messages')){sent.push(body);if(++attempt===1)throw new Error('请求超时');return detail('1','HUMAN')}return path.endsWith('/1')?detail('1','HUMAN'):defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value=' 已核对，请按双方约定交付 ';await p.act('messages');assert.match(p.actionError.value,/超时/);assert.equal(p.draft.value,' 已核对，请按双方约定交付 ');await p.act('messages');assert.equal(sent[0].content,'已核对，请按双方约定交付');assert.match(sent[0].clientMessageId,/^[A-Za-z0-9_-]{1,64}$/);assert.equal(sent[0].clientMessageId,sent[1].clientMessageId);assert.equal(p.draft.value,'');assert.equal(p.operation.value,'')}finally{p.close()}
})

test('失败回复换成新内容生成新编号，不能把不同文字合并为同一条',async()=>{
 const sent=[],p=panel(async(path,method,body)=>{if(path.endsWith('/messages')){sent.push(body);throw new Error('服务不可用')}return path.endsWith('/1')?detail('1','HUMAN'):defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value='第一条真实回复';await p.act('messages');p.draft.value='修订后的不同内容';await p.act('messages');assert.notEqual(sent[0].clientMessageId,sent[1].clientMessageId)}finally{p.close()}
})

test('重复点击回复只提交一次，人工归属冲突显示后端原因',async()=>{
 const pending=deferred();let sends=0;const p=panel(path=>{if(path.endsWith('/messages')){sends++;return pending.promise}return Promise.resolve(path.endsWith('/1')?detail('1','HUMAN'):defaults(path))})
 try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value='请补充交付信息';const first=p.act('messages');await p.act('messages');assert.equal(sends,1);pending.reject(new Error('仅接管该会话的管理员可以回复'));await first;assert.match(p.actionError.value,/仅接管/);assert.equal(p.draft.value,'请补充交付信息')}finally{p.close()}
})

test('切换会话保留各自草稿，上一会话的回复晚到不清空新草稿',async()=>{
 const pending=deferred(),p=panel(path=>path.endsWith('/messages')?pending.promise:Promise.resolve(/\/conversations\/[12]$/.test(path)?detail(path.split('/').at(-1),'HUMAN'):defaults(path)))
 try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value='第一会话的内容';const first=p.act('messages');await p.selectConversation(p.rows.value[1]);p.draft.value='第二会话的内容';pending.resolve(detail('1','HUMAN'));await first;assert.equal(p.detail.value.id,'2');assert.equal(p.draft.value,'第二会话的内容');assert.equal(p.operation.value,'')}finally{p.close()}
})

test('切换管理员清空草稿和记录，迟到的发送结果不恢复旧账号数据',async()=>{
 const pending=deferred(),p=panel(path=>path.endsWith('/messages')?pending.promise:Promise.resolve(path.endsWith('/1')?detail('1','HUMAN'):defaults(path)))
 try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value='上个管理员的内容';const job=p.act('messages');p.switch();assert.equal(p.detail.value,null);assert.equal(p.draft.value,'');await tick();pending.resolve(detail('1','HUMAN'));await job;assert.equal(p.detail.value,null);assert.equal(p.selectedId.value,'');assert.equal(p.operation.value,'')}finally{p.close()}
})

test('非管理员无客服读取与写入权限，SUPER_ADMIN和ROLE_ADMIN兼容',async()=>{
 const calls=[],p=panel(async(...args)=>{calls.push(args);return defaults(args[0])})
 try{p.switch(['STUDENT']);await tick();await p.loadConfig();await p.loadList();await p.saveAi(true);assert.equal(p.allowed.value,false);assert.equal(calls.length,0);p.switch(['ROLE_SUPER_ADMIN']);await tick();assert.equal(p.allowed.value,true);assert.deepEqual(calls.map(args=>args[0]),['/admin/support/conversations?page=0&size=20'])}finally{p.close()}
})

test('关闭确认期间切换账号或卸载，确认结果不能继续提交',async()=>{
 for(const mode of ['switch','unmount']){const pending=deferred(),writes=[];const p=panel(async(path,method)=>{if(method==='POST')writes.push(path);return defaults(path)},()=>pending.promise)
  try{await tick();await p.selectConversation(p.rows.value[0]);const job=p.act('close');if(mode==='switch')p.switch();else p.close();pending.resolve();await job;assert.equal(writes.length,0)}finally{if(mode!=='unmount')p.close()}}
})

test('取消关闭不报错，确认关闭采用服务端已关闭状态',async()=>{
 let cancel=true,writes=0;const p=panel(async(path,method)=>{if(method==='POST'){writes++;return detail('1','CLOSED')}return defaults(path)},async()=>{if(cancel)throw 'cancel'})
 try{await tick();await p.selectConversation(p.rows.value[0]);await p.act('close');assert.equal(writes,0);assert.equal(p.actionError.value,'');cancel=false;await p.act('close');assert.equal(writes,1);assert.equal(p.detail.value.status,'CLOSED');assert.equal(p.canReply.value,false);assert.equal(p.canClose.value,false)}finally{p.close()}
})

test('只有GROUNDED_MODEL消息标AI客服，固定指引不冒充模型生成',()=>{
 const p=panel();try{assert.equal(p.roleName({role:'AI',mode:'GROUNDED_MODEL'}),'AI 客服');assert.equal(p.roleName({role:'AI',mode:'RULE_ONLY'}),'平台规则指引');assert.equal(p.roleName({role:'SYSTEM'}),'系统记录')}finally{p.close()}
})

test('客服与知识库导航受角色限制，模型入口直达已有AI配置子页',()=>{
 const app=compile('App'),scope=effectScope(),session=ref({userInfo:{roles:['ADMIN']}}),version=ref(0)
 const deps={...workspace,defineAsyncComponent,computed,ref,watch,reactive,onMounted:()=>{},onBeforeUnmount:()=>{},resources:Object.fromEntries(['inventory','reviews','campuses','categories','tags','roles','payments','logistics','reports','notifications','logs'].map(key=>[key,{name:key,note:'test resource'}])),can:()=>true,refreshAccess:async()=>{},session,sessionVersion:version,api:async()=>{},saveSession:()=>{},date:String,amount:String,label:String,tone:String,safeUrl:String,ElMessage:{},ElMessageBox:{},...Object.fromEntries(['Shop','Tickets','Warning','Refresh','User','Medal','SwitchButton','Search','CircleCheck','ChatLineSquare','DataAnalysis','Grid','School','PriceTag','Key','Wallet','Van','Bell','Document','Star','Picture'].map(name=>[name,{}]))}
 const value=scope.run(()=>new Function(...Object.keys(deps),app+';return {navigate,configureSupportModel,tab,algorithmSection,navGroups};')(...Object.values(deps)))
 try{value.navigate('support');assert.equal(value.tab.value,'support');value.navigate('knowledge');assert.equal(value.tab.value,'knowledge');assert.equal(value.navGroups.value.some(g=>g.items.some(i=>i.key==='knowledge')),true);value.configureSupportModel();assert.equal(value.tab.value,'ai-settings');assert.equal(value.algorithmSection.value,'assistant');value.navigate('dashboard');value.navigate('algorithms');assert.equal(value.algorithmSection.value,'risk');session.value={userInfo:{roles:['STUDENT']}};value.navigate('support');assert.equal(value.tab.value,'risk-reviews');assert.equal(value.navGroups.value.some(g=>g.items.some(i=>i.key==='support')),false);value.navigate('knowledge');assert.equal(value.tab.value,'risk-reviews');assert.equal(value.navGroups.value.some(g=>g.items.some(i=>i.key==='knowledge')),false)}finally{scope.stop()}
})

test('风险组件仅接受复核、训练和规则独立页面，配置页由独立组件承接',()=>{
 const algorithm=compile('AlgorithmsPanel')
 for(const initialSection of [undefined,'risk','model','rules','assistant','external','unknown']){const scope=effectScope();const deps={computed,ref,watch:()=>{},onBeforeUnmount:()=>{},defineProps:()=>({revision:0,initialSection}),defineEmits:()=>()=>{},api:async()=>{},sessionVersion:ref(0),date:String,ElMessage:{}}
  try{const value=scope.run(()=>new Function(...Object.keys(deps),algorithm+';return section.value;')(...Object.values(deps)));assert.equal(value,['risk','model','rules'].includes(initialSection)?initialSection:'risk')}finally{scope.stop()}}
})


test('进入会话显示最新消息，刷新不打断查看历史，发出回复后回到最新',async()=>{
 const p=panel(async(path,method)=>method==='POST'||path.endsWith('/1')?detail('1','HUMAN'):defaults(path))
 try{await tick();const viewport={scrollHeight:1000,clientHeight:300,scrollTop:0};p.messagesViewport.value=viewport;await p.selectConversation(p.rows.value[0]);await tick();assert.equal(viewport.scrollTop,1000);viewport.scrollTop=20;await p.loadDetail();await tick();assert.equal(viewport.scrollTop,20);p.draft.value='已核对当前进度';await p.act('messages');await tick();assert.equal(viewport.scrollTop,1000)}finally{p.close()}
})


test('人工归属与当前管理员一致才可回复，其他客服接管后只读且不重复接管',async()=>{
 let owner=7;const writes=[],p=panel(async(path,method)=>{if(method==='POST')writes.push(path);return path.endsWith('/1')?detail('1','HUMAN',{assignedStaffId:owner}):defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);assert.equal(p.canReply.value,true);assert.equal(p.conversationStatus.value,'由你接待');owner=8;await p.loadDetail();assert.equal(p.assignedToMe.value,false);assert.equal(p.conversationStatus.value,'其他客服处理中');assert.match(p.statusNote.value,/其他客服接管/);assert.match(p.statusNote.value,/助手已停止自动回复/);assert.equal(p.canReply.value,false);assert.equal(p.canTakeover.value,false);assert.equal(p.canClose.value,true);p.draft.value='不能冒名回复';await p.act('messages');await p.act('takeover');assert.deepEqual(writes,[])}finally{p.close()}
})

test('归属缺失或当前管理员ID未读取时不推断为本人接管',async()=>{
 let owner=null;const writes=[],p=panel(async(path,method)=>{if(method==='POST')writes.push(path);return path.endsWith('/1')?detail('1','HUMAN',{assignedStaffId:owner}):defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);assert.equal(p.conversationStatus.value,'人工归属待确认');assert.match(p.statusNote.value,/助手已停止自动回复/);assert.equal(p.canReply.value,false);owner=7;await p.loadDetail();assert.equal(p.canReply.value,true);delete p.session.value.userInfo.id;assert.equal(p.assignedToMe.value,false);assert.equal(p.canReply.value,false);p.draft.value='身份未确认不得发送';await p.act('messages');assert.deepEqual(writes,[])}finally{p.close()}
})


test('可见客服页定时读取新咨询和学生补充消息，不改变筛选页码或草稿',async()=>{
 let revision=0;const paths=[]
 const p=panel(async path=>{paths.push(path);if(path.includes('?'))return list(revision?[summary('1','HUMAN'),summary('3')]:[summary('1','HUMAN')]);if(path.endsWith('/1'))return detail('1','HUMAN',{messages:revision?[{id:'m2',role:'USER',content:'学生刚补充的问题'}]:detail('1','HUMAN').messages});return defaults(path)})
 try{await tick();assert.equal(p.timerCount(),1);await p.selectConversation(p.rows.value[0]);p.draft.value='正在整理的回复';revision=1;const before=paths.length;await p.pollTick();assert.equal(paths.length,before+2);assert.equal(p.rows.value.length,2);assert.equal(p.detail.value.messages[0].content,'学生刚补充的问题');assert.equal(p.draft.value,'正在整理的回复');assert.equal(p.status.value,'');assert.equal(p.page.value,1);assert.equal(p.selectedId.value,'1');assert.equal(p.canReply.value,true)}finally{p.close()}
})

test('静默轮询不重复读同一资源、不锁编辑，并且旧读取不能覆盖发送结果',async()=>{
 const pending=deferred();let detailReads=0
 const p=panel(async(path,method)=>{if(path.endsWith('/messages'))return detail('1','HUMAN',{messages:[{id:'m3',role:'STAFF',content:'刚发送的回复'}]});if(path.endsWith('/1'))return ++detailReads===1?detail('1','HUMAN'):pending.promise;return defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value='刚发送的回复';await p.pollTick();assert.equal(detailReads,2);assert.equal(p.detailLoading.value,false);assert.equal(p.canReply.value,true);await p.pollTick();assert.equal(detailReads,2);await p.act('messages');assert.equal(p.detail.value.messages[0].content,'刚发送的回复');pending.resolve(detail('1','HUMAN',{messages:[{id:'m1',role:'USER',content:'较旧读取'}]}));await tick();assert.equal(p.detail.value.messages[0].content,'刚发送的回复');assert.equal(p.operation.value,'');assert.equal(p.draft.value,'')}finally{p.close()}
})

test('隐藏后台时暂停轮询并丢弃旧结果，恢复可见即刷新服务端新状态',async()=>{
 const pending=deferred();let reads=0;const p=panel(async path=>{if(path.endsWith('/1'))return ++reads===1?detail('1','HUMAN'):reads===2?pending.promise:detail('1','HUMAN',{subject:'可见后最新记录'});return defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);await p.pollTick();p.setVisible(false);assert.equal(p.timerCount(),0);pending.resolve(detail('1','HUMAN',{subject:'隐藏前迟到旧记录'}));await tick();assert.notEqual(p.detail.value.subject,'隐藏前迟到旧记录');const before=reads;await p.pollTick();assert.equal(reads,before);p.setVisible(true);await tick();assert.equal(p.timerCount(),1);assert.equal(p.detail.value.subject,'可见后最新记录')}finally{p.close();assert.equal(p.timerCount(),0);assert.equal(p.listenerCount(),0)}
})

test('轮询读取期间客服滚动查看历史，响应到达不拉回底部',async()=>{
 const pending=deferred();let reads=0;const p=panel(path=>path.endsWith('/1')?(++reads===1?Promise.resolve(detail('1','HUMAN')):pending.promise):Promise.resolve(defaults(path)))
 try{await tick();const viewport={scrollHeight:1000,clientHeight:300,scrollTop:0};p.messagesViewport.value=viewport;await p.selectConversation(p.rows.value[0]);await tick();viewport.scrollTop=700;await p.pollTick();viewport.scrollTop=20;pending.resolve(detail('1','HUMAN',{messages:[{id:'m2',role:'USER',content:'新消息'}]}));await tick();assert.equal(viewport.scrollTop,20);assert.equal(p.detail.value.messages[0].content,'新消息')}finally{p.close()}
})

test('轮询权限随账号变化停用，迟到列表不会写回新身份',async()=>{
 const pending=deferred();let listReads=0;const paths=[];const p=panel(path=>{paths.push(path);return path.includes('?')?(++listReads===1?Promise.resolve(list()):pending.promise):Promise.resolve(defaults(path))})
 try{await tick();assert.equal(p.timerCount(),1);await p.pollTick();p.switch(['STUDENT']);await tick();assert.equal(p.timerCount(),0);const before=paths.length;pending.resolve(list([summary('99')]));await tick();await p.pollTick();assert.equal(paths.length,before);assert.equal(p.rows.value.length,0);assert.equal(p.detail.value,null);assert.equal(p.allowed.value,false)}finally{p.close()}
})

test('已关闭会话不继续定时拉取详情，队列仍刷新并保留历史记录',async()=>{
 const paths=[];const p=panel(async path=>{paths.push(path);return path.endsWith('/1')?detail('1','CLOSED'):defaults(path)})
 try{await tick();await p.selectConversation(p.rows.value[0]);const before=paths.length;await p.pollTick();assert.equal(paths.length,before+1);assert.ok(paths.at(-1).includes('/admin/support/conversations?'));assert.equal(p.detail.value.status,'CLOSED');assert.equal(p.detail.value.messages.length,1);assert.equal(p.canReply.value,false)}finally{p.close()}
})


test('轮询网络失败后仍阻止盲回，下一次完整读成功才恢复可回复状态',async()=>{
 const pending=deferred();let reads=0;const p=panel(path=>path.endsWith('/1')?(++reads===1?Promise.resolve(detail('1','HUMAN')):reads===2?Promise.reject(new Error('读取暂时失败')):pending.promise):Promise.resolve(defaults(path)))
 try{await tick();await p.selectConversation(p.rows.value[0]);await p.pollTick();assert.match(p.detailError.value,/读取暂时/);assert.equal(p.canReply.value,false);await p.pollTick();assert.match(p.detailError.value,/读取暂时/);assert.equal(p.canReply.value,false);pending.resolve(detail('1','HUMAN'));await tick();assert.equal(p.detailError.value,'');assert.equal(p.canReply.value,true)}finally{p.close()}
})

test('接待设置独立页只读取配置，不加载会话或启动会话轮询',async()=>{
 const paths=[],p=panel(async path=>{paths.push(path);return defaults(path)},async()=>{},'settings');try{await tick();assert.deepEqual(paths,['/admin/support/config']);assert.equal(p.timerCount(),0);p.props.revision++;await tick();assert.deepEqual(paths,['/admin/support/config','/admin/support/config'])}finally{p.close()}
})
test('返回会话列表保留未发出的回复，重新进入后可继续编辑',async()=>{
 const p=panel(async path=>path.includes('?')?list():path.endsWith('/config')?configuration():detail('1','HUMAN'));try{await tick();await p.selectConversation(p.rows.value[0]);p.draft.value='尚未发送的处理说明';p.clearSelection();assert.equal(p.selectedId.value,'');assert.equal(p.detail.value,null);await p.selectConversation(p.rows.value[0]);assert.equal(p.draft.value,'尚未发送的处理说明')}finally{p.close()}
})

test('空队列仍能看到其他状态的总数，轮询保留显式筛选，换账号清掉旧计数',async()=>{
 const p=panel(async path=>({...list(path.includes('status=WAITING')?[]:[summary('1','HUMAN')]),statusCounts:{HUMAN:1,WAITING:0,CLOSED:0,AI:0}}))
 try{
  await tick();assert.equal(p.counts.value[''],1)
  p.changeStatus('WAITING');await tick();await p.pollTick()
  assert.equal(p.status.value,'WAITING');assert.equal(p.total.value,0);assert.equal(p.counts.value.HUMAN,1)
  p.switch(['USER']);assert.equal(p.counts.value,null)
 }finally{p.close()}
})
