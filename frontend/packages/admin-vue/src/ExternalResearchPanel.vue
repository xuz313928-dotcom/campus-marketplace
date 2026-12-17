<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { api, sessionVersion, date, type Row } from './api'
const props=defineProps<{revision:number,mode?:'import'|'report'}>()
const emit=defineEmits<{imported:[]}>()
const base='/admin/algorithms/external-research',maximumBytes=200*1024
const reportTab=ref('evaluation')
const record=ref<Row|null>(null),candidate=ref<Row|null>(null),filename=ref(''),error=ref(''),loading=ref(false),busy=ref(''),verification=ref<Row|null>(null),loaded=ref(false)
const bundle=computed<Row|null>(()=>record.value?.bundle||null)
const studentTargetDescription=computed(()=>bundle.value?.distillationTargets==='teacher_probability_and_observed_train_label'?'学习教师软概率与真实训练标签':'学习教师软概率')
const metricRows=computed(()=>bundle.value?[
 {key:'teacher',name:'教师模型',detail:'使用真实交付标签训练',...bundle.value.report?.metrics?.teacher},
 {key:'student',name:'当前学生模型',detail:studentTargetDescription.value,...bundle.value.report?.metrics?.student},
 ...(bundle.value.report?.previousStudent?.metrics?[{key:'previous',name:'旧版学生（同分区）',detail:'既有版本的同测试分区对照',...bundle.value.report.previousStudent.metrics}]:[]),
 {key:'baseline',name:'常数基线',detail:'训练集晚交付发生率',...bundle.value.report?.metrics?.baseline}
]:[])
const splitRows=computed(()=>['train','validation','test'].map((key,index)=>({name:['训练集','验证集','独立测试集'][index],...bundle.value?.splits?.[key]})))
const brierObservation=computed(()=>{
 const metrics=bundle.value?.report?.metrics,student=metrics?.student?.brier,baseline=metrics?.baseline?.brier
 if(typeof student!=='number'||typeof baseline!=='number')return ''
 return '学生模型 Brier '+metric(student,6)+'，'+(student>baseline?'高于':student<baseline?'低于':'等于')+'常数基线 '+metric(baseline,6)+'（越低越好）。'+(student>baseline?'本次学生模型的概率误差更大。':'')
})
const servingObservation=computed(()=>{
 const value=bundle.value,metrics=value?.report?.inRangeMetrics
 if(!metrics||!value)return ''
 const samples=value.serving?.inRangeTestSamples,total=value.splits?.test?.samples
 const coverage=typeof samples==='number'&&typeof total==='number'&&total>0?count(samples)+' / '+count(total)+'（'+(samples/total*100).toFixed(2)+'%）':'未提供'
 return '当前特征范围覆盖测试订单 '+coverage+'；范围内学生 Brier '+metric(metrics.student?.brier,6)+'，常数基线 '+metric(metrics.baseline?.brier,6)+'。输出仅作关注排序参考，不作校准概率。'
})
let alive=true,sequence=0,fileSequence=0
const current=(s:number,v:number)=>alive&&s===sequence&&v===sessionVersion.value
function metric(value:unknown,digits=5){return typeof value==='number'&&Number.isFinite(value)?value.toFixed(digits):'—'}
function count(value:unknown){return typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('zh-CN'):'—'}
function sourceUrl(value:unknown){try{const url=new URL(String(value));return url.protocol==='https:'?url.href:''}catch{return ''}}
function clear(){reportTab.value='evaluation';record.value=null;candidate.value=null;filename.value='';verification.value=null;error.value='';loading.value=false;busy.value='';loaded.value=false;fileSequence++}
async function load(){
 if(busy.value)return
 const s=++sequence,v=sessionVersion.value;loading.value=true;error.value=''
 try{const value=await api(base);if(!current(s,v))return;if(value.available&&!value.bundle)throw new Error('研究结果响应缺少报告，请重新读取');record.value=value.available?value:null;verification.value=null;loaded.value=true}
 catch(e){if(current(s,v)){error.value=(e as Error).message;loaded.value=false}}
 finally{if(current(s,v))loading.value=false}
}
watch(sessionVersion,()=>{sequence++;clear();if(props.mode==='import')loaded.value=true;else void load()},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>{if(!busy.value&&props.mode!=='import')void load()})
onBeforeUnmount(()=>{alive=false;sequence++;fileSequence++})
async function chooseFile(event:Event){
 const input=event.target as HTMLInputElement,file=input.files?.[0];input.value=''
 if(!file||busy.value||loading.value)return
 const v=sessionVersion.value,s=++fileSequence;candidate.value=null;filename.value='';error.value=''
 try{
  if(file.size>maximumBytes)throw new Error('请选择不超过200KB的研究结果 JSON')
  const content=await file.text()
  if(!alive||v!==sessionVersion.value||s!==fileSequence)return
  if(new TextEncoder().encode(content).byteLength>maximumBytes)throw new Error('研究结果超过200KB')
  let value:Row
  try{value=JSON.parse(content)}catch{throw new Error('JSON格式无效，请选择训练脚本生成的 bundle.json')}
  if(!value||typeof value!=='object'||Array.isArray(value)||value.sourceType!=='EXTERNAL_OLIST_DELIVERY_V1'||value.usage!=='RESEARCH_ONLY'||!value.provenance||!value.report||!value.models?.student)throw new Error('请选择 Olist 训练脚本生成的 RESEARCH_ONLY 结果包')
  candidate.value=value;filename.value=file.name
 }catch(e){if(alive&&v===sessionVersion.value&&s===fileSequence)error.value=(e as Error).message}
}
async function importBundle(){
 if(busy.value||loading.value||!candidate.value)return
 const s=++sequence,v=sessionVersion.value;busy.value='import';error.value='';verification.value=null
 try{const value=await api(base+'/import','POST',{bundle:candidate.value});if(!current(s,v))return;if(!value.available||!value.bundle)throw new Error('导入响应缺少研究报告，请重新读取确认');record.value=value;loaded.value=true;candidate.value=null;filename.value='';ElMessage.success('模型已导入');emit('imported')}
 catch(e){if(current(s,v))error.value=(e as Error).message}
 finally{if(current(s,v))busy.value=''}
}
async function verify(){
 if(busy.value||loading.value||!record.value||!loaded.value)return
 const s=++sequence,v=sessionVersion.value;busy.value='verify';error.value='';verification.value=null
 try{
  const value=await api(base+'/verify','POST',{})
  if(!current(s,v))return
  if(typeof value.passed!=='boolean'||!Array.isArray(value.results)||!Number.isInteger(value.checked)||value.checked<1||value.checked!==value.results.length||value.results.some((row:Row)=>typeof row.matched!=='boolean'||!Number.isFinite(row.actual)||!Number.isFinite(row.expected)))throw new Error('验证响应不完整，未确认推理一致性，请重新验证')
  if(value.recordId!=null&&value.recordId!==record.value?.recordId)throw new Error('研究报告已被更新，请重新读取后验证')
  verification.value={...value,passed:value.passed&&value.results.every((row:Row)=>row.matched)}
 }catch(e){if(current(s,v))error.value=(e as Error).message}
 finally{if(current(s,v))busy.value=''}
}
async function exportBundle(){
 if(busy.value||loading.value||!record.value||!loaded.value)return
 const s=++sequence,v=sessionVersion.value;busy.value='export';error.value=''
 try{const value=await api(base+'/export');if(!current(s,v))return;const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='olist-external-research.json';link.click();URL.revokeObjectURL(url)}
 catch(e){if(current(s,v))error.value=(e as Error).message}
 finally{if(current(s,v))busy.value=''}
}
</script>
<template>
 <div class="external-research">
  <nav class="research-back" aria-label="返回模型管理"><a href="#/delivery-models">返回交付模型</a></nav>
  <el-alert v-if="error" :title="error" type="error" show-icon :closable="false"/>
  <el-card v-if="props.mode==='import'" shadow="never" class="import-page">
   <h3>选择模型文件</h3><p>上传训练结果 JSON，导入成功后返回版本列表。</p>
   <div class="import-actions"><label class="file-picker" :class="{disabled:!!busy||loading}"><input type="file" accept=".json,application/json" :disabled="!!busy||loading" aria-label="选择模型 JSON 文件" @change="chooseFile"/><span>选择文件</span></label><span class="filename">{{filename||'JSON 文件，最大 200KB'}}</span></div>
   <div class="import-submit"><el-button type="primary" :disabled="!candidate||loading||!!busy" :loading="busy==='import'" @click="importBundle">导入模型</el-button></div>
   <p class="usage-note">使用公开物流数据，不用于本站信誉计分。</p>
   <el-collapse><el-collapse-item title="如何获取模型文件" name="help"><p>按 <code>scripts/external-olist.md</code> 安装依赖，然后运行：</p><code class="script-command">python scripts/train-external-olist.py</code><p>选择生成的 <code>cloudflare/.runtime/external-olist/bundle.json</code>。</p></el-collapse-item></el-collapse>
  </el-card>
  <template v-else>
   <el-skeleton v-if="loading" :rows="4" animated/>
   <el-card v-else-if="loaded&&!bundle" shadow="never"><div class="list-blank" role="status">尚无评估报告<a href="#/delivery-import">导入模型</a></div></el-card>
   <template v-if="bundle&&!loading">
    <div class="report-overview"><strong>模型 #{{record?.recordId}} · 最新报告</strong><p>公开物流数据 · 导入于 {{date(record?.importedAt)}}</p></div>
    <el-tabs v-model="reportTab" aria-label="报告内容"><el-tab-pane label="评估结果" name="evaluation"/><el-tab-pane label="推理核验" name="verification"/><el-tab-pane label="数据来源" name="source"/></el-tabs>
    <template v-if="reportTab==='evaluation'">
   <div class="research-metrics"><el-card shadow="never"><span>原始订单 / 商品行</span><strong>{{count(bundle.dataset?.rawOrders)}} <small>/ {{count(bundle.dataset?.rawItems)}}</small></strong></el-card><el-card shadow="never"><span>有效真实订单</span><strong>{{count(bundle.dataset?.usableSamples)}}</strong></el-card><el-card shadow="never"><span>独立测试订单</span><strong>{{count(bundle.splits?.test?.samples)}}</strong></el-card></div>
   <el-card shadow="never"><div class="section-heading"><div><h3>{{bundle.schemaVersion===2?'既有公开基准测试结果':'独立测试结果'}}</h3><p v-if="bundle.report?.evaluationProtocol?.claimsIndependentGeneralization===false">既有公开基准，不作为新的独立泛化证据。</p></div><el-tag type="info">实际晚交付标签</el-tag></div>
    <el-table :data="metricRows" class="metrics-table"><el-table-column label="方案" min-width="190"><template #default="{row}"><strong>{{row.name}}</strong><small class="model-detail">{{row.detail}}</small></template></el-table-column><el-table-column v-for="item in [{key:'f1',name:'F1'},{key:'precision',name:'精确率'},{key:'recall',name:'召回率'},{key:'falsePositiveRate',name:'误报率'},{key:'rocAuc',name:'ROC AUC'},{key:'brier',name:'Brier ↓'}]" :key="item.key" :label="item.name" min-width="110"><template #default="{row}">{{metric(row[item.key],item.key==='brier'?6:5)}}</template></el-table-column></el-table>
    <el-alert v-if="brierObservation" :title="brierObservation" :type="bundle.report?.metrics?.student?.brier>bundle.report?.metrics?.baseline?.brier?'warning':'info'" :closable="false" show-icon class="research-observation"/>
    <el-alert v-if="servingObservation" :title="servingObservation" type="warning" :closable="false" show-icon class="research-observation"/>
    <details class="report-method"><summary>评估口径与模型一致性</summary><p>教师与学生使用相同时间测试集；阈值在验证集选择。Brier 越低越好。</p><p v-if="bundle.report?.evaluationProtocol?.claimsIndependentGeneralization===false">该公开测试基准曾被查看；本轮候选冻结后评估。</p><p>学生与教师测试概率误差 MAE {{metric(bundle.report?.fidelity?.test?.mae)}}；教师与学生阈值判断一致率 {{metric(bundle.report?.fidelity?.test?.thresholdAgreement)}}。</p></details>
   </el-card>
   <el-collapse class="sample-details"><el-collapse-item title="时间切分与样本" name="samples"><el-table :data="splitRows"><el-table-column prop="name" label="分区" min-width="120"/><el-table-column label="样本" min-width="100"><template #default="{row}">{{count(row.samples)}}</template></el-table-column><el-table-column label="晚交付" min-width="100"><template #default="{row}">{{count(row.positives)}}</template></el-table-column><el-table-column label="购买时间起点" min-width="175"><template #default="{row}">{{date(row.start)}}</template></el-table-column><el-table-column label="购买时间终点" min-width="175"><template #default="{row}">{{date(row.end)}}</template></el-table-column></el-table><p>训练使用实际交付标签；当前学生{{studentTargetDescription}}。验证集选择参数，测试集用于最终报告。</p></el-collapse-item></el-collapse>

    </template>
    <template v-else-if="reportTab==='verification'">
   <el-card shadow="never"><div class="section-heading"><div><h3>学生模型推理核验</h3><p>将服务端推理与结果包中的脱敏样例逐项比较；通过只表示跨运行时推理一致。</p></div><div class="result-actions"><el-button :disabled="!!busy||loading||!loaded" :loading="busy==='verify'" @click="verify">核验推理一致性</el-button><el-button :disabled="!!busy||loading||!loaded" :loading="busy==='export'" @click="exportBundle">导出研究结果</el-button></div></div>
    <el-alert v-if="verification" :type="verification.passed?'success':'error'" :title="verification.passed?'推理一致性核验通过':'推理一致性核验未通过'" :description="'本次检查 '+verification.checked+' 个样例；不代表模型预测准确或可用于校园业务。'" :closable="false" show-icon/>
    <el-table v-if="verification" :data="verification.results"><el-table-column label="样例" width="80"><template #default="{row}">{{row.index+1}}</template></el-table-column><el-table-column label="服务端概率" min-width="120"><template #default="{row}">{{metric(row.actual,8)}}</template></el-table-column><el-table-column label="导出期望概率" min-width="120"><template #default="{row}">{{metric(row.expected,8)}}</template></el-table-column><el-table-column label="一致" width="90"><template #default="{row}"><el-tag :type="row.matched?'success':'danger'">{{row.matched?'是':'否'}}</el-tag></template></el-table-column></el-table>
    <p v-else>尚未执行本次推理核验。</p>
   </el-card>

    </template>
    <template v-else>
   <el-card shadow="never"><el-collapse><el-collapse-item title="数据来源、许可与校验和" name="provenance"><p>{{bundle.provenance?.attribution}}</p><p>导入时间 {{date(record?.importedAt)}} · 实验生成 {{date(bundle.createdAt)}}</p><p v-if="record?.artifactSha256" class="checksum">结果包 SHA256：{{record.artifactSha256}}</p><div v-for="source in bundle.provenance?.sources||[]" :key="source.name" class="source-entry"><strong>{{source.name}}</strong><p>{{count(source.rows)}} 行 · {{source.license}} · 获取时间 {{date(source.fetchedAt)}}</p><a v-if="sourceUrl(source.landingUrl||source.url)" :href="sourceUrl(source.landingUrl||source.url)" target="_blank" rel="noopener noreferrer">查看原发布者数据集</a><p class="checksum">SHA256：{{source.sha256}}</p></div><a v-if="sourceUrl(bundle.provenance?.licenseUrl)" :href="sourceUrl(bundle.provenance.licenseUrl)" target="_blank" rel="noopener noreferrer">查看许可条款</a><p>非商业教学研究；保留 Olist 署名并按原许可使用数据。</p></el-collapse-item><el-collapse-item title="过滤规则与研究限制" name="limitations"><p>取消、未交付、多卖家及关键数据无效订单被排除；分区前不可获得的标签也不参与训练或调参。晚交付标签不能认定卖家责任，巴西电商指标不能替代校园平台效果。</p><p>学生的训练目标与对照指标以当前结果包为准，模型压缩可能损失准确率。本站风险模型继续依据本站独立复核标签训练。</p><pre class="filter-summary">{{JSON.stringify(bundle.dataset?.excluded||{},null,2)}}</pre></el-collapse-item></el-collapse></el-card>

    </template>
   </template>
  </template>
 </div>
