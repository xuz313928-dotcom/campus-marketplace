import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reactive,computed} from 'vue';
import {parse} from 'vue/compiler-sfc';
import ts from 'typescript';
const setup=parse(readFileSync(new URL('../src/CreditEvidenceSummary.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import .*$/gm,'');
const source=ts.transpileModule(setup,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
function summary(account){
  const props=reactive({account});
  const state=new Function('computed','defineProps',source+';return {growth,referenceLabel,evidenceLabel,verification,count,calibrationLabel};')(computed,()=>props);
  return {...state,props};
}
const profile={minimumEvidence:3,referenceProgress:33,recordStatus:'LIMITED',emailVerified:true,phoneVerified:false,observationDays:7};
test('后台展示真实核验、记录积累和观察期，保留原始信用分',()=>{
  const h=summary({bayesianScore:66.51,insufficientEvidence:true,fulfillmentPoints:1,penaltyPoints:0,growth:profile});
  assert.equal(h.growth.value.referenceProgress,33);assert.equal(h.growth.value.observationDays,7);
  assert.equal(h.verification(h.growth.value.emailVerified),'已核验');assert.equal(h.verification(h.growth.value.phoneVerified),'未核验');
  assert.equal(h.count(h.props.account.fulfillmentPoints),'1');assert.equal(h.count(h.props.account.penaltyPoints),'0');assert.equal(h.props.account.bayesianScore,66.51);
});
test('记录充分的低分账号只标记达到参考门槛，缺失数据不伪装成零值或已核验',()=>{
  const h=summary({bayesianScore:14.28,insufficientEvidence:false,growth:{...profile,referenceProgress:100,recordStatus:'REFERENCE'}});
  assert.equal(h.referenceLabel.value,'已达参考门槛');assert.equal(h.evidenceLabel.value,'已有履约记录');assert.equal(h.props.account.bayesianScore,14.28);
  for(const value of [null,undefined,'true','false',1,0])assert.equal(h.verification(value),'未返回');
  for(const value of [null,undefined,-1,'0',NaN])assert.equal(h.count(value),'—');
  h.props.account={};assert.equal(h.growth.value,null);assert.equal(h.referenceLabel.value,'未返回');assert.equal(h.evidenceLabel.value,'记录待更新');
});
test('换用户后立即清除旧档案，无效核验和超出范围的进度均拒绝展示',()=>{
  const h=summary({growth:profile});assert.equal(h.growth.value.emailVerified,true);
  for(const value of [null,[],{...profile,emailVerified:'true'},{...profile,referenceProgress:101},{...profile,minimumEvidence:0},{...profile,recordStatus:'GOOD'}]){
    h.props.account={growth:value};assert.equal(h.growth.value,null);assert.equal(h.referenceLabel.value,'未返回');
  }
});test('校准状态使用中文含义，换账号与未知状态不泄露内部枚举',()=>{
 const h=summary({calibrationStatus:'CANDIDATE'});assert.match(h.calibrationLabel.value,/规则计分运行中/);assert.doesNotMatch(h.calibrationLabel.value,/CANDIDATE/);
 h.props.account={calibrationStatus:'CALIBRATED'};assert.match(h.calibrationLabel.value,/已完成/);h.props.account={calibrationStatus:'UNKNOWN_CODE'};assert.equal(h.calibrationLabel.value,'参数校准状态待更新');
});
