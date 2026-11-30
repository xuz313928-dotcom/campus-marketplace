import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {ref,watch,reactive,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const descriptor=parse(fs.readFileSync(new URL('../src/AlgorithmsPanel.vue',import.meta.url),'utf8')).descriptor
const source=ts.transpileModule(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
function panel(api){
 const scope=effectScope(),version=ref(0),props=reactive({revision:0}),downloads=[]
 const deps={ref,watch,onBeforeUnmount:()=>{},defineProps:()=>props,defineEmits:()=>()=>{},api,sessionVersion:version,date:String,ElMessage:{success:()=>{}},Blob:globalThis.Blob,URL:{createObjectURL:()=>{downloads.push(true);return 'blob:unit'},revokeObjectURL:()=>{}},document:{createElement:()=>({click:()=>{}})}}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {load,rows,status,busy,error,review,save,selected,reviewOpen,label,reason,saving,train,training,result,exportData,exporting};')(...Object.values(deps)))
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