</template>
<style scoped>
.report-method{margin-top:18px;border-top:1px solid var(--brand-line)}.report-method summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--brand-ink);font-size:14px}.report-method summary:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}
.research-back a{display:inline-flex;align-items:center;min-height:40px;text-decoration:none;font-size:14px}.report-overview strong{font-size:18px;color:var(--brand-ink)}.report-overview p{margin-bottom:0}.import-page{max-width:760px}.import-submit{margin:24px 0 16px}.import-submit .el-button{min-height:44px;min-width:120px}.usage-note{border-top:1px solid var(--brand-line);padding-top:18px}.sample-details{padding:0 20px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:12px}.report-details{padding:4px 20px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:16px}
.external-research{display:grid;gap:20px}.el-card{border:1px solid var(--brand-line);border-radius:16px}.research-heading,.section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;margin-bottom:18px}.research-title{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.research-title h3{margin:0}h3{font-size:17px;color:var(--brand-ink);margin:0 0 12px}p{font-size:14px;color:var(--brand-muted);line-height:1.8;margin:10px 0}.research-boundary{margin:14px 0}.import-actions,.result-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.import-actions{margin-top:18px}.import-actions .el-button,.result-actions .el-button{margin:0}.file-picker{position:relative;display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 14px;border:1px solid var(--brand-line);border-radius:5px;color:var(--brand-ink);font-size:14px;cursor:pointer;overflow:hidden}.file-picker input{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}.file-picker:focus-within{outline:2px solid var(--brand-accent);outline-offset:3px}.file-picker.disabled{opacity:.5;cursor:default}.file-picker.disabled input{cursor:default}.filename{font-size:14px;color:var(--brand-muted);overflow-wrap:anywhere;max-width:100%}.research-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.research-metrics span{display:block;font-size:13px;color:var(--brand-muted)}.research-metrics strong{display:block;color:var(--brand-ink);font-size:24px;line-height:1.7;margin-top:12px}.research-metrics small{font-size:15px;font-weight:400}.model-detail{display:block;font-size:13px;line-height:1.6;color:var(--brand-muted);font-weight:400}.research-observation{margin-top:18px}.source-entry{border-top:1px solid var(--brand-line);padding:15px 0}.source-entry strong{font-size:14px}.checksum,.script-command,.filter-summary{overflow-wrap:anywhere;word-break:break-word}.checksum{font-family:monospace;font-size:13px}.empty-guide{max-width:700px;margin:0 auto 20px}.script-command{display:block;white-space:pre-wrap;padding:14px;border:1px solid var(--brand-line);border-radius:8px;background:var(--brand-canvas);font-size:13px;line-height:1.7}code{font-size:13px;overflow-wrap:anywhere}.filter-summary{white-space:pre-wrap;background:var(--brand-canvas);padding:12px;font-size:13px;line-height:1.7}a{color:var(--brand-accent-ink);font-size:13px;text-decoration:underline;overflow-wrap:anywhere}@media(max-width:900px){.research-metrics{grid-template-columns:1fr}.research-heading,.section-heading{flex-direction:column}.research-metrics strong{font-size:22px}}@media(max-width:650px){.result-actions{width:100%}.result-actions .el-button{flex:1}.import-actions{align-items:flex-start}.import-actions .filename{flex-basis:100%}.import-actions .el-button{margin-top:4px}}
</style>
