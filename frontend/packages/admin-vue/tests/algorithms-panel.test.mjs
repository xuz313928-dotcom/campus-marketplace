import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {computed,ref,watch,reactive,effectScope} from 'vue'
import {parse} from 'vue/compiler-sfc'
import ts from 'typescript'
const descriptor=parse(fs.readFileSync(new URL('../src/AlgorithmsPanel.vue',import.meta.url),'utf8')).descriptor
const source=ts.transpileModule(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
function panel(api,initialSection='risk'){
 const scope=effectScope(),version=ref(0),props=reactive({revision:0,initialSection}),downloads=[]
 const deps={location:{origin:'https://campus.example'},computed,ref,watch,onBeforeUnmount:()=>{},defineProps:()=>props,defineEmits:()=>()=>{},api,sessionVersion:version,date:String,ElMessage:{success:()=>{}},Blob:globalThis.Blob,URL:{createObjectURL:()=>{downloads.push(true);return 'blob:unit'},revokeObjectURL:()=>{}},document:{createElement:()=>({click:()=>{}})}}
 const value=scope.run(()=>new Function(...Object.keys(deps),source+';return {page,changeReviewPage,activeId,sampleProgress,poolSize,poolTarget,modelSummary,intakeSummary,scenarioPassed,calibrationLabel,changeExposure,changingExposure,canChangeExposure,exposureLabel,controlled,controlledReport,controlledResult,canTrainControlled,trainControlled,linkModel,linkProof,linkProofBusy,linkProofError,loadLinkProof,load,rows,status,busy,error,review,save,selected,reviewOpen,label,reason,saving,train,training,result,report,reportHeading,loadErrors,modeName,snapshotScore,readiness,canTrain,reviewAllowed,canSave,reviewName,reviewState,reviewRestriction,goodsState,goodsUrl,snapshotFeatures,selectedFeatures,riskName,missingNames,section,exportData,exporting,evidenceRows,evidenceLoading,evidenceError,loadEvidence};')(...Object.values(deps)))
 return{...value,version,props,downloads,close:()=>scope.stop()}
}
const response=path=>path.endsWith('/status')?{mode:'RULE_ONLY',assistant:{configured:false},trainingReadiness:{available:true}}:path.includes('/assessments?')?{content:[],totalElements:0}:{rules:[]}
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
 try{await tick();p.review({id:3,reviewLabel:null,reviewState:'PENDING',canReview:true});p.label.value=0;p.reason.value='真实证据已核对，但当前账号无独立资格';await p.save();assert.equal(p.reviewOpen.value,true);assert.match(p.error.value,/不能复核/);assert.equal(p.saving.value,false);assert.ok(p.reason.value.length>10)}finally{p.close()}
})
test('导出期间切换管理员不会下载上一会话的数据',async()=>{
 const pending=deferred();const p=panel(path=>path.endsWith('/export')?pending.promise:Promise.resolve(response(path)))
 try{await tick();const job=p.exportData();p.version.value++;pending.resolve({rows:[{groupId:'old'}]});await job;assert.equal(p.downloads.length,0);assert.equal(p.exporting.value,false)}finally{p.close()}
})
test('样本不足的训练请求展示真实原因，不生成测试指标',async()=>{
 const p=panel(async(path,method)=>method==='POST'?{available:false,reason:'真实独立标签不足'}:response(path))
 try{await tick();await p.train();assert.equal(p.result.value.available,false);assert.match(p.result.value.reason,/标签不足/);assert.equal(p.status.value.report,undefined);assert.equal(p.training.value,false)}finally{p.close()}
})

test('风险复核不请求平台规则，规则故障不会混入复核页面',async()=>{
 const calls=[],p=panel(async path=>{calls.push(path);if(path.endsWith('/knowledge'))throw new Error('知识库暂不可用');if(path.includes('/assessments?'))return{content:[{id:12}],totalElements:1};return{mode:'RULE_ONLY',trainableSamples:0}})
 try{await tick();assert.equal(p.status.value.mode,'RULE_ONLY');assert.equal(p.rows.value[0].id,12);assert.equal(p.busy.value,false);assert.equal(p.loadErrors.value[2],undefined);assert.equal(calls.length,2)}finally{p.close()}
})

