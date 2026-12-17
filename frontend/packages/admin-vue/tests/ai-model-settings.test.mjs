import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {computed,reactive,ref,watch,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const descriptor=parse(fs.readFileSync(new URL('../src/AiModelSettings.vue',import.meta.url),'utf8')).descriptor
const source=ts.transpileModule(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
const tick=()=>new Promise(r=>setTimeout(r,0))
const saved=(extra={})=>({revision:'draft-1',providerName:'测试用服务',endpoint:'https://model.example/v1/chat/completions',model:'fixture-model',keyPresent:true,jsonMode:true,saved:true,canActivate:false,activationRemainingMs:extra.canActivate?1800000:0,...extra})
const initial=()=>({active:{revision:'active-1',enabled:true,model:'current-model'},draft:saved()})
function panel(api,confirm=async()=>true){
 const scope=effectScope(),version=ref(0),props=reactive({revision:0}),events=[],unmount=[],timers=[];let clock=Date.now()
 const deps={Date:{now:()=>clock},setInterval:fn=>{timers.push(fn);return fn},clearInterval:fn=>{const i=timers.indexOf(fn);if(i>=0)timers.splice(i,1)},computed,reactive,ref,watch,onBeforeUnmount:fn=>unmount.push(fn),defineProps:()=>props,defineEmits:()=>name=>events.push(name),api,sessionVersion:version,date:String,ElMessage:{success:()=>{}},ElMessageBox:{confirm}}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {setupStep,setupActionLabel,continueSetup,form,draft,active,loading,busy,error,lastTest,dirty,complete,canActivate,testExpired,testStatusLabel,load,reload,save,testConnection,activate,disable};')(...Object.values(deps)))
 return{...value,version,props,events,advance:ms=>{clock+=ms;timers.forEach(fn=>fn())},close:()=>{unmount.forEach(fn=>fn());scope.stop()}}
}
test('配置只读密钥存在状态，输入框始终为空',async()=>{
 const p=panel(async()=>initial())
 try{await tick();assert.equal(p.form.apiKey,'');assert.equal(p.draft.value.keyPresent,true);assert.equal(p.dirty.value,false);assert.equal(p.active.value.model,'current-model')}finally{p.close()}
})
test('保存携带草稿版本，成功后清空新密钥且不替换启用模型',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(method==='PUT'){payload=body;return saved({revision:'draft-2'})}return initial()})
 try{await tick();p.form.apiKey='new-test-key';await p.save();assert.equal(payload.expectedRevision,'draft-1');assert.equal(payload.apiKey,'new-test-key');assert.equal(p.form.apiKey,'');assert.equal(p.draft.value.revision,'draft-2');assert.equal(p.active.value.model,'current-model');assert.deepEqual(p.events,['changed'])}finally{p.close()}
})
test('保存冲突保留输入和新密钥，展示真实错误',async()=>{
 const p=panel(async(path,method)=>{if(method==='PUT')throw new Error('配置已被修改，请重新读取');return initial()})
 try{await tick();p.form.model='edited-model';p.form.apiKey='keep-test-key';await p.save();assert.equal(p.form.model,'edited-model');assert.equal(p.form.apiKey,'keep-test-key');assert.match(p.error.value,/已被修改/);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('未保存的修改阻止测试和启用',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return {...initial(),draft:saved({canActivate:true})}})
 try{await tick();p.form.model='unsaved';await p.testConnection();await p.activate();assert.equal(writes,0);assert.equal(p.canActivate.value,false)}finally{p.close()}
})
test('真实测试失败展示原因并保持启用模型',async()=>{
 const p=panel(async(path,method)=>method==='POST'?{success:false,message:'服务商拒绝鉴权',durationMs:13,draft:saved({testStatus:'FAILED'})}:initial())
 try{await tick();await p.testConnection();assert.equal(p.lastTest.value.success,false);assert.match(p.lastTest.value.message,/鉴权/);assert.equal(p.active.value.model,'current-model');assert.equal(p.canActivate.value,false)}finally{p.close()}
})
test('测试通过后按已测试版本启用，立即展示服务器启用结果',async()=>{
 const calls=[];const p=panel(async(path,method,body)=>{if(path.endsWith('/test'))return {success:true,message:'请求通过',durationMs:40,draft:saved({canActivate:true})};if(path.endsWith('/activate')){calls.push(body);return{revision:'draft-1',enabled:true,model:'fixture-model'}}return initial()})
 try{await tick();await p.testConnection();assert.equal(p.canActivate.value,true);await p.activate();assert.deepEqual(calls,[{revision:'draft-1'}]);assert.equal(p.active.value.model,'fixture-model');assert.equal(p.canActivate.value,false)}finally{p.close()}
})
test('切换账号清空密钥，丢弃上一账号的迟到保存结果',async()=>{
 const pending=deferred();let reads=0;const p=panel((path,method)=>method==='PUT'?pending.promise:Promise.resolve(++reads===1?initial():{active:{enabled:false},draft:saved({revision:'other-account'})}))
 try{await tick();p.form.apiKey='discard-test-key';const job=p.save();p.version.value++;assert.equal(p.form.apiKey,'');await tick();pending.resolve(saved({revision:'stale-account'}));await job;assert.equal(p.draft.value.revision,'other-account');assert.equal(p.busy.value,false);assert.deepEqual(p.events,[])}finally{p.close()}
})
test('取消重新读取会保留未保存的输入',async()=>{
 let reads=0;const p=panel(async()=>{reads++;return initial()},async()=>{throw new Error('cancel')})
 try{await tick();p.form.apiKey='keep-test-key';await p.reload();assert.equal(reads,1);assert.equal(p.form.apiKey,'keep-test-key')}finally{p.close()}
})
test('连续点击测试只提交一次，停用发送当前启用版本',async()=>{
 const pending=deferred();let probes=0,disabled
 const p=panel((path,method,body)=>{if(path.endsWith('/test')){probes++;return pending.promise}if(path.endsWith('/disable')){disabled=body;return Promise.resolve({revision:'disabled-2',enabled:false})}return Promise.resolve(initial())})
 try{await tick();const one=p.testConnection();await p.testConnection();assert.equal(probes,1);pending.resolve({success:false,message:'超时',durationMs:20000,draft:saved()});await one;await p.disable();assert.deepEqual(disabled,{revision:'active-1'});assert.equal(p.active.value.enabled,false)}finally{p.close()}
})

