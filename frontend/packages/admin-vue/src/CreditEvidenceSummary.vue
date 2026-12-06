<script setup lang="ts">
import { computed } from 'vue'
import { type Row, date } from './api'
const props = defineProps<{ account: Row }>()
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—'
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : '—'
const verification = (value: unknown) => value === true ? '已核验' : value === false ? '未核验' : '未返回'
const evidenceLabel = computed(() => props.account.insufficientEvidence === true ? '履约记录较少' : props.account.insufficientEvidence === false ? '已有履约记录' : '记录待更新')
const growth = computed(() => {
  const value = props.account.growth
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.minimumEvidence !== 'number' || !Number.isFinite(value.minimumEvidence) || value.minimumEvidence <= 0
    || !Number.isInteger(value.referenceProgress) || value.referenceProgress < 0 || value.referenceProgress > 100
    || !['LIMITED', 'REFERENCE', 'AVAILABLE'].includes(value.recordStatus)
    || typeof value.emailVerified !== 'boolean' || typeof value.phoneVerified !== 'boolean'
    || !Number.isInteger(value.observationDays) || value.observationDays < 0) return null
  return value
})
const calibrationLabels: Record<string,string> = {CANDIDATE:'规则计分运行中，参数待样本校准',CALIBRATED:'参数已完成样本校准',VALIDATED:'参数已验证'}
const calibrationLabel = computed(() => calibrationLabels[String(props.account.calibrationStatus)] || '参数校准状态待更新')
const referenceLabel = computed(() => growth.value?.recordStatus === 'LIMITED' ? '记录量较少' : ['REFERENCE','AVAILABLE'].includes(growth.value?.recordStatus) ? '已达参考门槛' : '未返回')
</script>
<template>
  <div class="evidence-summary">
    <div class="evidence-heading"><div><span>当前履约分</span><strong>{{number(account.bayesianScore)}}<small> / 100</small></strong></div><el-tag type="info">{{evidenceLabel}}</el-tag></div>
    <div class="evidence-grid"><div v-for="stat in [['有效履约',account.fulfillmentPoints],['责任违约',account.penaltyPoints],['完成交易',account.orderCount]]" :key="String(stat[0])"><span>{{stat[0]}}</span><strong>{{count(stat[1])}}</strong></div></div>
    <details class="calculation-details"><summary>计分详情</summary>
      <p v-if="account.creditAssessment?.summary" class="note">{{account.creditAssessment.summary}}</p>
      <el-descriptions :column="1" border><el-descriptions-item label="正履约证据">{{number(account.positiveEvidence)}}</el-descriptions-item><el-descriptions-item label="责任证据">{{number(account.negativeEvidence)}}</el-descriptions-item><el-descriptions-item label="有效证据量">{{number(account.evidenceAmount)}}</el-descriptions-item><el-descriptions-item label="规则版本">{{account.algorithmVersion||'—'}}</el-descriptions-item><el-descriptions-item label="半衰期">{{account.halfLifeDays??'—'}} 天</el-descriptions-item><el-descriptions-item label="计算时间">{{date(account.asOf)}}</el-descriptions-item></el-descriptions>
      <div class="growth-summary"><h4>账号与记录</h4><el-descriptions :column="1" border><el-descriptions-item label="邮箱核验">{{verification(growth?.emailVerified)}}</el-descriptions-item><el-descriptions-item label="手机核验">{{verification(growth?.phoneVerified)}}</el-descriptions-item><el-descriptions-item label="记录参考度">{{referenceLabel}}</el-descriptions-item><el-descriptions-item label="观察期">{{growth?growth.observationDays+' 天':'—'}}</el-descriptions-item></el-descriptions><template v-if="growth"><el-progress :percentage="growth.referenceProgress" color="var(--brand-accent-ink)"/><p class="note">参考门槛 {{growth.minimumEvidence}} 份有效证据；进度表示记录量。</p></template></div>
      <p class="note">{{calibrationLabel}}</p><p class="rule">{{account.ruleText}}</p>
    </details>
  </div>
</template>
<style scoped>
.evidence-summary{flex:1;min-width:0}.evidence-heading{display:flex;align-items:center;justify-content:space-between;gap:16px}.evidence-heading span,.evidence-grid span{font-size:14px;color:var(--brand-muted)}.evidence-heading strong{display:block;font-size:34px;color:var(--brand-ink);margin-top:8px}.evidence-heading small{font-weight:400;color:var(--brand-muted);font-size:14px}.evidence-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:20px 0}.evidence-grid strong{display:block;font-size:21px;font-weight:500;margin-top:6px}.growth-summary{margin:12px 0 18px}.growth-summary h4{font-size:14px;margin:0 0 12px}.growth-summary :deep(.el-progress){margin-top:14px}.rule,.note{font-size:14px;line-height:1.8;color:var(--brand-muted);max-width:none;margin:12px 0 0}.note{color:var(--brand-muted)}.calculation-details{border-top:1px solid var(--brand-line)}.calculation-details summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-size:14px;color:var(--brand-ink)}.calculation-details summary::after{content:"＋";margin-left:auto}.calculation-details[open]>summary::after{content:"−"}.calculation-details :deep(.el-descriptions){margin:14px 0}.calculation-details :deep(.el-descriptions__cell){font-size:14px;overflow-wrap:anywhere}.calculation-details :deep(.el-descriptions__table){table-layout:fixed;width:100%}@media(max-width:650px){.evidence-grid{gap:8px}.evidence-heading{flex-wrap:wrap}}
</style>