test('训练成功直接展示返回报告，刷新失败不会变成尚无训练结果',async()=>{
 let afterTraining=false;const trainedReport={trainSize:72,validationSize:24,testSize:24}
 const p=panel(async(path,method)=>{if(method==='POST'){afterTraining=true;return{available:true,report:trainedReport}}if(afterTraining&&path.endsWith('/status'))throw new Error('状态刷新失败');return response(path)})
 try{await tick();await p.train();assert.deepEqual(p.report.value,trainedReport);assert.equal(p.reportHeading.value,'本次训练结果');assert.match(p.loadErrors.value[0],/状态刷新失败/);assert.equal(p.result.value.available,true)}finally{p.close()}
})
test('本次训练不可用时保留历史报告并明确标记本次未生成新模型',async()=>{
 const oldReport={trainSize:90};const p=panel(async(path,method)=>method==='POST'?{available:false,samples:2,reason:'仅2件有效独立商品'}:path.endsWith('/status')?{mode:'VALIDATED_FUSION',report:oldReport,trainingReadiness:{available:true}}:response(path))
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
 try{await tick();p.review({id:1,reviewState:'PENDING',canReview:true});p.label.value=0;p.reason.value='已经核对完整真实证据用于独立复核';await p.save();await p.load();assert.match(p.error.value,/复核不独立/)}finally{p.close()}
})
test('本站0/120仅代表训练未就绪，规则运行与真实待复核计数仍可读取',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return path.endsWith('/status')?{mode:'RULE_ONLY',assessmentCount:3,pendingSnapshots:3,reviewedSnapshots:0,trainableSamples:0,minimumTrainingSamples:120,trainingReadiness:{available:false,reason:'真实独立样本不足'}}:response(path)})
 try{await tick();assert.equal(p.status.value.mode,'RULE_ONLY');assert.equal(p.status.value.pendingSnapshots,3);assert.equal(p.status.value.reviewedSnapshots,0);assert.equal(p.canTrain.value,false);await p.train();assert.equal(writes,0)}finally{p.close()}
})
test('可独立复核的快照默认暂不登记，必须明确选择结论且有真实依据',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return response(path)})
 try{await tick();p.review({id:168,reviewState:'PENDING',canReview:true,evidenceStatus:'PARTIAL',missingFeatures:['priceDeviation']});p.reason.value='已独立核对真实订单履约事实与商品证据';assert.equal(p.label.value,-1);assert.equal(p.canSave.value,false);await p.save();assert.equal(writes,0);p.label.value=0;assert.equal(p.canSave.value,true);await p.save();assert.equal(writes,1)}finally{p.close()}
})
test('缺版本发起人的历史快照只读并显示限制，不把缺失证据当正常',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return response(path)})
 try{await tick();p.review({id:51,reviewState:'PENDING',canReview:false,reviewBlockReason:'历史快照缺少发起人和特征版本，不能登记独立标签',evidenceStatus:'INCOMPATIBLE',resultAvailable:false,features:{}});assert.equal(p.reviewAllowed.value,false);assert.equal(p.label.value,-1);assert.match(p.reviewRestriction(p.selected.value),/发起人和特征版本/);assert.equal(p.riskName(p.selected.value),'历史核验结果缺失');assert.ok(p.selectedFeatures.value.every(item=>item.value==null));p.label.value=0;p.reason.value='即使填了文字也不能绕过历史数据资格限制';await p.save();assert.equal(writes,0)}finally{p.close()}
})
test('未知历史标签INVALID既不是正常也不是待复核，不能覆盖为新标签',async()=>{
 let writes=0;const p=panel(async(path,method)=>{if(method==='POST')writes++;return response(path)})
 try{await tick();const row={id:9,reviewState:'INVALID',reviewLabel:null,canReview:true};p.review(row);assert.equal(p.reviewName(row),'历史标签无效');assert.equal(p.reviewAllowed.value,false);p.label.value=0;p.reason.value='历史无效标签不能伪装待复核而被覆盖';await p.save();assert.equal(writes,0)}finally{p.close()}
})
test('已售商品仍可用绝对公共详情链接打开，不误判下架或切后台hash',async()=>{
 const p=panel(async path=>response(path))
 try{await tick();const row={goodsId:120,goodsStatus:'SOLD',goodsAvailability:'AVAILABLE'};assert.equal(p.goodsState(row),'已售出');assert.equal(p.goodsUrl(row),'https://campus.example/#/pages/goods/detail?id=120');assert.equal(p.goodsUrl({...row,goodsAvailability:'DELETED'}),'');assert.equal(p.goodsUrl({...row,goodsId:'bad'}),'')}finally{p.close()}
})
test('部分特征直接展示快照features且缺失保持未提供，外部排序入口可独立切换',async()=>{
 const p=panel(async path=>response(path))
 try{await tick();p.review({id:69,canReview:true,reviewState:'PENDING',evidenceStatus:'PARTIAL',features:{cancelRate30d:0,priceDeviation:null},missingFeatures:['priceDeviation']});assert.equal(p.selectedFeatures.value.find(row=>row.key==='cancelRate30d').value,0);assert.equal(p.selectedFeatures.value.find(row=>row.key==='priceDeviation').value,null);assert.equal(p.missingNames(p.selected.value),'同类同成色价格偏离');p.section.value='external';assert.equal(p.section.value,'external')}finally{p.close()}
})

