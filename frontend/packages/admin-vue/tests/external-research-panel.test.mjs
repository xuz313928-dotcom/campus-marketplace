import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {computed,ref,watch,reactive,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const descriptor=parse(fs.readFileSync(new URL('../src/ExternalResearchPanel.vue',import.meta.url),'utf8')).descriptor
const source=ts.transpileModule(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const tick=()=>new Promise(resolve=>setTimeout(resolve,0))
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
const bundle=()=>({sourceType:'EXTERNAL_OLIST_DELIVERY_V1',usage:'RESEARCH_ONLY',provenance:{sources:[]},dataset:{usableSamples:5},models:{student:{type:'regression_tree'}},report:{metrics:{teacher:{f1:.15},student:{f1:.11,brier:.051173},baseline:{f1:.10,brier:.050748}}}})
const saved=()=>({available:true,recordId:4,bundle:bundle()})
function panel(api,mode){
 const scope=effectScope(),version=ref(0),props=reactive({revision:0,mode}),unmount=[],downloads=[],messages=[],emitted=[]
 const deps={computed,ref,watch,onBeforeUnmount:fn=>unmount.push(fn),defineProps:()=>props,defineEmits:()=>event=>emitted.push(event),api,sessionVersion:version,date:String,ElMessage:{success:message=>messages.push(message)},TextEncoder,Blob:globalThis.Blob,URL:{createObjectURL:()=>{downloads.push(true);return'blob:test'},revokeObjectURL:()=>{}},document:{createElement:()=>({click:()=>{}})}}
 const state=scope.run(()=>new Function(...Object.keys(deps),source+';return {record,candidate,filename,error,loading,busy,verification,loaded,bundle,reportTab,metricRows,brierObservation,studentTargetDescription,servingObservation,load,chooseFile,importBundle,verify,exportBundle};')(...Object.values(deps)))
 return{...state,version,props,downloads,messages,emitted,close:()=>{unmount.forEach(fn=>fn());scope.stop()}}
}
function event(value,{name='bundle.json',size,text}={}){const raw=JSON.stringify(value);return{target:{value:'selected',files:[{name,size:size??Buffer.byteLength(raw),text:text||(async()=>raw)}]}}}
test('未导入时保留真实空态和本地脚本步骤，不制造研究报告',async()=>{
 const p=panel(async()=>({available:false}))
 try{await tick();assert.equal(p.loaded.value,true);assert.equal(p.bundle.value,null);assert.deepEqual(p.metricRows.value,[]);assert.match(descriptor.template.content,/python scripts\/train-external-olist.py/);assert.match(descriptor.template.content,/不用于本站信誉计分/);assert.doesNotMatch(descriptor.template.content,/云端训练/)}finally{p.close()}
})
test('真实研究指标分别展示教师学生基线，学生Brier更差时明确说明',async()=>{
 const p=panel(async()=>saved())
 try{await tick();assert.deepEqual(p.metricRows.value.map(row=>row.f1),[.15,.11,.10]);assert.match(p.brierObservation.value,/0.051173.*高于.*0.050748/);assert.match(p.brierObservation.value,/概率误差更大/)}finally{p.close()}
})
test('超限文件和无效JSON不会进入导入候选',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return{available:false}})
 try{await tick();await p.chooseFile(event(bundle(),{size:200*1024+1}));assert.match(p.error.value,/200KB/);assert.equal(p.candidate.value,null);await p.chooseFile(event(bundle(),{text:async()=>'{bad'}));assert.match(p.error.value,/JSON格式无效/);await p.importBundle();assert.equal(writes,0)}finally{p.close()}
})
test('非研究用途文件不能导入，合格文件选择后才可提交',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(method==='POST'){payload=body;return saved()}return{available:false}})
 try{await tick();await p.chooseFile(event({...bundle(),usage:'CAMPUS'}));assert.equal(p.candidate.value,null);await p.chooseFile(event(bundle()));assert.equal(p.filename.value,'bundle.json');assert.equal(payload,undefined);await p.importBundle();assert.equal(payload.bundle.usage,'RESEARCH_ONLY');assert.equal(p.record.value.recordId,4);assert.equal(p.candidate.value,null);assert.equal(p.messages.length,1)}finally{p.close()}
})
test('导入失败保留当前报告和候选文件，不显示成功',async()=>{
 const p=panel(async(path,method)=>{if(method==='POST')throw new Error('来源校验未通过');return saved()})
 try{await tick();await p.chooseFile(event(bundle()));await p.importBundle();assert.equal(p.record.value.recordId,4);assert.ok(p.candidate.value);assert.match(p.error.value,/来源校验未通过/);assert.deepEqual(p.messages,[]);assert.equal(p.busy.value,'')}finally{p.close()}
})
test('核验必须检查逐项结果，passed为true但存在不匹配也显示失败',async()=>{
 const p=panel(async(path,method)=>method==='POST'?{passed:true,checked:1,recordId:4,results:[{index:0,actual:.2,expected:.3,matched:false}]}:saved())
 try{await tick();await p.verify();assert.equal(p.verification.value.passed,false);assert.equal(p.verification.value.results[0].matched,false)}finally{p.close()}
})
test('重新核验网络失败会清除旧通过结果，不继续显示成功',async()=>{
 let checks=0;const p=panel(async(path,method)=>{if(method==='POST'){if(checks++)throw new Error('验证超时');return{passed:true,checked:1,results:[{index:0,actual:.2,expected:.2,matched:true}]}}return saved()})
 try{await tick();await p.verify();assert.equal(p.verification.value.passed,true);await p.verify();assert.equal(p.verification.value,null);assert.match(p.error.value,/验证超时/)}finally{p.close()}
})
test('不完整验证响应与不同版本报告不能标记通过',async()=>{
 let checks=0;const p=panel(async(path,method)=>method==='POST'?(checks++?{passed:true,checked:1,recordId:99,results:[{actual:.2,expected:.2,matched:true}]}:{passed:true,checked:0,results:[]}):saved())
 try{await tick();await p.verify();assert.equal(p.verification.value,null);assert.match(p.error.value,/响应不完整/);await p.verify();assert.equal(p.verification.value,null);assert.match(p.error.value,/报告已被更新/)}finally{p.close()}
})
test('切换管理员后丢弃迟到导入结果并清空候选',async()=>{
 const pending=deferred();const p=panel((path,method)=>method==='POST'?pending.promise:Promise.resolve({available:false}))
 try{await tick();await p.chooseFile(event(bundle()));const job=p.importBundle();p.version.value++;assert.equal(p.candidate.value,null);pending.resolve(saved());await job;await tick();assert.equal(p.record.value,null);assert.equal(p.busy.value,'');assert.deepEqual(p.messages,[])}finally{p.close()}
})
test('文件读取期间切换管理员不会载入上一会话候选',async()=>{
 const pending=deferred();const p=panel(async()=>({available:false}))
 try{await tick();const job=p.chooseFile(event(bundle(),{text:()=>pending.promise}));p.version.value++;pending.resolve(JSON.stringify(bundle()));await job;assert.equal(p.candidate.value,null);assert.equal(p.filename.value,'')}finally{p.close()}
})
test('导出期间切换管理员不触发下载，连续核验仅提交一次',async()=>{
 const pending=deferred();let writes=0;const p=panel((path,method)=>{if(path.endsWith('/export'))return pending.promise;if(method==='POST'){writes++;return pending.promise}return Promise.resolve(saved())})
 try{await tick();const check=p.verify();await p.verify();assert.equal(writes,1);pending.resolve({passed:true,checked:1,results:[{actual:.2,expected:.2,matched:true}]});await check;const job=p.exportBundle();p.version.value++;await job;assert.equal(p.downloads.length,0)}finally{p.close()}
})
test('读取失败保留旧报告但禁止以旧版本触发核验',async()=>{
 let reads=0,writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;if(reads++)throw new Error('读取失败');return saved()})
 try{await tick();await p.load();assert.equal(p.record.value.recordId,4);assert.equal(p.loaded.value,false);await p.verify();assert.equal(writes,0);assert.match(p.error.value,/读取失败/)}finally{p.close()}
})

