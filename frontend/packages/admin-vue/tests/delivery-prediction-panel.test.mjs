import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {computed,ref,watch,reactive,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const descriptor=parse(fs.readFileSync(new URL('../src/DeliveryPredictionPanel.vue',import.meta.url),'utf8')).descriptor
const source=ts.transpileModule(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const tick=()=>new Promise(resolve=>setTimeout(resolve,0))
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
const active=(extra={})=>({recordId:8,artifactSha256:'a'.repeat(64),revision:3,activatedAt:'2026-12-04T10:00:00',...extra})
const item=(extra={})=>({recordId:8,artifactSha256:'a'.repeat(64),schemaVersion:2,modelType:'regression_tree',eligibility:{eligible:true,reason:'独立测试满足外部交付参考门槛'},...extra})
const models=(extra={})=>({items:[item(),item({recordId:9})],active:active(),...extra})
const cases=(extra={})=>({activeRecordId:8,items:[{id:'public-001',observedAt:'2018-06-01T10:00:00',features:{itemCount:1,estimatedDays:20,purchaseHour:10,purchaseWeekday:4,sellerCompletedCount:50,sellerLateRate:.1,sellerMeanDeliveryDays:9,sellerMeanDelayDays:-11,sellerCompleted30d:8,sellerLateRate30d:.125}},{id:'public-002',observedAt:'2018-06-02T10:00:00',features:{itemCount:2}}],...extra})
const prediction=(extra={})=>({available:true,probability:.17,score:.17,scoreKind:'UNCALIBRATED_MODEL_SCORE',usage:'PRIORITIZATION_ONLY',threshold:.12,alert:true,model:active(),scope:'EXTERNAL_DELIVERY_ASSISTANCE',case:{id:'public-001',observedAt:'2018-06-01T10:00:00',observedLabel:0},latencyMs:4,...extra})
const featureDefinitions=()=>Object.keys(cases().items[0].features).map(name=>({name,min:name==='sellerMeanDelayDays'?-100:0,max:10000,unit:'source'}))
const defaults=path=>path.endsWith('/models')?models():path.endsWith('/cases')?cases():prediction()
function panel(api,mode){
 const scope=effectScope(),version=ref(0),props=reactive({revision:0,mode}),unmount=[],messages=[]
 const deps={computed,reactive,ref,watch,onBeforeUnmount:fn=>unmount.push(fn),defineProps:()=>props,api,sessionVersion:version,date:String,ElMessage:{success:message=>messages.push(message)}}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {versionRows,detailsOpen,inspectedModel,inspectModel,activateModel,models,active,cases,casesRecordId,featureDefinitions,featureInputs,inputSection,inputMode,definitionsReady,alertLabel,ranking,rankError,canRank,rank,scorePoints,rangeText,featureRows,selectedModelId,selectedCaseId,modelReady,casesReady,modelsLoading,casesLoading,busy,modelError,casesError,error,prediction,selectedModel,activeModel,selectedCase,canActivate,canPredict,featureRows,unavailableDetails,load,loadModels,loadCases,activate,disable,predict};')(...Object.values(deps)))
 return{...value,version,props,messages,close:()=>{unmount.forEach(fn=>fn());scope.stop()}}
}
test('无启用模型时保留真实空态，不产生概率或默认成功',async()=>{
 const p=panel(async path=>path.endsWith('/models')?models({items:[],active:active({recordId:null,revision:0})}):cases({items:[],activeRecordId:null}))
 try{await tick();assert.equal(p.modelReady.value,true);assert.equal(p.active.value.recordId,null);assert.equal(p.canActivate.value,false);assert.equal(p.canPredict.value,false);assert.equal(p.prediction.value,null)}finally{p.close()}
})
test('未达到启用门槛的旧模型可查看，但直接调用也不能启用',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/models')?models({items:[item({recordId:2,schemaVersion:1,eligibility:{eligible:false,reason:'旧版本仅供报告回看'}})],active:active({recordId:null,revision:0})}):cases({items:[],activeRecordId:null})})
 try{await tick();assert.equal(p.selectedModelId.value,2);assert.equal(p.selectedModel.value.schemaVersion,1);await p.activate();assert.equal(writes,0);assert.equal(p.canActivate.value,false)}finally{p.close()}
})
test('切换模型携带当前revision，收到真实启用响应后重读相应订单',async()=>{
 let payload,caseReads=0;const p=panel(async(path,method,body)=>{if(path.endsWith('/activate')){payload=body;return active({recordId:9,revision:4})}if(path.endsWith('/cases'))return ++caseReads===1?cases():cases({activeRecordId:9});return models()})
 try{await tick();p.selectedModelId.value=9;assert.equal(p.canActivate.value,true);await p.activate();assert.deepEqual(payload,{recordId:9,expectedRevision:3});assert.equal(p.active.value.recordId,9);assert.equal(p.active.value.revision,4);assert.equal(caseReads,2);assert.equal(p.canPredict.value,true);assert.equal(p.messages.length,1)}finally{p.close()}
})
test('切换冲突保留真实旧状态并阻止盲目重提，重新读取后才能操作',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST'){writes++;throw new Error('当前模型已被其他管理员更新')}return defaults(path)})
 try{await tick();p.selectedModelId.value=9;await p.activate();assert.equal(p.active.value.recordId,8);assert.equal(p.modelReady.value,false);assert.match(p.error.value,/重新读取/);assert.deepEqual(p.messages,[]);await p.activate();assert.equal(writes,1);await p.load();assert.equal(p.modelReady.value,true)}finally{p.close()}
})
test('停用使用真实revision并清空旧预测与订单，停用后无法继续预测',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/disable')){payload=body;return active({recordId:null,revision:4})}return defaults(path)})
 try{await tick();await p.predict();assert.equal(p.prediction.value.available,true);await p.disable();assert.deepEqual(payload,{expectedRevision:3});assert.equal(p.active.value.recordId,null);assert.equal(p.prediction.value,null);assert.deepEqual(p.cases.value,[]);assert.equal(p.canPredict.value,false)}finally{p.close()}
})
test('真实订单预测仅提交caseId，结果显示服务端模型版本和事后回看标签',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/predict')){payload=body;return prediction()}return defaults(path)})
 try{await tick();assert.equal(p.prediction.value,null);assert.equal(p.selectedCaseId.value,'public-001');assert.equal(p.featureRows.value.length,10);await p.predict();assert.deepEqual(payload,{caseId:'public-001'});assert.equal(p.prediction.value.probability,.17);assert.equal(p.prediction.value.case.observedLabel,0);assert.equal(p.prediction.value.model.revision,3);assert.match(descriptor.template.content,/实际交付回看/);assert.match(descriptor.template.content,/不改变信誉分或交易裁决/)}finally{p.close()}
})
test('真实输入缺失或越界时展示不可用原因，不虚构概率',async()=>{
 const p=panel(async path=>path.endsWith('/predict')?{available:false,reason:'特征不足或超出适用范围',missingFeatures:['estimatedDays'],outOfRange:[{feature:'itemCount'}]}:defaults(path))
 try{await tick();await p.predict();assert.equal(p.prediction.value.available,false);assert.equal(p.prediction.value.probability,undefined);assert.match(p.unavailableDetails.value,/预计交付时长/);assert.match(p.unavailableDetails.value,/订单商品件数/)}finally{p.close()}
})
test('启用模型与订单样本版本不一致时禁止预测',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/cases')?cases({activeRecordId:9}):defaults(path)})
 try{await tick();assert.equal(p.canPredict.value,false);await p.predict();assert.equal(writes,0)}finally{p.close()}
})
test('模型列表局部失败不影响真实订单读取，但不能用未知模型状态推断',async()=>{
 const p=panel(async path=>{if(path.endsWith('/models'))throw new Error('模型读取失败');return cases()})
 try{await tick();assert.equal(p.cases.value.length,2);assert.equal(p.modelReady.value,false);assert.equal(p.canPredict.value,false);assert.match(p.modelError.value,/读取失败/)}finally{p.close()}
})
test('订单列表失败与无订单区分，旧样本不能继续预测',async()=>{
 let reads=0;const p=panel(async path=>{if(path.endsWith('/cases')){if(reads++)throw new Error('真实订单暂不可读取');return cases()}return models()})
 try{await tick();await p.loadCases();assert.equal(p.cases.value.length,2);assert.equal(p.casesReady.value,false);assert.equal(p.canPredict.value,false);assert.match(p.casesError.value,/暂不可读取/)}finally{p.close()}
})
test('预测返回其他模型版本、订单或错误domain时不能确认结果',async()=>{
 let checks=0;const p=panel(async path=>path.endsWith('/predict')?[prediction({model:active({revision:4})}),prediction({case:{id:'other'}}),prediction({scope:'CAMPUS_CREDIT'})][checks++]:defaults(path))
 try{await tick();await p.predict();assert.equal(p.prediction.value,null);assert.match(p.error.value,/已变化/);assert.equal(p.modelReady.value,false);await p.load();await p.predict();assert.equal(p.prediction.value,null);await p.load();await p.predict();assert.equal(p.prediction.value,null);assert.match(p.error.value,/响应不完整/)}finally{p.close()}
})
test('预测等待中更换订单会丢弃迟到结果，结束后解除等待',async()=>{
 const pending=deferred();const p=panel(path=>path.endsWith('/predict')?pending.promise:Promise.resolve(defaults(path)))
 try{await tick();const job=p.predict();p.selectedCaseId.value='public-002';pending.resolve(prediction());await job;assert.equal(p.prediction.value,null);assert.equal(p.busy.value,'');assert.equal(p.selectedCaseId.value,'public-002')}finally{p.close()}
})
test('切换管理员清空模型和旧预测，不恢复上一会话的启用操作',async()=>{
 const pending=deferred();let generation=0;const p=panel((path,method)=>method==='POST'?pending.promise:Promise.resolve(generation?path.endsWith('/models')?models({active:active({recordId:null,revision:0}),items:[]}):cases({items:[],activeRecordId:null}):defaults(path)))
 try{await tick();p.selectedModelId.value=9;const job=p.activate();generation=1;p.version.value++;pending.resolve(active({recordId:9,revision:4}));await job;await tick();assert.equal(p.active.value.recordId,null);assert.equal(p.prediction.value,null);assert.equal(p.busy.value,'');assert.deepEqual(p.messages,[])}finally{p.close()}
})
test('预测重入只提交一次，第二次失败不会保留上次成功结果',async()=>{
 const pending=deferred();let writes=0;const p=panel(path=>{if(path.endsWith('/predict')){writes++;return writes===1?pending.promise:Promise.reject(new Error('预测请求超时'))}return Promise.resolve(defaults(path))})
 try{await tick();const job=p.predict();await p.predict();assert.equal(writes,1);pending.resolve(prediction());await job;assert.equal(p.prediction.value.available,true);await p.predict();assert.equal(p.prediction.value,null);assert.match(p.error.value,/预测请求超时/)}finally{p.close()}
})
test('不完整模型状态和假概率响应不显示已启用或预测成功',async()=>{
 const p=panel(async path=>path.endsWith('/models')?{items:[],active:{recordId:8}}:cases())
 try{await tick();assert.equal(p.modelReady.value,false);assert.match(p.modelError.value,/响应不完整/)}finally{p.close()}
 const q=panel(async path=>path.endsWith('/predict')?prediction({probability:1.5}):defaults(path))
 try{await tick();await q.predict();assert.equal(q.prediction.value,null);assert.match(q.error.value,/响应不完整/)}finally{q.close()}
})