test('训练和规则独立页面只读取各自的数据，刷新不加载其他功能',async()=>{
 for(const [section,expected] of [['model',['/admin/algorithms/status']],['rules',['/admin/algorithms/knowledge']]]){
  const calls=[],p=panel(async path=>{calls.push(path);return response(path)},section);
  try{await tick();assert.deepEqual(calls,expected);p.props.revision++;await tick();assert.deepEqual(calls,[...expected,...expected]);assert.equal(p.rows.value.length,0)}finally{p.close()}
 }
});


test('切换快照后，迟到的关联证据不覆盖新快照',async()=>{
 const first=deferred();const p=panel(async path=>path.includes('/1/evidence')?first.promise:path.includes('/2/evidence')?{trades:[{id:22}],decisions:[]}:response(path));
 try{await tick();p.review({id:1});p.review({id:2});await tick();assert.equal(p.evidenceRows.value.trades[0].id,22);first.resolve({trades:[{id:11}],decisions:[]});await tick();assert.equal(p.evidenceRows.value.trades[0].id,22)}finally{p.close()}
});
test('关联证据失败可重试且保留正在填写的依据',async()=>{
 let ok=false;const p=panel(async path=>{if(path.endsWith('/evidence')){if(!ok)throw new Error('证据读取失败');return{trades:[],decisions:[]}}return response(path)});
 try{await tick();p.review({id:1});p.reason.value='已填写但未提交的独立核对依据';await tick();assert.match(p.evidenceError.value,/读取失败/);assert.equal(p.evidenceRows.value,null);ok=true;await p.loadEvidence();assert.equal(p.evidenceRows.value.trades.length,0);assert.ok(p.reason.value.includes('未提交'))}finally{p.close()}
});
test('训练完成但上线检查失败时，仍显示本次失败报告',async()=>{
 const report={trainSize:72,deploymentGate:{passed:false,failures:['独立测试不达标']}};
 const p=panel(async(path,method)=>method==='POST'?{available:true,activated:false,reason:'独立测试不达标',report}:response(path));
 try{await tick();await p.train();assert.equal(p.result.value.activated,false);assert.deepEqual(p.report.value,report);assert.equal(p.status.value.mode,'RULE_ONLY')}finally{p.close()}
});


test('外部链接模型已启用不会把本站零样本改成可训练',async()=>{
 const p=panel(async path=>path.endsWith('/status')?{mode:'RULE_ONLY',trainableSamples:0,trainingReadiness:{available:false},externalLinkModel:{enabled:true,rawRows:666315,sourceVerificationRows:120,humanCampusReviews:0}}:response(path),'model')
 try{await tick();assert.equal(p.linkModel.value.enabled,true);assert.equal(p.status.value.trainableSamples,0);assert.equal(p.canTrain.value,false);assert.equal(p.linkModel.value.humanCampusReviews,0)}finally{p.close()}
})
test('切换管理员会清空来源记录并忽略旧账号迟到响应',async()=>{
 const pending=deferred(),calls=[];const p=panel(path=>{calls.push(path);return path.endsWith('/link-risk/samples')?pending.promise:Promise.resolve(response(path))},'model')
 try{await tick();const job=p.loadLinkProof();assert.equal(p.linkProofBusy.value,true);p.version.value++;assert.equal(p.linkProofBusy.value,false);pending.resolve({checks:120,rows:[{sourceSampleId:'old'}]});await job;assert.equal(p.linkProof.value,null);assert.ok(calls.includes('/admin/algorithms/link-risk/samples'))}finally{p.close()}
})