test('V2十特征模型沿用来源与研究工件标识，导入后刷新上方可启用版本',async()=>{
 const v2={...bundle(),schemaVersion:2,models:{student:{type:'regression_tree',featureNames:['itemCount','estimatedDays','purchaseHour','purchaseWeekday','sellerCompletedCount','sellerLateRate','sellerMeanDeliveryDays','sellerMeanDelayDays','sellerCompleted30d','sellerLateRate30d']}}};let payload
 const p=panel(async(path,method,body)=>{if(method==='POST'){payload=body;return{available:true,recordId:20,bundle:v2}}return{available:false}})
 try{await tick();await p.chooseFile(event(v2));await p.importBundle();assert.equal(payload.bundle.schemaVersion,2);assert.equal(payload.bundle.sourceType,'EXTERNAL_OLIST_DELIVERY_V1');assert.equal(p.record.value.recordId,20);assert.deepEqual(p.emitted,['imported']);assert.doesNotMatch(descriptor.template.content,/<DeliveryPredictionPanel/);assert.doesNotMatch(descriptor.template.content,/当前报告：模型/)}finally{p.close()}
})
test('V2混合标签训练与旧版同分区对照如实展示，不继续写只学教师',async()=>{
 const v2={...bundle(),schemaVersion:2,distillationTargets:'teacher_probability_and_observed_train_label',report:{...bundle().report,previousStudent:{metrics:{f1:.09,brier:.06}},evaluationProtocol:{claimsIndependentGeneralization:false}}};const p=panel(async()=>({available:true,recordId:20,bundle:v2}))
 try{await tick();assert.match(p.studentTargetDescription.value,/真实训练标签/);assert.equal(p.metricRows.value.length,4);assert.equal(p.metricRows.value.find(row=>row.key==='previous').brier,.06);assert.match(descriptor.template.content,/不作为新的独立泛化证据/)}finally{p.close()}
})
test('六张真实来源表的十五特征V2结果可选择导入，不硬卡来源表数量',async()=>{
 const value={...bundle(),schemaVersion:2,provenance:{sources:['orders','items','products','customers','sellers','geolocation'].map(name=>({name}))},models:{student:{type:'additive_regression_trees',featureNames:['itemCount','estimatedDays','purchaseHour','purchaseWeekday','sellerCompletedCount','sellerLateRate','sellerMeanDeliveryDays','sellerMeanDelayDays','sellerCompleted30d','sellerLateRate30d','totalWeightKg','totalVolumeLiters','maxDimensionCm','sameState','distanceKm']}}};let payload
 const p=panel(async(path,method,body)=>{if(method==='POST'){payload=body;return{available:true,recordId:21,bundle:value}}return{available:false}})
 try{await tick();await p.chooseFile(event(value));assert.ok(p.candidate.value);await p.importBundle();assert.equal(payload.bundle.provenance.sources.length,6);assert.equal(payload.bundle.models.student.featureNames.length,15);assert.equal(p.record.value.recordId,21)}finally{p.close()}
})
test('当前适用范围覆盖与Brier局限单独展示，不用整体改进代替范围内概率校准',async()=>{
 const value={...bundle(),splits:{test:{samples:18956}},serving:{inRangeTestSamples:16997},report:{...bundle().report,inRangeMetrics:{student:{brier:.035869321523440724},baseline:{brier:.034775808536946604}}}};const p=panel(async()=>({available:true,recordId:22,bundle:value}))
 try{await tick();assert.match(p.servingObservation.value,/16,997 \/ 18,956/);assert.match(p.servingObservation.value,/0.035869.*0.034776/);assert.match(p.servingObservation.value,/不作校准概率/)}finally{p.close()}
})
test('导入页面不请求和堆入已有报告，刷新保留已选文件',async()=>{
 const calls=[],p=panel(async path=>{calls.push(path);return saved()},'import')
 try{await tick();assert.deepEqual(calls,[]);assert.equal(p.record.value,null);await p.chooseFile(event(bundle()));p.props.revision++;await tick();assert.ok(p.candidate.value);assert.deepEqual(calls,[])}finally{p.close()}
})
test('旧会话的导入响应不能触发页面跳转',async()=>{
 const pending=deferred();const p=panel((path,method)=>method==='POST'?pending.promise:Promise.resolve(saved()),'import')
 try{await p.chooseFile(event(bundle()));const job=p.importBundle();p.version.value++;pending.resolve(saved());await job;assert.deepEqual(p.emitted,[]);assert.equal(p.record.value,null);assert.equal(p.candidate.value,null)}finally{p.close()}
})