test('展开真实特征输入保持十项空白，缺填字段逐项说明且不发起预测',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/cases')?cases({featureDefinitions:featureDefinitions()}):defaults(path)})
 try{await tick();p.inputSection.value='features';assert.equal(p.inputMode.value,'features');assert.equal(p.definitionsReady.value,true);assert.deepEqual(Object.keys(p.featureInputs),[]);await p.predict();assert.equal(writes,0);assert.match(p.error.value,/请填写：.*订单商品件数.*预计交付时长/);assert.equal(p.prediction.value,null)}finally{p.close()}
})
test('完整真实特征提交同域与模型revision，case为空时不捏造实际标签',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/cases'))return cases({featureDefinitions:featureDefinitions()});if(path.endsWith('/predict')){payload=body;return prediction({case:null})}return models()})
 try{await tick();p.inputSection.value='features';Object.assign(p.featureInputs,cases().items[0].features,{sellerLateRate:0,sellerLateRate30d:0});await p.predict();assert.equal(payload.domain,'OLIST_DELIVERY');assert.equal(payload.expectedRevision,3);assert.equal(payload.caseId,undefined);assert.equal(Object.keys(payload.features).length,10);assert.equal(payload.features.sellerLateRate,0);assert.equal(p.prediction.value.inputMode,'features');assert.equal(p.prediction.value.case,null)}finally{p.close()}
})
test('手输超范围值保留原始输入，由服务端拒绝并显示特征原因',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/cases'))return cases({featureDefinitions:featureDefinitions()});if(path.endsWith('/predict')){payload=body;return{available:false,reason:'输入超出模型训练范围，未输出概率',outOfRange:['estimatedDays']}}return models()})
 try{await tick();p.inputSection.value='features';Object.assign(p.featureInputs,cases().items[0].features,{estimatedDays:20000});await p.predict();assert.equal(payload.features.estimatedDays,20000);assert.equal(p.featureInputs.estimatedDays,20000);assert.equal(p.prediction.value.available,false);assert.match(p.unavailableDetails.value,/预计交付时长/)}finally{p.close()}
})
test('从真实case切到手输模式会清除结果，迟到case预测不能恢复',async()=>{
 const pending=deferred();const p=panel(path=>path.endsWith('/predict')?pending.promise:Promise.resolve(path.endsWith('/cases')?cases({featureDefinitions:featureDefinitions()}):models()))
 try{await tick();const job=p.predict();p.inputSection.value='features';pending.resolve(prediction());await job;assert.equal(p.prediction.value,null);assert.equal(p.busy.value,'');p.inputSection.value='';assert.equal(p.inputMode.value,'case')}finally{p.close()}
})
test('手输预测等待中更改任何特征会丢弃旧输入结果',async()=>{
 const pending=deferred();const p=panel(path=>path.endsWith('/predict')?pending.promise:Promise.resolve(path.endsWith('/cases')?cases({featureDefinitions:featureDefinitions()}):models()))
 try{await tick();p.inputSection.value='features';Object.assign(p.featureInputs,cases().items[0].features);const job=p.predict();p.featureInputs.itemCount=3;pending.resolve(prediction({case:null}));await job;assert.equal(p.prediction.value,null);assert.equal(p.busy.value,'')}finally{p.close()}
})
test('模型真实特征范围变化时清空旧表单，并丢弃旧范围预测结果',async()=>{
 const pending=deferred();let reads=0;const p=panel(path=>{if(path.endsWith('/predict'))return pending.promise;if(path.endsWith('/cases')){const definitions=featureDefinitions();if(reads++)definitions[0].max=99;return Promise.resolve(cases({featureDefinitions:definitions}))}return Promise.resolve(models())})
 try{await tick();p.inputSection.value='features';Object.assign(p.featureInputs,cases().items[0].features);const job=p.predict();await p.loadCases();assert.deepEqual(Object.keys(p.featureInputs),[]);pending.resolve(prediction({case:null}));await job;assert.equal(p.prediction.value,null);assert.equal(p.busy.value,'')}finally{p.close()}
})
test('没有服务端特征定义时只允许已有真实订单预测，不生成默认输入范围',async()=>{
 const p=panel(async path=>defaults(path))
 try{await tick();assert.equal(p.canPredict.value,true);p.inputSection.value='features';assert.equal(p.definitionsReady.value,false);assert.equal(p.canPredict.value,false);assert.deepEqual(p.featureDefinitions.value,[])}finally{p.close()}
})
const physicalFeatures={totalWeightKg:1.25,totalVolumeLiters:3.8,maxDimensionCm:25,sameState:0,distanceKm:540}
const definitions15=()=>[...featureDefinitions(),...Object.keys(physicalFeatures).map(name=>({name,min:0,max:name==='sameState'?1:10000,unit:'source'}))]
test('十五特征schema生成完整空白表单，提交全部真实物流物理特征',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/cases'))return cases({featureDefinitions:definitions15()});if(path.endsWith('/predict')){payload=body;return prediction({case:null})}return models()})
 try{await tick();p.inputSection.value='features';assert.equal(p.definitionsReady.value,true);assert.deepEqual(Object.keys(p.featureInputs),[]);Object.assign(p.featureInputs,cases().items[0].features,physicalFeatures);await p.predict();assert.equal(Object.keys(payload.features).length,15);assert.equal(payload.features.sameState,0);assert.equal(payload.features.totalWeightKg,1.25);assert.equal(payload.features.totalVolumeLiters,3.8);assert.equal(payload.features.distanceKm,540);assert.equal(p.prediction.value.available,true)}finally{p.close()}
})
test('十五特征缺少物理信息时列明缺填项，不用零补齐预测',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/cases')?cases({featureDefinitions:definitions15()}):models()})
 try{await tick();p.inputSection.value='features';Object.assign(p.featureInputs,cases().items[0].features);await p.predict();assert.equal(writes,0);assert.match(p.error.value,/商品总重量.*商品总体积.*商品最长边.*是否同州配送.*配送距离/);assert.equal(p.featureInputs.totalWeightKg,undefined)}finally{p.close()}
})
test('同州配送只接受0或1，物理单位在真实特征中清晰展示',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/cases')?cases({featureDefinitions:definitions15(),items:[{...cases().items[0],features:{...cases().items[0].features,...physicalFeatures}}]}):models()})
 try{await tick();assert.equal(p.featureRows.value.length,15);assert.equal(p.featureRows.value.find(row=>row.name==='商品总重量').value,'1.25 kg');assert.match(p.rangeText(definitions15().find(row=>row.name==='sameState')),/0=跨州，1=同州/);p.inputSection.value='features';Object.assign(p.featureInputs,cases().items[0].features,physicalFeatures,{sameState:.5});await p.predict();assert.equal(writes,0);assert.match(p.error.value,/请填写0或1/)}finally{p.close()}
})
test('非标准十四项或用新字段替换基础字段不能成为可输入schema',async()=>{
 let state=0;const p=panel(async path=>path.endsWith('/cases')?cases({featureDefinitions:state?definitions15().filter(row=>row.name!=='estimatedDays'):definitions15().slice(0,14)}):models())
 try{await tick();p.inputSection.value='features';assert.equal(p.definitionsReady.value,false);assert.equal(p.canPredict.value,false);state=1;await p.loadCases();assert.equal(p.definitionsReady.value,false)}finally{p.close()}
})
test('阈值为一表示不触发分类预警，概率为一也不写未达到阈值',async()=>{
 const p=panel(async path=>path.endsWith('/predict')?prediction({probability:1,score:1,threshold:1,alert:false}):defaults(path))
 try{await tick();await p.predict();assert.equal(p.prediction.value.probability,1);assert.equal(p.alertLabel.value,'当前模型不触发分类预警')}finally{p.close()}
})
const ranked=(extra={})=>({available:true,items:[{rank:1,caseId:'public-002',score:.26,observedAt:'2018-06-02T10:00:00'},{rank:2,caseId:'public-001',score:.17,observedAt:'2018-06-01T10:00:00'}],model:active(),scope:'EXTERNAL_DELIVERY_ASSISTANCE',usage:'PRIORITIZATION_ONLY',...extra})
test('单例结果按未校准参考分显示，不把分值包装为延误概率',async()=>{
 const p=panel(async path=>defaults(path))
 try{await tick();await p.predict();assert.equal(p.scorePoints(p.prediction.value.score),'17.00 分');assert.match(descriptor.template.content,/延误关注参考分/);assert.doesNotMatch(descriptor.template.content,/percent\(prediction\.probability\)/);assert.match(descriptor.template.content,/未经概率校准/)}finally{p.close()}
})
test('缺少优先级用途或未校准分数标记的响应不能显示成功',async()=>{
 let reads=0;const p=panel(async path=>path.endsWith('/predict')?prediction(reads++?{usage:'CALIBRATED_PROBABILITY'}:{scoreKind:undefined}):defaults(path))
 try{await tick();await p.predict();assert.equal(p.prediction.value,null);assert.match(p.error.value,/响应不完整/);await p.predict();assert.equal(p.prediction.value,null)}finally{p.close()}
})
test('真实订单排序调用启用版本并展示分数顺序，不先泄露实际标签',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/rank')){payload=body;return ranked()}return defaults(path)})
 try{await tick();assert.equal(p.canRank.value,true);await p.rank();assert.deepEqual(payload,{expectedRevision:3});assert.equal(p.ranking.value.items[0].caseId,'public-002');assert.equal(p.ranking.value.items[0].score,.26);assert.equal(p.ranking.value.items[0].observedLabel,undefined);assert.equal(p.ranking.value.usage,'PRIORITIZATION_ONLY')}finally{p.close()}
})
test('排序失败或不可用清除旧列表，不继续呈现过期关注顺序',async()=>{
 let calls=0;const p=panel(async path=>{if(path.endsWith('/rank')){if(calls++===0)return ranked();throw new Error('排序请求暂不可用')}return defaults(path)})
 try{await tick();await p.rank();assert.ok(p.ranking.value);await p.rank();assert.equal(p.ranking.value,null);assert.match(p.rankError.value,/暂不可用/)}finally{p.close()}
})
test('排序返回错误模型或非递减名次不能确认结果',async()=>{
 let calls=0;const p=panel(async path=>path.endsWith('/rank')?calls++?ranked({items:[{rank:1,caseId:'public-001',score:.1},{rank:2,caseId:'public-002',score:.5}]}):ranked({model:active({revision:4})}):defaults(path))
 try{await tick();await p.rank();assert.equal(p.ranking.value,null);assert.equal(p.modelReady.value,false);await p.load();await p.rank();assert.equal(p.ranking.value,null);assert.match(p.rankError.value,/响应不完整/)}finally{p.close()}
})
test('排序等待中切换会话或重读特征范围，旧排序不能恢复',async()=>{
 const pending=deferred();const p=panel(path=>path.endsWith('/rank')?pending.promise:Promise.resolve(defaults(path)))
 try{await tick();const job=p.rank();p.version.value++;pending.resolve(ranked());await job;await tick();assert.equal(p.ranking.value,null);assert.equal(p.busy.value,'')}finally{p.close()}
 const q=panel(path=>path.endsWith('/rank')?pending.promise:Promise.resolve(defaults(path)))
 try{await tick();const job=q.rank();await q.loadCases();await job;assert.equal(q.ranking.value,null)}finally{q.close()}
})