test('链接识别独立页只加载模型状态，不加载履约复核列表',async()=>{const paths=[];const p=panel(async path=>{paths.push(path);return response(path)},'links');try{await tick();assert.equal(p.section.value,'links');assert.deepEqual(paths,['/admin/algorithms/status'])}finally{p.close()}})

test('受控场景通过独立入口训练，不更改真实校准状态',async()=>{
 const calls=[],report={scope:'CONTROLLED_QA',trainSize:10,validationSize:10,testSize:10};
 const p=panel(async(path,method)=>{calls.push([path,method]);return method==='POST'?{activated:true,available:true,scope:'CONTROLLED_QA',report}:path.endsWith('/status')?{mode:'RULE_ONLY',trainableSamples:0,trainingReadiness:{available:false},controlledTraining:{available:true,samples:30,scope:'CONTROLLED_QA'}}:response(path)},'model');
 try{await tick();assert.equal(p.canTrain.value,false);assert.equal(p.canTrainControlled.value,true);await p.trainControlled();assert.ok(calls.some(([path,method])=>path==='/admin/algorithms/controlled/train'&&method==='POST'));assert.equal(p.status.value.trainableSamples,0);assert.deepEqual(p.controlledReport.value,report);assert.equal(p.result.value,null);}finally{p.close()}
});
test('切换账号清空受控模型报告，旧训练响应不回填',async()=>{
 const pending=deferred();const p=panel(async(path,method)=>method==='POST'?pending.promise:path.endsWith('/status')?{mode:'RULE_ONLY',controlledTraining:{available:true}}:response(path),'model');
 try{await tick();const job=p.trainControlled();p.version.value++;pending.resolve({activated:true,available:true,report:{scope:'CONTROLLED_QA'}});await job;assert.equal(p.controlledResult.value,null);}finally{p.close()}
});

test('全站开关单独保存版本且不改动训练来源和真实样本数',async()=>{
 const calls=[];const p=panel(async(path,method,body)=>{calls.push([path,method,body]);return method==='POST'?{enabled:true,siteWideEnabled:true,siteWideServing:true,exposureRevision:2,trainingSource:'CONTROLLED_QA'}:path.endsWith('/status')?{mode:'RULE_ONLY',trainableSamples:0,controlledTraining:{enabled:true,siteWideEnabled:false,exposureRevision:1}}:response(path)},'model');
 try{await tick();assert.equal(p.canChangeExposure.value,true);await p.changeExposure();assert.deepEqual(calls.at(-1),['/admin/algorithms/controlled/exposure','POST',{enabled:true,expectedRevision:1}]);assert.equal(p.exposureLabel.value,'全站运行');assert.equal(p.status.value.trainableSamples,0);assert.equal(p.controlled.value.trainingSource,'CONTROLLED_QA');}finally{p.close()}
});
test('模型失效仍可停用全站开关，状态读取失败时不能盲目写入',async()=>{
 const p=panel(async path=>path.endsWith('/status')?{mode:'RULE_ONLY',controlledTraining:{enabled:false,siteWideEnabled:true,siteWideServing:false,exposureRevision:3}}:response(path),'model');
 try{await tick();assert.equal(p.exposureLabel.value,'规则回退中');assert.equal(p.canChangeExposure.value,true);p.loadErrors.value={0:'读取失败'};assert.equal(p.canChangeExposure.value,false);assert.equal(p.exposureLabel.value,'状态待确认');}finally{p.close()}
});
test('切换账号后全站开关的迟到响应不能覆盖新会话',async()=>{
 const pending=deferred();const p=panel(async(path,method)=>method==='POST'?pending.promise:path.endsWith('/status')?{mode:'RULE_ONLY',controlledTraining:{enabled:true,siteWideEnabled:false,exposureRevision:0}}:response(path),'model');
 try{await tick();const job=p.changeExposure();p.version.value++;pending.resolve({enabled:true,siteWideEnabled:true,siteWideServing:true});await job;assert.equal(p.controlled.value.siteWideEnabled,false);assert.equal(p.changingExposure.value,false);}finally{p.close()}
});