test('配置读取失败禁止盲目保存，重新读取后才能编辑',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='PUT')writes++;throw new Error('配置暂时无法读取')})
 try{await tick();assert.equal(p.draft.value,null);assert.equal(p.dirty.value,false);await p.save();assert.equal(writes,0);assert.match(p.error.value,/无法读取/)}finally{p.close()}
})


test('测试有效期随时间到期，页面自动禁止启用并提示重新测试',async()=>{
 let activations=0;const p=panel(async(path,method)=>{if(path.endsWith('/activate'))activations++;return {...initial(),draft:saved({canActivate:true,testStatus:'PASSED',activationRemainingMs:1500})}})
 try{await tick();assert.equal(p.canActivate.value,true);p.advance(1499);assert.equal(p.canActivate.value,true);p.advance(1);assert.equal(p.canActivate.value,false);assert.equal(p.testExpired.value,true);assert.match(p.testStatusLabel.value,/过期/);await p.activate();assert.equal(activations,0);assert.equal(p.active.value.enabled,true)}finally{p.close()}
})

test('重新读取服务器已过期的通过记录不会恢复可启用状态',async()=>{
 const p=panel(async()=>({...initial(),draft:saved({canActivate:false,testStatus:'PASSED',activationRemainingMs:0})}))
 try{await tick();assert.equal(p.canActivate.value,false);assert.equal(p.testExpired.value,true);await p.reload();assert.equal(p.canActivate.value,false);assert.match(p.testStatusLabel.value,/过期/)}finally{p.close()}
})

test('重测失败不会继续沿用上次通过的凭证，读取确认后才能恢复',async()=>{
 let reads=0;const p=panel(async(path)=>{if(path.endsWith('/test'))throw new Error('请求超时，请重新读取');reads++;return {...initial(),draft:saved({canActivate:true,testStatus:'PASSED',activationRemainingMs:20000})}})
 try{await tick();assert.equal(p.canActivate.value,true);await p.testConnection();assert.equal(p.canActivate.value,false);assert.equal(p.lastTest.value,null);assert.equal(p.draft.value.testStatus,'UNKNOWN');assert.match(p.error.value,/超时/);await p.reload();assert.equal(reads,2);assert.equal(p.canActivate.value,true)}finally{p.close()}
})

test('重新读取遗留测试中状态，提醒管理员重新测试而非永久等待',async()=>{
 const p=panel(async()=>({...initial(),draft:saved({testStatus:'TESTING'})}))
 try{await tick();assert.equal(p.busy.value,false);assert.equal(p.canActivate.value,false);assert.match(p.testStatusLabel.value,/未完成.*重新测试/)}finally{p.close()}
})

test('单一步骤按钮分别保存测试启用，不在保存时自动测试或启用',async()=>{
 const calls=[];const p=panel(async(path,method)=>{if(method)calls.push(path);if(method==='PUT')return saved({revision:'new-draft'});if(path.endsWith('/test'))return{success:true,message:'通过',durationMs:10,draft:saved({revision:'new-draft',canActivate:true,testStatus:'PASSED'})};if(path.endsWith('/activate'))return{revision:'new-draft',enabled:true};return initial()});try{await tick();p.form.model='new-model';assert.equal(p.setupStep.value,'save');p.continueSetup();await tick();assert.equal(calls.length,1);assert.equal(p.setupStep.value,'test');p.continueSetup();await tick();assert.equal(calls.length,2);assert.equal(p.setupStep.value,'activate');p.continueSetup();await tick();assert.equal(calls.length,3);assert.equal(p.setupStep.value,'active');assert.equal(p.setupActionLabel.value,'当前配置已启用')}finally{p.close()}
})
test('连接测试失败或过期时单步入口继续要求测试，不能跳到启用',async()=>{const p=panel(async path=>path.endsWith('/test')?{success:false,message:'失败',durationMs:1,draft:saved({testStatus:'FAILED'})}:initial());try{await tick();p.continueSetup();await tick();assert.equal(p.setupStep.value,'test');p.draft.value=saved({canActivate:true,testStatus:'PASSED'});p.advance(1800001);assert.equal(p.setupStep.value,'test');assert.equal(p.canActivate.value,false)}finally{p.close()}})

test('尚未测试的配置不显示连接失败',async()=>{
 const p=panel(async()=>({...initial(),draft:saved({testStatus:'NOT_TESTED'})}))
 try{await tick();assert.equal(p.testStatusLabel.value,'尚未测试')}finally{p.close()}
})