test('模型管理页只读取版本，不把订单计算与排序请求堆入配置页',async()=>{
 const calls=[],p=panel(async path=>{calls.push(path);return defaults(path)},'versions');try{await tick();assert.deepEqual(calls,['/admin/algorithms/external-research/models']);assert.equal(p.cases.value.length,0);await p.load();assert.equal(calls.every(path=>path.endsWith('/models')),true)}finally{p.close()}
});


test('版本行启用沿用当前revision，未通过验证的行不发请求',async()=>{
 let payload;const p=panel(async(path,method,body)=>{if(path.endsWith('/activate')){payload=body;return active({recordId:9,revision:4})}return models()},'versions')
 try{await tick();await p.activateModel(p.models.value.find(row=>row.recordId===9));assert.deepEqual(payload,{recordId:9,expectedRevision:3});assert.equal(p.active.value.recordId,9);p.models.value.push(item({recordId:10,eligibility:{eligible:false}}));payload=null;await p.activateModel(p.models.value.at(-1));assert.equal(payload,null)}finally{p.close()}
})
test('当前启用版本超出最近列表时仍可见且可停用',async()=>{
 const p=panel(async path=>models({items:[item({recordId:9})]}),'versions')
 try{await tick();assert.equal(p.versionRows.value[0].recordId,8);assert.equal(p.versionRows.value[0].activeFallback,true);p.inspectModel(p.versionRows.value[0]);assert.equal(p.inspectedModel.value.recordId,8);assert.equal(p.detailsOpen.value,true);p.version.value++;assert.equal(p.detailsOpen.value,false);assert.equal(p.inspectedModel.value,null)}finally{p.close()}
})