test('区分历史场景验收和当前本站样本校准，训练回归失败不得显示通过',async()=>{
 const v={completed:true,live:{passed:3,failed:0},creditReplay:{passed:1,failed:0},trainingRegression:{passed:2}};
 const p=panel(async()=>({mode:'RULE_ONLY',controlledTraining:{siteWideServing:true},scenarioVerification:v,trainingReadiness:{available:false}}),'model');
 try{await tick();assert.equal(p.scenarioPassed.value,true);assert.equal(p.calibrationLabel.value,'积累本站样本中');
 p.status.value.scenarioVerification.trainingRegression.failed=1;assert.equal(p.scenarioPassed.value,false);
 p.status.value.mode='VALIDATED_FUSION';assert.equal(p.calibrationLabel.value,'已通过独立验证');
 }finally{p.close()}
});

test('后台解释全受控交易、待结算与争议，自动记录不引导重复复核',async()=>{
 const p=panel(async()=>({mode:'RULE_ONLY',trainingReadiness:{available:false},sampleCollection:{intake:{ordinary:0,controlled:88},outcomeCollection:{}}}),'model');
 try{await tick();assert.match(p.intakeSummary.value,/88 笔/);assert.equal(p.calibrationLabel.value,'等待普通用户交易');
 p.status.value.sampleCollection={intake:{ordinary:2,controlled:88},outcomeCollection:{observing:1,pendingDecision:1}};
 assert.match(p.intakeSummary.value,/观察期内 1 笔 · 待裁决 1 笔/);
 assert.equal(p.reviewName({automatic:true,reviewLabel:0}),'自动核实正常');assert.equal(p.reviewName({automatic:true,reviewLabel:null}),'未计入');
 }finally{p.close()}
});

test('统一训练入口按可用的商品总数显示，不把受控效果称为真实验证',async()=>{
 const p=panel(async()=>({mode:'RULE_ONLY',controlledTraining:{available:true,enabled:true,samples:120,minimumTrainingSamples:120,labelSources:{ordinary:0}},trainingReadiness:{available:false}}),'model');
 try{await tick();assert.equal(p.poolSize.value,120);assert.equal(p.poolTarget.value,120);assert.match(p.modelSummary.value,/受控样本/);
 p.status.value.controlledTraining.labelSources.ordinary=1;assert.match(p.modelSummary.value,/含受控样本/);
 }finally{p.close()}
});

test('训练就绪不能冒充线上版本，进度封顶且不把未知目标算作零',async()=>{
 const p=panel(async()=>({mode:'RULE_ONLY',controlledTraining:{enabled:false,modelId:13},trainableSamples:125,minimumTrainingSamples:120,trainingReadiness:{available:true}}),'model')
 try{
  await tick()
  assert.equal(p.sampleProgress.value,100)
  assert.equal(p.activeId.value,null)
  p.status.value.minimumTrainingSamples=0
  assert.equal(p.sampleProgress.value,null)
  p.status.value.controlledTraining={enabled:true,siteWideEnabled:true,siteWideServing:false,modelId:13}
  assert.equal(p.activeId.value,null)
  p.status.value.controlledTraining.siteWideServing=true
  assert.equal(p.activeId.value,13)
  assert.match(p.modelSummary.value,/受控样本/)
 }finally{p.close()}
})

test('复核翻页只取新页，主动刷新仍同步状态',async()=>{
 const calls=[]
 const h=panel(async path=>{calls.push(path);return path.includes('/assessments?')?{content:[{id:calls.length}],totalElements:42}:response(path)})
 try{
  await tick()
  h.page.value=2
  await h.changeReviewPage()
  assert.deepEqual(calls.slice(2),['/admin/algorithms/assessments?page=1&size=20'])
  assert.equal(h.rows.value[0].id,3)
  await h.load()
  assert.equal(calls.filter(url=>url.endsWith('/status')).length,2)
 }finally{h.close()}
})
