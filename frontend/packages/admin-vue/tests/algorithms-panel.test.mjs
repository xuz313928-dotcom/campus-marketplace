import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {computed,ref,watch,reactive,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const descriptor=parse(fs.readFileSync(new URL('../src/AlgorithmsPanel.vue',import.meta.url),'utf8')).descriptor
const source=ts.transpileModule(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
function panel(api){
 const scope=effectScope(),version=ref(0),props=reactive({revision:0}),downloads=[]
 const deps={computed,ref,watch,onBeforeUnmount:()=>{},defineProps:()=>props,defineEmits:()=>()=>{},api,sessionVersion:version,date:String,ElMessage:{success:()=>{}},Blob:globalThis.Blob,URL:{createObjectURL:()=>{downloads.push(true);return 'blob:unit'},revokeObjectURL:()=>{}},document:{createElement:()=>({click:()=>{}})}}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {load,rows,status,busy,error,review,save,selected,reviewOpen,label,reason,saving,train,training,result,report,reportHeading,loadErrors,modeName,snapshotScore,readiness,exportData,exporting};')(...Object.values(deps)))
 return{...value,version,props,downloads,close:()=>scope.stop()}
}
const response=path=>path.endsWith('/status')?{mode:'RULE_ONLY',assistant:{configured:false}}:path.includes('/assessments?')?{content:[],totalElements:0}:{rules:[]}
const tick=()=>new Promise(r=>setTimeout(r,0))
test('算法工作台从真实接口读状态，缺模型不会生成效果',async()=>{
 const p=panel(async path=>response(path))
 try{await tick();assert.equal(p.status.value.mode,'RULE_ONLY');assert.equal(p.status.value.report,undefined);assert.equal(p.status.value.assistant.configured,false)}finally{p.close()}
})
test('切换管理员清空快照和配置状态，旧响应不能写回',async()=>{
 const pending=deferred();let generation=0
 const p=panel(path=>generation===0?pending.promise:Promise.resolve(response(path)))
 try{generation=1;p.version.value++;await tick();assert.equal(p.status.value.mode,'RULE_ONLY');pending.resolve({content:[{id:99}],mode:'old',rules:[]});await tick();assert.equal(p.status.value.mode,'RULE_ONLY');assert.deepEqual(p.rows.value,[]);assert.equal(p.busy.value,false)}finally{p.close()}
})
test('已有复核标签只能查看，不能覆盖实验标签',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return response(path)})
 try{await tick();p.review({id:7,reviewLabel:1,reviewReason:'已有独立复核依据足够详细'});assert.equal(p.label.value,1);assert.equal(p.reason.value,'已有独立复核依据足够详细');await p.save();assert.equal(writes,0)}finally{p.close()}
})
test('复核失败保留依据和弹窗，显示服务端错误',async()=>{
 const p=panel(async(path,method)=>{if(method==='POST')throw new Error('不能复核参与方自己的记录');return response(path)})
 try{await tick();p.review({id:3,reviewLabel:null});p.reason.value='真实证据已核对，但当前账号无独立资格';await p.save();assert.equal(p.reviewOpen.value,true);assert.match(p.error.value,/不能复核/);assert.equal(p.saving.value,false);assert.ok(p.reason.value.length>10)}finally{p.close()}
})
test('导出期间切换管理员不会下载上一会话的数据',async()=>{
 const pending=deferred();const p=panel(path=>path.endsWith('/export')?pending.promise:Promise.resolve(response(path)))
 try{await tick();const job=p.exportData();p.version.value++;pending.resolve({rows:[{groupId:'old'}]});await job;assert.equal(p.downloads.length,0);assert.equal(p.exporting.value,false)}finally{p.close()}
})
test('样本不足的训练请求展示真实原因，不生成测试指标',async()=>{
 const p=panel(async(path,method)=>method==='POST'?{available:false,reason:'真实独立标签不足'}:response(path))
 try{await tick();await p.train();assert.equal(p.result.value.available,false);assert.match(p.result.value.reason,/标签不足/);assert.equal(p.status.value.report,undefined);assert.equal(p.training.value,false)}finally{p.close()}
})

test('平台规则读取失败不吞掉已成功的状态和快照',async()=>{
 const p=panel(async path=>{if(path.endsWith('/knowledge'))throw new Error('知识库暂不可用');if(path.includes('/assessments?'))return{content:[{id:12}],totalElements:1};return{mode:'RULE_ONLY',trainableSamples:0}})
 try{await tick();assert.equal(p.status.value.mode,'RULE_ONLY');assert.equal(p.rows.value[0].id,12);assert.equal(p.busy.value,false);assert.match(p.loadErrors.value[2],/知识库暂不可用/)}finally{p.close()}
})
test('训练成功直接展示返回报告，刷新失败不会变成尚无训练结果',async()=>{
 let afterTraining=false;const trainedReport={trainSize:72,validationSize:24,testSize:24}
 const p=panel(async(path,method)=>{if(method==='POST'){afterTraining=true;return{available:true,report:trainedReport}}if(afterTraining&&path.endsWith('/status'))throw new Error('状态刷新失败');return response(path)})
 try{await tick();await p.train();assert.deepEqual(p.report.value,trainedReport);assert.equal(p.reportHeading.value,'本次训练结果');assert.match(p.loadErrors.value[0],/状态刷新失败/);assert.equal(p.result.value.available,true)}finally{p.close()}
})
test('本次训练不可用时保留历史报告并明确标记本次未生成新模型',async()=>{
 const oldReport={trainSize:90};const p=panel(async(path,method)=>method==='POST'?{available:false,samples:2,reason:'仅2件有效独立商品'}:path.endsWith('/status')?{mode:'VALIDATED_FUSION',report:oldReport}:response(path))
 try{await tick();await p.train();assert.deepEqual(p.report.value,oldReport);assert.match(p.reportHeading.value,/本次未生成新模型/);assert.equal(p.status.value.mode,'VALIDATED_FUSION');assert.equal(p.result.value.samples,2)}finally{p.close()}
})
test('状态未满足训练条件时不会提交训练，已标注数不冒充可训练样本',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/status')?{mode:'RULE_ONLY',labelledSnapshots:150,trainableSamples:3,trainingReadiness:{available:false,samples:3,reason:'不同商品不足'}}:response(path)})
 try{await tick();await p.train();assert.equal(writes,0);assert.equal(p.status.value.labelledSnapshots,150);assert.equal(p.status.value.trainableSamples,3)}finally{p.close()}
})
test('未知模式不标成融合，同时支持已保存快照的两种风险值字段',async()=>{
 const p=panel(async path=>response(path))
 try{await tick();assert.equal(p.modeName('UNKNOWN'),'未知模式');assert.equal(p.modeName(null),'未读取');assert.equal(p.snapshotScore({resultJson:'{"fusedScore":0.42}'}),.42);assert.equal(p.snapshotScore({resultJson:'{"riskScore":0}'}),0);assert.equal(p.snapshotScore({resultJson:'{}'}),null)}finally{p.close()}
})
test('刷新快照不会清除尚未处理的操作错误',async()=>{
 const p=panel(async(path,method)=>{if(method==='POST')throw new Error('复核不独立');return response(path)})
 try{await tick();p.review({id:1});p.reason.value='已经核对完整真实证据用于独立复核';await p.save();await p.load();assert.match(p.error.value,/复核不独立/)}finally{p.close()}
})